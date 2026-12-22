// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useRef, useState } from 'react'
import { ehDiaValido, formatarDia, hojeLocal, type DiaISO } from '../../domain/datas'
import {
  calcularSituacao,
  contarCobraveis,
  formatarDiaCurto,
  formatarReais,
  type DadosFinanceiros,
  inicioSugeridoPacote,
  itensRecibo,
  lerReais,
  descricaoCobravel,
  reaisParaCampo,
  resumirPeriodo,
  ROTULO_FORMA,
  ROTULO_MODO,
  sessoesPendentes,
  type CobravelItem,
  type Lancamento,
  type SituacaoFinanceira,
  type UsoPacote,
} from '../../domain/financeiro'
import { cpfValido, formatarCpf, soDigitos } from '../../domain/receitaSaude'
import type { Cobranca, FormaPagamento, Pacote, Paciente } from '../../domain/tipos'
import { baixarArquivo, Campo, Resultado, Secao, Vazio } from '../comum'
import type { Item } from '../../cofre/cofre'
import { useCofre, useRegistros, useVersaoCofre } from '../contexto'
import { DocumentoVisual, Impressao } from '../exportar/Impressao'
import { imprimir, paginaHtml } from '../exportar/imprimir'
import { Formulario } from '../Formulario'
import { nomeExibido } from '../Pacientes'
import { chaveRascunho } from '../rascunho'
import { ir } from '../rotas'
import { useCobraveis, useProfissional } from './dados'
import { marcarRecibo, montarRecibo, registrarPagamentos } from './recibo'
import { SeusDados } from './SeusDados'
import './financeiro.css'

const sessoesN = (n: number) => `${n} ${n === 1 ? 'sessão' : 'sessões'}`

const OPCOES_FORMA = (
  <>
    <option value="">Não informar</option>
    {Object.entries(ROTULO_FORMA).map(([v, r]) => (
      <option key={v} value={v}>
        {r}
      </option>
    ))}
  </>
)

/** Pagamentos de uma paciente: números, combinado, sessões em aberto, pacotes, recebimentos e recibo. */
export function AbaPagamentos({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  useVersaoCofre()
  const cobraveis = useCobraveis(pacienteId)
  const pacotes = useRegistros('pacote', pacienteId)
  const situacao = calcularSituacao(cobraveis, pacotes)
  const hoje = hojeLocal()
  const anoAtual = hoje.slice(0, 4)
  const dados = { pacientes: [{ id: pacienteId, hlc: '', dados: paciente }], sessoes: cobraveis, pacotes }
  const todo = resumirPeriodo(dados, '')
  const recebidoAno = resumirPeriodo(dados, anoAtual).recebidoCentavos
  const restantes = situacao.pacotes.reduce((s, u) => s + u.restantes, 0)

  return (
    <div>
      <div className="numeros">
        <div className={`numero${todo.pendenteCentavos > 0 ? ' pendente' : ''}`}>
          <span className="numero-rotulo">A receber</span>
          <span className="numero-valor">{formatarReais(todo.pendenteCentavos)}</span>
          <span className="numero-detalhe">
            {contarCobraveis(sessoesPendentes(cobraveis, situacao).map((p) => p.dados))}
            {todo.pendentesSemValor > 0 ? ` · ${todo.pendentesSemValor} sem valor definido` : ''}
          </span>
        </div>
        <div className="numero">
          <span className="numero-rotulo">Pacote</span>
          <span className="numero-valor">{restantes > 0 ? sessoesN(restantes) : '—'}</span>
          <span className="numero-detalhe">{restantes > 0 ? 'restam' : 'sem pacote ativo'}</span>
        </div>
        <div className="numero">
          <span className="numero-rotulo">Recebido em {anoAtual}</span>
          <span className="numero-valor">{formatarReais(recebidoAno)}</span>
        </div>
      </div>

      <Combinado pacienteId={pacienteId} paciente={paciente} />
      <SessoesEmAberto paciente={paciente} cobraveis={cobraveis} situacao={situacao} />
      <Pacotes pacienteId={pacienteId} paciente={paciente} cobraveis={cobraveis} situacao={situacao} />
      <Recebimentos dados={dados} />
      <ReciboReembolso paciente={paciente} cobraveis={cobraveis} pacotes={pacotes} />
    </div>
  )
}

function Combinado({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const cofre = useCofre()
  const c = paciente.cobranca
  const [modo, setModo] = useState<Cobranca['modo']>(c?.modo ?? 'avulso')
  const [salvo, setSalvo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  return (
    <Secao titulo="Combinado de pagamento">
      <Formulario
        rascunho={chaveRascunho('combinado', pacienteId)}
        className="cartao"
        onChange={() => {
          setSalvo(false)
          setErro(null)
        }}
        aoEnviar={async (e) => {
          const f = new FormData(e.currentTarget)
          const texto = (k: string) => String(f.get(k) ?? '').trim()
          const valorTexto = texto('valor')
          const valor = lerReais(valorTexto)
          if (valorTexto && valor === undefined) {
            setErro('Valor inválido: use números, como 150 ou 150,00.')
            return false
          }
          const cpf = soDigitos(texto('cpf'))
          if (cpf && !cpfValido(cpf)) {
            setErro('CPF inválido: confira os números.')
            return false
          }
          const pagadorCpf = soDigitos(texto('pagadorCpf'))
          if (pagadorCpf && !cpfValido(pagadorCpf)) {
            setErro('CPF de quem paga inválido: confira os números.')
            return false
          }
          const cobranca: Cobranca = {
            modo,
            pagaNaSessao: modo === 'avulso' && f.get('pagaNaSessao') === 'on',
            valorSessaoCentavos: valor,
            formaPadrao: (texto('forma') || undefined) as FormaPagamento | undefined,
            cpf: cpf || undefined,
            pagadorNome: texto('pagadorNome') || undefined,
            pagadorCpf: pagadorCpf || undefined,
          }
          await cofre.salvar({ ...paciente, cobranca }, pacienteId)
          setSalvo(true)
          return true
        }}
      >
        <div className="segmentado" role="radiogroup" aria-label="Modo de pagamento">
          {(Object.keys(ROTULO_MODO) as Cobranca['modo'][]).map((m) => (
            <label key={m}>
              <input type="radio" name="modo" value={m} checked={modo === m} onChange={() => setModo(m)} />
              <span>{ROTULO_MODO[m]}</span>
            </label>
          ))}
        </div>

        <div className="linha">
          <Campo rotulo="Valor da sessão (R$)">
            <input name="valor" inputMode="decimal" autoComplete="off" placeholder="0,00" defaultValue={reaisParaCampo(c?.valorSessaoCentavos)} />
          </Campo>
          <Campo rotulo="Forma de pagamento">
            <select name="forma" defaultValue={c?.formaPadrao ?? ''}>
              {OPCOES_FORMA}
            </select>
          </Campo>
          <Campo rotulo="CPF da paciente" dica="Para o recibo do Receita Saúde">
            <input name="cpf" defaultValue={formatarCpf(c?.cpf)} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" />
          </Campo>
        </div>

        {modo === 'avulso' && (
          <label className="opcao">
            <input type="checkbox" name="pagaNaSessao" defaultChecked={c?.pagaNaSessao} /> Paga no fim de cada sessão
          </label>
        )}
        {modo === 'avulso' && <p className="campo-dica">As sessões novas já vêm marcadas como pagas no dia.</p>}

        <details className="detalhes-pagador">
          <summary>Outra pessoa paga (responsável)</summary>
          <div className="linha">
            <Campo rotulo="Nome de quem paga">
              <input name="pagadorNome" defaultValue={c?.pagadorNome} autoComplete="off" />
            </Campo>
            <Campo rotulo="CPF de quem paga">
              <input name="pagadorCpf" defaultValue={formatarCpf(c?.pagadorCpf)} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" />
            </Campo>
          </div>
        </details>

        {erro && <p className="erro">{erro}</p>}
        <div className="acoes">
          {salvo && <span className="ok-texto">Salvo</span>}
          <button className="botao">Salvar combinado</button>
        </div>
      </Formulario>
    </Secao>
  )
}

function SessoesEmAberto({ paciente, cobraveis, situacao }: { paciente: Paciente; cobraveis: CobravelItem[]; situacao: SituacaoFinanceira }) {
  const cofre = useCofre()
  const hoje = hojeLocal()
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [pagoEm, setPagoEm] = useState(hoje)
  const [forma, setForma] = useState('')
  const [feito, setFeito] = useState<number | null>(null)

  const pendentes = sessoesPendentes(cobraveis, situacao)
  const selecionadas = marcadas.filter((id) => pendentes.some((p) => p.id === id))
  const tudoMarcado = pendentes.length > 0 && selecionadas.length === pendentes.length
  const valorCombinado = paciente.cobranca?.valorSessaoCentavos

  const alternar = (id: string, on: boolean) => {
    setFeito(null)
    setMarcadas((atual) => (on ? [...atual, id] : atual.filter((x) => x !== id)))
  }

  const registrar = async () => {
    setFeito(await registrarPagamentos(cofre, selecionadas, pagoEm || hoje, (forma || undefined) as FormaPagamento | undefined, valorCombinado))
    setMarcadas([])
  }

  return (
    <Secao
      titulo="Sessões não pagas"
      acao={
        pendentes.length > 0 ? (
          <button type="button" className="botao-link" onClick={() => setMarcadas(tudoMarcado ? [] : pendentes.map((p) => p.id))}>
            {tudoMarcado ? 'Limpar seleção' : 'Selecionar todas'}
          </button>
        ) : undefined
      }
    >
      {pendentes.length === 0 ? (
        <Vazio>Nenhuma sessão em aberto.</Vazio>
      ) : (
        <ul className="lista-pendentes">
          {pendentes.map((p) => {
            const e = situacao.porSessao.get(p.id)
            const valor = e?.tipo === 'pendente' ? (e.valorCentavos ?? valorCombinado) : undefined
            return (
              <li key={p.id}>
                <label>
                  <input type="checkbox" checked={selecionadas.includes(p.id)} onChange={(ev) => alternar(p.id, ev.target.checked)} />
                  <span>{formatarDia(p.dados.data)}</span>
                  {p.dados.tipo !== 'sessao' && <span className="txt-fraco">{descricaoCobravel(p.dados).toLowerCase()}</span>}
                  {e?.tipo === 'pendente' && e.motivo === 'pacote-sem-saldo' && <span className="txt-fraco">pacote acabou</span>}
                  <span className="valor">{valor !== undefined ? formatarReais(valor) : 'sem valor'}</span>
                </label>
              </li>
            )
          })}
        </ul>
      )}

      {pendentes.length > 0 && (
        <div className="linha-form">
          <Campo rotulo="Pago em">
            <input type="date" value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
          </Campo>
          <Campo rotulo="Forma">
            <select value={forma} onChange={(e) => setForma(e.target.value)}>
              {OPCOES_FORMA}
            </select>
          </Campo>
          <button type="button" className="botao" disabled={selecionadas.length === 0} onClick={registrar}>
            {selecionadas.length > 1 ? `Registrar ${selecionadas.length} pagamentos` : 'Registrar pagamento'}
          </button>
        </div>
      )}
      {feito !== null && feito > 0 && <Resultado texto={feito === 1 ? 'Pagamento registrado.' : `${feito} pagamentos registrados.`} />}
    </Secao>
  )
}

function Pacotes({ pacienteId, paciente, cobraveis, situacao }: { pacienteId: string; paciente: Paciente; cobraveis: CobravelItem[]; situacao: SituacaoFinanceira }) {
  const cofre = useCofre()
  const hoje = hojeLocal()
  const pacotes = situacao.pacotes
  const [aberto, setAberto] = useState(() => (pacotes.length === 0 && paciente.cobranca?.modo === 'pacote') || cofre.rascunho(chaveRascunho('pacote', pacienteId)) !== undefined)
  const usos = [...pacotes].sort((a, b) => (a.pacote.inicio < b.pacote.inicio ? 1 : -1))

  const marcarPago = async (u: UsoPacote) => {
    const p = cofre.obter(u.id, 'pacote')
    if (p) await cofre.salvar({ ...p.dados, pagoEm: hoje }, u.id)
  }
  const excluir = async (id: string) => {
    if (!confirm('Excluir pacote?')) return
    await cofre.excluir(id)
  }

  return (
    <Secao
      titulo="Pacotes"
      acao={
        <button type="button" className="botao-secundario" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
          {aberto ? 'Cancelar' : '+ Novo pacote'}
        </button>
      }
    >
      {aberto && (
        <NovoPacote
          pacienteId={pacienteId}
          valorSessao={paciente.cobranca?.valorSessaoCentavos}
          inicioPadrao={inicioSugeridoPacote(cobraveis, situacao, hoje)}
          aoSalvar={() => setAberto(false)}
        />
      )}
      {usos.length === 0 ? (
        !aberto && <Vazio>Nenhum pacote ainda. Toque em + Novo pacote para registrar o combinado.</Vazio>
      ) : (
        <ul className="lista-pacotes">
          {usos.map((u) => {
            const pago = !!u.pacote.pagoEm
            const usadas = u.usadas.length
            const total = u.pacote.sessoes
            const valorTexto = u.pacote.valorCentavos !== undefined ? formatarReais(u.pacote.valorCentavos) : 'sem valor'
            return (
              <li key={u.id} className={`pacote${u.restantes === 0 ? ' esgotado' : ''}`}>
                <div className="pacote-topo">
                  <span>{`${sessoesN(total)} · ${valorTexto} · vale desde ${formatarDia(u.pacote.inicio)}`}</span>
                  <span className={`selo ${pago ? 'selo-pago' : 'selo-pendente'}`}>
                    {u.pacote.pagoEm ? `Pago em ${formatarDia(u.pacote.pagoEm)}${u.pacote.forma ? ` · ${ROTULO_FORMA[u.pacote.forma]}` : ''}` : 'Não pago'}
                  </span>
                </div>
                <div className="pacote-barra">
                  <span style={{ width: `${total ? Math.min(100, (usadas / total) * 100) : 0}%` }} aria-hidden="true" />
                </div>
                <span className="txt-fraco">{u.restantes === 0 ? 'Esgotado' : `${usadas} de ${total} usadas`}</span>
                <div className="acoes-esquerda">
                  {!pago && (
                    <button type="button" className="botao-link" onClick={() => marcarPago(u)}>
                      Marcar como pago hoje
                    </button>
                  )}
                  <button type="button" className="botao-link" onClick={() => excluir(u.id)}>
                    Excluir pacote
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Secao>
  )
}

function NovoPacote({ pacienteId, valorSessao, inicioPadrao, aoSalvar }: { pacienteId: string; valorSessao?: number; inicioPadrao: DiaISO; aoSalvar: () => void }) {
  const cofre = useCofre()
  const hoje = hojeLocal()
  const [sessoes, setSessoes] = useState('4')
  const [valorDigitado, setValorDigitado] = useState<string | null>(null)
  const [jaPago, setJaPago] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const n = Number(sessoes)
  const valorAutomatico = valorSessao !== undefined && n > 0 ? reaisParaCampo(valorSessao * n) : ''

  return (
    <Formulario
      rascunho={chaveRascunho('pacote', pacienteId)}
      className="cartao"
      aoEnviar={async (e) => {
        const f = new FormData(e.currentTarget)
        const num = Number(f.get('sessoes'))
        if (!Number.isInteger(num) || num < 1) {
          setErro('Informe um número de sessões, de 1 ou mais.')
          return false
        }
        const valorTexto = String(f.get('valor') ?? '').trim()
        const valor = lerReais(valorTexto)
        if (valorTexto && valor === undefined) {
          setErro('Valor inválido: use números, como 600 ou 600,00.')
          return false
        }
        const inicio = String(f.get('inicio') ?? '')
        if (!ehDiaValido(inicio)) {
          setErro('Escolha a data em que o pacote começa a valer.')
          return false
        }
        const pacote: Pacote = {
          tipo: 'pacote',
          pacienteId,
          sessoes: num,
          valorCentavos: valor,
          inicio,
          pagoEm: jaPago ? String(f.get('pagoEm') || hoje) : undefined,
          forma: jaPago ? ((String(f.get('forma') ?? '') || undefined) as FormaPagamento | undefined) : undefined,
        }
        await cofre.salvar(pacote)
        aoSalvar()
        return true
      }}
    >
      <div className="linha">
        <Campo rotulo="Sessões">
          <input type="number" name="sessoes" min={1} step={1} inputMode="numeric" value={sessoes} onChange={(e) => setSessoes(e.target.value)} />
        </Campo>
        <Campo rotulo="Valor total (R$)">
          <input name="valor" inputMode="decimal" autoComplete="off" placeholder="0,00" value={valorDigitado ?? valorAutomatico} onChange={(e) => setValorDigitado(e.target.value)} />
        </Campo>
        <Campo rotulo="Vale a partir de" dica="Sessões a partir desta data usam o pacote. Para cobrir sessões que ficaram sem pacote, use a data da primeira delas.">
          <input type="date" name="inicio" defaultValue={inicioPadrao} required />
        </Campo>
      </div>
      <label className="opcao">
        <input type="checkbox" name="jaPago" checked={jaPago} onChange={(e) => setJaPago(e.target.checked)} /> Já foi pago
      </label>
      {jaPago && (
        <div className="linha">
          <Campo rotulo="Pago em">
            <input type="date" name="pagoEm" defaultValue={hoje} />
          </Campo>
          <Campo rotulo="Forma">
            <select name="forma" defaultValue="">
              {OPCOES_FORMA}
            </select>
          </Campo>
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes">
        <button className="botao">Salvar pacote</button>
      </div>
    </Formulario>
  )
}

function Recebimentos({ dados }: { dados: DadosFinanceiros }) {
  const cofre = useCofre()
  const hoje = hojeLocal()
  const todos = resumirPeriodo(dados, '')
  const anos = [...new Set([hoje.slice(0, 4), ...todos.lancamentos.map((l) => l.data.slice(0, 4))])].sort().reverse()
  const [ano, setAno] = useState(hoje.slice(0, 4))
  const resumo = resumirPeriodo(dados, ano)

  return (
    <Secao
      titulo="Recebimentos"
      acao={
        <select aria-label="Ano dos recebimentos" value={ano} onChange={(e) => setAno(e.target.value)}>
          {anos.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      }
    >
      {resumo.lancamentos.length === 0 ? (
        <Vazio>Nenhum pagamento registrado em {ano}.</Vazio>
      ) : (
        <div className="tabela-rolagem" tabIndex={0} role="region" aria-label={`Recebimentos de ${ano}`}>
          {/* Papéis escritos: no cartão mais estreito o CSS troca o display da tabela, e o Safari antes do 17 deixaria de lê-la como tabela. */}
          <table className="tabela tabela-recebimentos" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" className="col-data">Data</th>
                <th role="columnheader" className="col-descricao">Descrição</th>
                <th role="columnheader" className="col-forma">Forma</th>
                <th role="columnheader" className="num col-valor">Valor</th>
                <th role="columnheader" className="col-recibo">Recibo</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {resumo.lancamentos.map((l: Lancamento) => (
                <tr role="row" key={`${l.origemTipo}-${l.origem}`}>
                  {/* O ano já está escolhido acima da tabela; sem ele, o recibo cabe no celular. */}
                  <td role="cell" className="col-data">{formatarDiaCurto(l.data)}</td>
                  <td role="cell" className="col-descricao">
                    <span className="data-junto txt-fraco">{formatarDiaCurto(l.data)}</span>
                    {l.descricao}
                    {l.forma && <span className="forma-junto txt-fraco">{ROTULO_FORMA[l.forma]}</span>}
                  </td>
                  <td role="cell" className="col-forma">{l.forma ? ROTULO_FORMA[l.forma] : '—'}</td>
                  <td role="cell" className="num col-valor">{formatarReais(l.valorCentavos)}</td>
                  <td role="cell" className="col-recibo">
                    <label className="opcao caixa-recibo">
                      <input type="checkbox" aria-label="Recibo emitido no Receita Saúde" checked={l.recibo} onChange={(e) => marcarRecibo(cofre, l, e.target.checked)} />
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot role="rowgroup">
              <tr role="row">
                <td role="cell" className="col-data" />
                <td role="cell" className="col-descricao">Total de {resumo.lancamentos.length === 1 ? '1 pagamento' : `${resumo.lancamentos.length} pagamentos`}</td>
                <td role="cell" className="col-forma" />
                <td role="cell" className="num col-valor">{formatarReais(resumo.recebidoCentavos)}</td>
                <td role="cell" className="col-recibo" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="txt-fraco">
        Desde 2025, quem atende como pessoa física emite o recibo no Receita Saúde. O arquivo para emitir os recibos do ano de uma vez fica em Financeiro.{' '}
        <button type="button" className="botao-link" onClick={() => ir('/financeiro')}>
          Financeiro
        </button>
      </p>
    </Secao>
  )
}

function ReciboReembolso({ paciente, cobraveis, pacotes }: { paciente: Paciente; cobraveis: CobravelItem[]; pacotes: Item<Pacote>[] }) {
  const hoje = hojeLocal()
  const [ano, mes] = hoje.split('-')
  const ultimoDia = new Date(Date.UTC(Number(ano), Number(mes), 0)).getUTCDate()
  const [de, setDe] = useState(`${ano}-${mes}-01`)
  const [ate, setAte] = useState(`${ano}-${mes}-${String(ultimoDia).padStart(2, '0')}`)
  const [gerado, setGerado] = useState<{ de: DiaISO; ate: DiaISO } | null>(null)
  const profissional = useProfissional()
  const refDoc = useRef<HTMLDivElement>(null)

  const itens = gerado ? itensRecibo(cobraveis, pacotes, gerado.de, gerado.ate) : []
  const doc = itens.length > 0 && gerado ? montarRecibo({ paciente, profissional, itens, hoje }) : null
  const faltam = [!profissional?.nome && 'nome', !profissional?.cpf && 'CPF', !profissional?.crp && 'CRP'].filter(Boolean)
  const nome = nomeExibido(paciente)

  const baixar = () => {
    const el = refDoc.current
    if (!el || !gerado) return
    baixarArquivo(`recibo-${gerado.de}-${gerado.ate}.html`, paginaHtml(`Recibo ${nome}`, el.outerHTML), 'text/html')
  }

  return (
    <Secao titulo="Recibo para reembolso">
      <form
        className="linha-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (de && ate && de <= ate) setGerado({ de, ate })
        }}
      >
        <Campo rotulo="De">
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} required />
        </Campo>
        <Campo rotulo="Até">
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} required />
        </Campo>
        <button className="botao">Ver recibo</button>
      </form>

      {gerado && !doc && <Vazio>Nenhuma sessão paga nesse período.</Vazio>}
      {gerado && cobraveis.some((c) => c.dados.tipo !== 'sessao' && c.dados.data >= gerado.de && c.dados.data <= gerado.ate) && (
        <p className="txt-fraco nota">Falta cobrada não entra: o recibo é das sessões feitas.</p>
      )}

      {doc && (
        <>
          {faltam.length > 0 && (
            <>
              <p className="aviso">Faltam no recibo: {faltam.join(', ')}. Preencha em Seus dados.</p>
              <SeusDados />
            </>
          )}
          <div ref={refDoc}>
            <DocumentoVisual doc={doc} nivel={3} />
          </div>
          <div className="acoes-esquerda">
            <button type="button" className="botao-secundario" onClick={() => imprimir(`Recibo ${nome}`)}>
              Imprimir ou salvar PDF
            </button>
            <button type="button" className="botao-secundario" onClick={baixar}>
              Baixar arquivo (.html)
            </button>
          </div>
          <Impressao>
            <DocumentoVisual doc={doc} />
          </Impressao>
        </>
      )}
    </Secao>
  )
}
