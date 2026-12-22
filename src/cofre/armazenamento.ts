// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import Dexie, { type Table } from 'dexie'
import type { Envelope } from './cripto'

/** Envelope como fica no disco: `pendente` = 1 enquanto não foi enviado ao relay. */
export interface EnvelopeLocal extends Envelope {
  pendente: 0 | 1
}

/** Id do cofre dono do que está no disco. Muda quando a chave é trocada ou o cofre é apagado e refeito. */
export const META_COFRE = 'cofre-id'

/** Outra aba ou janela trocou a chave (ou apagou o cofre): nada pode ser gravado com a chave que está aqui. */
export class CofreMudouEmOutraJanela extends Error {
  constructor() {
    super('O cofre deste aparelho mudou em outra janela do app. Bloqueie e abra de novo.')
  }
}

/** Algum registro mudou no disco enquanto a troca de chave regravava tudo. */
export class MudouDuranteATroca extends Error {}

export interface TrocaDeChave {
  /** Versão de cada registro que foi lida para regravar: o disco precisa continuar igual. */
  lidos: Pick<Envelope, 'id' | 'hlc'>[]
  envelopes: EnvelopeLocal[]
  metas: Record<string, unknown>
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
  /**
   * Grava os envelopes, menos os que já têm no disco uma versão igual ou mais nova (HLC maior vence).
   * Com `cofreId`, só grava se o disco ainda é desse cofre.
   */
  gravar(envelopes: EnvelopeLocal[], cofreId?: string): Promise<void>
  pendentes(): Promise<EnvelopeLocal[]>
  /** Tira a marca de pendente só se o envelope não mudou desde o envio. */
  marcarEnviados(enviados: Pick<Envelope, 'id' | 'hlc'>[], cofreId?: string): Promise<void>
  /** Marca tudo como pendente, para mandar de novo a um relay que não tem os envelopes. */
  marcarTodosPendentes(): Promise<void>
  apagarTudo(): Promise<void>
  /** Regrava todos os registros e as metas numa transação só: ou troca tudo, ou não muda nada. */
  trocarTudo(troca: TrocaDeChave, cofreId: string): Promise<void>
  /** Marca esta aba como dona de um cofre aberto. Devolve a função que solta. */
  segurarAba(): Promise<() => void>
  /** Há outra aba ou janela com o cofre aberto? (false quando o navegador não sabe responder) */
  outraAbaAberta(): Promise<boolean>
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
  /** Quantos cofres esta aba tem abertos neste banco. */
  private travas = 0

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

  private async conferirDono(cofreId: string | undefined) {
    if (cofreId !== undefined && (await this.db.meta.get(META_COFRE))?.valor !== cofreId) throw new CofreMudouEmOutraJanela()
  }

  async segurarAba() {
    const travas = globalThis.navigator?.locks
    if (!travas) return () => undefined
    let soltar = () => undefined as void
    await new Promise<void>((pronta) => {
      // A trava só serve para avisar na troca de chave: se o navegador demorar, o cofre abre sem ela.
      setTimeout(pronta, 500)
      void travas
        .request(`${this.nome}:aberto`, { mode: 'shared' }, () => {
          pronta()
          return new Promise<void>((r) => (soltar = r))
        })
        .catch(() => pronta())
    })
    this.travas++
    return () => {
      this.travas--
      soltar()
    }
  }

  async outraAbaAberta() {
    const { held = [] } = (await globalThis.navigator?.locks?.query()) ?? {}
    return held.filter((t) => t.name === `${this.nome}:aberto`).length > this.travas
  }

  async trocarTudo({ lidos, envelopes, metas }: TrocaDeChave, cofreId: string) {
    await this.db.transaction('rw', this.db.envelopes, this.db.meta, async () => {
      await this.conferirDono(cofreId)
      const atuais = new Map((await this.db.envelopes.toArray()).map((e) => [e.id, e.hlc]))
      if (atuais.size !== lidos.length || lidos.some((l) => atuais.get(l.id) !== l.hlc)) throw new MudouDuranteATroca()
      await this.db.envelopes.bulkPut(envelopes)
      await this.db.meta.bulkPut(Object.entries(metas).map(([chave, valor]) => ({ chave, valor })))
    })
  }

  async gravar(envelopes: EnvelopeLocal[], cofreId?: string) {
    const maisNovos = new Map<string, EnvelopeLocal>()
    for (const e of envelopes) {
      const outro = maisNovos.get(e.id)
      if (!outro || outro.hlc < e.hlc) maisNovos.set(e.id, e)
    }
    const lista = [...maisNovos.values()]
    // Comparar e gravar na mesma transação: outra aba pode ter gravado o mesmo registro nesse meio-tempo.
    await this.db.transaction('rw', this.db.envelopes, this.db.meta, async () => {
      await this.conferirDono(cofreId)
      const atuais = await this.db.envelopes.bulkGet(lista.map((e) => e.id))
      await this.db.envelopes.bulkPut(lista.filter((e, i) => !(atuais[i] && atuais[i].hlc >= e.hlc)))
    })
  }

  pendentes() {
    return this.db.envelopes.where('pendente').equals(1).toArray()
  }

  async marcarEnviados(enviados: Pick<Envelope, 'id' | 'hlc'>[], cofreId?: string) {
    await this.db.transaction('rw', this.db.envelopes, this.db.meta, async () => {
      await this.conferirDono(cofreId)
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
