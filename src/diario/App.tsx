// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { lerLinkConvite, type DadosConvite } from '../convite/link'
import { Aparelho, Diario } from './nucleo'
import { BoasVindas } from './telas/BoasVindas'
import { Historico } from './telas/Historico'
import { Hoje } from './telas/Hoje'
import { Pin } from './telas/Pin'
import { SemConvite } from './telas/SemConvite'
import { Sobre } from './telas/Sobre'

const aparelho = new Aparelho()

/** Tranca o diário com PIN se o app ficar escondido por mais de 5 minutos. */
const BLOQUEIO_MS = 5 * 60_000
const INTERVALO_ENVIO_MS = 2 * 60_000

/** Pega o convite do endereço (#/convite?...) e tira o segredo da barra de endereço e do histórico. */
function conviteDoEndereco(): DadosConvite | null {
  if (!window.location.hash.startsWith('#/convite')) return null
  const dados = lerLinkConvite(window.location.href)
  history.replaceState(null, '', window.location.pathname + window.location.search)
  return dados
}

function useRotaDiario(): string {
  const ler = () => window.location.hash.replace(/^#\/?/, '').split('?')[0] || 'hoje'
  const [rota, setRota] = useState(ler)
  useEffect(() => {
    const ouvir = () => setRota(ler())
    window.addEventListener('hashchange', ouvir)
    return () => window.removeEventListener('hashchange', ouvir)
  }, [])
  return rota
}

type Situacao = 'carregando' | 'sem-convite' | 'pede-pin' | 'aberto'

export default function App() {
  const [situacao, setSituacao] = useState<Situacao>('carregando')
  const [diario, setDiario] = useState<Diario | null>(null)
  // Lê o endereço uma vez só: conviteDoEndereco limpa o hash, então a checagem de link inválido vem junto.
  const [inicial] = useState(() => {
    const veioConvite = window.location.hash.startsWith('#/convite')
    const dados = conviteDoEndereco()
    return { dados, invalido: veioConvite && !dados }
  })
  const [convite, setConvite] = useState<DadosConvite | null>(inicial.dados)
  const linkInvalido = inicial.invalido

  const recarregar = useCallback(async () => {
    const s = await aparelho.situacao()
    if (s === 'aberto') setDiario(await aparelho.abrir())
    setSituacao(s)
  }, [])

  useEffect(() => {
    void recarregar()
    const ouvir = () => {
      const novo = conviteDoEndereco()
      if (novo) setConvite(novo)
    }
    window.addEventListener('hashchange', ouvir)
    return () => window.removeEventListener('hashchange', ouvir)
  }, [recarregar])

  // Bloqueio por tempo escondido (só com PIN).
  useEffect(() => {
    let escondidoEm: number | null = null
    const aoMudar = () => {
      if (document.visibilityState === 'hidden') escondidoEm = Date.now()
      else if (escondidoEm && Date.now() - escondidoEm > BLOQUEIO_MS) {
        void aparelho.situacao().then((s) => {
          if (s === 'pede-pin') {
            setDiario(null)
            setSituacao('pede-pin')
          }
        })
      }
    }
    document.addEventListener('visibilitychange', aoMudar)
    return () => document.removeEventListener('visibilitychange', aoMudar)
  }, [])

  if (situacao === 'carregando') return <p className="d-pagina d-fraco">Abrindo…</p>

  if (situacao === 'sem-convite') {
    if (convite) {
      return (
        <BoasVindas
          convite={convite}
          aparelho={aparelho}
          aoComecar={(d) => {
            setDiario(d)
            setConvite(null)
            setSituacao('aberto')
            window.location.hash = '#/hoje'
            void d.enviar().catch(() => undefined)
          }}
        />
      )
    }
    return <SemConvite linkInvalido={linkInvalido} aoLer={setConvite} />
  }

  if (situacao === 'pede-pin' || !diario) {
    return (
      <Pin
        aparelho={aparelho}
        aoAbrir={(d) => {
          setDiario(d)
          setSituacao('aberto')
        }}
        aoApagar={() => {
          setDiario(null)
          setSituacao('sem-convite')
        }}
      />
    )
  }

  return (
    <Painel
      diario={diario}
      conviteNovo={convite}
      aoDescartarConvite={() => setConvite(null)}
      aoSair={() => {
        setDiario(null)
        setSituacao('sem-convite')
      }}
    />
  )
}

function Painel({ diario, conviteNovo, aoDescartarConvite, aoSair }: { diario: Diario; conviteNovo: DadosConvite | null; aoDescartarConvite: () => void; aoSair: () => void }) {
  const rota = useRotaDiario()
  useSyncExternalStore(
    (f) => diario.inscrever(f),
    () => diario.instantaneo(),
  )

  // Envia ao abrir, ao voltar a internet e de tempos em tempos enquanto houver fila.
  useEffect(() => {
    const tentar = () => void diario.enviar().catch(() => undefined)
    tentar()
    const timer = setInterval(async () => {
      if (document.visibilityState === 'visible' && (await diario.pendentes()) > 0) tentar()
    }, INTERVALO_ENVIO_MS)
    window.addEventListener('online', tentar)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', tentar)
    }
  }, [diario])

  const [secao, param] = rota.split('/')
  // Cada tela começa do alto, onde ficam os avisos. Antes dos efeitos das telas, que podem rolar até um trecho.
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [secao])
  let conteudo
  if (secao === 'historico') conteudo = <Historico diario={diario} />
  else if (secao === 'sobre') conteudo = <Sobre diario={diario} foco={param} conviteNovo={conviteNovo} aoDescartarConvite={aoDescartarConvite} aoSair={aoSair} />
  else conteudo = <Hoje diario={diario} diaInicial={secao === 'dia' ? param : undefined} />

  const atual = secao === 'historico' ? 'historico' : secao === 'sobre' ? 'sobre' : 'hoje'
  const link = (id: string, rotulo: string) => (
    <a href={`#/${id}`} aria-current={atual === id ? 'page' : undefined}>
      {rotulo}
    </a>
  )

  return (
    <>
      {conviteNovo && atual !== 'sobre' && (
        <div className="d-pagina" style={{ paddingBottom: 0 }}>
          <p className="d-aviso" role="status">
            Você abriu um convite novo. <a href="#/sobre">Veja em Privacidade</a> o que fazer com ele.
          </p>
        </div>
      )}
      {conteudo}
      <div className="d-rodape" id="rodape">
        {atual === 'hoje' && <div id="barra-salvar" />}
        <nav className="d-nav" aria-label="Seções do diário">
          {link('hoje', 'Registrar')}
          {link('historico', 'Histórico')}
          {link('sobre', 'Privacidade')}
        </nav>
      </div>
    </>
  )
}
