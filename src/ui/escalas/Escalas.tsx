// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { estadoAtual, segmentosDeFase } from '../../domain/ciclo'
import { formatarDia, hojeLocal, somarDias } from '../../domain/datas'
import {
  compararMetades,
  composicaoJanela,
  DIAS_JANELA,
  ESCALAS,
  MINIMO_DIAS_METADE,
  MINIMO_POR_GRUPO,
  metadeDaJanela,
  ORDEM_ESCALAS,
  ROTULO_METADE,
  serieEscala,
  type IdEscala,
} from '../../domain/escalas'
import type { AplicacaoEscala, Paciente } from '../../domain/tipos'
import { Secao, Vazio } from '../comum'
import { useCofre, useRegistros } from '../contexto'
import { detalheComRascunho } from '../rascunho'
import { ir } from '../rotas'
import { FormularioEscala, type ResultadoSalvo } from './FormularioEscala'
import { GraficoEscalas } from './GraficoEscalas'
import './escalas.css'

const fmt = (v: number | null) => (v === null ? '—' : v.toFixed(1).replace('.', ','))
const sinal = (v: number) => (v > 0 ? `+${v}` : `${v}`)

type Edicao = { escala: IdEscala; id?: string } | null

const APLICACOES_VISIVEIS = 6

/** Aba Escalas: aplicar PHQ-9 e GAD-7, ver a evolução sobre as fases do ciclo e o histórico de aplicações. */
export function Escalas({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const cofre = useCofre()
  const itens = useRegistros('escala', pacienteId)
  const menstruacoes = useRegistros('menstruacao', pacienteId).map((m) => m.dados)
  const hoje = hojeLocal()
  // Com uma escala pela metade recuperada de um bloqueio, ela já abre.
  const [edicao, setEdicao] = useState<Edicao>(() => {
    const [escala, id] = detalheComRascunho(cofre, 'escala', pacienteId)?.split('|') ?? []
    return escala ? { escala: escala as IdEscala, id: id || undefined } : null
  })
  const [salvo, setSalvo] = useState<ResultadoSalvo | null>(null)
  const [verTodas, setVerTodas] = useState(false)

  const aplicacoes = itens.map((i) => i.dados)
  const idDe = new Map<AplicacaoEscala, string>(itens.map((i) => [i.dados, i.id]))
  const estado = paciente.acompanharCiclo ? estadoAtual(menstruacoes, hoje, paciente.situacaoReprodutiva) : null
  const mostrarFases = estado?.tipo === 'ativo' && !estado.hormonal
  // Só as aplicações desde que a situação atual (ciclando) começou entram nas fases: antes, podia haver
  // anticoncepcional hormonal ou gestação, e o sangramento de pausa não é ciclo.
  const inicioCiclo = paciente.situacaoReprodutiva === 'ciclando' ? paciente.situacaoDesde : undefined
  const noCiclo = inicioCiclo ? aplicacoes.filter((a) => a.data >= inicioCiclo) : aplicacoes
  const primeira = noCiclo.reduce<string | null>((m, a) => (m === null || a.data < m ? a.data : m), null)
  const inicioFases = primeira ? (inicioCiclo && inicioCiclo > somarDias(primeira, -DIAS_JANELA) ? inicioCiclo : somarDias(primeira, -DIAS_JANELA)) : null
  const segmentos = mostrarFases && inicioFases ? segmentosDeFase(menstruacoes, inicioFases, hoje) : []
  const historico = ORDEM_ESCALAS.flatMap((id) => serieEscala(aplicacoes, id)).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
  const comparacoes = mostrarFases ? ORDEM_ESCALAS.map((id) => compararMetades(noCiclo, id, segmentos)).filter((c) => c.lutea.n + c.folicular.n > 0) : []
  const editando = edicao?.id ? itens.find((i) => i.id === edicao.id) : undefined

  const abrir = (escala: IdEscala, id?: string) => {
    setSalvo(null)
    setEdicao({ escala, id })
  }

  return (
    <div>
      <Secao
        titulo="Escalas de rastreio"
        acao={
          !edicao && (
            <div className="acoes-escala">
              {ORDEM_ESCALAS.map((id) => (
                <button key={id} type="button" className="botao-secundario botao-escala" onClick={() => abrir(id)}>
                  Aplicar {ESCALAS[id].sigla}
                </button>
              ))}
            </div>
          )
        }
      >
        {salvo && (
          <div className={salvo.alertaCriado ? 'aviso-salvo aviso-salvo-risco' : 'aviso-salvo'} role="status">
            <p>
              {ESCALAS[salvo.escala].sigla} salvo: {salvo.total} de {ESCALAS[salvo.escala].maximo} ({salvo.faixa}).
            </p>
            {salvo.alertaCriado && (
              <p>
                <strong>Risco:</strong> o alerta ficou fixado no topo da paciente. Registre a avaliação de risco na sessão de hoje.{' '}
                <button type="button" className="botao-link" onClick={() => ir(`/paciente/${pacienteId}/sessoes`)}>
                  Ir para Sessões
                </button>
              </p>
            )}
          </div>
        )}

        {edicao && (
          <FormularioEscala
            key={`${edicao.escala}-${edicao.id ?? 'nova'}`}
            pacienteId={pacienteId}
            escala={edicao.escala}
            inicial={editando}
            aoCancelar={() => setEdicao(null)}
            aoSalvar={(r) => {
              setEdicao(null)
              setSalvo(r)
            }}
          />
        )}

        {aplicacoes.length === 0 && !edicao ? (
          <Vazio>Nenhuma escala aplicada. Toque em Aplicar PHQ-9 ou Aplicar GAD-7 para registrar a primeira.</Vazio>
        ) : (
          <GraficoEscalas aplicacoes={aplicacoes} menstruacoes={menstruacoes} hoje={hoje} mostrarFases={mostrarFases} inicioCiclo={inicioCiclo} />
        )}
        <details className="sobre-escalas">
          <summary>Sobre estas escalas</summary>
          <p className="txt-fraco nota">
            PHQ-9 e GAD-7 são instrumentos de rastreio de domínio público. Entram como fonte complementar (Res. CFP 31/2022, art. 4º) e não substituem a avaliação
            psicológica nem dão diagnóstico. Mudança confiável: {ESCALAS.phq9.mudancaConfiavel} pontos no PHQ-9 e {ESCALAS.gad7.mudancaConfiavel} no GAD-7.
          </p>
          {inicioCiclo && mostrarFases && (
            <p className="txt-fraco nota">As fases do ciclo só valem para as aplicações desde {formatarDia(inicioCiclo)}, quando a situação reprodutiva atual começou.</p>
          )}
        </details>
      </Secao>

      {comparacoes.length > 0 && (
        <Secao titulo="Pontuação por metade do ciclo">
          <p className="txt-fraco nota">
            As duas escalas perguntam sobre as últimas 2 semanas. Cada aplicação conta para a metade do ciclo que ocupou pelo menos {MINIMO_DIAS_METADE} desses{' '}
            {DIAS_JANELA} dias: lútea (lútea inicial e pré-menstrual) ou folicular (menstrual e folicular). As outras ficam como mistas.
          </p>
          <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Pontuação por metade do ciclo">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Escala</th>
                  <th>Metade lútea</th>
                  <th>Metade folicular</th>
                  <th>Diferença</th>
                  <th>Mistas</th>
                </tr>
              </thead>
              <tbody>
                {comparacoes.map((c) => (
                  <tr key={c.escala}>
                    <td>{ESCALAS[c.escala].sigla}</td>
                    <td>
                      <MediaMetade n={c.lutea.n} media={c.lutea.media} />
                    </td>
                    <td>
                      <MediaMetade n={c.folicular.n} media={c.folicular.media} />
                    </td>
                    <td>{c.diferenca === null ? <span className="txt-fraco">poucos dados</span> : `${c.diferenca > 0 ? '+' : ''}${fmt(c.diferenca)}`}</td>
                    <td>{c.mista}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {comparacoes
            .filter((c) => c.diferenca !== null && c.diferenca >= ESCALAS[c.escala].mudancaConfiavel)
            .map((c) => (
              <p key={c.escala} className="sinal-escala">
                <strong>Para avaliar:</strong> no {ESCALAS[c.escala].sigla}, a média fica {fmt(c.diferenca)} pontos maior quando as 2 semanas caem na metade lútea. Pode ser
                piora pré-menstrual de um quadro ou TDPM; o registro diário em pelo menos dois ciclos ajuda a separar.
              </p>
            ))}
          <p className="txt-fraco nota">A diferença só aparece com pelo menos {MINIMO_POR_GRUPO} aplicações em cada metade.</p>
        </Secao>
      )}

      {historico.length > 0 && (
        <Secao titulo="Aplicações">
          <ol className="lista-aplicacoes">
            {(verTodas ? historico : historico.slice(0, APLICACOES_VISIVEIS)).map((p) => {
              const id = idDe.get(p.aplicacao)!
              const def = ESCALAS[p.aplicacao.escala]
              const metade = mostrarFases ? metadeDaJanela(composicaoJanela(p.data, segmentos)) : null
              return (
                <li key={id} className="aplicacao">
                  <div className="aplicacao-topo">
                    <strong>{formatarDia(p.data)}</strong>
                    <span>{def.sigla}</span>
                    <span className="aplicacao-total">{p.total === null ? 'incompleta' : `${p.total} de ${def.maximo}`}</span>
                    {p.faixa && <span className={`selo selo-faixa faixa-grau-${p.faixa.grau}`}>{p.faixa.rotulo}</span>}
                    {p.risco && <span className="selo selo-risco">Risco: item 9 = {p.valorItemRisco}</span>}
                    {p.variacao !== null && (
                      <span className="txt-fraco">
                        {sinal(p.variacao)}
                        {p.mudanca === 'piora' ? ' · piora confiável' : p.mudanca === 'melhora' ? ' · melhora confiável' : ''}
                      </span>
                    )}
                  </div>
                  <div className="txt-fraco aplicacao-detalhe">
                    {p.aplicacao.modo === 'autopreenchida' ? 'Respondida pela paciente' : 'Aplicada na sessão'}
                    {metade && metade !== 'indeterminada' && ` · ${ROTULO_METADE[metade].toLowerCase()}`}
                    {p.aplicacao.dificuldade !== undefined && ` · ${def.opcoesDificuldade[p.aplicacao.dificuldade].toLowerCase()}`}
                  </div>
                  {p.aplicacao.observacao && <p className="texto-livre">{p.aplicacao.observacao}</p>}
                  <details className="historico">
                    <summary>Ver respostas</summary>
                    <ol className="respostas-escala">
                      {def.itens.map((t, i) => (
                        <li key={i}>
                          <span>{t}</span> <strong>{p.aplicacao.respostas[i] ?? '—'}</strong>
                        </li>
                      ))}
                    </ol>
                    <div className="acoes-aplicacao">
                      <button type="button" className="botao-secundario" onClick={() => abrir(p.aplicacao.escala, id)}>
                        Editar aplicação
                      </button>
                      <button
                        type="button"
                        className="botao-link botao-link-perigo"
                        onClick={() => confirm(`Excluir a aplicação do ${def.sigla} de ${formatarDia(p.data)}?`) && cofre.excluir(id)}
                      >
                        Excluir aplicação
                      </button>
                    </div>
                  </details>
                </li>
              )
            })}
          </ol>
          {historico.length > APLICACOES_VISIVEIS && (
            <button type="button" className="botao-secundario ver-todas" onClick={() => setVerTodas((v) => !v)}>
              {verTodas ? 'Mostrar só as recentes' : `Ver todas as ${historico.length} aplicações`}
            </button>
          )}
        </Secao>
      )}
    </div>
  )
}

/** Média de uma metade do ciclo, ou "poucos dados" abaixo do mínimo de aplicações (DESIGN.md, regra clínica 3). */
function MediaMetade({ n, media }: { n: number; media: number | null }) {
  if (n === 0) return <>—</>
  const qtd = n === 1 ? '1 aplicação' : `${n} aplicações`
  if (n < MINIMO_POR_GRUPO) return <span className="txt-fraco">poucos dados ({qtd})</span>
  return (
    <>
      {fmt(media)} <span className="txt-fraco">({qtd})</span>
    </>
  )
}
