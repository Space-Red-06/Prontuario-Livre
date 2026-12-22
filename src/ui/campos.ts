// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Valores dos campos de um formulário pelo `name`: texto, opção marcada (rádio) ou "1"/"" (caixa). */
export type Campos = Record<string, string>

type Campo = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

// Senha nunca vai para o rascunho, nem cifrada.
const FORA = ['password', 'file', 'hidden', 'submit', 'button', 'reset', 'image']

function camposDe(form: HTMLFormElement): Campo[] {
  return [...form.querySelectorAll<Campo>('input[name], select[name], textarea[name]')].filter((c) => !FORA.includes(c.type))
}

export function lerCampos(form: HTMLFormElement): Campos {
  const out: Campos = {}
  for (const c of camposDe(form)) {
    if (c instanceof HTMLInputElement && c.type === 'radio') out[c.name] = c.checked ? c.value : (out[c.name] ?? '')
    else if (c instanceof HTMLInputElement && c.type === 'checkbox') out[c.name] = c.checked ? '1' : ''
    else out[c.name] = c.value
  }
  return out
}

/** Só o que difere de quando o formulário abriu: o resto pode ter mudado em outro aparelho. null se nada mudou. */
export function mudancas(base: Campos, agora: Campos): Campos | null {
  const diferentes = Object.entries(agora).filter(([k, v]) => v !== (base[k] ?? ''))
  return diferentes.length ? Object.fromEntries(diferentes) : null
}

/** Escreve num campo como se a pessoa tivesse digitado, para o estado do React acompanhar. */
function escrever(c: Campo, valor: string) {
  if (c instanceof HTMLInputElement && (c.type === 'radio' || c.type === 'checkbox')) return c.click()
  const proto = c instanceof HTMLTextAreaElement ? HTMLTextAreaElement : c instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(c, valor)
  c.dispatchEvent(new Event('input', { bubbles: true }))
  c.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Põe os valores de volta e abre o que os escondia. Devolve true quando não faltou nenhum. */
export function aplicarCampos(form: HTMLFormElement, campos: Campos): boolean {
  for (const c of camposDe(form)) {
    const valor = campos[c.name]
    if (valor === undefined) continue
    for (let d = c.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
    const marcavel = c instanceof HTMLInputElement && (c.type === 'radio' || c.type === 'checkbox')
    const certo = marcavel ? (c.type === 'radio' ? c.checked || c.value !== valor : c.checked === (valor === '1')) : c.value === valor
    if (!certo) escrever(c, valor)
  }
  const agora = lerCampos(form)
  return Object.entries(campos).every(([k, v]) => agora[k] === v)
}
