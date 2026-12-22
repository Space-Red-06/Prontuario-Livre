// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import { estadoAtual } from '../../domain/ciclo'
import { diferencaDias, formatarDia, hojeLocal, somarDias } from '../../domain/datas'
import { diasSemRegistro } from '../../domain/humor'
import { unificarDiario } from '../../domain/diarioPaciente'
import { analisarPreMenstrual, DIMENSOES, ROTULO_DIMENSAO } from '../../domain/premenstrual'
import type { Nivel, Paciente, RegistroDiario } from '../../domain/tipos'
import { Campo, Dia, Resultado, Secao, Vazio } from '../comum'
import { useCofre, useRegistros } from '../contexto'
import { DiarioPaciente, RelatoDaPaciente } from '../DiarioPaciente'
import { FaixaCiclo } from '../graficos/FaixaCiclo'
import { GraficoCalendario } from '../graficos/GraficoCalendario'
import { GraficoCiclos } from '../graficos/GraficoCiclos'
import { GraficoFases } from '../graficos/GraficoFases'
import { GraficoHumor } from '../graficos/GraficoHumor'
import { GraficoSonoHumor } from '../graficos/GraficoSonoHumor'
import { Formulario } from '../Formulario'
import { chaveRascunho, detalheComRascunho } from '../rascunho'
import { SintomasDoCiclo } from '../SintomasCiclo'
import { temTextoNaoSalvo } from '../textoNaoSalvo'
import { useChipAtivoVisivel } from '../chipAtivo'

type Visao = 'linha' | 'calendario' | 'fases' | 'ciclos' | 'sono'

const VISOES: { id: Visao; rotulo: string; soCiclo: boolean }[] = [
  { id: 'linha', rotulo: 'Linha do tempo', soCiclo: false },
  { id: 'calendario', rotulo: 'Calendário', soCiclo: false },
  { id: 'sono', rotulo: 'Sono × humor', soCiclo: false },
  { id: 'fases', rotulo: 'Média por fase', soCiclo: true },
  { id: 'ciclos', rotulo: 'Duração dos ciclos', soCiclo: true },
]

function SeletorVisao({ opcoes, atual, aoEscolher }: { opcoes: typeof VISOES; atual: Visao; aoEscolher: (v: Visao) => void }) {
  const ref = useChipAtivoVisivel<HTMLDivElement>(atual)
  return (
    <div ref={ref} className="seletor-visoes" role="group" aria-label="Tipo de gráfico">
      {opcoes.map((o) => (
        <button key={o.id} type="button" className="visao-botao" aria-pressed={atual === o.id} onClick={() => aoEscolher(o.id)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  )
}

const NIVEIS: { v: Nivel; r: string }[] = [
  { v: 0, r: 'Nada' },
  { v: 1, r: 'Leve' },
  { v: 2, r: 'Moderado' },
  { v: 3, r: 'Grave' },
]

function SeletorNivel({ nome, rotulo, valor }: { nome: string; rotulo: string; valor?: Nivel }) {
  return (
    <div className="caixa-nivel">
      <fieldset className="seletor-nivel">
        <legend>{rotulo}</legend>
        {NIVEIS.map((n) => (
          <label key={n.v}>
            <input type="radio" name={nome} value={n.v} defaultChecked={valor === n.v} />
            <span>{n.r}</span>
          </label>
        ))}
      </fieldset>
    </div>
  )
}

const fmt = (v: number | null, casas = 1) => (v === null ? '—' : v.toFixed(casas).replace('.', ','))

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/

export function CicloHumor({
  pedido = 'inicial',
  pacienteId,
  paciente,
  abrirRegistro = false,
  diaInicial = null,
  foco = null,
  desde = null,
}: {
  /** Identifica cada pedido da barra de ações; muda a cada toque e dispara a rolagem para o formulário. */
  pedido?: string
  pacienteId: string
  paciente: Paciente
  abrirRegistro?: boolean
  diaInicial?: string | null
  /** `menstruacao`: a barra de ações pediu o formulário de menstruação. */
  foco?: string | null
  /** Data da última sessão: com ela, o registro abre em hoje e mostra quantos dias faltam desde então. */
  desde?: string | null
}) {
  const cofre = useCofre()
  const menstruacoes = useRegistros('menstruacao', pacienteId)
  const diario = useRegistros('diario', pacienteId)
  const medicacoes = useRegistros('medicacao', pacienteId)
  const hoje = hojeLocal()
  const [dias, setDias] = useState(60)
  const [visao, setVisao] = useState<Visao>('linha')
  const desdeValido = desde && DATA_ISO.test(desde) && desde < hoje ? desde : null
  const diaValido = diaInicial && DATA_ISO.test(diaInicial) && diaInicial <= hoje ? diaInicial : hoje
  // Com um dia recuperado de um bloqueio, o registro já abre nele.
  const [diaRecuperado] = useState(() => detalheComRascunho(cofre, 'dia', pacienteId))
  const [dataRegistro, setDataRegistro] = useState(diaRecuperado ?? (desdeValido ? hoje : diaValido))
  const [registroAberto, setRegistroAberto] = useState(abrirRegistro || diaRecuperado !== undefined)
  // Dia que acabou de ser salvo. Fica aqui, e não no formulário, porque salvar monta o formulário de novo.
  const [salvo, setSalvo] = useState<{ dia: string; foiParaAnterior: boolean } | null>(null)
  const [menstruacaoSalva, setMenstruacaoSalva] = useState<string | null>(null)
  // Um pedido novo da barra abre o registro, sem trocar a data nem apagar o que já está escrito.
  const [pedidoVisto, setPedidoVisto] = useState(pedido)
  if (pedido !== pedidoVisto) {
    setPedidoVisto(pedido)
    if (abrirRegistro) setRegistroAberto(true)
  }
  const registroRef = useRef<HTMLDivElement>(null)
  const menstruacaoRef = useRef<HTMLDivElement>(null)
  const inicioRef = useRef<HTMLInputElement>(null)

  // Cada pedido da barra desce até o formulário pedido e põe o foco no primeiro campo. Não remonta a aba:
  // a data e o texto que já estão na tela ficam como estão.
  useEffect(() => {
    if (foco === 'menstruacao' && menstruacaoRef.current) {
      menstruacaoRef.current.scrollIntoView({ block: 'start' })
      inicioRef.current?.focus({ preventScroll: true })
    } else if (abrirRegistro) {
      // Depois de desenhar o formulário, para a rolagem pousar nele e não no botão que o abre.
      requestAnimationFrame(() => registroRef.current?.scrollIntoView({ block: 'start' }))
    }
  }, [pedido, foco, abrirRegistro])

  // "Salvar e ir para o dia anterior": sobe até a data, senão o próximo dia seria preenchido sem ver qual é.
  useEffect(() => {
    if (salvo?.foiParaAnterior) registroRef.current?.scrollIntoView({ block: 'start' })
  }, [salvo])

  const trocarDia = (dia: string) => {
    if (temTextoNaoSalvo(registroRef.current) && !confirm(`O registro de ${formatarDia(dataRegistro)} não foi salvo. Trocar de dia mesmo assim?`)) return
    setSalvo(null)
    setDataRegistro(dia)
  }

  const ms = menstruacoes.map((m) => m.dados)
  // Com contracepção hormonal, as fases naturais não se aplicam: ficam de fora as visões e marcações de fase.
  const estado = paciente.acompanharCiclo ? estadoAtual(ms, hoje, paciente.situacaoReprodutiva) : null
  // Só com ciclo ativo e sem contracepção hormonal: gestação, menopausa e "não se aplica" não têm fases a mostrar.
  const mostrarFases = estado?.tipo === 'ativo' && !estado.hormonal
  const opcoesVisao = VISOES.filter((v) => (v.id === 'fases' ? mostrarFases : !v.soCiclo || (paciente.acompanharCiclo && estado?.tipo !== 'nao-se-aplica' && paciente.situacaoReprodutiva !== 'contracepcao-hormonal')))
  // Um registro por dia: o do diário da paciente vale e o da sessão completa (domain/diarioPaciente.ts).
  const regs = unificarDiario(diario.map((d) => d.dados))
  // O formulário edita só o registro da sessão; o que veio do app da paciente não é sobrescrito.
  const existente = diario.find((d) => d.dados.data === dataRegistro && !d.dados.origem)
  const daPaciente = diario.find((d) => d.dados.data === dataRegistro && d.dados.origem)
  const inicios = [...menstruacoes].sort((a, b) => (a.dados.inicio < b.dados.inicio ? 1 : -1))
  const pm = paciente.acompanharCiclo ? analisarPreMenstrual(ms, regs) : null
  const faltam = desdeValido ? diasSemRegistro(desdeValido, hoje, regs.map((r) => r.data)) : null

  return (
    <div>
      <DiarioPaciente pacienteId={pacienteId} paciente={paciente} />

      {paciente.acompanharCiclo && (
        <Secao titulo="Ciclo menstrual">
          {estado?.tipo === 'ativo' && <FaixaCiclo estado={estado} />}
          {estado?.tipo === 'sem-dados' && <Vazio>Registre o início da última menstruação para ver a fase atual.</Vazio>}
          {estado?.tipo === 'nao-se-aplica' && <Vazio>{estado.motivo}</Vazio>}

        </Secao>
      )}

      <div ref={registroRef} className="ancora">
      <Secao titulo="Registro do dia">
        {!registroAberto ? (
          <div>
            <button type="button" className="botao" onClick={() => setRegistroAberto(true)}>
              Registrar dia
            </button>
          </div>
        ) : (
        <Formulario
          key={dataRegistro + (existente?.hlc ?? '')}
          rascunho={chaveRascunho('dia', pacienteId, dataRegistro)}
          className="cartao"
          onInput={() => setSalvo(null)}
          aoEnviar={async (e) => {
            const d = new FormData(e.currentTarget)
            const nivel = (k: string) => (d.get(k) === null ? undefined : (Number(d.get(k)) as Nivel))
            const registro: RegistroDiario = {
              tipo: 'diario',
              pacienteId,
              data: dataRegistro,
              elevado: nivel('elevado'),
              deprimido: nivel('deprimido'),
              irritavel: nivel('irritavel'),
              ansioso: nivel('ansioso'),
              energia: nivel('energia'),
              horasSono: d.get('horasSono') ? Number(d.get('horasSono')) : undefined,
              deitar: String(d.get('deitar') ?? '') || undefined,
              levantar: String(d.get('levantar') ?? '') || undefined,
              adesao: (String(d.get('adesao') ?? '') || undefined) as RegistroDiario['adesao'],
              alcool: d.get('alcool') === 'on' || undefined,
              drogas: d.get('drogas') === 'on' || undefined,
              nota: String(d.get('nota') ?? '').trim() || undefined,
              fonte: d.get('fonte') === 'paciente' ? 'paciente' : 'retrospectivo',
            }
            await cofre.salvar(registro, existente?.id)
            const foiParaAnterior = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('data-ir') === 'anterior'
            setSalvo({ dia: dataRegistro, foiParaAnterior })
            if (foiParaAnterior) setDataRegistro(somarDias(dataRegistro, -1))
            return true
          }}
        >
          {salvo?.foiParaAnterior && (
            <p className="ok-texto resultado" role="status">
              Registro de {formatarDia(salvo.dia)} salvo. Agora, o de {formatarDia(dataRegistro)}.
            </p>
          )}
          <div className="linha linha-dia-fonte">
            <div className="dia-registro">
              <button type="button" className="botao-secundario" aria-label="Dia anterior" onClick={() => trocarDia(somarDias(dataRegistro, -1))}>
                ‹
              </button>
              <Campo rotulo="Dia">
                <input type="date" value={dataRegistro} max={hoje} onChange={(e) => e.target.value && trocarDia(e.target.value)} />
              </Campo>
              <button
                type="button"
                className="botao-secundario"
                aria-label="Dia seguinte"
                disabled={dataRegistro >= hoje}
                onClick={() => trocarDia(somarDias(dataRegistro, 1))}
              >
                ›
              </button>
            </div>
            <Campo rotulo="Fonte">
              <select name="fonte" defaultValue={existente?.dados.fonte ?? 'retrospectivo'}>
                <option value="retrospectivo">Relato na sessão</option>
                <option value="paciente">Registro da própria paciente</option>
              </select>
            </Campo>
          </div>
          {desdeValido && faltam !== null && (
            <p className="nota aviso-lacuna">
              {faltam > 0
                ? `Desde ${formatarDia(desdeValido)} faltam ${faltam} ${faltam === 1 ? 'dia' : 'dias'} sem registro.`
                : `Desde ${formatarDia(desdeValido)} já há registro em todos os dias.`}
            </p>
          )}
          {daPaciente && <RelatoDaPaciente registro={daPaciente.dados} />}
          {daPaciente && <p className="nota">Relato da sessão, à parte: não muda o relato da paciente. Nos gráficos vale o dela, e o da sessão completa o que faltar.</p>}
          {existente && (
            <p className="txt-fraco nota">
              {daPaciente ? `Editando o relato da sessão de ${formatarDia(dataRegistro)}: salvar substitui esse relato, não o da paciente.` : `Editando o registro de ${formatarDia(dataRegistro)}. Salvar substitui o anterior.`}
            </p>
          )}
          <div className="grade-niveis">
            <SeletorNivel nome="elevado" rotulo="Humor elevado (mais alto do dia)" valor={existente?.dados.elevado} />
            <SeletorNivel nome="deprimido" rotulo="Humor deprimido (mais baixo do dia)" valor={existente?.dados.deprimido} />
            <SeletorNivel nome="irritavel" rotulo="Irritabilidade" valor={existente?.dados.irritavel} />
            <SeletorNivel nome="ansioso" rotulo="Ansiedade" valor={existente?.dados.ansioso} />
            <SeletorNivel nome="energia" rotulo="Energia" valor={existente?.dados.energia} />
          </div>
          <div className="linha">
            <Campo rotulo="Horas de sono">
              <input type="number" name="horasSono" min={0} max={24} step={0.5} defaultValue={existente?.dados.horasSono} />
            </Campo>
            <Campo rotulo="Deitou">
              <input type="time" name="deitar" defaultValue={existente?.dados.deitar} />
            </Campo>
            <Campo rotulo="Levantou">
              <input type="time" name="levantar" defaultValue={existente?.dados.levantar} />
            </Campo>
            <Campo rotulo="Medicação">
              <select name="adesao" defaultValue={existente?.dados.adesao ?? ''}>
                <option value="">Não informado</option>
                <option value="total">Tomou tudo</option>
                <option value="parcial">Tomou parte</option>
                <option value="nenhuma">Não tomou</option>
              </select>
            </Campo>
          </div>
          <div className="linha">
            <label className="opcao">
              <input type="checkbox" name="alcool" defaultChecked={existente?.dados.alcool} /> Álcool
            </label>
            <label className="opcao">
              <input type="checkbox" name="drogas" defaultChecked={existente?.dados.drogas} /> Outras drogas
            </label>
          </div>
          <Campo rotulo="Nota">
            <input name="nota" defaultValue={existente?.dados.nota} />
          </Campo>
          {salvo && !salvo.foiParaAnterior && <Resultado texto={`Registro de ${formatarDia(salvo.dia)} salvo.`} />}
          <div className="acoes">
            <button type="button" className="botao-secundario" onClick={() => setRegistroAberto(false)}>
              Fechar
            </button>
            <button type="submit" className="botao-secundario" data-ir="anterior">
              Salvar e ir para o dia anterior
            </button>
            <button className="botao">Salvar registro</button>
          </div>
        </Formulario>
        )}
      </Secao>
      </div>

      {paciente.acompanharCiclo && (
        <div ref={menstruacaoRef} className="ancora">
        <Secao titulo="Menstruação">
          <Formulario
            rascunho={chaveRascunho('menstruacao', pacienteId)}
            className="linha-form"
            aoEnviar={async (e) => {
              const form = e.currentTarget
              const d = new FormData(form)
              const inicio = String(d.get('inicio'))
              const fim = String(d.get('fim') ?? '') || undefined
              if (fim && fim < inicio) {
                alert('O fim não pode ser antes do início.')
                return false
              }
              const repetida = ms.find((m) => m.inicio === inicio || (m.inicio < inicio && m.fim && inicio <= m.fim))
              if (repetida) {
                alert(`Já há uma menstruação registrada que começa em ${formatarDia(repetida.inicio)}${repetida.fim ? ` e vai até ${formatarDia(repetida.fim)}` : ''}. Exclua ou corrija a anterior.`)
                return false
              }
              await cofre.salvar({ tipo: 'menstruacao', pacienteId, inicio, fim, fonte: (d.get('fonte') as 'sessao' | 'diario') ?? 'sessao' })
              form.reset()
              setMenstruacaoSalva(inicio)
              return true
            }}
            onInput={() => setMenstruacaoSalva(null)}
          >
            <Campo rotulo="Início da menstruação">
              <input ref={inicioRef} type="date" name="inicio" max={hoje} defaultValue={hoje} required />
            </Campo>
            <Campo rotulo="Fim (opcional)">
              <input type="date" name="fim" max={hoje} />
            </Campo>
            <Campo rotulo="Fonte">
              <select name="fonte" defaultValue="sessao">
                <option value="sessao">Relato na sessão</option>
                <option value="diario">Diário da paciente</option>
              </select>
            </Campo>
            <button className="botao">Registrar</button>
          </Formulario>
          {menstruacaoSalva && <Resultado texto={`Menstruação de ${formatarDia(menstruacaoSalva)} registrada.`} />}

          {inicios.length > 0 && (
            <details className="historico">
              <summary>Histórico ({inicios.length === 1 ? '1 registro' : `${inicios.length} registros`})</summary>
              <ul className="lista-simples">
                {inicios.map((m, k) => {
                  const anterior = inicios[k + 1]
                  const duracao = anterior ? diferencaDias(m.dados.inicio, anterior.dados.inicio) : null
                  return (
                    <li key={m.id}>
                      <Dia dia={m.dados.inicio} />
                      {m.dados.fim && (
                        <>
                          {' '}a <Dia dia={m.dados.fim} />
                        </>
                      )}
                      {duracao !== null && <span className="txt-fraco"> · ciclo anterior de {duracao} dias</span>}{' '}
                      <button className="botao-link" onClick={() => confirm('Excluir este registro?') && cofre.excluir(m.id)}>
                        Excluir
                      </button>
                    </li>
                  )
                })}
              </ul>
            </details>
          )}
        </Secao>
        </div>
      )}


      <Secao
        titulo="Humor, sono e fases"
        acao={
          visao === 'linha' || visao === 'sono' ? (
            <select value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Período do gráfico">
              <option value={30}>30 dias</option>
              <option value={60}>60 dias</option>
              <option value={90}>90 dias</option>
              <option value={180}>180 dias</option>
            </select>
          ) : undefined
        }
      >
        <SeletorVisao opcoes={opcoesVisao} atual={visao} aoEscolher={setVisao} />
        {visao === 'linha' && (
          <GraficoHumor registros={regs} menstruacoes={ms} medicacoes={medicacoes.map((m) => m.dados)} hoje={hoje} dias={dias} mostrarCiclo={mostrarFases} />
        )}
        {visao === 'calendario' && <GraficoCalendario registros={regs} menstruacoes={ms} hoje={hoje} mostrarCiclo={mostrarFases} />}
        {visao === 'sono' && <GraficoSonoHumor registros={regs} hoje={hoje} dias={dias} />}
        {visao === 'fases' && <GraficoFases registros={regs} menstruacoes={ms} hoje={hoje} />}
        {visao === 'ciclos' && <GraficoCiclos menstruacoes={ms} />}
      </Secao>


      {pm && pm.ciclos.length > 0 && (
        <Secao titulo="Semana pré-menstrual × pós-menstrual (adaptado do C-PASS)">
          <p className="txt-fraco nota">
            Compara os dias −7 a −1 antes de cada menstruação com os dias 4 a 10 do ciclo seguinte. Um ciclo conta como alterado quando alguma dimensão sobe 30% da
            escala, chega a moderado antes e fica em leve ou menos depois. {pm.ciclosAvaliaveis} de {pm.ciclos.length} ciclos têm registros suficientes.
          </p>
          <p className="txt-fraco nota">Escala: 0 nada · 1 leve · 2 moderado · 3 grave. Cada número é a média dos dias do período.</p>
          <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Semana pré e pós-menstrual, tabela com rolagem">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Ciclo</th>
                  {DIMENSOES.map((d) => (
                    <th key={d}>{ROTULO_DIMENSAO[d]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...pm.ciclos].reverse().map((c) => (
                  <tr key={c.inicioCiclo} className={c.alterado ? 'linha-destaque' : undefined}>
                    <td>
                      <Dia dia={c.inicioCiclo} />
                    </td>
                    {DIMENSOES.map((d) => {
                      const r = c.dimensoes[d]
                      return (
                        <td key={d}>
                          {r.dadosSuficientes ? `${fmt(r.mediaPre)} → ${fmt(r.mediaPos)}${r.alterado ? ' ▲' : ''}` : <span className="txt-fraco">poucos dados</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Secao>
      )}

      {pm && <SintomasDoCiclo menstruacoes={ms} registros={regs} humor={pm} />}
    </div>
  )
}
