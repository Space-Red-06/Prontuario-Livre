// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Depois de a tela ser desenhada e de o navegador acertar a rolagem (a página pode ter encolhido). */
export function depoisDeDesenhar(f: () => void): () => void {
  let id = requestAnimationFrame(() => (id = requestAnimationFrame(f)))
  return () => cancelAnimationFrame(id)
}

/**
 * Rola até `el` só se ele estiver fora da vista. O que o topo, as abas e a barra de baixo cobrem conta como
 * fora: essas alturas vêm do `scroll-margin` do elemento (`.na-vista` em estilos.css).
 */
export function mostrar(el: HTMLElement): void {
  const { top, bottom } = el.getBoundingClientRect()
  const estilo = getComputedStyle(el)
  const acima = top < (parseFloat(estilo.scrollMarginTop) || 0)
  if (acima || bottom > window.innerHeight - (parseFloat(estilo.scrollMarginBottom) || 0)) el.scrollIntoView({ block: acima ? 'start' : 'end' })
}

/** Leva a pessoa ao primeiro texto recuperado da tela. */
export function irAoRecuperado(): void {
  const aviso = document.querySelector<HTMLElement>('[data-recuperado]')
  if (!aviso) return
  aviso.scrollIntoView({ block: 'start' })
  // Sem tirar o foco de um campo do próprio formulário (o da evolução, por exemplo).
  if (!aviso.closest('form')?.contains(document.activeElement)) aviso.focus({ preventScroll: true })
}
