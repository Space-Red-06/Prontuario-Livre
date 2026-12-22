// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import Dexie, { type Table } from 'dexie'
import { deBase64Url, paraBase64Url } from '../cofre/base64'
import { cifrar, decifrar, desembrulharChave, embrulharChave, gerarChaveCofre, importarChaveAes, bytesAleatorios, ITERACOES_PBKDF2, type ChaveEmbrulhada, type Envelope } from '../cofre/cripto'
import { hlcNoFuturo, RelogioHLC } from '../cofre/hlc'
import { caixaEncerrada, ClienteCaixa } from '../convite/caixa'
import { cifrarParaConvite, idDoDiaNaCaixa, identidadeCaixa } from '../convite/cripto'
import type { DadosConvite } from '../convite/link'
import { mudancasDoTermo, VERSAO_TERMO } from '../convite/termo'
import { ID_CONSENTIMENTO, ID_SAIDA, type ConteudoCaixa, type EntradaDiario } from '../convite/tipos'
import { csvCampo } from '../domain/csv'
import type { DiaISO } from '../domain/datas'

/**
 * Núcleo do app da paciente: guarda os dias cifrados no aparelho e uma fila de envelopes já cifrados
 * para a psicóloga, que sai quando houver internet. Ver docs/DIARIO.md.
 */

interface Meta {
  chave: string
  valor: unknown
}

interface DiaGuardado {
  data: DiaISO
  hlc: string
  iv: string
  ct: string
}

class BancoDiario extends Dexie {
  dias!: Table<DiaGuardado, string>
  fila!: Table<Envelope, string>
  meta!: Table<Meta, string>

  constructor(nome: string) {
    super(nome)
    this.version(1).stores({ dias: 'data', fila: 'id', meta: 'chave' })
  }
}

/** O que o aparelho guarda sobre o convite. */
export interface ConfigDiario extends DadosConvite {
  caixaId: string
  escrita: string
  aceitoEm: string
  /** Versão do termo no aceite. Falta nos diários aceitos antes da versão 3. */
  versaoTermo?: number
  aparelho: string
}

export const versaoAceita = (c: Pick<ConfigDiario, 'versaoTermo'>): number => c.versaoTermo ?? 2

export type ProtecaoChave = { tipo: 'pin'; embrulho: ChaveEmbrulhada } | { tipo: 'sem-pin'; chave: string }

/** O dia como está na tela, antes de salvar. */
export type DiaEmEdicao = Omit<EntradaDiario, 'tipo' | 'preenchidoEm'>

export type EstadoEnvio = 'enviado' | 'pendente' | 'encerrado'

const META_CONFIG = 'config'
const META_CHAVE = 'chave'
const META_ULTIMO_ENVIO = 'ultimo-envio'
const META_ENCERRADO = 'encerrado'
const META_TERMO_VISTO = 'termo-visto'
const META_RASCUNHO = 'rascunho:'
const LOTE = 100

export interface OpcoesDiario {
  nomeBanco?: string
  iteracoes?: number
  buscar?: typeof fetch
}

export class ErroPin extends Error {
  constructor() {
    super('PIN incorreto')
  }
}

/** Banco do aparelho, antes de abrir o diário: diz se já há convite e se pede PIN. */
export class Aparelho {
  readonly db: BancoDiario
  readonly opcoes: OpcoesDiario

  constructor(opcoes: OpcoesDiario = {}) {
    this.opcoes = opcoes
    this.db = new BancoDiario(opcoes.nomeBanco ?? 'prontuario-livre-diario')
  }

  private async meta<T>(chave: string): Promise<T | undefined> {
    return (await this.db.meta.get(chave))?.valor as T | undefined
  }

  async situacao(): Promise<'sem-convite' | 'pede-pin' | 'aberto'> {
    const protecao = await this.meta<ProtecaoChave>(META_CHAVE)
    if (!protecao || !(await this.meta<ConfigDiario>(META_CONFIG))) return 'sem-convite'
    return protecao.tipo === 'pin' ? 'pede-pin' : 'aberto'
  }

  /** Aceite do convite: grava a configuração, a chave local e põe o aceite do termo na fila. */
  async aceitar(convite: DadosConvite, pin: string | null): Promise<Diario> {
    // O PIN protege de quem pega o celular por pouco tempo. Não protege de quem copia o banco do navegador:
    // com 6 dígitos são só 10^6 tentativas, e uma placa de vídeo testa todas, mesmo com PBKDF2 a 600 mil
    // iterações, em minutos ou horas. Por isso o termo e a tela do PIN não prometem mais do que isso.
    if (pin !== null && !/^\d{6,8}$/.test(pin)) throw new Error('O PIN precisa ter de 6 a 8 números.')
    if ((await this.situacao()) !== 'sem-convite') throw new Error('Este aparelho já tem um diário.')
    const { caixaId, escrita } = await identidadeCaixa(convite.segredo)
    const bruta = gerarChaveCofre()
    const protecao: ProtecaoChave = pin
      ? { tipo: 'pin', embrulho: await embrulharChave(bruta, pin, this.opcoes.iteracoes ?? ITERACOES_PBKDF2) }
      : { tipo: 'sem-pin', chave: paraBase64Url(bruta) }
    const config: ConfigDiario = { ...convite, caixaId, escrita, aceitoEm: new Date().toISOString(), versaoTermo: VERSAO_TERMO, aparelho: paraBase64Url(bytesAleatorios(6)) }
    await this.db.transaction('rw', this.db.meta, async () => {
      await this.db.meta.put({ chave: META_CONFIG, valor: config })
      await this.db.meta.put({ chave: META_CHAVE, valor: protecao })
    })
    const diario = await Diario.carregar(this, config, bruta)
    await diario.enfileirar(ID_CONSENTIMENTO, { tipo: 'consentimento', versao: VERSAO_TERMO, aceitoEm: config.aceitoEm, modulos: convite.modulos })
    return diario
  }

  async abrir(pin?: string): Promise<Diario> {
    const protecao = await this.meta<ProtecaoChave>(META_CHAVE)
    const config = await this.meta<ConfigDiario>(META_CONFIG)
    if (!protecao || !config) throw new Error('Nenhum diário neste aparelho.')
    let bruta: Uint8Array<ArrayBuffer>
    if (protecao.tipo === 'pin') {
      try {
        bruta = await desembrulharChave(protecao.embrulho, pin ?? '')
      } catch {
        throw new ErroPin()
      }
    } else {
      bruta = deBase64Url(protecao.chave)
    }
    return Diario.carregar(this, config, bruta)
  }

  /** Apaga tudo deste aparelho. */
  async apagar(): Promise<void> {
    await this.db.transaction('rw', this.db.dias, this.db.fila, this.db.meta, async () => {
      await this.db.dias.clear()
      await this.db.fila.clear()
      await this.db.meta.clear()
    })
  }
}

export class Diario {
  readonly aparelho: Aparelho
  readonly config: ConfigDiario
  private readonly chave: CryptoKey
  private relogio: RelogioHLC
  private dias = new Map<DiaISO, { hlc: string; entrada: EntradaDiario }>()
  private rascunhos = new Map<DiaISO, DiaEmEdicao>()
  /** Versão do termo cuja mudança a paciente já abriu para ler. */
  private termoVisto = 0
  private ouvintes = new Set<() => void>()
  private versao = 0
  private enviando: Promise<EstadoEnvio> | null = null

  private constructor(aparelho: Aparelho, config: ConfigDiario, chave: CryptoKey) {
    this.aparelho = aparelho
    this.config = config
    this.chave = chave
    this.relogio = new RelogioHLC(config.aparelho)
  }

  static async carregar(aparelho: Aparelho, config: ConfigDiario, bruta: Uint8Array<ArrayBuffer>): Promise<Diario> {
    const d = new Diario(aparelho, config, await importarChaveAes(bruta))
    for (const g of await aparelho.db.dias.toArray()) {
      try {
        d.dias.set(g.data, { hlc: g.hlc, entrada: await decifrar<EntradaDiario>(d.chave, { id: g.data, hlc: g.hlc, iv: g.iv, ct: g.ct }) })
      } catch {
        /* dia corrompido: fica de fora */
      }
    }
    for (const { chave: id, valor } of await aparelho.db.meta.where('chave').startsWith(META_RASCUNHO).toArray()) {
      try {
        d.rascunhos.set(id.slice(META_RASCUNHO.length), await decifrar<DiaEmEdicao>(d.chave, valor as Envelope))
      } catch {
        /* rascunho ilegível: fica de fora */
      }
    }
    d.termoVisto = ((await aparelho.db.meta.get(META_TERMO_VISTO))?.valor as number | undefined) ?? 0
    await d.acertarRelogio()
    return d
  }

  /**
   * Monta o relógio a partir do que está gravado. Horário mais de 1 dia à frente quer dizer que o celular
   * esteve com a data adiantada: esse horário não entra no relógio (senão tudo o que vier depois também
   * sai no futuro e o relay recusa o envio para sempre), e os dias e a fila marcados assim são regravados
   * com o horário de agora.
   */
  private async acertarRelogio(): Promise<void> {
    const agora = Date.now()
    this.relogio = new RelogioHLC(this.config.aparelho)
    const diasNoFuturo: DiaISO[] = []
    for (const g of await this.aparelho.db.dias.toArray()) {
      if (hlcNoFuturo(g.hlc, agora)) diasNoFuturo.push(g.data)
      else this.relogio.receber(g.hlc)
    }
    const filaNoFuturo: string[] = []
    for (const e of await this.aparelho.db.fila.toArray()) {
      if (hlcNoFuturo(e.hlc, agora)) filaNoFuturo.push(e.id)
      else this.relogio.receber(e.hlc)
    }
    if (diasNoFuturo.length || filaNoFuturo.length) await this.regravarFuturos(diasNoFuturo, filaNoFuturo)
  }

  private async regravarFuturos(dias: DiaISO[], fila: string[]): Promise<void> {
    for (const data of dias) {
      const entrada = this.dias.get(data)?.entrada
      if (!entrada) continue
      const hlc = this.relogio.gerar()
      const local = await cifrar(this.chave, data, hlc, entrada)
      await this.aparelho.db.dias.put({ data, hlc, iv: local.iv, ct: local.ct })
      this.dias.set(data, { hlc, entrada })
      await this.enfileirar(await idDoDiaNaCaixa(this.config.segredo, data), entrada, hlc)
    }
    if (fila.includes(ID_CONSENTIMENTO)) {
      await this.enfileirar(ID_CONSENTIMENTO, { tipo: 'consentimento', versao: versaoAceita(this.config), aceitoEm: this.config.aceitoEm, modulos: this.config.modulos })
    }
    // O que sobrou na fila com horário adiantado não dá para refazer (está cifrado para a psicóloga) e
    // travaria todos os envios: sai da fila.
    for (const id of fila) {
      const e = await this.aparelho.db.fila.get(id)
      if (e && hlcNoFuturo(e.hlc)) await this.aparelho.db.fila.delete(id)
    }
  }

  inscrever(f: () => void): () => void {
    this.ouvintes.add(f)
    return () => this.ouvintes.delete(f)
  }

  instantaneo(): number {
    return this.versao
  }

  private notificar() {
    this.versao++
    for (const f of this.ouvintes) f()
  }

  dia(data: DiaISO): EntradaDiario | undefined {
    return this.dias.get(data)?.entrada
  }

  /** O que a paciente preencheu e não salvou: volta depois do PIN, da troca de tela ou de o app fechar. */
  rascunho(data: DiaISO): DiaEmEdicao | undefined {
    return this.rascunhos.get(data)
  }

  diasComRascunho(): DiaISO[] {
    return [...this.rascunhos.keys()].sort()
  }

  /** Só neste celular, cifrado. null apaga. */
  async guardarRascunho(data: DiaISO, valor: DiaEmEdicao | null): Promise<void> {
    const id = META_RASCUNHO + data
    if (valor) {
      this.rascunhos.set(data, valor)
      const env = await cifrar(this.chave, id, 'rascunho', valor)
      // Salvo ou descartado enquanto cifrava.
      if (this.rascunhos.get(data) === valor) await this.aparelho.db.meta.put({ chave: id, valor: env })
    } else if (this.rascunhos.delete(data)) await this.aparelho.db.meta.delete(id)
  }

  /** O que mudou no termo desde o aceite e ela ainda não abriu para ler. */
  mudancasPorLer(): string[] {
    return mudancasDoTermo(Math.max(versaoAceita(this.config), this.termoVisto))
  }

  async marcarTermoVisto(): Promise<void> {
    this.termoVisto = VERSAO_TERMO
    await this.aparelho.db.meta.put({ chave: META_TERMO_VISTO, valor: VERSAO_TERMO })
    this.notificar()
  }

  todosOsDias(): EntradaDiario[] {
    return [...this.dias.values()].map((d) => d.entrada).sort((a, b) => (a.data < b.data ? -1 : 1))
  }

  /** Grava o dia no aparelho e põe na fila de envio, já cifrado para a psicóloga. */
  async salvarDia(entrada: DiaEmEdicao): Promise<void> {
    const completa: EntradaDiario = { ...limpar(entrada), tipo: 'dia', preenchidoEm: new Date().toISOString() }
    const hlc = this.relogio.gerar()
    const local = await cifrar(this.chave, completa.data, hlc, completa)
    await this.aparelho.db.dias.put({ data: completa.data, hlc, iv: local.iv, ct: local.ct })
    this.dias.set(completa.data, { hlc, entrada: completa })
    await this.enfileirar(await idDoDiaNaCaixa(this.config.segredo, completa.data), completa, hlc)
    await this.guardarRascunho(completa.data, null)
  }

  async enfileirar(id: string, conteudo: ConteudoCaixa, hlc = this.relogio.gerar()): Promise<void> {
    const env = await cifrarParaConvite(this.config.publica, this.config.caixaId, id, hlc, { ...conteudo, aparelho: this.config.aparelho })
    await this.aparelho.db.fila.put(env)
    this.notificar()
  }

  async pendentes(): Promise<number> {
    return this.aparelho.db.fila.count()
  }

  async ultimoEnvio(): Promise<string | undefined> {
    return (await this.aparelho.db.meta.get(META_ULTIMO_ENVIO))?.valor as string | undefined
  }

  async encerrado(): Promise<boolean> {
    return (await this.aparelho.db.meta.get(META_ENCERRADO))?.valor === true
  }

  /** Envia a fila. Uma chamada por vez; as outras esperam a mesma. */
  enviar(): Promise<EstadoEnvio> {
    this.enviando ??= this.enviarFila().finally(() => {
      this.enviando = null
    })
    return this.enviando
  }

  private async enviarFila(): Promise<EstadoEnvio> {
    if (await this.encerrado()) return 'encerrado'
    const cliente = new ClienteCaixa(this.config.relay, this.config.caixaId, this.config.escrita, this.aparelho.opcoes.buscar)
    // A data do celular foi acertada com o diário aberto: regrava o que ficou adiantado antes de enviar.
    if ((await this.aparelho.db.fila.toArray()).some((e) => hlcNoFuturo(e.hlc))) await this.acertarRelogio()
    const fila = await this.aparelho.db.fila.toArray()
    try {
      for (let i = 0; i < fila.length; i += LOTE) {
        const lote = fila.slice(i, i + LOTE)
        await cliente.enviar(lote)
        await this.aparelho.db.transaction('rw', this.aparelho.db.fila, async () => {
          for (const e of lote) {
            const atual = await this.aparelho.db.fila.get(e.id)
            if (atual && atual.hlc === e.hlc) await this.aparelho.db.fila.delete(e.id)
          }
        })
      }
    } catch (e) {
      if (caixaEncerrada(e)) {
        await this.aparelho.db.meta.put({ chave: META_ENCERRADO, valor: true })
        this.notificar()
        return 'encerrado'
      }
      this.notificar()
      throw e
    }
    if (fila.length) await this.aparelho.db.meta.put({ chave: META_ULTIMO_ENVIO, valor: new Date().toISOString() })
    this.notificar()
    return (await this.pendentes()) ? 'pendente' : 'enviado'
  }

  /**
   * Sai do diário: avisa a psicóloga (se der), e apaga tudo do aparelho. Os dias que ainda não tinham saído
   * não vão mais: o termo promete que o envio para na hora.
   */
  async sair(): Promise<void> {
    if (!(await this.encerrado())) {
      // Um envio em andamento já leu a fila: o aviso de saída posto agora ficaria de fora dele.
      await this.enviando?.catch(() => undefined)
      await this.aparelho.db.fila.where('id').notEqual(ID_CONSENTIMENTO).delete()
      await this.enfileirar(ID_SAIDA, { tipo: 'saida', em: new Date().toISOString() })
      await this.enviar().catch(() => undefined)
    }
    await this.aparelho.apagar()
  }
}

/** Tira campos vazios: undefined, texto em branco e objeto de sintomas sem nada. */
function limpar<T extends object>(o: T): T {
  const out = { ...o } as Record<string, unknown>
  for (const [k, v] of Object.entries(out)) {
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) delete out[k]
    else if (typeof v === 'string') out[k] = v.trim()
    else if (typeof v === 'object' && !Array.isArray(v)) {
      const interno = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== null))
      if (Object.keys(interno).length) out[k] = interno
      else delete out[k]
    }
  }
  return out as T
}

/** Linhas CSV de todos os dias, para a paciente exportar (direito de acesso e portabilidade). */
export function diasParaCsv(dias: EntradaDiario[]): string {
  const colunas = ['data', 'deprimido', 'elevado', 'irritavel', 'ansioso', 'horasSono', 'deitar', 'levantar', 'sangramento', 'adesao', 'alcool', 'drogas', 'nota', 'preenchidoEm'] as const
  const sintomas = [...new Set(dias.flatMap((d) => Object.keys(d.sintomas ?? {})))].sort()
  const cab = [...colunas, ...sintomas.map((s) => `sintoma_${s}`)]
  // A nota é texto livre: csvCampo neutraliza o que o Excel leria como fórmula (=, +, -, @).
  const celula = (v: unknown) => (v === undefined || v === null ? '' : csvCampo(typeof v === 'boolean' ? (v ? 'sim' : 'não') : String(v)))
  const linhas = dias.map((d) => [...colunas.map((c) => celula(d[c])), ...sintomas.map((s) => celula(d.sintomas?.[s as keyof NonNullable<EntradaDiario['sintomas']>]))].join(';'))
  return [cab.join(';'), ...linhas].join('\n')
}
