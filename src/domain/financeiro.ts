// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Item } from '../cofre/cofre'
import type { DiaISO } from './datas'
import type { Cobranca, Fechamento, FormaPagamento, Pacote, PagamentoSessao, Paciente } from './tipos'
import { csvCampo } from './csv'

/**
 * Qualquer atendimento que pode ser cobrado: a sessão e, quando a agenda existir, a falta cobrada.
 * Só precisa de paciente, data e pagamento.
 */
export interface Cobravel {
  tipo: string
  pacienteId: string
  data: DiaISO
  pagamento?: PagamentoSessao
  /** Agendamento: 'falta' ou 'cancelada' quando a ausência é cobrada. */
  situacao?: string
}
export interface CobravelItem {
  id: string
  dados: Cobravel
}

export function descricaoCobravel(c: Cobravel): string {
  if (c.tipo === 'sessao') return 'Sessão'
  return c.situacao === 'cancelada' ? 'Desmarcação cobrada' : 'Falta cobrada'
}

/** "2 sessões e 1 falta": o que está sendo cobrado, pelo nome certo. */
export function contarCobraveis(itens: Cobravel[]): string {
  const n = (f: (c: Cobravel) => boolean) => itens.filter(f).length
  const sessoes = n((c) => c.tipo === 'sessao')
  const desmarcacoes = n((c) => c.tipo !== 'sessao' && c.situacao === 'cancelada')
  const faltas = itens.length - sessoes - desmarcacoes
  const partes = [
    sessoes || !itens.length ? `${sessoes} ${sessoes === 1 ? 'sessão' : 'sessões'}` : '',
    faltas ? `${faltas} ${faltas === 1 ? 'falta' : 'faltas'}` : '',
    desmarcacoes ? `${desmarcacoes} ${desmarcacoes === 1 ? 'desmarcação' : 'desmarcações'}` : '',
  ].filter(Boolean)
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0]
}

/**
 * Regras de pagamento. Valores sempre em centavos (inteiros) para não acumular erro de arredondamento.
 * Recebido conta pela data do pagamento (regime de caixa, como no Carnê-Leão e no Receita Saúde);
 * pendente conta pela data da sessão.
 */

export const ROTULO_FORMA: Record<FormaPagamento, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
  transferencia: 'Transferência',
  outro: 'Outro',
}

export const ROTULO_MODO: Record<Cobranca['modo'], string> = {
  avulso: 'Por sessão',
  pacote: 'Pacote pré-pago',
  'sem-cobranca': 'Sem cobrança',
}

export const COBRANCA_PADRAO: Cobranca = { modo: 'avulso', pagaNaSessao: false }

const fmtReais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function formatarReais(centavos: number): string {
  return fmtReais.format(centavos / 100)
}

/** Lê "150", "150,5", "1.250,00", "R$ 90" ou "90.5" e devolve centavos; texto vazio ou inválido devolve undefined. */
export function lerReais(texto: string | null | undefined): number | undefined {
  if (!texto) return undefined
  let t = texto.replace(/[R$\s]/g, '')
  if (!t) return undefined
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return undefined
  return Math.round(Number(t) * 100)
}

/** Centavos como texto para um campo de formulário ("150,00"). */
export function reaisParaCampo(centavos: number | undefined): string {
  if (centavos === undefined) return ''
  return (centavos / 100).toFixed(2).replace('.', ',')
}

/** Pagamento inicial de uma sessão nova, conforme o combinado com a paciente. */
export function pagamentoPadrao(cobranca: Cobranca | undefined, dataSessao: DiaISO): PagamentoSessao {
  const c = cobranca ?? COBRANCA_PADRAO
  if (c.modo === 'sem-cobranca') return { modo: 'sem-cobranca' }
  const base: PagamentoSessao = { modo: c.modo, valorCentavos: c.valorSessaoCentavos, forma: c.formaPadrao }
  if (c.modo === 'avulso' && c.pagaNaSessao) base.pagoEm = dataSessao
  return base
}

export type EstadoPagamento =
  | { tipo: 'nao-informado' }
  | { tipo: 'sem-cobranca' }
  | { tipo: 'pago'; valorCentavos?: number; pagoEm: DiaISO; forma?: FormaPagamento }
  | { tipo: 'pendente'; valorCentavos?: number; motivo: 'avulso' | 'pacote-sem-saldo' }
  | { tipo: 'pacote'; pacoteId: string; numero: number; total: number; pagoEm?: DiaISO }

export interface UsoPacote {
  id: string
  pacote: Pacote
  usadas: string[]
  restantes: number
}

export interface SituacaoFinanceira {
  porSessao: Map<string, EstadoPagamento>
  pacotes: UsoPacote[]
}

const porDataEId = <T extends { id: string }>(data: (x: T) => string) => (a: T, b: T) => {
  const da = data(a)
  const db = data(b)
  return da < db ? -1 : da > db ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * Distribui as sessões "pacote" entre os pacotes, da mais antiga para a mais nova: cada sessão consome o
 * pacote mais antigo que ainda tem saldo e que já valia na data dela. Sem pacote disponível, a sessão fica
 * pendente. Como é recalculado sempre, adicionar um pacote com início anterior cobre sessões já feitas.
 */
export function calcularSituacao(sessoes: CobravelItem[], pacotes: Item<Pacote>[]): SituacaoFinanceira {
  const usos: UsoPacote[] = [...pacotes].sort(porDataEId((p) => p.dados.inicio)).map((p) => ({ id: p.id, pacote: p.dados, usadas: [], restantes: Math.max(0, p.dados.sessoes) }))
  const porSessao = new Map<string, EstadoPagamento>()

  for (const s of [...sessoes].sort(porDataEId((x) => x.dados.data))) {
    const pg = s.dados.pagamento
    if (!pg) {
      porSessao.set(s.id, { tipo: 'nao-informado' })
      continue
    }
    if (pg.modo === 'sem-cobranca') {
      porSessao.set(s.id, { tipo: 'sem-cobranca' })
      continue
    }
    if (pg.modo === 'avulso') {
      porSessao.set(s.id, pg.pagoEm ? { tipo: 'pago', valorCentavos: pg.valorCentavos, pagoEm: pg.pagoEm, forma: pg.forma } : { tipo: 'pendente', valorCentavos: pg.valorCentavos, motivo: 'avulso' })
      continue
    }
    const uso = usos.find((u) => u.restantes > 0 && u.pacote.inicio <= s.dados.data)
    if (!uso) {
      porSessao.set(s.id, { tipo: 'pendente', valorCentavos: pg.valorCentavos, motivo: 'pacote-sem-saldo' })
      continue
    }
    uso.usadas.push(s.id)
    uso.restantes--
    porSessao.set(s.id, { tipo: 'pacote', pacoteId: uso.id, numero: uso.usadas.length, total: uso.pacote.sessoes, pagoEm: uso.pacote.pagoEm })
  }
  return { porSessao, pacotes: usos }
}

/** Texto curto para o selo da sessão. */
export function rotuloEstado(e: EstadoPagamento): string {
  switch (e.tipo) {
    case 'nao-informado':
      return 'Pagamento não informado'
    case 'sem-cobranca':
      return 'Sem cobrança'
    case 'pago':
      return e.forma ? `Paga · ${ROTULO_FORMA[e.forma]}` : 'Paga'
    case 'pendente':
      return e.motivo === 'pacote-sem-saldo' ? 'Não paga · pacote acabou' : 'Não paga'
    case 'pacote':
      return `Pacote ${e.numero}/${e.total}${e.pagoEm ? '' : ' · pacote não pago'}`
  }
}

/** Período "AAAA-MM" ou "AAAA": a data cai nele? */
export function noPeriodo(dia: DiaISO | undefined, periodo: string): boolean {
  return !!dia && dia.startsWith(periodo)
}

export interface LinhaPaciente {
  pacienteId: string
  nome: string
  recebidoCentavos: number
  pendenteCentavos: number
  /** Sessões pendentes sem valor definido (nem na sessão nem no combinado). */
  pendentesSemValor: number
  sessoes: number
  cpf?: string
  pagadorNome?: string
  pagadorCpf?: string
}

export interface Lancamento {
  data: DiaISO
  pacienteId: string
  descricao: string
  valorCentavos: number
  forma?: FormaPagamento
  recibo: boolean
  /** id da sessão (ou falta) ou do pacote. */
  origem: string
  origemTipo: 'sessao' | 'pacote'
}

export interface ResumoPeriodo {
  periodo: string
  recebidoCentavos: number
  pendenteCentavos: number
  pendentesSemValor: number
  /** Sessões e faltas cobradas. */
  sessoes: number
  /** Quantas dessas são falta ou desmarcação cobrada. */
  faltas: number
  sessoesPagas: number
  sessoesPendentes: number
  sessoesPacote: number
  porPaciente: LinhaPaciente[]
  porMes: { mes: string; recebidoCentavos: number; pendenteCentavos: number; sessoes: number }[]
  porForma: Partial<Record<FormaPagamento | 'nao-informada', number>>
  lancamentos: Lancamento[]
  recibosPendentes: number
}

export interface DadosFinanceiros {
  pacientes: Item<Paciente>[]
  /** Sessões e faltas cobradas. */
  sessoes: CobravelItem[]
  pacotes: Item<Pacote>[]
}

/**
 * Totais de um mês (AAAA-MM) ou de um ano (AAAA). Recebido: pagamentos de sessões avulsas e de pacotes
 * com data de pagamento no período. Pendente: sessões do período ainda não pagas, pelo valor da sessão
 * ou, sem ele, pelo valor combinado com a paciente.
 */
export function resumirPeriodo(dados: DadosFinanceiros, periodo: string, nomeDe: (p: Paciente) => string = (p) => p.nome): ResumoPeriodo {
  const linhas = new Map<string, LinhaPaciente>()
  const pacientes = new Map(dados.pacientes.map((p) => [p.id, p.dados]))
  const linha = (pacienteId: string): LinhaPaciente => {
    let l = linhas.get(pacienteId)
    if (!l) {
      const p = pacientes.get(pacienteId)
      l = { pacienteId, nome: p ? nomeDe(p) : 'Paciente excluída', recebidoCentavos: 0, pendenteCentavos: 0, pendentesSemValor: 0, sessoes: 0, cpf: p?.cobranca?.cpf, pagadorNome: p?.cobranca?.pagadorNome, pagadorCpf: p?.cobranca?.pagadorCpf }
      linhas.set(pacienteId, l)
    }
    return l
  }
  const meses = new Map<string, { mes: string; recebidoCentavos: number; pendenteCentavos: number; sessoes: number }>()
  const mes = (dia: DiaISO) => {
    const m = dia.slice(0, 7)
    let x = meses.get(m)
    if (!x) meses.set(m, (x = { mes: m, recebidoCentavos: 0, pendenteCentavos: 0, sessoes: 0 }))
    return x
  }
  const r: ResumoPeriodo = { periodo, recebidoCentavos: 0, pendenteCentavos: 0, pendentesSemValor: 0, sessoes: 0, faltas: 0, sessoesPagas: 0, sessoesPendentes: 0, sessoesPacote: 0, porPaciente: [], porMes: [], porForma: {}, lancamentos: [], recibosPendentes: 0 }

  const receber = (l: Lancamento) => {
    r.recebidoCentavos += l.valorCentavos
    linha(l.pacienteId).recebidoCentavos += l.valorCentavos
    mes(l.data).recebidoCentavos += l.valorCentavos
    const f = l.forma ?? 'nao-informada'
    r.porForma[f] = (r.porForma[f] ?? 0) + l.valorCentavos
    r.lancamentos.push(l)
    if (!l.recibo) r.recibosPendentes++
  }

  const porPacienteSessoes = new Map<string, CobravelItem[]>()
  for (const s of dados.sessoes) {
    const lista = porPacienteSessoes.get(s.dados.pacienteId) ?? []
    lista.push(s)
    porPacienteSessoes.set(s.dados.pacienteId, lista)
  }
  const porPacientePacotes = new Map<string, Item<Pacote>[]>()
  for (const p of dados.pacotes) {
    const lista = porPacientePacotes.get(p.dados.pacienteId) ?? []
    lista.push(p)
    porPacientePacotes.set(p.dados.pacienteId, lista)
  }
  const ids = new Set([...porPacienteSessoes.keys(), ...porPacientePacotes.keys()])

  for (const pacienteId of ids) {
    const sessoes = porPacienteSessoes.get(pacienteId) ?? []
    const pacotes = porPacientePacotes.get(pacienteId) ?? []
    const situacao = calcularSituacao(sessoes, pacotes)
    const valorCombinado = pacientes.get(pacienteId)?.cobranca?.valorSessaoCentavos

    for (const s of sessoes) {
      const e = situacao.porSessao.get(s.id)!
      if (noPeriodo(s.dados.data, periodo)) {
        r.sessoes++
        if (s.dados.tipo !== 'sessao') r.faltas++
        linha(pacienteId).sessoes++
        mes(s.dados.data).sessoes++
        if (e.tipo === 'pacote') r.sessoesPacote++
        if (e.tipo === 'pago') r.sessoesPagas++
        if (e.tipo === 'pendente') {
          r.sessoesPendentes++
          const valor = e.valorCentavos ?? valorCombinado
          if (valor === undefined) {
            r.pendentesSemValor++
            linha(pacienteId).pendentesSemValor++
          } else {
            r.pendenteCentavos += valor
            linha(pacienteId).pendenteCentavos += valor
            mes(s.dados.data).pendenteCentavos += valor
          }
        }
      }
      if (e.tipo === 'pago' && noPeriodo(e.pagoEm, periodo) && e.valorCentavos) {
        receber({ data: e.pagoEm, pacienteId, descricao: `${descricaoCobravel(s.dados)} de ${formatarDiaCurto(s.dados.data)}`, valorCentavos: e.valorCentavos, forma: e.forma, recibo: !!s.dados.pagamento?.recibo, origem: s.id, origemTipo: 'sessao' })
      }
    }
    for (const p of pacotes) {
      if (p.dados.pagoEm && noPeriodo(p.dados.pagoEm, periodo) && p.dados.valorCentavos) {
        receber({ data: p.dados.pagoEm, pacienteId, descricao: `Pacote de ${p.dados.sessoes} sessões`, valorCentavos: p.dados.valorCentavos, forma: p.dados.forma, recibo: !!p.dados.recibo, origem: p.id, origemTipo: 'pacote' })
      }
    }
  }

  r.porPaciente = [...linhas.values()].filter((l) => l.sessoes || l.recebidoCentavos || l.pendenteCentavos).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  r.porMes = [...meses.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1))
  r.lancamentos.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
  return r
}

/** Sessões ainda não pagas de uma paciente (inclusive de pacote sem saldo), da mais antiga para a mais nova. */
export function sessoesPendentes<T extends CobravelItem>(sessoes: T[], situacao: SituacaoFinanceira): T[] {
  return sessoes.filter((s) => situacao.porSessao.get(s.id)?.tipo === 'pendente').sort(porDataEId((x) => x.dados.data))
}

/** Marca sessões como pagas de uma vez (por exemplo, o pagamento do mês). Sessão "pacote" sem saldo vira avulsa paga. */
export function marcarComoPagas<T extends Cobravel>(sessoes: T[], pagoEm: DiaISO, forma: FormaPagamento | undefined, valorPadrao: number | undefined): T[] {
  return sessoes.map((s) => ({
    ...s,
    pagamento: {
      ...s.pagamento,
      modo: 'avulso',
      pagoEm,
      forma: forma ?? s.pagamento?.forma,
      valorCentavos: s.pagamento?.valorCentavos ?? valorPadrao,
    },
  }))
}

/** Início sugerido para um pacote novo: a sessão mais antiga de pacote ainda sem saldo, ou hoje. */
export function inicioSugeridoPacote(sessoes: CobravelItem[], situacao: SituacaoFinanceira, hoje: DiaISO): DiaISO {
  const primeira = sessoes
    .filter((s) => {
      const e = situacao.porSessao.get(s.id)
      return e?.tipo === 'pendente' && e.motivo === 'pacote-sem-saldo'
    })
    .map((s) => s.dados.data)
    .sort()[0]
  return primeira && primeira < hoje ? primeira : hoje
}

export function criarFechamento(resumo: ResumoPeriodo, hoje: DiaISO, observacao?: string): Fechamento {
  return {
    tipo: 'fechamento',
    periodo: resumo.periodo,
    fechadoEm: hoje,
    recebidoCentavos: resumo.recebidoCentavos,
    pendenteCentavos: resumo.pendenteCentavos,
    sessoes: resumo.sessoes,
    observacao,
  }
}

/** O que mudou desde o fechamento (pagamento lançado depois, sessão editada…). */
export function diferencaDoFechamento(f: Fechamento, atual: ResumoPeriodo): { recebido: number; pendente: number; sessoes: number } | null {
  const d = { recebido: atual.recebidoCentavos - f.recebidoCentavos, pendente: atual.pendenteCentavos - f.pendenteCentavos, sessoes: atual.sessoes - f.sessoes }
  return d.recebido || d.pendente || d.sessoes ? d : null
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function nomePeriodo(periodo: string): string {
  if (/^\d{4}$/.test(periodo)) return periodo
  const [a, m] = periodo.split('-')
  return `${MESES[Number(m) - 1]} de ${a}`
}

export function formatarDiaCurto(dia: DiaISO): string {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}

const csvReais = (c: number) => (c / 100).toFixed(2).replace('.', ',')

/** Planilha (CSV com ";" e vírgula decimal, como o Excel em português abre) dos recebimentos do período. */
export function lancamentosCsv(resumo: ResumoPeriodo): string {
  const linhas = [['Data do pagamento', 'Paciente', 'CPF da paciente', 'Pagador', 'CPF do pagador', 'Descrição', 'Forma', 'Valor (R$)', 'Recibo emitido'].join(';')]
  const porId = new Map(resumo.porPaciente.map((l) => [l.pacienteId, l]))
  for (const l of resumo.lancamentos) {
    const p = porId.get(l.pacienteId)
    linhas.push(
      [l.data.split('-').reverse().join('/'), p?.nome, p?.cpf, p?.pagadorNome, p?.pagadorCpf, l.descricao, l.forma ? ROTULO_FORMA[l.forma] : '', csvReais(l.valorCentavos), l.recibo ? 'sim' : 'não']
        .map(csvCampo)
        .join(';'),
    )
  }
  return '﻿' + linhas.join('\r\n') + '\r\n'
}

export interface ItemRecibo {
  data: DiaISO
  valorCentavos: number
}

/**
 * Sessões pagas com data entre `de` e `ate`, para o recibo de reembolso do plano de saúde. Sessão de pacote
 * pago entra com o valor do pacote dividido pelo número de sessões (a última leva o resto dos centavos).
 * Falta cobrada fica de fora: o recibo declara atendimento feito.
 */
export function itensRecibo(sessoes: CobravelItem[], pacotes: Item<Pacote>[], de: DiaISO, ate: DiaISO): ItemRecibo[] {
  const situacao = calcularSituacao(sessoes, pacotes)
  const porId = new Map(pacotes.map((p) => [p.id, p.dados]))
  const out: ItemRecibo[] = []
  for (const s of sessoes) {
    if (s.dados.tipo !== 'sessao' || s.dados.data < de || s.dados.data > ate) continue
    const e = situacao.porSessao.get(s.id)
    if (e?.tipo === 'pago' && e.valorCentavos) out.push({ data: s.dados.data, valorCentavos: e.valorCentavos })
    if (e?.tipo === 'pacote' && e.pagoEm) {
      const p = porId.get(e.pacoteId)
      // Parte inteira por sessão; a última sessão do pacote leva o resto, para a soma bater com o valor pago.
      if (p?.valorCentavos) {
        const parte = Math.floor(p.valorCentavos / p.sessoes)
        out.push({ data: s.dados.data, valorCentavos: e.numero === p.sessoes ? p.valorCentavos - parte * (p.sessoes - 1) : parte })
      }
    }
  }
  return out.sort((a, b) => (a.data < b.data ? -1 : 1))
}

const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

function ate999(n: number): string {
  if (n === 100) return 'cem'
  const c = Math.floor(n / 100)
  const r = n % 100
  const partes: string[] = []
  if (c) partes.push(CENTENAS[c])
  if (r < 20) {
    if (r) partes.push(UNIDADES[r])
  } else {
    const d = Math.floor(r / 10)
    const u = r % 10
    partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d])
  }
  return partes.join(' e ')
}

/** Valor por extenso, como se escreve em recibo: "cento e cinquenta reais e cinquenta centavos". */
export function valorPorExtenso(centavos: number): string {
  const reais = Math.floor(centavos / 100)
  const cent = centavos % 100
  const milhoes = Math.floor(reais / 1_000_000)
  const milhares = Math.floor((reais % 1_000_000) / 1000)
  const resto = reais % 1000
  // [texto, valor do grupo]
  const grupos: [string, number][] = []
  if (milhoes) grupos.push([milhoes === 1 ? 'um milhão' : `${ate999(milhoes)} milhões`, milhoes])
  if (milhares) grupos.push([milhares === 1 ? 'mil' : `${ate999(milhares)} mil`, milhares])
  if (resto) grupos.push([ate999(resto), resto])
  let texto = ''
  grupos.forEach(([g, n], i) => {
    if (i === 0) texto = g
    // O último grupo leva "e" quando é menor que cem ou centena redonda: "mil e duzentos",
    // "um milhão e quinhentos mil", mas "mil duzentos e trinta".
    else texto += i === grupos.length - 1 && (n < 100 || n % 100 === 0) ? ` e ${g}` : ` ${g}`
  })
  const partes: string[] = []
  if (reais) partes.push(`${texto}${milhoes && !milhares && !resto ? ' de' : ''} ${reais === 1 ? 'real' : 'reais'}`)
  if (cent) partes.push(`${ate999(cent)} ${cent === 1 ? 'centavo' : 'centavos'}`)
  return partes.join(' e ') || 'zero real'
}
