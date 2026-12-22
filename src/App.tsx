// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import { ArmazenamentoIndexedDB } from './cofre/armazenamento'
import { Cofre } from './cofre/cofre'
import { CofreContexto } from './ui/contexto'
import { Agenda } from './ui/agenda/Agenda'
import { NavegacaoPrincipal } from './ui/NavegacaoPrincipal'
import { secaoAtual, useSemRegistro } from './ui/navegacao'
import { ListaLateral } from './ui/ListaLateral'
import { guardarAbertos } from './ui/rascunho'
import { irComAviso, irGuardando, temTextoNaoSalvo } from './ui/textoNaoSalvo'
import { atualizarAgora, tentarAtualizar, useAtualizacaoPendente } from './ui/atualizacao'
import { useBloqueioAutomatico } from './ui/bloqueioAuto'
import { Entrada } from './ui/Entrada'
import { Pacientes } from './ui/Pacientes'
import { PacienteDetalhe } from './ui/PacienteDetalhe'
import { Sincronizacao } from './ui/Sincronizacao'
import { PaginaChaveNova } from './ui/TrocaDeChave'
import { useDiariosAuto } from './ui/diariosAuto'
import { Sobre, URL_CODIGO } from './ui/Sobre'
import { Aparencia } from './ui/Aparencia'
import { PaginaFinanceiro } from './ui/financeiro/PaginaFinanceiro'
import { Importar } from './ui/importar/Importar'
import { useLinkDePareamento } from './ui/linkPareamento'
import { ir, useRota } from './ui/rotas'
import { SyncContexto, useSincronizacaoAuto } from './ui/sincronizacaoAuto'
import './ui/modulos.css'

const arm = new ArmazenamentoIndexedDB()

async function pedirArmazenamentoPersistente() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    /* navegador sem suporte */
  }
}

export default function App() {
  const rotaAberta = useRota()
  const [cofre, setCofre] = useState<Cofre | null>(null)
  const [existe, setExiste] = useState<boolean | null>(null)

  useEffect(() => {
    void Cofre.existe(arm).then(setExiste)
  }, [])

  // Tranca depois de 10 minutos sem toque nem tecla, ou 10 minutos escondido (ui/bloqueioAuto.ts).
  // Com texto não salvo tranca do mesmo jeito: ele fica num rascunho cifrado (ui/rascunho.ts).
  const bloquear = () => {
    cofre?.fechar()
    setCofre(null)
  }
  useBloqueioAutomatico(cofre !== null, bloquear)

  // Cofre trancado é a hora de entrar uma versão nova que estava esperando (ui/atualizacao.ts).
  useEffect(() => {
    if (cofre || existe === null) return
    const t = setTimeout(() => tentarAtualizar(), 0)
    return () => clearTimeout(t)
  }, [cofre, existe])

  if (existe === null) return <div className="carregando">Abrindo…</div>

  if (!cofre) {
    // Aparência abre também antes do desbloqueio: quem precisa de texto maior ou mais contraste ajusta antes de digitar a senha.
    if (rotaAberta.partes[0] === 'aparencia')
      return (
        <main className="conteudo">
          <Aparencia />
        </main>
      )
    return (
      <>
      <Entrada
        arm={arm}
        existe={existe}
        aoAbrir={(c) => {
          // A tela de entrada pode estar rolada até o botão; a próxima começa do topo.
          window.scrollTo(0, 0)
          setCofre(c)
          setExiste(true)
          void pedirArmazenamentoPersistente()
        }}
        aoApagar={() => setExiste(false)}
      />
      <p className="rodape-entrada">
        <button type="button" className="botao-link" onClick={() => ir('/aparencia')}>
          Aparência e acessibilidade
        </button>
      </p>
      </>
    )
  }

  return (
    <CofreContexto.Provider value={cofre}>
      <Painel cofre={cofre} aoBloquear={bloquear} />
    </CofreContexto.Provider>
  )
}

function Painel({ cofre, aoBloquear }: { cofre: Cofre; aoBloquear: () => void }) {
  const rota = useRota()
  const topoRef = useRef<HTMLElement>(null)
  // As abas fixas ficam logo abaixo do topo, qualquer que seja a altura dele (texto ampliado, quebra de linha).
  useEffect(() => {
    const el = topoRef.current
    if (!el) return
    // Topo solto (celular deitado, DESIGN.md 4): nada fica fixo embaixo dele, então a altura que conta é 0.
    const ajustar = () =>
      document.documentElement.style.setProperty('--altura-topo', getComputedStyle(el).position === 'static' ? '0px' : `${el.offsetHeight}px`)
    ajustar()
    const observador = new ResizeObserver(ajustar)
    observador.observe(el)
    window.addEventListener('resize', ajustar)
    return () => {
      observador.disconnect()
      window.removeEventListener('resize', ajustar)
    }
  }, [])
  const sync = useSincronizacaoAuto(cofre)
  useDiariosAuto(cofre)
  // Com o cofre aberto, o link de pareamento só serve depois de uma troca de chave. A chave dele sai da barra de endereço.
  const linkRecebido = useLinkDePareamento()
  const [secao, id, aba] = rota.partes
  const semRegistro = useSemRegistro()
  const atualizacaoPendente = useAtualizacaoPendente()

  let conteudo
  if (secao === 'paciente' && id) conteudo = <PacienteDetalhe key={id} id={id} aba={aba} />
  else if (secao === 'agenda') conteudo = <Agenda />
  else if (secao === 'sincronizacao') conteudo = <Sincronizacao />
  else if (secao === 'financeiro') conteudo = <PaginaFinanceiro />
  else if (secao === 'importar') conteudo = <Importar key={rota.params.get('t') ?? 'inicial'} />
  else if (secao === 'sobre') conteudo = <Sobre />
  else if (secao === 'aparencia') conteudo = <Aparencia />
  else if (secao === 'parear') conteudo = <PaginaChaveNova link={linkRecebido?.link} />
  else conteudo = <Pacientes />

  const rotuloSync = !sync.relay ? 'Sem sincronização' : sync.chaveRecusada ? 'Ler QR novo' : sync.rodando ? 'Sincronizando…' : sync.erro ? 'Erro ao sincronizar' : 'Sincronizado'
  const rotuloSyncCurto = !sync.relay ? 'Local' : sync.chaveRecusada ? 'QR novo' : sync.rodando ? 'Sincronizando…' : sync.erro ? 'Erro' : 'Sincronizado'

  return (
    <SyncContexto.Provider value={sync}>
      <header className="topo" ref={topoRef}>
        <button type="button" className="marca" onClick={() => irComAviso('/')} aria-label="Prontuário Livre">
          Prontuário<span className="marca-extra"> Livre</span>
        </button>
        <div className="topo-nav">
          <NavegacaoPrincipal local="topo" secao={secaoAtual(secao)} semRegistro={semRegistro} />
          <button
            type="button"
            className={`indicador-sync ${sync.erro || sync.chaveRecusada ? 'com-erro' : sync.relay && !sync.rodando ? 'sincronizado' : ''}`}
            onClick={() => secao !== 'sincronizacao' && irGuardando('/sincronizacao')}
            title={sync.erro ?? undefined}
            aria-label={rotuloSync}
          >
            <span className="ponto-sync" aria-hidden="true" />
            <span className="texto-sync">
              <span className="rotulo-sync-longo">{rotuloSync}</span>
              <span className="rotulo-sync-curto">{rotuloSyncCurto}</span>
            </span>
          </button>
          <button
            type="button"
            className="botao-secundario"
            onClick={() => (guardarAbertos() || !temTextoNaoSalvo() || confirm('Há texto não salvo nesta tela. Se você bloquear, ele é apagado. Bloquear mesmo assim?')) && aoBloquear()}
            aria-label="Bloquear"
          >
            <svg className="icone-cadeado" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M7 10V7a5 5 0 0 1 10 0v3h1.5v11h-13V10H7Zm2 0h6V7a3 3 0 0 0-6 0v3Z" />
            </svg>
            <span className="texto-bloquear">Bloquear</span>
          </button>
        </div>
      </header>
      {atualizacaoPendente && (
        <p className="aviso-atualizacao" role="status">
          Versão nova do app pronta. Ela entra quando você bloquear ou sair do app.{' '}
          <button type="button" className="botao-link" onClick={atualizarAgora}>
            Atualizar agora
          </button>{' '}
          <span className="txt-fraco">(pede a senha de novo)</span>
        </p>
      )}
      {secao === 'paciente' && id ? (
        <div className="com-lateral">
          <ListaLateral atual={id} />
          <main className="conteudo">{conteudo}</main>
        </div>
      ) : (
        <main className="conteudo">{conteudo}</main>
      )}
      <footer className="rodape-app">
        <button type="button" className="botao-link" onClick={() => irComAviso('/aparencia')}>
          Aparência e acessibilidade
        </button>
        <span aria-hidden="true"> · </span>
        <button type="button" className="botao-link" onClick={() => irComAviso('/sobre')}>
          Sobre o Prontuário Livre
        </button>
        <span aria-hidden="true"> · </span>
        <span>Software livre (AGPLv3), sem garantia</span>
        <span aria-hidden="true"> · </span>
        <a href={URL_CODIGO} target="_blank" rel="noopener noreferrer">
          Código-fonte
        </a>
      </footer>
      <NavegacaoPrincipal local="inferior" secao={secaoAtual(secao)} semRegistro={semRegistro} />
    </SyncContexto.Provider>
  )
}
