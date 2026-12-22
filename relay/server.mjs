// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

// Relay de sincronização do Prontuário Livre para hospedar por conta própria (Node, sem dependências).
// O jeito mais simples continua sendo o Worker da Cloudflare (worker/index.ts), que já vem com o site.
// Uso: PORT=8787 DADOS=./dados-relay node relay/server.mjs

import { createServer } from 'node:http'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ErroHttp, LIMITE_CORPO, aplicarEnvelopes, mesmoHash, respostaDeErro, tratarRequisicao } from './nucleo.mjs'
import { ehRotaCaixa, regrasCaixa, tratarCaixa } from './caixas.mjs'

/** Armazém em arquivos: um JSON por cofre, gravado de forma atômica (arquivo temporário + rename). */
export function criarArmazemArquivos(dir) {
  /** cofreId -> { tokenHash, seq, epoca, aposentado, itens: Map<id, { seq, env }> } */
  const cofres = new Map()
  /** Fila por cofre, para gravações não se atropelarem. */
  const filas = new Map()

  const arquivo = (id) => join(dir, `${id}.json`)

  async function carregar(id) {
    if (cofres.has(id)) return cofres.get(id)
    try {
      const salvo = JSON.parse(await readFile(arquivo(id), 'utf8'))
      // Outra requisição pode ter carregado (e já alterado) este cofre enquanto o arquivo era lido.
      if (cofres.has(id)) return cofres.get(id)
      const cofre = { tokenHash: salvo.tokenHash, seq: salvo.seq, epoca: salvo.epoca, aposentado: salvo.aposentado === true, itens: new Map(salvo.itens.map((i) => [i.env.id, i])) }
      cofres.set(id, cofre)
      return cofre
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }

  /**
   * Se a gravação falhar (disco cheio), tira o cofre da memória: ela já tinha o envio, e o reenvio do
   * aparelho receberia "ok" sem nada gravado, perdendo o registro quando o relay reiniciasse.
   */
  async function persistir(id, cofre) {
    try {
      await escrever(id, cofre)
    } catch (e) {
      cofres.delete(id)
      throw e
    }
  }

  async function escrever(id, cofre) {
    await mkdir(dir, { recursive: true })
    const tmp = `${arquivo(id)}.${process.pid}.tmp`
    // flush: força a ida ao disco antes do rename, para uma queda de energia não deixar o arquivo vazio.
    await writeFile(tmp, JSON.stringify({ tokenHash: cofre.tokenHash, seq: cofre.seq, epoca: cofre.epoca, aposentado: cofre.aposentado, itens: [...cofre.itens.values()] }), { flush: true })
    await rename(tmp, arquivo(id))
  }

  function emFila(id, tarefa) {
    const anterior = filas.get(id) ?? Promise.resolve()
    const atual = anterior.then(tarefa, tarefa)
    filas.set(
      id,
      atual.catch(() => {}),
    )
    return atual
  }

  return {
    // A leitura também entra na fila: senão, uma leitura que começou antes de apagar o cofre poderia
    // carregar o arquivo antigo de volta para a memória.
    ler(cofreId, tokenHash, desde, limite) {
      return emFila(cofreId, async () => {
        const cofre = await carregar(cofreId)
        if (!cofre) return null
        if (!mesmoHash(cofre.tokenHash, tokenHash)) return 'proibido'
        if (cofre.aposentado) return 'aposentado'
        const novos = [...cofre.itens.values()].filter((i) => i.seq > desde).sort((a, b) => a.seq - b.seq)
        const pagina = novos.slice(0, limite)
        return {
          envelopes: pagina.map((i) => i.env),
          cursor: pagina.length ? pagina.at(-1).seq : desde,
          maisDados: novos.length > pagina.length,
          ...(cofre.epoca ? { epoca: cofre.epoca } : {}),
        }
      })
    },
    gravar(cofreId, tokenHash, envelopes) {
      return emFila(cofreId, async () => {
        let cofre = await carregar(cofreId)
        if (!cofre) {
          // Primeiro envio registra o token deste cofre. A época nova avisa os aparelhos que o cofre
          // foi apagado e registrado de novo (a numeração recomeça do 1).
          cofre = { tokenHash, seq: 0, epoca: crypto.randomUUID(), itens: new Map() }
          cofres.set(cofreId, cofre)
        } else if (!mesmoHash(cofre.tokenHash, tokenHash)) {
          return 'proibido'
        } else if (cofre.aposentado) {
          return 'aposentado'
        }
        if (aplicarEnvelopes(cofre, envelopes)) await persistir(cofreId, cofre)
        return cofre.seq
      })
    },
    apagar(cofreId, tokenHash) {
      return emFila(cofreId, async () => {
        const cofre = await carregar(cofreId)
        if (!cofre) return null
        if (!mesmoHash(cofre.tokenHash, tokenHash)) return 'proibido'
        if (cofre.aposentado) return 'aposentado'
        cofres.delete(cofreId)
        await rm(arquivo(cofreId), { force: true })
        return true
      })
    },
    aposentar(cofreId, tokenHash, ate) {
      return emFila(cofreId, async () => {
        const cofre = await carregar(cofreId)
        if (cofre && !mesmoHash(cofre.tokenHash, tokenHash)) return 'proibido'
        if (cofre?.aposentado) return true
        if (cofre && ate !== null && cofre.seq > ate) return { cursor: cofre.seq }
        const marca = { tokenHash, seq: 0, aposentado: true, itens: new Map() }
        cofres.set(cofreId, marca)
        await persistir(cofreId, marca)
        return true
      })
    },
  }
}

/** Caixas de entrada do diário da paciente: um JSON por caixa em <dir>/caixas, como os cofres. */
export function criarArmazemCaixas(dir) {
  const pasta = join(dir, 'caixas')
  /** caixaId -> { leitura, escrita, seq, itens: Map<id, { seq, env }> } */
  const caixas = new Map()
  const filas = new Map()

  const arquivo = (id) => join(pasta, `${id}.json`)

  async function carregar(id) {
    if (caixas.has(id)) return caixas.get(id)
    try {
      const salvo = JSON.parse(await readFile(arquivo(id), 'utf8'))
      const caixa = { leitura: salvo.leitura, escrita: salvo.escrita, seq: salvo.seq, itens: new Map(salvo.itens.map((i) => [i.env.id, i])) }
      caixas.set(id, caixa)
      return caixa
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  }

  /** Como nos cofres: gravação que falha tira a caixa da memória, para o reenvio gravar de verdade. */
  async function persistir(id, caixa) {
    try {
      await escrever(id, caixa)
    } catch (e) {
      caixas.delete(id)
      throw e
    }
  }

  async function escrever(id, caixa) {
    await mkdir(pasta, { recursive: true })
    const tmp = `${arquivo(id)}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify({ leitura: caixa.leitura, escrita: caixa.escrita, seq: caixa.seq, itens: [...caixa.itens.values()] }), { flush: true })
    await rename(tmp, arquivo(id))
  }

  /** Todas as operações de uma caixa passam pela mesma fila. */
  function emFila(id, tarefa) {
    const anterior = filas.get(id) ?? Promise.resolve()
    const atual = anterior.then(tarefa, tarefa)
    filas.set(
      id,
      atual.catch(() => {}),
    )
    return atual
  }

  return {
    criar: (caixaId, leitura, escrita) =>
      emFila(caixaId, async () => {
        let caixa = await carregar(caixaId)
        if (caixa && !mesmoHash(caixa.leitura, leitura)) return 'proibido'
        if (!caixa) {
          caixa = { leitura, escrita, seq: 0, itens: new Map() }
          caixas.set(caixaId, caixa)
        }
        caixa.escrita = escrita
        await persistir(caixaId, caixa)
        return true
      }),
    gravar: (caixaId, escrita, envelopes, limite) =>
      emFila(caixaId, async () => {
        const caixa = await carregar(caixaId)
        if (!caixa) return 'inexistente'
        if (!mesmoHash(caixa.escrita, escrita)) return 'proibido'
        const { mudou, cheia } = regrasCaixa.gravar(caixa, envelopes, limite)
        if (mudou) await persistir(caixaId, caixa)
        return cheia ? 'cheia' : caixa.seq
      }),
    ler: (caixaId, leitura, desde, limite) =>
      emFila(caixaId, async () => {
        const caixa = await carregar(caixaId)
        if (!caixa) return null
        if (!mesmoHash(caixa.leitura, leitura)) return 'proibido'
        return regrasCaixa.ler(caixa, desde, limite)
      }),
    apagarAte: (caixaId, leitura, ate) =>
      emFila(caixaId, async () => {
        const caixa = await carregar(caixaId)
        if (!caixa) return null
        if (!mesmoHash(caixa.leitura, leitura)) return 'proibido'
        if (regrasCaixa.apagarAte(caixa, ate)) await persistir(caixaId, caixa)
        return caixa.itens.size
      }),
    trocarLeitura: (caixaId, leitura, nova) =>
      emFila(caixaId, async () => {
        const caixa = await carregar(caixaId)
        if (!caixa) return null
        if (!mesmoHash(caixa.leitura, leitura)) return 'proibido'
        caixa.leitura = nova
        await persistir(caixaId, caixa)
        return true
      }),
    encerrar: (caixaId, leitura) =>
      emFila(caixaId, async () => {
        const caixa = await carregar(caixaId)
        if (!caixa) return null
        if (!mesmoHash(caixa.leitura, leitura)) return 'proibido'
        caixas.delete(caixaId)
        await rm(arquivo(caixaId), { force: true })
        return true
      }),
  }
}

async function lerCorpo(req) {
  const partes = []
  let total = 0
  for await (const parte of req) {
    total += parte.length
    if (total > LIMITE_CORPO) throw new ErroHttp(413, 'Corpo grande demais')
    partes.push(parte)
  }
  return Buffer.concat(partes)
}

/** Converte a requisição do Node numa Request padrão, para o núcleo tratar. */
async function paraRequest(req) {
  const headers = new Headers()
  for (const [nome, valor] of Object.entries(req.headers)) {
    if (Array.isArray(valor)) valor.forEach((v) => headers.append(nome, v))
    else if (valor !== undefined) headers.set(nome, valor)
  }
  const temCorpo = req.method !== 'GET' && req.method !== 'HEAD'
  return new Request(new URL(req.url ?? '/', 'http://relay'), {
    method: req.method,
    headers,
    body: temCorpo ? await lerCorpo(req) : undefined,
  })
}

async function enviar(res, resposta) {
  const headers = Object.fromEntries(resposta.headers)
  // O corpo grande demais não foi lido até o fim: fecha a conexão para o cliente não reaproveitá-la.
  if (resposta.status === 413) headers.connection = 'close'
  res.writeHead(resposta.status, headers)
  res.end(Buffer.from(await resposta.arrayBuffer()))
}

export function criarRelay({ dir = './dados-relay', origem = '*' } = {}) {
  const armazem = criarArmazemArquivos(dir)
  const caixas = criarArmazemCaixas(dir)
  return createServer((req, res) => {
    paraRequest(req)
      .then((request) =>
        ehRotaCaixa(new URL(request.url).pathname) ? tratarCaixa(request, caixas, { origem }) : tratarRequisicao(request, armazem, { origem }),
      )
      .catch((e) => respostaDeErro(e, origem))
      .then((resposta) => enviar(res, resposta))
      .catch((e) => {
        console.error(e)
        if (!res.headersSent) res.writeHead(500)
        res.end()
      })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const porta = Number(process.env.PORT ?? 8787)
  const dir = process.env.DADOS ?? './dados-relay'
  criarRelay({ dir, origem: process.env.ORIGEM ?? '*' }).listen(porta, () => {
    console.log(`Relay do Prontuário Livre ouvindo na porta ${porta}, dados em ${dir}`)
  })
}
