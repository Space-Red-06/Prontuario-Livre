// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Cofre, Item } from '../cofre/cofre'
import type { Envelope } from '../cofre/cripto'
import { hlcNoFuturo } from '../cofre/hlc'
import { caixaEncerrada, ClienteCaixa } from '../convite/caixa'
import { decifrarDoConvite, gerarParConvite, gerarSegredoConvite, gerarTokenLeitura, hashDoToken, identidadeCaixa, importarPrivada } from '../convite/cripto'
import { criarLinkConvite } from '../convite/link'
import type { ConteudoCaixa, Modulo } from '../convite/tipos'
import { hojeLocal } from '../domain/datas'
import { APARELHO_SEM_ID, chaveIdDaMenstruacao, chaveIdDoDia, episodiosDoDiario, planejarMenstruacoes, registroDaEntrada, sanearEntrada } from '../domain/diarioPaciente'
import type { Convite, Paciente } from '../domain/tipos'
import { chaveRecusada, ChaveTrocadaEmOutroAparelho, comRelayLivre, relayConfigurado } from './sincronizar'
import { concluirTrocas, confirmarLeituraNova } from './trocaDeChave'

/**
 * Lado da psicóloga do diário da paciente: cria e encerra convites e recebe o que chegou nas caixas.
 * Ver docs/DIARIO.md.
 */

export interface OpcoesConvite {
  modulos: Modulo[]
  nomeProfissional?: string
  autorizacao: Convite['autorizacao']
  relay: string
  enderecoDiario: string
}

const metaCursor = (caixaId: string) => `caixa-cursor:${caixaId}`
const metaImportado = (caixaId: string) => `caixa-importado:${caixaId}`

/** Convite ativo da paciente, se houver (o mais recente). */
export function conviteAtivo(cofre: Cofre, pacienteId: string): Item<Convite> | undefined {
  return cofre
    .listar('convite')
    .filter((c) => c.dados.pacienteId === pacienteId && c.dados.status === 'ativo')
    .sort((a, b) => (a.dados.criadoEm < b.dados.criadoEm ? 1 : -1))[0]
}

/** O acompanhamento já acabou (encerrado com data de hoje ou anterior)? Aí o convite do diário acaba junto. */
export function acompanhamentoAcabou(p: Paciente | undefined, hoje = hojeLocal()): boolean {
  return p?.status === 'encerrada' && (p.encerramento?.data ?? hoje) <= hoje
}

/** Gera o convite: cria a caixa no relay e guarda segredo e chave privada no cofre. Encerra o anterior. */
export async function criarConvite(cofre: Cofre, pacienteId: string, o: OpcoesConvite, buscar?: typeof fetch): Promise<Item<Convite>> {
  const anterior = conviteAtivo(cofre, pacienteId)
  const segredo = gerarSegredoConvite()
  const leitura = gerarTokenLeitura()
  const par = await gerarParConvite()
  const { caixaId, escrita } = await identidadeCaixa(segredo)
  await new ClienteCaixa(o.relay, caixaId, leitura, buscar).criar(await hashDoToken(escrita))
  const dados: Convite = {
    tipo: 'convite',
    pacienteId,
    segredo,
    leitura,
    chavePrivada: par.privada,
    chavePublica: par.publica,
    relay: o.relay,
    enderecoDiario: o.enderecoDiario,
    modulos: o.modulos,
    autorizacao: o.autorizacao,
    criadoEm: new Date().toISOString(),
    status: 'ativo',
  }
  const nome = o.nomeProfissional?.trim()
  if (nome) dados.nomeProfissional = nome
  const id = await cofre.salvar(dados)
  if (anterior) await encerrarConvite(cofre, anterior, buscar).catch(() => undefined)
  return cofre.obter(id, 'convite')!
}

export function linkDoConvite(c: Convite): string {
  return criarLinkConvite(c.enderecoDiario, {
    segredo: c.segredo,
    publica: c.chavePublica,
    relay: c.relay,
    modulos: c.modulos,
    nomeProfissional: c.nomeProfissional,
  })
}

/**
 * Encerra o convite: antes, busca o que a paciente mandou desde a última busca (senão esses dias se
 * perdem com a caixa); depois apaga a caixa no relay (se ainda existir) e marca como encerrado no cofre.
 */
export async function encerrarConvite(cofre: Cofre, convite: Item<Convite>, buscar?: typeof fetch): Promise<void> {
  let item = convite
  const { caixaId } = await identidadeCaixa(item.dados.segredo)
  if (item.dados.status === 'ativo') {
    const r: ResultadoDiarios = { recebidos: 0, ilegiveis: 0, semCaixa: [], relogioAtrasado: [] }
    await receberConvite(cofre, item, r, buscar)
    if (r.relogioAtrasado.length) throw new Error(AVISO_RELOGIO)
    // A caixa já não existia: receberConvite marcou o convite como encerrado.
    if (r.semCaixa.length) return
    item = cofre.obter(item.id, 'convite') ?? item
  }
  try {
    await new ClienteCaixa(item.dados.relay, caixaId, item.dados.leitura, buscar).encerrar()
  } catch (e) {
    if (!caixaEncerrada(e)) throw e
  }
  await marcarEncerrado(cofre, item.id)
  await cofre.arm.gravarMeta(metaCursor(caixaId), 0)
  await cofre.arm.gravarMeta(metaImportado(caixaId), 0)
}

const marcarEncerrado = (cofre: Cofre, conviteId: string) =>
  cofre.alterar(conviteId, 'convite', (c) => (c.status === 'encerrado' ? c : { ...c, status: 'encerrado', encerradoEm: new Date().toISOString() }))

/**
 * Encerra todos os convites ativos da paciente, ao encerrar o acompanhamento ou excluir o cadastro. Sem isso, o token que apaga a
 * caixa some com o convite, e o celular da paciente continua mandando registros que ninguém mais lê.
 */
export async function encerrarConvitesDaPaciente(cofre: Cofre, pacienteId: string, buscar?: typeof fetch): Promise<void> {
  const ativos = cofre.listar('convite').filter((c) => c.dados.pacienteId === pacienteId && c.dados.status === 'ativo')
  for (const item of ativos) await encerrarConvite(cofre, item, buscar)
}

/** Mensagem quando chegam registros com horário à frente do relógio deste aparelho. */
export const AVISO_RELOGIO =
  'Chegaram registros do diário com data à frente do relógio deste computador. Confira a data e a hora do computador; os registros ficam guardados no servidor até lá.'

export interface ResultadoDiarios {
  /** Dias novos ou alterados que entraram no prontuário. */
  recebidos: number
  ilegiveis: number
  /** Convites cuja caixa não existe mais no relay (encerrados em outro aparelho, por exemplo). */
  semCaixa: string[]
  /** Convites com registros adiados porque o relógio deste aparelho está atrasado (nada se perde). */
  relogioAtrasado: string[]
}

/** Aplica no cofre o que veio de uma caixa. Devolve quantos dias mudaram. */
export async function importarDaCaixa(cofre: Cofre, conviteId: string, itens: { env: Envelope; conteudo: ConteudoCaixa }[]): Promise<number> {
  const item = cofre.obter(conviteId, 'convite')
  if (!item) return 0
  const pacienteId = item.dados.pacienteId
  let dias = 0
  let mudouConvite = false
  const convite = { ...item.dados }
  const agora = Date.now()
  for (const { env, conteudo } of itens) {
    // Horário mais de 1 dia à frente deste relógio: forjado, ou o relógio daqui está atrasado. Entraria e
    // venceria qualquer versão verdadeira do mesmo dia depois dele. Fica de fora; receberConvite não
    // avança o cursor, então não se perde.
    if (hlcNoFuturo(env.hlc, agora)) continue
    // Sem o id do celular conta como suspeito: o diário sempre manda. O dia entra mesmo assim, com o aviso.
    const aparelho = typeof conteudo.aparelho === 'string' && conteudo.aparelho ? conteudo.aparelho : APARELHO_SEM_ID
    if (!convite.aparelhos?.includes(aparelho)) {
      convite.aparelhos = [...(convite.aparelhos ?? []), aparelho]
      mudouConvite = true
    }
    if (conteudo.tipo === 'dia') {
      // Só os módulos ligados no convite: um campo de outro módulo não veio da tela do diário.
      const entrada = sanearEntrada(conteudo, convite.modulos)
      if (!entrada) continue
      const id = await cofre.idDeterministico(chaveIdDoDia(pacienteId, entrada.data))
      const atual = cofre.obter(id, 'diario')
      if (atual?.dados.origem && atual.dados.origem.hlc >= env.hlc) continue
      await cofre.salvar(registroDaEntrada(pacienteId, conviteId, entrada, env.hlc), id)
      dias++
    } else if (conteudo.tipo === 'consentimento') {
      if (convite.consentimento?.aceitoEm !== conteudo.aceitoEm) {
        convite.consentimento = { versao: conteudo.versao, aceitoEm: conteudo.aceitoEm }
        // Saiu e voltou pelo mesmo link (troca de celular): vale o aceite novo, e os dias voltam a chegar.
        if (convite.saidaEm && Date.parse(conteudo.aceitoEm) > Date.parse(convite.saidaEm)) delete convite.saidaEm
        mudouConvite = true
      }
    } else if (conteudo.tipo === 'saida') {
      const aceiteDepois = convite.consentimento && Date.parse(convite.consentimento.aceitoEm) > Date.parse(conteudo.em)
      if (convite.saidaEm !== conteudo.em && !aceiteDepois) {
        convite.saidaEm = conteudo.em
        mudouConvite = true
      }
    }
  }
  // Só o que esta busca mudou: a troca de chave pode ter trocado o token de leitura nesse meio-tempo.
  const { aparelhos, consentimento, saidaEm } = convite
  if (mudouConvite) await cofre.alterar(conviteId, 'convite', (c) => ({ ...c, aparelhos, consentimento, saidaEm }))
  if (dias > 0) await atualizarMenstruacoes(cofre, pacienteId)
  return dias
}

/** Recalcula as menstruações derivadas do diário da paciente e grava só o que mudou. */
export async function atualizarMenstruacoes(cofre: Cofre, pacienteId: string): Promise<void> {
  const registros = cofre.listar('diario').filter((r) => r.dados.pacienteId === pacienteId).map((r) => r.dados)
  const existentes = cofre.listar('menstruacao').filter((m) => m.dados.pacienteId === pacienteId)
  // O HMAC é assíncrono e o plano é puro: os ids de cada início possível são calculados antes.
  const ids = new Map<string, string>()
  for (const e of episodiosDoDiario(registros.filter((r) => r.origem))) ids.set(e.inicio, await cofre.idDeterministico(chaveIdDaMenstruacao(pacienteId, e.inicio)))
  const plano = planejarMenstruacoes(pacienteId, registros, existentes, (inicio) => ids.get(inicio)!)
  for (const { id, dados } of plano.salvar) await cofre.salvar(dados, id)
  for (const id of plano.excluir) await cofre.excluir(id)
}

/**
 * Recebe o que chegou nas caixas de todos os convites ativos. Antes, apaga do relay o que foi importado
 * na rodada anterior, mas só se o cofre já não tem nada pendente (o dia importado já subiu na
 * sincronização e chega aos outros aparelhos por ela).
 */
export function receberDiarios(cofre: Cofre, buscar?: typeof fetch): Promise<ResultadoDiarios> {
  // Uma busca por vez em cada cofre: a automática (diariosAuto), a da aba e o botão manual compartilham a mesma.
  let p = emAndamento.get(cofre)
  if (!p) {
    p = receberAgora(cofre, buscar).finally(() => emAndamento.delete(cofre))
    emAndamento.set(cofre, p)
  }
  return p
}

const emAndamento = new WeakMap<Cofre, Promise<ResultadoDiarios>>()

async function receberAgora(cofre: Cofre, buscar?: typeof fetch): Promise<ResultadoDiarios> {
  const resultado: ResultadoDiarios = { recebidos: 0, ilegiveis: 0, semCaixa: [], relogioAtrasado: [] }
  // A troca da chave também mudou o token das caixas: sem o QR novo, este aparelho só receberia recusas.
  if (await chaveRecusada(cofre)) throw new ChaveTrocadaEmOutroAparelho()
  // Com a sincronização desligada, ninguém mais retoma uma troca de chave que parou no meio.
  if (!(await relayConfigurado(cofre))) await comRelayLivre(cofre, () => concluirTrocas(cofre)).catch(() => undefined)
  const ativos = cofre.listar('convite').filter((c) => c.dados.status === 'ativo')
  for (const item of ativos) {
    if (acompanhamentoAcabou(cofre.obter(item.dados.pacienteId, 'paciente')?.dados)) await encerrarComAPaciente(cofre, item, resultado, buscar)
    else await receberConvite(cofre, item, resultado, buscar)
  }
  return resultado
}

/**
 * A Ficha encerra o convite junto com o acompanhamento, mas sem internet ele continua ativo. A busca
 * automática termina o serviço aqui, em qualquer aparelho pareado.
 */
async function encerrarComAPaciente(cofre: Cofre, item: Item<Convite>, resultado: ResultadoDiarios, buscar?: typeof fetch): Promise<void> {
  try {
    await encerrarConvite(cofre, item, buscar)
  } catch (e) {
    if (!(e instanceof Error && e.message === AVISO_RELOGIO)) throw e
    resultado.relogioAtrasado.push(item.id)
  }
}

async function receberConvite(cofre: Cofre, item: Item<Convite>, resultado: ResultadoDiarios, buscar?: typeof fetch): Promise<void> {
  const { caixaId } = await identidadeCaixa(item.dados.segredo)
  try {
    const { leitura } = (await confirmarLeituraNova(cofre, item, buscar)).dados
    const cliente = new ClienteCaixa(item.dados.relay, caixaId, leitura, buscar)
    const importado = (await cofre.arm.lerMeta<number>(metaImportado(caixaId))) ?? 0
    if (importado > 0 && (await cofre.pendentes()).length === 0) {
      await cliente.confirmar(importado)
      await cofre.arm.gravarMeta(metaImportado(caixaId), 0)
    }
    const privada = await importarPrivada(item.dados.chavePrivada)
    let cursor = (await cofre.arm.lerMeta<number>(metaCursor(caixaId))) ?? 0
    for (;;) {
      const pagina = await cliente.receber(cursor)
      const itens: { env: Envelope; conteudo: ConteudoCaixa }[] = []
      for (const env of pagina.envelopes) {
        try {
          itens.push({ env, conteudo: await decifrarDoConvite<ConteudoCaixa>(privada, caixaId, env) })
        } catch {
          resultado.ilegiveis++
        }
      }
      resultado.recebidos += await importarDaCaixa(cofre, item.id, itens)
      // Registro à frente do relógio deste aparelho (o relay já conferiu pelo relógio dele): o relógio
      // daqui está atrasado. importarDaCaixa deixou esses de fora; o cursor não avança nem a caixa é
      // limpa, e eles entram na próxima busca depois que o relógio for acertado.
      if (pagina.envelopes.some((env) => hlcNoFuturo(env.hlc))) {
        resultado.relogioAtrasado.push(item.id)
        return
      }
      cursor = pagina.cursor
      if (!pagina.maisDados) break
    }
    await cofre.arm.gravarMeta(metaCursor(caixaId), cursor)
    if (cursor > 0) await cofre.arm.gravarMeta(metaImportado(caixaId), cursor)
  } catch (e) {
    if (!caixaEncerrada(e)) throw e
    resultado.semCaixa.push(item.id)
    // A caixa sumiu (encerrada em outro aparelho, mesmo que uma gravação concorrente tenha trazido o
    // convite de volta como "ativo"): marca como encerrado, como o app da paciente já faz ao receber 410.
    await marcarEncerrado(cofre, item.id)
  }
}
