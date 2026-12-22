// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import 'fake-indexeddb/auto'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { criarRelay } from '../../relay/server.mjs'
import { ArmazenamentoIndexedDB } from '../cofre/armazenamento'
import { BackupComOutraChave, Cofre } from '../cofre/cofre'
import { SenhaIncorreta } from '../cofre/cripto'
import { lerLinkConvite } from '../convite/link'
import { ClienteCaixa } from '../convite/caixa'
import { identidadeCaixa } from '../convite/cripto'
import { Aparelho } from '../diario/nucleo'
import type { Paciente, Sessao } from '../domain/tipos'
import { conviteAtivo, criarConvite, linkDoConvite, receberDiarios } from './caixas'
import { ClienteRelay } from './cliente'
import { criarLinkPareamento, lerLinkPareamento } from './pareamento'
import { chaveRecusada, ChaveTrocadaEmOutroAparelho, configurarRelay, sincronizar } from './sincronizar'
import { adotarChave, trocaIncompleta, trocarChaveDoCofre } from './trocaDeChave'

const rapido = { iteracoes: 1000 }
const externo = process.env.RELAY_EXTERNO
let servidor: Server | undefined
let dir: string
let url: string
let n = 0
const redeReal = globalThis.fetch

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'relay-troca-'))
  if (externo) {
    url = externo
    return
  }
  servidor = criarRelay({ dir })
  await new Promise<void>((ok) => servidor!.listen(0, '127.0.0.1', ok))
  url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})
afterEach(() => {
  globalThis.fetch = redeReal
})
afterAll(async () => {
  if (servidor) await new Promise((ok) => servidor!.close(ok))
  await rm(dir, { recursive: true, force: true })
})

const novoArm = () => new ArmazenamentoIndexedDB(`teste-troca-${n++}`)
const paciente = (nome: string): Paciente => ({ tipo: 'paciente', nome, acompanharCiclo: true, situacaoReprodutiva: 'ciclando', status: 'ativa' })
const sessao = (pacienteId: string, resumo: string): Sessao => ({ tipo: 'sessao', pacienteId, data: '2026-12-20', modalidade: 'online', resumo, risco: 'ausente' })
const nomes = (c: Cofre) => c.listar('paciente').map((p) => p.dados.nome).sort()
const resumos = (c: Cofre) => c.listar('sessao').map((s) => s.dados.resumo).sort()

const qrDe = async (c: Cofre, senha: string) => lerLinkPareamento(criarLinkPareamento('https://app.exemplo/', await c.chaveParaPareamento(senha), url))!

async function parear(origem: Cofre, senhaOrigem: string, senha: string) {
  const dados = await qrDe(origem, senhaOrigem)
  const arm = novoArm()
  const cofre = await Cofre.instalarChave(arm, dados.chave, senha, rapido)
  await configurarRelay(cofre, dados.relay)
  await sincronizar(cofre)
  return { arm, cofre }
}

/** Computador, notebook e celular do mesmo cofre, com uma paciente já nos três. O celular é o que se perde. */
async function tresAparelhos() {
  const arm = novoArm()
  const computador = await Cofre.criar(arm, 'senha pc', rapido)
  await configurarRelay(computador, url)
  const pacienteId = await computador.salvar(paciente('Joana'))
  await computador.salvar(sessao(pacienteId, 'antes da troca'))
  await sincronizar(computador)
  const notebook = await parear(computador, 'senha pc', 'senha note')
  const celular = await parear(computador, 'senha pc', 'senha cel')
  return { arm, computador, notebook, celular, pacienteId }
}

/** Derruba a rede quando `quando` diz que sim (ou depois que o pedido já chegou ao servidor, com `depois`). */
function rede(quando: (url: string, metodo: string) => boolean, depois = false) {
  globalThis.fetch = (async (alvo: string | URL | Request, init?: RequestInit) => {
    const cai = quando(String(alvo), init?.method ?? 'GET')
    if (cai && !depois) throw new TypeError('Failed to fetch')
    const r = await redeReal(alvo, init)
    if (cai) throw new TypeError('Failed to fetch')
    return r
  }) as typeof fetch
}

describe('troca da chave do cofre', () => {
  it('o aparelho perdido para de receber e de enviar; o que ele mandar depois não chega a ninguém', async () => {
    const { arm, computador, celular, pacienteId } = await tresAparelhos()
    const antiga = computador.identidade
    expect(await trocarChaveDoCofre(computador, 'senha pc')).toEqual({ concluida: true })
    expect(computador.identidade.cofreId).not.toBe(antiga.cofreId)
    expect(await trocaIncompleta(computador)).toBe(false)

    await computador.salvar(sessao(pacienteId, 'depois da troca'))
    await sincronizar(computador)

    await celular.cofre.salvar(sessao(pacienteId, 'escrito no aparelho perdido'))
    await expect(sincronizar(celular.cofre)).rejects.toThrow(ChaveTrocadaEmOutroAparelho)
    expect(await chaveRecusada(celular.cofre)).toBe(true)
    // Nem com pedidos direto ao relay: a chave antiga não lê, não grava e não registra o cofre de novo.
    const direto = new ClienteRelay(url, antiga)
    await expect(direto.receber(0)).rejects.toMatchObject({ status: 410 })
    await expect(direto.enviar(await celular.cofre.pendentes())).rejects.toMatchObject({ status: 410 })
    await expect(direto.apagarCofre()).rejects.toMatchObject({ status: 410 })
    expect(resumos(celular.cofre)).not.toContain('depois da troca')

    await sincronizar(computador)
    expect(resumos(computador)).toEqual(['antes da troca', 'depois da troca'])

    // A senha continua a mesma, e o cofre abre do disco com a chave nova.
    computador.fechar()
    await expect(Cofre.abrir(arm, 'outra')).rejects.toThrow(SenhaIncorreta)
    const reaberto = await Cofre.abrir(arm, 'senha pc')
    expect(reaberto.ilegiveis).toBe(0)
    expect(resumos(reaberto)).toEqual(['antes da troca', 'depois da troca'])
    expect(await sincronizar(reaberto)).toMatchObject({ enviados: 0, recebidos: 0 })
  })

  it('aparelho desligado durante a troca lê o QR novo e não perde o que tinha escrito', async () => {
    const { computador, notebook, pacienteId } = await tresAparelhos()
    // Escrito sem internet, antes de saber da troca; e uma edição mais nova que a do computador.
    const [{ id, dados }] = notebook.cofre.listar('sessao')
    await notebook.cofre.salvar(sessao(pacienteId, 'escrito no notebook desligado'))
    await trocarChaveDoCofre(computador, 'senha pc')
    await computador.salvar({ ...dados, resumo: 'edição do computador' }, id)
    await new Promise((r) => setTimeout(r, 5))
    await notebook.cofre.salvar({ ...dados, resumo: 'edição mais nova, do notebook' }, id)
    await notebook.cofre.excluir(await notebook.cofre.salvar(paciente('Criada por engano')))
    await expect(sincronizar(notebook.cofre)).rejects.toThrow(ChaveTrocadaEmOutroAparelho)

    const qr = await qrDe(computador, 'senha pc')
    expect(await adotarChave(notebook.cofre, 'senha note', qr)).toEqual({ concluida: true })
    expect(await chaveRecusada(notebook.cofre)).toBe(false)
    await sincronizar(computador)
    const esperado = ['edição mais nova, do notebook', 'escrito no notebook desligado']
    expect(resumos(computador)).toEqual(esperado)
    expect(resumos(notebook.cofre)).toEqual(esperado)
    expect(nomes(computador)).toEqual(['Joana'])

    // Um aparelho novo, pareado agora, recebe tudo.
    const novo = await parear(notebook.cofre, 'senha note', 'senha nova')
    expect(resumos(novo.cofre)).toEqual(esperado)
  })

  it('o que outro aparelho enviou ao cofre antigo durante a troca é trazido antes de ele ser aposentado', async () => {
    const { computador, notebook, pacienteId } = await tresAparelhos()
    let enviou = false
    globalThis.fetch = (async (alvo: string | URL | Request, init?: RequestInit) => {
      // Na hora em que o computador vai aposentar o cofre antigo, o notebook manda uma sessão para ele.
      if (!enviou && String(alvo).endsWith('/aposentar')) {
        enviou = true
        await notebook.cofre.salvar(sessao(pacienteId, 'chegou no último segundo'))
        await sincronizar(notebook.cofre)
      }
      return redeReal(alvo, init)
    }) as typeof fetch
    expect(await trocarChaveDoCofre(computador, 'senha pc')).toEqual({ concluida: true })
    expect(enviou).toBe(true)
    expect(resumos(computador)).toContain('chegou no último segundo')
    const novo = await parear(computador, 'senha pc', 'senha nova')
    expect(resumos(novo.cofre)).toEqual(['antes da troca', 'chegou no último segundo'])
  })

  it('app fechado ou sem internet em qualquer ponto: nada se perde, e a próxima sincronização termina', async () => {
    const pontos: [string, (u: string, m: string) => boolean, boolean][] = []
    // Derruba a rede a partir do k-ésimo pedido, antes ou depois de o servidor atender.
    for (let k = 1; k <= 9; k++)
      for (const depois of [false, true]) {
        let i = 0
        pontos.push([`${k}${depois ? ' depois' : ''}`, () => ++i >= k, depois])
      }
    let interrompidas = 0
    for (const [nome, cai, depois] of pontos) {
      const { arm, computador, celular, pacienteId } = await tresAparelhos()
      await criarConvite(computador, pacienteId, { modulos: ['sono'], autorizacao: 'maior', relay: url, enderecoDiario: 'https://app.exemplo/diario/' })
      rede(cai, depois)
      const r = await trocarChaveDoCofre(computador, 'senha pc').catch(() => null)
      if (!r?.concluida) interrompidas++
      computador.fechar()
      globalThis.fetch = redeReal

      const reaberto = await Cofre.abrir(arm, 'senha pc')
      expect(reaberto.ilegiveis, nome).toBe(0)
      expect(resumos(reaberto), nome).toEqual(['antes da troca'])
      await sincronizar(reaberto)
      if (r) {
        expect(await trocaIncompleta(reaberto), nome).toBe(false)
        expect(conviteAtivo(reaberto, pacienteId)!.dados.leituraAnterior, nome).toBeUndefined()
        await expect(sincronizar(celular.cofre), nome).rejects.toThrow(ChaveTrocadaEmOutroAparelho)
      }
      await expect(receberDiarios(reaberto), nome).resolves.toMatchObject({ semCaixa: [] })
      const novo = await parear(reaberto, 'senha pc', 'senha nova')
      expect(resumos(novo.cofre), nome).toEqual(['antes da troca'])
      reaberto.fechar()
    }
    expect(interrompidas).toBeGreaterThan(5)
  }, 60_000)

  it('falha ao gravar no meio da troca não muda nada no aparelho', async () => {
    const { arm, computador, celular } = await tresAparelhos()
    const antes = computador.identidade.cofreId
    const cheio = vi.spyOn(arm, 'trocarTudo').mockRejectedValue(new DOMException('cheio', 'QuotaExceededError'))
    await expect(trocarChaveDoCofre(computador, 'senha pc')).rejects.toThrow('Não deu para gravar')
    cheio.mockRestore()
    expect(computador.identidade.cofreId).toBe(antes)
    await sincronizar(computador)
    await sincronizar(celular.cofre)
    computador.fechar()
    expect(resumos(await Cofre.abrir(arm, 'senha pc'))).toEqual(['antes da troca'])
  })

  it('senha errada ou servidor fora do ar recusam antes de mudar qualquer coisa', async () => {
    const { computador } = await tresAparelhos()
    const antes = computador.identidade.cofreId
    await expect(trocarChaveDoCofre(computador, 'errada')).rejects.toThrow(SenhaIncorreta)
    rede(() => true)
    await expect(trocarChaveDoCofre(computador, 'senha pc')).rejects.toThrow('Nada mudou')
    globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, servico: 'prontuario-livre-relay', versao: 1 }))) as typeof fetch
    await expect(trocarChaveDoCofre(computador, 'senha pc')).rejects.toThrow('versão antiga')
    expect(computador.identidade.cofreId).toBe(antes)
  })

  it('backup feito com a chave antiga entra no cofre novo com a senha dele, e o de outro cofre não', async () => {
    const { arm, computador, pacienteId } = await tresAparelhos()
    const apagada = await computador.salvar(sessao(pacienteId, 'só no backup'))
    const antigo = await computador.exportarBackup()
    // Sumiu do aparelho sem passar pela exclusão (é o caso em que o backup salva).
    await (arm as unknown as { db: { envelopes: { delete(id: string): Promise<void> } } }).db.envelopes.delete(apagada)
    computador.fechar()
    const cofre = await Cofre.abrir(arm, 'senha pc')
    await trocarChaveDoCofre(cofre, 'senha pc')
    await cofre.trocarSenha('senha pc', 'senha pc nova', rapido)
    expect(resumos(cofre)).toEqual(['antes da troca'])

    await expect(cofre.importarBackup(antigo)).rejects.toThrow(BackupComOutraChave)
    await expect(cofre.importarBackup(antigo, 'senha pc nova')).rejects.toThrow(SenhaIncorreta)
    expect(await cofre.importarBackup(antigo, 'senha pc')).toBe(1)
    expect(resumos(cofre)).toEqual(['antes da troca', 'só no backup'])
    const outro = await Cofre.criar(novoArm(), 'senha pc', rapido)
    await outro.salvar(paciente('De outro cofre'))
    await expect(cofre.importarBackup(await outro.exportarBackup(), 'senha pc')).rejects.toThrow('outro cofre')

    // Backup novo restaura num aparelho vazio, com a chave nova; o antigo também abre, e lê o QR para voltar.
    const novo = JSON.parse(await cofre.exportarBackup()) as { versao: number }
    expect(novo.versao).toBe(2)
    const restaurado = await Cofre.restaurarBackup(novoArm(), JSON.stringify(novo), 'senha pc nova', 'x', rapido)
    expect(resumos(restaurado)).toEqual(['antes da troca', 'só no backup'])
    const doAntigo = await Cofre.restaurarBackup(novoArm(), antigo, 'senha pc', 'y', rapido)
    await configurarRelay(doAntigo, url)
    await expect(sincronizar(doAntigo)).rejects.toThrow(ChaveTrocadaEmOutroAparelho)
    await adotarChave(doAntigo, 'y', await qrDe(cofre, 'senha pc nova'))
    await doAntigo.salvar(sessao(pacienteId, 'do restaurado'))
    await sincronizar(doAntigo)
    await sincronizar(cofre)
    expect(resumos(cofre)).toEqual(['antes da troca', 'do restaurado', 'só no backup'])
  })

  it('o diário da paciente segue pelo mesmo link, sem dia repetido, e o aparelho perdido não lê mais a caixa', async () => {
    const aparelhos = await tresAparelhos()
    const { arm, celular, pacienteId } = aparelhos
    let { computador } = aparelhos
    const convite = await criarConvite(computador, pacienteId, { modulos: ['sono', 'menstruacao'], autorizacao: 'maior', relay: url, enderecoDiario: 'https://app.exemplo/diario/' })
    await sincronizar(computador)
    await sincronizar(celular.cofre)
    const diario = await new Aparelho({ nomeBanco: `troca-pac-${n++}`, ...rapido }).aceitar(lerLinkConvite(linkDoConvite(convite.dados))!, null)
    await diario.salvarDia({ data: '2026-12-01', ansioso: 1, sangramento: 'leve' })
    await diario.enviar()
    await receberDiarios(computador)

    const leituraPerdida = conviteAtivo(celular.cofre, pacienteId)!.dados.leitura
    // A internet cai justo na troca do token da caixa: a busca do diário termina o serviço.
    rede((u) => u.endsWith('/leitura'))
    expect(await trocarChaveDoCofre(computador, 'senha pc')).toEqual({ concluida: false })
    globalThis.fetch = redeReal
    computador.fechar()
    computador = await Cofre.abrir(arm, 'senha pc')
    expect(conviteAtivo(computador, pacienteId)!.dados.leituraAnterior).toBe(leituraPerdida)
    await receberDiarios(computador)
    expect(conviteAtivo(computador, pacienteId)!.dados.leituraAnterior).toBeUndefined()
    const atual = conviteAtivo(computador, pacienteId)!.dados
    expect(atual.leitura).not.toBe(leituraPerdida)
    expect(linkDoConvite(atual)).toBe(linkDoConvite(convite.dados))

    // O mesmo dia corrigido atualiza o registro que já existia: o id não depende da chave nova.
    await diario.salvarDia({ data: '2026-12-01', ansioso: 3, sangramento: 'leve' })
    await diario.salvarDia({ data: '2026-12-02', ansioso: 2, sangramento: 'leve' })
    expect(await diario.enviar()).toBe('enviado')
    expect((await receberDiarios(computador)).recebidos).toBe(2)
    expect(computador.listar('diario').map((d) => [d.dados.data, d.dados.ansioso]).sort()).toEqual([
      ['2026-12-01', 3],
      ['2026-12-02', 2],
    ])
    expect(computador.listar('menstruacao')).toHaveLength(1)

    const { caixaId } = await identidadeCaixa(convite.dados.segredo)
    await expect(new ClienteCaixa(url, caixaId, leituraPerdida).receber(0)).rejects.toMatchObject({ status: 403 })
    await expect(receberDiarios(celular.cofre)).rejects.toMatchObject({ status: 403 })
  })

  it('só aceita o QR do mesmo cofre, e uma chave que já não seja a daqui', async () => {
    const { computador, notebook } = await tresAparelhos()
    const outro = await Cofre.criar(novoArm(), 'senha', rapido)
    await expect(adotarChave(notebook.cofre, 'senha note', await qrDe(outro, 'senha'))).rejects.toThrow('outro cofre')
    await expect(adotarChave(notebook.cofre, 'senha note', await qrDe(computador, 'senha pc'))).rejects.toThrow('já usa esta chave')
  })

  it('troca seguida de outra troca, e dois aparelhos que trocaram sem combinar, terminam no mesmo cofre', async () => {
    const { computador, notebook, celular, pacienteId } = await tresAparelhos()
    await trocarChaveDoCofre(computador, 'senha pc')
    await trocarChaveDoCofre(computador, 'senha pc')
    // O notebook, com a chave recusada, também trocou por conta própria.
    await expect(sincronizar(notebook.cofre)).rejects.toThrow(ChaveTrocadaEmOutroAparelho)
    await notebook.cofre.salvar(sessao(pacienteId, 'no notebook'))
    expect(await trocarChaveDoCofre(notebook.cofre, 'senha note')).toEqual({ concluida: true })
    await adotarChave(notebook.cofre, 'senha note', await qrDe(computador, 'senha pc'))
    await sincronizar(computador)
    expect(notebook.cofre.identidade.cofreId).toBe(computador.identidade.cofreId)
    expect(resumos(computador)).toEqual(['antes da troca', 'no notebook'])
    await expect(sincronizar(celular.cofre)).rejects.toThrow(ChaveTrocadaEmOutroAparelho)
  })

  it('outra aba com a chave antiga não consegue gravar por cima, e os rascunhos sobrevivem', async () => {
    const { arm, computador, pacienteId } = await tresAparelhos()
    const nome = (arm as unknown as { nome: string }).nome
    const outraAba = await Cofre.abrir(new ArmazenamentoIndexedDB(nome), 'senha pc')
    await computador.guardarRascunho(`sessao|${pacienteId}`, { resumo: 'pela metade' })
    await trocarChaveDoCofre(computador, 'senha pc')
    await expect(outraAba.salvar(sessao(pacienteId, 'da outra aba'))).rejects.toThrow('outra janela')
    outraAba.fechar()
    computador.fechar()
    const reaberto = await Cofre.abrir(arm, 'senha pc')
    expect(reaberto.ilegiveis).toBe(0)
    expect(reaberto.rascunho(`sessao|${pacienteId}`)).toEqual({ resumo: 'pela metade' })
    expect(resumos(reaberto)).toEqual(['antes da troca'])
  })
})
