// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { analisarPreMenstrual, ROTULO_DIMENSAO } from '../../domain/premenstrual'
import { detectarSinais, ROTULO_SINAL } from '../../domain/humor'
import { unificarDiario } from '../../domain/diarioPaciente'
import { diferencaDias, hojeLocal } from '../../domain/datas'
import type { Paciente } from '../../domain/tipos'
import { Dia, Secao, Vazio } from '../comum'
import { useRegistros } from '../contexto'
import { ir } from '../rotas'
import { TextosEsperando } from '../TextosEsperando'
import { AcompanhamentoEncerrado } from '../Encerramento'
import { ComplementosResumo } from '../alertas/ComplementosResumo'
import { ParaEstaSessao } from './ParaEstaSessao'

/** dd/mm no ano corrente; dd/mm/aaaa nos outros, para a lista de sinais não repetir o ano. */
function dataCurta(dia: string, hoje: string): string {
  const [a, m, d] = dia.split('-')
  return a === hoje.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${a}`
}

type SinalDetectado = ReturnType<typeof detectarSinais>[number]

/** Dias mistos repetidos viram um item só, com os períodos; os outros tipos seguem um a um. */
function agruparSinais(sinais: SinalDetectado[]) {
  const grupos = new Map<string, { chave: string; tipo: SinalDetectado['tipo']; descricao: string; periodos: { inicio: string; fim: string }[] }>()
  sinais.forEach((s, k) => {
    const chave = s.tipo === 'misto' ? 'misto' : `k${k}`
    const g = grupos.get(chave) ?? { chave, tipo: s.tipo, descricao: s.descricao, periodos: [] }
    g.periodos.push({ inicio: s.inicio, fim: s.fim })
    grupos.set(chave, g)
  })
  return [...grupos.values()]
}

export function Resumo({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const sessoes = useRegistros('sessao', pacienteId)
  const diario = useRegistros('diario', pacienteId)
  const menstruacoes = useRegistros('menstruacao', pacienteId)
  const hoje = hojeLocal()

  const regs = unificarDiario(diario.map((d) => d.dados))
  const sinais = detectarSinais(regs, hoje)
  const pm = paciente.acompanharCiclo ? analisarPreMenstrual(menstruacoes.map((m) => m.dados), regs) : null
  const ultimas = [...sessoes].sort((a, b) => (a.dados.data < b.dados.data ? 1 : -1)).slice(0, 3)

  return (
    <div className="grade-resumo">
      <AcompanhamentoEncerrado pacienteId={pacienteId} paciente={paciente} />
      <TextosEsperando pacienteId={pacienteId} />
      <ParaEstaSessao pacienteId={pacienteId} />

      <MedicacoesEmUso pacienteId={pacienteId} />

      <ComplementosResumo pacienteId={pacienteId} paciente={paciente} />

      <Secao titulo="Sinais para avaliar">
        {sinais.length === 0 && !pm?.padraoConsistente ? (
          <Vazio>Nenhum sinal nos registros diários.</Vazio>
        ) : (
          <ul className="lista-simples">
            {pm?.padraoConsistente && (
              <li>
                <strong>Padrão pré-menstrual consistente</strong> em {pm.ciclosAlterados} ciclos ({pm.dimensoesAlteradas.map((d) => ROTULO_DIMENSAO[d].toLowerCase()).join(', ')}).
                Para avaliar: TDPM ou piora pré-menstrual de outro quadro.
              </li>
            )}
            {agruparSinais(sinais).map((g) => (
              <li key={g.chave}>
                <strong>{ROTULO_SINAL[g.tipo]}</strong>: {g.descricao} (
                {g.periodos
                  .map((p) => {
                    const dias = diferencaDias(p.fim, p.inicio) + 1
                    const quando = p.fim !== p.inicio ? `${dataCurta(p.inicio, hoje)} a ${dataCurta(p.fim, hoje)}` : dataCurta(p.inicio, hoje)
                    return `${quando}, ${dias} ${dias === 1 ? 'dia' : 'dias'}`
                  })
                  .join('; ')}
                )
              </li>
            ))}
          </ul>
        )}
        <p className="txt-fraco nota">Sinais são padrões nos registros, não diagnósticos.</p>
      </Secao>

      <Secao titulo="Últimas sessões" acao={<button className="botao-link" onClick={() => ir(`/paciente/${pacienteId}/sessoes`)}>Todas</button>}>
        {ultimas.length === 0 ? (
          <Vazio>Nenhuma sessão registrada.</Vazio>
        ) : (
          <ul className="lista-simples">
            {ultimas.map((s) => (
              <li key={s.id}>
                <strong>
                  <Dia dia={s.dados.data} />
                </strong>{' '}
                {s.dados.resumo.slice(0, 160)}
                {s.dados.resumo.length > 160 && '…'}
              </li>
            ))}
          </ul>
        )}
      </Secao>

      {(paciente.demanda || paciente.objetivos) && (
        <Secao titulo="Demanda e objetivos">
          {paciente.demanda && <p>{paciente.demanda}</p>}
          {paciente.objetivos && <p className="txt-fraco">{paciente.objetivos}</p>}
        </Secao>
      )}
    </div>
  )
}

/** Medicações em uso hoje; também na coluna de resumo das telas largas. */
export function MedicacoesEmUso({ pacienteId }: { pacienteId: string }) {
  const medicacoes = useRegistros('medicacao', pacienteId)
  const hoje = hojeLocal()
  const emUso = medicacoes.filter((m) => (!m.dados.fim || m.dados.fim >= hoje) && (!m.dados.inicio || m.dados.inicio <= hoje))
  return (
    <Secao titulo="Medicações em uso" acao={<button className="botao-link" onClick={() => ir(`/paciente/${pacienteId}/ficha`)}>Editar</button>}>
      {emUso.length === 0 ? (
        <Vazio>Nenhuma registrada.</Vazio>
      ) : (
        <ul className="lista-simples">
          {emUso.map((m) => (
            <li key={m.id}>
              <strong>{m.dados.nome}</strong> {m.dados.dose} {m.dados.frequencia && `· ${m.dados.frequencia}`}
              {m.dados.prescritor && <span className="txt-fraco"> · {m.dados.prescritor}</span>}
            </li>
          ))}
        </ul>
      )}
    </Secao>
  )
}
