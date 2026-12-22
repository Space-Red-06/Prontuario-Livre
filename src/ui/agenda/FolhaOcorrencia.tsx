// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import {
  agoraLocalIso,
  conflitos,
  descreverSerie,
  dividirSerie,
  diaCurto,
  fimLocal,
  horasDeAviso,
  horaValida,
  inicioLocal,
  ocorrencias,
  planoAoMudarSerie,
  type PlanoMudancas,
  remarcar,
  ROTULO_SITUACAO_AGENDA,
  sugerirCobranca,
  type ConfigAgenda,
  type ItemComId,
  type Modalidade,
  type Ocorrencia,
  type SerieAgenda,
} from '../../domain/agenda'
import { somarDias } from '../../domain/datas'
import { formatarWhatsApp, linkWhatsApp, montarMensagem } from '../../domain/lembrete'
import { Campo } from '../comum'
import { useCofre } from '../contexto'
import { Formulario } from '../Formulario'
import { nomeExibido } from '../Pacientes'
import { chaveRascunho, detalheComRascunho } from '../rascunho'
import { ir } from '../rotas'
import { desfazerMarcacao, quandoCompleto, salvarMudanca, salvarRegistro, useConfigAgenda, useDadosAgenda, whatsappDaPaciente, type DadosAgendaUI } from './dados'
import { Dialogo } from './Dialogo'

type Modo = 'menu' | 'remarcar' | 'falta' | 'cancelar' | 'horario' | 'encerrar'

const TITULO: Record<Exclude<Modo, 'menu'>, string> = {
  remarcar: 'Remarcar sessão',
  falta: 'Registrar falta',
  cancelar: 'Desmarcar sessão',
  horario: 'Mudar horário fixo',
  encerrar: 'Encerrar horário fixo',
}

function formatarIsoLocal(iso: string): string {
  const [dia, hora] = iso.split('T')
  return `${diaCurto(dia)} às ${hora?.slice(0, 5) ?? ''}`
}

function horasTexto(h: number): string {
  if (h < 0) return 'depois do horário'
  const n = Math.floor(h)
  if (n < 1) return 'com menos de 1 hora de antecedência'
  return n === 1 ? 'com 1 hora de antecedência' : `com ${n} horas de antecedência`
}

const cobrada = (o: Ocorrencia) => Boolean(o.registro?.pagamento && o.registro.pagamento.modo !== 'sem-cobranca')

export function FolhaOcorrencia({ ocorrencia: o, aoFechar }: { ocorrencia: Ocorrencia; aoFechar: () => void }) {
  const cofre = useCofre()
  const config = useConfigAgenda()
  const dados = useDadosAgenda()
  const [modo, setModo] = useState<Modo>(() => {
    const [chave, aberto] = detalheComRascunho(cofre, 'ocorrencia', o.pacienteId)?.split('|') ?? []
    return chave === o.chave ? (aberto as Modo) : 'menu'
  })
  const [erro, setErro] = useState<string | null>(null)
  const p = dados.fichas.get(o.pacienteId)
  const nome = p ? nomeExibido(p) : 'Paciente'
  const serie = o.serieId ? dados.series.find((s) => s.id === o.serieId) : undefined
  const [agora] = useState(() => new Date())
  const comecou = inicioLocal(o.data, o.hora).getTime() <= agora.getTime()
  const terminou = fimLocal(o.data, o.hora, o.duracaoMin).getTime() < agora.getTime()
  const r = o.registro
  const numero = whatsappDaPaciente(p)
  const mensagem = montarMensagem(config.mensagemLembrete, { nome, data: o.data, hora: o.hora, modalidade: o.modalidade })
  const aberta = o.situacao === 'marcada' || o.situacao === 'pendente'
  const voltar = () => {
    setErro(null)
    setModo('menu')
  }

  const feito = async (acao: () => Promise<unknown>): Promise<boolean> => {
    try {
      setErro(null)
      await acao()
      aoFechar()
      return true
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  return (
    <Dialogo titulo={modo === 'menu' ? nome : TITULO[modo]} subtitulo={modo === 'menu' ? quandoCompleto(o) : `${nome} · ${quandoCompleto(o)}`} aoFechar={aoFechar}>
      {modo === 'menu' && (
        <div className="folha">
          <div className="selos">
            <span className={`selo selo-situacao situacao-${o.situacao}`}>{ROTULO_SITUACAO_AGENDA[o.situacao]}</span>
            <span className="selo">{o.modalidade === 'online' ? 'Online' : 'Presencial'}</span>
            {serie && <span className="selo">{descreverSerie(serie.dados)}</span>}
          </div>
          {r?.remarcadaDe && <p className="txt-fraco nota">Remarcada. O horário era {quandoCompleto({ ...r.remarcadaDe, duracaoMin: o.duracaoMin }).split(' · ')[0].toLowerCase()} às {r.remarcadaDe.hora}.</p>}
          {r?.situacao === 'cancelada' && (
            <p className="nota">
              Desmarcada {r.canceladaPor === 'profissional' ? 'por você' : 'pela paciente'}
              {r.canceladaPor !== 'profissional' && r.avisoEm ? `, ${horasTexto(horasDeAviso(o, r.avisoEm))}` : ''}. {cobrada(o) ? 'Cobrada.' : 'Sem cobrança.'}
            </p>
          )}
          {r?.situacao === 'falta' && <p className="nota">Falta {cobrada(o) ? 'cobrada' : 'sem cobrança'}.</p>}
          {r?.motivo && <p className="nota texto-livre">Motivo: {r.motivo}</p>}
          {o.temSessao && <p className="nota ok-texto">Evolução registrada neste dia.</p>}
          {o.situacao === 'pendente' && <p className="nota aviso-texto">Sessão passada sem registro. Registre presença ou falta.</p>}

          {o.situacao !== 'cancelada' && !terminou && (
            <div className="folha-bloco">
              <a className="botao-secundario" href={linkWhatsApp(numero, mensagem)} target="_blank" rel="noopener noreferrer" onClick={() => void salvarMudanca(cofre, o, { lembreteEm: agoraLocalIso() })}>
                {r?.lembreteEm ? 'Enviar de novo no WhatsApp' : 'Enviar lembrete no WhatsApp'}
              </a>
              <p className="txt-fraco nota">
                {numero ? `Para ${formatarWhatsApp(numero)}.` : 'Sem número na ficha: o WhatsApp vai pedir o contato.'}
                {r?.lembreteEm ? ` Último lembrete em ${formatarIsoLocal(r.lembreteEm)}.` : ''}
              </p>
              <details className="folha-previa">
                <summary>Ver a mensagem</summary>
                <p className="texto-livre">{mensagem}</p>
                <button type="button" className="botao-link" onClick={() => void navigator.clipboard?.writeText(mensagem)}>
                  Copiar mensagem
                </button>
              </details>
            </div>
          )}

          <div className="folha-acoes">
            {aberta && comecou && (
              <>
                <button type="button" className="botao" onClick={() => void feito(() => salvarMudanca(cofre, o, { situacao: 'realizada' }))}>
                  Veio à sessão
                </button>
                <button type="button" className="botao-secundario" onClick={() => setModo('falta')}>
                  Faltou
                </button>
              </>
            )}
            {aberta && (
              <button type="button" className="botao-secundario" onClick={() => setModo('remarcar')}>
                Remarcar
              </button>
            )}
            {aberta && !comecou && (
              <button type="button" className="botao-secundario" onClick={() => setModo('cancelar')}>
                Desmarcar
              </button>
            )}
            {r?.situacao && (
              <button type="button" className="botao-secundario" onClick={() => void feito(() => desfazerMarcacao(cofre, o))}>
                {r.situacao === 'realizada' ? 'Desfazer presença' : r.situacao === 'falta' ? 'Desfazer falta' : 'Desfazer desmarcação'}
              </button>
            )}
            <button
              type="button"
              className="botao-secundario"
              onClick={() => {
                aoFechar()
                ir(`/paciente/${o.pacienteId}/sessoes`)
              }}
            >
              {o.situacao === 'realizada' && !o.temSessao ? 'Escrever evolução' : 'Abrir paciente'}
            </button>
          </div>

          {serie && (
            <div className="folha-serie">
              <button type="button" className="botao-link" onClick={() => setModo('horario')}>
                Mudar horário fixo a partir desta semana
              </button>
              <button type="button" className="botao-link" onClick={() => setModo('encerrar')}>
                Encerrar horário fixo
              </button>
            </div>
          )}
          {!o.serieId && o.agendamentoId && (
            <div className="folha-serie">
              <button
                type="button"
                className="botao-link perigo-texto"
                onClick={() => confirm('Excluir este agendamento? A falta ou a cobrança registrada nele também some.') && void feito(() => cofre.excluir(o.agendamentoId!))}
              >
                Excluir agendamento
              </button>
            </div>
          )}
          {erro && <p className="erro">{erro}</p>}
        </div>
      )}

      {modo === 'remarcar' && (
        <FormRemarcar o={o} dados={dados} erro={erro} aoVoltar={voltar} aoSalvar={(d, h, dur, mod) => feito(() => salvarRegistro(cofre, remarcar(o, d, h, dur, mod).dados, o.agendamentoId))} />
      )}

      {modo === 'falta' && (
        <FormAusencia
          tipo="falta"
          o={o}
          config={config}
          erro={erro}
          aoVoltar={voltar}
          aoSalvar={(m) => feito(() => salvarMudanca(cofre, o, { situacao: 'falta', motivo: m.motivo, pagamento: m.cobrar ? { modo: 'avulso' } : undefined, canceladaPor: undefined, avisoEm: undefined }))}
        />
      )}

      {modo === 'cancelar' && (
        <FormAusencia
          tipo="cancelada"
          o={o}
          config={config}
          erro={erro}
          aoVoltar={voltar}
          aoSalvar={(m) => feito(() => salvarMudanca(cofre, o, { situacao: 'cancelada', canceladaPor: m.canceladaPor, avisoEm: m.avisoEm, motivo: m.motivo, pagamento: m.cobrar ? { modo: 'avulso' } : undefined }))}
        />
      )}

      {modo === 'horario' && serie && (
        <FormNovoHorario
          o={o}
          serie={serie.dados}
          erro={erro}
          aoVoltar={voltar}
          aoSalvar={async (nova) => {
            const desde = o.ocorrencia ?? o.data
            const { antiga, nova: novaSerie } = dividirSerie(serie.dados, desde, nova)
            const novaId = crypto.randomUUID()
            const plano = planoAoMudarSerie(dados.agendamentos, serie.id, desde, { id: novaId, dados: novaSerie })
            if (!confirmarPlano(plano)) return false
            return feito(async () => {
              await cofre.salvar(novaSerie, novaId)
              await aplicarPlano(cofre, plano)
              if (antiga) await cofre.salvar(antiga, serie.id)
              else await cofre.excluir(serie.id)
            })
          }}
        />
      )}

      {modo === 'encerrar' && serie && (
        <FormEncerrar
          o={o}
          serie={serie}
          erro={erro}
          aoVoltar={voltar}
          aoSalvar={async (ultima) => {
            const plano = planoAoMudarSerie(dados.agendamentos, serie.id, somarDias(ultima, 1))
            if (!confirmarPlano(plano)) return false
            return feito(async () => {
              await aplicarPlano(cofre, plano)
              await (ultima < serie.dados.inicio ? cofre.excluir(serie.id) : cofre.salvar({ ...serie.dados, fim: ultima }, serie.id))
            })
          }}
        />
      )}
    </Dialogo>
  )
}

/** Mostra o que acontece com as semanas já mexidas; sem nada a avisar, segue direto. */
function confirmarPlano(plano: PlanoMudancas): boolean {
  if (plano.avisos.length === 0) return true
  return confirm(`Semanas já mexidas neste horário fixo:\n\n${plano.avisos.join('\n')}\n\nContinuar?`)
}

async function aplicarPlano(cofre: ReturnType<typeof useCofre>, plano: PlanoMudancas) {
  for (const r of plano.regravar) await cofre.salvar(r.dados, r.id)
  for (const id of plano.excluir) await cofre.excluir(id)
}

function Acoes({ aoVoltar, rotulo, erro }: { aoVoltar: () => void; rotulo: string; erro: string | null }) {
  return (
    <>
      <div className="acoes">
        <button type="button" className="botao-secundario" onClick={aoVoltar}>
          Voltar
        </button>
        <button className="botao">{rotulo}</button>
      </div>
      {erro && <p className="erro">{erro}</p>}
    </>
  )
}

function SeletorModalidade({ padrao }: { padrao: Modalidade }) {
  return (
    <Campo rotulo="Modalidade">
      <select name="modalidade" defaultValue={padrao}>
        <option value="presencial">Presencial</option>
        <option value="online">Online</option>
      </select>
    </Campo>
  )
}

const chaveDaFolha = (o: Ocorrencia, modo: Modo) => chaveRascunho('ocorrencia', o.pacienteId, `${o.chave}|${modo}`)

const lerModalidade = (form: HTMLFormElement): Modalidade => (new FormData(form).get('modalidade') === 'online' ? 'online' : 'presencial')

function FormRemarcar({ o, dados, erro, aoVoltar, aoSalvar }: { o: Ocorrencia; dados: DadosAgendaUI; erro: string | null; aoVoltar: () => void; aoSalvar: (data: string, hora: string, duracao: number, modalidade: Modalidade) => Promise<boolean> }) {
  const [data, setData] = useState(o.data)
  const [hora, setHora] = useState(o.hora)
  const [duracao, setDuracao] = useState(o.duracaoMin)
  const choques = horaValida(hora) && data ? conflitos(ocorrencias(dados, data, data), data, hora, duracao, o.chave) : []
  return (
    <Formulario
      rascunho={chaveDaFolha(o, 'remarcar')}
      className="folha"
      aoEnviar={(e) => aoSalvar(data, hora, duracao, lerModalidade(e.currentTarget))}
    >
      <div className="linha">
        <Campo rotulo="Nova data">
          <input type="date" name="data" value={data} onChange={(e) => setData(e.target.value)} required />
        </Campo>
        <Campo rotulo="Hora">
          <input type="time" name="hora" value={hora} onChange={(e) => setHora(e.target.value)} required step={300} />
        </Campo>
        <Campo rotulo="Duração (min)">
          <input type="number" name="duracao" min={10} max={240} step={5} value={duracao} onChange={(e) => setDuracao(Number(e.target.value) || o.duracaoMin)} required />
        </Campo>
        <SeletorModalidade padrao={o.modalidade} />
      </div>
      {choques.length > 0 && <AvisoConflito choques={choques} dados={dados} />}
      {o.serieId && <p className="txt-fraco nota">Só esta semana muda. O horário fixo continua o mesmo.</p>}
      <Acoes aoVoltar={aoVoltar} rotulo="Salvar remarcação" erro={erro} />
    </Formulario>
  )
}

interface Ausencia {
  motivo?: string
  cobrar: boolean
  canceladaPor?: 'paciente' | 'profissional'
  avisoEm?: string
}

function FormAusencia({ tipo, o, config, erro, aoVoltar, aoSalvar }: { tipo: 'falta' | 'cancelada'; o: Ocorrencia; config: ConfigAgenda; erro: string | null; aoVoltar: () => void; aoSalvar: (m: Ausencia) => Promise<boolean> }) {
  const [quem, setQuem] = useState<'paciente' | 'profissional'>('paciente')
  const [avisoEm, setAvisoEm] = useState(agoraLocalIso())
  const [cobrar, setCobrar] = useState<boolean | null>(null)
  const horas = tipo === 'cancelada' && quem === 'paciente' && avisoEm ? horasDeAviso(o, avisoEm) : undefined
  const sugerido = sugerirCobranca(tipo, config, { canceladaPor: quem, horasAviso: horas })
  const cobrarFinal = cobrar ?? sugerido
  return (
    <Formulario
      rascunho={chaveDaFolha(o, tipo === 'falta' ? 'falta' : 'cancelar')}
      className="folha"
      aoEnviar={(e) => {
        const motivo = String(new FormData(e.currentTarget).get('motivo') ?? '').trim() || undefined
        return aoSalvar({ motivo, cobrar: cobrarFinal, ...(tipo === 'cancelada' ? { canceladaPor: quem, avisoEm: quem === 'paciente' ? avisoEm : undefined } : {}) })
      }}
    >
      {tipo === 'cancelada' && (
        <>
          <fieldset className="grupo-opcoes">
            <legend className="campo-rotulo">Quem desmarcou</legend>
            <label className="opcao">
              <input type="radio" name="quem" value="paciente" checked={quem === 'paciente'} onChange={() => setQuem('paciente')} /> A paciente desmarcou
            </label>
            <label className="opcao">
              <input type="radio" name="quem" value="profissional" checked={quem === 'profissional'} onChange={() => setQuem('profissional')} /> Eu desmarquei
            </label>
          </fieldset>
          {quem === 'paciente' && (
            <Campo rotulo="Quando a paciente avisou" dica={horas !== undefined ? `Pela data e hora acima, avisou ${horasTexto(horas)} da sessão. Sua regra de cobrança: menos de ${config.horasAvisoMinimo} horas.` : undefined}>
              <input type="datetime-local" name="avisoEm" value={avisoEm} onChange={(e) => setAvisoEm(e.target.value)} required />
            </Campo>
          )}
        </>
      )}
      <Campo rotulo="Motivo (opcional)">
        <input name="motivo" autoComplete="off" />
      </Campo>
      <label className="opcao">
        <input type="checkbox" name="cobrar" checked={cobrarFinal} onChange={(e) => setCobrar(e.target.checked)} /> Cobrar {tipo === 'falta' ? 'esta falta' : 'este horário'}
      </label>
      <p className="txt-fraco nota">
        {cobrarFinal ? `${tipo === 'falta' ? 'Esta falta entra' : 'Este horário entra'} nas pendências de pagamento, como uma sessão.` : 'Não gera cobrança.'}
        {cobrar === null && ' Sugestão da sua regra de cobrança (Agenda › Lembretes e cobrança).'}
      </p>
      <Acoes aoVoltar={aoVoltar} rotulo={tipo === 'falta' ? 'Registrar falta' : 'Desmarcar sessão'} erro={erro} />
    </Formulario>
  )
}

interface NovoHorario {
  inicio: string
  hora: string
  duracaoMin: number
  intervaloSemanas: number
  modalidade: Modalidade
}

function FormNovoHorario({ o, serie, erro, aoVoltar, aoSalvar }: { o: Ocorrencia; serie: SerieAgenda; erro: string | null; aoVoltar: () => void; aoSalvar: (nova: NovoHorario) => Promise<boolean> }) {
  const desde = o.ocorrencia ?? o.data
  return (
    <Formulario
      rascunho={chaveDaFolha(o, 'horario')}
      className="folha"
      aoEnviar={async (e) => {
        const d = new FormData(e.currentTarget)
        const inicio = String(d.get('inicio'))
        if (inicio < desde && !confirm('A primeira sessão do novo horário fica antes desta semana. Continuar?')) return false
        return aoSalvar({
          inicio,
          hora: String(d.get('hora')),
          duracaoMin: Number(d.get('duracao')) || serie.duracaoMin,
          intervaloSemanas: Number(d.get('intervalo')) || 1,
          modalidade: lerModalidade(e.currentTarget),
        })
      }}
    >
      <p className="nota">Agora: {descreverSerie(serie)}. As semanas anteriores continuam como estão.</p>
      <div className="linha">
        <Campo rotulo="Primeira sessão no novo horário" dica="Define o dia da semana">
          <input type="date" name="inicio" defaultValue={desde} required />
        </Campo>
        <Campo rotulo="Hora">
          <input type="time" name="hora" defaultValue={serie.hora} required step={300} />
        </Campo>
        <Campo rotulo="Repetição">
          <select name="intervalo" defaultValue={String(serie.intervaloSemanas)}>
            <option value="1">Toda semana</option>
            <option value="2">A cada 2 semanas</option>
          </select>
        </Campo>
        <Campo rotulo="Duração (min)">
          <input type="number" name="duracao" min={10} max={240} step={5} defaultValue={serie.duracaoMin} required />
        </Campo>
        <SeletorModalidade padrao={serie.modalidade} />
      </div>
      <Acoes aoVoltar={aoVoltar} rotulo="Salvar novo horário" erro={erro} />
    </Formulario>
  )
}

function FormEncerrar({ o, serie, erro, aoVoltar, aoSalvar }: { o: Ocorrencia; serie: ItemComId<SerieAgenda>; erro: string | null; aoVoltar: () => void; aoSalvar: (ultima: string) => Promise<boolean> }) {
  const desde = o.ocorrencia ?? o.data
  const vespera = somarDias(desde, -1)
  return (
    <Formulario
      rascunho={chaveDaFolha(o, 'encerrar')}
      className="folha"
      aoEnviar={(e) => aoSalvar(String(new FormData(e.currentTarget).get('ultima')))}
    >
      <p className="nota">{descreverSerie(serie.dados)}. As semanas depois da data escolhida saem da agenda. Faltas e presenças já registradas continuam.</p>
      <Campo rotulo="Última sessão do horário fixo">
        <input type="date" name="ultima" defaultValue={vespera < serie.dados.inicio ? desde : vespera} required />
      </Campo>
      <Acoes aoVoltar={aoVoltar} rotulo="Encerrar horário fixo" erro={erro} />
    </Formulario>
  )
}

export function AvisoConflito({ choques, dados }: { choques: Ocorrencia[]; dados: DadosAgendaUI }) {
  return (
    <p className="aviso-conflito" role="status">
      Já há sessão nesse horário:{' '}
      {choques
        .map((c) => {
          const p = dados.fichas.get(c.pacienteId)
          return `${c.hora} ${p ? nomeExibido(p) : ''}`.trim()
        })
        .join(', ')}
      .
    </p>
  )
}
