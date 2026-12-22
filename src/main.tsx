// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { CofreMudouEmOutraJanela } from './cofre/armazenamento'
import { FalhaAoGravar } from './cofre/cofre'
import { aplicarAparencia, lerAparencia } from './ui/preferenciasAparencia'
import { marcarAtualizacao } from './ui/atualizacao'
import './ui/semHistorico'
import './estilos.css'
import './ui/aparencia.css'

// Antes do primeiro desenho, para a tela não piscar no tema ou tamanho errado.
aplicarAparencia(lerAparencia())

// Gravação que falhou e a tela não tratou: sem o aviso, o formulário fica parado e parece que salvou.
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason instanceof FalhaAoGravar) alert('Não deu para salvar neste aparelho. O que está na tela ainda não foi guardado: confira se há espaço livre e tente de novo.')
  if (e.reason instanceof CofreMudouEmOutraJanela) alert(`${e.reason.message} O que está nesta tela não foi salvo: copie antes de bloquear.`)
})

// No programa de desktop (Tauri) o service worker não é necessário: os arquivos já vêm no instalador.
const noTauri = '__TAURI_INTERNALS__' in window
if (!noTauri && 'serviceWorker' in navigator) {
  // Versão nova fica em espera até não haver nada a perder (ui/atualizacao.ts).
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const atualizar = registerSW({ immediate: true, onNeedRefresh: () => marcarAtualizacao(() => void atualizar(true)) })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
