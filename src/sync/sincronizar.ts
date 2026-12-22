// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Cofre } from '../cofre/cofre'
import type { Envelope } from '../cofre/cripto'
import { ClienteRelay, cofreAposentado } from './cliente'
import { ERRO_RELAY_HTTP, relayPermitido } from './enderecoRelay'
import { concluirTrocas } from './trocaDeChave'

export interface ResultadoSync {
  enviados: number
  recebidos: number
  cursor: number
}

const META_CURSOR = 'sync-cursor'
const META_RELAY = 'sync-relay'
const META_ULTIMA = 'sync-ultima'
const META_EPOCA = 'sync-epoca'
const META_APOSENTADO = 'sync-aposentado'
// Lotes pequenos deixam cada requisição leve (o plano gratuito da Cloudflare limita o tempo de CPU)
// e longe do limite de 5 MB por envio do relay, mesmo com anotações longas.
const LOTE_ENVIO = 100
const LOTE_BYTES = 1_000_000

/**
 * Cursor e época valem para um cofre do relay. Depois de uma troca de chave o cofre é outro, e a marca leva
 * o id dele: uma aba que ainda usa a chave antiga não estraga o cursor do cofre novo.
 */
const metaDoCofre = (cofre: Cofre, nome: string) => (cofre.chaveTrocada ? `${nome}:${cofre.identidade.cofreId}` : nome)

/** Outro aparelho trocou a chave do cofre: este precisa ler o QR code novo para voltar a sincronizar. */
export class ChaveTrocadaEmOutroAparelho extends Error {
  constructor() {
    super('A chave do cofre foi trocada em outro aparelho. Leia o QR code novo em Sincronização.')
  }
}

/** Este aparelho ficou com uma chave que o relay já recusa? */
export async function chaveRecusada(cofre: Cofre): Promise<boolean> {
  return (await cofre.arm.lerMeta<boolean>(metaDoCofre(cofre, META_APOSENTADO))) === true
}

const emUso = new WeakMap<Cofre, Promise<unknown>>()

/** Uma operação com o relay por vez em cada cofre: sincronizar no meio de uma troca de chave misturaria os dois cofres. */
export function comRelayLivre<T>(cofre: Cofre, tarefa: () => Promise<T>): Promise<T> {
  const p = (emUso.get(cofre) ?? Promise.resolve()).then(tarefa)
  emUso.set(
    cofre,
    p.catch(() => undefined),
  )
  return p
}

/** De onde a leitura do relay parou, para continuar depois da troca de chave. */
export async function posicaoNoRelay(cofre: Cofre): Promise<{ cursor: number; epoca?: string }> {
  return {
    cursor: (await cofre.arm.lerMeta<number>(metaDoCofre(cofre, META_CURSOR))) ?? 0,
    epoca: (await cofre.arm.lerMeta<string>(metaDoCofre(cofre, META_EPOCA))) || undefined,
  }
}

/** Divide os envelopes em lotes de até `maxItens` itens e cerca de `maxBytes` bytes. */
export function dividirEmLotes<T extends Envelope>(envelopes: T[], maxItens = LOTE_ENVIO, maxBytes = LOTE_BYTES): T[][] {
  const lotes: T[][] = []
  let atual: T[] = []
  let bytes = 0
  for (const e of envelopes) {
    const tamanho = e.id.length + e.hlc.length + e.iv.length + e.ct.length + 40
    if (atual.length > 0 && (atual.length >= maxItens || bytes + tamanho > maxBytes)) {
      lotes.push(atual)
      atual = []
      bytes = 0
    }
    atual.push(e)
    bytes += tamanho
  }
  if (atual.length > 0) lotes.push(atual)
  return lotes
}

/** Endereço do relay em uso, ou undefined se a sincronização está desligada ou ainda não foi configurada. */
export async function relayConfigurado(cofre: Cofre): Promise<string | undefined> {
  return (await cofre.arm.lerMeta<string>(META_RELAY)) || undefined
}

/** true quando a pessoa desligou a sincronização de propósito: aí o app não configura sozinho. */
export async function relayDesligado(cofre: Cofre): Promise<boolean> {
  return (await cofre.arm.lerMeta<string>(META_RELAY)) === ''
}

/**
 * Define o relay. null desliga a sincronização (e impede a configuração automática). Ao ligar num
 * endereço diferente do atual (outro servidor, ou de novo depois de apagar os dados do servidor), tudo
 * o que este aparelho tem volta a ser enviado: o relay novo não tem o que já tinha ido para o antigo.
 */
export async function configurarRelay(cofre: Cofre, url: string | null): Promise<void> {
  if (url && !relayPermitido(url)) throw new Error(ERRO_RELAY_HTTP)
  const novo = url ? url.trim().replace(/\/+$/, '') : ''
  const anterior = await cofre.arm.lerMeta<string>(META_RELAY)
  if (novo && novo !== anterior) await cofre.arm.marcarTodosPendentes()
  await cofre.arm.gravarMeta(META_RELAY, novo)
  await cofre.arm.gravarMeta(metaDoCofre(cofre, META_CURSOR), 0)
  await cofre.arm.gravarMeta(metaDoCofre(cofre, META_EPOCA), '')
  await cofre.arm.gravarMeta(metaDoCofre(cofre, META_APOSENTADO), false)
}

/**
 * Apaga no relay tudo o que este cofre guardou lá e desliga a sincronização neste aparelho.
 * Os dados continuam nos aparelhos. Se outro aparelho seguir com a sincronização ligada, o próximo
 * envio dele registra o cofre de novo no relay. Devolve false se o relay já não tinha o cofre.
 */
export async function apagarCofreNoRelay(cofre: Cofre, cliente?: ClienteRelay): Promise<boolean> {
  const url = await relayConfigurado(cofre)
  if (!cliente) {
    if (!url) throw new Error('Nenhum relay configurado.')
    cliente = new ClienteRelay(url, cofre.identidade)
  }
  // Desliga antes, para uma sincronização automática não mandar nada entre o apagar e o desligar.
  await configurarRelay(cofre, null)
  try {
    return await cliente.apagarCofre()
  } catch (e) {
    if (url) await configurarRelay(cofre, url)
    throw e
  }
}

export async function ultimaSincronizacao(cofre: Cofre): Promise<string | undefined> {
  return cofre.arm.lerMeta<string>(META_ULTIMA)
}

/**
 * Uma rodada de sincronização: envia o que está pendente e depois recebe
 * tudo o que chegou ao relay desde o último cursor visto.
 */
export function sincronizar(cofre: Cofre, cliente?: ClienteRelay): Promise<ResultadoSync> {
  return comRelayLivre(cofre, async () => {
    if (!cliente) {
      const url = await relayConfigurado(cofre)
      if (!url) throw new Error('Nenhum relay configurado.')
      if (await chaveRecusada(cofre)) throw new ChaveTrocadaEmOutroAparelho()
      cliente = new ClienteRelay(url, cofre.identidade)
    }
    const r = await umaRodada(cofre, cliente)
    // Os dados já foram: uma troca de chave que não terminou no servidor tenta de novo na próxima.
    return (await concluirTrocas(cofre).catch(() => false)) ? umaRodada(cofre, cliente, r) : r
  })
}

/** Envia e recebe uma vez. Quem chama já está com o relay livre (comRelayLivre). */
export async function umaRodada(cofre: Cofre, cliente: ClienteRelay, antes?: ResultadoSync): Promise<ResultadoSync> {
  try {
    const r = await enviarEReceber(cofre, cliente)
    return antes ? { enviados: antes.enviados + r.enviados, recebidos: antes.recebidos + r.recebidos, cursor: r.cursor } : r
  } catch (e) {
    if (!cofreAposentado(e)) throw e
    await cofre.arm.gravarMeta(metaDoCofre(cofre, META_APOSENTADO), true)
    throw new ChaveTrocadaEmOutroAparelho()
  }
}

async function enviarEReceber(cofre: Cofre, cliente: ClienteRelay): Promise<ResultadoSync> {

  let enviados = await enviarPendentes(cofre, cliente)

  const posicao = await posicaoNoRelay(cofre)
  let cursor = posicao.cursor
  const epocaVista = posicao.epoca
  let epoca = epocaVista
  let recebidos = 0
  for (;;) {
    const r = await cliente.receber(cursor)
    if (r.epoca && r.epoca !== epoca) {
      epoca = r.epoca
      // O cofre foi apagado no relay e registrado de novo: a numeração recomeçou e o cursor antigo
      // pularia o que chegou depois. Lê de novo desde o começo (aplicar o que já tem não muda nada).
      if (epocaVista && cursor > 0) {
        cursor = 0
        continue
      }
    }
    recebidos += await cofre.aplicarRemotos(r.envelopes)
    cursor = r.cursor
    if (!r.maisDados) break
  }
  // O relay recomeçou vazio e só tem o que mudou depois disso. Manda de novo tudo o que está aqui, senão um
  // aparelho pareado agora receberia só uma parte do prontuário, sem aviso. A marca de pendente vai para o
  // disco antes da época: se o envio parar no meio, a próxima rodada continua dele.
  const recomecou = epocaVista !== undefined && epoca !== epocaVista
  if (recomecou) await cofre.arm.marcarTodosPendentes()
  await cofre.arm.gravarMeta(metaDoCofre(cofre, META_CURSOR), cursor)
  if (epoca) await cofre.arm.gravarMeta(metaDoCofre(cofre, META_EPOCA), epoca)
  if (recomecou) enviados += await enviarPendentes(cofre, cliente)
  await cofre.arm.gravarMeta(META_ULTIMA, new Date().toISOString())
  return { enviados, recebidos, cursor }
}

async function enviarPendentes(cofre: Cofre, cliente: ClienteRelay): Promise<number> {
  const pendentes = await cofre.pendentes()
  for (const lote of dividirEmLotes(pendentes)) {
    await cliente.enviar(lote)
    await cofre.marcarEnviados(lote)
  }
  return pendentes.length
}

/**
 * Antes de mostrar o QR de pareamento: se o relay não tem nada deste cofre (os dados do servidor foram
 * apagados em outro aparelho e nada mudou aqui desde então), marca tudo para a próxima sincronização
 * mandar. Senão, o aparelho novo abriria vazio.
 */
export async function conferirCopiaNoRelay(cofre: Cofre, cliente?: ClienteRelay): Promise<void> {
  if (!cliente) {
    const url = await relayConfigurado(cofre)
    if (!url) return
    cliente = new ClienteRelay(url, cofre.identidade)
  }
  const r = await cliente.receber(0)
  if (r.envelopes.length === 0 && !r.maisDados) await cofre.arm.marcarTodosPendentes()
}
