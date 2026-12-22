// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { deBase64Url, paraBase64Url } from '../cofre/base64'
import { segredoValido } from '../cofre/cripto'

/**
 * O QR code de pareamento é um link do próprio app com a chave do cofre e o endereço do relay
 * depois do "#". O navegador não envia essa parte ao servidor do site.
 */

export interface DadosPareamento {
  chave: Uint8Array<ArrayBuffer>
  relay: string | null
}

export function criarLinkPareamento(baseApp: string, chave: Uint8Array, relay: string | null): string {
  const params = new URLSearchParams({ k: paraBase64Url(chave) })
  if (relay) params.set('r', relay)
  return `${baseApp.split('#')[0]}#/parear?${params.toString()}`
}

export function lerLinkPareamento(hashOuLink: string): DadosPareamento | null {
  const hash = hashOuLink.includes('#') ? hashOuLink.slice(hashOuLink.indexOf('#') + 1) : hashOuLink
  const [rota, consulta = ''] = hash.split('?')
  if (rota !== '/parear') return null
  const params = new URLSearchParams(consulta)
  const k = params.get('k')
  if (!k) return null
  let chave: Uint8Array<ArrayBuffer>
  try {
    chave = deBase64Url(k)
  } catch {
    return null
  }
  if (!segredoValido(chave)) return null
  return { chave, relay: params.get('r') }
}
