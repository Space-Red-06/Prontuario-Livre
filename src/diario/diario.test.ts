// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import 'fake-indexeddb/auto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { criarRelay } from '../../relay/server.mjs'
import { ArmazenamentoIndexedDB } from '../cofre/armazenamento'
import { Cofre } from '../cofre/cofre'
import { lerLinkConvite } from '../convite/link'
import { caixaEncerrada, ClienteCaixa, ErroCaixa } from '../convite/caixa'
import { identidadeCaixa } from '../convite/cripto'
import { chaveIdDoDia } from '../domain/diarioPaciente'
import type { Paciente } from '../domain/tipos'
import { configurarRelay, sincronizar } from '../sync/sincronizar'
import { encerrarConvitesDaPaciente, conviteAtivo, criarConvite, encerrarConvite, linkDoConvite, receberDiarios } from '../sync/caixas'
import { VERSAO_TERMO } from '../convite/termo'
import { Aparelho, diasParaCsv, ErroPin, type ConfigDiario } from './nucleo'
import { diaAoVirar } from './util'

const externo = process.env.RELAY_EXTERNO
let servidor: Server | undefined
let dir: string
let url: string
let n = 0

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'relay-diario-'))
  if (externo) {
    url = externo
    return
  }
  servidor = criarRelay({ dir })
  await new Promise<void>((ok) => servidor!.listen(0, '127.0.0.1', ok))
  url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})

afterAll(async () => {
  if (servidor) await new Promise((ok) => servidor!.close(ok))
  await rm(dir, { recursive: true, force: true })
})

const rapido = { iteracoes: 1000 }
const paciente: Paciente = { tipo: 'paciente', nome: 'Joana', acompanharCiclo: true, situacaoReprodutiva: 'ciclando', status: 'ativa' }

async function cenario() {
  const cofre = await Cofre.criar(new ArmazenamentoIndexedDB(`psi-${n++}`), 'senha', rapido)
  await configurarRelay(cofre, url)
  const pacienteId = await cofre.salvar(paciente)
  const convite = await criarConvite(cofre, pacienteId, {
    modulos: ['sono', 'menstruacao', 'sintomas'],
    nomeProfissional: 'Ana',
    autorizacao: 'maior',
    relay: url,
    enderecoDiario: 'https://app.exemplo/diario/',
  })
  const dados = lerLinkConvite(linkDoConvite(convite.dados))!
  const aparelho = new Aparelho({ nomeBanco: `pac-${n++}`, ...rapido })
  return { cofre, pacienteId, convite, dados, aparelho }
}

describe('diário da paciente de ponta a ponta', () => {
  it('a paciente registra, a psicóloga recebe no prontuário com menstruação e aceite', async () => {
    const { cofre, pacienteId, convite, dados, aparelho } = await cenario()
    expect(dados.nomeProfissional).toBe('Ana')
    const diario = await aparelho.aceitar(dados, null)
    await diario.salvarDia({ data: '2026-12-01', deprimido: 2, irritavel: 1, sangramento: 'moderado', sintomas: { cansaco: 2 }, nota: '  dia difícil ' })
    await diario.salvarDia({ data: '2026-12-02', deprimido: 1, sangramento: 'leve', horasSono: 6.5 })
    await diario.salvarDia({ data: '2026-12-03', deprimido: 0, sangramento: 'nenhum' })
    expect(await diario.enviar()).toBe('enviado')

    const r = await receberDiarios(cofre)
    expect(r.recebidos).toBe(3)
    const idDia = (data: string) => cofre.idDeterministico(chaveIdDoDia(pacienteId, data))
    const dia = cofre.obter(await idDia('2026-12-01'), 'diario')!
    expect(dia.dados).toMatchObject({ fonte: 'paciente', deprimido: 2, sangramento: 'moderado', sintomas: { cansaco: 2 }, nota: 'dia difícil' })
    expect(dia.dados.origem?.convite).toBe(convite.id)
    const ms = cofre.listar('menstruacao').map((m) => m.dados)
    expect(ms).toEqual([expect.objectContaining({ inicio: '2026-12-01', fim: '2026-12-02', fluxo: 'moderado', fonte: 'diario' })])
    expect(cofre.obter(convite.id, 'convite')?.dados.consentimento?.versao).toBe(VERSAO_TERMO)

    // Edição de um dia: vence a versão nova e a anterior não volta.
    await diario.salvarDia({ data: '2026-12-02', deprimido: 3, sangramento: 'leve', horasSono: 6.5 })
    await diario.enviar()
    expect((await receberDiarios(cofre)).recebidos).toBe(1)
    expect(cofre.obter(await idDia('2026-12-02'), 'diario')?.dados.deprimido).toBe(3)
    expect((await receberDiarios(cofre)).recebidos).toBe(0)
  })

  it('nenhum id visível aos servidores tem data ou paciente; dois celulares no mesmo convite ficam marcados', async () => {
    const { cofre, pacienteId, convite, dados, aparelho } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await diario.salvarDia({ data: '2026-12-01', deprimido: 1, sangramento: 'intenso' })
    await diario.salvarDia({ data: '2026-12-02', sangramento: 'nenhum' })
    await diario.enviar()
    const { caixaId } = await identidadeCaixa(convite.dados.segredo)
    const naCaixa = (await new ClienteCaixa(url, caixaId, convite.dados.leitura).receber(0)).envelopes.map((e) => e.id)
    await receberDiarios(cofre)
    const noCofre = [...cofre.listar('diario'), ...cofre.listar('menstruacao')].map((i) => i.id)
    expect(noCofre).toHaveLength(3)
    for (const id of [...naCaixa, ...noCofre]) {
      expect(id).not.toMatch(/2026|1201|1202/)
      expect(id).not.toContain(pacienteId)
    }
    // No cofre, o relay vê só UUIDs, iguais aos dos outros registros: nem o prefixo diz o que é dia ou menstruação.
    for (const id of noCofre) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(cofre.obter(convite.id, 'convite')?.dados.aparelhos).toHaveLength(1)

    // O mesmo link aberto em outro celular (ou no Safari e na Tela de Início do iPhone).
    const outro = await new Aparelho({ nomeBanco: `pac-${n++}`, ...rapido }).aceitar(dados, null)
    await outro.salvarDia({ data: '2026-12-03', deprimido: 2 })
    await outro.enviar()
    await receberDiarios(cofre)
    expect(cofre.obter(convite.id, 'convite')?.dados.aparelhos).toHaveLength(2)

    // Convite novo para a mesma paciente: a correção de um dia cai no mesmo registro.
    const novo = await criarConvite(cofre, pacienteId, { modulos: ['sono'], autorizacao: 'maior', relay: url, enderecoDiario: 'https://app.exemplo/diario/' })
    const terceiro = await new Aparelho({ nomeBanco: `pac-${n++}`, ...rapido }).aceitar(lerLinkConvite(linkDoConvite(novo.dados))!, null)
    await terceiro.salvarDia({ data: '2026-12-01', deprimido: 3, sangramento: 'intenso' })
    await terceiro.enviar()
    await receberDiarios(cofre)
    expect(cofre.listar('diario')).toHaveLength(3)
    expect(cofre.obter(await cofre.idDeterministico(chaveIdDoDia(pacienteId, '2026-12-01')), 'diario')?.dados.deprimido).toBe(3)
  })

  it('apaga da caixa o que já foi importado depois que o cofre sincronizou', async () => {
    const { cofre, dados, aparelho, convite } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await diario.salvarDia({ data: '2026-12-05', ansioso: 2 })
    await diario.enviar()
    await receberDiarios(cofre)
    await sincronizar(cofre)
    await receberDiarios(cofre)

    // Um segundo aparelho da psicóloga, pareado depois, recebe o dia pela sincronização do cofre.
    const outro = await Cofre.instalarChave(new ArmazenamentoIndexedDB(`psi-${n++}`), await cofre.chaveParaPareamento('senha'), 'x', rapido)
    await configurarRelay(outro, url)
    await sincronizar(outro)
    expect(outro.listar('diario')).toHaveLength(1)
    expect(await outro.idDeterministico(chaveIdDoDia('p', '2026-12-05'))).toBe(await cofre.idDeterministico(chaveIdDoDia('p', '2026-12-05')))
    expect((await receberDiarios(outro)).recebidos).toBe(0)
    expect(conviteAtivo(outro, convite.dados.pacienteId)?.id).toBe(convite.id)
  })

  it('encerrar o convite para o envio da paciente', async () => {
    const { cofre, dados, aparelho, convite } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await encerrarConvite(cofre, convite)
    expect(cofre.obter(convite.id, 'convite')?.dados.status).toBe('encerrado')
    await diario.salvarDia({ data: '2026-12-06', deprimido: 1 })
    expect(await diario.enviar()).toBe('encerrado')
    expect(await diario.encerrado()).toBe(true)
  })

  it('encerrar o convite busca antes os dias que a paciente mandou depois da última busca', async () => {
    const { cofre, pacienteId, dados, aparelho, convite } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await diario.salvarDia({ data: '2026-12-06', deprimido: 2 })
    await diario.enviar()
    await encerrarConvite(cofre, convite)
    expect(cofre.obter(convite.id, 'convite')?.dados.status).toBe('encerrado')
    expect(cofre.obter(await cofre.idDeterministico(chaveIdDoDia(pacienteId, '2026-12-06')), 'diario')?.dados.deprimido).toBe(2)
  })

  it('só o 410 conta como convite encerrado; um 404 de proxy não encerra nada', async () => {
    expect(caixaEncerrada(new ErroCaixa(410, 'x'))).toBe(true)
    expect(caixaEncerrada(new ErroCaixa(404, 'x'))).toBe(false)
    const { cofre, convite } = await cenario()
    const buscar: typeof fetch = async () => new Response('{"erro":"Rota não encontrada"}', { status: 404 })
    await expect(receberDiarios(cofre, buscar)).rejects.toBeInstanceOf(ErroCaixa)
    expect(cofre.obter(convite.id, 'convite')?.dados.status).toBe('ativo')
  })

  it('com o relógio do computador atrasado, os dias esperam no servidor em vez de sumir', async () => {
    const { cofre, pacienteId, dados, aparelho } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await diario.salvarDia({ data: '2026-12-09', ansioso: 3 })
    await diario.enviar()
    await sincronizar(cofre)
    const real = Date.now()
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(real - 3 * 24 * 3600_000)
    try {
      for (let i = 0; i < 2; i++) {
        const r = await receberDiarios(cofre)
        expect(r.recebidos).toBe(0)
        expect(r.relogioAtrasado).toHaveLength(1)
      }
    } finally {
      relogio.mockRestore()
    }
    expect((await receberDiarios(cofre)).recebidos).toBe(1)
    expect(cofre.obter(await cofre.idDeterministico(chaveIdDoDia(pacienteId, '2026-12-09')), 'diario')?.dados.ansioso).toBe(3)
  })

  it('celular que esteve com a data adiantada volta a enviar depois de acertar a hora', async () => {
    const { cofre, pacienteId, dados } = await cenario()
    const nomeBanco = `pac-${n++}`
    const real = Date.now()
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(real + 3 * 24 * 3600_000)
    try {
      const adiantado = await new Aparelho({ nomeBanco, ...rapido }).aceitar(dados, null)
      await adiantado.salvarDia({ data: '2026-12-09', ansioso: 2 })
    } finally {
      relogio.mockRestore()
    }
    const diario = await new Aparelho({ nomeBanco, ...rapido }).abrir()
    await diario.salvarDia({ data: '2026-12-10', ansioso: 1 })
    expect(await diario.enviar()).toBe('enviado')
    expect((await receberDiarios(cofre)).recebidos).toBe(2)
    expect(cofre.obter(await cofre.idDeterministico(chaveIdDoDia(pacienteId, '2026-12-09')), 'diario')?.dados.ansioso).toBe(2)
  })

  it('refazer o envio do aceite não troca a versão do termo que a paciente leu', async () => {
    const { cofre, convite, dados } = await cenario()
    const nomeBanco = `pac-${n++}`
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3 * 24 * 3600_000)
    try {
      const antigo = new Aparelho({ nomeBanco, ...rapido })
      await antigo.aceitar(dados, null)
      // Diário aceito antes da versão 3: a configuração não tem a versão.
      const { versaoTermo: _, ...config } = (await antigo.db.meta.get('config'))!.valor as ConfigDiario
      await antigo.db.meta.put({ chave: 'config', valor: config })
    } finally {
      relogio.mockRestore()
    }
    const diario = await new Aparelho({ nomeBanco, ...rapido }).abrir()
    expect(await diario.enviar()).toBe('enviado')
    await receberDiarios(cofre)
    expect(cofre.obter(convite.id, 'convite')?.dados.consentimento?.versao).toBe(2)
  })

  it('a data acertada com o diário aberto também destrava o envio', async () => {
    const { cofre, pacienteId, dados } = await cenario()
    const real = Date.now()
    const relogio = vi.spyOn(Date, 'now').mockReturnValue(real + 3 * 24 * 3600_000)
    let diario: Awaited<ReturnType<Aparelho['aceitar']>>
    try {
      diario = await new Aparelho({ nomeBanco: `pac-${n++}`, ...rapido }).aceitar(dados, null)
      await diario.salvarDia({ data: '2026-12-09', ansioso: 2 })
    } finally {
      relogio.mockRestore()
    }
    await diario.salvarDia({ data: '2026-12-10', ansioso: 1 })
    expect(await diario.enviar()).toBe('enviado')
    expect((await receberDiarios(cofre)).recebidos).toBe(2)
    expect(cofre.obter(await cofre.idDeterministico(chaveIdDoDia(pacienteId, '2026-12-09')), 'diario')?.dados.ansioso).toBe(2)
  })

  it('a saída da paciente chega ao prontuário e apaga o aparelho', async () => {
    const { cofre, dados, aparelho, convite } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await diario.sair()
    expect(await aparelho.situacao()).toBe('sem-convite')
    await receberDiarios(cofre)
    expect(cofre.obter(convite.id, 'convite')?.dados.saidaEm).toBeTruthy()
  })

  it('ao sair, o que ainda não tinha sido enviado não vai', async () => {
    const { cofre, pacienteId, convite, dados, aparelho } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await diario.enviar()
    await diario.salvarDia({ data: '2026-12-01', deprimido: 3, nota: 'mudei de ideia' })
    await diario.sair()
    await receberDiarios(cofre)
    expect(cofre.obter(convite.id, 'convite')?.dados.saidaEm).toBeTruthy()
    expect(cofre.listar('diario').filter((d) => d.dados.pacienteId === pacienteId)).toHaveLength(0)
  })

  it('encerrado o acompanhamento, o convite acaba junto, mesmo que a Ficha estivesse sem internet', async () => {
    const { cofre, pacienteId, convite, dados, aparelho } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    const semRede = () => Promise.reject(new TypeError('Failed to fetch'))
    const encerrar = (data: string) => cofre.salvar({ ...paciente, status: 'encerrada', encerramento: { data, motivo: 'Alta' } }, pacienteId)

    // Encerramento marcado para depois: o diário continua até lá.
    await encerrar('2999-01-01')
    await diario.salvarDia({ data: '2026-12-01', ansioso: 1 })
    await diario.enviar()
    expect((await receberDiarios(cofre)).recebidos).toBe(1)
    expect(cofre.obter(convite.id, 'convite')?.dados.status).toBe('ativo')

    await encerrar('2026-12-02')
    await expect(encerrarConvitesDaPaciente(cofre, pacienteId, semRede)).rejects.toThrow()
    expect(cofre.obter(convite.id, 'convite')?.dados.status).toBe('ativo')
    await diario.salvarDia({ data: '2026-12-02', ansioso: 2 })
    await diario.enviar()

    // A busca automática traz o que já tinha chegado e encerra.
    await receberDiarios(cofre)
    expect(cofre.obter(await cofre.idDeterministico(chaveIdDoDia(pacienteId, '2026-12-02')), 'diario')?.dados.ansioso).toBe(2)
    expect(cofre.obter(convite.id, 'convite')?.dados.status).toBe('encerrado')
    await diario.salvarDia({ data: '2026-12-03', ansioso: 3 })
    expect(await diario.enviar()).toBe('encerrado')
  })

  it('excluir a paciente encerra o convite antes: o celular dela para de enviar', async () => {
    const { cofre, pacienteId, dados, aparelho } = await cenario()
    const diario = await aparelho.aceitar(dados, null)
    await diario.enviar()
    await encerrarConvitesDaPaciente(cofre, pacienteId)
    await diario.salvarDia({ data: '2026-12-02', deprimido: 1 })
    expect(await diario.enviar()).toBe('encerrado')
    // Sem resposta do servidor, quem chama precisa saber (a Ficha pergunta se exclui mesmo assim).
    const outro = await cenario()
    await expect(encerrarConvitesDaPaciente(outro.cofre, outro.pacienteId, () => Promise.reject(new TypeError('Failed to fetch')))).rejects.toThrow()
  })

  it('guarda com PIN e recusa PIN errado; o histórico volta ao abrir', async () => {
    const { dados, aparelho } = await cenario()
    await expect(aparelho.aceitar(dados, '4321')).rejects.toThrow('6 a 8')
    const diario = await aparelho.aceitar(dados, '432165')
    await diario.salvarDia({ data: '2026-12-07', elevado: 1, nota: 'texto local' })
    expect(await aparelho.situacao()).toBe('pede-pin')
    await expect(aparelho.abrir('000000')).rejects.toBeInstanceOf(ErroPin)
    const reaberto = await aparelho.abrir('432165')
    expect(reaberto.dia('2026-12-07')?.nota).toBe('texto local')
    const guardado = await aparelho.db.dias.get('2026-12-07')
    expect(JSON.stringify(guardado)).not.toContain('texto local')
  })

  it('sem internet, fica na fila e sai depois', async () => {
    const { cofre, dados } = await cenario()
    let online = false
    const buscar: typeof fetch = (...a) => (online ? fetch(...a) : Promise.reject(new TypeError('Failed to fetch')))
    const aparelho = new Aparelho({ nomeBanco: `pac-${n++}`, ...rapido, buscar })
    const diario = await aparelho.aceitar(dados, null)
    await diario.salvarDia({ data: '2026-12-08', deprimido: 1 })
    await expect(diario.enviar()).rejects.toThrow()
    expect(await diario.pendentes()).toBe(2)
    online = true
    expect(await diario.enviar()).toBe('enviado')
    expect((await receberDiarios(cofre)).recebidos).toBe(1)
  })
})

describe('diário aberto de um dia para o outro', () => {
  it('quem estava em "hoje" sem nada por salvar vai para o dia novo', () => {
    expect(diaAoVirar('2026-12-10', '2026-12-10', '2026-12-11', false)).toBe('2026-12-11')
  })
  it('rascunho por salvar, outro dia aberto ou a mesma data: fica onde está', () => {
    expect(diaAoVirar('2026-12-10', '2026-12-10', '2026-12-11', true)).toBe('2026-12-10')
    expect(diaAoVirar('2026-12-08', '2026-12-10', '2026-12-11', false)).toBe('2026-12-08')
    expect(diaAoVirar('2026-12-10', '2026-12-10', '2026-12-10', false)).toBe('2026-12-10')
  })
})

describe('exportação da paciente', () => {
  it('gera CSV com ponto e vírgula e sintomas em colunas', () => {
    const csv = diasParaCsv([
      { tipo: 'dia', data: '2026-12-01', deprimido: 2, alcool: true, nota: 'um; dois', sintomas: { cansaco: 1 }, preenchidoEm: '2026-12-01T22:00:00.000Z' },
    ])
    const [cab, linha] = csv.split('\n')
    expect(cab.endsWith('sintoma_cansaco')).toBe(true)
    expect(linha).toContain('"um; dois"')
    expect(linha).toContain(';sim;')
  })

  it('a nota que começa com = + - @ não vira fórmula na planilha', () => {
    const csv = diasParaCsv([
      { tipo: 'dia', data: '2026-12-01', nota: '=HYPERLINK("http://x","clique")', preenchidoEm: '2026-12-01T22:00:00.000Z' },
      { tipo: 'dia', data: '2026-12-02', nota: '@SOMA(1)', preenchidoEm: '2026-12-02T22:00:00.000Z' },
    ])
    const [, a, b] = csv.split('\n')
    expect(a).toContain(`"'=HYPERLINK(""http://x"",""clique"")"`)
    expect(b).toContain(`;'@SOMA(1);`)
  })
})
