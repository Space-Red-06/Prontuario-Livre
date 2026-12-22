// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { BackupComOutraChave } from '../cofre/cofre'
import { SenhaIncorreta } from '../cofre/cripto'
import { DICA_SENHA_NOVA, problemaSenhaNova, SENHA_MINIMA } from '../cofre/senha'
import { formatarDia, hojeLocal } from '../domain/datas'
import { descobrirRelay, enderecoDoSite, enderecoPublicoPadrao } from '../sync/descoberta'
import { ERRO_RELAY_HTTP, relayPermitido } from '../sync/enderecoRelay'
import { apagarCofreNoRelay, configurarRelay, conferirCopiaNoRelay } from '../sync/sincronizar'
import { criarLinkPareamento } from '../sync/pareamento'
import { baixarArquivo, Campo, Resultado, Secao } from './comum'
import { useCofre } from './contexto'
import { lerDatasBackup, registrarBackup } from './datasBackup'
import { ir } from './rotas'
import { useSync } from './sincronizacaoAuto'
import { LerChaveNova, Mensagem, TirarAparelho, type ResultadoDaTroca } from './TrocaDeChave'

const META_ENDERECO_APP = 'endereco-app'
const SEGUNDOS_QR = 120

/** O relay em uso é o do próprio site de onde o app foi aberto? */
function relayDoProprioSite(relay: string | undefined): boolean {
  const site = enderecoDoSite()
  return !!relay && !!site && relay === `${site.replace(/\/+$/, '')}/api`
}

function host(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

type LugarDoAviso = 'servidor' | 'apagar' | 'parear' | 'backup' | 'senha'
interface Aviso {
  onde: LugarDoAviso
  texto: string
  erro: boolean
}

/** Resultado de uma ação, junto do botão que a pediu: a tela é longa, e no topo ele ficaria fora da vista. */
function ResultadoDaAcao({ aviso, onde }: { aviso: Aviso | null; onde: LugarDoAviso }) {
  return aviso?.onde === onde ? <Resultado texto={aviso.texto} erro={aviso.erro} vez={aviso} /> : null
}

export function Sincronizacao() {
  const cofre = useCofre()
  const sync = useSync()
  const [relay, setRelay] = useState('')
  const [enderecoApp, setEnderecoApp] = useState('')
  const [pendentes, setPendentes] = useState(0)
  const [ultimoBackup, setUltimoBackup] = useState(() => lerDatasBackup().ultimo)
  const [persistente, setPersistente] = useState<boolean | null>(null)
  const [qr, setQr] = useState<{ imagem: string; link: string; semServidor: boolean } | null>(null)
  const [restante, setRestante] = useState(0)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  /** Backup escolhido que foi feito com outra chave e espera a senha daquele dia. */
  const [backupAntigo, setBackupAntigo] = useState<string | null>(null)
  const [chaveLida, setChaveLida] = useState<ResultadoDaTroca | null>(null)
  const [apagandoServidor, setApagandoServidor] = useState<'pergunta' | 'apagando' | null>(null)

  useEffect(() => {
    setRelay(sync.relay ?? '')
  }, [sync.relay])

  useEffect(() => {
    void cofre.arm.lerMeta<string>(META_ENDERECO_APP).then((v) => setEnderecoApp(v ?? enderecoPublicoPadrao(sync.relay)))
    void cofre.pendentes().then((p) => setPendentes(p.length))
    void navigator.storage?.persisted?.().then(setPersistente)
  }, [cofre, sync.ultima, sync.relay])

  useEffect(() => {
    if (!qr) return
    setRestante(SEGUNDOS_QR)
    const t = setInterval(() => {
      setRestante((r) => {
        if (r <= 1) {
          setQr(null)
          return 0
        }
        return r - 1
      })
    }, 1000)
    return () => clearInterval(t)
  }, [qr])

  const avisar = (onde: LugarDoAviso, texto: string) => setAviso({ onde, texto, erro: false })
  const falhar = (onde: LugarDoAviso, e: unknown) =>
    setAviso({ onde, texto: e instanceof SenhaIncorreta ? 'Senha incorreta.' : e instanceof Error ? e.message : String(e), erro: true })

  async function importar(texto: string, senha?: string) {
    try {
      const n = await cofre.importarBackup(texto, senha)
      setBackupAntigo(null)
      avisar('backup', n === 0 ? 'Nada novo no backup: este aparelho já tinha tudo.' : n === 1 ? '1 registro atualizado a partir do backup.' : `${n} registros atualizados a partir do backup.`)
    } catch (err) {
      if (err instanceof BackupComOutraChave) {
        setAviso(null)
        setBackupAntigo(texto)
      } else falhar('backup', err)
    }
  }

  return (
    <div className="pagina-sincronizacao">
      <p className="linha-voltar">
        <button type="button" className="botao-link" onClick={() => ir('/')}>
          ← Pacientes
        </button>
      </p>
      <h1>Sincronização e backup</h1>

      {sync.chaveRecusada && (
        <Secao titulo="A chave do cofre foi trocada em outro aparelho">
          <p className="aviso-texto">Este aparelho parou de sincronizar. Para voltar, leia o QR code novo.</p>
          <LerChaveNova aoConcluir={setChaveLida} />
        </Secao>
      )}
      {!sync.chaveRecusada && <Mensagem r={chaveLida} />}

      <Secao titulo="Servidor de sincronização">
        <p className="txt-fraco nota">
          O servidor só passa os dados cifrados de um aparelho para o outro. Ele não tem a chave e não consegue ler nada.
        </p>
        <p>
          {sync.relay ? (
            <>
              Sincronizando por <strong>{host(sync.relay)}</strong>
              {relayDoProprioSite(sync.relay) && ', o mesmo endereço do app'}.
            </>
          ) : (
            'Sincronização desligada. Os dados ficam só neste aparelho.'
          )}
        </p>
        <div className="linha-form">
          <button type="button" className="botao" disabled={!sync.relay || sync.rodando} onClick={() => void sync.sincronizarAgora()}>
            {sync.rodando ? 'Sincronizando…' : 'Sincronizar agora'}
          </button>
        </div>
        <p className="txt-fraco">
          {sync.ultima ? `Última sincronização: ${new Date(sync.ultima).toLocaleString('pt-BR')}` : 'Ainda não sincronizou.'} · {pendentes === 1 ? '1 alteração aguardando envio' : `${pendentes} alterações aguardando envio`}
          {sync.erro && <span className="alerta-texto"> · Erro: {sync.erro}</span>}
        </p>
        <details>
          <summary>Trocar ou desligar o servidor</summary>
          <form
            className="linha-form"
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                if (!relay.trim()) {
                  await configurarRelay(cofre, null)
                  await sync.recarregar()
                  avisar('servidor', 'Sincronização desligada.')
                  return
                }
                if (/^http:/i.test(relay.trim()) && !relayPermitido(relay)) throw new Error(ERRO_RELAY_HTTP)
                const achado = await descobrirRelay(relay)
                if (!achado) {
                  const site = enderecoDoSite()
                  const outroDominio = site !== null && new URL(relay, site).origin !== new URL(site).origin
                  throw new Error(
                    outroDominio
                      ? 'Não consegui falar com esse endereço. Por segurança, o app publicado só se conecta ao próprio endereço; para usar um relay em outro domínio, acrescente-o em connect-src no arquivo public/_headers e publique de novo.'
                      : 'Não encontrei o servidor de sincronização nesse endereço. Confira se é o endereço do app publicado (ou do relay próprio).',
                  )
                }
                await configurarRelay(cofre, achado)
                setRelay(achado)
                await sync.recarregar()
                await sync.sincronizarAgora()
                avisar('servidor', `Sincronizando por ${host(achado)}.`)
              } catch (err) {
                falhar('servidor', err)
              }
            }}
          >
            <Campo rotulo="Endereço do app ou do relay" dica="Normalmente é o mesmo endereço onde o app está publicado. Deixe em branco para desligar.">
              <input type="url" value={relay} onChange={(e) => setRelay(e.target.value)} placeholder="https://prontuario-livre.seunome.workers.dev" />
            </Campo>
            <button className="botao-secundario">Salvar</button>
          </form>
          <ResultadoDaAcao aviso={aviso} onde="servidor" />
        </details>
      </Secao>

      {sync.relay && !sync.chaveRecusada && (
        <Secao titulo="Apagar os dados do servidor">
          <p className="txt-fraco nota">
            Apaga a cópia cifrada deste cofre guardada em {host(sync.relay)}. Os dados continuam em todos os aparelhos.
          </p>
          {!apagandoServidor ? (
            <button type="button" className="botao-secundario texto-perigo" onClick={() => setApagandoServidor('pergunta')}>
              Apagar os dados deste cofre no servidor
            </button>
          ) : (
            <div role="group" aria-labelledby="apagar-servidor-titulo">
              <p id="apagar-servidor-titulo">
                <strong>Apagar os dados deste cofre no servidor?</strong>
              </p>
              <ul className="lista-simples">
                <li>Os aparelhos continuam com todos os dados. Só a cópia do servidor some.</li>
                <li>Neste aparelho, a sincronização é desligada.</li>
                <li>
                  Outro aparelho que continuar com a sincronização ligada volta a enviar os dados para o servidor. Para o servidor ficar vazio, desligue a
                  sincronização nos outros aparelhos também.
                </li>
              </ul>
              <div className="acoes">
                <button type="button" className="botao-secundario" disabled={apagandoServidor === 'apagando'} onClick={() => setApagandoServidor(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="botao-perigo"
                  disabled={apagandoServidor === 'apagando'}
                  onClick={async () => {
                    setApagandoServidor('apagando')
                    try {
                      const existia = await apagarCofreNoRelay(cofre)
                      await sync.recarregar()
                      avisar(
                        'apagar',
                        existia
                          ? 'Dados apagados do servidor. A sincronização foi desligada neste aparelho.'
                          : 'O servidor já não tinha dados deste cofre. A sincronização foi desligada neste aparelho.',
                      )
                    } catch (err) {
                      await sync.recarregar()
                      falhar('apagar', err)
                    } finally {
                      setApagandoServidor(null)
                    }
                  }}
                >
                  {apagandoServidor === 'apagando' ? 'Apagando…' : 'Apagar os dados do servidor'}
                </button>
              </div>
            </div>
          )}
        </Secao>
      )}

      <ResultadoDaAcao aviso={aviso} onde="apagar" />

      <Secao titulo="Parear outro aparelho">
        <p className="txt-fraco nota">
          O QR code leva a chave do cofre. Quem fotografar o QR consegue abrir os dados, por isso ele só aparece depois da senha e some em 2 minutos.
        </p>
        {sync.chaveRecusada ? (
          <p className="nota">Antes de parear outro aparelho por aqui, leia o QR code novo no começo desta página.</p>
        ) : !qr ? (
          <form
            className="linha-form"
            onSubmit={async (e) => {
              e.preventDefault()
              const d = new FormData(e.currentTarget)
              try {
                const base = String(d.get('endereco') ?? '').trim()
                if (!/^https?:\/\//.test(base)) throw new Error('Informe o endereço público do app (o site onde o app está publicado).')
                await cofre.arm.gravarMeta(META_ENDERECO_APP, base)
                const chave = await cofre.chaveParaPareamento(String(d.get('senha') ?? ''))
                const link = criarLinkPareamento(base, chave, sync.relay ?? null)
                const imagem = await QRCode.toDataURL(link, { errorCorrectionLevel: 'M', margin: 2, width: 320 })
                const semServidor = !(await conferirCopiaNoRelay(cofre).then(
                  () => true,
                  () => false,
                ))
                void sync.sincronizarAgora()
                setQr({ imagem, link, semServidor })
                setAviso(null)
              } catch (err) {
                falhar('parear', err)
              }
            }}
          >
            <Campo rotulo="Endereço público do app" dica="O endereço https onde o app está publicado, que o celular vai abrir.">
              <input name="endereco" type="url" value={enderecoApp} onChange={(e) => setEnderecoApp(e.target.value)} required />
            </Campo>
            <Campo rotulo="Sua senha">
              <input name="senha" type="password" autoComplete="current-password" required />
            </Campo>
            <button className="botao">Mostrar QR code</button>
          </form>
        ) : (
          <div className="qr">
            <img src={qr.imagem} alt="QR code de pareamento" width={320} height={320} />
            <p>No outro aparelho, abra o app, toque em "Parear com outro aparelho" e depois em "Ler QR code com a câmera". Some em {restante} s.</p>
            <p className="txt-fraco nota">Mostre só para o seu aparelho, longe de outras pessoas e de câmeras. Não tire print nem fotografe.</p>
            {!sync.relay && <p className="aviso-texto">Sem servidor de sincronização, o outro aparelho recebe a chave mas não os dados. Use o backup em arquivo para levar os dados.</p>}
            {qr.semServidor && <p className="aviso-texto">Não deu para falar com o servidor agora. O outro aparelho só recebe os dados depois que este sincronizar.</p>}
            <details>
              <summary>Copiar link em vez de usar a câmera</summary>
              <p className="txt-fraco nota">O link é a chave do cofre. Cole direto no outro aparelho, sem mandar por mensagem, e-mail ou nuvem.</p>
              <textarea readOnly rows={3} value={qr.link} onFocus={(e) => e.currentTarget.select()} />
            </details>
            <button type="button" className="botao-secundario" onClick={() => setQr(null)}>
              Esconder agora
            </button>
          </div>
        )}
        <ResultadoDaAcao aviso={aviso} onde="parear" />
      </Secao>

      <TirarAparelho />

      <Secao titulo="Backup em arquivo">
        <p className="txt-fraco nota">
          O arquivo sai cifrado. Para restaurar num aparelho novo, use a senha deste aparelho. Também serve para levar os dados a outro aparelho pareado sem servidor de sincronização.
        </p>
        <p className="txt-fraco nota">
          Os dados só existem nos seus aparelhos. Se o navegador apagar os dados do site, o aparelho sumir ou a senha for esquecida, só um backup recente ou outro aparelho pareado traz tudo de
          volta. Guarde o arquivo fora deste aparelho (pen drive, outro computador ou nuvem): ele só abre com a senha.
        </p>
        {ultimoBackup !== undefined && <p className="txt-fraco nota">Último backup neste aparelho: {formatarDia(hojeLocal(new Date(ultimoBackup)))}.</p>}
        <div className="linha-form">
          <button
            type="button"
            className="botao"
            onClick={async () => {
              try {
                // Só conta como backup feito se o arquivo foi mesmo salvo (no programa, a pessoa pode cancelar).
                if (!(await baixarArquivo(`prontuario-livre-backup-${hojeLocal()}.json`, await cofre.exportarBackup()))) return
                registrarBackup()
                setUltimoBackup(lerDatasBackup().ultimo)
                avisar('backup', 'Backup gerado.')
              } catch (err) {
                falhar('backup', err)
              }
            }}
          >
            Baixar backup
          </button>
          <label className="botao-secundario rotulo-arquivo">
            Importar backup deste cofre
            <input
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const arquivo = e.target.files?.[0]
                e.target.value = ''
                if (arquivo) await importar(await arquivo.text())
              }}
            />
          </label>
        </div>
        {backupAntigo !== null && (
          <form
            className="linha-form"
            onSubmit={async (e) => {
              e.preventDefault()
              await importar(backupAntigo, String(new FormData(e.currentTarget).get('senhaBackup') ?? ''))
            }}
          >
            <Campo rotulo="Senha do backup" dica="Este arquivo foi feito com outra chave do cofre. Digite a senha do aparelho que o gerou, a que valia naquele dia.">
              <input name="senhaBackup" type="password" autoComplete="off" required />
            </Campo>
            <div className="acoes">
              <button type="button" className="botao-secundario" onClick={() => setBackupAntigo(null)}>
                Cancelar
              </button>
              <button className="botao">Importar</button>
            </div>
          </form>
        )}
        <ResultadoDaAcao aviso={aviso} onde="backup" />
        {persistente === false && (
          <p className="aviso-texto">O navegador ainda não garantiu armazenamento persistente para este app. Instale o app na tela inicial e mantenha backups.</p>
        )}
      </Secao>

      <Secao titulo="Trocar senha deste aparelho">
        <form
          className="linha-form"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            const d = new FormData(form)
            try {
              const nova = String(d.get('nova') ?? '')
              const problema = problemaSenhaNova(nova, String(d.get('confirmacao') ?? ''))
              if (problema) throw new Error(problema)
              await cofre.trocarSenha(String(d.get('atual') ?? ''), nova)
              form.reset()
              avisar('senha', 'Senha trocada.')
            } catch (err) {
              falhar('senha', err)
            }
          }}
        >
          <Campo rotulo="Senha atual">
            <input name="atual" type="password" autoComplete="current-password" required />
          </Campo>
          <Campo rotulo="Nova senha" dica={DICA_SENHA_NOVA}>
            <input name="nova" type="password" autoComplete="new-password" minLength={SENHA_MINIMA} required />
          </Campo>
          <Campo rotulo="Repita a nova">
            <input name="confirmacao" type="password" autoComplete="new-password" minLength={SENHA_MINIMA} required />
          </Campo>
          <button className="botao-secundario">Trocar</button>
        </form>
        <ResultadoDaAcao aviso={aviso} onde="senha" />
      </Secao>
    </div>
  )
}
