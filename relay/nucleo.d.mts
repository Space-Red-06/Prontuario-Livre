// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface EnvelopeRelay {
  id: string
  hlc: string
  iv: string
  ct: string
}

export interface PaginaRelay {
  envelopes: EnvelopeRelay[]
  cursor: number
  maisDados: boolean
  /** Muda quando o cofre é apagado e registrado de novo: o cliente volta o cursor a zero. */
  epoca?: string
}

/** Onde o relay guarda os envelopes. Cada operação precisa ser atômica por cofre. */
export interface ArmazemRelay {
  ler(cofreId: string, tokenHash: string, desde: number, limite: number): Promise<PaginaRelay | 'proibido' | 'aposentado' | null>
  gravar(cofreId: string, tokenHash: string, envelopes: EnvelopeRelay[]): Promise<number | 'proibido' | 'aposentado'>
  /** Apaga o cofre inteiro. Um envio depois disso registra o cofre de novo. */
  apagar(cofreId: string, tokenHash: string): Promise<true | 'proibido' | 'aposentado' | null>
  /** Apaga os envelopes e recusa este cofre daqui em diante. { cursor } = chegou algo depois de `ate`. */
  aposentar(cofreId: string, tokenHash: string, ate: number | null): Promise<true | 'proibido' | { cursor: number }>
}

export const LIMITE_CORPO: number
export const LIMITE_ENVELOPES_POR_ENVIO: number
export const LIMITE_PAGINA: number
export const SERVICO: string
export const VERSAO_RELAY: number

export class ErroHttp extends Error {
  readonly status: number
  constructor(status: number, mensagem: string)
}

export const FUTURO_MAXIMO_MS: number
export function hlcNoFuturo(hlc: string, agora?: number): boolean
export function envelopeValido(e: unknown): e is EnvelopeRelay
export function lerEnvelopes(texto: string): EnvelopeRelay[]
export function hashToken(token: string): Promise<string>
export function mesmoHash(a: string, b: string): boolean
export function aplicarEnvelopes(estado: { seq: number; itens: Map<string, { seq: number; env: EnvelopeRelay }> }, envelopes: EnvelopeRelay[]): boolean
export function respostaDeErro(e: unknown, origem?: string): Response
export function tratarRequisicao(request: Request, armazem: ArmazemRelay, opcoes?: { origem?: string }): Promise<Response>
