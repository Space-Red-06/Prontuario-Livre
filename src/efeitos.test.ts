// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// O React guarda o que o efeito devolve e chama na limpeza. Sem chaves, `() => window.scrollTo(0, 0)` devolve
// uma Promise no Chrome 150, e a tela fica em branco na troca seguinte. O TypeScript não vê: o tipo ainda é void.
it('todo efeito tem chaves: o que ele devolve é sempre escrito com return', () => {
  const semChaves = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((a) => /\.tsx?$/.test(a) && !/\.test\.tsx?$/.test(a))
    .flatMap((a) => [...readFileSync(`src/${a}`, 'utf8').matchAll(/use\w*Effect\(\s*\(\) =>\s*[^\s{].*/g)].map((m) => `${a}: ${m[0]}`))
  expect(semChaves).toEqual([])
})
