// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useContext, useEffect, useRef, useState } from 'react'
import { formatarDia, hojeLocal } from '../../domain/datas'
import { documentoEmTextoSimples, faltasNoPerfil, MODELOS, nomeArquivoDocumento, type DadosProfissional, type ModeloCFP } from '../../domain/documentos'
import type { DocumentoEmitido, Paciente } from '../../domain/tipos'
import { Resultado, Secao, Vazio } from '../comum'
import { useCofre, useRegistros } from '../contexto'
import { useRota } from '../rotas'
import { SyncContexto } from '../sincronizacaoAuto'
import { EditorDocumento, type Emissao } from './EditorDocumento'
import { DocumentoVisual } from '../exportar/Impressao'
import { useProfissional } from '../financeiro/dados'
import { chaveRascunho, detalheComRascunho } from '../rascunho'
import { PaginaTexto, useImpressao } from './impressao'
import { PerfilProfissional } from './PerfilProfissional'
import './documentos.css'

const ORDEM: ModeloCFP[] = ['declaracao', 'relatorio', 'contrato', 'termo']
const COM_ACEITE = new Set<DocumentoEmitido['modelo']>(['contrato', 'termo'])
const EMITIDOS_VISIVEIS = 5

/** Documentos CFP na Ficha: seus dados, os quatro modelos, a emissão e a cópia de tudo que foi emitido. */
export function Documentos({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const cofre = useCofre()
  const hoje = hojeLocal()
  const profissional = useProfissional()
  const sessoes = useRegistros('sessao', pacienteId).map((i) => i.dados)
  const aplicacoes = useRegistros('escala', pacienteId).map((i) => i.dados)
  const emitidos = useRegistros('documento', pacienteId).sort((a, b) => (a.dados.data < b.dados.data ? 1 : a.dados.data > b.dados.data ? -1 : 0))
  const nuvem = !!useContext(SyncContexto)?.relay
  // Com um documento pela metade recuperado de um bloqueio, o editor já abre.
  const [modelo, setModelo] = useState<ModeloCFP | null>(() => (detalheComRascunho(cofre, 'documento', pacienteId)?.split('|')[0] as ModeloCFP | undefined) ?? null)
  const [editarPerfil, setEditarPerfil] = useState(() => cofre.rascunho(chaveRascunho('seus-dados')) !== undefined)
  const { area, imprimirDoc } = useImpressao()
  const [aviso, setAviso] = useState<string | null>(null)
  const [verTodos, setVerTodos] = useState(false)

  const dados: DadosProfissional = { nome: profissional?.nome ?? '', crp: profissional?.crp, cidade: profissional?.cidade, contato: profissional?.contato, titulo: profissional?.titulo }
  const faltasCarimbo = faltasNoPerfil(profissional).filter((f) => f !== 'a cidade')

  const abrirPerfil = () => {
    setEditarPerfil(true)
    requestAnimationFrame(() => document.getElementById('perfil-profissional')?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }

  const emitir = async (e: Emissao) => {
    const registro: DocumentoEmitido = {
      tipo: 'documento',
      pacienteId,
      data: e.data,
      titulo: e.doc.titulo,
      finalidade: e.finalidade,
      destinatario: e.destinatario,
      texto: documentoEmTextoSimples(e.doc),
      modelo: e.modelo,
    }
    await cofre.salvar(registro)
    setModelo(null)
    setAviso(`Cópia arquivada no prontuário: ${e.doc.titulo.toLowerCase()} de ${formatarDia(e.data)}, para ${e.destinatario}.`)
    if (e.imprimir) imprimirDoc(nomeArquivoDocumento(e.doc.titulo, paciente, e.data), <DocumentoVisual doc={e.doc} />)
  }

  // Vindo do Encaminhar ("Ver documentos na Ficha"): rola até aqui.
  const { params } = useRota()
  const raiz = useRef<HTMLDivElement>(null)
  const foco = params.get('foco') === 'documentos' ? params.get('t') : null
  useEffect(() => {
    if (foco) raiz.current?.scrollIntoView({ block: 'start' })
  }, [foco])

  const visiveis = verTodos ? emitidos : emitidos.slice(0, EMITIDOS_VISIVEIS)

  return (
    <div ref={raiz} id="documentos-paciente" className="ancora-documentos">
    <Secao titulo="Documentos">
      <PerfilProfissional profissional={profissional} abrir={editarPerfil} aoFechar={setEditarPerfil} />

      {aviso && (
        <div className="aviso-doc-salvo">
          <Resultado texto={aviso} />
        </div>
      )}

      {modelo ? (
        <EditorDocumento
          key={modelo}
          modelo={modelo}
          pacienteId={pacienteId}
          paciente={paciente}
          profissional={dados}
          faltasCarimbo={faltasCarimbo}
          sessoes={sessoes}
          aplicacoes={aplicacoes}
          nuvem={nuvem}
          hoje={hoje}
          aoEmitir={emitir}
          aoCancelar={() => setModelo(null)}
          aoAbrirPerfil={abrirPerfil}
        />
      ) : (
        <div className="modelos-doc" role="group" aria-label="Escrever documento">
          {ORDEM.map((m) => (
            <button
              key={m}
              type="button"
              className="modelo-doc"
              onClick={() => {
                setAviso(null)
                setModelo(m)
              }}
            >
              <span className="modelo-doc-titulo">{MODELOS[m].titulo}</span>
              <span className="modelo-doc-descricao">{MODELOS[m].descricao}</span>
              <span className="modelo-doc-norma">{MODELOS[m].norma}</span>
            </button>
          ))}
        </div>
      )}

      <h3 className="titulo-emitidos">Emitidos{emitidos.length > 0 && <span className="txt-fraco"> · {emitidos.length}</span>}</h3>
      {emitidos.length === 0 ? (
        <Vazio>Nenhum documento emitido ainda. A cópia de cada um fica aqui, com data, finalidade e destinatário.</Vazio>
      ) : (
        <ul className="lista-emitidos">
          {visiveis.map(({ id, dados: d }) => (
            <li key={id} className="emitido">
              <div className="emitido-topo">
                <strong>{d.titulo}</strong>
                <span className="txt-fraco">
                  {formatarDia(d.data)} · para {d.destinatario}
                </span>
              </div>
              <p className="emitido-finalidade txt-fraco">{d.finalidade}</p>
              <div className="emitido-selos">
                {d.entregueEm && <span className="selo">Entregue em {formatarDia(d.entregueEm)}</span>}
                {d.aceiteEm && <span className="selo">Aceite em {formatarDia(d.aceiteEm)}</span>}
              </div>
              <details className="emitido-detalhes">
                <summary>Ver cópia e ações</summary>
                <pre className="doc-texto doc-texto-tela">{d.texto}</pre>
                <div className="acoes-emitido">
                  <button type="button" className="botao-secundario" onClick={() => imprimirDoc(nomeArquivoDocumento(d.titulo, paciente, d.data), <PaginaTexto texto={d.texto} />)}>
                    Imprimir cópia
                  </button>
                  {!d.entregueEm ? (
                    <button type="button" className="botao-secundario" onClick={() => cofre.salvar({ ...d, entregueEm: hoje }, id)}>
                      Registrar entrega hoje
                    </button>
                  ) : (
                    <button type="button" className="botao-link" onClick={() => cofre.salvar({ ...d, entregueEm: undefined }, id)}>
                      Desfazer entrega
                    </button>
                  )}
                  {COM_ACEITE.has(d.modelo) &&
                    (!d.aceiteEm ? (
                      <button type="button" className="botao-secundario" onClick={() => cofre.salvar({ ...d, aceiteEm: hoje }, id)}>
                        Registrar aceite hoje
                      </button>
                    ) : (
                      <button type="button" className="botao-link" onClick={() => cofre.salvar({ ...d, aceiteEm: undefined }, id)}>
                        Desfazer aceite
                      </button>
                    ))}
                  <button
                    type="button"
                    className="botao-link botao-link-perigo"
                    onClick={() => confirm(`Excluir a cópia de "${d.titulo}" de ${formatarDia(d.data)}? O prontuário deve guardar os documentos emitidos.`) && cofre.excluir(id)}
                  >
                    Excluir documento
                  </button>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {emitidos.length > EMITIDOS_VISIVEIS && (
        <button type="button" className="botao-link ver-todos-doc" onClick={() => setVerTodos((v) => !v)}>
          {verTodos ? 'Mostrar só os recentes' : `Ver todos os ${emitidos.length} documentos`}
        </button>
      )}
      <p className="txt-fraco nota">
        Cópia guardada como pede a Res. CFP 01/2009. Ao imprimir, as páginas saem numeradas, com campo de rubrica (Res. CFP 06/2019, art. 5º, § 8º).
      </p>

      {area}
    </Secao>
    </div>
  )
}
