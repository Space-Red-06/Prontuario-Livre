// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

/**
 * O app inteiro numa página simulada: preenche cada formulário, deixa o app trancar sozinho, entra com a senha
 * e confere se tudo voltou. Formulário novo entra na lista de TELAS (o primeiro teste cobra).
 */
import 'fake-indexeddb/auto'
import { readdirSync, readFileSync } from 'node:fs'
import { act, createElement, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { ArmazenamentoIndexedDB } from '../cofre/armazenamento'
import { Cofre } from '../cofre/cofre'
import { gerarParConvite, gerarSegredoConvite, gerarTokenLeitura } from '../convite/cripto'
import { hojeLocal, somarDias } from '../domain/datas'
import { lerCampos, type Campos } from './campos'
import { mostrar } from './vista'

const SENHA = 'senha de teste bem longa'
const hoje = hojeLocal()
let raiz: Root | null = null
let adiantado = 0
let p = ''
let sessao = ''
let remedio = ''
let ocorrencia = ''
const rolouAte: Element[] = []
const perguntas: string[] = []
let resposta = true

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)
const pausa = (ms: number) => act(async () => new Promise<void>((r) => setTimeout(r, ms)))

async function ate<T>(f: () => T | null | undefined | false, oque = String(f)): Promise<T> {
  const limite = performance.now() + 4000
  for (;;) {
    const v = f()
    if (v) return v
    if (performance.now() > limite) throw new Error(`Não apareceu: ${oque}\n${document.body.textContent?.slice(0, 800)}`)
    await pausa(10)
  }
}
const botao = (nome: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.trim() === nome)
const clicar = async (nome: string) => {
  const b = await ate(() => botao(nome), `botão ${nome}`)
  await act(async () => b.click())
}
const ir = async (caminho: string) => {
  await act(async () => {
    window.location.hash = caminho
  })
  await pausa(20)
}
const form = (rascunho: string) => ate(() => $<HTMLFormElement>(`form[data-rascunho="${rascunho}"]`), rascunho)

async function escrever(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, valor: string) {
  await act(async () => {
    if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) return el.click()
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, valor)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
const campo = (f: HTMLFormElement, nome: string) => f.querySelector<HTMLInputElement>(`[name="${nome}"]`)!

/** Muda todos os campos com nome, inclusive os que só aparecem depois de outro. */
async function preencherTudo(f: HTMLFormElement): Promise<Campos> {
  const feitos = new Set<string>()
  for (let volta = 0; volta < 4; volta++) {
    for (const el of [...f.querySelectorAll<HTMLInputElement>('input[name], select[name], textarea[name]')]) {
      if (feitos.has(el.name) || !el.isConnected || el.type === 'hidden') continue
      feitos.add(el.name)
      if (el instanceof HTMLSelectElement) await escrever(el, [...(el as HTMLSelectElement).options].filter((o) => o.value !== (el as HTMLSelectElement).value).at(-1)?.value ?? '')
      else if (el.type === 'radio') await escrever([...f.querySelectorAll<HTMLInputElement>(`input[name="${el.name}"]`)].filter((r) => !r.checked)[0], '')
      else if (el.type === 'checkbox') await escrever(el, '')
      else if (el.type === 'number') await escrever(el, String(Number(el.min || 0) + Number(el.step || 1) * 3))
      else if (el.type === 'date') await escrever(el, somarDias(hoje, -3))
      else if (el.type === 'time') await escrever(el, '07:35')
      else if (el.type === 'datetime-local') await escrever(el, `${somarDias(hoje, -1)}T08:10`)
      else await escrever(el, `escrito em ${el.name}`)
    }
  }
  return lerCampos(f)
}

async function abrirApp() {
  raiz = createRoot($('#raiz')!)
  await act(async () => raiz!.render(createElement(StrictMode, null, createElement(App))))
}
async function entrar() {
  const senha = await ate(() => $<HTMLInputElement>('input[type=password]'), 'senha')
  await escrever(senha, SENHA)
  await act(async () => senha.form!.requestSubmit())
  await ate(() => $('.topo'), 'app aberto')
  await pausa(60)
}
async function trancarSozinho() {
  adiantado += 11 * 60_000
  await act(async () => void document.dispatchEvent(new Event('pointerdown', { bubbles: true })))
  await ate(() => $('input[type=password]'), 'tela da senha')
}
/** O sistema matou o app em segundo plano: abre de novo na lista. */
async function fecharEAbrir() {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
  await pausa(30)
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  // Um app morto não desmonta nada: o que a desmontagem daqui apagar do disco volta.
  const arm = new ArmazenamentoIndexedDB()
  const rascunhos = await arm.metasComPrefixo<{ id: string }>('rascunho:')
  await act(async () => raiz!.unmount())
  await pausa(30)
  for (const r of rascunhos) await arm.gravarMeta(r.id, r)
  $('#raiz')!.innerHTML = ''
  window.location.hash = ''
  await abrirApp()
  await entrar()
}
async function noDisco<T>(f: (c: Cofre) => T): Promise<T> {
  await pausa(60)
  const c = await Cofre.abrir(new ArmazenamentoIndexedDB(), SENHA)
  const v = f(c)
  c.fechar()
  return v
}

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  adiantado = 0
  const agora = Date.now.bind(Date)
  vi.spyOn(Date, 'now').mockImplementation(() => agora() + adiantado)
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('sem internet')))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('confirm', (t: string) => (perguntas.push(t), resposta))
  vi.stubGlobal('alert', (t: string) => perguntas.push(t))
  // Promise, como no Chrome 150 em diante.
  vi.stubGlobal('scrollTo', () => Promise.resolve())
  Element.prototype.scrollIntoView = function (this: Element) {
    rolouAte.push(this)
    return Promise.resolve()
  } as Element['scrollIntoView']
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false
  }
  rolouAte.length = perguntas.length = 0
  resposta = true
  document.body.innerHTML = '<div id="raiz"></div>'
  window.location.hash = ''

  const arm = new ArmazenamentoIndexedDB()
  await arm.apagarTudo()
  const c = await Cofre.criar(arm, SENHA, { iteracoes: 1000 })
  p = await c.salvar({ tipo: 'paciente', nome: 'Ana', acompanharCiclo: true, situacaoReprodutiva: 'ciclando', status: 'ativa' })
  sessao = await c.salvar({ tipo: 'sessao', pacienteId: p, data: somarDias(hoje, -14), modalidade: 'presencial', risco: 'ausente', resumo: 'sessão antiga' })
  remedio = await c.salvar({ tipo: 'medicacao', pacienteId: p, nome: 'Sertralina', dose: '50 mg', inicio: somarDias(hoje, -60) })
  const serie = await c.salvar({ tipo: 'serie-agenda', pacienteId: p, inicio: somarDias(hoje, -7), hora: '00:10', duracaoMin: 50, intervaloSemanas: 1, modalidade: 'presencial' })
  ocorrencia = `${serie}:${somarDias(hoje, -7)}`
  await arm.gravarMeta('sync-relay', 'https://app.exemplo/api')
  c.fechar()
  await abrirApp()
  await entrar()
})

afterEach(async () => {
  await act(async () => raiz?.unmount())
  raiz = null
  await pausa(20)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const abrirSessaoDaAgenda = async (...passos: string[]) => {
  await ir('/agenda')
  await act(async () => (await ate(() => $<HTMLButtonElement>('.agenda-pendentes .agenda-item'), 'sessão pendente')).click())
  for (const b of passos) await clicar(b)
}

/** Chave do rascunho e como chegar ao formulário. */
const TELAS: Record<string, [() => string, () => Promise<unknown>]> = {
  'cadastro de paciente': [() => 'cadastro||', () => clicar('Adicionar paciente')],
  'sessão nova': [() => `sessao|${p}|nova`, () => ir(`/paciente/${p}/sessoes?nova=1`)],
  'sessão em edição': [() => `sessao|${p}|${sessao}`, () => ir(`/paciente/${p}/sessoes`).then(() => clicar('Editar'))],
  'registro restrito': [() => `restrito|${p}|`, () => ir(`/paciente/${p}/sessoes`)],
  'registro do dia': [() => `dia|${p}|${hoje}`, () => ir(`/paciente/${p}/ciclo?registrar=dia`)],
  'registro de outro dia': [() => `dia|${p}|${somarDias(hoje, -1)}`, () => ir(`/paciente/${p}/ciclo?registrar=dia`).then(() => clicar('Dia anterior'))],
  menstruação: [() => `menstruacao|${p}|`, () => ir(`/paciente/${p}/ciclo`)],
  'convite do diário': [() => `convite|${p}|`, () => ir(`/paciente/${p}/ciclo`).then(() => clicar('Convidar'))],
  'PHQ-9': [() => `escala|${p}|phq9|`, () => ir(`/paciente/${p}/escalas`).then(() => clicar('Aplicar PHQ-9'))],
  'GAD-7': [() => `escala|${p}|gad7|`, () => ir(`/paciente/${p}/escalas`).then(() => clicar('Aplicar GAD-7'))],
  combinado: [() => `combinado|${p}|`, () => ir(`/paciente/${p}/pagamentos`)],
  pacote: [() => `pacote|${p}|`, () => ir(`/paciente/${p}/pagamentos`).then(() => clicar('+ Novo pacote'))],
  ficha: [() => `ficha|${p}|`, () => ir(`/paciente/${p}/ficha`)],
  medicação: [() => `medicacao|${p}|`, () => ir(`/paciente/${p}/ficha`)],
  'ajuste de dose': [() => `dose|${p}|${remedio}`, () => ir(`/paciente/${p}/ficha`).then(() => clicar('Ajustar dose'))],
  alergia: [() => `alergia|${p}|`, () => ir(`/paciente/${p}/ficha`)],
  observação: [() => `observacao|${p}|`, () => ir(`/paciente/${p}/ficha`)],
  encerramento: [() => `encerramento|${p}|`, () => ir(`/paciente/${p}/ficha`)],
  'agendar sessão': [() => 'agendar||', () => ir('/agenda').then(() => clicar('Agendar sessão'))],
  'agendar pela paciente': [() => `agendar|${p}|`, () => ir(`/paciente/${p}/sessoes`).then(() => clicar('Agendar'))],
  'lembretes e cobrança': [() => 'lembretes||', () => ir('/agenda').then(() => clicar('Lembretes e cobrança'))],
  falta: [() => `ocorrencia|${p}|${ocorrencia}|falta`, () => abrirSessaoDaAgenda('Faltou')],
  remarcação: [() => `ocorrencia|${p}|${ocorrencia}|remarcar`, () => abrirSessaoDaAgenda('Remarcar')],
  'novo horário fixo': [() => `ocorrencia|${p}|${ocorrencia}|horario`, () => abrirSessaoDaAgenda('Mudar horário fixo a partir desta semana')],
  'fim do horário fixo': [() => `ocorrencia|${p}|${ocorrencia}|encerrar`, () => abrirSessaoDaAgenda('Encerrar horário fixo')],
  'seus dados': [() => 'seus-dados||', () => ir('/financeiro')],
}

describe('texto não salvo em qualquer formulário', () => {
  it('todo formulário do prontuário usa Formulario, menos os que não têm o que guardar', () => {
    const semRascunho = {
      'src/ui/Formulario.tsx': 1,
      // Antes de abrir o cofre, ou só senha e endereço.
      'src/ui/Entrada.tsx': 5,
      'src/ui/Sincronizacao.tsx': 4,
      // Senha e link de pareamento: o link leva a chave do cofre, e não vai para rascunho.
      'src/ui/TrocaDeChave.tsx': 2,
      'src/ui/importar/Importar.tsx': 1,
      // Período do recibo: não grava nada.
      'src/ui/financeiro/AbaPagamentos.tsx': 1,
      // O estado do editor já é um rascunho (useEstadoComRascunho).
      'src/ui/documentos/EditorDocumento.tsx': 1,
    }
    const contagem = Object.fromEntries(
      readdirSync('src/ui', { recursive: true, encoding: 'utf8' })
        .filter((a) => a.endsWith('.tsx'))
        .map((a) => [`src/ui/${a}`, readFileSync(`src/ui/${a}`, 'utf8').match(/<form\b(?!>)/g)?.length ?? 0] as const)
        .filter(([, n]) => n > 0),
    )
    expect(contagem).toEqual(semRascunho)
    const usos = readdirSync('src/ui', { recursive: true, encoding: 'utf8' })
      .filter((a) => a.endsWith('.tsx'))
      .flatMap((a) => [...readFileSync(`src/ui/${a}`, 'utf8').matchAll(/rascunho=\{(?:chaveRascunho\('([\w-]+)'|chaveDaFolha\(o)/g)].map((m) => m[1] ?? 'ocorrencia'))
    expect([...new Set(usos)].sort()).toEqual([...new Set(Object.values(TELAS).map(([chave]) => chave().split('|')[0]))].sort())
  })

  it.each(Object.keys(TELAS))('%s: volta inteiro depois do bloqueio, com a tela no aviso', async (nome) => {
    const [chave, abrir] = TELAS[nome]
    await abrir()
    const escrito = await preencherTudo(await form(chave()))
    expect(Object.keys(escrito).length).toBeGreaterThan(0)
    await trancarSozinho()
    expect($('form[data-rascunho]')).toBeNull()
    rolouAte.length = 0
    await entrar()
    const f = await form(chave())
    await ate(() => JSON.stringify(lerCampos(f)) === JSON.stringify(escrito), `${JSON.stringify(escrito)}\nveio ${JSON.stringify(lerCampos(f))}`)
    const aviso = f.querySelector('[data-recuperado]')
    expect(aviso).not.toBeNull()
    expect(rolouAte.at(-1)).toBe(aviso)
    for (let d = f.closest('details'); d; d = d.parentElement!.closest('details')) expect(d.open).toBe(true)
  })
})

describe('fim do rascunho', () => {
  it('salvar apaga o rascunho e o aviso, e guarda uma vez só', async () => {
    await ir(`/paciente/${p}/ficha`)
    await escrever(campo(await form(`ficha|${p}|`), 'demanda'), 'avaliação da demanda pela metade')
    await trancarSozinho()
    await entrar()
    const f = await form(`ficha|${p}|`)
    await ate(() => campo(f, 'demanda').value === 'avaliação da demanda pela metade')
    await clicar('Salvar ficha')
    await ate(() => !$('[data-recuperado]'))
    expect(await noDisco((c) => [c.obter(p, 'paciente')?.dados.demanda, c.chavesDeRascunho()])).toEqual(['avaliação da demanda pela metade', []])
    // E continua valendo para o que vier depois de salvar.
    await escrever(campo(f, 'objetivos'), 'objetivo novo')
    await trancarSozinho()
    await entrar()
    const g = await form(`ficha|${p}|`)
    await ate(() => campo(g, 'objetivos').value === 'objetivo novo')
  })

  it('salvar o dia não traz o próprio registro de volta como não salvo', async () => {
    await ir(`/paciente/${p}/ciclo?registrar=dia`)
    await escrever(campo(await form(`dia|${p}|${hoje}`), 'nota'), 'dia difícil')
    await pausa(900)
    await clicar('Salvar registro')
    await ate(() => document.body.textContent!.includes('salvo.'))
    await pausa(60)
    expect($('[data-recuperado]')).toBeNull()
    expect(campo(await form(`dia|${p}|${hoje}`), 'nota').value).toBe('dia difícil')
    expect(await noDisco((c) => [c.listar('diario').length, c.chavesDeRascunho()])).toEqual([1, []])
  })

  it('salvar que troca de tela não pergunta se há texto não salvo', async () => {
    await clicar('Adicionar paciente')
    await escrever(campo(await form('cadastro||'), 'nome'), 'Bia')
    await trancarSozinho()
    await entrar()
    const f = await form('cadastro||')
    await ate(() => campo(f, 'nome').value === 'Bia')
    await clicar('Criar e abrir ficha')
    await ate(() => window.location.hash.endsWith('/ficha'))
    await ate(() => $('h1')?.textContent?.includes('Bia'))
    expect(perguntas).toEqual([])
  })

  it('trancar no instante em que o formulário abre não apaga o que foi escrito', async () => {
    // Tudo antes de qualquer setTimeout rodar.
    act(() => botao('Adicionar paciente')!.click())
    const nome = campo($<HTMLFormElement>('form[data-rascunho="cadastro||"]')!, 'nome')
    act(() => {
      nome.value = 'Bia'
      nome.dispatchEvent(new Event('input', { bubbles: true }))
    })
    adiantado += 11 * 60_000
    act(() => void document.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    await entrar()
    const f = await form('cadastro||')
    await ate(() => campo(f, 'nome').value === 'Bia')
  })

  it('sair com qualquer campo mudado pergunta, mesmo sem texto', async () => {
    await ir(`/paciente/${p}/ciclo?registrar=dia`)
    const f = await form(`dia|${p}|${hoje}`)
    await escrever(campo(f, 'horasSono'), '6')
    resposta = false
    await clicar('← Pacientes')
    expect(perguntas).toHaveLength(1)
    expect(campo(f, 'horasSono').value).toBe('6')
    await escrever(campo(f, 'horasSono'), '')
    await clicar('← Pacientes')
    expect(perguntas).toHaveLength(1)
    await ate(() => $('.cartao-paciente'))
  })

  it('o indicador de sincronização leva sem perguntar, e o texto espera na sessão', async () => {
    await ir(`/paciente/${p}/sessoes?nova=1`)
    await escrever(campo(await form(`sessao|${p}|nova`), 'resumo'), 'no meio da frase')
    await act(async () => $<HTMLButtonElement>('.indicador-sync')!.click())
    await ate(() => window.location.hash === '#/sincronizacao' && $('.pagina-sincronizacao'))
    expect(perguntas).toEqual([])
    await pausa(30)
    expect(await noDisco((c) => c.chavesDeRascunho())).toEqual([`sessao|${p}|nova`])
    await ir('/')
    expect($('.cartao-paciente')?.textContent).toContain('Texto não salvo')
    await ir(`/paciente/${p}/sessoes`)
    const f = await form(`sessao|${p}|nova`)
    await ate(() => campo(f, 'resumo').value === 'no meio da frase')
    // As outras saídas perguntam, e a pergunta diz que o texto é apagado.
    await clicar('← Pacientes')
    expect(perguntas).toEqual([expect.stringContaining('ele é apagado')])
    await ate(() => $('.cartao-paciente'))
    expect(await noDisco((c) => c.chavesDeRascunho())).toEqual([])
  })

  it('Bloquear com texto pela metade não pergunta: ele volta depois da senha', async () => {
    await ir(`/paciente/${p}/ficha`)
    await escrever(campo(await form(`ficha|${p}|`), 'demanda'), 'pela metade')
    await clicar('Bloquear')
    await ate(() => $('input[type=password]'))
    expect(perguntas).toEqual([])
    await entrar()
    const f = await form(`ficha|${p}|`)
    await ate(() => campo(f, 'demanda').value === 'pela metade')
  })

  it('formulário recusado continua sem salvar', async () => {
    await ir(`/paciente/${p}/pagamentos`)
    await escrever(campo(await form(`combinado|${p}|`), 'cpf'), '111.111.111-11')
    await clicar('Salvar combinado')
    await ate(() => document.body.textContent!.includes('CPF inválido'))
    await trancarSozinho()
    await entrar()
    const f = await form(`combinado|${p}|`)
    await ate(() => campo(f, 'cpf').value === '111.111.111-11')
  })

  it('cancelar descarta; trocar de dia com o registro pela metade pergunta antes', async () => {
    await ir(`/paciente/${p}/ciclo?registrar=dia`)
    await escrever(campo(await form(`dia|${p}|${hoje}`), 'nota'), 'abc')
    resposta = false
    await clicar('Dia anterior')
    expect(perguntas.at(-1)).toContain('não foi salvo')
    expect(campo(await form(`dia|${p}|${hoje}`), 'nota').value).toBe('abc')
    resposta = true
    await clicar('Dia anterior')
    await form(`dia|${p}|${somarDias(hoje, -1)}`)
    expect(await noDisco((c) => c.chavesDeRascunho())).toEqual([])
  })

  it('a mudança que veio de outro aparelho não é desfeita: volta só o que a pessoa mexeu', async () => {
    await ir(`/paciente/${p}/ficha`)
    await escrever(campo(await form(`ficha|${p}|`), 'objetivos'), 'meu texto')
    await trancarSozinho()
    const c = await Cofre.abrir(new ArmazenamentoIndexedDB(), SENHA)
    await c.salvar({ ...c.obter(p, 'paciente')!.dados, contato: '62 99999-0000' }, p)
    c.fechar()
    await entrar()
    const f = await form(`ficha|${p}|`)
    await ate(() => campo(f, 'objetivos').value === 'meu texto')
    expect(campo(f, 'contato').value).toBe('62 99999-0000')
  })

  it('o mesmo dia chegando de outro aparelho não apaga o que está sendo escrito', async () => {
    await ir(`/paciente/${p}/ciclo?registrar=dia`)
    const antes = await form(`dia|${p}|${hoje}`)
    await escrever(campo(antes, 'nota'), 'escrevendo agora')
    const c = await Cofre.abrir(new ArmazenamentoIndexedDB(), SENHA)
    await c.salvar({ tipo: 'diario', pacienteId: p, data: hoje, ansioso: 2, fonte: 'retrospectivo' })
    c.fechar()
    const f = await ate(() => ($(`form[data-rascunho^=dia]`) !== antes ? $<HTMLFormElement>('form[data-rascunho^=dia]') : null), 'formulário refeito')
    await ate(() => campo(f, 'nota').value === 'escrevendo agora')
    expect(lerCampos(f).ansioso).toBe('2')
    await trancarSozinho()
    await entrar()
    const g = await form(`dia|${p}|${hoje}`)
    await ate(() => campo(g, 'nota').value === 'escrevendo agora')
  })

  it('senha nunca vai para o rascunho', () => {
    const f = document.createElement('form')
    f.innerHTML = '<input name="a" value="x"><input type="password" name="senha" value="segredo"><input type="hidden" name="h" value="1">'
    expect(lerCampos(f)).toEqual({ a: 'x' })
  })
})

describe('app fechado com texto pela metade', () => {
  it('a lista e o Resumo dizem onde há texto esperando, e levam até ele', async () => {
    await ir(`/paciente/${p}/ficha`)
    await escrever(campo(await form(`ficha|${p}|`), 'demanda'), 'pela metade')
    await fecharEAbrir()
    expect($('.cartao-paciente')?.textContent).toContain('Texto não salvo')
    await act(async () => $<HTMLButtonElement>('.cartao-paciente')!.click())
    await clicar('Continuar: Ficha')
    const f = await form(`ficha|${p}|`)
    await ate(() => campo(f, 'demanda').value === 'pela metade')
    await clicar('Salvar ficha')
    await ate(() => !$('[data-recuperado]'))
    await ir(`/paciente/${p}/resumo`)
    expect($('.textos-esperando')).toBeNull()
  })

  it('o que não é de paciente nenhuma aparece no alto da lista; descartar apaga', async () => {
    await ir('/agenda')
    await clicar('Lembretes e cobrança')
    await escrever(campo(await form('lembretes||'), 'mensagem'), 'Oi, {nome}')
    await fecharEAbrir()
    expect($('.textos-esperando')?.textContent).toContain('Lembretes e cobrança')
    expect($('.cartao-paciente')?.textContent).not.toContain('Texto não salvo')
    await clicar('Descartar')
    await ate(() => !$('.textos-esperando'))
    expect(await noDisco((c) => c.chavesDeRascunho())).toEqual([])
  })

  it('importação no meio da conferência volta com as correções', async () => {
    await ir(`/paciente/${p}/importar`)
    await clicar('Colar texto')
    await escrever(await ate(() => $<HTMLTextAreaElement>('.importar-colar textarea')), 'Sessão 01/12/2026\nveio cansada\n\nSessão 08/12/2026\ndormiu melhor')
    await clicar('Analisar texto')
    await escrever(await ate(() => $<HTMLTextAreaElement>('.bloco-importado textarea')), 'veio cansada, corrigido')
    await trancarSozinho()
    await entrar()
    const textos = await ate(() => ($('.bloco-importado') ? [...document.querySelectorAll<HTMLTextAreaElement>('.bloco-importado textarea')].map((t) => t.value) : null))
    expect(textos).toEqual(['veio cansada, corrigido', 'dormiu melhor'])
    await clicar('Salvar 2 itens')
    await ate(() => document.body.textContent!.includes('Importado: 2 sessões.'))
    expect(await noDisco((c) => [c.listar('sessao').length, c.chavesDeRascunho()])).toEqual([3, []])
  })

  it('correção feita direto na prévia do Encaminhar volta, com as opções travadas', async () => {
    await ir(`/paciente/${p}/encaminhar`)
    const pagina = await ate(() => $('.documento'))
    await act(async () => {
      pagina.querySelector('.doc-titulo')!.textContent = 'Título corrigido à mão'
      pagina.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await trancarSozinho()
    await entrar()
    await ate(() => $('.doc-titulo')?.textContent === 'Título corrigido à mão')
    expect($<HTMLFieldSetElement>('.campos-encaminhar')!.disabled).toBe(true)
    await clicar('Recomeçar o texto')
    expect($('.doc-titulo')?.textContent).not.toBe('Título corrigido à mão')
    expect(await noDisco((c) => c.chavesDeRascunho())).toEqual([])
  })

  it('documento: volta com data e destinatário', async () => {
    await ir(`/paciente/${p}/ficha`)
    await act(async () => $<HTMLButtonElement>('.modelo-doc')!.click())
    const f = await ate(() => $<HTMLFormElement>('.editor-doc'))
    const destinatario = [...f.querySelectorAll('label')].find((l) => l.textContent!.startsWith('Destinatário'))!.querySelector('input')!
    await escrever(destinatario, 'Escola Azul')
    await trancarSozinho()
    await entrar()
    await ate(() => $('.editor-doc [data-recuperado]'))
    expect([...document.querySelectorAll<HTMLInputElement>('.editor-doc input')].map((i) => i.value)).toContain('Escola Azul')
  })
})

describe('encerramento sem servidor e cópia para a paciente', () => {
  it('Ficha, Resumo e Ciclo e humor dizem que o diário segue aberto, sem QR code nem link', async () => {
    await trancarSozinho()
    const c = await Cofre.abrir(new ArmazenamentoIndexedDB(), SENHA)
    const par = await gerarParConvite()
    await c.salvar({
      tipo: 'convite',
      pacienteId: p,
      segredo: gerarSegredoConvite(),
      leitura: gerarTokenLeitura(),
      chavePrivada: par.privada,
      chavePublica: par.publica,
      relay: 'https://app.exemplo/api',
      enderecoDiario: 'https://app.exemplo/diario/',
      modulos: ['sono'],
      autorizacao: 'maior',
      criadoEm: new Date().toISOString(),
      status: 'ativo',
    })
    c.fechar()
    await entrar()
    await ir(`/paciente/${p}/ciclo`)
    await ate(() => botao('Copiar link'))
    await ir(`/paciente/${p}/ficha`)
    await escrever(campo(await form(`encerramento|${p}|`), 'motivo'), 'alta')
    await clicar('Encerrar acompanhamento')
    const aviso = 'ainda não foi encerrado, porque o servidor não respondeu'
    await ate(() => $('.acompanhamento-encerrado')?.textContent?.includes(aviso))
    await ir(`/paciente/${p}/ficha`)
    await ate(() => botao('Reabrir acompanhamento'))
    expect(document.body.textContent).toContain(aviso)
    await ir(`/paciente/${p}/ciclo`)
    await ate(() => $('.faixa-diario')?.textContent?.includes(aviso))
    await clicar('Gerenciar')
    expect($('.convite-link')).toBeNull()
    expect(['Copiar link', 'Mostrar QR de novo'].map(botao)).toEqual([undefined, undefined])
    await clicar('Tentar encerrar agora')
    await ate(() => document.body.textContent!.includes('Não deu para encerrar agora'))
  })

  it('os botões do documento vêm antes e depois da prévia, e o resultado sai junto do que foi tocado', async () => {
    vi.stubGlobal('print', () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true })
    await ir(`/paciente/${p}/encaminhar`)
    await act(async () => (await ate(() => $<HTMLInputElement>('input[name=finalidade][value=paciente]'))).click())
    const [antes, depois] = await ate(() => {
      const grupos = [...document.querySelectorAll('[aria-label="Gerar o documento"]')]
      return grupos.length === 2 && !grupos[0].querySelector('button')!.disabled && grupos
    })
    const documento = $('.documento')!
    expect(antes.compareDocumentPosition(documento)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(depois.compareDocumentPosition(documento)).toBe(Node.DOCUMENT_POSITION_PRECEDING)
    await act(async () => antes.querySelectorAll('button')[2].click())
    await ate(() => antes.nextElementSibling?.textContent?.includes('Texto copiado'))
    expect(depois.nextElementSibling).toBeNull()
  })

  it('o que é digitado chega à prévia', async () => {
    await ir(`/paciente/${p}/encaminhar`)
    const analise = await ate(() => [...document.querySelectorAll('label')].find((l) => l.textContent!.startsWith('Análise e síntese'))?.querySelector('textarea'))
    await escrever(analise, 'síntese nova')
    await ate(() => $('.documento')?.textContent?.includes('síntese nova'))
  })
})

describe('resultado de uma ação', () => {
  it.each([
    ['atrás das abas', 40, 'start'],
    ['à vista', 300, null],
    ['atrás da barra de baixo', 740, 'end'],
  ])('%s: rola só se precisar', (_, topo, bloco) => {
    vi.stubGlobal('getComputedStyle', () => ({ scrollMarginTop: '110px', scrollMarginBottom: '72px' }))
    vi.stubGlobal('innerHeight', 800)
    const el = document.createElement('p')
    el.getBoundingClientRect = () => ({ top: topo, bottom: topo + 20 }) as DOMRect
    const rolar = vi.fn()
    el.scrollIntoView = rolar
    mostrar(el)
    expect(rolar.mock.calls).toEqual(bloco ? [[{ block: bloco }]] : [])
  })
})
