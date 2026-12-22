// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { guardarAbertos } from './rascunho'
import { ir } from './rotas'

type CampoTexto = HTMLTextAreaElement | HTMLInputElement
const SELETOR = 'textarea, input[type=text], input:not([type])'

// O React copia `value` para `defaultValue` nos campos controlados, então comparar com `defaultValue` não basta.
// Guardamos o valor do campo quando ele recebe o foco e quando o formulário é enviado.
const base = new WeakMap<Element, string>()
// Formulários com rádio ou caixa marcada e ainda não enviados (escala pela metade, registro do dia).
const marcados = new WeakSet<HTMLFormElement>()

if (typeof document !== 'undefined') {
  document.addEventListener(
    'focusin',
    (e) => {
      const el = e.target as Element
      if (el.matches?.(SELETOR) && !base.has(el)) base.set(el, (el as CampoTexto).value)
    },
    true,
  )
  document.addEventListener(
    'change',
    (e) => {
      const el = e.target as HTMLInputElement
      if ((el.type === 'radio' || el.type === 'checkbox') && el.form) marcados.add(el.form)
    },
    true,
  )
  document.addEventListener(
    'submit',
    (e) => {
      const form = e.target as HTMLFormElement
      const antes = new Map([...form.querySelectorAll<CampoTexto>(SELETOR)].map((el) => [el, base.get(el)] as const))
      const tinhaMarca = marcados.delete(form)
      antes.forEach((_, el) => base.set(el, el.value))
      // Formulário recusado (mensagem de erro na tela): o que foi digitado continua sem salvar.
      setTimeout(() => {
        if (!form.isConnected || !form.querySelector('.erro, [role=alert]')) return
        antes.forEach((v, el) => (v === undefined ? base.delete(el) : base.set(el, v)))
        if (tinhaMarca) marcados.add(form)
      }, 0)
    },
    true,
  )
}

/** Texto digitado (ou formulário marcado) e ainda não salvo dentro de `raiz` (padrão: a área de conteúdo da tela). */
export function temTextoNaoSalvo(raiz: ParentNode | null = document.querySelector('.conteudo')): boolean {
  if (!raiz) return false
  // Formulário com campo mudado (ui/Formulario.tsx) ou texto recuperado de um rascunho.
  if (raiz.querySelector('[data-nao-salvo]')) return true
  const texto = [...raiz.querySelectorAll<CampoTexto>(SELETOR)].some((el) => el.value.trim() !== '' && el.value !== (base.has(el) ? base.get(el) : el.defaultValue))
  return texto || [...raiz.querySelectorAll('form')].some((f) => marcados.has(f))
}

const semHash = (h: string) => h.replace(/^#/, '')
let liberado: string | null = null

/** Navega sem perguntar (a própria tela garante que nada se perde, como um novo pedido para a aba aberta). */
export function irSemAviso(caminho: string): void {
  if (semHash(caminho) !== semHash(window.location.hash)) liberado = semHash(caminho)
  ir(caminho)
}

const PERGUNTA = 'Há texto não salvo nesta tela. Se você sair, ele é apagado. Sair mesmo assim?'

/** Navega, mas pergunta antes se a tela tem texto não salvo (some ao trocar de tela ou de paciente). */
export function irComAviso(caminho: string, raiz?: ParentNode | null): void {
  if (temTextoNaoSalvo(raiz) && !confirm(PERGUNTA)) return
  irSemAviso(caminho)
}

/** Para um desvio que o próprio app chama no meio da escrita: vai sem perguntar, e o texto espera na tela de origem. */
export function irGuardando(caminho: string): void {
  if (guardarAbertos()) irSemAviso(caminho)
  else irComAviso(caminho)
}

// Qualquer outra troca de endereço (voltar do navegador, links que chamam `ir` direto) passa por aqui antes
// de a tela mudar. Registrado ao carregar o módulo, roda antes dos ouvintes de `useRota`.
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', (e) => {
    const ok = liberado === semHash(window.location.hash) || !temTextoNaoSalvo() || confirm(PERGUNTA)
    liberado = null
    if (!ok) history.replaceState(history.state, '', e.oldURL)
  })
}

// Fechar a aba, recarregar ou sair do app com texto pela metade: o navegador mostra o aviso dele.
// No programa de desktop fica de fora: lá o beforeunload pode impedir a janela de fechar sem mostrar aviso.
if (typeof window !== 'undefined' && !('__TAURI_INTERNALS__' in window)) {
  window.addEventListener('beforeunload', (e) => {
    if (!temTextoNaoSalvo()) return
    e.preventDefault()
    e.returnValue = ''
  })
}
