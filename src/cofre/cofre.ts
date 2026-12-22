// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Registro, RegistroDoTipo, TipoRegistro } from '../domain/tipos'
import type { Armazenamento, EnvelopeLocal } from './armazenamento'
import { paraBase64Url } from './base64'
import {
  bytesAleatorios,
  chaveDeIds,
  cifrar,
  decifrar,
  desembrulharChave,
  embrulharChave,
  gerarChaveCofre,
  idComoUuid,
  identidadeRelay,
  importarChaveAes,
  ITERACOES_PBKDF2,
  type ChaveEmbrulhada,
  type Envelope,
  type IdentidadeRelay,
} from './cripto'
import { RelogioHLC } from './hlc'

/**
 * O cofre guarda todos os registros cifrados no disco e mantém uma cópia decifrada só na memória
 * enquanto o app está desbloqueado. Cada alteração vira uma nova versão (envelope) com HLC maior;
 * excluir é gravar uma versão marcada como excluída, para a exclusão também sincronizar.
 */

export interface Item<R extends Registro = Registro> {
  id: string
  hlc: string
  dados: R
}

interface Conteudo {
  excluido: boolean
  dados: Registro | null
}

export interface Backup {
  formato: 'prontuario-livre-backup'
  versao: 1
  criadoEm: string
  cofreId: string
  chave: ChaveEmbrulhada
  envelopes: Envelope[]
}

const META_CHAVE = 'chave-embrulhada'
const META_APARELHO = 'aparelho'
const META_RASCUNHO = 'rascunho:'

export interface OpcoesCofre {
  /** Só para testes: menos iterações de PBKDF2. */
  iteracoes?: number
}

/** A gravação no aparelho falhou (espaço cheio, banco bloqueado): o que está na tela não foi salvo. */
export class FalhaAoGravar extends Error {
  constructor(causa: unknown) {
    super('Não deu para gravar neste aparelho.', { cause: causa })
  }
}

const semPendente = ({ id, hlc, iv, ct }: EnvelopeLocal | Envelope): Envelope => ({ id, hlc, iv, ct })

export class Cofre {
  private itens = new Map<string, Item>()
  private ouvintes = new Set<() => void>()
  private versao = 0
  /** Textos ainda não salvos, por tela (ver guardarRascunho). */
  private rascunhos = new Map<string, unknown>()
  /** Última gravação: as próximas esperam por ela (ver emFila). */
  private fila: Promise<unknown> = Promise.resolve()
  private pararDeOuvir: (() => void) | null = null
  /** O app bloqueou: as telas desmontadas agora guardam o rascunho em vez de apagar. */
  fechado = false
  /** Envelopes que não puderam ser decifrados (de outro cofre ou corrompidos). */
  ilegiveis = 0
  readonly arm: Armazenamento
  readonly aparelho: string
  readonly identidade: IdentidadeRelay
  private readonly chave: CryptoKey
  private readonly chaveIds: CryptoKey
  private readonly relogio: RelogioHLC

  private constructor(arm: Armazenamento, chave: CryptoKey, chaveIds: CryptoKey, aparelho: string, identidade: IdentidadeRelay) {
    this.arm = arm
    this.chave = chave
    this.chaveIds = chaveIds
    this.aparelho = aparelho
    this.identidade = identidade
    this.relogio = new RelogioHLC(aparelho)
  }

  static async existe(arm: Armazenamento): Promise<boolean> {
    return (await arm.lerMeta(META_CHAVE)) !== undefined
  }

  static async criar(arm: Armazenamento, senha: string, opcoes: OpcoesCofre = {}): Promise<Cofre> {
    return Cofre.instalarChave(arm, gerarChaveCofre(), senha, opcoes)
  }

  /** Grava uma chave de cofre (nova, recebida no pareamento ou de um backup) protegida pela senha deste aparelho. */
  static async instalarChave(arm: Armazenamento, bruta: Uint8Array<ArrayBuffer>, senha: string, opcoes: OpcoesCofre = {}): Promise<Cofre> {
    if (await Cofre.existe(arm)) throw new Error('Já existe um cofre neste aparelho.')
    const embrulho = await embrulharChave(bruta, senha, opcoes.iteracoes ?? ITERACOES_PBKDF2)
    await arm.gravarMeta(META_CHAVE, embrulho)
    await arm.gravarMeta(META_APARELHO, paraBase64Url(bytesAleatorios(6)))
    return Cofre.carregar(arm, bruta)
  }

  static async abrir(arm: Armazenamento, senha: string): Promise<Cofre> {
    const embrulho = await arm.lerMeta<ChaveEmbrulhada>(META_CHAVE)
    if (!embrulho) throw new Error('Nenhum cofre neste aparelho.')
    return Cofre.carregar(arm, await desembrulharChave(embrulho, senha))
  }

  static async restaurarBackup(arm: Armazenamento, texto: string, senhaDoBackup: string, novaSenha: string, opcoes: OpcoesCofre = {}): Promise<Cofre> {
    const backup = lerBackup(texto)
    const bruta = await desembrulharChave(backup.chave, senhaDoBackup)
    if (await Cofre.existe(arm)) throw new Error('Já existe um cofre neste aparelho.')
    // Os registros vão para o disco antes da chave: se a gravação parar no meio (espaço cheio, aba
    // fechada), o aparelho continua sem cofre e dá para restaurar de novo, em vez de abrir um cofre vazio.
    // Sem cofre, o que estiver no banco é sobra de uma tentativa anterior.
    await arm.apagarTudo()
    const ordenados = [...backup.envelopes].sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0))
    await arm.gravar(ordenados.map((env) => ({ ...semPendente(env), pendente: 1 })))
    return Cofre.instalarChave(arm, bruta, novaSenha, opcoes)
  }

  private static async carregar(arm: Armazenamento, bruta: Uint8Array<ArrayBuffer>): Promise<Cofre> {
    const aparelho = (await arm.lerMeta<string>(META_APARELHO)) ?? 'aparelho'
    const cofre = new Cofre(arm, await importarChaveAes(bruta), await chaveDeIds(bruta), aparelho, await identidadeRelay(bruta))
    for (const env of await arm.todos()) {
      cofre.relogio.receber(env.hlc)
      try {
        await cofre.absorver(env)
      } catch {
        cofre.ilegiveis++
      }
    }
    for (const env of await arm.metasComPrefixo<Envelope>(META_RASCUNHO)) {
      try {
        const { chave, valor } = await decifrar<{ chave: string; valor: unknown }>(cofre.chave, env)
        cofre.rascunhos.set(chave, valor)
      } catch {
        /* rascunho ilegível: fica de fora */
      }
    }
    cofre.pararDeOuvir = arm.aoMudarEmOutraAba((ids) => void cofre.emFila(() => cofre.relerDoDisco(ids)).catch(() => undefined))
    return cofre
  }

  /**
   * Chamado ao bloquear: para de ouvir as outras abas. Não limpa a memória aqui, porque uma sincronização
   * em andamento ainda termina com estes registros; sem ninguém segurando o cofre, o navegador a descarta.
   */
  fechar(): void {
    this.fechado = true
    this.pararDeOuvir?.()
    this.pararDeOuvir = null
  }

  /**
   * Uma gravação por vez. Sem a fila, uma edição feita enquanto a sincronização aplica o mesmo registro
   * seria trocada pela versão antiga que veio do outro aparelho, na tela e no disco.
   */
  private emFila<T>(tarefa: () => Promise<T>): Promise<T> {
    const p = this.fila.then(tarefa)
    this.fila = p.catch(() => undefined)
    return p
  }

  /** Outra aba (ou o app instalado e o navegador) gravou estes registros: traz a versão do disco para a memória. */
  private async relerDoDisco(ids: string[]): Promise<void> {
    let mudou = false
    for (const id of ids) {
      const env = await this.arm.obter(id)
      if (!env || env.hlc === this.itens.get(id)?.hlc) continue
      this.relogio.receber(env.hlc)
      try {
        await this.absorver(env)
        mudou = true
      } catch {
        /* cofre trocado na outra aba: não é daqui */
      }
    }
    if (mudou) this.notificar()
  }

  /**
   * Id determinístico para `texto` (ex.: "diario|dia|<paciente>|<data>"): o mesmo em todos os aparelhos do
   * cofre, com cara de UUID aleatório para o relay. Para registros que dois aparelhos podem criar sem combinar.
   */
  idDeterministico(texto: string): Promise<string> {
    return idComoUuid(this.chaveIds, texto)
  }

  private async absorver(env: Envelope): Promise<void> {
    const c = await decifrar<Conteudo>(this.chave, env)
    if (c.excluido || !c.dados) this.itens.delete(env.id)
    else this.itens.set(env.id, { id: env.id, hlc: env.hlc, dados: c.dados })
  }

  private notificar() {
    this.versao++
    for (const f of this.ouvintes) f()
  }

  inscrever(f: () => void): () => void {
    this.ouvintes.add(f)
    return () => this.ouvintes.delete(f)
  }

  /** Muda a cada alteração; serve para o React saber quando redesenhar. */
  instantaneo(): number {
    return this.versao
  }

  listar<T extends TipoRegistro>(tipo: T): Item<RegistroDoTipo<T>>[] {
    const out: Item<RegistroDoTipo<T>>[] = []
    for (const item of this.itens.values()) if (item.dados.tipo === tipo) out.push(item as Item<RegistroDoTipo<T>>)
    return out
  }

  obter<T extends TipoRegistro>(id: string, tipo?: T): Item<RegistroDoTipo<T>> | undefined {
    const item = this.itens.get(id)
    if (!item || (tipo && item.dados.tipo !== tipo)) return undefined
    return item as Item<RegistroDoTipo<T>>
  }

  /** Grava uma versão nova do registro no disco, sempre à frente da que estiver lá. */
  private async gravarVersao(id: string, conteudo: Conteudo): Promise<string> {
    try {
      const atual = await this.arm.obter(id)
      if (atual) this.relogio.receber(atual.hlc)
      const hlc = this.relogio.gerar()
      const env = await cifrar(this.chave, id, hlc, conteudo)
      await this.arm.gravar([{ ...env, pendente: 1 }])
      return hlc
    } catch (e) {
      throw new FalhaAoGravar(e)
    }
  }

  salvar(dados: Registro, id: string = crypto.randomUUID()): Promise<string> {
    return this.emFila(async () => {
      const hlc = await this.gravarVersao(id, { excluido: false, dados })
      this.itens.set(id, { id, hlc, dados })
      this.arm.avisarMudanca([id])
      this.notificar()
      return id
    })
  }

  excluir(id: string): Promise<void> {
    return this.emFila(async () => {
      await this.gravarVersao(id, { excluido: true, dados: null })
      this.itens.delete(id)
      this.arm.avisarMudanca([id])
      this.notificar()
    })
  }

  /**
   * Guarda, cifrado e só neste aparelho, o texto que a tela ainda não salvou: o bloqueio automático fecha a
   * tela no meio da sessão e o texto não pode ir junto. null apaga. Não sincroniza nem entra no backup.
   */
  guardarRascunho(chave: string, valor: unknown): Promise<void> {
    const tinha = this.rascunhos.has(chave)
    if (valor === null) {
      if (!tinha) return Promise.resolve()
      this.rascunhos.delete(chave)
    } else this.rascunhos.set(chave, valor)
    // As marcas de "texto não salvo" na lista e no Resumo mudam só quando um rascunho aparece ou some.
    if (tinha !== this.rascunhos.has(chave)) this.notificar()
    return this.emFila(async () => {
      const id = META_RASCUNHO + (await idComoUuid(this.chaveIds, `rascunho|${chave}`))
      if (valor === null) await this.arm.apagarMeta(id)
      else await this.arm.gravarMeta(id, await cifrar(this.chave, id, 'rascunho', { chave, valor }))
    })
  }

  rascunho<T>(chave: string): T | undefined {
    return this.rascunhos.get(chave) as T | undefined
  }

  chavesDeRascunho(): string[] {
    return [...this.rascunhos.keys()]
  }

  /** Apaga os rascunhos de uma paciente (a chave é `tipo|paciente|detalhe`). Id vazio: os que não são de nenhuma. */
  async apagarRascunhosDe(pacienteId: string): Promise<void> {
    for (const chave of this.chavesDeRascunho()) if (chave.split('|')[1] === pacienteId) await this.guardarRascunho(chave, null)
  }

  /** Junta envelopes vindos de outro aparelho: para cada id vence o HLC maior. Devolve quantos foram aceitos. */
  aplicarRemotos(envelopes: Envelope[], marcarPendente = false): Promise<number> {
    return this.emFila(() => this.aplicarAgora(envelopes, marcarPendente))
  }

  private async aplicarAgora(envelopes: Envelope[], marcarPendente: boolean): Promise<number> {
    const aceitos: EnvelopeLocal[] = []
    const ordenados = [...envelopes].sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0))
    for (const env of ordenados) {
      const local = await this.arm.obter(env.id)
      const noLote = aceitos.findLast((a) => a.id === env.id)
      if ((local && local.hlc >= env.hlc) || (noLote && noLote.hlc >= env.hlc)) continue
      try {
        await this.absorver(env)
      } catch {
        this.ilegiveis++
        continue
      }
      this.relogio.receber(env.hlc)
      aceitos.push({ ...semPendente(env), pendente: marcarPendente ? 1 : 0 })
    }
    if (aceitos.length) {
      await this.arm.gravar(aceitos)
      this.arm.avisarMudanca(aceitos.map((a) => a.id))
      this.notificar()
    }
    return aceitos.length
  }

  async pendentes(): Promise<Envelope[]> {
    return (await this.arm.pendentes()).map(semPendente)
  }

  async marcarEnviados(envelopes: Pick<Envelope, 'id' | 'hlc'>[]): Promise<void> {
    await this.arm.marcarEnviados(envelopes)
  }

  /** Confere a senha e devolve a chave bruta, para montar o QR code de pareamento. */
  async chaveParaPareamento(senha: string): Promise<Uint8Array<ArrayBuffer>> {
    const embrulho = await this.arm.lerMeta<ChaveEmbrulhada>(META_CHAVE)
    if (!embrulho) throw new Error('Cofre sem chave gravada.')
    return desembrulharChave(embrulho, senha)
  }

  async trocarSenha(atual: string, nova: string, opcoes: OpcoesCofre = {}): Promise<void> {
    const bruta = await this.chaveParaPareamento(atual)
    await this.arm.gravarMeta(META_CHAVE, await embrulharChave(bruta, nova, opcoes.iteracoes ?? ITERACOES_PBKDF2))
  }

  /** Backup completo: envelopes cifrados mais a chave embrulhada pela senha deste aparelho. */
  async exportarBackup(): Promise<string> {
    const chave = await this.arm.lerMeta<ChaveEmbrulhada>(META_CHAVE)
    if (!chave) throw new Error('Cofre sem chave gravada.')
    const backup: Backup = {
      formato: 'prontuario-livre-backup',
      versao: 1,
      criadoEm: new Date().toISOString(),
      cofreId: this.identidade.cofreId,
      chave,
      envelopes: (await this.arm.todos()).map(semPendente),
    }
    return JSON.stringify(backup)
  }

  /** Junta um backup do mesmo cofre (por exemplo, vindo do outro aparelho sem usar o relay). */
  async importarBackup(texto: string): Promise<number> {
    const backup = lerBackup(texto)
    if (backup.cofreId !== this.identidade.cofreId) throw new Error('Este backup é de outro cofre. Use "Restaurar backup" num aparelho sem cofre.')
    return this.aplicarRemotos(backup.envelopes, true)
  }
}

function lerBackup(texto: string): Backup {
  let backup: Backup
  try {
    backup = JSON.parse(texto)
  } catch {
    throw new Error('Arquivo de backup ilegível.')
  }
  if (backup?.formato !== 'prontuario-livre-backup' || backup.versao !== 1 || !Array.isArray(backup.envelopes)) {
    throw new Error('Este arquivo não é um backup do Prontuário Livre.')
  }
  return backup
}
