// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

// O navegador guarda o que se digita em campos de texto para sugerir depois, em texto puro e fora do cofre:
// nome, CPF e medicação da paciente apareceriam em outro site ou para outra pessoa no mesmo computador.
// Vale para todo campo que não declara `autocomplete`, inclusive os que forem criados depois.
document.addEventListener(
  'focusin',
  (e) => {
    const el = e.target
    if (el instanceof HTMLInputElement && !el.hasAttribute('autocomplete')) el.setAttribute('autocomplete', 'off')
  },
  true,
)

export {}
