// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Cofre, Item, TrocaPendente } from '../cofre/cofre'
import { identidadeRelay, mesmoSegredo } from '../cofre/cripto'
import { caixaEncerrada, ClienteCaixa, ErroCaixa } from '../convite/caixa'
import { gerarTokenLeitura, hashDoToken, identidadeCaixa } from '../convite/cripto'
import type { Convite } from '../domain/tipos'
import { ClienteRelay, cofreAposentado } from './cliente'
import { chaveRecusada, ChaveTrocadaEmOutroAparelho, comRelayLivre, configurarRelay, posicaoNoRelay, relayConfigurado, umaRodada } from './sincronizar'

/**
 * Troca da chave do cofre, para tirar o acesso de um aparelho perdido (docs/PROJETO.md, "Troca de chave").
 *
 * 1. Neste aparelho, tudo é regravado com a chave nova numa transação (Cofre.trocarChave).
 * 2. Tudo é enviado ao cofre novo do relay.
 * 3. O que chegou ao cofre antigo por último é buscado, e ele é aposentado: o relay recusa a chave antiga.
 * 4. Os convites de diário ativos trocam de token de leitura, que o aparelho perdido também tinha.
 *
 * O passo 1 acontece inteiro ou não acontece. Os outros ficam anotados no cofre e a sincronização os retoma,
 * então fechar o app ou perder a internet no meio não perde nada.
 */

/** O que falta fazer no relay depois da troca, guardado cifrado no aparelho. */
interface Pendencia {
  relay: string | null
  cursor: number
  epoca?: string
  /** Convites que ainda usam o token de leitura antigo. */
  convites: string[]
}

export const VERSAO_RELAY_MINIMA = 2
const TENTATIVAS_APOSENTAR = 5
const ESPERA_MS = 8_000

/** Versão do relay, ou null se ele não respondeu. */
async function versaoDoRelay(url: string): Promise<number | null> {
  try {
    const r = await fetch(`${url}/saude`, { signal: AbortSignal.timeout(ESPERA_MS) })
    if (!r.ok) return null
    const { versao } = (await r.json()) as { versao?: unknown }
    return typeof versao === 'number' ? versao : 1
  } catch {
    return null
  }
}

/** Troca a chave do cofre a partir deste aparelho. Devolve se o servidor já recusa a chave antiga. */
export async function trocarChaveDoCofre(cofre: Cofre, senha: string): Promise<{ concluida: boolean }> {
  await cofre.chaveParaPareamento(senha)
  const relay = (await relayConfigurado(cofre)) ?? null
  if (relay) {
    const versao = await versaoDoRelay(relay)
    if (versao === null) throw new Error('O servidor de sincronização não respondeu. A troca precisa de internet para tirar o acesso do outro aparelho. Nada mudou.')
    if (versao < VERSAO_RELAY_MINIMA) throw new Error('O servidor de sincronização está numa versão antiga e não sabe trocar a chave. Atualize a sua cópia do app e tente de novo. Nada mudou.')
  }
  return comRelayLivre(cofre, async () => {
    // Traz antes o que os outros aparelhos já mandaram. Se a chave daqui já foi recusada, não há o que trazer.
    if (relay && !(await chaveRecusada(cofre))) await umaRodada(cofre, new ClienteRelay(relay, cofre.identidade)).catch(ignorarRecusa)
    const convites = cofre.listar('convite').filter((c) => c.dados.status === 'ativo').map((c) => c.id)
    await cofre.trocarChave(senha, { relay, ...(await posicaoNoRelay(cofre)), convites } satisfies Pendencia)
    return { concluida: await terminarNoRelay(cofre, relay) }
  })
}

/**
 * Passa a usar a chave que outro aparelho deste cofre criou (lida do QR code dele). O que só existe neste
 * aparelho é regravado com a chave nova e enviado: nada do que foi escrito aqui antes se perde.
 */
export function adotarChave(cofre: Cofre, senha: string, novo: { chave: Uint8Array<ArrayBuffer>; relay: string | null }): Promise<{ concluida: boolean }> {
  return comRelayLivre(cofre, async () => {
    const anterior = (await relayConfigurado(cofre)) ?? null
    await cofre.trocarChave(senha, { relay: anterior, ...(await posicaoNoRelay(cofre)), convites: [] } satisfies Pendencia, novo.chave)
    const relay = novo.relay ?? anterior
    if (relay && relay !== anterior) await configurarRelay(cofre, relay)
    return { concluida: await terminarNoRelay(cofre, relay) }
  })
}

const ignorarRecusa = async (e: unknown) => {
  if (!(e instanceof ChaveTrocadaEmOutroAparelho)) throw e
}

async function terminarNoRelay(cofre: Cofre, relay: string | null): Promise<boolean> {
  try {
    if (relay) await umaRodada(cofre, new ClienteRelay(relay, cofre.identidade))
    if ((await concluirTrocas(cofre)) && relay) await umaRodada(cofre, new ClienteRelay(relay, cofre.identidade))
  } catch {
    /* sem rede: a sincronização automática termina depois */
  }
  return !(await trocaIncompleta(cofre))
}

/** Falta avisar o servidor (cofre antigo ou convites) de uma troca feita aqui? */
export async function trocaIncompleta(cofre: Cofre): Promise<boolean> {
  return (await cofre.trocasPendentes()).length > 0
}

/** Termina no relay as trocas feitas neste aparelho. Devolve true se há registros novos para enviar. */
export async function concluirTrocas(cofre: Cofre): Promise<boolean> {
  let lista = await cofre.trocasPendentes<Pendencia>()
  let mudou = false
  for (const troca of [...lista]) {
    const { dados } = troca
    if (dados.relay) {
      if (await aposentarCofreAntigo(cofre, troca)) mudou = true
      dados.relay = null
      await cofre.guardarTrocasPendentes(lista)
    }
    for (const id of [...dados.convites]) {
      if (!(await trocarLeituraDoConvite(cofre, id))) continue
      mudou = true
      dados.convites = dados.convites.filter((c) => c !== id)
      await cofre.guardarTrocasPendentes(lista)
    }
    if (dados.convites.length === 0) {
      lista = lista.filter((t) => !mesmoSegredo(t.segredoAntigo, troca.segredoAntigo))
      await cofre.guardarTrocasPendentes(lista)
    }
  }
  return mudou
}

/**
 * Busca o que ainda chegou ao cofre antigo (outro aparelho pode ter enviado durante a troca) e o aposenta.
 * O relay só aposenta se nada chegou depois da última leitura; se chegou, lê de novo.
 */
async function aposentarCofreAntigo(cofre: Cofre, { segredoAntigo, dados }: TrocaPendente<Pendencia>): Promise<boolean> {
  const antigo = new ClienteRelay(dados.relay!, await identidadeRelay(segredoAntigo))
  let { cursor, epoca } = dados
  let aplicados = 0
  try {
    for (let tentativa = 1; tentativa <= TENTATIVAS_APOSENTAR; tentativa++) {
      for (;;) {
        const r = await antigo.receber(cursor)
        if (r.epoca !== epoca) {
          epoca = r.epoca
          if (cursor > 0) {
            cursor = 0
            continue
          }
        }
        aplicados += await cofre.aplicarDeOutraChave(segredoAntigo, r.envelopes)
        cursor = r.cursor
        if (!r.maisDados) break
      }
      if (await antigo.aposentar(cursor)) return aplicados > 0
    }
    // Um aparelho com a chave antiga não para de enviar. O que ele tem continua nele e entra quando ler o QR.
    await antigo.aposentar(null)
  } catch (e) {
    // Já aposentado: outro aparelho deste cofre trocou a chave antes, e buscou o que havia lá.
    if (!cofreAposentado(e)) throw e
  }
  return aplicados > 0
}

/** Devolve true quando não há mais nada a fazer neste convite. */
async function trocarLeituraDoConvite(cofre: Cofre, id: string): Promise<boolean> {
  const item = cofre.obter(id, 'convite')
  if (item?.dados.status !== 'ativo') return true
  if (!item.dados.leituraAnterior) {
    // Num relay antigo a troca não existe: marcar o convite assim deixaria o diário sem ler.
    const versao = await versaoDoRelay(item.dados.relay)
    if (versao === null || versao < VERSAO_RELAY_MINIMA) return false
    const nova = gerarTokenLeitura()
    await cofre.alterar(id, 'convite', (c) => (c.leituraAnterior ? c : { ...c, leitura: nova, leituraAnterior: c.leitura }))
  }
  try {
    await confirmarLeituraNova(cofre, cofre.obter(id, 'convite')!)
    return true
  } catch (e) {
    if (caixaEncerrada(e)) return true
    return false
  }
}

/**
 * Avisa o relay do token de leitura novo, se a troca ficou pela metade. O convite já guarda os dois tokens
 * antes do pedido: parar no meio não deixa a caixa sem dono. Devolve o convite pronto para uso.
 */
export async function confirmarLeituraNova(cofre: Cofre, item: Item<Convite>, buscar?: typeof fetch): Promise<Item<Convite>> {
  const { leitura, leituraAnterior } = item.dados
  if (!leituraAnterior) return item
  const { caixaId } = await identidadeCaixa(item.dados.segredo)
  try {
    await new ClienteCaixa(item.dados.relay, caixaId, leituraAnterior, buscar).trocarLeitura(await hashDoToken(leitura))
  } catch (e) {
    // 403: o relay já tinha trocado e a resposta se perdeu (ou outro aparelho terminou antes).
    if (!(e instanceof ErroCaixa && e.status === 403)) throw e
  }
  return (await cofre.alterar(item.id, 'convite', (c) => ({ ...c, leituraAnterior: undefined }))) ?? item
}
