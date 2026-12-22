// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { ArmazenamentoIndexedDB } from '../../cofre/armazenamento'
import { Cofre } from '../../cofre/cofre'
import type { Agendamento } from '../../domain/agenda'
import { calcularSituacao, resumirPeriodo, sessoesPendentes, type CobravelItem } from '../../domain/financeiro'
import type { Paciente, Sessao } from '../../domain/tipos'
import { marcarRecibo, registrarPagamentos } from './recibo'

const paciente: Paciente = { tipo: 'paciente', nome: 'Ana', acompanharCiclo: false, situacaoReprodutiva: 'nao-se-aplica', status: 'ativa', cobranca: { modo: 'avulso', pagaNaSessao: false, valorSessaoCentavos: 18000 } }
let n = 0

async function preparar() {
  const cofre = await Cofre.criar(new ArmazenamentoIndexedDB(`teste-recibo-${n++}`), 's', { iteracoes: 1000 })
  const pacienteId = await cofre.salvar(paciente)
  const sessao: Sessao = { tipo: 'sessao', pacienteId, data: '2026-11-24', modalidade: 'presencial', risco: 'ausente', resumo: 'x', pagamento: { modo: 'avulso' } }
  const falta: Agendamento = { tipo: 'agendamento', pacienteId, data: '2026-12-01', hora: '14:00', duracaoMin: 50, modalidade: 'presencial', situacao: 'falta', motivo: 'viagem', pagamento: { modo: 'avulso' } }
  const idSessao = await cofre.salvar(sessao)
  const idFalta = await cofre.salvar(falta)
  const cobraveis = (): CobravelItem[] => [...cofre.listar('sessao'), ...cofre.listar('agendamento')]
  const resumo = () => resumirPeriodo({ pacientes: cofre.listar('paciente'), sessoes: cobraveis(), pacotes: [] }, '2026')
  return { cofre, idSessao, idFalta, cobraveis, resumo }
}

describe('pagamento de sessão e de falta cobrada', () => {
  it('registrar o pagamento quita a falta, sem perder o que a agenda guardou, e conta só o que gravou', async () => {
    const { cofre, idSessao, idFalta, cobraveis, resumo } = await preparar()
    expect(await registrarPagamentos(cofre, [idSessao, idFalta, 'id-que-sumiu'], '2026-12-10', 'pix', 18000)).toBe(2)
    expect(sessoesPendentes(cobraveis(), calcularSituacao(cobraveis(), []))).toHaveLength(0)
    expect(resumo()).toMatchObject({ pendenteCentavos: 0, recebidoCentavos: 36000 })
    expect(cofre.obter(idFalta, 'agendamento')?.dados).toMatchObject({ situacao: 'falta', motivo: 'viagem', hora: '14:00', pagamento: { pagoEm: '2026-12-10', forma: 'pix', valorCentavos: 18000 } })
  })

  it('o recibo emitido também fica marcado na falta, senão ela iria de novo no arquivo do Carnê-Leão', async () => {
    const { cofre, idSessao, idFalta, resumo } = await preparar()
    await registrarPagamentos(cofre, [idSessao, idFalta], '2026-12-10', 'pix', 18000)
    expect(resumo().recibosPendentes).toBe(2)
    for (const l of resumo().lancamentos) await marcarRecibo(cofre, l, true)
    expect(resumo().recibosPendentes).toBe(0)
  })
})
