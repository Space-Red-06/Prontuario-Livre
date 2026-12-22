// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Imprime só a área de <Impressao>. O título vira o nome sugerido do PDF. */
export function imprimir(titulo?: string): void {
  const raiz = document.documentElement
  const tituloAntes = document.title
  // O título vira o nome sugerido do PDF.
  if (titulo) document.title = titulo
  raiz.classList.add('imprimindo')
  const fim = () => {
    raiz.classList.remove('imprimindo')
    document.title = tituloAntes
    window.removeEventListener('afterprint', fim)
  }
  window.addEventListener('afterprint', fim)
  window.print()
  // Safari às vezes não dispara afterprint.
  setTimeout(fim, 60_000)
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Sobe os títulos para que o primeiro seja h1 (a prévia dentro da tela começa num nível mais baixo). */
function titulosDesdeH1(html: string): string {
  const niveis = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]))
  const delta = niveis.length ? Math.min(...niveis) - 1 : 0
  return delta ? html.replace(/<(\/?)h([1-6])([\s>])/g, (_, barra: string, n: string, fim: string) => `<${barra}h${Number(n) - delta}${fim}`) : html
}

/** Página HTML independente (abre em qualquer navegador e no Word), com o estilo de impressão embutido. */
export function paginaHtml(titulo: string, corpoHtml: string): string {
  corpoHtml = titulosDesdeH1(corpoHtml)
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)}</title><style>
body{font-family:Georgia,'Times New Roman',serif;color:#111;max-width:46rem;margin:2rem auto;padding:0 1.25rem;line-height:1.5}
h1,.doc-titulo{font-size:1.35rem;text-align:center;margin:0 0 1.5rem}.doc-secao-titulo{font-size:1.05rem;margin:1.4rem 0 .4rem;border-bottom:1px solid #999}
.doc-sessao-titulo{margin:.8rem 0 .2rem;font-size:.95rem}p{margin:.3rem 0;white-space:pre-wrap}dl{margin:.3rem 0}dl div{display:flex;gap:.5rem}dt{font-weight:bold}dd{margin:0}
.doc-campo-titulo{margin-top:.6rem}.doc-local{margin-top:2rem}.doc-assinatura{margin-top:3rem;text-align:center}.doc-linha-assinatura{border-top:1px solid #111;width:16rem;margin:0 auto .3rem}
.doc-rodape{margin-top:2rem;font-size:.8rem;color:#444;border-top:1px solid #ccc;padding-top:.5rem}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:.3rem .5rem;text-align:left}
@page{margin:2cm}.doc-secao-titulo,.doc-sessao-titulo,.doc-campo-titulo{break-after:avoid}
</style></head><body>${corpoHtml}</body></html>`
}
