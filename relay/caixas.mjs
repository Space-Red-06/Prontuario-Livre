// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

// Caixa de entrada do diário da paciente (ver docs/DIARIO.md).
// A paciente deposita envelopes cifrados para a chave pública da psicóloga; a psicóloga lê e apaga.
// Dois tokens por caixa: escrita (vai no link do convite, fica com a paciente) e leitura (só a psicóloga).
// O relay guarda só os hashes dos tokens e os envelopes { id, hlc, iv, ct }, sem conseguir ler nada.
// Como o núcleo, só usa APIs padrão da web, e quem guarda é o "armazém" recebido como parâmetro.

import { ErroHttp, LIMITE_CORPO, LIMITE_PAGINA, envelopeValido, hashToken, hlcNoFuturo } from './nucleo.mjs'

/** O token de escrita sai do aparelho da psicóloga, então os limites são menores que os do cofre. */
export const LIMITE_ENVELOPES_CAIXA = 2000
export const LIMITE_CT_CAIXA = 90_000
export const LIMITE_ENVIO_CAIXA = 200

const RE_CAIXA = /^[A-Za-z0-9_-]{16,64}$/
const RE_TOKEN = /^Bearer ([A-Za-z0-9_-]{16,128})$/
const RE_HASH = /^[0-9a-f]{64}$/
const ROTA_CAIXA = /^(?:\/api)?\/v1\/caixas\/([^/]+)(\/envelopes|\/leitura)?$/

/** true se o caminho é de uma caixa de entrada (e não do cofre). */
export function ehRotaCaixa(pathname) {
  return ROTA_CAIXA.test(pathname)
}

function responder(status, corpo, origem) {
  const headers = {
    'Access-Control-Allow-Origin': origem,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  }
  if (corpo === undefined) return new Response(null, { status, headers })
  return new Response(JSON.stringify(corpo), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } })
}

async function lerJson(request) {
  const declarado = Number(request.headers.get('content-length') ?? 0)
  if (declarado > LIMITE_CORPO) throw new ErroHttp(413, 'Corpo grande demais')
  const texto = await request.text()
  if (texto.length > LIMITE_CORPO) throw new ErroHttp(413, 'Corpo grande demais')
  try {
    return JSON.parse(texto)
  } catch {
    throw new ErroHttp(400, 'JSON inválido')
  }
}

function lerEnvelopesCaixa(corpo) {
  const envelopes = corpo?.envelopes
  const validos =
    Array.isArray(envelopes) &&
    envelopes.length > 0 &&
    envelopes.length <= LIMITE_ENVIO_CAIXA &&
    envelopes.every((e) => envelopeValido(e) && e.ct.length <= LIMITE_CT_CAIXA)
  if (!validos) throw new ErroHttp(400, 'Envelopes inválidos')
  const agora = Date.now()
  if (envelopes.some((e) => hlcNoFuturo(e.hlc, agora))) throw new ErroHttp(400, 'Registro com data no futuro: confira a data e a hora do celular')
  return envelopes.map(({ id, hlc, iv, ct }) => ({ id, hlc, iv, ct }))
}

function inteiro(url, nome) {
  return Math.max(0, Number.parseInt(url.searchParams.get(nome) ?? '0', 10) || 0)
}

/**
 * Trata uma requisição a /v1/caixas/... O armazém tem seis operações, cada uma atômica por caixa:
 * - criar(caixaId, leituraHash, escritaHash): 'proibido' ou true. A primeira chamada registra a leitura;
 *   as seguintes, com a mesma leitura, trocam o hash de escrita.
 * - gravar(caixaId, escritaHash, envelopes, limite): 'inexistente' | 'proibido' | 'cheia' | cursor.
 * - ler(caixaId, leituraHash, desde, limite): null | 'proibido' | { envelopes, cursor, maisDados }.
 * - apagarAte(caixaId, leituraHash, ate): null | 'proibido' | quantos sobraram.
 * - trocarLeitura(caixaId, leituraHash, novaHash): null | 'proibido' | true. Tira a leitura de um aparelho perdido.
 * - encerrar(caixaId, leituraHash): null | 'proibido' | true.
 */
export async function tratarCaixa(request, caixas, { origem = '*' } = {}) {
  try {
    if (request.method === 'OPTIONS') return responder(204, undefined, origem)
    const url = new URL(request.url)
    const rota = ROTA_CAIXA.exec(url.pathname)
    if (!rota) throw new ErroHttp(404, 'Rota não encontrada')
    const [, caixaId, recurso] = rota
    const envelopes = recurso === '/envelopes'
    if (!RE_CAIXA.test(caixaId)) throw new ErroHttp(400, 'Caixa inválida')
    const token = RE_TOKEN.exec(request.headers.get('authorization') ?? '')?.[1]
    if (!token) throw new ErroHttp(401, 'Token ausente')
    const tokenHash = await hashToken(token)
    const proibido = () => new ErroHttp(403, 'Token não confere com esta caixa')
    const inexistente = () => new ErroHttp(410, 'Convite encerrado ou inexistente')

    if (recurso === '/leitura') {
      if (request.method !== 'PUT') throw new ErroHttp(405, 'Método não permitido')
      const nova = (await lerJson(request))?.leitura
      if (typeof nova !== 'string' || !RE_HASH.test(nova)) throw new ErroHttp(400, 'Hash de leitura inválido')
      const r = await caixas.trocarLeitura(caixaId, tokenHash, nova)
      if (r === null) throw inexistente()
      if (r === 'proibido') throw proibido()
      return responder(200, { ok: true }, origem)
    }

    if (!envelopes && request.method === 'PUT') {
      const escrita = (await lerJson(request))?.escrita
      if (typeof escrita !== 'string' || !RE_HASH.test(escrita)) throw new ErroHttp(400, 'Hash de escrita inválido')
      if (escrita === tokenHash) throw new ErroHttp(400, 'Leitura e escrita precisam ser tokens diferentes')
      const r = await caixas.criar(caixaId, tokenHash, escrita)
      if (r === 'proibido') throw proibido()
      return responder(200, { ok: true }, origem)
    }

    if (!envelopes && request.method === 'DELETE') {
      const r = await caixas.encerrar(caixaId, tokenHash)
      if (r === 'proibido') throw proibido()
      return responder(200, { ok: true, existia: r === true }, origem)
    }

    if (envelopes && request.method === 'POST') {
      const lista = lerEnvelopesCaixa(await lerJson(request))
      const r = await caixas.gravar(caixaId, tokenHash, lista, LIMITE_ENVELOPES_CAIXA)
      if (r === 'inexistente') throw inexistente()
      if (r === 'proibido') throw proibido()
      if (r === 'cheia') throw new ErroHttp(507, 'Caixa cheia: a psicóloga precisa abrir o Prontuário Livre para receber os registros')
      return responder(200, { ok: true, cursor: r }, origem)
    }

    if (envelopes && request.method === 'GET') {
      const r = await caixas.ler(caixaId, tokenHash, inteiro(url, 'desde'), LIMITE_PAGINA)
      if (r === null) throw inexistente()
      if (r === 'proibido') throw proibido()
      return responder(200, r, origem)
    }

    if (envelopes && request.method === 'DELETE') {
      const r = await caixas.apagarAte(caixaId, tokenHash, inteiro(url, 'ate'))
      if (r === null) throw inexistente()
      if (r === 'proibido') throw proibido()
      return responder(200, { ok: true, restantes: r }, origem)
    }

    throw new ErroHttp(405, 'Método não permitido')
  } catch (e) {
    if (!(e instanceof ErroHttp)) console.error(e)
    const status = e instanceof ErroHttp ? e.status : 500
    return responder(status, { erro: e instanceof ErroHttp ? e.message : 'Erro interno' }, origem)
  }
}

/**
 * Referência em memória das regras de uma caixa: { leitura, escrita, seq, itens: Map<id, { seq, env }> }.
 * O armazém em arquivos do relay Node usa estas funções; o Worker faz o mesmo em SQL.
 */
export const regrasCaixa = {
  gravar(caixa, envelopes, limite) {
    let mudou = false
    for (const env of envelopes) {
      const atual = caixa.itens.get(env.id)
      if (atual && atual.env.hlc >= env.hlc) continue
      if (!atual && caixa.itens.size >= limite) return { mudou, cheia: true }
      caixa.seq++
      caixa.itens.set(env.id, { seq: caixa.seq, env })
      mudou = true
    }
    return { mudou, cheia: false }
  },
  ler(caixa, desde, limite) {
    const novos = [...caixa.itens.values()].filter((i) => i.seq > desde).sort((a, b) => a.seq - b.seq)
    const pagina = novos.slice(0, limite)
    return { envelopes: pagina.map((i) => i.env), cursor: pagina.length ? pagina.at(-1).seq : desde, maisDados: novos.length > pagina.length }
  },
  apagarAte(caixa, ate) {
    let mudou = false
    for (const [id, i] of caixa.itens) {
      if (i.seq <= ate) {
        caixa.itens.delete(id)
        mudou = true
      }
    }
    return mudou
  },
}
