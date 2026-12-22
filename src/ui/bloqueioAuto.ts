// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef } from 'react'

/** Tranca o cofre depois de 10 minutos sem toque nem tecla, ou 10 minutos com o app escondido. */
export const BLOQUEIO_MS = 10 * 60_000

export interface OpcoesBloqueio {
  /** Onde escutar pointerdown, keydown e visibilitychange (o document, no app). */
  alvo: EventTarget
  escondido: () => boolean
  trancar: () => void
  ms?: number
  agora?: () => number
}

/**
 * Liga os dois relógios do bloqueio automático e devolve a função que os desliga.
 * - Sem pointerdown nem keydown por `ms` com o app aberto: tranca.
 * - Escondido (outra aba, app em segundo plano, tela apagada) por `ms`: tranca.
 * O navegador atrasa ou pausa timers em segundo plano e com o computador suspenso, então o tempo também
 * é conferido ao voltar a ficar visível e a cada toque. Texto não salvo não impede: segurança vem antes,
 * e o texto volta depois da senha (ui/rascunho.ts).
 */
export function ligarBloqueio({ alvo, escondido, trancar, ms = BLOQUEIO_MS, agora = Date.now }: OpcoesBloqueio): () => void {
  let ultimaAtividade = agora()
  let escondidoEm: number | null = escondido() ? agora() : null
  let timer: ReturnType<typeof setTimeout> | undefined
  let trancado = false

  const fim = () => {
    if (trancado) return
    trancado = true
    parar()
    trancar()
  }

  const agendar = (inicio: number) => {
    clearTimeout(timer)
    timer = setTimeout(fim, Math.max(0, inicio + ms - agora()))
  }

  const aoAgir = () => {
    if (escondidoEm !== null) return
    if (agora() - ultimaAtividade >= ms) return fim()
    ultimaAtividade = agora()
    agendar(ultimaAtividade)
  }

  const aoMudar = () => {
    if (escondido()) {
      escondidoEm = agora()
      agendar(escondidoEm)
      return
    }
    const desde = escondidoEm
    escondidoEm = null
    if (desde !== null && agora() - desde >= ms) return fim()
    ultimaAtividade = agora()
    agendar(ultimaAtividade)
  }

  const opcoes = { capture: true, passive: true }
  function parar() {
    clearTimeout(timer)
    alvo.removeEventListener('pointerdown', aoAgir, opcoes)
    alvo.removeEventListener('keydown', aoAgir, opcoes)
    alvo.removeEventListener('visibilitychange', aoMudar)
  }

  alvo.addEventListener('pointerdown', aoAgir, opcoes)
  alvo.addEventListener('keydown', aoAgir, opcoes)
  alvo.addEventListener('visibilitychange', aoMudar)
  agendar(escondidoEm ?? ultimaAtividade)
  return parar
}

/** Bloqueio automático enquanto `ativo` (cofre aberto). */
export function useBloqueioAutomatico(ativo: boolean, trancar: () => void): void {
  const ref = useRef(trancar)
  useEffect(() => {
    ref.current = trancar
  })
  useEffect(() => {
    if (!ativo) return
    return ligarBloqueio({ alvo: document, escondido: () => document.visibilityState === 'hidden', trancar: () => ref.current() })
  }, [ativo])
}
