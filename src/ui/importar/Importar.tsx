// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react'
import { abrirTransferencia, ehTransferencia, registrosParaNovoCofre, type ConteudoTransferencia } from '../../cofre/transferencia'
import { SenhaIncorreta } from '../../cofre/cripto'
import { interpretarMenstrua } from '../../domain/cadastro'
import { hojeLocal } from '../../domain/datas'
import { PRAZO_GUARDA } from '../../domain/guarda'
import { analisarTexto, blocosParaRegistros, juntarBlocos, lerMedicacao, nomeSugerido, problemaDoBloco, ROTULO_DESTINO, separarParagrafos, type Bloco, type Destino } from '../../domain/importacao'
import type { NivelRisco } from '../../domain/tipos'
import { ACEITOS, extrairArquivo, FormatoNaoSuportado } from '../../importar/extrair'
import { AvisoRascunho, Campo, Secao } from '../comum'
import { useCofre, useRegistros } from '../contexto'
import { nomeExibido } from '../Pacientes'
import { chaveRascunho, useRascunho } from '../rascunho'
import { ir } from '../rotas'
import './importar.css'

type Etapa = 'escolher' | 'lendo' | 'revisar' | 'feito' | 'senha'

/** O que a conferência já tem: volta depois de um bloqueio no meio da importação. */
interface Conferencia {
  colado: string
  texto: string
  origem: string
  avisos: string[]
  blocos: Bloco[]
  editado: boolean
  modoNova: boolean
  nomeNova: string
  idExistente: string
}

type Par = [number, string, string]

const ORDEM_RESUMO: Exclude<Destino, 'ignorar'>[] = ['sessao', 'demanda', 'objetivos', 'medicacao', 'alergia', 'observacao', 'restrito', 'menstruacao']

const ROTULOS_RESUMO: Record<Exclude<Destino, 'ignorar'>, [string, string]> = {
  sessao: ['sessão', 'sessões'],
  demanda: ['avaliação da demanda', 'avaliações da demanda'],
  objetivos: ['objetivo', 'objetivos'],
  medicacao: ['medicação', 'medicações'],
  alergia: ['alergia', 'alergias'],
  observacao: ['observação', 'observações'],
  restrito: ['registro restrito', 'registros restritos'],
  menstruacao: ['menstruação', 'menstruações'],
}

const COM_DATA: Destino[] = ['sessao', 'menstruacao', 'restrito', 'medicacao']

const RISCOS: [NivelRisco, string][] = [
  ['nao-avaliado', 'Não avaliado'],
  ['ausente', 'Ausente'],
  ['baixo', 'Baixo'],
  ['moderado', 'Moderado'],
  ['alto', 'Alto'],
]

/** "8 sessões, 2 medicações e 1 alergia": só pares com contagem maior que zero. */
function listar(pares: Par[]): string {
  const itens = pares.filter(([n]) => n > 0).map(([n, singular, plural]) => `${n} ${n === 1 ? singular : plural}`)
  if (itens.length <= 1) return itens[0] ?? ''
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
}

function contarBlocos(blocos: Bloco[]): Par[] {
  const cont: Partial<Record<Destino, number>> = {}
  for (const b of blocos) if (b.destino !== 'ignorar') cont[b.destino] = (cont[b.destino] ?? 0) + 1
  return ORDEM_RESUMO.map((d) => [cont[d] ?? 0, ...ROTULOS_RESUMO[d]] as Par)
}

function plural(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`
}

function origemDoBloco(b: Bloco): string {
  if (b.como === 'marcador') return `Marcador "${b.marcador}"`
  if (b.como === 'data') return 'Data no começo da linha'
  return 'Sem marcador'
}

function mensagemErro(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export function Importar({ pacienteId }: { pacienteId?: string }) {
  const cofre = useCofre()
  const pacientes = useRegistros('paciente')
  const { recuperado, anotar, descartar } = useRascunho<Conferencia>(chaveRascunho('importar', pacienteId))
  const [veioDeRascunho, setVeioDeRascunho] = useState(recuperado !== undefined)
  const [etapa, setEtapa] = useState<Etapa>(recuperado?.texto ? 'revisar' : 'escolher')
  const [progresso, setProgresso] = useState<{ etapa: string; fracao?: number }>({ etapa: '' })
  const [erros, setErros] = useState<string[]>([])
  const [avisos, setAvisos] = useState<string[]>(recuperado?.avisos ?? [])
  const [origem, setOrigem] = useState(recuperado?.origem ?? '')
  const [texto, setTexto] = useState(recuperado?.texto ?? '')
  const [blocos, setBlocos] = useState<Bloco[]>(recuperado?.blocos ?? [])
  const [editado, setEditado] = useState(recuperado?.editado ?? false)
  const [extras, setExtras] = useState<Set<string>>(() => new Set())
  const [modoNova, setModoNova] = useState(recuperado?.modoNova ?? true)
  const [nomeNova, setNomeNova] = useState(recuperado?.nomeNova ?? '')
  const [idExistente, setIdExistente] = useState(recuperado?.idExistente ?? '')
  const [colando, setColando] = useState(!!recuperado?.colado)
  const [colado, setColado] = useState(recuperado?.colado ?? '')
  const [arrastando, setArrastando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erroRevisao, setErroRevisao] = useState<string | null>(null)
  const [transferencia, setTransferencia] = useState<string | null>(null)
  const [senha, setSenha] = useState('')
  const [senhaErro, setSenhaErro] = useState<string | null>(null)
  const [conteudoTransf, setConteudoTransf] = useState<ConteudoTransferencia | null>(null)
  const [resultado, setResultado] = useState<{ pid: string; texto: string } | null>(null)
  const toque = window.matchMedia?.('(pointer: coarse)')?.matches ?? false

  useEffect(() => {
    if (etapa !== 'escolher' && etapa !== 'revisar') return
    const nada = etapa === 'escolher' && !colado.trim()
    anotar(() => (nada ? null : { colado, texto: etapa === 'revisar' ? texto : '', origem, avisos, blocos, editado, modoNova, nomeNova, idExistente }))
  }, [anotar, etapa, colado, texto, origem, avisos, blocos, editado, modoNova, nomeNova, idExistente])

  const usarNova = !pacienteId && modoNova
  const ativos = blocos.filter((b) => b.destino !== 'ignorar')
  const problemas = blocos.filter((b) => problemaDoBloco(b)).length
  const nomeOk = pacienteId ? true : modoNova ? nomeNova.trim() !== '' : idExistente !== ''
  const podeSalvar = !ocupado && nomeOk && ativos.length > 0 && problemas === 0
  const resumoBlocos = listar(contarBlocos(blocos))
  const nomesOrdenados = [...pacientes].sort((a, b) => nomeExibido(a.dados).localeCompare(nomeExibido(b.dados), 'pt-BR'))

  function analisar(t: string) {
    const novos = analisarTexto(t, { ano: new Date().getFullYear(), hoje: hojeLocal() })
    setBlocos(novos)
    if (!pacienteId) {
      const sugerido = nomeSugerido(novos)
      if (sugerido) setNomeNova((n) => n || sugerido)
    }
  }

  function limpar() {
    setVeioDeRascunho(false)
    setBlocos([])
    setTexto('')
    setErros([])
    setAvisos([])
    setOrigem('')
    setEditado(false)
    setExtras(new Set())
    setNomeNova('')
    setIdExistente('')
    setModoNova(true)
    setColado('')
    setColando(false)
    setErroRevisao(null)
    setTransferencia(null)
    setSenha('')
    setSenhaErro(null)
    setConteudoTransf(null)
  }

  function irParaRevisao(t: string, nome: string) {
    setTexto(t)
    setOrigem(nome)
    analisar(t)
    setEditado(false)
    setExtras(new Set())
    setErroRevisao(null)
    setEtapa('revisar')
  }

  function irParaSenha(t: string) {
    setTransferencia(t)
    setSenha('')
    setSenhaErro(null)
    setConteudoTransf(null)
    setEtapa('senha')
  }

  async function lerArquivos(arquivos: File[]) {
    if (arquivos.length === 0) return
    setErros([])
    setAvisos([])
    setEtapa('lendo')
    const textos: string[] = []
    const nomes: string[] = []
    const novosAvisos: string[] = []
    const novosErros: string[] = []
    let transf: string | null = null
    for (const [i, arq] of arquivos.entries()) {
      setProgresso({ etapa: `Lendo ${arq.name}`, fracao: i / arquivos.length })
      try {
        const r = await extrairArquivo(arq, (etapaLeitura, fracao) =>
          setProgresso({ etapa: etapaLeitura, fracao: fracao === undefined ? undefined : (i + fracao) / arquivos.length }),
        )
        nomes.push(r.nome)
        if (ehTransferencia(r.texto)) {
          transf = r.texto
          break
        }
        textos.push(r.texto)
        if (r.aviso) novosAvisos.push(r.aviso)
      } catch (e) {
        novosErros.push(e instanceof FormatoNaoSuportado ? e.message : `Não foi possível ler ${arq.name}: ${mensagemErro(e)}`)
      }
    }
    setErros(novosErros)
    setAvisos(novosAvisos)
    if (transf) {
      irParaSenha(transf)
      return
    }
    if (textos.length === 0) {
      setEtapa('escolher')
      return
    }
    irParaRevisao(textos.join('\n\n'), nomes.length === 1 ? nomes[0] : `${nomes.length} arquivos`)
  }

  function aoEscolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(e.target.files ?? [])
    e.target.value = ''
    void lerArquivos(arquivos)
  }

  function aoSoltar(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setArrastando(false)
    void lerArquivos(Array.from(e.dataTransfer.files))
  }

  function analisarColado() {
    if (!colado.trim()) return
    setErros([])
    setAvisos([])
    if (ehTransferencia(colado)) {
      irParaSenha(colado)
      return
    }
    irParaRevisao(colado, 'texto colado')
  }

  function analisarDeNovo() {
    if (editado && !confirm('Analisar de novo? As mudanças feitas nos blocos serão perdidas.')) return
    analisar(texto)
    setEditado(false)
    setExtras(new Set())
  }

  function alterar(id: string, patch: Partial<Bloco>) {
    setBlocos((bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)))
    setEditado(true)
  }

  function separar(i: number) {
    setBlocos((bs) => bs.flatMap((b, k) => (k === i ? separarParagrafos(b) : [b])))
    setEditado(true)
  }

  function juntar(i: number) {
    setBlocos((bs) => bs.flatMap((b, k) => (k === i - 1 ? [juntarBlocos(bs[i - 1], bs[i])] : k === i ? [] : [b])))
    setEditado(true)
  }

  function mostrarExtras(id: string) {
    setExtras((s) => new Set(s).add(id))
  }

  function cancelar() {
    if (blocos.length > 0 && !confirm('Cancelar a importação? Os blocos revisados serão descartados.')) return
    limpar()
    setEtapa('escolher')
  }

  function reiniciar() {
    limpar()
    setResultado(null)
    setEtapa('escolher')
  }

  async function salvar() {
    setErroRevisao(null)
    setOcupado(true)
    try {
      let pid = pacienteId
      if (usarNova) {
        // Só acompanha o ciclo quando as anotações trazem menstruação; senão, a Ficha pergunta.
        const temMenstruacao = ativos.some((b) => b.destino === 'menstruacao')
        pid = await cofre.salvar({ tipo: 'paciente', nome: nomeNova.trim(), status: 'ativa', ...interpretarMenstrua(temMenstruacao ? 'sim' : undefined, undefined) })
      } else if (!pacienteId) {
        pid = idExistente
      }
      const paciente = pid ? cofre.obter(pid, 'paciente')?.dados : undefined
      if (!pid || !paciente) {
        setErroRevisao('Escolha a paciente antes de salvar.')
        return
      }
      const resumo = resumoBlocos
      const r = blocosParaRegistros(blocos, pid, paciente, origem, hojeLocal())
      if (r.paciente) await cofre.salvar(r.paciente, pid)
      for (const reg of r.registros) await cofre.salvar(reg)
      descartar()
      setVeioDeRascunho(false)
      setResultado({ pid, texto: `Importado: ${resumo}.` })
      setEtapa('feito')
    } catch (e) {
      setErroRevisao(`Não foi possível salvar: ${mensagemErro(e)}`)
    } finally {
      setOcupado(false)
    }
  }

  async function abrirArquivoTransf() {
    if (!transferencia) return
    setSenhaErro(null)
    setOcupado(true)
    try {
      setConteudoTransf(await abrirTransferencia(transferencia, senha))
    } catch (e) {
      setSenhaErro(e instanceof SenhaIncorreta ? 'Senha incorreta.' : mensagemErro(e))
    } finally {
      setOcupado(false)
    }
  }

  async function criarDaTransferencia() {
    if (!conteudoTransf) return
    setSenhaErro(null)
    setOcupado(true)
    try {
      const id = crypto.randomUUID()
      const { paciente, registros } = registrosParaNovoCofre(conteudoTransf, id)
      await cofre.salvar(paciente, id)
      for (const reg of registros) await cofre.salvar(reg)
      const cont = contarTipos(registros.map((r) => r.tipo))
      setResultado({ pid: id, texto: `Importado: ${listar(cont)}.` })
      setEtapa('feito')
    } catch (e) {
      setSenhaErro(`Não foi possível criar a paciente: ${mensagemErro(e)}`)
    } finally {
      setOcupado(false)
    }
  }

  const voltar = pacienteId ? `/paciente/${pacienteId}/sessoes` : '/'

  return (
    <div className="importar">
      <header className="importar-topo">
        <button type="button" className="botao-link" onClick={() => ir(voltar)}>
          {pacienteId ? '← Voltar às sessões' : '← Pacientes'}
        </button>
        {pacienteId ? <h2>Importar anotações</h2> : <h1>Importar</h1>}
      </header>

      {veioDeRascunho && (etapa === 'escolher' || etapa === 'revisar') && <AvisoRascunho />}

      {etapa === 'escolher' && (
        <>
          <p>Fotos de anotações em papel, PDF, Word (.docx), LibreOffice (.odt), RTF ou texto. A leitura é feita neste aparelho: nada é enviado para fora. Você confere tudo antes de salvar.</p>
          <div className="importar-acoes">
            {toque && (
              <label className="botao importar-rotulo">
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={aoEscolher} />
                Tirar foto
              </label>
            )}
            <label className="botao-secundario importar-rotulo">
              <input type="file" multiple accept={ACEITOS} className="sr-only" onChange={aoEscolher} />
              Escolher arquivos
            </label>
            <button type="button" className="botao-secundario" aria-expanded={colando} onClick={() => setColando((v) => !v)}>
              Colar texto
            </button>
          </div>

          <div
            className={arrastando ? 'area-soltar ativa' : 'area-soltar'}
            onDragOver={(e) => {
              e.preventDefault()
              setArrastando(true)
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={aoSoltar}
          >
            No computador, arraste os arquivos para cá.
          </div>

          {colando && (
            <div className="importar-colar">
              <Campo rotulo="Texto das anotações">
                <textarea className="texto-livre" rows={8} value={colado} onChange={(e) => setColado(e.target.value)} />
              </Campo>
              <div className="acoes">
                <button type="button" className="botao" disabled={!colado.trim()} onClick={analisarColado}>
                  Analisar texto
                </button>
              </div>
            </div>
          )}

          {erros.map((m) => (
            <p key={m} className="erro">
              {m}
            </p>
          ))}

          <details className="importar-marcadores">
            <summary>Marcadores que o app entende</summary>
            <ul>
              <li>
                <code>#sessao 12/03/2025</code> ou <code>Sessão 12/03/2025</code>
              </li>
              <li>
                <code>Data: 12/03/2025</code>
              </li>
              <li>
                <code>Evolução:</code>, <code>Intervenções:</code>, <code>Plano:</code>
              </li>
              <li>
                <code>Risco: baixo</code>
              </li>
              <li>
                <code>Demanda:</code> ou <code>Queixa:</code>
              </li>
              <li>
                <code>Objetivos:</code>
              </li>
              <li>
                <code>Medicação: sertralina 50 mg, clonazepam 0,5 mg</code>
              </li>
              <li>
                <code>Alergia: dipirona (urticária)</code>
              </li>
              <li>
                <code>Obs:</code>
              </li>
              <li>
                <code>Restrito:</code>
              </li>
              <li>
                <code>DUM: 02/03/2025</code>
              </li>
            </ul>
            <p>Sem marcadores, cada data no começo da linha abre uma sessão nova.</p>
          </details>
        </>
      )}

      {etapa === 'lendo' && (
        <section className="importar-lendo" aria-live="polite">
          <p>{progresso.etapa}</p>
          <progress max={1} value={progresso.fracao} aria-label="Progresso da leitura" />
        </section>
      )}

      {etapa === 'revisar' && (
        <>
          {!pacienteId && (
            <Secao titulo="Paciente">
              <fieldset className="importar-segmentado">
                <legend className="sr-only">Destino das anotações</legend>
                <label>
                  <input type="radio" name="destino" checked={modoNova} onChange={() => setModoNova(true)} /> Nova paciente
                </label>
                <label>
                  <input type="radio" name="destino" checked={!modoNova} onChange={() => setModoNova(false)} /> Paciente existente
                </label>
              </fieldset>
              {modoNova ? (
                <Campo rotulo="Nome">
                  <input name="nomeNova" value={nomeNova} onChange={(e) => setNomeNova(e.target.value)} required />
                </Campo>
              ) : (
                <Campo rotulo="Paciente">
                  <select value={idExistente} onChange={(e) => setIdExistente(e.target.value)}>
                    <option value="">Escolha a paciente</option>
                    {nomesOrdenados.map((p) => (
                      <option key={p.id} value={p.id}>
                        {nomeExibido(p.dados)}
                      </option>
                    ))}
                  </select>
                </Campo>
              )}
            </Secao>
          )}

          {avisos.map((m) => (
            <p key={m} className="importar-aviso">
              {m}
            </p>
          ))}
          {erros.map((m) => (
            <p key={m} className="erro">
              {m}
            </p>
          ))}

          <details className="importar-texto">
            <summary>Ver e corrigir o texto lido</summary>
            <Campo rotulo="Texto lido">
              <textarea className="importar-texto-bruto" rows={12} value={texto} onChange={(e) => setTexto(e.target.value)} />
            </Campo>
            <div className="acoes">
              <button type="button" className="botao-secundario" onClick={analisarDeNovo}>
                Analisar de novo
              </button>
            </div>
          </details>

          <Secao titulo="Conferir antes de salvar">
            {blocos.length === 0 && <p className="vazio">Nada foi encontrado no texto. Corrija o texto lido ou escolha outro arquivo.</p>}
            <ol className="importar-blocos" aria-label="Blocos lidos">
              {blocos.map((b, i) => {
                const problema = problemaDoBloco(b)
                const medicacao = b.medicacao ?? lerMedicacao(b.texto)
                const mostrarIntervencoes = b.intervencoes !== undefined || b.plano !== undefined || extras.has(b.id)
                return (
                  <li key={b.id} className={b.destino === 'ignorar' ? 'bloco-importado ignorado' : 'bloco-importado'}>
                    <div className="bloco-topo">
                      <Campo rotulo="Vai para">
                        <select value={b.destino} onChange={(e) => alterar(b.id, { destino: e.target.value as Destino })}>
                          {(Object.keys(ROTULO_DESTINO) as Destino[]).map((d) => (
                            <option key={d} value={d}>
                              {ROTULO_DESTINO[d]}
                            </option>
                          ))}
                        </select>
                      </Campo>
                      {COM_DATA.includes(b.destino) && (
                        <Campo rotulo={b.destino === 'medicacao' ? 'Início' : 'Data'}>
                          <input type="date" value={b.data ?? ''} onChange={(e) => alterar(b.id, { data: e.target.value || undefined })} />
                        </Campo>
                      )}
                      <span className="selo">{origemDoBloco(b)}</span>
                    </div>

                    {b.destino === 'medicacao' && (
                      <div className="bloco-medicacao">
                        <Campo rotulo="Nome">
                          <input value={medicacao.nome} onChange={(e) => alterar(b.id, { medicacao: { ...medicacao, nome: e.target.value } })} />
                        </Campo>
                        <Campo rotulo="Dose">
                          <input value={medicacao.dose} onChange={(e) => alterar(b.id, { medicacao: { ...medicacao, dose: e.target.value } })} />
                        </Campo>
                        <Campo rotulo="Frequência">
                          <input
                            value={medicacao.frequencia ?? ''}
                            onChange={(e) => alterar(b.id, { medicacao: { ...medicacao, frequencia: e.target.value || undefined } })}
                          />
                        </Campo>
                      </div>
                    )}

                    {b.destino !== 'medicacao' && b.destino !== 'menstruacao' && (
                      <Campo rotulo={b.destino === 'sessao' ? 'Evolução' : 'Texto'}>
                        <textarea
                          className="texto-livre"
                          rows={Math.min(12, b.texto.split('\n').length + 1)}
                          value={b.texto}
                          onChange={(e) => alterar(b.id, { texto: e.target.value })}
                        />
                      </Campo>
                    )}

                    {b.destino === 'sessao' && (
                      <>
                        <Campo rotulo="Risco avaliado">
                          <select value={b.risco ?? 'nao-avaliado'} onChange={(e) => alterar(b.id, { risco: e.target.value as NivelRisco })}>
                            {RISCOS.map(([valor, rotulo]) => (
                              <option key={valor} value={valor}>
                                {rotulo}
                              </option>
                            ))}
                          </select>
                        </Campo>
                        {mostrarIntervencoes ? (
                          <>
                            <Campo rotulo="Procedimentos e intervenções">
                              <textarea
                                className="texto-livre"
                                rows={3}
                                value={b.intervencoes ?? ''}
                                onChange={(e) => alterar(b.id, { intervencoes: e.target.value })}
                              />
                            </Campo>
                            <Campo rotulo="Plano">
                              <textarea className="texto-livre" rows={3} value={b.plano ?? ''} onChange={(e) => alterar(b.id, { plano: e.target.value })} />
                            </Campo>
                          </>
                        ) : (
                          <div>
                            <button type="button" className="botao-link" onClick={() => mostrarExtras(b.id)}>
                              + Intervenções e plano
                            </button>
                          </div>
                        )}
                      </>
                    )}

                    {problema && <p className="erro">{problema}</p>}

                    <div className="bloco-acoes">
                      {/\n\s*\n/.test(b.texto) && (
                        <button type="button" className="botao-link" onClick={() => separar(i)}>
                          Separar parágrafos
                        </button>
                      )}
                      {i > 0 && (
                        <button type="button" className="botao-link" onClick={() => juntar(i)}>
                          Juntar com o anterior
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </Secao>

          <footer className="importar-rodape">
            <p>
              {ativos.length === 0
                ? 'Nenhum item para salvar.'
                : `${plural(ativos.length, 'item', 'itens')}: ${resumoBlocos}`}
            </p>
            {problemas > 0 && <p className="erro">{`Corrija ${plural(problemas, 'item', 'itens')} (falta data ou texto) ou marque como Não importar.`}</p>}
            {erroRevisao && <p className="erro">{erroRevisao}</p>}
            <div className="acoes">
              <button type="button" className="botao-secundario" disabled={ocupado} onClick={cancelar}>
                Cancelar
              </button>
              <button type="button" className="botao" disabled={!podeSalvar} onClick={salvar}>
                {`Salvar ${plural(ativos.length, 'item', 'itens')}`}
              </button>
            </div>
          </footer>
        </>
      )}

      {etapa === 'senha' && (
        <>
          <p>Este é um arquivo de transferência do Prontuário Livre. Digite a senha combinada com quem enviou.</p>
          {pacienteId && <p className="aviso">A transferência cria uma paciente nova; não mistura com esta.</p>}
          {!conteudoTransf ? (
            <form
              className="importar-senha"
              onSubmit={(e) => {
                e.preventDefault()
                void abrirArquivoTransf()
              }}
            >
              <Campo rotulo="Senha">
                <input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} />
              </Campo>
              {senhaErro && <p className="erro">{senhaErro}</p>}
              <div className="acoes">
                <button type="button" className="botao-secundario" onClick={reiniciar}>
                  Cancelar
                </button>
                <button type="submit" className="botao" disabled={ocupado}>
                  Abrir
                </button>
              </div>
            </form>
          ) : (
            <>
              <Secao titulo="Conteúdo do arquivo">
                <p>
                  <strong>{nomeExibido(conteudoTransf.paciente)}</strong>
                </p>
                <ul>
                  {listarContagens(conteudoTransf).map((linha) => (
                    <li key={linha}>{linha}</li>
                  ))}
                </ul>
              </Secao>
              {senhaErro && <p className="erro">{senhaErro}</p>}
              <div className="acoes">
                <button type="button" className="botao-secundario" onClick={reiniciar}>
                  Cancelar
                </button>
                <button type="button" className="botao" disabled={ocupado} onClick={() => void criarDaTransferencia()}>
                  Criar paciente com estes dados
                </button>
              </div>
            </>
          )}
        </>
      )}

      {etapa === 'feito' && resultado && (
        <>
          <p className="ok-texto">{resultado.texto}</p>
          <p className="nota">O arquivo original não fica guardado no app. Guarde o papel ou o arquivo pelo prazo do prontuário: {PRAZO_GUARDA}.</p>
          <div className="acoes">
            <button type="button" className="botao" onClick={() => ir(`/paciente/${resultado.pid}/sessoes`)}>
              Ver sessões
            </button>
            <button type="button" className="botao-secundario" onClick={reiniciar}>
              Importar outro arquivo
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function contarTipos(tipos: string[]): Par[] {
  const n = (t: string) => tipos.filter((x) => x === t).length
  return [
    [n('sessao'), 'sessão', 'sessões'],
    [n('medicacao'), 'medicação', 'medicações'],
    [n('alergia'), 'alergia', 'alergias'],
    [n('alerta'), 'observação', 'observações'],
    [n('menstruacao'), 'menstruação', 'menstruações'],
    [n('diario'), 'registro diário', 'registros diários'],
    [n('documento'), 'documento', 'documentos'],
  ]
}

/** Conta só o que será importado (restrito e pacote não entram em outro cofre). */
function listarContagens(c: ConteudoTransferencia): string[] {
  const tipos = registrosParaNovoCofre(c, '').registros.map((r) => r.tipo)
  return contarTipos(tipos)
    .filter(([n]) => n > 0)
    .map(([n, s, p]) => plural(n, s, p))
}
