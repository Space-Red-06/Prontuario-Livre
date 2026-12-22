// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState, type ReactNode } from 'react'
import type { DiaISO } from '../../domain/datas'
import {
  camposContratoIniciais,
  camposDeclaracaoIniciais,
  fraseEscalasProcedimento,
  faltasNoRelatorio,
  gerarDeclaracao,
  gerarDeTextos,
  gerarRelatorio,
  MODELOS,
  nomeNoDocumento,
  resumoProcedimento,
  secoesContrato,
  secoesTermo,
  termosClinicosNaDeclaracao,
  textoDeclaracao,
  type CamposContrato,
  type CamposDeclaracao,
  type CamposRelatorio,
  type CamposTermo,
  type ContextoDoc,
  type DadosProfissional,
  type Documento,
  type ModeloCFP,
} from '../../domain/documentos'
import type { AplicacaoEscala, Paciente, Sessao } from '../../domain/tipos'
import { AvisoRascunho, Campo } from '../comum'
import { DocumentoVisual } from '../exportar/Impressao'
import { chaveRascunho, useEstadoComRascunho } from '../rascunho'

export interface Emissao {
  doc: Documento
  modelo: ModeloCFP
  data: DiaISO
  finalidade: string
  destinatario: string
  imprimir: boolean
}

export interface PropsEditor {
  modelo: ModeloCFP
  pacienteId: string
  paciente: Paciente
  profissional: DadosProfissional
  /** Nome e CRP que faltam no perfil: sem eles não dá para emitir. */
  faltasCarimbo: string[]
  sessoes: Sessao[]
  aplicacoes: AplicacaoEscala[]
  /** O cofre sincroniza pela nuvem (o termo cita a transferência internacional). */
  nuvem: boolean
  hoje: DiaISO
  aoEmitir: (e: Emissao) => Promise<void>
  aoCancelar: () => void
  aoAbrirPerfil: () => void
}

type Aviso = { texto: string; bloqueia?: boolean }

interface PropsModelo extends PropsEditor {
  ctx: ContextoDoc
  setData: (d: DiaISO) => void
  /** A data veio de um rascunho. */
  comData: boolean
}

/** Editor de um documento CFP: campos do modelo, prévia da página e emissão (cópia no prontuário + impressão). */
export function EditorDocumento(props: PropsEditor) {
  const [data, setData, comData] = useEstadoComRascunho(chaveRascunho('documento', props.pacienteId, `${props.modelo}|data`), () => props.hoje)
  const p: PropsModelo = { ...props, ctx: { paciente: props.paciente, profissional: props.profissional, data }, setData, comData }
  if (props.modelo === 'declaracao') return <EditorDeclaracao {...p} />
  if (props.modelo === 'relatorio') return <EditorRelatorio {...p} />
  if (props.modelo === 'contrato') return <EditorContrato {...p} />
  return <EditorTermo {...p} />
}

const linhasPara = (texto: string, minimo = 3) => Math.min(16, Math.max(minimo, Math.ceil(texto.length / 70) + (texto.match(/\n/g)?.length ?? 0)))

function Texto({ rotulo, valor, aoMudar, dica, minimo, placeholder }: { rotulo: string; valor: string; aoMudar: (v: string) => void; dica?: string; minimo?: number; placeholder?: string }) {
  return (
    <Campo rotulo={rotulo} dica={dica}>
      <textarea className="texto-doc" value={valor} rows={linhasPara(valor, minimo)} placeholder={placeholder} onChange={(e) => aoMudar(e.target.value)} />
    </Campo>
  )
}

// ---------------------------------------------------------------- Moldura comum

function Moldura({
  props,
  doc,
  finalidade,
  destinatarioPadrao,
  avisos,
  recuperado,
  children,
}: {
  props: PropsModelo
  doc: Documento
  finalidade: string
  destinatarioPadrao: string
  avisos: Aviso[]
  /** O texto veio de um rascunho (ui/rascunho.ts). */
  recuperado: boolean
  children: ReactNode
}) {
  const { modelo, ctx, setData, faltasCarimbo } = props
  const [destinatario, setDestinatario, comDestinatario] = useEstadoComRascunho(chaveRascunho('documento', props.pacienteId, `${modelo}|destinatario`), () => '')
  const [previa, setPrevia] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const bloqueios = [...(faltasCarimbo.length ? [{ texto: `Preencha ${faltasCarimbo.join(' e ')} em Seus dados: vão no carimbo.`, bloqueia: true }] : []), ...avisos.filter((a) => a.bloqueia)]
  const alertas = avisos.filter((a) => !a.bloqueia)
  const def = MODELOS[modelo]

  const emitir = async (imprimir: boolean) => {
    if (bloqueios.length || enviando) return
    if (alertas.length && !confirm(`Antes de emitir:\n\n${alertas.map((a) => `• ${a.texto}`).join('\n')}\n\nEmitir mesmo assim?`)) return
    setEnviando(true)
    try {
      await props.aoEmitir({ doc, modelo, data: ctx.data, finalidade: finalidade.trim() || def.titulo, destinatario: destinatario.trim() || destinatarioPadrao, imprimir })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form
      className="editor-doc"
      aria-label={`Escrever ${def.titulo.toLowerCase()}`}
      onSubmit={(e) => {
        e.preventDefault()
        void emitir(true)
      }}
    >
      <header className="editor-doc-topo">
        <div>
          <h3>{def.titulo}</h3>
          <p className="txt-fraco nota">{def.norma}</p>
        </div>
        <button type="button" className="botao-link" onClick={props.aoCancelar}>
          Cancelar
        </button>
      </header>

      {(recuperado || comDestinatario || props.comData) && <AvisoRascunho />}

      <div className="editor-doc-corpo">
        <div className="editor-doc-campos">
          <div className="linha">
            <Campo rotulo="Data de emissão">
              <input type="date" value={ctx.data} required onChange={(e) => e.target.value && setData(e.target.value)} />
            </Campo>
            <Campo rotulo="Destinatário" dica="Fica na cópia do prontuário.">
              <input value={destinatario} placeholder={destinatarioPadrao} onChange={(e) => setDestinatario(e.target.value)} />
            </Campo>
          </div>
          {children}
        </div>

        <div className="editor-doc-previa" data-aberta={previa || undefined} tabIndex={0} role="region" aria-label="Como fica o documento">
          <p className="txt-fraco nota previa-rotulo">Como fica o documento</p>
          <div className="previa-moldura">
            <DocumentoVisual doc={doc} nivel={4} />
          </div>
        </div>
      </div>

      {(bloqueios.length > 0 || alertas.length > 0) && (
        <ul className="avisos-doc" aria-live="polite">
          {bloqueios.map((a) => (
            <li key={a.texto} className="aviso-doc-bloqueia">
              {a.texto}{' '}
              {faltasCarimbo.length > 0 && a === bloqueios[0] && (
                <button type="button" className="botao-link" onClick={props.aoAbrirPerfil}>
                  Preencher seus dados
                </button>
              )}
            </li>
          ))}
          {alertas.map((a) => (
            <li key={a.texto}>{a.texto}</li>
          ))}
        </ul>
      )}

      <div className="acoes acoes-doc">
        <button type="button" className="botao-secundario alternar-previa" aria-expanded={previa} onClick={() => setPrevia((v) => !v)}>
          {previa ? 'Esconder o documento' : 'Ver o documento'}
        </button>
        <button type="button" className="botao-secundario" disabled={bloqueios.length > 0 || enviando} onClick={() => void emitir(false)}>
          Arquivar sem imprimir
        </button>
        <button className="botao" disabled={bloqueios.length > 0 || enviando}>
          Emitir e imprimir
        </button>
      </div>
    </form>
  )
}

type Secoes = { titulo: string; texto: string }[]

/** Seções de texto que nascem dos campos e passam a ser do usuário assim que ele edita uma delas. */
function SecoesEditaveis({
  geradas,
  editadas,
  setEditadas,
}: {
  geradas: Secoes
  editadas: Secoes | null
  setEditadas: (s: Secoes | null) => void
}) {
  const secoes = editadas ?? geradas
  return (
    <fieldset className="grupo-doc">
      <legend>Texto do documento</legend>
      {editadas ? (
        <p className="nota-edicao">
          Você editou o texto, então os campos acima não mudam mais as seções.{' '}
          <button type="button" className="botao-link" onClick={() => confirm('Descartar as suas edições e refazer o texto a partir dos campos?') && setEditadas(null)}>
            Refazer o texto a partir dos campos
          </button>
        </p>
      ) : (
        <p className="txt-fraco nota">O texto acompanha os campos acima até você editar uma seção.</p>
      )}
      {secoes.map((s, i) => (
        <Texto key={i} rotulo={s.titulo} valor={s.texto} aoMudar={(v) => setEditadas(secoes.map((x, j) => (j === i ? { ...x, texto: v } : x)))} />
      ))}
    </fieldset>
  )
}

// ---------------------------------------------------------------- Declaração

function EditorDeclaracao(props: PropsModelo) {
  const { ctx, sessoes, hoje } = props
  const [{ c, texto }, guardar, recuperado] = useEstadoComRascunho<{ c: CamposDeclaracao; texto: string | null }>(
    chaveRascunho('documento', props.pacienteId, props.modelo),
    () => ({ c: camposDeclaracaoIniciais(sessoes, hoje), texto: null }),
  )
  const setTexto = (novo: string | null) => guardar({ c, texto: novo })
  const muda = (parte: Partial<CamposDeclaracao>) => guardar({ c: { ...c, ...parte }, texto })
  const gerado = textoDeclaracao(ctx, c)
  const final = texto ?? gerado
  const doc = gerarDeclaracao(ctx, c, final)
  const termos = termosClinicosNaDeclaracao(final)
  const avisos: Aviso[] = []
  if (!c.finalidade.trim()) avisos.push({ texto: 'Falta a finalidade (art. 9º).' })
  if (texto === null && c.tipo === 'comparecimento' && !c.horaInicio) avisos.push({ texto: 'Falta o horário do atendimento (art. 9º).' })
  if (texto === null && c.tipo === 'acompanhamento' && !c.frequencia?.trim()) avisos.push({ texto: 'Faltam os dias e horários das sessões (art. 9º).' })
  if (termos.length) avisos.push({ texto: `O texto cita ${termos.join(', ')}. A declaração não leva sintomas, diagnóstico nem estados psicológicos (art. 9º, § 1º).` })

  return (
    <Moldura props={props} doc={doc} finalidade={c.finalidade} destinatarioPadrao={nomeNoDocumento(ctx.paciente)} avisos={avisos} recuperado={recuperado}>
      <Campo rotulo="Para fins de" dica="A finalidade aparece no texto, como pede o art. 9º.">
        <input value={c.finalidade} placeholder="apresentação ao empregador" onChange={(e) => muda({ finalidade: e.target.value })} />
      </Campo>
      <fieldset className="grupo-doc grupo-opcoes">
        <legend>O que declarar</legend>
        <label className="opcao">
          <input type="radio" name="tipo-declaracao" checked={c.tipo === 'comparecimento'} onChange={() => muda({ tipo: 'comparecimento' })} /> Comparecimento num dia
        </label>
        <label className="opcao">
          <input type="radio" name="tipo-declaracao" checked={c.tipo === 'acompanhamento'} onChange={() => muda({ tipo: 'acompanhamento' })} /> Acompanhamento ao longo do tempo
        </label>
      </fieldset>
      {c.tipo === 'comparecimento' ? (
        <div className="linha">
          <Campo rotulo="Dia">
            <input type="date" value={c.dia ?? ''} onChange={(e) => muda({ dia: e.target.value || undefined })} />
          </Campo>
          <Campo rotulo="Das">
            <input type="time" value={c.horaInicio ?? ''} onChange={(e) => muda({ horaInicio: e.target.value || undefined })} />
          </Campo>
          <Campo rotulo="Às">
            <input type="time" value={c.horaFim ?? ''} onChange={(e) => muda({ horaFim: e.target.value || undefined })} />
          </Campo>
        </div>
      ) : (
        <div className="linha">
          <Campo rotulo="Desde">
            <input type="date" value={c.desde ?? ''} onChange={(e) => muda({ desde: e.target.value || undefined })} />
          </Campo>
          <Campo rotulo="Sessões" dica="Dias e horários, como pede o art. 9º.">
            <input value={c.frequencia ?? ''} placeholder="semanais, às terças, das 19h às 19h50" onChange={(e) => muda({ frequencia: e.target.value })} />
          </Campo>
          <Campo rotulo="Encerrado em" dica="Deixe vazio se continua.">
            <input type="date" value={c.ate ?? ''} onChange={(e) => muda({ ate: e.target.value || undefined })} />
          </Campo>
        </div>
      )}
      <div className="linha">
        <Campo rotulo="Modalidade">
          <select value={c.modalidade} onChange={(e) => muda({ modalidade: e.target.value as CamposDeclaracao['modalidade'] })}>
            <option value="presencial">Presencial</option>
            <option value="online">Online</option>
          </select>
        </Campo>
        {c.modalidade === 'presencial' && (
          <Campo rotulo="Endereço do consultório">
            <input value={c.endereco ?? ''} onChange={(e) => muda({ endereco: e.target.value })} />
          </Campo>
        )}
      </div>
      <div className="linha">
        <Campo rotulo="Acompanhante" dica="Só se pedirem.">
          <input value={c.acompanhante ?? ''} onChange={(e) => muda({ acompanhante: e.target.value })} />
        </Campo>
        <Campo rotulo="Validade do conteúdo" dica="Opcional na declaração.">
          <input value={c.validade ?? ''} placeholder="30 dias" onChange={(e) => muda({ validade: e.target.value })} />
        </Campo>
      </div>
      <fieldset className="grupo-doc">
        <legend>Texto da declaração</legend>
        {texto !== null ? (
          <p className="nota-edicao">
            Você editou o texto, então os campos acima não o mudam mais.{' '}
            <button type="button" className="botao-link" onClick={() => confirm('Descartar a sua edição e refazer o texto a partir dos campos?') && setTexto(null)}>
              Refazer o texto a partir dos campos
            </button>
          </p>
        ) : (
          <p className="txt-fraco nota">Sem sintomas, diagnóstico ou estados psicológicos (art. 9º, § 1º).</p>
        )}
        <Texto rotulo="Texto" valor={final} aoMudar={setTexto} minimo={4} />
      </fieldset>
    </Moldura>
  )
}

// ---------------------------------------------------------------- Relatório

function EditorRelatorio(props: PropsModelo) {
  const { ctx, sessoes, aplicacoes } = props
  const [c, setC, recuperado] = useEstadoComRascunho<CamposRelatorio>(chaveRascunho('documento', props.pacienteId, props.modelo), () => ({
    solicitante: '',
    finalidade: '',
    demanda: ctx.paciente.demanda ?? '',
    procedimento: resumoProcedimento(sessoes),
    analise: '',
    conclusao: '',
    validade: '6 meses',
    notaFinal: true,
  }))
  const muda = (parte: Partial<CamposRelatorio>) => setC({ ...c, ...parte })
  const doc = gerarRelatorio(ctx, c)
  const frase = fraseEscalasProcedimento(aplicacoes)
  const faltas = faltasNoRelatorio(c)
  const avisos: Aviso[] = []
  if (faltas.length) avisos.push({ texto: `Faltam partes do art. 11: ${faltas.join(', ')}.` })
  if (!c.validade?.trim()) avisos.push({ texto: 'Falta o prazo de validade, que vai no último parágrafo (art. 17).' })

  return (
    <Moldura props={props} doc={doc} finalidade={c.finalidade} destinatarioPadrao={c.solicitante.trim() || nomeNoDocumento(ctx.paciente)} avisos={avisos} recuperado={recuperado}>
      <div className="linha">
        <Campo rotulo="Solicitante">
          <input value={c.solicitante} placeholder="a própria paciente, a escola, o juízo" onChange={(e) => muda({ solicitante: e.target.value })} />
        </Campo>
        <Campo rotulo="Finalidade">
          <input value={c.finalidade} placeholder="acompanhamento escolar" onChange={(e) => muda({ finalidade: e.target.value })} />
        </Campo>
      </div>
      <Texto rotulo="Descrição da demanda" valor={c.demanda} aoMudar={(v) => muda({ demanda: v })} dica="Veio da avaliação da demanda na Ficha." />
      <Texto rotulo="Procedimento" valor={c.procedimento} aoMudar={(v) => muda({ procedimento: v })} dica="Recursos usados, número de encontros, pessoas ouvidas e referencial teórico (art. 11, § 4º)." />
      {frase && !c.procedimento.includes('questionário') && !c.procedimento.includes('questionários') && (
        <p className="nota">
          <button type="button" className="botao-link" onClick={() => muda({ procedimento: `${c.procedimento.trim()}\n\n${frase}`.trim() })}>
            Incluir as escalas aplicadas no procedimento
          </button>
        </p>
      )}
      <Texto rotulo="Análise" valor={c.analise} aoMudar={(v) => muda({ analise: v })} minimo={5} dica="Descritiva e fundamentada, só o necessário para responder à demanda (art. 11, § 5º)." />
      <Texto rotulo="Conclusão" valor={c.conclusao} aoMudar={(v) => muda({ conclusao: v })} minimo={3} />
      <div className="linha">
        <Campo rotulo="Validade do conteúdo" dica="Vai no último parágrafo (art. 17).">
          <input value={c.validade ?? ''} onChange={(e) => muda({ validade: e.target.value })} />
        </Campo>
        <label className="opcao opcao-doc">
          <input type="checkbox" checked={c.notaFinal} onChange={(e) => muda({ notaFinal: e.target.checked })} /> Nota de sigilo e uso no fim (art. 11, § 6º)
        </label>
      </div>
      <p className="txt-fraco nota">O relatório é entregue em entrevista devolutiva (art. 18). Depois, registre a entrega na lista de documentos emitidos (art. 16).</p>
    </Moldura>
  )
}

// ---------------------------------------------------------------- Contrato

function EditorContrato(props: PropsModelo) {
  const { ctx, sessoes } = props
  const [{ c, editadas }, guardar, recuperado] = useEstadoComRascunho<{ c: CamposContrato; editadas: Secoes | null }>(
    chaveRascunho('documento', props.pacienteId, props.modelo),
    () => ({ c: camposContratoIniciais(sessoes), editadas: null }),
  )
  const setEditadas = (novas: Secoes | null) => guardar({ c, editadas: novas })
  const muda = (parte: Partial<CamposContrato>) => guardar({ c: { ...c, ...parte }, editadas })
  const geradas = secoesContrato(c)
  const doc = gerarDeTextos(MODELOS.contrato.titulo, ctx, editadas ?? geradas, c.responsavel)
  const avisos: Aviso[] = []
  if (!editadas && !c.valor.trim()) avisos.push({ texto: 'Falta o valor da sessão.' })
  if (!editadas && c.modalidade !== 'presencial' && !c.localOuPlataforma.trim()) avisos.push({ texto: 'Falta a plataforma do atendimento online (Res. CFP 9/2024, art. 7º).' })
  const padrao = c.responsavel?.trim() || nomeNoDocumento(ctx.paciente)

  return (
    <Moldura props={props} doc={doc} finalidade="Contrato de prestação de serviços psicológicos" destinatarioPadrao={padrao} avisos={avisos} recuperado={recuperado}>
      <Campo rotulo="Responsável legal" dica="Só para menores de idade ou pessoas sob curatela.">
        <input value={c.responsavel ?? ''} onChange={(e) => muda({ responsavel: e.target.value })} />
      </Campo>
      <div className="linha">
        <Campo rotulo="Sessões">
          <input value={c.frequencia} onChange={(e) => muda({ frequencia: e.target.value })} />
        </Campo>
        <Campo rotulo="Duração (min)">
          <input type="number" inputMode="numeric" min={10} max={240} value={c.duracaoMin} onChange={(e) => muda({ duracaoMin: Number(e.target.value) || 0 })} />
        </Campo>
        <Campo rotulo="Modalidade">
          <select value={c.modalidade} onChange={(e) => muda({ modalidade: e.target.value as CamposContrato['modalidade'] })}>
            <option value="presencial">Presencial</option>
            <option value="online">Online</option>
            <option value="ambas">Presencial e online</option>
          </select>
        </Campo>
      </div>
      <Campo rotulo={c.modalidade === 'presencial' ? 'Endereço' : c.modalidade === 'online' ? 'Plataforma' : 'Endereço e plataforma'}>
        <input value={c.localOuPlataforma} placeholder={c.modalidade === 'presencial' ? 'Rua, número, sala' : 'Google Meet, Zoom, WhatsApp'} onChange={(e) => muda({ localOuPlataforma: e.target.value })} />
      </Campo>
      <div className="linha">
        <Campo rotulo="Valor da sessão">
          <input value={c.valor} inputMode="decimal" placeholder="R$ 200,00" onChange={(e) => muda({ valor: e.target.value })} />
        </Campo>
        <Campo rotulo="Aviso de falta (horas)">
          <input type="number" inputMode="numeric" min={0} max={168} value={c.avisoFaltaHoras} onChange={(e) => muda({ avisoFaltaHoras: Number(e.target.value) || 0 })} />
        </Campo>
      </div>
      <div className="linha">
        <Campo rotulo="Pagamento">
          <input value={c.pagamento} onChange={(e) => muda({ pagamento: e.target.value })} />
        </Campo>
        <Campo rotulo="Reajuste">
          <input value={c.reajuste} onChange={(e) => muda({ reajuste: e.target.value })} />
        </Campo>
      </div>
      <Texto rotulo="Férias" valor={c.ferias} aoMudar={(v) => muda({ ferias: v })} minimo={2} />
      <Texto rotulo="Contato entre as sessões" valor={c.contatoEntreSessoes} aoMudar={(v) => muda({ contatoEntreSessoes: v })} minimo={2} />
      <SecoesEditaveis geradas={geradas} editadas={editadas} setEditadas={setEditadas} />
    </Moldura>
  )
}

// ---------------------------------------------------------------- Termo de consentimento

function EditorTermo(props: PropsModelo) {
  const { ctx, sessoes, aplicacoes, nuvem } = props
  const [{ c, editadas }, guardar, recuperado] = useEstadoComRascunho<{ c: CamposTermo; editadas: Secoes | null }>(
    chaveRascunho('documento', props.pacienteId, props.modelo),
    () => ({ c: { sincronizacaoNuvem: nuvem, escalas: aplicacoes.length > 0, online: sessoes.some((s) => s.modalidade === 'online') }, editadas: null }),
  )
  const setEditadas = (novas: Secoes | null) => guardar({ c, editadas: novas })
  const muda = (parte: Partial<CamposTermo>) => guardar({ c: { ...c, ...parte }, editadas })
  const geradas = secoesTermo(ctx, c)
  const doc = gerarDeTextos(MODELOS.termo.titulo, ctx, editadas ?? geradas, c.responsavel)
  const padrao = c.responsavel?.trim() || nomeNoDocumento(ctx.paciente)

  return (
    <Moldura props={props} doc={doc} finalidade="Consentimento para o atendimento e o tratamento dos dados" destinatarioPadrao={padrao} avisos={[]} recuperado={recuperado}>
      <Campo rotulo="Responsável legal" dica="Só para menores de idade ou pessoas sob curatela.">
        <input value={c.responsavel ?? ''} onChange={(e) => muda({ responsavel: e.target.value })} />
      </Campo>
      <fieldset className="grupo-doc grupo-opcoes">
        <legend>O termo cita</legend>
        <label className="opcao">
          <input type="checkbox" checked={c.sincronizacaoNuvem} onChange={(e) => muda({ sincronizacaoNuvem: e.target.checked })} /> Sincronização pela nuvem (cópia cifrada, pode ficar fora do Brasil)
        </label>
        <label className="opcao">
          <input type="checkbox" checked={c.escalas} onChange={(e) => muda({ escalas: e.target.checked })} /> Questionários de acompanhamento (PHQ-9, GAD-7)
        </label>
        <label className="opcao">
          <input type="checkbox" checked={c.online} onChange={(e) => muda({ online: e.target.checked })} /> Atendimento online
        </label>
      </fieldset>
      <SecoesEditaveis geradas={geradas} editadas={editadas} setEditadas={setEditadas} />
    </Moldura>
  )
}
