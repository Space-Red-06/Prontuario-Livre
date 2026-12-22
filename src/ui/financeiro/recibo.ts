// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Cofre } from '../../cofre/cofre'
import type { DiaISO } from '../../domain/datas'
import { formatarDia } from '../../domain/datas'
import { formatarReais, marcarComoPagas, valorPorExtenso, type Cobravel, type ItemRecibo, type Lancamento } from '../../domain/financeiro'
import { formatarCpf, soDigitos } from '../../domain/receitaSaude'
import { dataPorExtenso, type Documento } from '../../domain/relatorio'
import type { FormaPagamento, Paciente, Profissional } from '../../domain/tipos'
import { nomeExibido } from '../Pacientes'

/** Recibo de reembolso (plano de saúde): quem recebeu, quanto, de que sessões e a assinatura do profissional. */
export function montarRecibo(a: { paciente: Paciente; profissional?: Profissional; itens: ItemRecibo[]; hoje: DiaISO }): Documento {
  const { paciente, profissional, itens, hoje } = a
  const total = itens.reduce((s, i) => s + i.valorCentavos, 0)
  const n = itens.length
  const cobranca = paciente.cobranca
  const pagador = cobranca?.pagadorNome?.trim()
  const cpfPagador = cobranca?.pagadorCpf ? formatarCpf(cobranca.pagadorCpf) : ''
  const cpfPaciente = cobranca?.cpf ? formatarCpf(cobranca.cpf) : ''
  const cidade = profissional?.cidade?.trim()

  const quem = pagador || nomeExibido(paciente)
  const cpfQuem = (pagador ? cpfPagador : cpfPaciente) || '___'
  const sessoes = n === 1 ? '1 sessão' : `${n} sessões`
  const nomePaciente = `${nomeExibido(paciente)}${pagador && cpfPaciente ? `, CPF ${cpfPaciente}` : ''}`
  const texto = `Recebi de ${quem}, CPF ${cpfQuem}, a importância de ${formatarReais(total)} (${valorPorExtenso(total)}), referente a ${sessoes} de atendimento psicológico de ${nomePaciente}.`

  const assinatura: string[] = []
  if (profissional?.nome) assinatura.push(profissional.nome)
  if (profissional?.cpf && soDigitos(profissional.cpf)) assinatura.push(`CPF ${formatarCpf(profissional.cpf)}`)
  if (profissional?.crp) assinatura.push(`Psicólogo(a) · CRP ${profissional.crp}`)

  return {
    titulo: 'Recibo',
    secoes: [
      {
        titulo: 'Valor recebido',
        blocos: [
          { tipo: 'paragrafo', texto },
          { tipo: 'lista', itens: itens.map((i) => `${formatarDia(i.data)} · ${formatarReais(i.valorCentavos)}`) },
        ],
      },
    ],
    local: `${cidade ? `${cidade}, ` : ''}${dataPorExtenso(hoje)}.`,
    assinatura,
    rodape: 'Recibo para reembolso de despesa com atendimento psicológico. Para dedução no Imposto de Renda vale o recibo emitido no Receita Saúde.',
  }
}

/** Grava a mudança de pagamento numa sessão ou numa falta cobrada (agendamento). Devolve false se o registro sumiu. */
async function mudarPagamento(cofre: Cofre, id: string, mudar: <T extends Cobravel>(c: T) => T): Promise<boolean> {
  const c = cofre.obter(id, 'sessao') ?? cofre.obter(id, 'agendamento')
  if (!c) return false
  await cofre.salvar(c.dados.tipo === 'sessao' ? mudar(c.dados) : mudar(c.dados), id)
  return true
}

/** Marca como pagas sessões e faltas cobradas. Devolve quantas foram gravadas. */
export async function registrarPagamentos(cofre: Cofre, ids: string[], pagoEm: DiaISO, forma: FormaPagamento | undefined, valorPadrao: number | undefined): Promise<number> {
  let n = 0
  for (const id of ids) if (await mudarPagamento(cofre, id, (c) => marcarComoPagas([c], pagoEm, forma, valorPadrao)[0])) n++
  return n
}

/** Marca (ou desmarca) o recibo emitido no Receita Saúde de um lançamento: sessão, falta cobrada ou pacote. */
export async function marcarRecibo(cofre: Cofre, lancamento: Lancamento, recibo: boolean): Promise<void> {
  if (lancamento.origemTipo === 'sessao') {
    await mudarPagamento(cofre, lancamento.origem, (c) => (c.pagamento ? { ...c, pagamento: { ...c.pagamento, recibo } } : c))
  } else {
    const p = cofre.obter(lancamento.origem, 'pacote')
    if (p) await cofre.salvar({ ...p.dados, recibo }, lancamento.origem)
  }
}
