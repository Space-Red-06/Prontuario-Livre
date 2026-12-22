// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Documento } from '../../domain/relatorio'
import { useProfissional } from '../financeiro/dados'
import { SeusDados } from '../financeiro/SeusDados'
import { criarTransferencia } from '../../cofre/transferencia'
import { hojeLocal } from '../../domain/datas'
import { PRAZO_GUARDA } from '../../domain/guarda'
import { TIPOS_DA_PACIENTE, type Paciente, type DocumentoEmitido, type Registro } from '../../domain/tipos'
import {
  DESCRICAO_FINALIDADE,
  PARTES_POR_FINALIDADE,
  PARTES_SO_DA_PACIENTE,
  ROTULO_FINALIDADE,
  ROTULO_PARTE,
  montarRelatorio,
  type Finalidade,
  type Parte,
} from '../../domain/relatorio'
import { AvisoRascunho, Campo, Resultado, Secao, baixarArquivo } from '../comum'
import { useCofre, useRegistros, useVersaoCofre } from '../contexto'
import { nomeExibido } from '../Pacientes'
import { chaveRascunho, useEstadoComRascunho, useRascunho } from '../rascunho'
import { ir } from '../rotas'
import { DocumentoVisual, Impressao } from './Impressao'
import { imprimir, paginaHtml } from './imprimir'
import { sanitizarHtml } from './sanitizarHtml'
import './exportar.css'

const FINALIDADES = Object.keys(ROTULO_FINALIDADE) as Finalidade[]
const PARTES = Object.keys(ROTULO_PARTE) as Parte[]

const PLACEHOLDER_DESTINATARIO: Record<Finalidade, string> = {
  psiquiatra: 'Dra. Ana Souza, psiquiatra',
  profissional: 'Nome e especialidade',
  psicologo: 'Nome e CRP do novo psicólogo',
  paciente: 'Nome de quem pediu (a paciente ou responsável)',
  outro: 'Para quem vai',
}

const slugDe = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** Os botões aparecem antes e depois da prévia, que pode ter dezenas de telas: o resultado sai junto do que foi tocado. */
type Onde = 'antes' | 'depois' | 'transferencia'
type Aviso = { onde: Onde; texto: string; erro?: boolean }

interface TextosEncaminhar {
  finalidade: Finalidade
  partes: Parte[]
  destinatario: string
  motivo: string
  analise: string
  desde: string
  ate: string
}

/** O que entra e o que fica de fora da cópia para a paciente, antes de gerar. */
function NotaCopia({ restritos, parcial }: { restritos: number; parcial: boolean }) {
  return (
    <>
      <p className="nota">
        A paciente tem direito a acesso integral ao prontuário (Res. CFP 01/2009, art. 5º, II). A cópia leva a ficha, a evolução das sessões, as escalas, os registros diários e os documentos emitidos.
      </p>
      <p className="nota">
        <strong>Fica de fora:</strong> o registro restrito, que não faz parte do prontuário (art. 1º)
        {restritos > 0 && `, com ${restritos === 1 ? '1 anotação' : `${restritos} anotações`} desta paciente`}; os pagamentos; e as observações administrativas.
      </p>
      <p className="nota">Leia a prévia antes de entregar. O que não pode ser compartilhado com a paciente deve ficar no registro restrito, e não na evolução.</p>
      {parcial && <p className="encaminhar-aviso">Com partes desmarcadas ou um período escolhido, esta cópia não é integral. Diga isso à paciente.</p>}
    </>
  )
}

export function Encaminhar({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const cofre = useCofre()
  const profissional = useProfissional()
  const medicacoes = useRegistros('medicacao', pacienteId)
  const alergias = useRegistros('alergia', pacienteId)
  const alertas = useRegistros('alerta', pacienteId)
  const sessoes = useRegistros('sessao', pacienteId)
  const menstruacoes = useRegistros('menstruacao', pacienteId)
  const diario = useRegistros('diario', pacienteId)
  const documentos = useRegistros('documento', pacienteId)
  const escalas = useRegistros('escala', pacienteId)
  const restritos = useRegistros('restrito', pacienteId).length

  const [textos, guardarTextos, recuperado] = useEstadoComRascunho<TextosEncaminhar>(chaveRascunho('encaminhar', pacienteId), () => ({
    finalidade: 'psiquiatra',
    partes: PARTES_POR_FINALIDADE.psiquiatra,
    destinatario: '',
    motivo: '',
    analise: '',
    desde: '',
    ate: '',
  }))
  const { finalidade, partes, destinatario, motivo, analise, desde, ate } = textos
  const mudar = (parte: Partial<TextosEncaminhar>) => guardarTextos({ ...textos, ...parte })
  const [sigilo, setSigilo] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  // Depois da primeira correção na prévia, o documento fica congelado e as opções travam: refazer a prévia
  // (ou um render novo, como a sincronização chegando) apagaria o que foi escrito nela.
  const correcoes = useRascunho<{ doc: Documento; html: string }>(chaveRascunho('encaminhar', pacienteId, 'previa'))
  const [congelado, setCongelado] = useState<Documento | null>(correcoes.recuperado?.doc ?? null)
  const [versaoPrevia, setVersaoPrevia] = useState(0)
  const [htmlImpressao, setHtmlImpressao] = useState('')
  const previaRef = useRef<HTMLDivElement>(null)
  const { recuperado: corrigido } = correcoes
  useLayoutEffect(() => {
    const pagina = previaRef.current?.firstElementChild
    if (corrigido && pagina) pagina.innerHTML = sanitizarHtml(corrigido.html)
  }, [corrigido])
  // Imprimir, baixar e copiar o mesmo documento atualizam uma só cópia; mudar o conteúdo cria outra.
  const copiaRef = useRef<{ id: string; chave: string } | null>(null)

  const [senha, setSenha] = useState('')
  const [repetirSenha, setRepetirSenha] = useState('')
  const [erroSenha, setErroSenha] = useState<string | null>(null)

  const hoje = hojeLocal()
  const nome = nomeExibido(paciente)
  const slug = slugDe(nome)
  const liberado = finalidade === 'paciente' || sigilo

  const trocarFinalidade = (f: Finalidade) => mudar({ finalidade: f, partes: PARTES_POR_FINALIDADE[f] })

  const alternarParte = (p: Parte) => mudar({ partes: partes.includes(p) ? partes.filter((x) => x !== p) : [...partes, p] })

  // A prévia de um prontuário longo demora para montar: vem um instante depois da tecla, sem prender a digitação.
  // Até lá os botões esperam, para não sair um documento sem as últimas letras.
  const naPrevia = useDeferredValue(textos)
  const atrasada = naPrevia !== textos
  const versao = useVersaoCofre()
  const doc = useMemo(
    () =>
      montarRelatorio(
        {
          paciente,
          profissional,
          medicacoes: medicacoes.map((i) => i.dados),
          alergias: alergias.map((i) => i.dados),
          alertas: alertas.map((i) => i.dados),
          sessoes: sessoes.map((i) => i.dados),
          menstruacoes: menstruacoes.map((i) => i.dados),
          diario: diario.map((i) => i.dados),
          escalas: escalas.map((i) => i.dados),
          documentos: documentos.map((i) => i.dados),
        },
        {
          finalidade: naPrevia.finalidade,
          partes: naPrevia.partes,
          destinatario: naPrevia.destinatario.trim(),
          motivo: naPrevia.motivo.trim(),
          analise: naPrevia.analise,
          desde: naPrevia.desde || undefined,
          ate: naPrevia.ate || undefined,
        },
        hoje,
      ),
    // Os registros mudam só com a versão do cofre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [versao, naPrevia, hoje],
  )
  const chavePrevia = JSON.stringify(naPrevia)

  function aoCorrigir() {
    const pagina = previaRef.current?.firstElementChild
    const original = congelado ?? doc
    setCongelado(original)
    if (pagina) correcoes.anotar(() => ({ doc: original, html: pagina.innerHTML }))
  }

  function recomecar() {
    if (!confirm('Recomeçar o texto? As correções feitas na prévia serão perdidas.')) return
    setCongelado(null)
    correcoes.descartar()
    setVersaoPrevia((v) => v + 1)
  }

  async function registrarCopia(texto: string, onde: Onde) {
    const registro: DocumentoEmitido = {
      tipo: 'documento',
      pacienteId,
      data: hojeLocal(),
      titulo: (congelado ?? doc).titulo,
      finalidade: ROTULO_FINALIDADE[finalidade] + (motivo.trim() ? ': ' + motivo.trim() : ''),
      destinatario: destinatario.trim(),
      texto,
      modelo: finalidade === 'paciente' ? 'relatorio' : 'encaminhamento',
    }
    const anterior = copiaRef.current?.chave === chavePrevia ? copiaRef.current.id : undefined
    copiaRef.current = { id: await cofre.salvar(registro, anterior), chave: chavePrevia }
    setAviso({ onde, texto: 'Cópia guardada na Ficha, em Documentos.' })
  }

  function imprimirPrevia(onde: Onde) {
    // A prévia é editável e aceita texto colado: limpa antes de reaproveitar o HTML.
    const html = sanitizarHtml(previaRef.current?.innerHTML ?? '')
    const texto = previaRef.current?.innerText ?? ''
    setHtmlImpressao(html)
    setTimeout(() => imprimir(`${doc.titulo} - ${nome}`), 0)
    void registrarCopia(texto, onde)
  }

  async function baixarHtml(onde: Onde) {
    const html = sanitizarHtml(previaRef.current?.innerHTML ?? '')
    const texto = previaRef.current?.innerText ?? ''
    if (!(await baixarArquivo(`${slug}-${hoje}.html`, paginaHtml(doc.titulo, html), 'text/html;charset=utf-8'))) return
    await registrarCopia(texto, onde)
  }

  async function copiarTexto(onde: Onde) {
    const texto = previaRef.current?.innerText ?? ''
    try {
      await navigator.clipboard.writeText(texto)
    } catch {
      setAviso({ onde, texto: 'Não foi possível copiar. Selecione o texto da prévia e copie.', erro: true })
      return
    }
    await registrarCopia(texto, onde)
    setAviso({ onde, texto: 'Texto copiado. Cópia guardada na Ficha, em Documentos.' })
  }

  async function baixarTransferencia() {
    if (senha.length < 8) {
      setErroSenha('A senha precisa ter pelo menos 8 caracteres.')
      return
    }
    if (senha !== repetirSenha) {
      setErroSenha('As senhas são diferentes. Digite a mesma senha nos dois campos.')
      return
    }
    setErroSenha(null)
    // criarTransferencia deixa só os tipos que podem sair (VAI_NA_TRANSFERENCIA).
    const registros = TIPOS_DA_PACIENTE.flatMap((t) =>
      cofre
        .listar(t)
        .filter((i) => 'pacienteId' in i.dados && i.dados.pacienteId === pacienteId)
        .map((i) => i.dados as Registro),
    )
    const json = await criarTransferencia({ paciente, registros }, senha)
    // Sem o nome da paciente: o arquivo é cifrado, mas o nome dele aparece no e-mail e na nuvem.
    if (!(await baixarArquivo(`transferencia-${hoje}.prontuario`, json, 'application/json'))) return
    const registro: DocumentoEmitido = {
      tipo: 'documento',
      pacienteId,
      data: hojeLocal(),
      titulo: 'Transferência do prontuário (arquivo cifrado)',
      finalidade: ROTULO_FINALIDADE.psicologo,
      destinatario: destinatario.trim(),
      texto: `Arquivo cifrado com ${registros.length} registros.`,
      modelo: 'outro',
    }
    await cofre.salvar(registro)
    setSenha('')
    setRepetirSenha('')
    setAviso({ onde: 'transferencia', texto: 'Arquivo gerado.' })
  }

  const resultado = (onde: Onde) => aviso?.onde === onde && <Resultado texto={aviso.texto} erro={aviso.erro} vez={aviso} />
  const botoes = (onde: Onde) => (
    <>
      <div className="acoes encaminhar-acoes" role="group" aria-label="Gerar o documento">
        <button type="button" className="botao" disabled={!liberado || atrasada} onClick={() => imprimirPrevia(onde)}>
          Imprimir ou salvar PDF
        </button>
        <button type="button" className="botao-secundario" disabled={!liberado || atrasada} onClick={() => void baixarHtml(onde)}>
          Baixar arquivo (.html)
        </button>
        <button type="button" className="botao-secundario" disabled={!liberado || atrasada} onClick={() => void copiarTexto(onde)}>
          Copiar texto
        </button>
      </div>
      {resultado(onde)}
    </>
  )

  return (
    <section className="encaminhar">
      <header className="encaminhar-topo">
        <h2>Encaminhar ou exportar</h2>
      </header>

      {(recuperado || corrigido) && <AvisoRascunho />}
      {congelado && (
        <div className="encaminhar-aviso encaminhar-travado" role="status">
          <p>Você corrigiu o texto da prévia, então as opções ficam travadas para não apagar as correções.</p>
          <button type="button" className="botao-secundario" onClick={recomecar}>
            Recomeçar o texto
          </button>
        </div>
      )}
      <fieldset className="campos-encaminhar" disabled={congelado !== null}>
        <Secao titulo="Para quem">
          <div className="opcoes-finalidade" role="radiogroup" aria-label="Para quem">
            {FINALIDADES.map((f) => (
              <label key={f} className={finalidade === f ? 'opcao-finalidade selecionada' : 'opcao-finalidade'}>
                <input type="radio" name="finalidade" value={f} checked={finalidade === f} onChange={() => trocarFinalidade(f)} />
                <span className="opcao-finalidade-titulo">{ROTULO_FINALIDADE[f]}</span>
                <span className="txt-fraco">{DESCRICAO_FINALIDADE[f]}</span>
              </label>
            ))}
          </div>
        </Secao>

        <Secao titulo="Dados do documento">
          <div className="form-documento">
            <Campo rotulo="Destinatário">
              <input value={destinatario} placeholder={PLACEHOLDER_DESTINATARIO[finalidade]} onChange={(e) => mudar({ destinatario: e.target.value })} />
            </Campo>
            <Campo rotulo={finalidade === 'paciente' ? 'Finalidade (opcional)' : 'Motivo do encaminhamento'}>
              <textarea rows={2} value={motivo} onChange={(e) => mudar({ motivo: e.target.value })} />
            </Campo>
            <Campo
              rotulo="Análise e síntese do caso"
              dica="Escreva com suas palavras o que o destinatário precisa saber, só o necessário para a finalidade (Código de Ética, arts. 6º e 12)."
            >
              <textarea rows={6} value={analise} onChange={(e) => mudar({ analise: e.target.value })} />
            </Campo>
            <div className="linha">
              <Campo rotulo="Período de" dica="Em branco: todo o acompanhamento">
                <input type="date" value={desde} onChange={(e) => mudar({ desde: e.target.value })} />
              </Campo>
              <Campo rotulo="até">
                <input type="date" value={ate} onChange={(e) => mudar({ ate: e.target.value })} />
              </Campo>
            </div>
          </div>
        </Secao>

        <Secao titulo="O que incluir">
          {finalidade === 'paciente' && <NotaCopia restritos={restritos} parcial={PARTES_POR_FINALIDADE.paciente.some((p) => !partes.includes(p)) || desde !== '' || ate !== ''} />}
          {PARTES.filter((p) => finalidade === 'paciente' || !PARTES_SO_DA_PACIENTE.includes(p)).map((p) => (
            <label key={p} className="opcao">
              <input type="checkbox" checked={partes.includes(p)} onChange={() => alternarParte(p)} />
              {ROTULO_PARTE[p]}
            </label>
          ))}
          {finalidade !== 'paciente' && <p className="nota txt-fraco">Registro restrito e pagamentos nunca entram.</p>}
          {partes.includes('evolucao') && finalidade !== 'psicologo' && finalidade !== 'paciente' && (
            <p className="encaminhar-aviso">A evolução completa raramente é necessária fora da troca de psicólogo. Prefira a síntese.</p>
          )}
        </Secao>
      </fieldset>

      {(!profissional?.nome || !profissional?.crp) && (
        <Secao titulo="Seus dados">
          <p className="encaminhar-aviso">Nome e CRP vão na identificação e na assinatura.</p>
          <SeusDados />
        </Secao>
      )}

      {finalidade !== 'paciente' && (
        <Secao titulo="Sigilo">
          <label className="opcao">
            <input type="checkbox" checked={sigilo} onChange={(e) => setSigilo(e.target.checked)} required />
            A paciente autorizou este compartilhamento, e o documento traz só o necessário para a finalidade.
          </label>
          <p className="nota txt-fraco">LGPD, art. 11, e Código de Ética, arts. 6º, 9º e 12. Sem autorização, compartilhar só cabe nas exceções do art. 10.</p>
        </Secao>
      )}

      <Secao titulo="Prévia">
        <p className="nota txt-fraco">Você pode corrigir o texto direto na prévia. Depois da primeira correção, as opções acima ficam travadas.</p>
        <p className="nota txt-fraco">O PDF, o arquivo e o texto copiado saem sem cifra: guarde e envie como prontuário.</p>
        {botoes('antes')}
        <div ref={previaRef} key={`${chavePrevia}:${versaoPrevia}`} onInput={aoCorrigir}>
          <DocumentoVisual doc={congelado ?? doc} editavel nivel={3} />
        </div>
        {botoes('depois')}
        {htmlImpressao && (
          <Impressao>
            <div dangerouslySetInnerHTML={{ __html: htmlImpressao }} />
          </Impressao>
        )}
      </Secao>

      {finalidade === 'psicologo' && (
        <Secao titulo="Arquivo para outro psicólogo que usa o Prontuário Livre">
          <p>
            O arquivo leva ficha, medicações, alergias, observações, sessões, ciclo, registros diários e documentos, cifrado com uma senha. Não leva registro restrito
            nem pagamentos. Mande a senha por outro canal (por exemplo, por telefone).
          </p>
          <div className="linha">
            <Campo rotulo="Senha" dica="Pelo menos 8 caracteres">
              <input type="password" value={senha} autoComplete="new-password" minLength={8} onChange={(e) => setSenha(e.target.value)} />
            </Campo>
            <Campo rotulo="Repita a senha">
              <input type="password" value={repetirSenha} autoComplete="new-password" onChange={(e) => setRepetirSenha(e.target.value)} />
            </Campo>
          </div>
          {erroSenha && <p className="erro">{erroSenha}</p>}
          <div className="acoes encaminhar-acoes">
            <button type="button" className="botao" disabled={!sigilo} onClick={() => void baixarTransferencia()}>
              Baixar arquivo de transferência
            </button>
          </div>
          {resultado('transferencia')}
          <p className="nota txt-fraco">Depois da transferência, continue guardando o seu prontuário por {PRAZO_GUARDA}.</p>
        </Secao>
      )}

      <Secao titulo="Documentos emitidos">
        <p className="nota">
          {documentos.length === 0 ? 'Nenhum documento emitido ainda.' : documentos.length === 1 ? '1 documento emitido.' : `${documentos.length} documentos emitidos.`} As cópias ficam na
          Ficha, com as declarações, os relatórios, o contrato e o termo.{' '}
          <button type="button" className="botao-link" onClick={() => ir(`/paciente/${pacienteId}/ficha?foco=documentos&t=${Date.now()}`)}>
            Ver documentos na Ficha
          </button>
        </p>
      </Secao>
    </section>
  )
}
