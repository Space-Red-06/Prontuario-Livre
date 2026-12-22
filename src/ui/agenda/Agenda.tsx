// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import {
  agoraLocalIso,
  diaCurto,
  diaDaSemana,
  inicioDaSemana,
  NOME_DIA,
  ocorrencias,
  rotuloSemana,
  ROTULO_SITUACAO_AGENDA,
  type Ocorrencia,
} from '../../domain/agenda'
import { hojeLocal, somarDias } from '../../domain/datas'
import { linkWhatsApp, montarMensagem } from '../../domain/lembrete'
import { useCofre } from '../contexto'
import { nomeExibido } from '../Pacientes'
import { chaveRascunho } from '../rascunho'
import { ConfigAgenda } from './ConfigAgenda'
import { atualizada, ocorrenciaComRascunho, salvarMudanca, useConfigAgenda, useDadosAgenda, whatsappDaPaciente, type DadosAgendaUI } from './dados'
import { ExportarIcs } from './ExportarIcs'
import { FolhaOcorrencia } from './FolhaOcorrencia'
import { FormAgendar } from './FormAgendar'
import './agenda.css'

type Painel = { tipo: 'ocorrencia'; o: Ocorrencia } | { tipo: 'agendar'; data?: string } | { tipo: 'config' } | { tipo: 'exportar' } | null

export function Agenda() {
  const cofre = useCofre()
  const dados = useDadosAgenda()
  const hoje = hojeLocal()
  const [segunda, setSegunda] = useState(() => inicioDaSemana(hoje))
  // Com um formulário pela metade, recuperado de um bloqueio, ele já abre.
  const [painel, setPainel] = useState<Painel>(() => {
    if (cofre.rascunho(chaveRascunho('agendar')) !== undefined) return { tipo: 'agendar' }
    if (cofre.rascunho(chaveRascunho('lembretes')) !== undefined) return { tipo: 'config' }
    for (const id of dados.fichas.keys()) {
      const o = ocorrenciaComRascunho(cofre, dados, id)
      if (o) return { tipo: 'ocorrencia', o }
    }
    return null
  })
  const domingo = somarDias(segunda, 6)
  const semana = ocorrencias(dados, segunda, domingo)
  // A mesma janela do contador da navegação e do Resumo (90 dias), para os números baterem.
  const pendentes = ocorrencias(dados, somarDias(hoje, -90), hoje).filter((o) => o.situacao === 'pendente')
  const amanha = somarDias(hoje, 1)
  const deAmanha = ocorrencias(dados, amanha, amanha).filter((o) => o.situacao === 'marcada')
  const ehEstaSemana = segunda === inicioDaSemana(hoje)
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(segunda, i))
  const total = semana.filter((o) => o.situacao !== 'cancelada').length

  return (
    <div className="agenda">
      <div className="barra-titulo">
        <h1 className="titulo-tela">Agenda</h1>
        <button type="button" className="botao" onClick={() => setPainel({ tipo: 'agendar' })}>
          Agendar sessão
        </button>
      </div>

      <div className="agenda-topo-blocos">
        {pendentes.length > 0 && (
          <section className="agenda-bloco agenda-pendentes" aria-labelledby="titulo-pendentes">
            <h2 id="titulo-pendentes">{pendentes.length === 1 ? '1 sessão passada sem registro' : `${pendentes.length} sessões passadas sem registro`}</h2>
            <p className="txt-fraco nota">Marque presença ou falta para o histórico e as cobranças ficarem certos.</p>
            <ul className="agenda-lista">
              {pendentes.map((o) => (
                <li key={o.chave}>
                  <ItemOcorrencia o={o} dados={dados} comData aoAbrir={() => setPainel({ tipo: 'ocorrencia', o })} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {deAmanha.length > 0 && <LembretesDeAmanha lista={deAmanha} dados={dados} />}
      </div>

      <nav className="agenda-semana-nav" aria-label="Semana">
        <button type="button" className="botao-secundario" onClick={() => setSegunda(somarDias(segunda, -7))} aria-label="Semana anterior">
          ‹ <span className="so-largo">Anterior</span>
        </button>
        <div className="agenda-semana-rotulo">
          <h2>{rotuloSemana(segunda)}</h2>
          <span className="txt-fraco">{total === 0 ? 'Nenhuma sessão' : total === 1 ? '1 sessão' : `${total} sessões`}</span>
        </div>
        <button type="button" className="botao-secundario" onClick={() => setSegunda(somarDias(segunda, 7))} aria-label="Próxima semana">
          <span className="so-largo">Próxima</span> ›
        </button>
      </nav>
      {!ehEstaSemana && (
        <p className="agenda-voltar">
          <button type="button" className="botao-link" onClick={() => setSegunda(inicioDaSemana(hoje))}>
            Voltar para esta semana
          </button>
        </p>
      )}

      <ol className="agenda-dias">
        {dias.map((dia) => {
          const doDia = semana.filter((o) => o.data === dia)
          const nomeDia = NOME_DIA[diaDaSemana(dia)]
          return (
            <li key={dia} className={`agenda-dia ${dia === hoje ? 'hoje' : ''} ${doDia.length === 0 ? 'livre' : ''}`}>
              <h3 className="agenda-dia-titulo">
                <span>
                  {nomeDia[0].toUpperCase()}
                  {nomeDia.slice(1)}, {diaCurto(dia, hoje)}
                </span>
                {dia === hoje && <span className="selo">Hoje</span>}
              </h3>
              {doDia.length === 0 ? (
                <p className="vazio agenda-livre">Livre</p>
              ) : (
                <ul className="agenda-lista">
                  {doDia.map((o) => (
                    <li key={o.chave}>
                      <ItemOcorrencia o={o} dados={dados} aoAbrir={() => setPainel({ tipo: 'ocorrencia', o })} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>

      <div className="agenda-rodape">
        <button type="button" className="botao-secundario" onClick={() => setPainel({ tipo: 'exportar' })}>
          Exportar para o calendário
        </button>
        <button type="button" className="botao-secundario" onClick={() => setPainel({ tipo: 'config' })}>
          Lembretes e cobrança
        </button>
      </div>

      {painel?.tipo === 'ocorrencia' && <FolhaOcorrencia ocorrencia={atualizada(dados, painel.o)} aoFechar={() => setPainel(null)} />}
      {painel?.tipo === 'agendar' && <FormAgendar data={painel.data} aoFechar={() => setPainel(null)} />}
      {painel?.tipo === 'config' && <ConfigAgenda aoFechar={() => setPainel(null)} />}
      {painel?.tipo === 'exportar' && <ExportarIcs aoFechar={() => setPainel(null)} />}
    </div>
  )
}

export function ItemOcorrencia({ o, dados, aoAbrir, comData, semNome }: { o: Ocorrencia; dados: DadosAgendaUI; aoAbrir: () => void; comData?: boolean; semNome?: boolean }) {
  const p = dados.fichas.get(o.pacienteId)
  const r = o.registro
  const detalhes = [
    o.situacao !== 'marcada' ? ROTULO_SITUACAO_AGENDA[o.situacao] : null,
    o.modalidade === 'online' ? 'Online' : null,
    r?.remarcadaDe ? 'Remarcada' : null,
    o.situacao === 'falta' && r?.pagamento && r.pagamento.modo !== 'sem-cobranca' ? 'Cobrada' : null,
    o.situacao === 'marcada' && r?.lembreteEm ? 'Lembrete enviado' : null,
  ].filter(Boolean)
  return (
    <button type="button" className={`agenda-item situacao-${o.situacao}`} onClick={aoAbrir}>
      <span className="agenda-hora">
        {comData && <span className="agenda-item-data">{diaCurto(o.data)} </span>}
        {o.hora}
      </span>
      <span className="agenda-item-corpo">
        {!semNome && <span className="agenda-nome">{p ? nomeExibido(p) : 'Paciente'}</span>}
        {detalhes.length > 0 && <span className="agenda-detalhe">{detalhes.join(' · ')}</span>}
      </span>
    </button>
  )
}

function LembretesDeAmanha({ lista, dados }: { lista: Ocorrencia[]; dados: DadosAgendaUI }) {
  const cofre = useCofre()
  const config = useConfigAgenda()
  const amanha = lista[0].data
  const faltam = lista.filter((o) => !o.registro?.lembreteEm).length
  return (
    <section className="agenda-bloco" aria-labelledby="titulo-lembretes">
      <h2 id="titulo-lembretes">Lembretes para amanhã, {NOME_DIA[diaDaSemana(amanha)]}</h2>
      <p className="txt-fraco nota">{faltam === 0 ? 'Todos enviados.' : faltam === 1 ? 'Falta enviar 1.' : `Faltam enviar ${faltam}.`} Cada botão abre o WhatsApp com a mensagem pronta.</p>
      <ul className="agenda-lembretes">
        {lista.map((o) => {
          const p = dados.fichas.get(o.pacienteId)
          const nome = p ? nomeExibido(p) : 'Paciente'
          const msg = montarMensagem(config.mensagemLembrete, { nome, data: o.data, hora: o.hora, modalidade: o.modalidade })
          const enviado = Boolean(o.registro?.lembreteEm)
          return (
            <li key={o.chave} className="agenda-lembrete">
              <span>
                <strong>{o.hora}</strong> {nome}
              </span>
              <a
                className="botao-secundario botao-whatsapp-linha"
                href={linkWhatsApp(whatsappDaPaciente(p), msg)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void salvarMudanca(cofre, o, { lembreteEm: agoraLocalIso() })}
                aria-label={`${enviado ? 'Enviar de novo' : 'Enviar'} lembrete para ${nome}`}
              >
                {enviado ? `Enviado às ${o.registro!.lembreteEm!.slice(11, 16)} ✓` : 'Enviar no WhatsApp'}
              </a>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
