// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef } from 'react'

/**
 * Abaixo de 400 px o seletor de visões vira uma linha com rolagem horizontal (DESIGN.md, Navegação).
 * As abas da paciente rolam do mesmo jeito quando o texto ampliado não cabe.
 * Este gancho rola só o seletor para o chip ativo ficar visível ao abrir e a cada troca, sem mexer na página.
 */
export function useChipAtivoVisivel<T extends HTMLElement>(chave: unknown) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const caixa = ref.current
    const ativo = caixa?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-current]')
    if (!caixa || !ativo || caixa.scrollWidth <= caixa.clientWidth) return
    const esq = ativo.getBoundingClientRect().left - caixa.getBoundingClientRect().left + caixa.scrollLeft
    const dir = esq + ativo.offsetWidth
    if (esq < caixa.scrollLeft) caixa.scrollLeft = esq - 16
    else if (dir > caixa.scrollLeft + caixa.clientWidth) caixa.scrollLeft = dir - caixa.clientWidth + 16
  }, [chave])
  return ref
}
