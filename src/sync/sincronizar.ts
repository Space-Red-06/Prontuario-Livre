// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Cofre } from '../cofre/cofre'
import type { Envelope } from '../cofre/cripto'
import { ClienteRelay } from './cliente'
import { ERRO_RELAY_HTTP, relayPermitido } from './enderecoRelay'

export interface ResultadoSync {
  enviados: number
  recebidos: number
  cursor: number
}

const META_CURSOR = 'sync-cursor'
const META_RELAY = 'sync-relay'
const META_ULTIMA = 'sync-ultima'
const META_EPOCA = 'sync-epoca'
// Lotes pequenos deixam cada requisição leve (o plano gratuito da Cloudflare limita o tempo de CPU)
// e longe do limite de 5 MB por envio do relay, mesmo com anotações longas.
const LOTE_ENVIO = 100
const LOTE_BYTES = 1_000_000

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
  await cofre.arm.gravarMeta(META_CURSOR, 0)
  await cofre.arm.gravarMeta(META_EPOCA, '')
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
export async function sincronizar(cofre: Cofre, cliente?: ClienteRelay): Promise<ResultadoSync> {
  if (!cliente) {
    const url = await relayConfigurado(cofre)
    if (!url) throw new Error('Nenhum relay configurado.')
    cliente = new ClienteRelay(url, cofre.identidade)
  }

  let enviados = await enviarPendentes(cofre, cliente)

  let cursor = (await cofre.arm.lerMeta<number>(META_CURSOR)) ?? 0
  const epocaVista = (await cofre.arm.lerMeta<string>(META_EPOCA)) || undefined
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
  await cofre.arm.gravarMeta(META_CURSOR, cursor)
  if (epoca) await cofre.arm.gravarMeta(META_EPOCA, epoca)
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
