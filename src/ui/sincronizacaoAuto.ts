// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Cofre } from '../cofre/cofre'
import { configurarRelayAutomatico } from '../sync/descoberta'
import { chaveRecusada as lerChaveRecusada, relayConfigurado, sincronizar, ultimaSincronizacao, type ResultadoSync } from '../sync/sincronizar'
import { trocaIncompleta } from '../sync/trocaDeChave'

export interface EstadoSync {
  relay: string | undefined
  rodando: boolean
  ultima: string | undefined
  erro: string | null
  ultimoResultado: ResultadoSync | null
  /** Outro aparelho trocou a chave do cofre: este precisa ler o QR code novo. */
  chaveRecusada: boolean
  /** A chave foi trocada aqui e falta o servidor confirmar. */
  trocaPendente: boolean
  sincronizarAgora: () => Promise<void>
  recarregar: () => Promise<void>
}

export const SyncContexto = createContext<EstadoSync | null>(null)

export function useSync(): EstadoSync {
  const s = useContext(SyncContexto)
  if (!s) throw new Error('useSync fora do provedor')
  return s
}

const INTERVALO_MS = 60_000
const ESPERA_APOS_ALTERACAO_MS = 3_000

/**
 * Sincroniza ao abrir, alguns segundos depois de cada alteração local, a cada minuto e ao voltar a internet.
 * Se o cofre ainda não tem relay, procura um no próprio site antes (o site publicado na Cloudflare já tem).
 */
export function useSincronizacaoAuto(cofre: Cofre): EstadoSync {
  const [relay, setRelay] = useState<string | undefined>()
  const [rodando, setRodando] = useState(false)
  const [ultima, setUltima] = useState<string | undefined>()
  const [erro, setErro] = useState<string | null>(null)
  const [ultimoResultado, setUltimoResultado] = useState<ResultadoSync | null>(null)
  const [chaveRecusada, setChaveRecusada] = useState(false)
  const [trocaPendente, setTrocaPendente] = useState(false)
  const emAndamento = useRef(false)

  const recarregar = useCallback(async () => {
    setRelay(await relayConfigurado(cofre))
    setUltima(await ultimaSincronizacao(cofre))
    const recusada = await lerChaveRecusada(cofre)
    setChaveRecusada(recusada)
    setTrocaPendente(await trocaIncompleta(cofre))
    if (!recusada) setErro(null)
  }, [cofre])

  const sincronizarAgora = useCallback(async () => {
    if (emAndamento.current) return
    if (!(await relayConfigurado(cofre))) return
    emAndamento.current = true
    setRodando(true)
    try {
      setUltimoResultado(await sincronizar(cofre))
      setErro(null)
      setUltima(await ultimaSincronizacao(cofre))
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    } finally {
      setChaveRecusada(await lerChaveRecusada(cofre))
      setTrocaPendente(await trocaIncompleta(cofre))
      emAndamento.current = false
      setRodando(false)
    }
  }, [cofre])

  useEffect(() => {
    void configurarRelayAutomatico(cofre)
      .catch(() => undefined)
      .then(recarregar)
      .then(sincronizarAgora)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void sincronizarAgora()
    }, INTERVALO_MS)
    const aoVoltar = () => void sincronizarAgora()
    window.addEventListener('online', aoVoltar)
    let espera: ReturnType<typeof setTimeout> | undefined
    const sair = cofre.inscrever(() => {
      clearTimeout(espera)
      espera = setTimeout(async () => {
        if ((await cofre.pendentes()).length > 0) void sincronizarAgora()
      }, ESPERA_APOS_ALTERACAO_MS)
    })
    return () => {
      clearInterval(timer)
      clearTimeout(espera)
      window.removeEventListener('online', aoVoltar)
      sair()
    }
  }, [cofre, recarregar, sincronizarAgora])

  return { relay, rodando, ultima, erro, ultimoResultado, chaveRecusada, trocaPendente, sincronizarAgora, recarregar }
}
