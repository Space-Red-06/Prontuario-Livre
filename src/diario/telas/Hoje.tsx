// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ROTULO_SANGRAMENTO, SINTOMAS_CICLO, type Sangramento } from '../../convite/tipos'
import { ehDiaValido, hojeLocal, somarDias, type DiaISO } from '../../domain/datas'
import { AvisoCrise, Cartao, Escolha, PassoHoras, PerguntaNivel } from '../componentes'
import { ErroCaixa } from '../../convite/caixa'
import type { DiaEmEdicao, Diario } from '../nucleo'
import { diaAoVirar, diaPorExtenso, distancia, podeEditar, quando, DIAS_EDITAVEIS } from '../util'

const SANGRAMENTOS = (Object.keys(ROTULO_SANGRAMENTO) as Sangramento[]).map((v) => ({ v, r: ROTULO_SANGRAMENTO[v] }))

function salvoDe(diario: Diario, data: DiaISO): DiaEmEdicao {
  const salvo = diario.dia(data)
  if (!salvo) return { data }
  const { tipo: _t, preenchidoEm: _p, ...resto } = salvo
  return resto
}

/** O que estava sem salvar vem antes do que está salvo. */
const abrirDia = (diario: Diario, data: DiaISO): DiaEmEdicao => diario.rascunho(data) ?? salvoDe(diario, data)

const igual = (a: DiaEmEdicao, b: DiaEmEdicao) => JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b))
function ordenar(r: DiaEmEdicao) {
  return Object.fromEntries(
    Object.entries(r)
      .filter(([, v]) => v !== undefined && v !== '' && !(typeof v === 'object' && v && Object.values(v).every((x) => x === undefined)))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )
}

type EstadoEnvio = { tipo: 'nada' } | { tipo: 'nao-salvo' } | { tipo: 'salvando' } | { tipo: 'enviado' } | { tipo: 'pendente' } | { tipo: 'encerrado' } | { tipo: 'recusado'; motivo: string }

export function Hoje({ diario, diaInicial }: { diario: Diario; diaInicial?: string }) {
  const [hoje, setHoje] = useState<DiaISO>(hojeLocal)
  const [data, setData] = useState<DiaISO>(() =>
    diaInicial && ehDiaValido(diaInicial) && podeEditar(diaInicial, hoje) ? diaInicial : (diario.diasComRascunho().filter((d) => podeEditar(d, hoje)).at(-1) ?? hoje),
  )
  const [r, setR] = useState<DiaEmEdicao>(() => abrirDia(diario, data))
  const [recuperado, setRecuperado] = useState(() => diario.rascunho(data) !== undefined)
  const [envio, setEnvio] = useState<EstadoEnvio>({ tipo: 'nada' })
  const [alvo, setAlvo] = useState<HTMLElement | null>(null)
  const [encerrado, setEncerrado] = useState(false)
  const m = diario.config.modulos
  const salvo = diario.dia(data)
  const sujo = !igual(r, salvoDe(diario, data))
  const quem = diario.config.nomeProfissional || 'quem acompanha você'
  const sintomasMarcados = Object.values(r.sintomas ?? {}).filter((v) => v !== undefined).length
  // Um toque marca os 9 como Nada: assim os dias sem sintomas também entram na comparação pré × pós-menstrual.
  const semSintomas = SINTOMAS_CICLO.every((x) => r.sintomas?.[x.id] === 0)

  useEffect(() => {
    setAlvo(document.getElementById('barra-salvar'))
  }, [])
  // O app pode ficar aberto de um dia para o outro (celular em segundo plano): sem isso, o que a
  // paciente preenche de manhã iria para a data de ontem.
  useEffect(() => {
    const conferir = () => {
      const agora = hojeLocal()
      if (agora === hoje) return
      const novo = diaAoVirar(data, hoje, agora, sujo)
      setHoje(agora)
      if (novo !== data) {
        setData(novo)
        setR(abrirDia(diario, novo))
        setEnvio({ tipo: 'nada' })
      }
    }
    const aoMudar = () => {
      if (document.visibilityState === 'visible') conferir()
    }
    document.addEventListener('visibilitychange', aoMudar)
    window.addEventListener('focus', conferir)
    const relogio = window.setInterval(conferir, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', aoMudar)
      window.removeEventListener('focus', conferir)
      window.clearInterval(relogio)
    }
  }, [diario, data, hoje, sujo])
  useEffect(() => {
    const ver = () => void diario.encerrado().then(setEncerrado)
    ver()
    return diario.inscrever(ver)
  }, [diario])

  // O que está sem salvar sobrevive ao PIN, à troca de tela e ao fechamento do app.
  const guardar = useRef(() => {})
  useEffect(() => {
    guardar.current = () => void diario.guardarRascunho(data, sujo ? r : null).catch(() => undefined)
    const t = setTimeout(() => guardar.current(), 500)
    return () => clearTimeout(t)
  }, [diario, data, r, sujo])
  useEffect(() => {
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') guardar.current()
    }
    document.addEventListener('visibilitychange', aoEsconder)
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder)
      guardar.current()
    }
  }, [])

  function irPara(d: DiaISO) {
    if (sujo && !confirm('Há alterações não salvas neste dia. Sair sem salvar?')) return
    void diario.guardarRascunho(data, null)
    setData(d)
    setR(abrirDia(diario, d))
    setRecuperado(diario.rascunho(d) !== undefined)
    setEnvio({ tipo: 'nada' })
    window.scrollTo({ top: 0 })
  }

  const mudar = <K extends keyof DiaEmEdicao>(k: K, v: DiaEmEdicao[K]) => {
    setR((x) => ({ ...x, [k]: v }))
    setEnvio({ tipo: 'nada' })
  }

  async function salvar() {
    setEnvio({ tipo: 'salvando' })
    try {
      await diario.salvarDia({ ...r, data })
    } catch {
      return setEnvio({ tipo: 'nao-salvo' })
    }
    setR(salvoDe(diario, data))
    try {
      const e = await diario.enviar()
      setEnvio({ tipo: e === 'enviado' ? 'enviado' : e === 'encerrado' ? 'encerrado' : 'pendente' })
    } catch (e) {
      // Sem resposta do servidor (sem internet) fica na fila; uma recusa (ex.: relógio do celular adiantado) não se resolve sozinha.
      setEnvio(e instanceof ErroCaixa && e.status >= 400 && e.status < 500 ? { tipo: 'recusado', motivo: e.message } : { tipo: 'pendente' })
    }
  }

  const textoEstado =
    envio.tipo === 'salvando'
      ? 'Salvando…'
      : envio.tipo === 'enviado'
        ? `Salvo e enviado para ${quem}.`
        : envio.tipo === 'pendente'
          ? 'Salvo no celular. Será enviado quando houver internet.'
          : envio.tipo === 'recusado'
            ? `Salvo no celular, mas o envio foi recusado: ${envio.motivo}.`
            : envio.tipo === 'nao-salvo'
            ? 'Não deu para salvar neste celular. Confira se há espaço livre e tente de novo.'
            : envio.tipo === 'encerrado'
            ? 'Salvo no celular. O convite foi encerrado e nada mais é enviado.'
            : sujo
              ? 'Alterações ainda não salvas.'
              : salvo
                ? `Preenchido ${quando(salvo.preenchidoEm)}.`
                : 'Dia ainda sem registro.'

  const barra = (
    <div className="d-salvar">
      <span className={`d-salvar-texto ${envio.tipo === 'pendente' || envio.tipo === 'recusado' || envio.tipo === 'nao-salvo' ? 'd-pendente' : ''}`} role="status" aria-live="polite">
        {textoEstado}
      </span>
      <button type="button" className="d-botao" disabled={!sujo || envio.tipo === 'salvando'} onClick={() => void salvar()}>
        Salvar dia
      </button>
    </div>
  )

  return (
    <main className="d-pagina d-com-nav">
      <h1 className="sr-only">Registrar o dia</h1>
      <div className="d-navdata">
        <button type="button" aria-label="Dia anterior" disabled={!podeEditar(somarDias(data, -1), hoje)} onClick={() => irPara(somarDias(data, -1))}>
          ‹
        </button>
        <div className="d-navdata-texto" aria-live="polite">
          <strong>{distancia(data, hoje)}</strong>
          <span className="d-fraco">{diaPorExtenso(data)}</span>
        </div>
        <button type="button" aria-label="Dia seguinte" disabled={data >= hoje} onClick={() => irPara(somarDias(data, 1))}>
          ›
        </button>
      </div>
      {encerrado && (
        <p className="d-aviso" role="status">
          {quem.charAt(0).toUpperCase() + quem.slice(1)} encerrou este convite. O que você registrar fica só neste celular e não é mais enviado.
        </p>
      )}
      {diario.mudancasPorLer().length > 0 && (
        <p className="d-aviso">
          O termo do diário mudou depois do seu aceite. <a href="#/sobre/termo">Veja o que mudou</a>.
        </p>
      )}
      {recuperado && sujo && (
        <p className="d-aviso" role="status">
          Recuperado do que você preencheu e não salvou.
        </p>
      )}
      {data === somarDias(hoje, -DIAS_EDITAVEIS) && <p className="d-fraco">Dá para completar até {DIAS_EDITAVEIS} dias para trás.</p>}

      <Cartao titulo="Humor">
        <PerguntaNivel rotulo="Tristeza ou desânimo" valor={r.deprimido} aoMudar={(v) => mudar('deprimido', v)} />
        <PerguntaNivel rotulo="Euforia ou aceleração" dica="Mais animação, ideias ou energia do que o normal para você" valor={r.elevado} aoMudar={(v) => mudar('elevado', v)} />
        <PerguntaNivel rotulo="Irritação ou raiva" valor={r.irritavel} aoMudar={(v) => mudar('irritavel', v)} />
        <PerguntaNivel rotulo="Ansiedade ou tensão" valor={r.ansioso} aoMudar={(v) => mudar('ansioso', v)} />
      </Cartao>
      {r.deprimido === 3 && <AvisoCrise abertura="Se o dia está muito pesado, você não precisa esperar a próxima sessão." />}

      {m.includes('sono') && (
        <Cartao titulo="Sono">
          <PassoHoras rotulo="Horas dormidas na última noite" valor={r.horasSono} aoMudar={(v) => mudar('horasSono', v)} />
          <details className="d-recolhivel" open={Boolean(r.deitar || r.levantar)}>
            <summary>Horários (opcional)</summary>
            <div className="d-recolhivel-corpo">
              <div className="d-linha-campos">
                <label className="d-campo">
                  <span className="d-campo-rotulo">Deitou</span>
                  <input type="time" value={r.deitar ?? ''} onChange={(e) => mudar('deitar', e.target.value || undefined)} />
                </label>
                <label className="d-campo">
                  <span className="d-campo-rotulo">Levantou</span>
                  <input type="time" value={r.levantar ?? ''} onChange={(e) => mudar('levantar', e.target.value || undefined)} />
                </label>
              </div>
            </div>
          </details>
        </Cartao>
      )}

      {m.includes('menstruacao') && (
        <Cartao titulo="Menstruação">
          <Escolha rotulo="Sangramento hoje" dica="Escape é só uma mancha, sem precisar de absorvente" opcoes={SANGRAMENTOS} valor={r.sangramento} aoMudar={(v) => mudar('sangramento', v)} />
        </Cartao>
      )}

      {m.includes('sintomas') && (
        <section className="d-cartao" aria-label="Sintomas do ciclo">
          <details className="d-recolhivel" open={sintomasMarcados > 0 && !semSintomas}>
            <summary>
              <span>
                Sintomas do ciclo
                <span className="d-pergunta-dica"> {semSintomas ? '· nenhum hoje' : sintomasMarcados ? `· ${sintomasMarcados} ${sintomasMarcados === 1 ? 'marcado' : 'marcados'}` : '· opcional'}</span>
              </span>
            </summary>
            <div className="d-recolhivel-corpo">
              {SINTOMAS_CICLO.map((s) => (
                <PerguntaNivel key={s.id} rotulo={s.rotulo} valor={r.sintomas?.[s.id]} aoMudar={(v) => mudar('sintomas', { ...r.sintomas, [s.id]: v })} />
              ))}
            </div>
          </details>
          {(sintomasMarcados === 0 || semSintomas) && (
            <button
              type="button"
              className="d-opcao d-nenhum"
              aria-pressed={semSintomas}
              onClick={() => mudar('sintomas', semSintomas ? undefined : Object.fromEntries(SINTOMAS_CICLO.map((x) => [x.id, 0])))}
            >
              Nenhum desses sintomas hoje
            </button>
          )}
        </section>
      )}

      {(m.includes('medicacao') || m.includes('substancias')) && (
        <Cartao titulo={m.includes('medicacao') ? 'Medicação' : 'Álcool e outras drogas'}>
          {m.includes('medicacao') && (
            <Escolha
              rotulo="Tomou a medicação de hoje?"
              opcoes={[
                { v: 'total', r: 'Sim, toda' },
                { v: 'parcial', r: 'Só parte' },
                { v: 'nenhuma', r: 'Não' },
              ]}
              valor={r.adesao}
              aoMudar={(v) => mudar('adesao', v)}
            />
          )}
          {m.includes('substancias') && (
            <>
              {m.includes('medicacao') && <h2>Álcool e outras drogas</h2>}
              <label className="d-marcar">
                <input type="checkbox" checked={r.alcool === true} onChange={(e) => mudar('alcool', e.target.checked || undefined)} />
                <span>Bebi álcool hoje</span>
              </label>
              <label className="d-marcar">
                <input type="checkbox" checked={r.drogas === true} onChange={(e) => mudar('drogas', e.target.checked || undefined)} />
                <span>Usei outras drogas hoje</span>
              </label>
            </>
          )}
        </Cartao>
      )}

      <Cartao titulo="Nota">
        <label className="d-campo">
          <span className="d-campo-rotulo">Algo que queira contar sobre o dia (opcional). {quem.charAt(0).toUpperCase() + quem.slice(1)} vai ler.</span>
          <textarea value={r.nota ?? ''} maxLength={2000} onChange={(e) => mudar('nota', e.target.value || undefined)} />
        </label>
      </Cartao>

      {r.deprimido !== 3 && <AvisoCrise />}

      {alvo ? createPortal(barra, alvo) : barra}
    </main>
  )
}
