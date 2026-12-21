// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import { faseNaData, ROTULO_FASE } from '../../domain/ciclo'
import { formatarDia, hojeLocal } from '../../domain/datas'
import { lerReais } from '../../domain/financeiro'
import type { NivelRisco, Paciente, PagamentoSessao, Sessao } from '../../domain/tipos'
import { AgendaPaciente } from '../agenda/AgendaPaciente'
import { AvisoRascunho, Campo, Dia, Secao, Vazio } from '../comum'
import { useCofre, useRegistros } from '../contexto'
import { CamposPagamento, lerPagamento } from '../financeiro/CamposPagamento'
import { useSituacao } from '../financeiro/dados'
import { SeloPagamento } from '../financeiro/SeloPagamento'
import { chaveDaSessao, useEstadoComRascunho, useRascunho } from '../rascunho'
import { ir } from '../rotas'

const ROTULO_RISCO: Record<NivelRisco, string> = {
  'nao-avaliado': 'Não avaliado',
  ausente: 'Ausente',
  baixo: 'Baixo',
  moderado: 'Moderado',
  alto: 'Alto',
}

interface RascunhoSessao {
  data: string
  modalidade: 'presencial' | 'online'
  duracao: string
  risco: NivelRisco
  resumo: string
  intervencoes: string
  plano: string
  pagamento?: PagamentoSessao
}

/** Evolução primeiro. Data, modalidade, duração e risco ficam numa linha que abre os campos. */
function FormularioSessao({
  pacienteId,
  paciente,
  id,
  sessao,
  ultimoPlano,
  aoConcluir,
  aoCancelar,
}: {
  pacienteId: string
  paciente: Paciente
  id?: string
  sessao?: Sessao
  ultimoPlano?: Sessao
  aoConcluir: (salva: Sessao) => void
  aoCancelar: () => void
}) {
  const cofre = useCofre()
  const { recuperado, anotar } = useRascunho<RascunhoSessao>(chaveDaSessao(pacienteId, id))
  const [data, setData] = useState(recuperado?.data ?? sessao?.data ?? hojeLocal())
  const [modalidade, setModalidade] = useState<'presencial' | 'online'>(recuperado?.modalidade ?? sessao?.modalidade ?? 'presencial')
  const [duracao, setDuracao] = useState(recuperado?.duracao ?? String(sessao?.duracaoMin ?? 50))
  const [risco, setRisco] = useState<NivelRisco>(recuperado?.risco ?? sessao?.risco ?? 'nao-avaliado')
  const [erroValor, setErroValor] = useState<string | null>(null)
  const resumoMetadados = `${data === hojeLocal() ? 'Hoje' : formatarDia(data)} · ${modalidade === 'online' ? 'Online' : 'Presencial'} · ${
    duracao ? `${duracao} min` : 'sem duração'
  } · Risco ${ROTULO_RISCO[risco].toLowerCase()}`

  return (
    <form
      className="cartao"
      onInput={(e) => {
        const f = new FormData(e.currentTarget)
        const de = (nome: string) => String(f.get(nome) ?? '')
        const [resumo, intervencoes, plano] = [de('resumo'), de('intervencoes'), de('plano')]
        if (!id && !(resumo + intervencoes + plano).trim()) return anotar(null)
        const dia = de('data') || data
        anotar({
          data: dia,
          modalidade: de('modalidade') === 'online' ? 'online' : 'presencial',
          duracao: de('duracao'),
          risco: de('risco') as NivelRisco,
          resumo,
          intervencoes,
          plano,
          pagamento: lerPagamento(f, dia),
        })
      }}
      onSubmit={async (e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const valorTexto = String(f.get('pg_valor') ?? '').trim()
        if (valorTexto && lerReais(valorTexto) === undefined) return setErroValor('Valor inválido: use números, como 150 ou 150,00.')
        setErroValor(null)
        const registro: Sessao = {
          tipo: 'sessao',
          pacienteId,
          data,
          duracaoMin: duracao ? Number(duracao) : undefined,
          modalidade,
          resumo: String(f.get('resumo') ?? '').trim(),
          intervencoes: String(f.get('intervencoes') ?? '').trim() || undefined,
          plano: String(f.get('plano') ?? '').trim() || undefined,
          risco,
          pagamento: lerPagamento(f, data),
          importadoDe: sessao?.importadoDe,
        }
        await cofre.salvar(registro, id)
        aoConcluir(registro)
      }}
    >
      {recuperado && <AvisoRascunho />}
      {!sessao && ultimoPlano?.plano && (
        <p className="plano-anterior">
          <strong>Plano combinado em {formatarDia(ultimoPlano.data)}:</strong> {ultimoPlano.plano}
        </p>
      )}
      <Campo rotulo="Evolução">
        <textarea name="resumo" rows={6} defaultValue={recuperado?.resumo ?? sessao?.resumo} required autoFocus={!sessao} />
      </Campo>
      <details className="metadados-sessao" open={!!sessao}>
        <summary>{resumoMetadados}</summary>
        <div className="linha">
          <Campo rotulo="Data">
            <input type="date" name="data" value={data} onChange={(e) => e.target.value && setData(e.target.value)} required />
          </Campo>
          <Campo rotulo="Modalidade">
            <select name="modalidade" value={modalidade} onChange={(e) => setModalidade(e.target.value === 'online' ? 'online' : 'presencial')}>
              <option value="presencial">Presencial</option>
              <option value="online">Online</option>
            </select>
          </Campo>
          <Campo rotulo="Duração (min)">
            <input type="number" name="duracao" min={0} step={5} value={duracao} onChange={(e) => setDuracao(e.target.value)} />
          </Campo>
          <Campo rotulo="Risco avaliado">
            <select name="risco" value={risco} onChange={(e) => setRisco(e.target.value as NivelRisco)}>
              {Object.entries(ROTULO_RISCO).map(([v, r]) => (
                <option key={v} value={v}>
                  {r}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      </details>
      <Campo rotulo="Procedimentos e intervenções">
        <textarea name="intervencoes" rows={2} defaultValue={recuperado?.intervencoes ?? sessao?.intervencoes} />
      </Campo>
      <Campo rotulo="Plano para a próxima sessão">
        <textarea name="plano" rows={2} defaultValue={recuperado?.plano ?? sessao?.plano} />
      </Campo>
      <CamposPagamento pacienteId={pacienteId} sessaoId={id} cobranca={paciente.cobranca} atual={recuperado ? recuperado.pagamento : sessao?.pagamento} dataSessao={data} />
      {erroValor && (
        <p className="erro" role="alert">
          {erroValor}
        </p>
      )}
      <div className="acoes">
        {id && (
          <button
            type="button"
            className="botao-perigo"
            onClick={async () => {
              if (!confirm('Excluir esta sessão? Use só para registro feito por engano: o CFP exige guardar o prontuário.')) return
              await cofre.excluir(id)
              aoCancelar()
            }}
          >
            Excluir sessão
          </button>
        )}
        <button type="button" className="botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <button className="botao">Salvar sessão</button>
      </div>
    </form>
  )
}

function FormularioRestrito({ pacienteId }: { pacienteId: string }) {
  const cofre = useCofre()
  const [texto, setTexto, recuperado] = useEstadoComRascunho(`restrito|${pacienteId}`, () => '')
  const [salvo, setSalvo] = useState(false)
  return (
    <>
      {recuperado && !salvo && <AvisoRascunho />}
      <form
        className="linha-form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!texto.trim()) return
          await cofre.salvar({ tipo: 'restrito', pacienteId, data: hojeLocal(), texto: texto.trim() })
          setTexto('')
          setSalvo(true)
        }}
      >
        <textarea name="texto" rows={2} placeholder="Nova anotação restrita" aria-label="Nova anotação restrita" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className="botao-secundario">Adicionar</button>
      </form>
    </>
  )
}

/** Data da sessão anterior à de `dia`, entre as sessões já registradas. */
function anteriorA(ordenadas: { dados: Sessao }[], dia: string): string | undefined {
  return ordenadas.map((s) => s.dados.data).find((d) => d < dia)
}

export function Sessoes({
  pedido = 'inicial',
  pacienteId,
  paciente,
  abrirNova = false,
}: {
  /** Identifica cada pedido "Nova sessão" da barra: a aba reage a ele sem ser montada de novo. */
  pedido?: string
  pacienteId: string
  paciente: Paciente
  abrirNova?: boolean
}) {
  const cofre = useCofre()
  const sessoes = useRegistros('sessao', pacienteId)
  const restritos = useRegistros('restrito', pacienteId)
  const menstruacoes = useRegistros('menstruacao', pacienteId).map((m) => m.dados)
  // Com texto recuperado de um bloqueio, o formulário já abre.
  const [editando, setEditando] = useState<string | null>(() => sessoes.find((s) => cofre.rascunho(chaveDaSessao(pacienteId, s.id)))?.id ?? null)
  const [novaAberta, setNovaAberta] = useState(sessoes.length === 0 || abrirNova || cofre.rascunho(chaveDaSessao(pacienteId)) !== undefined)
  const [salva, setSalva] = useState<Sessao | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  // Um pedido novo abre o formulário sem apagar o que já foi escrito nele.
  const [pedidoVisto, setPedidoVisto] = useState(pedido)
  if (pedido !== pedidoVisto) {
    setPedidoVisto(pedido)
    if (abrirNova) setNovaAberta(true)
  }

  // E leva a rolagem e o foco até a evolução.
  useEffect(() => {
    if (!abrirNova || !novaAberta) return
    raiz.current?.scrollIntoView({ block: 'start' })
    raiz.current?.querySelector<HTMLTextAreaElement>('textarea[name=resumo]')?.focus({ preventScroll: true })
  }, [pedido, novaAberta, abrirNova])
  const ordenadas = [...sessoes].sort((a, b) => (a.dados.data < b.dados.data ? 1 : -1))
  const sessaoEditada = editando ? cofre.obter(editando, 'sessao')?.dados : undefined
  const ultimoPlano = ordenadas.map((s) => s.dados).find((s) => s.plano)
  const situacao = useSituacao(pacienteId)

  return (
    <>
    <AgendaPaciente pacienteId={pacienteId} paciente={paciente} />
    <div ref={raiz} className="ancora">
      <Secao
        titulo="Evolução das sessões"
        acao={
          <div className="acoes-esquerda">
            <button className="botao-secundario" onClick={() => ir(`/paciente/${pacienteId}/importar?t=${Date.now()}`)}>
              Importar anotações
            </button>
            {!novaAberta && (
              <button
                className="botao"
                onClick={() => {
                  setNovaAberta(true)
                  setSalva(null)
                }}
              >
                Nova sessão
              </button>
            )}
          </div>
        }
      >
        {salva && (
          <div className="aviso-pos-sessao" role="status">
            <span>Sessão de {formatarDia(salva.data)} salva.</span>
            {anteriorA(ordenadas, salva.data) ? (
              <button className="botao-secundario" onClick={() => ir(`/paciente/${pacienteId}/ciclo?registrar=dia&desde=${anteriorA(ordenadas, salva.data)}&t=${Date.now()}`)}>
                Registrar humor desde {formatarDia(anteriorA(ordenadas, salva.data) as string)}
              </button>
            ) : (
              <button className="botao-secundario" onClick={() => ir(`/paciente/${pacienteId}/ciclo?registrar=dia&t=${Date.now()}`)}>
                Registrar humor
              </button>
            )}
            {paciente.acompanharCiclo && (
              <button className="botao-secundario" onClick={() => ir(`/paciente/${pacienteId}/ciclo?foco=menstruacao&t=${Date.now()}`)}>
                Registrar menstruação
              </button>
            )}
          </div>
        )}
        {novaAberta && (
          <FormularioSessao
            pacienteId={pacienteId}
            paciente={paciente}
            ultimoPlano={ultimoPlano}
            aoConcluir={(s) => {
              setNovaAberta(false)
              setSalva(s)
            }}
            aoCancelar={() => setNovaAberta(false)}
          />
        )}
        {ordenadas.length === 0 && !novaAberta && <Vazio>Nenhuma sessão registrada. Toque em Nova sessão para registrar a primeira.</Vazio>}
        <ol className="lista-sessoes">
          {ordenadas.map(({ id, dados: s }) => {
            if (editando === id && sessaoEditada)
              return (
                <li key={id}>
                  <FormularioSessao
                    pacienteId={pacienteId}
                    paciente={paciente}
                    id={id}
                    sessao={sessaoEditada}
                    aoConcluir={() => setEditando(null)}
                    aoCancelar={() => setEditando(null)}
                  />
                </li>
              )
            const fase = paciente.acompanharCiclo ? faseNaData(menstruacoes, s.data) : null
            return (
              <li key={id} className="sessao">
                <div className="sessao-topo">
                  <strong>
                    <Dia dia={s.data} />
                  </strong>
                  <span className="txt-fraco">
                    {s.modalidade === 'online' ? 'Online' : 'Presencial'}
                    {s.duracaoMin ? ` · ${s.duracaoMin} min` : ''}
                  </span>
                  {fase && fase !== 'indeterminada' && <span className={`selo selo-fase fase-borda-${fase}`}>{ROTULO_FASE[fase]}</span>}
                  {(s.risco === 'moderado' || s.risco === 'alto') && <span className="selo selo-risco">Risco {ROTULO_RISCO[s.risco].toLowerCase()}</span>}
                  <SeloPagamento estado={situacao.porSessao.get(id)} />
                  {s.importadoDe && <span className="selo selo-neutro" title={`Importado de ${s.importadoDe}`}>Importada</span>}
                  <span className="espaco" />
                  <button className="botao-link" onClick={() => setEditando(id)}>
                    Editar
                  </button>
                </div>
                <p className="texto-livre">{s.resumo}</p>
                {s.intervencoes && <p className="texto-livre txt-fraco">Intervenções: {s.intervencoes}</p>}
                {s.plano && <p className="texto-livre txt-fraco">Plano: {s.plano}</p>}
              </li>
            )
          })}
        </ol>
      </Secao>

      <Secao titulo="Registro restrito">
        <p className="txt-fraco nota">Só para você, não entra no prontuário da paciente.</p>
        <FormularioRestrito pacienteId={pacienteId} />
        <ul className="lista-simples">
          {[...restritos]
            .sort((a, b) => (a.dados.data < b.dados.data ? 1 : -1))
            .map((r) => (
              <li key={r.id}>
                <strong>
                  <Dia dia={r.dados.data} />
                </strong>{' '}
                <span className="texto-livre">{r.dados.texto}</span>{' '}
                <button className="botao-link" onClick={() => confirm('Excluir esta anotação?') && cofre.excluir(r.id)}>
                  Excluir
                </button>
              </li>
            ))}
        </ul>
      </Secao>
    </div>
    </>
  )
}
