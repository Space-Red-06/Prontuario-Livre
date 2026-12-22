// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useState } from 'react'
import { QrNaoServe } from '../cofre/cofre'
import { SenhaIncorreta } from '../cofre/cripto'
import { lerLinkPareamento } from '../sync/pareamento'
import { adotarChave, trocarChaveDoCofre } from '../sync/trocaDeChave'
import { Campo, Resultado, Secao } from './comum'
import { useCofre } from './contexto'
import { LeitorQR } from './LeitorQR'
import { ir } from './rotas'
import { useSync } from './sincronizacaoAuto'

export interface ResultadoDaTroca {
  texto: string
  tipo: 'ok' | 'aviso' | 'erro'
}

const deErro = (e: unknown): ResultadoDaTroca => ({ tipo: 'erro', texto: e instanceof SenhaIncorreta ? 'Senha incorreta.' : e instanceof Error ? e.message : String(e) })

export function Mensagem({ r }: { r: ResultadoDaTroca | null }) {
  return r && <Resultado texto={r.texto} erro={r.tipo === 'erro'} aviso={r.tipo === 'aviso'} vez={r} />
}

/** Troca a chave do cofre a partir deste aparelho, com o que vai acontecer dito antes. */
export function TirarAparelho() {
  const cofre = useCofre()
  const sync = useSync()
  const [aberto, setAberto] = useState(false)
  const [trocando, setTrocando] = useState(false)
  const [resultado, setResultado] = useState<ResultadoDaTroca | null>(null)
  const comDiario = cofre.listar('convite').some((c) => c.dados.status === 'ativo')

  return (
    <Secao titulo="Tirar o acesso de um aparelho perdido">
      <p className="txt-fraco nota">
        Perdeu ou vendeu um aparelho que tinha o cofre? Troque a chave aqui, num aparelho que está com você. O outro para de receber e de mandar dados.
      </p>
      {sync.trocaPendente && !trocando && (
        <p className="aviso-texto" role="status">
          Falta o servidor confirmar a troca de chave. Até lá, o outro aparelho ainda pode ler o que já estava no servidor. O app tenta de novo sozinho.
        </p>
      )}
      {!aberto ? (
        <button
          type="button"
          className="botao-secundario texto-perigo"
          onClick={() => {
            setAberto(true)
            setResultado(null)
          }}
        >
          Trocar a chave do cofre
        </button>
      ) : (
        <form
          aria-labelledby="trocar-chave-titulo"
          onSubmit={async (e) => {
            e.preventDefault()
            const senha = String(new FormData(e.currentTarget).get('senha') ?? '')
            setTrocando(true)
            setResultado(null)
            try {
              const { concluida } = await trocarChaveDoCofre(cofre, senha)
              setAberto(false)
              setResultado({
                tipo: 'ok',
                texto: `${concluida && sync.relay ? 'Chave trocada. O aparelho perdido não sincroniza mais.' : 'Chave trocada neste aparelho.'} Agora mostre o QR code em "Parear outro aparelho", leia em cada um dos seus outros aparelhos e baixe um backup novo.`,
              })
            } catch (err) {
              setResultado(deErro(err))
            } finally {
              await sync.recarregar()
              setTrocando(false)
            }
          }}
        >
          <p id="trocar-chave-titulo">
            <strong>Trocar a chave do cofre?</strong>
          </p>
          {sync.chaveRecusada && <p className="aviso-texto">A chave já foi trocada em outro aparelho. Só troque de novo por aqui se não foi você.</p>}
          <ul className="lista-simples">
            <li>
              <strong>Aparelho perdido:</strong> não recebe nem manda mais nada. O que já estava nele continua lá, cifrado com a senha dele: quem souber essa senha consegue ler.
            </li>
            <li>
              <strong>Seus outros aparelhos:</strong> param de sincronizar até você ler neles o QR code novo. O que você escreveu neles sem internet não se perde.
            </li>
            {comDiario && (
              <li>
                <strong>Diário das pacientes:</strong> continua pelo mesmo link. Elas não precisam fazer nada.
              </li>
            )}
            <li>
              <strong>Backups antigos:</strong> continuam abrindo com a senha que valia quando foram feitos. Baixe um novo depois da troca.
            </li>
            {!sync.relay && (
              <li>
                <strong>Sincronização desligada:</strong> a troca vale só neste aparelho. O servidor não é avisado.
              </li>
            )}
          </ul>
          <Campo rotulo="Sua senha neste aparelho">
            <input name="senha" type="password" autoComplete="current-password" required disabled={trocando} />
          </Campo>
          <div className="acoes">
            <button type="button" className="botao-secundario" disabled={trocando} onClick={() => setAberto(false)}>
              Cancelar
            </button>
            <button className="botao-perigo" disabled={trocando}>
              {trocando ? 'Trocando a chave…' : 'Trocar a chave'}
            </button>
          </div>
        </form>
      )}
      <Mensagem r={resultado} />
    </Secao>
  )
}

/**
 * Este aparelho ficou com a chave antiga: lê o QR code de quem trocou, sem perder o que está aqui.
 * `aoConcluir` recebe o resultado quando quem mostra esta parte vai tirá-la da tela.
 */
export function LerChaveNova({ linkInicial = '', aoConcluir }: { linkInicial?: string; aoConcluir?: (r: ResultadoDaTroca) => void }) {
  const cofre = useCofre()
  const sync = useSync()
  const [link, setLink] = useState(linkInicial)
  const [lendo, setLendo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [resultado, setResultado] = useState<ResultadoDaTroca | null>(null)
  const dados = lerLinkPareamento(link)

  const aoLer = useCallback((texto: string) => {
    if (!lerLinkPareamento(texto)) return false
    setLink(texto)
    setLendo(false)
    return true
  }, [])

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!dados) return
        const form = e.currentTarget
        setOcupado(true)
        setResultado(null)
        try {
          const { concluida } = await adotarChave(cofre, String(new FormData(form).get('senha') ?? ''), dados)
          form.reset()
          setLink('')
          ;(aoConcluir ?? setResultado)(
            concluida
              ? { tipo: 'ok', texto: 'Pronto. Este aparelho usa a chave nova e voltou a sincronizar.' }
              : { tipo: 'aviso', texto: 'Este aparelho já usa a chave nova. Falta falar com o servidor: o app tenta de novo sozinho.' },
          )
        } catch (err) {
          setResultado(deErro(err))
          if (err instanceof QrNaoServe) setLink('')
        } finally {
          await sync.recarregar()
          setOcupado(false)
        }
      }}
    >
      <p className="nota">
        No aparelho em que a chave foi trocada, abra Sincronização e toque em "Mostrar QR code". Leia o QR por aqui. O que está neste aparelho não se perde: junta com o que está no outro.
      </p>
      {lendo ? (
        <LeitorQR aoLer={aoLer} aoFechar={() => setLendo(false)} />
      ) : dados ? (
        <p className="ok-texto">QR code lido. Digite a senha deste aparelho para continuar.</p>
      ) : (
        <button type="button" className="botao" onClick={() => setLendo(true)}>
          Ler QR code com a câmera
        </button>
      )}
      <details>
        <summary>Colar o link em vez de usar a câmera</summary>
        <Campo rotulo="Link de pareamento">
          <textarea name="link" rows={3} value={link} onChange={(e) => setLink(e.target.value)} />
        </Campo>
      </details>
      {dados && (
        <div className="linha-form">
          <Campo rotulo="Senha deste aparelho">
            <input name="senha" type="password" autoComplete="current-password" required />
          </Campo>
          <button className="botao" disabled={ocupado}>
            {ocupado ? 'Trocando a chave…' : 'Usar a chave nova'}
          </button>
        </div>
      )}
      <Mensagem r={resultado} />
    </form>
  )
}

/** Tela do link de pareamento aberto num aparelho que já tem cofre. */
export function PaginaChaveNova({ link }: { link?: string }) {
  return (
    <div className="pagina-sincronizacao">
      <p className="linha-voltar">
        <button type="button" className="botao-link" onClick={() => ir('/sincronizacao')}>
          ← Sincronização e backup
        </button>
      </p>
      <h1>Ler a chave nova do cofre</h1>
      <p>Este aparelho já tem um cofre. Use esta tela se a chave dele foi trocada em outro aparelho.</p>
      <Secao titulo="QR code do outro aparelho">
        <LerChaveNova key={link} linkInicial={link} />
      </Secao>
    </div>
  )
}
