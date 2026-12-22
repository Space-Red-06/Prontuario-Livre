// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { descreverSerie, ocorrencias, quandoFalado, resumoPresenca, type Ocorrencia } from '../../domain/agenda'
import { hojeLocal, somarDias } from '../../domain/datas'
import type { Paciente } from '../../domain/tipos'
import { Secao } from '../comum'
import { useCofre } from '../contexto'
import { chaveRascunho } from '../rascunho'
import { ir } from '../rotas'
import { ItemOcorrencia } from './Agenda'
import { atualizada, ocorrenciaComRascunho, useDadosAgenda } from './dados'
import { FolhaOcorrencia } from './FolhaOcorrencia'
import { FormAgendar } from './FormAgendar'
import './agenda.css'

const DIAS_HISTORICO = 90
/** Abaixo disso a porcentagem de faltas engana mais do que informa (DESIGN.md: nunca inventar número). */
const MINIMO_TAXA = 5

function plural(n: number, um: string, varios: string) {
  return `${n} ${n === 1 ? um : varios}`
}

/**
 * Faixa da agenda dentro da paciente (aba Sessões): duas linhas com horário fixo, próxima sessão e
 * faltas, para não empurrar a evolução para baixo. A lista e o histórico ficam recolhidos; o número
 * de WhatsApp fica na Ficha.
 */
export function AgendaPaciente({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const cofre = useCofre()
  const dados = useDadosAgenda()
  const hoje = hojeLocal()
  const [aberta, setAberta] = useState<Ocorrencia | null>(() => ocorrenciaComRascunho(cofre, dados, pacienteId))
  const [agendando, setAgendando] = useState(() => cofre.rascunho(chaveRascunho('agendar', pacienteId)) !== undefined)

  const daPaciente = { ...dados, series: dados.series.filter((s) => s.dados.pacienteId === pacienteId), agendamentos: dados.agendamentos.filter((a) => a.dados.pacienteId === pacienteId) }
  const fixas = daPaciente.series.filter((s) => !s.dados.fim || s.dados.fim >= hoje)
  const proximas = ocorrencias(daPaciente, hoje, somarDias(hoje, 60))
    .filter((o) => o.situacao === 'marcada')
    .slice(0, 3)
  const passado = ocorrencias(daPaciente, somarDias(hoje, -DIAS_HISTORICO), hoje).filter((o) => o.situacao !== 'marcada')
  const resumo = resumoPresenca(passado)
  const ausencias = passado.filter((o) => o.situacao === 'falta' || o.situacao === 'cancelada' || o.situacao === 'pendente').reverse()
  const temAlgo = daPaciente.series.length > 0 || daPaciente.agendamentos.length > 0
  const proxima = proximas[0]

  const partesResumo = [
    resumo.realizadas > 0 ? plural(resumo.realizadas, 'realizada', 'realizadas') : null,
    resumo.faltas > 0 ? `${plural(resumo.faltas, 'falta', 'faltas')}${resumo.faltasCobradas > 0 ? ` (${resumo.faltasCobradas === resumo.faltas ? (resumo.faltas === 1 ? 'cobrada' : 'todas cobradas') : `${resumo.faltasCobradas} cobrada${resumo.faltasCobradas === 1 ? '' : 's'}`})` : ''}` : null,
    resumo.canceladasPaciente > 0 ? `${plural(resumo.canceladasPaciente, 'desmarcada', 'desmarcadas')} pela paciente` : null,
    resumo.canceladasProfissional > 0 ? `${plural(resumo.canceladasProfissional, 'desmarcada', 'desmarcadas')} por você` : null,
    resumo.semRegistro > 0 ? plural(resumo.semRegistro, 'sem registro', 'sem registro') : null,
  ].filter(Boolean)
  const recolhidos = proximas.length + ausencias.length

  return (
    <Secao
      titulo="Agenda"
      acao={
        <span className="agenda-acoes">
          {temAlgo && (
            <button type="button" className="botao-secundario agenda-acao" onClick={() => ir('/agenda')}>
              Ver agenda
            </button>
          )}
          {paciente.status === 'ativa' && (
            <button type="button" className="botao-secundario agenda-acao" onClick={() => setAgendando(true)}>
              Agendar
            </button>
          )}
        </span>
      }
    >
      {!temAlgo && <p className="vazio">Nenhum horário marcado.{paciente.status === 'ativa' ? ' Agendar marca um horário fixo ou uma sessão avulsa.' : ''}</p>}

      {temAlgo && (
        <div className="agenda-faixa">
          <p>
            {fixas.length > 0 ? (
              <>
                <span className="campo-rotulo">Horário fixo:</span> {fixas.map((s) => `${descreverSerie(s.dados)} (${s.dados.modalidade})`).join('; ')}
              </>
            ) : (
              <span className="txt-fraco">Sem horário fixo.</span>
            )}
            {proxima && (
              <>
                {' · '}
                <span className="campo-rotulo">Próxima:</span>{' '}
                <button type="button" className="botao-link" onClick={() => setAberta(proxima)}>
                  {quandoFalado(proxima.data, proxima.hora, hoje)}
                </button>
              </>
            )}
          </p>
          <p className="nota">
            <span className="campo-rotulo">Últimos {DIAS_HISTORICO} dias:</span> {partesResumo.length ? partesResumo.join(' · ') : 'nenhuma sessão registrada.'}
            {resumo.taxaFaltas !== null && resumo.faltas > 0 && resumo.realizadas + resumo.faltas >= MINIMO_TAXA && <span className="txt-fraco"> · {Math.round(resumo.taxaFaltas * 100)}% de faltas</span>}
          </p>
        </div>
      )}

      {recolhidos > 0 && (
        <details className="historico agenda-paciente-historico">
          <summary>Próximas sessões e ausências ({recolhidos})</summary>
          {proximas.length > 0 && (
            <div className="agenda-paciente-bloco">
              <span className="campo-rotulo">Próximas</span>
              <ul className="agenda-lista">
                {proximas.map((o) => (
                  <li key={o.chave}>
                    <ItemOcorrencia o={o} dados={dados} comData semNome aoAbrir={() => setAberta(o)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {ausencias.length > 0 && (
            <div className="agenda-paciente-bloco">
              <span className="campo-rotulo">Faltas, desmarcações e sessões sem registro</span>
              <ul className="agenda-lista">
                {ausencias.map((o) => (
                  <li key={o.chave}>
                    <ItemOcorrencia o={o} dados={dados} comData semNome aoAbrir={() => setAberta(o)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </details>
      )}

      {aberta && <FolhaOcorrencia ocorrencia={atualizada(dados, aberta)} aoFechar={() => setAberta(null)} />}
      {agendando && <FormAgendar pacienteId={pacienteId} aoFechar={() => setAgendando(false)} />}
    </Secao>
  )
}
