// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import type { Item } from '../cofre/cofre'
import { enderecoDoDiario } from '../convite/link'
import { rotulosModulos } from '../convite/termo'
import { MODULOS, ROTULO_SANGRAMENTO, SINTOMAS_CICLO, type Modulo } from '../convite/tipos'
import { diferencaDias, formatarDia, hojeLocal } from '../domain/datas'
import { preenchidoDepois, situacaoAparelhos } from '../domain/diarioPaciente'
import type { Convite, Paciente, RegistroDiario } from '../domain/tipos'
import { acompanhamentoAcabou, AVISO_RELOGIO, conviteAtivo, criarConvite, encerrarConvite, linkDoConvite, receberDiarios } from '../sync/caixas'
import { enderecoPublicoPadrao } from '../sync/descoberta'
import { useCofre, useRegistros, useVersaoCofre } from './contexto'
import { DIARIO_AINDA_ABERTO } from './Encerramento'
import { Formulario } from './Formulario'
import { chaveRascunho } from './rascunho'
import { ir } from './rotas'
import { useSync } from './sincronizacaoAuto'

const META_ENDERECO_APP = 'endereco-app'
const META_NOME_PROFISSIONAL = 'diario-nome-profissional'

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const NIVEL_CURTO = ['0', '1', '2', '3']
/** Escala do app da paciente; o formulário da sessão usa Nada, Leve, Moderado e Grave nos mesmos 0 a 3. */
const NIVEL_PACIENTE = ['Nada', 'Leve', 'Médio', 'Forte']
const NOTA_ESCALA = 'Escala do diário: Nada, Leve, Médio e Forte (0 a 3). No registro da sessão, os mesmos 0 a 3 se chamam Nada, Leve, Moderado e Grave.'

/** "hoje, 11:56", "ontem, 21:03" ou "08/12, 21:03". */
function quandoCurto(iso: string): string {
  const dia = new Date(iso).toLocaleDateString('sv-SE')
  const d = diferencaDias(hojeLocal(), dia)
  return d === 0 ? `hoje, ${hora(iso)}` : d === 1 ? `ontem, ${hora(iso)}` : dataHora(iso)
}

/** Menstruação e sintomas do ciclo só fazem sentido quando a ficha acompanha um ciclo. */
const SEM_CICLO: Paciente['situacaoReprodutiva'][] = ['gestante', 'menopausa', 'nao-se-aplica']
const cicloDisponivel = (p: Paciente) => p.acompanharCiclo && !SEM_CICLO.includes(p.situacaoReprodutiva)

/**
 * Diário da paciente no topo da aba Ciclo e humor: uma faixa de estado e, em "Gerenciar", o convite
 * (QR, link, busca manual, encerramento) e a tabela dos últimos dias. Busca sozinho ao abrir a aba.
 */
export function DiarioPaciente({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const cofre = useCofre()
  useVersaoCofre()
  const sync = useSync()
  const convite = conviteAtivo(cofre, pacienteId)
  const anterior = useRegistros('convite', pacienteId).sort((a, b) => (a.dados.criadoEm < b.dados.criadoEm ? 1 : -1))[0]
  const dias = useRegistros('diario', pacienteId)
    .filter((d) => d.dados.origem)
    .sort((a, b) => (a.dados.data < b.dados.data ? 1 : -1))
    .map((d) => d.dados)
  const [formAberto, setFormAberto] = useState(() => cofre.rascunho(chaveRascunho('convite', pacienteId)) !== undefined)
  const conviteId = convite?.id

  useEffect(() => {
    if (conviteId) void receberDiarios(cofre).catch(() => undefined)
  }, [cofre, conviteId])

  const acabou = acompanhamentoAcabou(paciente)
  if (convite) return <FaixaComConvite key={convite.id} item={convite} dias={dias} acabou={acabou} />

  const ultimo = anterior?.dados.status === 'encerrado' && `O último foi encerrado em ${formatarDia((anterior.dados.encerradoEm ?? anterior.dados.criadoEm).slice(0, 10))}.`
  const estado = acabou
    ? `sem convite ativo. ${ultimo ? `${ultimo} ` : ''}Para convidar, reabra o acompanhamento na Ficha.`
    : ultimo
      ? `sem convite ativo. ${ultimo}`
      : 'sem convite. A pessoa registra humor e sono no próprio celular, e os registros chegam aqui cifrados.'
  return (
    <section className="faixa-diario" aria-labelledby="titulo-diario">
      <div className="faixa-diario-topo">
        <p className="faixa-diario-estado">
          <strong id="titulo-diario">Diário da paciente:</strong> {estado}
        </p>
        {!formAberto && !acabou && (
          <button type="button" className="botao-secundario" onClick={() => setFormAberto(true)}>
            Convidar
          </button>
        )}
      </div>
      {formAberto && !acabou && <NovoConvite pacienteId={pacienteId} paciente={paciente} relay={sync.relay} aoCancelar={() => setFormAberto(false)} />}
      {(!formAberto || acabou) && dias.length > 0 && <UltimosDias dias={dias} />}
    </section>
  )
}

/** Faixa com convite ativo. Montada por convite: antes do aceite o painel abre com o QR e fica aberto até a profissional fechar. */
function FaixaComConvite({ item, dias, acabou }: { item: Item<Convite>; dias: RegistroDiario[]; acabou: boolean }) {
  const c = item.dados
  const [aberto, setAberto] = useState(() => !c.consentimento && !acabou)
  const hoje = hojeLocal()
  const ultimos30 = dias.filter((d) => diferencaDias(hoje, d.data) < 30).length
  const ultimoEnvio = dias.map((d) => d.origem!.preenchidoEm).sort().at(-1)
  const aparelhos = situacaoAparelhos(c.aparelhos)
  const estado = acabou
    ? DIARIO_AINDA_ABERTO
    : c.saidaEm
      ? `a pessoa saiu do diário em ${dataHora(c.saidaEm)}. Nada mais chega por este convite.`
      : !c.consentimento
        ? `convite gerado em ${formatarDia(c.criadoEm.slice(0, 10))}, ainda não aberto.`
        : [
            `ativo desde ${formatarDia(c.criadoEm.slice(0, 10)).slice(0, 5)}`,
            `${ultimos30} ${ultimos30 === 1 ? 'dia' : 'dias'} nos últimos 30`,
            ultimoEnvio ? `último registro ${quandoCurto(ultimoEnvio)}` : 'nenhum dia registrado ainda',
          ].join(' · ')

  return (
    <section className="faixa-diario" aria-labelledby="titulo-diario">
      <div className="faixa-diario-topo">
        <p className="faixa-diario-estado">
          <strong id="titulo-diario">Diário da paciente:</strong> {estado}
          {aparelhos.suspeito && (
            <span className="alerta-texto">
              {aparelhos.semIdentificacao ? ' Chegaram registros sem a identificação do celular.' : ` Registros de ${aparelhos.celulares} celulares neste convite.`}
            </span>
          )}
        </p>
        <button type="button" className="botao-secundario" aria-expanded={aberto} aria-controls="painel-diario" onClick={() => setAberto(!aberto)}>
          {aberto ? 'Fechar' : 'Gerenciar'}
        </button>
      </div>
      {aberto && (
        <div id="painel-diario" className="painel-diario">
          <ConviteAtivo item={item} acabou={acabou} />
          {dias.length > 0 && <UltimosDias dias={dias} />}
        </div>
      )}
    </section>
  )
}

function NovoConvite({ pacienteId, paciente, relay, aoCancelar }: { pacienteId: string; paciente: Paciente; relay?: string; aoCancelar: () => void }) {
  const cofre = useCofre()
  const medicacoes = useRegistros('medicacao', pacienteId)
  const comCiclo = cicloDisponivel(paciente)
  // Sintomas do ciclo começam desligados: são 9 perguntas a mais por dia, úteis para investigar TDPM.
  const [modulos, setModulos] = useState<Modulo[]>(() => [
    'sono',
    ...(comCiclo ? (['menstruacao'] as const) : []),
    ...(medicacoes.length ? (['medicacao'] as const) : []),
  ])
  const opcoes = MODULOS.filter((m) => comCiclo || (m.id !== 'menstruacao' && m.id !== 'sintomas'))
  const escolhidos = modulos.filter((m) => opcoes.some((o) => o.id === m))
  const [nome, setNome] = useState('')
  const [autorizacao, setAutorizacao] = useState<Convite['autorizacao'] | null>(null)
  const [explicou, setExplicou] = useState(false)
  const [endereco, setEndereco] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    void cofre.arm.lerMeta<string>(META_NOME_PROFISSIONAL).then((v) => v && setNome(v))
    void cofre.arm.lerMeta<string>(META_ENDERECO_APP).then((v) => setEndereco(v ?? enderecoPublicoPadrao(relay)))
  }, [cofre, relay])

  if (!relay) {
    return (
      <div>
        <p>O diário usa o mesmo servidor da sincronização. Ligue a sincronização para mandar o convite.</p>
        <div className="acoes acoes-inicio">
          <button type="button" className="botao-secundario" onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="button" className="botao" onClick={() => ir('/sincronizacao')}>
            Abrir sincronização
          </button>
        </div>
      </div>
    )
  }

  return (
    <Formulario
      rascunho={chaveRascunho('convite', pacienteId)}
      className="form-convite"
      aoEnviar={async () => {
        setErro(null)
        if (!/^https?:\/\//.test(endereco)) {
          setErro('Não sei o endereço público do app. Abra a Sincronização e confira o endereço do app.')
          return false
        }
        setOcupado(true)
        try {
          await cofre.arm.gravarMeta(META_NOME_PROFISSIONAL, nome.trim())
          await criarConvite(cofre, pacienteId, { modulos: escolhidos, nomeProfissional: nome, autorizacao: autorizacao!, relay, enderecoDiario: enderecoDoDiario(endereco) })
          return true
        } catch (x) {
          setErro(`Não deu para criar o convite no servidor: ${x instanceof Error ? x.message : String(x)}`)
          return false
        } finally {
          setOcupado(false)
        }
      }}
    >
      <fieldset className="grupo-opcoes">
        <legend>O que a pessoa vai registrar</legend>
        <label className="opcao">
          <input type="checkbox" checked disabled /> Humor (sempre)
        </label>
        {opcoes.map((m) => (
          <label key={m.id} className="opcao">
            <input
              type="checkbox"
              name={`modulo-${m.id}`}
              checked={modulos.includes(m.id)}
              onChange={(e) => setModulos((x) => (e.target.checked ? [...x, m.id] : x.filter((y) => y !== m.id)))}
            />{' '}
            {/* Um texto só: solto no rótulo, cada pedaço vira uma coluna. */}
            <span>
              {m.rotulo}
              {m.id === 'sintomas' && <span className="txt-fraco"> (ligue para investigar TDPM: pede registro diário por 2 ciclos)</span>}
            </span>
          </label>
        ))}
        <p className="txt-fraco nota">
          {escolhidos.includes('sintomas') ? 'Cerca de 1 minuto por dia com os sintomas do ciclo.' : 'Cerca de 30 segundos por dia.'}
          {!comCiclo && ' Menstruação e sintomas do ciclo aparecem quando a ficha acompanha o ciclo.'}
        </p>
      </fieldset>
      <label className="campo">
        <span className="campo-rotulo">Seu nome, como vai aparecer no diário (opcional)</span>
        <input name="nome" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Ana Souza" />
      </label>
      <fieldset className="grupo-opcoes">
        <legend>Idade</legend>
        <label className="opcao">
          <input type="radio" name="autorizacao" value="maior" checked={autorizacao === 'maior'} onChange={() => setAutorizacao('maior')} required /> Quem vai usar é maior de idade
        </label>
        <label className="opcao">
          <input type="radio" name="autorizacao" value="responsavel" checked={autorizacao === 'responsavel'} onChange={() => setAutorizacao('responsavel')} /> É menor de idade, e o responsável
          autorizou
        </label>
      </fieldset>
      <label className="opcao">
        <input type="checkbox" name="explicou" checked={explicou} onChange={(e) => setExplicou(e.target.checked)} required /> Expliquei para que serve o diário. A pessoa vai ler e aceitar o
        termo no celular.
      </label>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <div className="acoes acoes-inicio">
        <button type="button" className="botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <button className="botao" disabled={ocupado || !autorizacao || !explicou}>
          {ocupado ? 'Gerando…' : 'Gerar convite'}
        </button>
      </div>
    </Formulario>
  )
}

function ConviteAtivo({ item, acabou }: { item: Item<Convite>; acabou: boolean }) {
  const cofre = useCofre()
  const c = item.dados
  const [qr, setQr] = useState<string | null>(null)
  const [qrPedido, setQrPedido] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [copiaFalhou, setCopiaFalhou] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [mensagem, setMensagem] = useState<string | null>(null)
  const link = linkDoConvite(c)
  // Depois do aceite, o QR e o link ficam escondidos: quem vê a tela (ou uma captura dela) poderia escrever no diário.
  // Com o acompanhamento encerrado não há mais a quem mandar.
  const mostrar = !acabou && (!c.consentimento || qrPedido)
  const aparelhos = situacaoAparelhos(c.aparelhos)

  useEffect(() => {
    if (!mostrar) return
    let vivo = true
    void QRCode.toDataURL(link, { errorCorrectionLevel: 'L', margin: 2, width: 280 }).then((img) => vivo && setQr(img))
    return () => {
      vivo = false
    }
  }, [mostrar, link])

  // O segredo do convite vai no # do link. Pelo menu de compartilhar do aparelho ele não passa por
  // nenhum servidor no caminho; num link wa.me ele iria na query string, que chega ao servidor do WhatsApp.
  const podeCompartilhar = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const mensagemConvite = `Seu convite para o diário de humor e ciclo${c.nomeProfissional ? ` (${c.nomeProfissional})` : ''}. Abra no celular: ${link}`

  return (
    <div className="convite-ativo">
      <ul className="lista-simples estado-convite">
        <li>Convite criado em {dataHora(c.criadoEm)}. Registra: {rotulosModulos(c.modulos).join(', ').toLowerCase()}.</li>
        <li>{c.consentimento ? `Termo aceito em ${dataHora(c.consentimento.aceitoEm)} (versão ${c.consentimento.versao}).` : 'O convite ainda não foi aberto.'}</li>
        {c.saidaEm && <li className="alerta-texto">A pessoa saiu do diário em {dataHora(c.saidaEm)}. Nada mais chega por este convite.</li>}
        {aparelhos.semIdentificacao && (
          <li className="alerta-texto">
            Chegaram registros sem a identificação do celular. O diário sempre manda essa identificação, então eles podem não ter vindo do app da pessoa: o link
            pode ter vazado. Confira os dias com ela e, se não reconhecer, encerre o convite e gere outro.
          </li>
        )}
        {aparelhos.celulares > 1 && (
          <li className="alerta-texto">
            Chegaram registros de {aparelhos.celulares} celulares por este convite. Pode ser só a troca de celular, ou o iPhone com o diário no Safari e na Tela de Início, que contam
            como dois. Se não for isso, o link pode ter vazado: encerre o convite e gere outro.
          </li>
        )}
      </ul>

      {mostrar && (
        <div className="convite-link">
          <p className="nota">
            Mostre o QR para a pessoa ler com a câmera do celular, ou mande o link só para ela, numa conversa individual. O link não expira sozinho: vale até você encerrar o
            convite, e quem tiver o link consegue escrever neste diário, mas não lê nada. Se ele vazar, encerre o convite e gere outro.
          </p>
          {qr && <img src={qr} width={280} height={280} alt="QR code do convite para o diário" className="qr-convite" />}
          <div className="acoes acoes-inicio">
            <button
              type="button"
              className="botao-secundario"
              onClick={async () => {
                // Sem permissão de área de transferência (ou fora de https), mostra o link para copiar à mão.
                const ok = await (navigator.clipboard?.writeText(link).then(() => true) ?? Promise.resolve(false)).catch(() => false)
                setCopiaFalhou(!ok)
                if (!ok) return
                setCopiado(true)
                setTimeout(() => setCopiado(false), 2500)
              }}
            >
              {copiado ? 'Link copiado' : 'Copiar link'}
            </button>
            {podeCompartilhar && (
              <button
                type="button"
                className="botao-secundario"
                onClick={() => {
                  // Cancelar o menu de compartilhar rejeita a promessa: não é erro.
                  void navigator.share({ text: mensagemConvite }).catch(() => undefined)
                }}
              >
                Compartilhar…
              </button>
            )}
          </div>
          {copiaFalhou && (
            <label className="campo">
              <span>Não deu para copiar sozinho. Selecione o link e copie:</span>
              <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} autoFocus />
            </label>
          )}
        </div>
      )}

      <div className="acoes acoes-inicio">
        {c.consentimento && !acabou && (
          <button
            type="button"
            className="botao-secundario"
            onClick={() => {
              if (qrPedido) return setQrPedido(false)
              if (confirm('Mostrar o QR e o link de novo? Quem tiver o link consegue escrever neste diário. Use só para a própria pessoa, por exemplo num celular novo.')) setQrPedido(true)
            }}
          >
            {qrPedido ? 'Esconder QR e link' : 'Mostrar QR de novo'}
          </button>
        )}
        {!acabou && (
          <button
            type="button"
            className="botao-secundario"
            disabled={buscando}
            onClick={async () => {
              setBuscando(true)
              setMensagem(null)
              try {
                const r = await receberDiarios(cofre)
                const resumo = r.recebidos ? `${r.recebidos} ${r.recebidos === 1 ? 'dia novo ou alterado' : 'dias novos ou alterados'}.` : 'Nada novo.'
                setMensagem(r.relogioAtrasado.length ? `${resumo} ${AVISO_RELOGIO}` : resumo)
              } catch (x) {
                setMensagem(`Não deu para buscar agora: ${x instanceof Error ? x.message : String(x)}`)
              } finally {
                setBuscando(false)
              }
            }}
          >
            {buscando ? 'Buscando…' : 'Buscar registros agora'}
          </button>
        )}
        <button
          type="button"
          className="botao-secundario texto-perigo espaco-perigo"
          onClick={async () => {
            if (!acabou && !confirm('Encerrar o convite? O diário no celular para de enviar. Os dias já recebidos continuam no prontuário.')) return
            try {
              await encerrarConvite(cofre, item)
            } catch (x) {
              setMensagem(`Não deu para encerrar agora: ${x instanceof Error ? x.message : String(x)}`)
            }
          }}
        >
          {acabou ? 'Tentar encerrar agora' : 'Encerrar convite'}
        </button>
      </div>
      {mensagem && (
        <p className="nota" role="status">
          {mensagem}
        </p>
      )}
    </div>
  )
}

function UltimosDias({ dias }: { dias: RegistroDiario[] }) {
  const hoje = hojeLocal()
  const recentes = dias.filter((d) => diferencaDias(hoje, d.data) < 14)
  const lista = recentes.length ? recentes : dias.slice(0, 7)
  const nv = (v?: number) => (v === undefined ? '—' : NIVEL_CURTO[v])
  return (
    <details className="historico">
      <summary>{recentes.length ? `Últimos 14 dias (${recentes.length === 1 ? '1 registrado' : `${recentes.length} registrados`})` : 'Últimos dias registrados'}</summary>
      <p className="txt-fraco nota">{NOTA_ESCALA} Os dias também entram nos gráficos e nos sinais, como relato da paciente.</p>
      <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Últimos dias do diário da paciente">
        <table className="tabela">
          <thead>
            <tr>
              <th>Dia</th>
              <th>Trist.</th>
              <th>Euforia</th>
              <th>Irrit.</th>
              <th>Ansied.</th>
              <th>Sono</th>
              <th>Sangram.</th>
              <th>Sintomas</th>
              <th>Nota</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((d) => {
              const sintomas = SINTOMAS_CICLO.filter((s) => (d.sintomas?.[s.id] ?? 0) >= 2).map((s) => s.curto)
              return (
                <tr key={d.data}>
                  <td>
                    {formatarDia(d.data).slice(0, 5)}
                    {preenchidoDepois(d) && (
                      <span className="txt-fraco" title={`Preenchido em ${dataHora(d.origem!.preenchidoEm)}`}>
                        {' '}
                        (depois)
                      </span>
                    )}
                  </td>
                  <td>{nv(d.deprimido)}</td>
                  <td>{nv(d.elevado)}</td>
                  <td>{nv(d.irritavel)}</td>
                  <td>{nv(d.ansioso)}</td>
                  <td>{d.horasSono === undefined ? '—' : `${String(d.horasSono).replace('.', ',')} h`}</td>
                  <td>{d.sangramento && d.sangramento !== 'nenhum' ? ROTULO_SANGRAMENTO[d.sangramento] : '—'}</td>
                  <td className="celula-texto">{sintomas.length ? sintomas.join(', ') : '—'}</td>
                  <td className="celula-texto">{d.nota ?? '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="txt-fraco nota">Sintomas: só os marcados como Médio ou Forte. "(depois)": preenchido mais de um dia depois.</p>
    </details>
  )
}

/**
 * O dia que veio do diário, só para leitura no "Registro do dia". A correção vem da própria pessoa,
 * pelo diário; o relato da sessão é outro registro e não substitui este.
 */
export function RelatoDaPaciente({ registro: r }: { registro: RegistroDiario }) {
  const nv = (v?: number) => (v === undefined ? null : `${NIVEL_PACIENTE[v]} (${v})`)
  const sintomas = SINTOMAS_CICLO.filter((s) => (r.sintomas?.[s.id] ?? 0) > 0).map((s) => `${s.curto}: ${NIVEL_PACIENTE[r.sintomas![s.id]!]}`)
  const nenhumSintoma = r.sintomas && SINTOMAS_CICLO.every((s) => r.sintomas?.[s.id] === 0)
  const sono =
    r.horasSono === undefined ? null : `${String(r.horasSono).replace('.', ',')} h${r.deitar || r.levantar ? ` (${r.deitar ?? '?'} às ${r.levantar ?? '?'})` : ''}`
  const adesao = r.adesao && { total: 'tomou toda', parcial: 'tomou parte', nenhuma: 'não tomou' }[r.adesao]
  const itens: [string, string | null | undefined][] = [
    ['Tristeza', nv(r.deprimido)],
    ['Euforia', nv(r.elevado)],
    ['Irritação', nv(r.irritavel)],
    ['Ansiedade', nv(r.ansioso)],
    ['Sono', sono],
    ['Sangramento', r.sangramento ? ROTULO_SANGRAMENTO[r.sangramento] : null],
    ['Sintomas do ciclo', sintomas.length ? sintomas.join(', ') : nenhumSintoma ? 'nenhum' : null],
    ['Medicação', adesao],
    ['Álcool e drogas', [r.alcool && 'álcool', r.drogas && 'outras drogas'].filter(Boolean).join(', ') || null],
    ['Nota', r.nota],
  ]
  return (
    <div className="relato-paciente">
      <p className="selo-paciente">
        Relato da paciente · preenchido {dataHora(r.origem!.preenchidoEm)}
        {preenchidoDepois(r) && ' (depois)'}
      </p>
      <dl className="relato-lista">
        {itens
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      <p className="txt-fraco nota">Só leitura: a pessoa corrige pelo diário, em até 7 dias. {NOTA_ESCALA}</p>
    </div>
  )
}
