// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { PARAMETROS_CICLO } from '../../domain/ciclo'
import { formatarDia } from '../../domain/datas'
import type { Menstruacao } from '../../domain/tipos'
import { historicoCiclos, medianaCiclos } from '../../domain/visoes'
import { Vazio } from '../comum'
import { barra } from './geometria'
import { useLargura } from './useLargura'

const H = 240
const MARGEM = { esq: 30, dir: 10, topo: 26, base: 42 }
const PASSO_GRADE = 10
const MAX_CICLOS = 12
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Rótulo curto do mês de início, como "jul/26". */
const rotuloMes = (iso: string) => `${MESES[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`

/** Duração de cada ciclo em barras, com a mediana como linha de referência. Cada barra é um ciclo fechado. */
export function GraficoCiclos({ menstruacoes }: { menstruacoes: Menstruacao[] }) {
  // Hook antes de qualquer retorno: o elemento precisa existir sempre para medir a largura.
  const [ref, largura] = useLargura<HTMLElement>(640)
  const ciclos = historicoCiclos(menstruacoes, MAX_CICLOS)

  if (ciclos.length === 0) {
    return (
      <figure className="grafico" ref={ref}>
        <Vazio>Registre pelo menos duas menstruações para ver a duração dos ciclos.</Vazio>
      </figure>
    )
  }

  // Sem nenhum ciclo válido não há mediana: não desenha linha nem número.
  const mediana = medianaCiclos(menstruacoes)
  // Uma unidade do desenho = 1 px na tela, para o texto manter o tamanho em qualquer largura.
  const W = Math.max(300, largura)
  const plotW = W - MARGEM.esq - MARGEM.dir
  const plotH = H - MARGEM.topo - MARGEM.base
  const maiorDuracao = Math.max(...ciclos.map((c) => c.duracao), mediana ?? 0)
  const yMax = Math.max(PASSO_GRADE * 4, Math.ceil((maiorDuracao + 2) / PASSO_GRADE) * PASSO_GRADE)
  const Y = (dias: number) => MARGEM.topo + plotH - (dias / yMax) * plotH
  const slot = plotW / ciclos.length
  // Em tela estreita os rótulos de mês se sobrepõem: mostra um a cada dois, sempre incluindo o mais recente.
  const apertado = slot < 46
  const largBarra = Math.min(36, slot * 0.6)
  const grades: number[] = []
  for (let v = 0; v <= yMax; v += PASSO_GRADE) grades.push(v)
  const qtd = ciclos.length === 1 ? '1 ciclo' : `${ciclos.length} ciclos`
  const resumo = mediana === null ? `Duração de ${qtd}, sem ciclo válido para a mediana` : `Duração de ${qtd}, mediana de ${mediana} dias`

  return (
    <figure className="grafico" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={resumo} className="grafico-svg">
        {grades.map((v) => (
          <g key={v}>
            <line x1={MARGEM.esq} x2={W - MARGEM.dir} y1={Y(v)} y2={Y(v)} className="grade" />
            <text x={MARGEM.esq - 6} y={Y(v) + 4} textAnchor="end" className="txt-fraco">
              {v}
            </text>
          </g>
        ))}
        <line x1={MARGEM.esq} x2={W - MARGEM.dir} y1={Y(0)} y2={Y(0)} className="eixo" />

        {ciclos.map((c, i) => {
          const x = MARGEM.esq + i * slot + (slot - largBarra) / 2
          const altura = (c.duracao / yMax) * plotH
          return (
            <g key={c.inicio}>
              {c.dentroDaFaixa ? (
                <path d={barra(x, largBarra, Y(0), altura, true)} className="barra-ciclo">
                  <title>{`Ciclo iniciado em ${formatarDia(c.inicio)}: ${c.duracao} dias`}</title>
                </path>
              ) : (
                <rect x={x} y={Y(c.duracao)} width={largBarra} height={altura} rx={3} className="barra-ciclo-fora">
                  <title>{`Ciclo iniciado em ${formatarDia(c.inicio)}: ${c.duracao} dias, fora da faixa de ${PARAMETROS_CICLO.duracaoMinima} a ${PARAMETROS_CICLO.duracaoMaxima}`}</title>
                </rect>
              )}
              {(!apertado || (ciclos.length - 1 - i) % 2 === 0) && (
                <text x={x + largBarra / 2} y={H - 18} textAnchor="middle" className="txt-fraco">
                  {rotuloMes(c.inicio)}
                </text>
              )}
            </g>
          )
        })}

        {mediana !== null && (
          <>
            <line x1={MARGEM.esq} x2={W - MARGEM.dir} y1={Y(mediana)} y2={Y(mediana)} className="linha-mediana" />
            <text x={MARGEM.esq} y={MARGEM.topo - 10} className="txt-forte">
              Mediana: {mediana} dias (linha tracejada)
            </text>
          </>
        )}

        {/* Por último, com o halo: a linha da mediana passa atrás do número, sem riscar. */}
        {ciclos.map((c, i) => (
          <text key={c.inicio} x={MARGEM.esq + i * slot + slot / 2} y={Y(c.duracao) - 6} textAnchor="middle" className={`rotulo-halo ${c.dentroDaFaixa ? 'txt-medio' : 'txt-fraco'}`}>
            {c.duracao}
          </text>
        ))}
      </svg>
      <figcaption className="grafico-legenda">
        Duração de cada ciclo, do início de uma menstruação até a seguinte.{' '}
        {mediana === null
          ? `Nenhum ciclo entre ${PARAMETROS_CICLO.duracaoMinima} e ${PARAMETROS_CICLO.duracaoMaxima} dias, então não há mediana para mostrar.`
          : 'A linha tracejada é a mediana dos ciclos válidos.'}{' '}
        Barras tracejadas ficam fora da faixa de {PARAMETROS_CICLO.duracaoMinima} a {PARAMETROS_CICLO.duracaoMaxima} dias e não entram na mediana.
      </figcaption>
    </figure>
  )
}
