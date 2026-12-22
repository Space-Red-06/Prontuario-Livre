// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

// Worker da Cloudflare: serve o app (arquivos estáticos de dist/) e o relay de sincronização em /api,
// no mesmo endereço. Cada cofre vira um Durable Object com seu próprio SQLite, o que deixa as gravações
// de um cofre em fila naturalmente. Tudo cabe no plano gratuito da Cloudflare.
//
// Só as requisições a /api passam por aqui (run_worker_first no wrangler.jsonc). O resto é arquivo
// estático, servido direto pela Cloudflare sem contar no limite de requisições.

import { DurableObject } from 'cloudflare:workers'
import { tratarRequisicao, type ArmazemRelay, type EnvelopeRelay, type PaginaRelay } from '../relay/nucleo.mjs'
import { ehRotaCaixa, tratarCaixa, type ArmazemCaixas } from '../relay/caixas.mjs'

interface Env {
  ASSETS: Fetcher
  COFRES: DurableObjectNamespace<CofreRelay>
  CAIXAS: DurableObjectNamespace<CaixaRelay>
}

/** Comparação em tempo constante de dois hashes hexadecimais. */
function mesmoHash(a: string | null, b: string): boolean {
  if (!a || a.length !== b.length) return false
  let dif = 0
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return dif === 0
}

export class CofreRelay extends DurableObject<Env> {
  private readonly sql: SqlStorage

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
  }

  /** Um cofre só passa a existir no primeiro envio; uma leitura antes disso não cria nada. */
  private existe(): boolean {
    return this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'envelopes'").toArray().length > 0
  }

  private criarTabelas(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS envelopes (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        hlc TEXT NOT NULL,
        iv TEXT NOT NULL,
        ct TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS envelopes_seq ON envelopes (seq);
    `)
  }

  private meta(chave: string): string | null {
    const linha = this.sql.exec<{ valor: string }>('SELECT valor FROM meta WHERE chave = ?', chave).toArray()[0]
    return linha?.valor ?? null
  }

  private gravarMeta(chave: string, valor: string): void {
    this.sql.exec('INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor', chave, valor)
  }

  private confere(tokenHash: string): boolean {
    const salvo = this.meta('token')
    if (!salvo || salvo.length !== tokenHash.length) return false
    let dif = 0
    for (let i = 0; i < salvo.length; i++) dif |= salvo.charCodeAt(i) ^ tokenHash.charCodeAt(i)
    return dif === 0
  }

  ler(tokenHash: string, desde: number, limite: number): PaginaRelay | 'proibido' | 'aposentado' | null {
    if (!this.existe()) return null
    if (!this.confere(tokenHash)) return 'proibido'
    if (this.aposentado()) return 'aposentado'
    const linhas = this.sql
      .exec<{ id: string; seq: number; hlc: string; iv: string; ct: string }>('SELECT id, seq, hlc, iv, ct FROM envelopes WHERE seq > ? ORDER BY seq LIMIT ?', desde, limite + 1)
      .toArray()
    const pagina = linhas.slice(0, limite)
    const epoca = this.meta('epoca')
    return {
      envelopes: pagina.map(({ id, hlc, iv, ct }) => ({ id, hlc, iv, ct })),
      cursor: pagina.length ? pagina[pagina.length - 1].seq : desde,
      maisDados: linhas.length > limite,
      ...(epoca ? { epoca } : {}),
    }
  }

  gravar(tokenHash: string, envelopes: EnvelopeRelay[]): number | 'proibido' | 'aposentado' {
    return this.ctx.storage.transactionSync(() => {
      if (!this.existe()) {
        // Primeiro envio registra o token deste cofre.
        this.criarTabelas()
        this.gravarMeta('token', tokenHash)
        this.gravarMeta('seq', '0')
        // A época nova avisa os aparelhos que o cofre foi apagado e registrado de novo.
        this.gravarMeta('epoca', crypto.randomUUID())
      } else if (!this.confere(tokenHash)) {
        return 'proibido' as const
      } else if (this.aposentado()) {
        return 'aposentado' as const
      }
      let seq = Number(this.meta('seq') ?? 0)
      for (const { id, hlc, iv, ct } of envelopes) {
        const atual = this.sql.exec<{ hlc: string }>('SELECT hlc FROM envelopes WHERE id = ?', id).toArray()[0]
        if (atual && atual.hlc >= hlc) continue
        seq++
        this.sql.exec(
          'INSERT INTO envelopes (id, seq, hlc, iv, ct) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET seq = excluded.seq, hlc = excluded.hlc, iv = excluded.iv, ct = excluded.ct',
          id,
          seq,
          hlc,
          iv,
          ct,
        )
      }
      this.gravarMeta('seq', String(seq))
      return seq
    })
  }

  /** Apaga o cofre inteiro deste Durable Object. Um envio depois disso registra o cofre de novo. */
  async apagar(tokenHash: string): Promise<true | 'proibido' | 'aposentado' | null> {
    if (!this.existe()) return null
    if (!this.confere(tokenHash)) return 'proibido'
    if (this.aposentado()) return 'aposentado'
    await this.ctx.storage.deleteAll()
    return true
  }

  private aposentado(): boolean {
    return this.meta('aposentado') === '1'
  }

  /** A chave do cofre foi trocada: apaga os envelopes e deixa só a marca, que recusa a chave antiga. */
  aposentar(tokenHash: string, ate: number | null): true | 'proibido' | { cursor: number } {
    return this.ctx.storage.transactionSync(() => {
      if (!this.existe()) {
        this.criarTabelas()
        this.gravarMeta('token', tokenHash)
      } else if (!this.confere(tokenHash)) {
        return 'proibido' as const
      } else if (this.aposentado()) {
        return true as const
      }
      const seq = Number(this.meta('seq') ?? 0)
      if (ate !== null && seq > ate) return { cursor: seq }
      this.sql.exec('DELETE FROM envelopes')
      this.gravarMeta('seq', '0')
      this.gravarMeta('aposentado', '1')
      return true as const
    })
  }
}

/**
 * Caixa de entrada do diário da paciente (docs/DIARIO.md): um Durable Object por caixa, com SQLite próprio.
 * A paciente grava com o token de escrita; a psicóloga lê, apaga o que importou e encerra com o de leitura.
 */
export class CaixaRelay extends DurableObject<Env> {
  private readonly sql: SqlStorage

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
  }

  private existe(): boolean {
    return this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'envelopes'").toArray().length > 0
  }

  private meta(chave: string): string | null {
    return this.sql.exec<{ valor: string }>('SELECT valor FROM meta WHERE chave = ?', chave).toArray()[0]?.valor ?? null
  }

  private gravarMeta(chave: string, valor: string): void {
    this.sql.exec('INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor', chave, valor)
  }

  criar(leitura: string, escrita: string): true | 'proibido' {
    return this.ctx.storage.transactionSync(() => {
      if (!this.existe()) {
        this.sql.exec(`
          CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS envelopes (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, hlc TEXT NOT NULL, iv TEXT NOT NULL, ct TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS envelopes_seq ON envelopes (seq);
        `)
        this.gravarMeta('leitura', leitura)
        this.gravarMeta('seq', '0')
      } else if (!mesmoHash(this.meta('leitura'), leitura)) {
        return 'proibido' as const
      }
      this.gravarMeta('escrita', escrita)
      return true as const
    })
  }

  gravar(escrita: string, envelopes: EnvelopeRelay[], limite: number): number | 'inexistente' | 'proibido' | 'cheia' {
    return this.ctx.storage.transactionSync(() => {
      if (!this.existe()) return 'inexistente' as const
      if (!mesmoHash(this.meta('escrita'), escrita)) return 'proibido' as const
      let seq = Number(this.meta('seq') ?? 0)
      let total = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM envelopes').one().n
      let cheia = false
      for (const { id, hlc, iv, ct } of envelopes) {
        const atual = this.sql.exec<{ hlc: string }>('SELECT hlc FROM envelopes WHERE id = ?', id).toArray()[0]
        if (atual && atual.hlc >= hlc) continue
        if (!atual && total >= limite) {
          cheia = true
          break
        }
        if (!atual) total++
        seq++
        this.sql.exec(
          'INSERT INTO envelopes (id, seq, hlc, iv, ct) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET seq = excluded.seq, hlc = excluded.hlc, iv = excluded.iv, ct = excluded.ct',
          id,
          seq,
          hlc,
          iv,
          ct,
        )
      }
      this.gravarMeta('seq', String(seq))
      return cheia ? ('cheia' as const) : seq
    })
  }

  ler(leitura: string, desde: number, limite: number): PaginaRelay | 'proibido' | null {
    if (!this.existe()) return null
    if (!mesmoHash(this.meta('leitura'), leitura)) return 'proibido'
    const linhas = this.sql
      .exec<{ id: string; seq: number; hlc: string; iv: string; ct: string }>('SELECT id, seq, hlc, iv, ct FROM envelopes WHERE seq > ? ORDER BY seq LIMIT ?', desde, limite + 1)
      .toArray()
    const pagina = linhas.slice(0, limite)
    return {
      envelopes: pagina.map(({ id, hlc, iv, ct }) => ({ id, hlc, iv, ct })),
      cursor: pagina.length ? pagina[pagina.length - 1].seq : desde,
      maisDados: linhas.length > limite,
    }
  }

  apagarAte(leitura: string, ate: number): number | 'proibido' | null {
    if (!this.existe()) return null
    if (!mesmoHash(this.meta('leitura'), leitura)) return 'proibido'
    this.sql.exec('DELETE FROM envelopes WHERE seq <= ?', ate)
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM envelopes').one().n
  }

  trocarLeitura(leitura: string, nova: string): true | 'proibido' | null {
    if (!this.existe()) return null
    if (!mesmoHash(this.meta('leitura'), leitura)) return 'proibido'
    this.gravarMeta('leitura', nova)
    return true
  }

  async encerrar(leitura: string): Promise<true | 'proibido' | null> {
    if (!this.existe()) return null
    if (!mesmoHash(this.meta('leitura'), leitura)) return 'proibido'
    await this.ctx.storage.deleteAll()
    return true
  }
}

function caixas(env: Env): ArmazemCaixas {
  const caixa = (caixaId: string) => env.CAIXAS.get(env.CAIXAS.idFromName(caixaId))
  return {
    criar: (caixaId, leitura, escrita) => caixa(caixaId).criar(leitura, escrita),
    gravar: (caixaId, escrita, envelopes, limite) => caixa(caixaId).gravar(escrita, envelopes, limite),
    ler: (caixaId, leitura, desde, limite) => caixa(caixaId).ler(leitura, desde, limite),
    apagarAte: (caixaId, leitura, ate) => caixa(caixaId).apagarAte(leitura, ate),
    trocarLeitura: (caixaId, leitura, nova) => caixa(caixaId).trocarLeitura(leitura, nova),
    encerrar: (caixaId, leitura) => caixa(caixaId).encerrar(leitura),
  }
}

function armazem(env: Env): ArmazemRelay {
  const cofre = (cofreId: string) => env.COFRES.get(env.COFRES.idFromName(cofreId))
  return {
    ler: (cofreId, tokenHash, desde, limite) => cofre(cofreId).ler(tokenHash, desde, limite),
    gravar: (cofreId, tokenHash, envelopes) => cofre(cofreId).gravar(tokenHash, envelopes),
    apagar: (cofreId, tokenHash) => cofre(cofreId).apagar(tokenHash),
    aposentar: (cofreId, tokenHash, ate) => cofre(cofreId).aposentar(tokenHash, ate),
  }
}

/** Origens do programa de desktop (Tauri): tauri://localhost no Linux e no macOS, tauri.localhost no Windows e no Android. */
const ORIGENS_DESKTOP = new Set(['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'])

/**
 * Valor de Access-Control-Allow-Origin. O app e o diário moram no mesmo endereço do Worker, então a
 * resposta só libera a própria origem, mais o programa de desktop, que fala com o relay de fora.
 */
function origemPermitida(request: Request, propria: string): string {
  const pedida = request.headers.get('Origin')
  return pedida && ORIGENS_DESKTOP.has(pedida) ? pedida : propria
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const { pathname } = url
    const origem = origemPermitida(request, url.origin)
    if (ehRotaCaixa(pathname)) return tratarCaixa(request, caixas(env), { origem })
    if (pathname === '/api' || pathname.startsWith('/api/')) return tratarRequisicao(request, armazem(env), { origem })
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
