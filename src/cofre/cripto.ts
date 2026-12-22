// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { deBase64Url, paraBase64Url } from './base64'

/**
 * Criptografia do cofre, toda com a WebCrypto do navegador (sem bibliotecas de terceiros).
 *
 * - Chave do cofre: 32 bytes aleatórios. Cifra cada registro com AES-GCM 256.
 * - Senha do aparelho: PBKDF2-SHA-256 (600 mil iterações) gera a chave que embrulha a chave do cofre.
 * - Identidade no relay: derivada da chave do cofre por HKDF, para o relay nunca receber a chave.
 *
 * Segredo do cofre é o que a senha embrulha e o QR leva: a chave de 32 bytes ou, depois de uma troca de
 * chave, 64 bytes (chave nova + chave de ids). A chave de ids continua a do cofre original: se mudasse com a
 * troca, o mesmo dia do diário ganharia outro id e entraria duplicado.
 */

const enc = new TextEncoder()
const dec = new TextDecoder()

export const ITERACOES_PBKDF2 = 600_000

export interface ChaveEmbrulhada {
  versao: 1
  iteracoes: number
  sal: string
  iv: string
  ct: string
}

export interface Envelope {
  id: string
  hlc: string
  iv: string
  ct: string
}

export function bytesAleatorios(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n))
}

export function gerarChaveCofre(): Uint8Array<ArrayBuffer> {
  return bytesAleatorios(TAMANHO_CHAVE)
}

const TAMANHO_CHAVE = 32

export function segredoValido(segredo: Uint8Array): boolean {
  return segredo.length === TAMANHO_CHAVE || segredo.length === 2 * TAMANHO_CHAVE
}

/** O segredo já passou por uma troca de chave (leva a chave de ids junto)? */
export function segredoTrocado(segredo: Uint8Array): boolean {
  return segredo.length === 2 * TAMANHO_CHAVE
}

/** A parte do segredo que cifra os registros e gera a identidade no relay. */
export function chaveDoSegredo(segredo: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (!segredoValido(segredo)) throw new Error('Chave de cofre inválida.')
  return segredo.slice(0, TAMANHO_CHAVE)
}

/** Segredo novo para o mesmo cofre: chave aleatória, com a chave de ids de sempre. */
export async function gerarSegredoNovo(atual: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const novo = new Uint8Array(2 * TAMANHO_CHAVE)
  novo.set(gerarChaveCofre())
  novo.set(await bytesDeIds(atual), TAMANHO_CHAVE)
  return novo
}

const mesmosBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i])

/** Dois segredos do mesmo cofre, antes e depois de trocas de chave? A chave de ids não muda e responde isso. */
export async function mesmoCofre(a: Uint8Array<ArrayBuffer>, b: Uint8Array<ArrayBuffer>): Promise<boolean> {
  return mesmosBytes(await bytesDeIds(a), await bytesDeIds(b))
}

export function mesmoSegredo(a: Uint8Array, b: Uint8Array): boolean {
  return mesmosBytes(a, b)
}

export async function importarChaveAes(bruta: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', bruta, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

async function chaveDaSenha(senha: string, sal: Uint8Array<ArrayBuffer>, iteracoes: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function embrulharChave(bruta: Uint8Array<ArrayBuffer>, senha: string, iteracoes = ITERACOES_PBKDF2): Promise<ChaveEmbrulhada> {
  const sal = bytesAleatorios(16)
  const iv = bytesAleatorios(12)
  const kek = await chaveDaSenha(senha, sal, iteracoes)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, bruta))
  return { versao: 1, iteracoes, sal: paraBase64Url(sal), iv: paraBase64Url(iv), ct: paraBase64Url(ct) }
}

export class SenhaIncorreta extends Error {
  constructor() {
    super('Senha incorreta')
  }
}

export async function desembrulharChave(e: ChaveEmbrulhada, senha: string): Promise<Uint8Array<ArrayBuffer>> {
  const kek = await chaveDaSenha(senha, deBase64Url(e.sal), e.iteracoes)
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64Url(e.iv) }, kek, deBase64Url(e.ct)))
  } catch {
    throw new SenhaIncorreta()
  }
}

const aad = (id: string, hlc: string) => enc.encode(`${id}|${hlc}`)

export async function cifrar(chave: CryptoKey, id: string, hlc: string, conteudo: unknown): Promise<Envelope> {
  const iv = bytesAleatorios(12)
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(id, hlc) }, chave, enc.encode(JSON.stringify(conteudo))))
  return { id, hlc, iv: paraBase64Url(iv), ct: paraBase64Url(ct) }
}

export async function decifrar<T = unknown>(chave: CryptoKey, e: Envelope): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64Url(e.iv), additionalData: aad(e.id, e.hlc) }, chave, deBase64Url(e.ct))
  return JSON.parse(dec.decode(pt)) as T
}

export interface IdentidadeRelay {
  cofreId: string
  token: string
}

export async function identidadeRelay(segredo: Uint8Array<ArrayBuffer>): Promise<IdentidadeRelay> {
  const base = await crypto.subtle.importKey('raw', chaveDoSegredo(segredo), 'HKDF', false, ['deriveBits'])
  const derivar = async (info: string) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }, base, 128))
  return { cofreId: paraBase64Url(await derivar('prontuario-livre/relay/cofre-id')), token: paraBase64Url(await derivar('prontuario-livre/relay/token')) }
}

async function bytesDeIds(segredo: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (segredoTrocado(segredo)) return segredo.slice(TAMANHO_CHAVE)
  const base = await crypto.subtle.importKey('raw', chaveDoSegredo(segredo), 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('prontuario-livre/cofre/ids') }, base, 256))
}

/**
 * Chave para ids determinísticos de registros (HMAC-SHA-256), derivada da chave original do cofre: todos os
 * aparelhos pareados chegam à mesma, e o relay, que não tem a chave, não liga o id ao que o gerou.
 */
export async function chaveDeIds(segredo: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', await bytesDeIds(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
}

/** HMAC do texto no formato de um UUID v4: no relay, igual aos ids aleatórios (crypto.randomUUID). */
export async function idComoUuid(chave: CryptoKey, texto: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', chave, enc.encode(texto))).slice(0, 16)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
