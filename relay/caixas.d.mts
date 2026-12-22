// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { EnvelopeRelay, PaginaRelay } from './nucleo.mjs'

/** Onde o relay guarda as caixas de entrada do diário. Cada operação precisa ser atômica por caixa. */
export interface ArmazemCaixas {
  criar(caixaId: string, leituraHash: string, escritaHash: string): Promise<true | 'proibido'>
  gravar(caixaId: string, escritaHash: string, envelopes: EnvelopeRelay[], limite: number): Promise<number | 'inexistente' | 'proibido' | 'cheia'>
  ler(caixaId: string, leituraHash: string, desde: number, limite: number): Promise<PaginaRelay | 'proibido' | null>
  apagarAte(caixaId: string, leituraHash: string, ate: number): Promise<number | 'proibido' | null>
  trocarLeitura(caixaId: string, leituraHash: string, novaHash: string): Promise<true | 'proibido' | null>
  encerrar(caixaId: string, leituraHash: string): Promise<true | 'proibido' | null>
}

export interface EstadoCaixa {
  leitura: string
  escrita: string
  seq: number
  itens: Map<string, { seq: number; env: EnvelopeRelay }>
}

export const LIMITE_ENVELOPES_CAIXA: number
export const LIMITE_CT_CAIXA: number
export const LIMITE_ENVIO_CAIXA: number
export function ehRotaCaixa(pathname: string): boolean
export function tratarCaixa(request: Request, caixas: ArmazemCaixas, opcoes?: { origem?: string }): Promise<Response>
export const regrasCaixa: {
  gravar(caixa: EstadoCaixa, envelopes: EnvelopeRelay[], limite: number): { mudou: boolean; cheia: boolean }
  ler(caixa: EstadoCaixa, desde: number, limite: number): PaginaRelay
  apagarAte(caixa: EstadoCaixa, ate: number): boolean
}
