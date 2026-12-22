// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest'
import type { Item } from '../cofre/cofre'
import type { Agendamento } from './agenda'
import {
  calcularSituacao,
  diferencaDoFechamento,
  criarFechamento,
  inicioSugeridoPacote,
  lancamentosCsv,
  lerReais,
  marcarComoPagas,
  pagamentoPadrao,
  resumirPeriodo,
  rotuloEstado,
  sessoesPendentes,
  contarCobraveis,
} from './financeiro'
import type { Pacote, Paciente, PagamentoSessao, Sessao } from './tipos'

const sessao = (id: string, data: string, pagamento?: PagamentoSessao, pacienteId = 'p1'): Item<Sessao> => ({
  id,
  hlc: '0',
  dados: { tipo: 'sessao', pacienteId, data, modalidade: 'presencial', resumo: '.', risco: 'ausente', pagamento },
})
const pacote = (id: string, inicio: string, sessoes: number, extra: Partial<Pacote> = {}): Item<Pacote> => ({
  id,
  hlc: '0',
  dados: { tipo: 'pacote', pacienteId: 'p1', inicio, sessoes, ...extra },
})
const paciente = (id: string, nome: string, extra: Partial<Paciente> = {}): Item<Paciente> => ({
  id,
  hlc: '0',
  dados: { tipo: 'paciente', nome, acompanharCiclo: false, situacaoReprodutiva: 'nao-se-aplica', status: 'ativa', ...extra },
})

describe('lerReais', () => {
  it('aceita os formatos comuns', () => {
    expect(lerReais('150')).toBe(15000)
    expect(lerReais('150,5')).toBe(15050)
    expect(lerReais('R$ 1.250,00')).toBe(125000)
    expect(lerReais('1.250')).toBe(125000)
    expect(lerReais('90.5')).toBe(9050)
    expect(lerReais('')).toBeUndefined()
    expect(lerReais('abc')).toBeUndefined()
    expect(lerReais('1,2,3')).toBeUndefined()
  })
})

describe('pagamentoPadrao', () => {
  it('marca como paga no dia quando a paciente paga no fim da sessão', () => {
    expect(pagamentoPadrao({ modo: 'avulso', pagaNaSessao: true, valorSessaoCentavos: 20000, formaPadrao: 'pix' }, '2026-03-02')).toEqual({ modo: 'avulso', valorCentavos: 20000, forma: 'pix', pagoEm: '2026-03-02' })
  })
  it('deixa pendente quando paga depois e usa o pacote quando o combinado é pacote', () => {
    expect(pagamentoPadrao({ modo: 'avulso', pagaNaSessao: false }, '2026-03-02').pagoEm).toBeUndefined()
    expect(pagamentoPadrao({ modo: 'pacote', pagaNaSessao: false, valorSessaoCentavos: 18000 }, '2026-03-02')).toEqual({ modo: 'pacote', valorCentavos: 18000, forma: undefined })
    expect(pagamentoPadrao({ modo: 'sem-cobranca', pagaNaSessao: true }, '2026-03-02')).toEqual({ modo: 'sem-cobranca' })
    expect(pagamentoPadrao(undefined, '2026-03-02')).toEqual({ modo: 'avulso', valorCentavos: undefined, forma: undefined })
  })
})

describe('calcularSituacao', () => {
  it('consome o pacote em ordem de data e marca como não paga quando acaba', () => {
    const sessoes = [sessao('s3', '2026-01-15', { modo: 'pacote' }), sessao('s1', '2026-01-01', { modo: 'pacote' }), sessao('s2', '2026-01-08', { modo: 'pacote' })]
    const r = calcularSituacao(sessoes, [pacote('k1', '2026-01-01', 2, { pagoEm: '2026-01-01' })])
    expect(r.porSessao.get('s1')).toMatchObject({ tipo: 'pacote', numero: 1, total: 2 })
    expect(r.porSessao.get('s2')).toMatchObject({ tipo: 'pacote', numero: 2 })
    expect(r.porSessao.get('s3')).toEqual({ tipo: 'pendente', valorCentavos: undefined, motivo: 'pacote-sem-saldo' })
    expect(r.pacotes[0].restantes).toBe(0)
    expect(rotuloEstado(r.porSessao.get('s3')!)).toBe('Não paga · pacote acabou')
  })

  it('um pacote novo com início anterior cobre sessões que estavam sem saldo', () => {
    const sessoes = [sessao('s1', '2026-01-01', { modo: 'pacote' }), sessao('s2', '2026-01-08', { modo: 'pacote' }), sessao('s3', '2026-01-15', { modo: 'pacote' })]
    const antes = calcularSituacao(sessoes, [pacote('k1', '2026-01-01', 1)])
    expect(inicioSugeridoPacote(sessoes, antes, '2026-02-01')).toBe('2026-01-08')
    const depois = calcularSituacao(sessoes, [pacote('k1', '2026-01-01', 1), pacote('k2', '2026-01-08', 4)])
    expect(depois.porSessao.get('s2')).toMatchObject({ tipo: 'pacote', pacoteId: 'k2', numero: 1, total: 4 })
    expect(depois.porSessao.get('s3')).toMatchObject({ tipo: 'pacote', pacoteId: 'k2', numero: 2 })
    expect(depois.pacotes[1].restantes).toBe(2)
  })

  it('não usa pacote que só vale depois da sessão', () => {
    const r = calcularSituacao([sessao('s1', '2026-01-01', { modo: 'pacote' })], [pacote('k1', '2026-02-01', 5)])
    expect(r.porSessao.get('s1')?.tipo).toBe('pendente')
  })

  it('avulso pago, avulso pendente, sem cobrança e não informado', () => {
    const r = calcularSituacao(
      [sessao('a', '2026-01-01', { modo: 'avulso', pagoEm: '2026-01-01', valorCentavos: 100 }), sessao('b', '2026-01-02', { modo: 'avulso' }), sessao('c', '2026-01-03', { modo: 'sem-cobranca' }), sessao('d', '2026-01-04')],
      [],
    )
    expect(r.porSessao.get('a')?.tipo).toBe('pago')
    expect(r.porSessao.get('b')?.tipo).toBe('pendente')
    expect(r.porSessao.get('c')?.tipo).toBe('sem-cobranca')
    expect(r.porSessao.get('d')?.tipo).toBe('nao-informado')
    expect(sessoesPendentes([sessao('b', '2026-01-02', { modo: 'avulso' })], r).map((s) => s.id)).toEqual(['b'])
  })

  it('o que está a receber leva o nome certo: falta não conta como sessão', () => {
    const falta = { tipo: 'agendamento', situacao: 'falta' } as Agendamento
    const s = sessao('a', '2026-01-01').dados
    expect(contarCobraveis([])).toBe('0 sessões')
    expect(contarCobraveis([s, falta])).toBe('1 sessão e 1 falta')
    expect(contarCobraveis([falta, falta])).toBe('2 faltas')
    expect(contarCobraveis([s, s, falta, { ...falta, situacao: 'cancelada' }])).toBe('2 sessões, 1 falta e 1 desmarcação')
  })
})

describe('marcarComoPagas', () => {
  it('transforma pendentes em avulsas pagas e preenche o valor combinado', () => {
    const [s] = marcarComoPagas([sessao('s', '2026-01-01', { modo: 'pacote' }).dados], '2026-01-31', 'pix', 15000)
    expect(s.pagamento).toEqual({ modo: 'avulso', pagoEm: '2026-01-31', forma: 'pix', valorCentavos: 15000 })
  })
})

describe('resumirPeriodo', () => {
  const dados = {
    pacientes: [paciente('p1', 'Bia', { cobranca: { modo: 'pacote', pagaNaSessao: false, valorSessaoCentavos: 20000, cpf: '111' } }), paciente('p2', 'Ana', { cobranca: { modo: 'avulso', pagaNaSessao: true } })],
    sessoes: [
      sessao('s1', '2026-01-10', { modo: 'pacote' }),
      sessao('s2', '2026-01-17', { modo: 'pacote' }),
      sessao('s3', '2026-02-03', { modo: 'pacote' }), // pacote acabou: pendente pelo valor combinado
      sessao('a1', '2026-01-31', { modo: 'avulso', pagoEm: '2026-02-01', valorCentavos: 15000, forma: 'dinheiro', recibo: true }, 'p2'),
      sessao('a2', '2026-02-07', { modo: 'avulso' }, 'p2'), // pendente sem valor
    ],
    pacotes: [pacote('k1', '2026-01-01', 2, { pagoEm: '2026-01-05', valorCentavos: 36000, forma: 'pix' })],
  }

  it('recebido pela data do pagamento e pendente pela data da sessão', () => {
    const jan = resumirPeriodo(dados, '2026-01')
    expect(jan.recebidoCentavos).toBe(36000)
    expect(jan.sessoes).toBe(3)
    expect(jan.sessoesPacote).toBe(2)
    expect(jan.pendenteCentavos).toBe(0)

    const fev = resumirPeriodo(dados, '2026-02')
    expect(fev.recebidoCentavos).toBe(15000)
    expect(fev.pendenteCentavos).toBe(20000)
    expect(fev.pendentesSemValor).toBe(1)
    expect(fev.porForma).toEqual({ dinheiro: 15000 })
    expect(fev.recibosPendentes).toBe(0)
  })

  it('diz quantos dos itens do período são faltas cobradas', () => {
    const falta = { id: 'f', dados: { tipo: 'agendamento', pacienteId: 'p1', data: '2026-01-24', situacao: 'falta' } } as unknown as (typeof dados.sessoes)[number]
    const jan = resumirPeriodo({ ...dados, sessoes: [...dados.sessoes, falta] }, '2026-01')
    expect([jan.sessoes, jan.faltas]).toEqual([4, 1])
    expect(resumirPeriodo(dados, '2026-01').faltas).toBe(0)
  })

  it('ano soma os meses e separa por paciente', () => {
    const ano = resumirPeriodo(dados, '2026')
    expect(ano.recebidoCentavos).toBe(51000)
    expect(ano.porPaciente.map((l) => [l.nome, l.recebidoCentavos, l.pendenteCentavos])).toEqual([
      ['Ana', 15000, 0],
      ['Bia', 36000, 20000],
    ])
    expect(ano.porMes.map((m) => m.mes)).toEqual(['2026-01', '2026-02'])
    expect(ano.recibosPendentes).toBe(1)
    const csv = lancamentosCsv(ano)
    expect(csv.split('\r\n')[1]).toBe('05/01/2026;Bia;111;;;Pacote de 2 sessões;Pix;360,00;não')
  })

  it('CSV não deixa texto digitado virar fórmula no Excel', () => {
    const resumo = {
      porPaciente: [{ pacienteId: 'p', nome: '=HIPERLINK("http://x")', cpf: '+55', pagadorNome: '@mae', pagadorCpf: '-1' }],
      lancamentos: [{ data: '2026-01-05', pacienteId: 'p', descricao: 'Sessão de 05/01', valorCentavos: 100, recibo: false }],
    } as unknown as Parameters<typeof lancamentosCsv>[0]
    expect(lancamentosCsv(resumo).split('\r\n')[1]).toBe(`05/01/2026;"'=HIPERLINK(""http://x"")";'+55;'@mae;'-1;Sessão de 05/01;;1,00;não`)
  })

  it('fechamento guarda os totais e acusa mudança posterior', () => {
    const jan = resumirPeriodo(dados, '2026-01')
    const f = criarFechamento(jan, '2026-02-01')
    expect(diferencaDoFechamento(f, jan)).toBeNull()
    const depois = resumirPeriodo({ ...dados, sessoes: [...dados.sessoes, sessao('x', '2026-01-20', { modo: 'avulso', pagoEm: '2026-01-20', valorCentavos: 100 }, 'p2')] }, '2026-01')
    expect(diferencaDoFechamento(f, depois)).toEqual({ recebido: 100, pendente: 0, sessoes: 1 })
  })
})

describe('recibo', () => {
  it('valor por extenso', async () => {
    const { valorPorExtenso } = await import('./financeiro')
    expect(valorPorExtenso(15000)).toBe('cento e cinquenta reais')
    expect(valorPorExtenso(10000)).toBe('cem reais')
    expect(valorPorExtenso(100)).toBe('um real')
    expect(valorPorExtenso(15050)).toBe('cento e cinquenta reais e cinquenta centavos')
    expect(valorPorExtenso(120000)).toBe('mil e duzentos reais')
    expect(valorPorExtenso(123000)).toBe('mil duzentos e trinta reais')
    expect(valorPorExtenso(200000)).toBe('dois mil reais')
    expect(valorPorExtenso(2101)).toBe('vinte e um reais e um centavo')
    expect(valorPorExtenso(100000000)).toBe('um milhão de reais')
    expect(valorPorExtenso(150000000)).toBe('um milhão e quinhentos mil reais')
    expect(valorPorExtenso(123000000)).toBe('um milhão duzentos e trinta mil reais')
    expect(valorPorExtenso(100050000)).toBe('um milhão e quinhentos reais')
  })
  it('pacote no recibo: a última sessão leva o resto e a soma bate com o valor pago', async () => {
    const { itensRecibo } = await import('./financeiro')
    const sessoes = ['2026-03-02', '2026-03-09', '2026-03-16'].map((d, i) => sessao(String(i), d, { modo: 'pacote' }))
    const itens = itensRecibo(sessoes, [pacote('k', '2026-03-01', 3, { valorCentavos: 100000, pagoEm: '2026-03-01' })], '2026-03-01', '2026-03-31')
    expect(itens.map((i) => i.valorCentavos)).toEqual([33333, 33333, 33334])
  })
  it('falta cobrada e paga não entra no recibo de reembolso, que declara atendimento feito', async () => {
    const { itensRecibo } = await import('./financeiro')
    const pago: PagamentoSessao = { modo: 'avulso', pagoEm: '2026-03-02', valorCentavos: 20000 }
    const falta = { id: 'f', dados: { tipo: 'agendamento', pacienteId: 'p1', data: '2026-03-09', situacao: 'falta', pagamento: pago } }
    expect(itensRecibo([sessao('a', '2026-03-02', pago), falta], [], '2026-03-01', '2026-03-31')).toEqual([{ data: '2026-03-02', valorCentavos: 20000 }])
  })
  it('itens do recibo: avulsas pagas e sessões de pacote pago', async () => {
    const { itensRecibo } = await import('./financeiro')
    const sessoes = [sessao('a', '2026-03-02', { modo: 'avulso', pagoEm: '2026-03-02', valorCentavos: 20000 }), sessao('b', '2026-03-09', { modo: 'avulso' }), sessao('c', '2026-03-16', { modo: 'pacote' }), sessao('d', '2026-04-01', { modo: 'pacote' })]
    const itens = itensRecibo(sessoes, [pacote('k', '2026-03-10', 4, { valorCentavos: 70000, pagoEm: '2026-03-10' })], '2026-03-01', '2026-03-31')
    expect(itens).toEqual([
      { data: '2026-03-02', valorCentavos: 20000 },
      { data: '2026-03-16', valorCentavos: 17500 },
    ])
  })
})
