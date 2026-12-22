// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { ROTULO_SANGRAMENTO, SINTOMAS_CICLO, type EntradaDiario } from '../../convite/tipos'
import { hojeLocal, type DiaISO } from '../../domain/datas'
import { NIVEIS } from '../componentes'
import type { Diario } from '../nucleo'
import { diaPorExtenso, mesPorExtenso, podeEditar, quando } from '../util'

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const sangra = (e?: EntradaDiario) => e?.sangramento === 'leve' || e?.sangramento === 'moderado' || e?.sangramento === 'intenso'
const nivel = (v?: number) => (v === undefined ? undefined : NIVEIS[v]?.r)
const p2 = (n: number) => String(n).padStart(2, '0')

function Resumo({ e }: { e: EntradaDiario }) {
  const linhas: [string, string | undefined][] = [
    ['Tristeza', nivel(e.deprimido)],
    ['Euforia', nivel(e.elevado)],
    ['Irritação', nivel(e.irritavel)],
    ['Ansiedade', nivel(e.ansioso)],
    ['Sono', e.horasSono === undefined ? undefined : `${String(e.horasSono).replace('.', ',')} h`],
    ['Sangramento', e.sangramento && ROTULO_SANGRAMENTO[e.sangramento]],
    ['Medicação', e.adesao && { total: 'Tomou toda', parcial: 'Só parte', nenhuma: 'Não tomou' }[e.adesao]],
    ['Álcool', e.alcool ? 'Sim' : undefined],
    ['Outras drogas', e.drogas ? 'Sim' : undefined],
  ]
  const sintomas = SINTOMAS_CICLO.filter((s) => (e.sintomas?.[s.id] ?? 0) > 0).map((s) => `${s.curto} (${nivel(e.sintomas?.[s.id])?.toLowerCase()})`)
  return (
    <dl className="d-resumo-dia">
      {linhas
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      {sintomas.length > 0 && (
        <>
          <dt>Sintomas</dt>
          <dd>{sintomas.join(', ')}</dd>
        </>
      )}
      {e.nota && (
        <>
          <dt>Nota</dt>
          <dd>{e.nota}</dd>
        </>
      )}
    </dl>
  )
}

export function Historico({ diario }: { diario: Diario }) {
  const hoje = hojeLocal()
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)))
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)) - 1)
  const [escolhido, setEscolhido] = useState<DiaISO | null>(null)
  const dias = diario.todosOsDias()
  const porDia = new Map(dias.map((d) => [d.data, d]))
  const primeiro = new Date(ano, mes, 1).getDay()
  const total = new Date(ano, mes + 1, 0).getDate()
  const noMes = Array.from({ length: total }, (_, i) => `${ano}-${p2(mes + 1)}-${p2(i + 1)}`)
  const registrados = noMes.filter((d) => porDia.has(d)).length
  const ehMesAtual = ano === Number(hoje.slice(0, 4)) && mes === Number(hoje.slice(5, 7)) - 1
  const passados = ehMesAtual ? Number(hoje.slice(8, 10)) : total
  const sel = escolhido ? porDia.get(escolhido) : undefined

  const andar = (delta: number) => {
    const d = new Date(ano, mes + delta, 1)
    setAno(d.getFullYear())
    setMes(d.getMonth())
    setEscolhido(null)
  }

  return (
    <main className="d-pagina d-com-nav">
      <header className="d-cabecalho">
        <h1>Histórico</h1>
        <p className="d-sub">
          {dias.length === 0 ? 'Nenhum dia registrado ainda.' : `${registrados} de ${passados} ${passados === 1 ? 'dia registrado' : 'dias registrados'} neste mês.`}
        </p>
      </header>

      <section className="d-cartao" aria-label="Calendário">
        <div className="d-mes">
          <button type="button" aria-label="Mês anterior" onClick={() => andar(-1)}>
            ‹
          </button>
          <h2>{mesPorExtenso(ano, mes)}</h2>
          <button type="button" aria-label="Mês seguinte" disabled={ehMesAtual} onClick={() => andar(1)}>
            ›
          </button>
        </div>
        <div className="d-semana" aria-hidden="true">
          {SEMANA.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
        <div className="d-dias">
          {Array.from({ length: primeiro }, (_, i) => (
            <span key={`v${i}`} />
          ))}
          {noMes.map((d) => {
            const e = porDia.get(d)
            const futuro = d > hoje
            // O nome acessível começa pelo número visível (WCAG 2.5.3): "1 de dezembro, sem registro".
            const partes = [new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }), e ? 'registrado' : 'sem registro', sangra(e) ? `menstruação ${e?.sangramento}` : ''].filter(Boolean)
            return (
              <button
                key={d}
                type="button"
                disabled={futuro}
                className={['d-dia', e ? 'preenchido' : '', d === hoje ? 'hoje' : '', d === escolhido ? 'escolhido' : ''].join(' ')}
                aria-label={partes.join(', ')}
                aria-pressed={d === escolhido}
                onClick={() => setEscolhido(d)}
              >
                <span>{Number(d.slice(8))}</span>
                <span className="d-dia-marcas" aria-hidden="true">
                  {e && <span className="d-marca-registro" />}
                  {sangra(e) && <span className="d-marca-sangue" />}
                </span>
              </button>
            )
          })}
        </div>
        <div className="d-legenda">
          <span>
            <span className="d-marca-registro" aria-hidden="true" /> Dia registrado
          </span>
          <span>
            <span className="d-marca-sangue" aria-hidden="true" /> Menstruação
          </span>
        </div>
      </section>

      {escolhido && (
        <section className="d-cartao" aria-live="polite">
          <h2>{diaPorExtenso(escolhido)}</h2>
          {sel ? (
            <>
              <Resumo e={sel} />
              <p className="d-fraco">Preenchido {quando(sel.preenchidoEm)}.</p>
            </>
          ) : (
            <p className="d-fraco">Sem registro neste dia.</p>
          )}
          {podeEditar(escolhido, hoje) ? (
            <a className="d-botao-sec" href={`#/dia/${escolhido}`}>
              {sel ? 'Corrigir este dia' : 'Registrar este dia'}
            </a>
          ) : (
            <p className="d-fraco">Dias com mais de 7 dias não mudam mais, para o registro continuar fiel ao que você sentiu no dia.</p>
          )}
        </section>
      )}
    </main>
  )
}
