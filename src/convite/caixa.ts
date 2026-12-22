// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Envelope } from '../cofre/cripto'

/** Cliente HTTP da caixa de entrada do diário no relay (rotas em relay/caixas.mjs). */

export interface PaginaCaixa {
  envelopes: Envelope[]
  cursor: number
  maisDados: boolean
}

export class ErroCaixa extends Error {
  readonly status: number
  constructor(status: number, mensagem: string) {
    super(mensagem)
    this.status = status
  }
}

/**
 * A caixa não existe mais: o convite foi encerrado (ou nunca foi criado). Só o 410, que o relay usa para
 * isso; um 404 vem de proxy, endereço errado ou implantação e não pode encerrar o diário de vez.
 */
export const caixaEncerrada = (e: unknown) => e instanceof ErroCaixa && e.status === 410

export class ClienteCaixa {
  private readonly base: string
  private readonly caixaId: string
  private readonly token: string
  private readonly buscar: typeof fetch

  constructor(base: string, caixaId: string, token: string, buscar: typeof fetch = (...a) => fetch(...a)) {
    this.base = base.replace(/\/+$/, '')
    this.caixaId = caixaId
    this.token = token
    this.buscar = buscar
  }

  private url(sufixo = '') {
    return `${this.base}/v1/caixas/${this.caixaId}${sufixo}`
  }

  private async pedir<T>(url: string, init: RequestInit = {}): Promise<T> {
    const resp = await this.buscar(url, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json', ...init.headers },
    })
    if (!resp.ok) {
      let mensagem = `Relay respondeu ${resp.status}`
      try {
        mensagem = ((await resp.json()) as { erro?: string }).erro ?? mensagem
      } catch {
        /* corpo sem JSON */
      }
      throw new ErroCaixa(resp.status, mensagem)
    }
    return (await resp.json()) as T
  }

  /** Psicóloga: cria a caixa (ou atualiza o token de escrita). */
  async criar(hashEscrita: string): Promise<void> {
    await this.pedir(this.url(), { method: 'PUT', body: JSON.stringify({ escrita: hashEscrita }) })
  }

  /** Paciente: deposita envelopes. */
  async enviar(envelopes: Envelope[]): Promise<number> {
    return (await this.pedir<{ cursor: number }>(this.url('/envelopes'), { method: 'POST', body: JSON.stringify({ envelopes }) })).cursor
  }

  /** Psicóloga: lê o que chegou depois do cursor. */
  receber(desde: number): Promise<PaginaCaixa> {
    return this.pedir<PaginaCaixa>(this.url(`/envelopes?desde=${desde}`))
  }

  /** Psicóloga: apaga da caixa o que já foi importado (sequência até `ate`). */
  async confirmar(ate: number): Promise<void> {
    await this.pedir(this.url(`/envelopes?ate=${ate}`), { method: 'DELETE' })
  }

  /** Psicóloga: troca o token de leitura (recebe o hash do novo). O antigo, num aparelho perdido, para de ler. */
  async trocarLeitura(hashNova: string): Promise<void> {
    await this.pedir(this.url('/leitura'), { method: 'PUT', body: JSON.stringify({ leitura: hashNova }) })
  }

  /** Psicóloga: encerra o convite e apaga a caixa. */
  async encerrar(): Promise<void> {
    await this.pedir(this.url(), { method: 'DELETE' })
  }
}
