// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { ArmazenamentoIndexedDB } from '../cofre/armazenamento'
import { Cofre } from '../cofre/cofre'
import type { Envelope } from '../cofre/cripto'
import { formatarHLC } from '../cofre/hlc'
import type { ConteudoCaixa } from '../convite/tipos'
import { APARELHO_SEM_ID } from '../domain/diarioPaciente'
import type { Convite, Paciente } from '../domain/tipos'
import { importarDaCaixa } from './caixas'

let n = 0
const paciente: Paciente = { tipo: 'paciente', nome: 'Ana', acompanharCiclo: true, situacaoReprodutiva: 'ciclando', status: 'ativa' }

async function preparar(modulos: Convite['modulos']) {
  const cofre = await Cofre.criar(new ArmazenamentoIndexedDB(`teste-caixas-${n++}`), 'senha de teste', { iteracoes: 1000 })
  const pacienteId = await cofre.salvar(paciente)
  const convite: Convite = {
    tipo: 'convite',
    pacienteId,
    segredo: 'segredo-de-teste',
    leitura: 'leitura-de-teste',
    chavePrivada: {},
    chavePublica: 'publica',
    relay: 'https://relay.exemplo/api',
    enderecoDiario: 'https://relay.exemplo/diario/',
    modulos,
    autorizacao: 'maior',
    criadoEm: '2026-12-01T10:00:00.000Z',
    status: 'ativo',
  }
  const conviteId = await cofre.salvar(convite)
  return { cofre, pacienteId, conviteId }
}

const env = (id: string, ms: number): Envelope => ({ id, hlc: formatarHLC(ms, 0, 'p'), iv: 'iv', ct: 'ct' })
const dia = (data: string, extra: Partial<ConteudoCaixa> = {}): ConteudoCaixa =>
  ({ tipo: 'dia', data, preenchidoEm: `${data}T22:00:00.000Z`, ansioso: 2, aparelho: 'celular1', ...extra }) as ConteudoCaixa

describe('importar o que chegou na caixa do diário', () => {
  it('descarta campos de módulos que o convite não ligou', async () => {
    const { cofre, pacienteId, conviteId } = await preparar(['sono'])
    const agora = Date.now()
    await importarDaCaixa(cofre, conviteId, [{ env: env('d1', agora), conteudo: dia('2026-12-05', { horasSono: 7, sangramento: 'intenso', alcool: true, adesao: 'nenhuma' }) }])
    const [r] = cofre.listar('diario').filter((d) => d.dados.pacienteId === pacienteId)
    expect(r.dados.horasSono).toBe(7)
    expect(r.dados.ansioso).toBe(2)
    expect(r.dados.sangramento).toBeUndefined()
    expect(r.dados.alcool).toBeUndefined()
    expect(r.dados.adesao).toBeUndefined()
    expect(cofre.listar('menstruacao')).toHaveLength(0)
  })

  it('ignora registro com horário mais de 1 dia no futuro', async () => {
    const { cofre, conviteId } = await preparar([])
    const agora = Date.now()
    const n1 = await importarDaCaixa(cofre, conviteId, [{ env: env('d1', agora + 3 * 24 * 3600_000), conteudo: dia('2026-12-05', { ansioso: 3 }) }])
    expect(n1).toBe(0)
    // Sem o forjado no caminho, o registro verdadeiro entra.
    const n2 = await importarDaCaixa(cofre, conviteId, [{ env: env('d1', agora), conteudo: dia('2026-12-05', { ansioso: 1 }) }])
    expect(n2).toBe(1)
    expect(cofre.listar('diario')[0].dados.ansioso).toBe(1)
  })

  it('registro sem o id do celular entra, mas liga o aviso', async () => {
    const { cofre, conviteId } = await preparar([])
    const semAparelho = dia('2026-12-06')
    delete semAparelho.aparelho
    await importarDaCaixa(cofre, conviteId, [
      { env: env('d1', Date.now()), conteudo: dia('2026-12-05') },
      { env: env('d2', Date.now()), conteudo: semAparelho },
    ])
    expect(cofre.listar('diario')).toHaveLength(2)
    expect(cofre.obter(conviteId, 'convite')!.dados.aparelhos).toEqual(['celular1', APARELHO_SEM_ID])
  })

  it('saiu e voltou pelo mesmo link: o aceite novo tira a marca de saída, em qualquer ordem de chegada', async () => {
    const t = Date.now()
    const saida = { env: env('saida', t - 5000), conteudo: { tipo: 'saida', em: new Date(t - 5000).toISOString(), aparelho: 'celular1' } as ConteudoCaixa }
    const aceite = { env: env('consentimento', t), conteudo: { tipo: 'consentimento', versao: 2, aceitoEm: new Date(t).toISOString(), modulos: [], aparelho: 'celular2' } as ConteudoCaixa }
    for (const itens of [[saida, aceite], [aceite, saida]]) {
      const { cofre, conviteId } = await preparar([])
      await importarDaCaixa(cofre, conviteId, itens)
      expect(cofre.obter(conviteId, 'convite')!.dados.saidaEm).toBeUndefined()
      const saiuDeNovo = new Date(t + 5000).toISOString()
      await importarDaCaixa(cofre, conviteId, [{ env: env('saida', t + 5000), conteudo: { tipo: 'saida', em: saiuDeNovo, aparelho: 'celular2' } as ConteudoCaixa }])
      expect(cofre.obter(conviteId, 'convite')!.dados.saidaEm).toBe(saiuDeNovo)
    }
  })
})
