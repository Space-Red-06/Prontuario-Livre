// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import 'fake-indexeddb/auto'
import { act, createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gerarParConvite, gerarSegredoConvite } from '../convite/cripto'
import { hojeLocal, somarDias } from '../domain/datas'
import App from './App'
import { Aparelho, type ConfigDiario } from './nucleo'

const PIN = '432165'
const hoje = hojeLocal()
let raiz: Root
let adiantado = 0
const rolouAte: Element[] = []

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)
const pausa = (ms: number) => act(async () => new Promise<void>((r) => setTimeout(r, ms)))
async function ate<T>(f: () => T | null | undefined | false): Promise<T> {
  const limite = performance.now() + 4000
  for (;;) {
    const v = f()
    if (v) return v
    if (performance.now() > limite) throw new Error(`Não apareceu: ${f}\n${document.body.textContent?.slice(0, 600)}`)
    await pausa(10)
  }
}
const escrever = (el: HTMLInputElement | HTMLTextAreaElement, valor: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, valor)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const clicar = async (texto: string) => {
  const b = await ate(() => [...document.querySelectorAll<HTMLElement>('button, a')].find((x) => (x.getAttribute('aria-label') ?? x.textContent)?.trim() === texto))
  await act(async () => b.click())
}
const mostrar = async (visivel: boolean) => {
  Object.defineProperty(document, 'visibilityState', { value: visivel ? 'visible' : 'hidden', configurable: true })
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
  await pausa(20)
}
const nota = () => ate(() => $<HTMLTextAreaElement>('textarea'))
async function entrarComPin() {
  const campo = await ate(() => $<HTMLInputElement>('input[type=password]'))
  await escrever(campo, PIN)
  await act(async () => campo.form!.requestSubmit())
}

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  adiantado = 0
  const agora = Date.now.bind(Date)
  vi.spyOn(Date, 'now').mockImplementation(() => agora() + adiantado)
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('sem internet')))
  vi.stubGlobal('confirm', () => true)
  // Promise, como no Chrome 150 em diante.
  vi.stubGlobal('scrollTo', () => Promise.resolve())
  Element.prototype.scrollIntoView = function (this: Element) {
    rolouAte.push(this)
    return Promise.resolve()
  } as Element['scrollIntoView']
  rolouAte.length = 0
  document.body.innerHTML = '<div id="raiz"></div>'
  window.location.hash = ''
  const aparelho = new Aparelho({ iteracoes: 1000 })
  await aparelho.apagar()
  await aparelho.aceitar({ segredo: gerarSegredoConvite(), publica: (await gerarParConvite()).publica, relay: 'https://app.exemplo/api', modulos: ['sono'], nomeProfissional: 'Ana' }, PIN)
  // Aceito antes da versão 3 do termo.
  const { versaoTermo: _, ...config } = (await aparelho.db.meta.get('config'))!.valor as ConfigDiario
  await aparelho.db.meta.put({ chave: 'config', valor: config })
  raiz = createRoot($('#raiz')!)
  await act(async () => raiz.render(createElement(StrictMode, null, createElement(App))))
  await entrarComPin()
})

afterEach(async () => {
  await act(async () => raiz.unmount())
  await pausa(20)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('dia preenchido e não salvo', () => {
  it('volta depois do PIN, no dia certo, e some ao salvar', async () => {
    await nota()
    await clicar('Dia anterior')
    await escrever(await nota(), 'ontem foi pesado')
    await mostrar(false)
    adiantado += 6 * 60_000
    await mostrar(true)
    await entrarComPin()
    expect((await nota()).value).toBe('ontem foi pesado')
    expect($('.d-navdata')?.textContent).toContain('Ontem')
    expect(document.body.textContent).toContain('Recuperado do que você preencheu')
    const guardado = await new Aparelho({ iteracoes: 1000 }).db.meta.get(`rascunho:${somarDias(hoje, -1)}`)
    expect(JSON.stringify(guardado)).not.toContain('pesado')

    await clicar('Salvar dia')
    await ate(() => document.body.textContent!.includes('Salvo no celular'))
    const reaberto = await new Aparelho({ iteracoes: 1000 }).abrir(PIN)
    expect([reaberto.dia(somarDias(hoje, -1))?.nota, reaberto.diasComRascunho()]).toEqual(['ontem foi pesado', []])
  })

  it('sobrevive a uma ida ao Histórico; "Sair sem salvar" descarta', async () => {
    await escrever(await nota(), 'pela metade')
    await clicar('Histórico')
    await ate(() => !$('textarea'))
    await clicar('Registrar')
    expect((await nota()).value).toBe('pela metade')
    await clicar('Dia anterior')
    await clicar('Dia seguinte')
    expect((await nota()).value).toBe('')
  })
})

describe('mudança no termo depois do aceite', () => {
  it('aparece em Registrar, leva ao cartão e some depois de aberta', async () => {
    await nota()
    expect(document.body.textContent).toContain('O termo do diário mudou depois do seu aceite.')
    await clicar('Veja o que mudou')
    const cartao = await ate(() => $('[aria-label="Mudança no termo"]'))
    expect(cartao.textContent).toContain('20 anos')
    expect(rolouAte).toContain(cartao)
    await pausa(30)
    await clicar('Registrar')
    await nota()
    expect(document.body.textContent).not.toContain('O termo do diário mudou')
  })
})
