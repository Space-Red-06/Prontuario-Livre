// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import Dexie, { type Table } from 'dexie'
import type { Envelope } from './cripto'

/** Envelope como fica no disco: `pendente` = 1 enquanto não foi enviado ao relay. */
export interface EnvelopeLocal extends Envelope {
  pendente: 0 | 1
}

interface Meta {
  chave: string
  valor: unknown
}

export interface Armazenamento {
  lerMeta<T>(chave: string): Promise<T | undefined>
  gravarMeta(chave: string, valor: unknown): Promise<void>
  apagarMeta(chave: string): Promise<void>
  /** Valores de todas as chaves que começam com `prefixo`. */
  metasComPrefixo<T>(prefixo: string): Promise<T[]>
  todos(): Promise<EnvelopeLocal[]>
  obter(id: string): Promise<EnvelopeLocal | undefined>
  /** Grava os envelopes, menos os que já têm no disco uma versão igual ou mais nova (HLC maior vence). */
  gravar(envelopes: EnvelopeLocal[]): Promise<void>
  pendentes(): Promise<EnvelopeLocal[]>
  /** Tira a marca de pendente só se o envelope não mudou desde o envio. */
  marcarEnviados(enviados: Pick<Envelope, 'id' | 'hlc'>[]): Promise<void>
  /** Marca tudo como pendente, para mandar de novo a um relay que não tem os envelopes. */
  marcarTodosPendentes(): Promise<void>
  apagarTudo(): Promise<void>
  /** Avisa as outras abas e janelas deste aparelho que estes registros mudaram no disco. */
  avisarMudanca(ids: string[]): void
  /** Ouve os avisos das outras abas e janelas. Devolve a função que para de ouvir. */
  aoMudarEmOutraAba(f: (ids: string[]) => void): () => void
}

class BancoProntuario extends Dexie {
  envelopes!: Table<EnvelopeLocal, string>
  meta!: Table<Meta, string>

  constructor(nome: string) {
    super(nome)
    this.version(1).stores({ envelopes: 'id, pendente', meta: 'chave' })
  }
}

export class ArmazenamentoIndexedDB implements Armazenamento {
  private db: BancoProntuario
  private readonly nome: string
  private canal: BroadcastChannel | null = null

  constructor(nome = 'prontuario-livre') {
    this.nome = nome
    this.db = new BancoProntuario(nome)
  }

  private abrirCanal(): BroadcastChannel | null {
    if (!this.canal && typeof BroadcastChannel === 'function') this.canal = new BroadcastChannel(`${this.nome}:mudancas`)
    return this.canal
  }

  avisarMudanca(ids: string[]) {
    if (ids.length) this.abrirCanal()?.postMessage(ids)
  }

  aoMudarEmOutraAba(f: (ids: string[]) => void) {
    const canal = this.abrirCanal()
    if (!canal) return () => undefined
    const ouvir = (e: MessageEvent) => {
      if (Array.isArray(e.data)) f(e.data.filter((x): x is string => typeof x === 'string'))
    }
    canal.addEventListener('message', ouvir)
    return () => {
      canal.removeEventListener('message', ouvir)
      canal.close()
      if (this.canal === canal) this.canal = null
    }
  }

  async lerMeta<T>(chave: string) {
    return (await this.db.meta.get(chave))?.valor as T | undefined
  }

  async gravarMeta(chave: string, valor: unknown) {
    await this.db.meta.put({ chave, valor })
  }

  async apagarMeta(chave: string) {
    await this.db.meta.delete(chave)
  }

  async metasComPrefixo<T>(prefixo: string) {
    return (await this.db.meta.where('chave').startsWith(prefixo).toArray()).map((m) => m.valor as T)
  }

  todos() {
    return this.db.envelopes.toArray()
  }

  obter(id: string) {
    return this.db.envelopes.get(id)
  }

  async gravar(envelopes: EnvelopeLocal[]) {
    const maisNovos = new Map<string, EnvelopeLocal>()
    for (const e of envelopes) {
      const outro = maisNovos.get(e.id)
      if (!outro || outro.hlc < e.hlc) maisNovos.set(e.id, e)
    }
    const lista = [...maisNovos.values()]
    // Comparar e gravar na mesma transação: outra aba pode ter gravado o mesmo registro nesse meio-tempo.
    await this.db.transaction('rw', this.db.envelopes, async () => {
      const atuais = await this.db.envelopes.bulkGet(lista.map((e) => e.id))
      await this.db.envelopes.bulkPut(lista.filter((e, i) => !(atuais[i] && atuais[i].hlc >= e.hlc)))
    })
  }

  pendentes() {
    return this.db.envelopes.where('pendente').equals(1).toArray()
  }

  async marcarEnviados(enviados: Pick<Envelope, 'id' | 'hlc'>[]) {
    await this.db.transaction('rw', this.db.envelopes, async () => {
      for (const e of enviados) {
        const atual = await this.db.envelopes.get(e.id)
        if (atual && atual.hlc === e.hlc) await this.db.envelopes.update(e.id, { pendente: 0 })
      }
    })
  }

  async marcarTodosPendentes() {
    await this.db.envelopes.where('pendente').equals(0).modify({ pendente: 1 })
  }

  async apagarTudo() {
    await this.db.transaction('rw', this.db.envelopes, this.db.meta, async () => {
      await this.db.envelopes.clear()
      await this.db.meta.clear()
    })
  }
}
