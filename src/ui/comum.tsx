// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, type ReactNode } from 'react'
import { formatarDia } from '../domain/datas'
import { ehDesktop } from './plataforma'
import { depoisDeDesenhar, irAoRecuperado, mostrar } from './vista'

export function Campo({ rotulo, children, dica }: { rotulo: string; children: ReactNode; dica?: string }) {
  return (
    <label className="campo">
      <span className="campo-rotulo">{rotulo}</span>
      {children}
      {dica && <span className="campo-dica">{dica}</span>}
    </label>
  )
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="vazio">{children}</p>
}

/**
 * Texto que voltou de um rascunho (ui/rascunho.ts): a tela rola até aqui, porque o formulário pode estar no fim dela.
 * `solto`: fora de um `Formulario`, é o aviso que marca a tela como não salva (ui/textoNaoSalvo.ts).
 */
export function AvisoRascunho({ solto = true }: { solto?: boolean }) {
  useEffect(() => {
    return depoisDeDesenhar(irAoRecuperado)
  }, [])
  return (
    <p className="aviso-discreto na-vista" role="status" tabIndex={-1} data-nao-salvo={solto || undefined} data-recuperado>
      Recuperado do que você tinha escrito quando o app bloqueou ou fechou. Ainda não foi salvo.
    </p>
  )
}

/** Resultado de uma ação, junto do botão que a pediu. Aparece na vista, mesmo que a página encolha. `vez` muda a cada resultado. */
export function Resultado({ texto, erro = false, aviso = false, vez }: { texto: string; erro?: boolean; aviso?: boolean; vez?: unknown }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    return depoisDeDesenhar(() => ref.current && mostrar(ref.current))
  }, [texto, vez])
  return (
    <p ref={ref} className={`${erro ? 'erro' : aviso ? 'aviso-texto' : 'ok-texto'} resultado na-vista`} role={erro ? 'alert' : 'status'}>
      {texto}
    </p>
  )
}

export function Dia({ dia }: { dia?: string }) {
  return <>{dia ? formatarDia(dia) : '—'}</>
}

export function Secao({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="secao">
      <header className="secao-topo">
        <h2>{titulo}</h2>
        {acao}
      </header>
      {children}
    </section>
  )
}

/** Lê um formulário como objeto de textos, tirando campos vazios. */
export function lerFormulario(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of new FormData(form).entries()) {
    if (typeof v === 'string' && v.trim() !== '') out[k] = v.trim()
  }
  return out
}

/**
 * Salva um arquivo. No navegador, baixa. No programa (Tauri, inclusive o APK do Android, cujo WebView
 * ignora o download por link), abre o "Salvar como" do sistema e grava o arquivo escolhido. Devolve
 * true só quando o arquivo foi entregue: false se a pessoa cancelou ou a gravação falhou (com aviso).
 */
export async function baixarArquivo(nome: string, conteudo: string, tipo = 'application/json'): Promise<boolean> {
  if (ehDesktop()) {
    try {
      const [{ save }, { writeTextFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')])
      const extensao = nome.includes('.') ? nome.split('.').pop()! : ''
      const caminho = await save({ defaultPath: nome, filters: extensao ? [{ name: extensao.toUpperCase(), extensions: [extensao] }] : undefined })
      if (!caminho) return false
      await writeTextFile(caminho, conteudo)
      return true
    } catch (e) {
      alert(`Não deu para salvar o arquivo: ${e instanceof Error ? e.message : String(e)}`)
      return false
    }
  }
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
