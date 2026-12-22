// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useMemo, useState } from 'react'
import { ROTULO_FASE, segmentosDeFase, type FaseOuIndeterminada } from '../../domain/ciclo'
import { formatarDia, type DiaISO } from '../../domain/datas'
import type { Menstruacao, RegistroDiario } from '../../domain/tipos'
import { faseProjetada, ROTULO_CAMPO, semanasDoMes, type CampoNivel } from '../../domain/visoes'
import { corIntensidade, estiloFase } from './cores'
import { EscalaIntensidade, LegendaFases } from './Legendas'

const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const NOMES_DIA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const NIVEIS = ['Nada', 'Leve', 'Moderado', 'Grave']
/**
 * Opacidade de cada nível de 0 a 3. O nível 0 precisa aparecer (0,12, e não algo quase invisível), para não se
 * confundir com dia sem registro, que fica sem cor e com um travessão. Teto em 0,62 para o número seguir legível.
 */
const OPACIDADE_NIVEL = [0.12, 0.2, 0.42, 0.62]

interface Props {
  registros: RegistroDiario[]
  menstruacoes: Menstruacao[]
  hoje: DiaISO
  mostrarCiclo: boolean
}

/**
 * Calendário mensal: cada dia mostra um campo de humor pela intensidade e a fase do ciclo numa faixa embaixo.
 * Tocar num dia mostra o detalhe embaixo, porque no celular não há "passar o mouse".
 */
export function GraficoCalendario({ registros, menstruacoes, hoje, mostrarCiclo }: Props) {
  const [campo, setCampo] = useState<CampoNivel>('deprimido')
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)))
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)))
  const [diaAberto, setDiaAberto] = useState<DiaISO | null>(null)
  const semanas = useMemo(() => semanasDoMes(ano, mes), [ano, mes])
  const dias = useMemo(() => semanas.flat().filter((d): d is DiaISO => d !== null), [semanas])
  // Só os dias até hoje vêm dos segmentos reais; o resto é projetado em `faseProjetada`.
  const diasReais = useMemo(() => dias.filter((d) => d <= hoje), [dias, hoje])
  const segmentos = useMemo(
    () => (mostrarCiclo && diasReais.length ? segmentosDeFase(menstruacoes, diasReais[0], diasReais[diasReais.length - 1]) : []),
    [menstruacoes, diasReais, mostrarCiclo],
  )
  const porDia = useMemo(() => new Map(registros.map((r) => [r.data, r])), [registros])

  const faseDe = (dia: DiaISO): { fase: FaseOuIndeterminada; previsto: boolean; estimado: boolean } | undefined => {
    if (!mostrarCiclo) return undefined
    if (dia > hoje) {
      const p = faseProjetada(menstruacoes, dia, hoje)
      return p ? { ...p, estimado: false } : undefined
    }
    const seg = segmentos.find((s) => s.inicio <= dia && dia <= s.fim)
    return seg ? { fase: seg.fase, previsto: seg.previsto, estimado: seg.estimado } : undefined
  }
  const fasesDoMes = (['menstrual', 'folicular', 'ovulatoria', 'lutea', 'premenstrual', 'indeterminada'] as FaseOuIndeterminada[]).filter((f) =>
    dias.some((d) => faseDe(d)?.fase === f),
  )

  const textoDia = (dia: DiaISO): string => {
    const nivel = porDia.get(dia)?.[campo]
    const fase = faseDe(dia)
    return [
      formatarDia(dia),
      nivel !== undefined ? `${ROTULO_CAMPO[campo]} ${nivel} de 3 (${NIVEIS[nivel].toLowerCase()})` : dia > hoje ? 'dia ainda não chegou' : 'sem registro',
      fase ? `fase ${ROTULO_FASE[fase.fase].toLowerCase()}${fase.previsto ? ' (prevista)' : fase.estimado ? ' (estimada)' : ''}` : null,
    ]
      .filter(Boolean)
      .join(' · ')
  }

  const mesMostrado = `${ano}-${String(mes).padStart(2, '0')}`
  const mesAtual = hoje.slice(0, 7)
  const anterior = () => {
    if (mes === 1) {
      setMes(12)
      setAno(ano - 1)
    } else setMes(mes - 1)
    setDiaAberto(null)
  }
  const proximo = () => {
    if (mes === 12) {
      setMes(1)
      setAno(ano + 1)
    } else setMes(mes + 1)
    setDiaAberto(null)
  }

  return (
    <figure className="grafico">
      <div className="grafico-topo">
        <div className="mes-navegacao">
          <button type="button" className="botao-secundario" onClick={anterior} aria-label="Mês anterior">
            ‹
          </button>
          <strong>
            {NOMES_MES[mes - 1]} de {ano}
          </strong>
          <button type="button" className="botao-secundario" onClick={proximo} disabled={mesMostrado >= mesAtual} aria-label="Próximo mês">
            ›
          </button>
        </div>
        <label className="seletor-compacto">
          <span className="txt-fraco">Mostrar</span>
          <select value={campo} onChange={(e) => setCampo(e.target.value as CampoNivel)}>
            {(Object.keys(ROTULO_CAMPO) as CampoNivel[]).map((c) => (
              <option key={c} value={c}>
                {ROTULO_CAMPO[c]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <table className="calendario">
        <caption className="sr-only">
          {ROTULO_CAMPO[campo]} de cada dia em {NOMES_MES[mes - 1]} de {ano}, níveis de 0 a 3
        </caption>
        <thead>
          <tr>
            {NOMES_DIA.map((d) => (
              <th key={d} scope="col">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanas.map((semana, i) => (
            <tr key={i}>
              {semana.map((dia, j) => {
                if (!dia) return <td key={j} className="cal-vazio" />
                const nivel = porDia.get(dia)?.[campo]
                const fase = faseDe(dia)
                const futuro = dia > hoje
                const classes = [
                  'cal-dia',
                  dia === hoje ? 'cal-hoje' : '',
                  dia === diaAberto ? 'cal-selecionado' : '',
                  futuro ? 'cal-futuro' : '',
                  nivel !== undefined ? 'cal-com-nivel' : '',
                  !futuro && nivel === undefined ? 'cal-sem-registro' : '',
                ]
                  .filter(Boolean)
                  .join(' ')
                return (
                  <td key={j} className={classes} style={nivel === undefined ? undefined : { background: corIntensidade(OPACIDADE_NIVEL[nivel]) }}>
                    <button type="button" className="cal-botao" onClick={() => setDiaAberto(dia)} aria-label={textoDia(dia)} aria-pressed={dia === diaAberto}>
                      <span className="cal-num" aria-hidden="true">
                        {Number(dia.slice(8))}
                      </span>
                      <span className="cal-valor" aria-hidden="true">
                        {nivel ?? (futuro ? '' : '—')}
                      </span>
                    </button>
                    {fase && <span className={fase.previsto ? 'cal-fase prevista' : 'cal-fase'} style={{ ...estiloFase(fase.fase), opacity: fase.previsto || fase.estimado ? 0.45 : 1 }} aria-hidden="true" />}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="cal-detalhe txt-medio" aria-live="polite">
        {diaAberto ? textoDia(diaAberto) : 'Toque num dia para ver o detalhe.'}
      </p>

      <figcaption className="grafico-legenda">
        <div className="legenda-grupo">
          <span className="legenda-titulo">Humor</span>
          <EscalaIntensidade passos={OPACIDADE_NIVEL} rotulos={NIVEIS} />
          <span className="legenda-item txt-fraco">
            <span aria-hidden="true">—</span> sem registro
          </span>
        </div>
        {fasesDoMes.length > 0 && (
          <div className="legenda-grupo">
            <span className="legenda-titulo">Fase do ciclo</span>
            <LegendaFases fases={fasesDoMes} />
            <span className="legenda-item txt-fraco">faixa clara = estimada; tracejada = prevista</span>
          </div>
        )}
      </figcaption>
    </figure>
  )
}
