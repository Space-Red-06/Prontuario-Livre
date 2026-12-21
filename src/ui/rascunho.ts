// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState } from 'react'
import { useCofre } from './contexto'

const ESPERA_MS = 800

export const chaveDaSessao = (pacienteId: string, id?: string) => `sessao|${pacienteId}|${id ?? 'nova'}`
export const chaveDoDocumento = (pacienteId: string, modelo: string) => `documento|${pacienteId}|${modelo}`

/**
 * Guarda no cofre, cifrado, o que está escrito e ainda não foi salvo. Volta quando o app tranca sozinho no
 * meio do texto ou é fechado pelo sistema em segundo plano. Sair da tela com o cofre aberto (salvar, cancelar
 * ou confirmar "Sair mesmo assim?") apaga.
 */
export function useRascunho<T>(chave: string): { recuperado: T | undefined; anotar: (valor: T | null) => void } {
  const cofre = useCofre()
  const [recuperado] = useState(() => cofre.rascunho<T>(chave))
  const pendente = useRef<{ valor: T | null } | null>(null)
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined)
  const montado = useRef(false)

  const gravar = useCallback(() => {
    clearTimeout(relogio.current)
    const p = pendente.current
    pendente.current = null
    if (p) void cofre.guardarRascunho(chave, p.valor).catch(() => undefined)
  }, [cofre, chave])

  const anotar = useCallback(
    (valor: T | null) => {
      pendente.current = { valor }
      clearTimeout(relogio.current)
      relogio.current = setTimeout(gravar, ESPERA_MS)
    },
    [gravar],
  )

  useEffect(() => {
    montado.current = true
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') gravar()
    }
    document.addEventListener('visibilitychange', aoEsconder)
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder)
      montado.current = false
      if (cofre.fechado) return gravar()
      // Um instante depois, porque o StrictMode desmonta e monta de novo na mesma hora.
      setTimeout(() => {
        if (montado.current) return
        pendente.current = { valor: null }
        gravar()
      }, 0)
    }
  }, [cofre, gravar])

  return { recuperado, anotar }
}

/** useState que sobrevive ao bloqueio (ver useRascunho). O terceiro valor diz se veio de um rascunho. */
export function useEstadoComRascunho<T>(chave: string, inicial: () => T): [T, (novo: T) => void, boolean] {
  const { recuperado, anotar } = useRascunho<T>(chave)
  const [valor, setValor] = useState<T>(() => recuperado ?? inicial())
  const mudar = (novo: T) => {
    setValor(novo)
    anotar(novo === '' ? null : novo)
  }
  return [valor, mudar, recuperado !== undefined]
}
