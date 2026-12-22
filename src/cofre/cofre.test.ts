// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { ArmazenamentoIndexedDB } from './armazenamento'
import { Cofre, FalhaAoGravar } from './cofre'
import { SenhaIncorreta } from './cripto'
import type { Paciente } from '../domain/tipos'

const rapido = { iteracoes: 1000 }
let n = 0
const novoArm = () => new ArmazenamentoIndexedDB(`teste-cofre-${n++}`)
const paciente = (nome: string): Paciente => ({ tipo: 'paciente', nome, acompanharCiclo: true, situacaoReprodutiva: 'ciclando', status: 'ativa' })

describe('Cofre', () => {
  it('cria, grava, fecha e reabre com a senha', async () => {
    const arm = novoArm()
    const cofre = await Cofre.criar(arm, 'minha senha', rapido)
    const id = await cofre.salvar(paciente('Ana'))
    const reaberto = await Cofre.abrir(arm, 'minha senha')
    expect(reaberto.obter(id, 'paciente')?.dados.nome).toBe('Ana')
    await expect(Cofre.abrir(arm, 'outra')).rejects.toBeInstanceOf(SenhaIncorreta)
  })

  it('não grava nada legível no disco', async () => {
    const arm = novoArm()
    const cofre = await Cofre.criar(arm, 's', rapido)
    await cofre.salvar(paciente('Beatriz Confidencial'))
    const bruto = JSON.stringify(await arm.todos())
    expect(bruto).not.toContain('Beatriz')
  })

  it('exclusão vira versão nova e persiste', async () => {
    const arm = novoArm()
    const cofre = await Cofre.criar(arm, 's', rapido)
    const id = await cofre.salvar(paciente('Carla'))
    await cofre.excluir(id)
    expect(cofre.obter(id)).toBeUndefined()
    expect((await Cofre.abrir(arm, 's')).obter(id)).toBeUndefined()
    expect(await cofre.pendentes()).toHaveLength(1)
  })

  it('avisa ouvintes a cada alteração', async () => {
    const cofre = await Cofre.criar(novoArm(), 's', rapido)
    let chamadas = 0
    const sair = cofre.inscrever(() => chamadas++)
    await cofre.salvar(paciente('D'))
    sair()
    await cofre.salvar(paciente('E'))
    expect(chamadas).toBe(1)
  })

  it('backup restaura em outro aparelho com a senha de origem', async () => {
    const origem = await Cofre.criar(novoArm(), 'senha origem', rapido)
    const id = await origem.salvar(paciente('Fernanda'))
    const backup = await origem.exportarBackup()
    expect(backup).not.toContain('Fernanda')
    const destino = await Cofre.restaurarBackup(novoArm(), backup, 'senha origem', 'senha nova', rapido)
    expect(destino.obter(id, 'paciente')?.dados.nome).toBe('Fernanda')
    expect(destino.identidade).toEqual(origem.identidade)
  })

  it('restauração que falha no meio deixa o aparelho sem cofre, e a nova tentativa funciona', async () => {
    const origem = await Cofre.criar(novoArm(), 'senha origem', rapido)
    const id = await origem.salvar(paciente('Gabriela'))
    const backup = await origem.exportarBackup()
    const arm = novoArm()
    const original = arm.gravar.bind(arm)
    let falhar = true
    arm.gravar = async (envs) => {
      if (falhar) {
        falhar = false
        throw new DOMException('Sem espaço', 'QuotaExceededError')
      }
      return original(envs)
    }
    await expect(Cofre.restaurarBackup(arm, backup, 'senha origem', 'nova', rapido)).rejects.toThrow('Sem espaço')
    expect(await Cofre.existe(arm)).toBe(false)
    const destino = await Cofre.restaurarBackup(arm, backup, 'senha origem', 'nova', rapido)
    expect(destino.obter(id, 'paciente')?.dados.nome).toBe('Gabriela')
    expect(await destino.pendentes()).toHaveLength(1)
  })

  it('recusa importar backup de outro cofre', async () => {
    const a = await Cofre.criar(novoArm(), 's', rapido)
    const b = await Cofre.criar(novoArm(), 's', rapido)
    await expect(b.importarBackup(await a.exportarBackup())).rejects.toThrow(/outro cofre/)
  })

  it('troca de senha', async () => {
    const arm = novoArm()
    const cofre = await Cofre.criar(arm, 'velha', rapido)
    await cofre.trocarSenha('velha', 'nova', rapido)
    await expect(Cofre.abrir(arm, 'velha')).rejects.toBeInstanceOf(SenhaIncorreta)
    await expect(Cofre.abrir(arm, 'nova')).resolves.toBeInstanceOf(Cofre)
  })

  it('edição feita enquanto a sincronização aplica o mesmo registro não se perde', async () => {
    const armB = novoArm()
    const a = await Cofre.criar(novoArm(), 's', rapido)
    const id = await a.salvar(paciente('v1'))
    const b = await Cofre.instalarChave(armB, await a.chaveParaPareamento('s'), 's', rapido)
    await b.aplicarRemotos(await a.pendentes())
    await a.salvar(paciente('v2 do outro aparelho'), id)
    for (let i = 0; i < 50; i++) await a.salvar(paciente(`outra ${i}`))
    const aplicando = b.aplicarRemotos(await a.pendentes())
    await new Promise((r) => setTimeout(r, 5))
    await b.salvar(paciente('editada aqui'), id)
    await aplicando
    expect(b.obter(id, 'paciente')?.dados.nome).toBe('editada aqui')
    expect((await Cofre.abrir(armB, 's')).obter(id, 'paciente')?.dados.nome).toBe('editada aqui')
  })

  it('duas abas do mesmo cofre: uma vê o que a outra gravou, e quem salva por último vence', async () => {
    const nome = `teste-cofre-abas-${n++}`
    const a = await Cofre.criar(new ArmazenamentoIndexedDB(nome), 's', rapido)
    const id = await a.salvar(paciente('v1'))
    const b = await Cofre.abrir(new ArmazenamentoIndexedDB(nome), 's')
    await a.salvar(paciente('v2 na aba A'), id)
    await vi.waitFor(() => expect(b.obter(id, 'paciente')?.dados.nome).toBe('v2 na aba A'))
    await b.salvar(paciente('v3 na aba B'), id)
    await vi.waitFor(() => expect(a.obter(id, 'paciente')?.dados.nome).toBe('v3 na aba B'))
    await b.excluir(id)
    await vi.waitFor(() => expect(a.obter(id)).toBeUndefined())
    a.fechar()
    b.fechar()
  })

  it('gravação que falha avisa com FalhaAoGravar e não deixa a memória dizer que salvou', async () => {
    const arm = novoArm()
    const cofre = await Cofre.criar(arm, 's', rapido)
    const id = await cofre.salvar(paciente('v1'))
    const original = arm.gravar.bind(arm)
    arm.gravar = () => Promise.reject(new DOMException('Sem espaço', 'QuotaExceededError'))
    await expect(cofre.salvar(paciente('v2'), id)).rejects.toBeInstanceOf(FalhaAoGravar)
    expect(cofre.obter(id, 'paciente')?.dados.nome).toBe('v1')
    arm.gravar = original
    await cofre.salvar(paciente('v3'), id)
    expect(cofre.obter(id, 'paciente')?.dados.nome).toBe('v3')
  })

  it('abrir logo depois de trancar espera a gravação que ficou em andamento', async () => {
    const arm = novoArm()
    const cofre = await Cofre.criar(arm, 's', rapido)
    const gravarMeta = arm.gravarMeta.bind(arm)
    arm.gravarMeta = async (chave, valor) => {
      await new Promise((r) => setTimeout(r, 60))
      return gravarMeta(chave, valor)
    }
    cofre.fechar()
    void cofre.guardarRascunho('sessao|p|nova', 'última frase')
    expect((await Cofre.abrir(arm, 's')).rascunho('sessao|p|nova')).toBe('última frase')
  })

  it('rascunho volta depois da senha, cifrado no disco, fora da sincronização e do backup', async () => {
    const arm = novoArm()
    const cofre = await Cofre.criar(arm, 's', rapido)
    await cofre.guardarRascunho('sessao|paciente-um|nova', { resumo: 'relato pela metade' })
    await cofre.guardarRascunho('sessao|paciente-dois|nova', { resumo: 'outra paciente' })
    const noDisco = JSON.stringify(await arm.metasComPrefixo(''))
    expect(noDisco).not.toContain('relato pela metade')
    expect(noDisco).not.toContain('paciente-um')
    expect(await cofre.pendentes()).toHaveLength(0)

    const reaberto = await Cofre.abrir(arm, 's')
    expect(reaberto.rascunho<{ resumo: string }>('sessao|paciente-um|nova')?.resumo).toBe('relato pela metade')
    const restaurado = await Cofre.restaurarBackup(novoArm(), await reaberto.exportarBackup(), 's', 's2', rapido)
    expect(restaurado.rascunho('sessao|paciente-um|nova')).toBeUndefined()

    await reaberto.apagarRascunhosDe('paciente-um')
    const depois = await Cofre.abrir(arm, 's')
    expect(depois.rascunho('sessao|paciente-um|nova')).toBeUndefined()
    expect(depois.rascunho('sessao|paciente-dois|nova')).toBeDefined()
  })
})
