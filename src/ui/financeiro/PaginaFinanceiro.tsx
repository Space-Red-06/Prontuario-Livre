// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { formatarDia, hojeLocal } from '../../domain/datas'
import { criarFechamento, diferencaDoFechamento, formatarReais, lancamentosCsv, nomePeriodo, resumirPeriodo, ROTULO_FORMA, type ResumoPeriodo } from '../../domain/financeiro'
import { montarLote } from '../../domain/receitaSaude'
import type { Profissional } from '../../domain/tipos'
import { baixarArquivo, Campo, Secao, Vazio } from '../comum'
import { useCofre, useRegistros, useVersaoCofre } from '../contexto'
import { nomeExibido } from '../Pacientes'
import { ir } from '../rotas'
import { useCobraveis, useProfissional } from './dados'
import { marcarRecibo } from './recibo'
import { SeusDados } from './SeusDados'
import './financeiro.css'

type Visao = 'mes' | 'ano'

const sessoesN = (n: number) => `${n} ${n === 1 ? 'sessão' : 'sessões'}`
/** A falta cobrada entra na conta: o nome da coluna diz isso quando há alguma no período. */
const rotuloSessoes = (r: ResumoPeriodo) => (r.faltas ? 'Sessões e faltas' : 'Sessões')
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const comSinal = (c: number) => `${c > 0 ? '+' : ''}${formatarReais(c)}`

/** Desloca um período "AAAA-MM" (meses) ou "AAAA" (anos) em `n` unidades. */
function deslocar(periodo: string, n: number): string {
  if (periodo.length === 4) return String(Number(periodo) + n).padStart(4, '0')
  const [a, m] = periodo.split('-').map(Number)
  const t = a * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}

/** Página Financeiro (#/financeiro): recebimentos, a receber, fechamento e arquivos para o Receita Saúde. */
export function PaginaFinanceiro() {
  useVersaoCofre()
  const pacientes = useRegistros('paciente')
  const sessoes = useCobraveis()
  const pacotes = useRegistros('pacote')
  const hoje = hojeLocal()
  const [visao, setVisao] = useState<Visao>('mes')
  const [periodo, setPeriodo] = useState(hoje.slice(0, 7))
  const atual = visao === 'ano' ? hoje.slice(0, 4) : hoje.slice(0, 7)
  const resumo = resumirPeriodo({ pacientes, sessoes, pacotes }, periodo, nomeExibido)
  const rotuloSeta = visao === 'ano' ? 'ano' : 'mês'

  const trocarVisao = (v: Visao) => {
    setVisao(v)
    setPeriodo(v === 'ano' ? periodo.slice(0, 4) : periodo.length === 4 ? `${periodo}-${hoje.slice(5, 7)}` : periodo)
  }

  const formas = Object.entries(resumo.porForma).filter(([, v]) => v)
  const detalheForma = formas.length
    ? formas.map(([f, v]) => `${f === 'nao-informada' ? 'sem forma' : ROTULO_FORMA[f as keyof typeof ROTULO_FORMA]} ${formatarReais(v ?? 0)}`).join(' · ')
    : 'nenhum pagamento no período'

  return (
    <div>
      <h1>Financeiro</h1>

      <div className="segmentado" role="radiogroup" aria-label="Visão do período">
        {(
          [
            ['mes', 'Mês'],
            ['ano', 'Ano'],
          ] as [Visao, string][]
        ).map(([v, r]) => (
          <label key={v}>
            <input type="radio" name="visao" value={v} checked={visao === v} onChange={() => trocarVisao(v)} />
            <span>{r}</span>
          </label>
        ))}
      </div>

      <div className="periodo-nav">
        <button type="button" className="seta" aria-label={visao === 'ano' ? 'Ano anterior' : 'Mês anterior'} onClick={() => setPeriodo(deslocar(periodo, -1))}>
          ‹
        </button>
        <span className="periodo-nome">{cap(nomePeriodo(periodo))}</span>
        <button type="button" className="seta" aria-label={`Próximo ${rotuloSeta}`} onClick={() => setPeriodo(deslocar(periodo, 1))}>
          ›
        </button>
        <span className="espaco" />
        {periodo !== atual && (
          <button type="button" className="botao-link" onClick={() => setPeriodo(atual)}>
            Hoje
          </button>
        )}
      </div>

      <div className="numeros">
        <div className="numero">
          <span className="numero-rotulo">Recebido</span>
          <span className="numero-valor">{formatarReais(resumo.recebidoCentavos)}</span>
          <span className="numero-detalhe">{detalheForma}</span>
        </div>
        <div className={`numero${resumo.pendenteCentavos > 0 ? ' pendente' : ''}`}>
          <span className="numero-rotulo">A receber</span>
          <span className="numero-valor">{formatarReais(resumo.pendenteCentavos)}</span>
          {resumo.pendentesSemValor > 0 && <span className="numero-detalhe">{resumo.pendentesSemValor} sem valor definido</span>}
        </div>
        <div className="numero">
          <span className="numero-rotulo">{rotuloSessoes(resumo)}</span>
          <span className="numero-valor">{resumo.sessoes}</span>
          <span className="numero-detalhe">{`${resumo.sessoesPagas} ${resumo.sessoesPagas === 1 ? 'paga' : 'pagas'} · ${resumo.sessoesPacote} de pacote · ${resumo.sessoesPendentes} ${resumo.sessoesPendentes === 1 ? 'não paga' : 'não pagas'}`}</span>
        </div>
      </div>

      {visao === 'ano' && <MesAMes resumo={resumo} periodo={periodo} />}
      <PorPaciente resumo={resumo} />
      <Fechamento periodo={periodo} resumo={resumo} />
      <Exportar periodo={periodo} resumo={resumo} />

      <Secao titulo="Seus dados">
        <p className="txt-fraco">Usados no arquivo do Receita Saúde, nos recibos e nos relatórios.</p>
        <SeusDados />
      </Secao>
    </div>
  )
}

function MesAMes({ resumo, periodo }: { resumo: ResumoPeriodo; periodo: string }) {
  const maior = Math.max(0, ...resumo.porMes.map((m) => m.recebidoCentavos))
  return (
    <Secao titulo="Mês a mês">
      {resumo.porMes.length === 0 ? (
        <Vazio>Nenhuma sessão nem pagamento em {periodo}.</Vazio>
      ) : (
        <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Totais mês a mês">
          <table className="tabela">
            <thead>
              <tr>
                <th>Mês</th>
                <th className="num">{rotuloSessoes(resumo)}</th>
                <th className="num">Recebido</th>
                <th className="num">A receber</th>
              </tr>
            </thead>
            <tbody>
              {resumo.porMes.map((m) => (
                <tr key={m.mes}>
                  <td>{cap(nomePeriodo(m.mes).split(' de ')[0])}</td>
                  <td className="num">{m.sessoes}</td>
                  <td className="num">
                    <span className="barra-mes" aria-hidden="true" style={{ width: `${maior ? (m.recebidoCentavos / maior) * 6 : 0}rem` }} /> {formatarReais(m.recebidoCentavos)}
                  </td>
                  <td className="num">{formatarReais(m.pendenteCentavos)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="num">{resumo.sessoes}</td>
                <td className="num">{formatarReais(resumo.recebidoCentavos)}</td>
                <td className="num">{formatarReais(resumo.pendenteCentavos)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Secao>
  )
}

function PorPaciente({ resumo }: { resumo: ResumoPeriodo }) {
  return (
    <Secao titulo="Por paciente">
      {resumo.porPaciente.length === 0 ? (
        <Vazio>Nenhuma sessão nem pagamento neste período.</Vazio>
      ) : (
        <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Totais por paciente">
          <table className="tabela tabela-por-paciente">
            <thead>
              <tr>
                <th>Paciente</th>
                <th className="num col-sessoes">{rotuloSessoes(resumo)}</th>
                <th className="num">Recebido</th>
                <th className="num">A receber</th>
              </tr>
            </thead>
            <tbody>
              {resumo.porPaciente.map((l) => (
                <tr key={l.pacienteId}>
                  <td>
                    <button type="button" className="botao-link" onClick={() => ir(`/paciente/${l.pacienteId}/pagamentos`)}>
                      {l.nome}
                    </button>
                  </td>
                  <td className="num col-sessoes">{l.sessoes}</td>
                  <td className="num">{formatarReais(l.recebidoCentavos)}</td>
                  <td className="num">
                    {formatarReais(l.pendenteCentavos)}
                    {l.pendentesSemValor > 0 && <span className="txt-fraco sem-valor">{l.pendentesSemValor} sem valor</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Secao>
  )
}

function Fechamento({ periodo, resumo }: { periodo: string; resumo: ResumoPeriodo }) {
  const cofre = useCofre()
  const hoje = hojeLocal()
  // Id aleatório (o período não vai em claro no envelope); se dois aparelhos fecharem o mesmo período, vale o mais recente.
  const item = useRegistros('fechamento')
    .filter((i) => i.dados.periodo === periodo)
    .sort((a, b) => (a.dados.fechadoEm < b.dados.fechadoEm ? 1 : -1))[0]
  const f = item?.dados
  const [observacao, setObservacao] = useState('')
  const diferenca = f ? diferencaDoFechamento(f, resumo) : null

  return (
    <Secao titulo="Fechamento">
      <div className="fechamento">
        {f ? (
          <>
            <p>
              Fechado em {formatarDia(f.fechadoEm)}: recebido {formatarReais(f.recebidoCentavos)}, a receber {formatarReais(f.pendenteCentavos)}, {sessoesN(f.sessoes)}.
            </p>
            {f.observacao && <p className="txt-fraco">Observação: {f.observacao}</p>}
            {diferenca && (
              <p className="aviso-fechamento">
                Mudou depois do fechamento: recebido {comSinal(diferenca.recebido)}, a receber {comSinal(diferenca.pendente)}, sessões{' '}
                {diferenca.sessoes > 0 ? '+' : ''}
                {diferenca.sessoes}.
              </p>
            )}
            <div className="acoes">
              {diferenca && (
                <button type="button" className="botao" onClick={() => cofre.salvar(criarFechamento(resumo, hoje, f.observacao), item?.id)}>
                  Fechar de novo
                </button>
              )}
              <button
                type="button"
                className="botao-secundario"
                onClick={async () => {
                  if (!confirm('Reabrir este período? O fechamento guardado será apagado.')) return
                  if (item) await cofre.excluir(item.id)
                }}
              >
                Reabrir
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="txt-fraco">Fechar guarda os totais de hoje para conferir com o Carnê-Leão. Dá para continuar lançando; o app avisa se algo mudar.</p>
            <Campo rotulo="Observação">
              <textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} />
            </Campo>
            <div className="acoes">
              <button
                type="button"
                className="botao"
                onClick={async () => {
                  await cofre.salvar(criarFechamento(resumo, hoje, observacao.trim() || undefined))
                  setObservacao('')
                }}
              >
                Fechar {nomePeriodo(periodo)}
              </button>
            </div>
          </>
        )}
      </div>
    </Secao>
  )
}

function Exportar({ periodo, resumo }: { periodo: string; resumo: ResumoPeriodo }) {
  const cofre = useCofre()
  const profissional: Profissional | undefined = useProfissional()
  const [baixado, setBaixado] = useState(false)
  const [marcados, setMarcados] = useState<number | null>(null)
  const lote = montarLote(resumo, profissional)
  const bloqueado = lote.linhas === 0 || lote.problemas.some((p) => !p.pacienteId)
  const n = lote.incluidos.length

  const marcar = async () => {
    for (const l of lote.incluidos) await marcarRecibo(cofre, l, true)
    setBaixado(false)
    setMarcados(n)
  }

  return (
    <Secao titulo="Exportar">
      <div className="acoes-esquerda">
        <button type="button" className="botao-secundario" onClick={() => baixarArquivo(`financeiro-${periodo}.csv`, lancamentosCsv(resumo), 'text/csv;charset=utf-8')}>
          Planilha do período (.csv)
        </button>
      </div>
      <p className="nota txt-fraco">As planilhas saem sem cifra e trazem nomes e CPFs: guarde com cuidado.</p>

      <h3>Receita Saúde</h3>
      <p>{resumo.recibosPendentes === 1 ? '1 pagamento sem recibo emitido neste período.' : `${resumo.recibosPendentes} pagamentos sem recibo emitido neste período.`}</p>
      {lote.problemas.length > 0 && (
        <ul className="problemas">
          {lote.problemas.map((p, i) => (
            <li key={i}>
              {p.pacienteId ? (
                <>
                  <button type="button" className="botao-link" onClick={() => ir(`/paciente/${p.pacienteId}/pagamentos`)}>
                    {p.nome ?? 'Paciente'}
                  </button>{' '}
                  {p.motivo}
                </>
              ) : (
                p.motivo
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="acoes-esquerda">
        <button
          type="button"
          className="botao"
          disabled={bloqueado}
          onClick={async () => {
            if (!(await baixarArquivo(`receita-saude-${periodo}.csv`, lote.csv, 'text/csv'))) return
            setBaixado(true)
            setMarcados(null)
          }}
        >
          Baixar arquivo para o Carnê-Leão
        </button>
      </div>

      {baixado && (
        <>
          <p>No e-CAC, abra Carnê-Leão &gt; Escrituração &gt; Importar e use Analisar arquivo. Corrija o que ele apontar e clique em Importar: é isso que emite os recibos.</p>
          <div className="acoes-esquerda">
            <button type="button" className="botao-secundario" onClick={marcar}>
              {n === 1 ? 'Marcar este pagamento como recibo emitido' : `Marcar estes ${n} pagamentos como recibo emitido`}
            </button>
          </div>
        </>
      )}
      {marcados !== null && <p className="ok-texto">{marcados === 1 ? 'Pagamento marcado como recibo emitido.' : `${marcados} pagamentos marcados como recibo emitido.`}</p>}
      <p className="txt-fraco">Leiaute do Manual do Receita Saúde 2.1 (item 24): até 1.000 pagamentos do mesmo ano por arquivo.</p>
    </Secao>
  )
}
