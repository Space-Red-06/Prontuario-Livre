// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import type { DadosConvite } from '../../convite/link'
import { mudancasDoTermo, rotulosModulos } from '../../convite/termo'
import { formatarDia } from '../../domain/datas'
import { diasParaCsv, versaoAceita, type Diario } from '../nucleo'
import { AvisoCrise } from '../componentes'
import { baixar, quando } from '../util'
import { Termo } from './BoasVindas'
import { Instalar } from './Instalar'
import { URL_CODIGO, URL_LICENCA } from '../../ui/Sobre'

interface Props {
  diario: Diario
  /** `termo`: veio do aviso em Registrar para ler o que mudou. */
  foco?: string
  conviteNovo: DadosConvite | null
  aoDescartarConvite: () => void
  aoSair: () => void
}

export function Sobre({ diario, foco, conviteNovo, aoDescartarConvite, aoSair }: Props) {
  const c = diario.config
  const quem = c.nomeProfissional || 'quem acompanha você'
  const mudancas = mudancasDoTermo(versaoAceita(c))
  const [pendentes, setPendentes] = useState<number | null>(null)
  const [ultimo, setUltimo] = useState<string | undefined>()
  const [encerrado, setEncerrado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const atualizar = async () => {
    setPendentes(await diario.pendentes())
    setUltimo(await diario.ultimoEnvio())
    setEncerrado(await diario.encerrado())
  }

  useEffect(() => {
    void atualizar()
    return diario.inscrever(() => void atualizar())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diario])

  const termoRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (foco !== 'termo' || !termoRef.current) return
    termoRef.current.scrollIntoView({ block: 'start' })
    termoRef.current.focus({ preventScroll: true })
    void diario.marcarTermoVisto()
  }, [diario, foco])

  async function sair(motivo: string) {
    if (!confirm(motivo)) return
    await diario.sair()
    aoSair()
  }

  return (
    <main className="d-pagina d-com-nav">
      <header className="d-cabecalho">
        <h1>Privacidade e envio</h1>
        <p className="d-sub">Diário com {quem}, desde {formatarDia(c.aceitoEm.slice(0, 10))}.</p>
      </header>

      {conviteNovo && (
        <section className="d-cartao" aria-label="Convite novo">
          <h2>Você abriu um convite novo</h2>
          <p>
            Este celular já tem um diário{encerrado ? ', e o convite dele foi encerrado' : ''}. Para usar o convite novo, saia do diário atual: os registros guardados
            aqui são apagados, e o que já foi enviado continua no prontuário.
          </p>
          <div className="d-acoes">
            <button type="button" className="d-botao-sec" onClick={aoDescartarConvite}>
              Manter o diário atual
            </button>
            <button type="button" className="d-botao" onClick={() => void sair('Sair do diário atual e usar o convite novo? Os registros deste celular serão apagados.')}>
              Usar o convite novo
            </button>
          </div>
        </section>
      )}

      <section className="d-cartao" aria-label="Envio">
        <h2>Envio</h2>
        {encerrado ? (
          <p className="d-aviso">{quem.charAt(0).toUpperCase() + quem.slice(1)} encerrou este convite. Nada mais é enviado. Você ainda pode ver e exportar seus registros.</p>
        ) : pendentes === null ? null : pendentes > 0 ? (
          <p className="d-aviso">
            {pendentes === 1 ? '1 registro aguardando' : `${pendentes} registros aguardando`} internet para ser enviado.
          </p>
        ) : (
          <p className="d-ok">Tudo enviado{ultimo ? `, ${quando(ultimo)}` : ''}.</p>
        )}
        {!encerrado && pendentes !== null && pendentes > 0 && (
          <button
            type="button"
            className="d-botao-sec"
            disabled={enviando}
            onClick={async () => {
              setEnviando(true)
              setErro(null)
              try {
                await diario.enviar()
              } catch {
                setErro('Sem conexão agora. O app tenta de novo sozinho.')
              } finally {
                setEnviando(false)
              }
            }}
          >
            {enviando ? 'Enviando…' : 'Enviar agora'}
          </button>
        )}
        {erro && <p className="d-erro">{erro}</p>}
        <p className="d-fraco">O que é compartilhado: {rotulosModulos(c.modulos).join(', ').toLowerCase()} e a nota, se você escrever.</p>
      </section>

      <section className="d-cartao" aria-label="Instalação e lembrete">
        <Instalar />
      </section>

      {mudancas.length > 0 && (
        <section ref={termoRef} tabIndex={-1} className="d-cartao" aria-label="Mudança no termo">
          <h2>O termo mudou depois do seu aceite</h2>
          {mudancas.map((m) => (
            <p key={m}>{m}</p>
          ))}
          <p>Se não concordar, fale com {quem} ou saia do diário, no fim desta página.</p>
        </section>
      )}

      <details className="d-cartao d-recolhivel">
        <summary>{mudancas.length > 0 ? 'Termo atual' : 'Termo que você aceitou'}</summary>
        <div className="d-recolhivel-corpo">
          <p className="d-fraco">{mudancas.length > 0 ? 'Versão anterior aceita' : 'Aceito'} em {new Date(c.aceitoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.</p>
          <Termo convite={c} />
        </div>
      </details>

      <section className="d-cartao" aria-label="Seus registros">
        <h2>Seus registros</h2>
        <p>Baixe tudo o que você registrou neste celular numa planilha (CSV).</p>
        <button
          type="button"
          className="d-botao-sec"
          disabled={diario.todosOsDias().length === 0}
          onClick={() => baixar(`meu-diario-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + diasParaCsv(diario.todosOsDias()), 'text/csv;charset=utf-8')}
        >
          Exportar meus registros
        </button>
      </section>

      <section className="d-cartao" aria-label="Sair do diário">
        <h2>Sair do diário</h2>
        <p>
          O envio para na hora e os registros deste celular são apagados (exporte antes, se quiser). O que já chegou ao prontuário continua lá; você pode pedir a{' '}
          {quem} para ver ou corrigir.
        </p>
        <button type="button" className="d-botao-perigo" onClick={() => void sair('Sair do diário? O envio para e os registros deste celular serão apagados.')}>
          Sair do diário
        </button>
      </section>

      <section className="d-cartao" aria-label="Sobre este app">
        <h2>Sobre este app</h2>
        <p className="d-fraco">
          Software livre, licença{' '}
          <a href={URL_LICENCA} target="_blank" rel="noopener noreferrer">
            GNU AGPL versão 3 ou posterior
          </a>
          , sem garantia de qualquer tipo.{' '}
          <a href={URL_CODIGO} target="_blank" rel="noopener noreferrer">
            Código-fonte
          </a>
          .
        </p>
      </section>

      <AvisoCrise />
    </main>
  )
}
