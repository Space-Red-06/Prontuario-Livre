// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Cofre } from '../../cofre/cofre'
import {
  CONFIG_PADRAO,
  diaCurto,
  diaDaSemana,
  horaDeMinutos,
  ID_CONFIG_AGENDA,
  minutosDoDia,
  mudancasDuplicadas,
  NOME_DIA,
  ocorrencias,
  registroDaOcorrencia,
  type Agendamento,
  type ConfigAgenda,
  type DadosAgenda,
  type Ocorrencia,
} from '../../domain/agenda'
import { hojeLocal, somarDias } from '../../domain/datas'
import { numeroWhatsApp } from '../../domain/lembrete'
import type { Paciente } from '../../domain/tipos'
import { useCofre, useRegistros, useVersaoCofre } from '../contexto'
import { detalheComRascunho } from '../rascunho'

export interface DadosAgendaUI extends DadosAgenda {
  fichas: Map<string, Paciente>
}

/** Tudo o que a agenda precisa, relido a cada mudança no cofre. */
export function useDadosAgenda(): DadosAgendaUI {
  const series = useRegistros('serie-agenda')
  const agendamentos = useRegistros('agendamento')
  const sessoes = useRegistros('sessao')
  const pacientes = useRegistros('paciente')
  const fichas = new Map(pacientes.map((p) => [p.id, p.dados]))
  return { series, agendamentos, sessoes: sessoes.map((s) => s.dados), pacientes: fichas, fichas }
}

/** Sessão da agenda com um formulário pela metade, recuperado de um bloqueio. */
export function ocorrenciaComRascunho(cofre: Cofre, dados: DadosAgendaUI, pacienteId: string): Ocorrencia | null {
  const [chave] = detalheComRascunho(cofre, 'ocorrencia', pacienteId)?.split('|') ?? []
  if (!chave) return null
  const hoje = hojeLocal()
  return ocorrencias(dados, somarDias(hoje, -365), somarDias(hoje, 365)).find((o) => o.chave === chave) ?? null
}

export function useConfigAgenda(): ConfigAgenda {
  const cofre = useCofre()
  useVersaoCofre()
  return { ...CONFIG_PADRAO, ...cofre.obter(ID_CONFIG_AGENDA, 'config-agenda')?.dados }
}

export function whatsappDaPaciente(p: Paciente | undefined): string | null {
  if (!p) return null
  return p.whatsapp ?? numeroWhatsApp(p.contato)
}

/** Grava a mudança de uma ocorrência e apaga cópias concorrentes da mesma semana, se houver. */
export async function salvarMudanca(cofre: Cofre, o: Ocorrencia, mudanca: Parameters<typeof registroDaOcorrencia>[1]): Promise<string> {
  const { id, dados } = registroDaOcorrencia(o, mudanca)
  const novoId = await cofre.salvar(dados, id)
  await limparDuplicadas(cofre, dados)
  return novoId
}

export async function salvarRegistro(cofre: Cofre, dados: Agendamento, id?: string): Promise<string> {
  const novoId = await cofre.salvar(dados, id)
  await limparDuplicadas(cofre, dados)
  return novoId
}

async function limparDuplicadas(cofre: Cofre, dados: Agendamento) {
  if (!dados.serieId) return
  const daSerie = cofre.listar('agendamento').filter((a) => a.dados.serieId === dados.serieId && a.dados.ocorrencia === dados.ocorrencia)
  for (const id of mudancasDuplicadas(daSerie)) await cofre.excluir(id)
}

/**
 * Desfazer a marcação (falta, cancelamento, presença). Se a mudança da série não guarda mais nada
 * (nem remarcação nem lembrete), o registro some e a semana volta a ser só a ocorrência da série.
 */
export async function desfazerMarcacao(cofre: Cofre, o: Ocorrencia) {
  if (!o.agendamentoId || !o.registro) return
  const r = o.registro
  if (r.serieId && !r.remarcadaDe && !r.lembreteEm) {
    await cofre.excluir(o.agendamentoId)
    return
  }
  await salvarMudanca(cofre, o, { situacao: undefined, canceladaPor: undefined, avisoEm: undefined, pagamento: undefined, motivo: undefined })
}

/** Reencontra a ocorrência depois de uma gravação, para o diálogo mostrar o estado novo. */
export function atualizada(dados: DadosAgenda, o: Ocorrencia): Ocorrencia {
  return ocorrencias(dados, o.data, o.data).find((x) => x.chave === o.chave) ?? o
}

/** "Quinta, 10/12 · 14:00 às 14:50" */
export function quandoCompleto(o: Pick<Ocorrencia, 'data' | 'hora' | 'duracaoMin'>, hoje = hojeLocal()): string {
  const dia = NOME_DIA[diaDaSemana(o.data)]
  const fim = horaDeMinutos(minutosDoDia(o.hora) + o.duracaoMin)
  return `${dia[0].toUpperCase()}${dia.slice(1)}, ${diaCurto(o.data, hoje)} · ${o.hora} às ${fim}`
}
