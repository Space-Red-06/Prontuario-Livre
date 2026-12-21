// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { nomeComparavel } from './medicacao'
import { diferencaDias, type DiaISO } from './datas'
import type { Medicacao, Paciente } from './tipos'

/**
 * Alertas que ligam a medicação em uso à fase reprodutiva da paciente.
 * Regra do app: sinalizar, não diagnosticar nem prescrever. É um guia de apoio: não indica dose nem conduta.
 * Todo alerta termina em "levar a quem prescreve" e cita a fonte. A tabela é pequena e curada de propósito:
 * cada regra nova precisa de revisão clínica antes de entrar.
 *
 * A medicação é reconhecida pelo nome digitado (genérico ou marca comum), sem acento e sem caixa.
 */

export interface Fonte {
  rotulo: string
  url: string
}

export type IdRegra = 'lamotrigina-contraceptivo' | 'valproato-idade-fertil' | 'pos-parto-bipolar' | 'indutor-contraceptivo' | 'litio-gestacao-pos-parto'

export interface RegraAlerta {
  id: IdRegra
  titulo: string
  /** Quando a regra dispara, em palavras simples (para a lista de revisão). */
  gatilho: string
  fontes: Fonte[]
}

export type Importancia = 'alta' | 'media'

export interface AlertaMedicacao {
  regra: RegraAlerta
  importancia: Importancia
  /** Uma linha com a consequência, para a visão compacta do Resumo. */
  resumo: string
  texto: string
  /** Nomes, como digitados, das medicações que dispararam o alerta. */
  medicacoes: string[]
  /** Observação sobre os dados que faltam ou que mudariam o alerta. */
  nota?: string
}

export interface ContextoAlertas {
  paciente: Paciente
  /** Medicações em uso hoje (sem fim ou com fim no futuro). */
  medicacoes: Medicacao[]
  /** Medicações suspensas há pouco (ver `suspensasRecentes`): o efeito dos indutores dura até 28 dias. */
  suspensas?: Medicacao[]
  hoje: DiaISO
  /** Padrão hipomaníaco, maníaco ou misto nos registros diários. */
  humorElevadoNosRegistros: boolean
}

export interface ResultadoAlertas {
  alertas: AlertaMedicacao[]
  /** Gestante ou pós-parto sem a pergunta do histórico respondida na ficha. */
  perguntarHistorico: boolean
}

export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Algum termo aparece no começo de uma palavra do nome (prefixo), sem acento e sem caixa.
 * Termo terminado em `$` só vale como palavra inteira ("diu$" não pega "diurético").
 */
export function citaAlgum(nome: string, termos: string[]): boolean {
  const n = ` ${normalizar(nome)} `
  return termos.some((t) => (t.endsWith('$') ? n.includes(` ${normalizar(t.slice(0, -1))} `) : n.includes(` ${normalizar(t)}`)))
}

export const TERMOS = {
  lamotrigina: ['lamotrigin', 'lamictal', 'lamitor', 'neural$'],
  valproato: ['valpro', 'divalpro', 'depakote', 'depakene', 'valpakine', 'torval', 'zyvalprex'],
  litio: ['litio', 'carbolitium', 'carbolim'],
  topiramato: ['topiramat', 'topamax', 'amato$', 'arasid', 'sigmax', 'temax$', 'egide', 'topit$', 'toptil'],
  indutores: [
    'carbamazepin',
    'tegretol',
    'oxcarbazepin',
    'trileptal',
    'oxcarb',
    'alzepinol',
    'oleptal',
    'zyoxipina',
    'eslicarbazepin',
    'fenitoin',
    'hidantal',
    'fenobarbital',
    'gardenal',
    'primidon',
    'rufinamid',
    'perampanel',
    'modafinil',
    'armodafinil',
    'stavigile',
    'hiperic',
    'hypericum',
    'erva de sao joao',
    'rifampicin',
    'rifaldin',
    'rifabutin',
    'mycobutin',
    'efavirenz',
    'stocrin',
    'nevirapin',
    'viramune',
    'ritonavir',
    'norvir',
    'kaletra',
    'paxlovid',
  ],
  /** Métodos com estrogênio (os que mexem na lamotrigina). */
  estrogenio: [
    'etinilestradiol',
    'etinil',
    'enantato de estradiol',
    'valerato de estradiol',
    'anel vaginal',
    'nuvaring',
    'adesivo anticoncep',
    'evra',
    'mesigyna',
    'perlutan',
    'cyclofemina',
    'yasmin',
    'yaz',
    'diane',
    'selene',
    'microvlar',
    'ciclo 21',
    'qlaira',
    'elani',
    'iumi',
    'tamisa',
  ],
  /** Só progestágeno, por via oral ou implante (afetados pelos indutores): marcas e termos que não deixam dúvida. */
  progestagenio: ['cerazette', 'minipilula', 'mini pilula', 'micronor', 'implanon', 'nexplanon', 'implante', 'desogestrel 75', 'desogestrel 0 075'],
  /**
   * Progestágenos que também entram em pílulas combinadas (Yasmin tem drospirenona, Microvlar tem levonorgestrel).
   * Digitados sem o estrogênio, a composição fica não especificada.
   */
  progestagenioGenerico: ['desogestrel', 'noretisterona', 'drospirenona', 'levonorgestrel', 'etonogestrel', 'gestodeno', 'ciproterona', 'dienogest', 'clormadinona', 'nomegestrol', 'medroxiprogesterona'],
  /** Métodos que os indutores não afetam. */
  diuHormonal: ['mirena', 'kyleena', 'diu$', 'siu$', 'sistema intrauterino'],
  injetavelTrimestral: ['depo provera', 'contracep$', 'injetavel trimestral', 'medroxiprogesterona 150', 'medroxiprogesterona injet'],
  generico: ['anticoncepcional', 'contraceptivo', 'pilula'],
}

/** Indutores para a regra 4: a lista acima mais o topiramato (que tem marcas próprias e limiar de dose). */
const INDUTORES = [...TERMOS.indutores, ...TERMOS.topiramato]

export type Metodo = 'estrogenio' | 'progestagenio' | 'diu-hormonal' | 'injetavel-trimestral' | 'nao-especificado'

/** Métodos hormonais reconhecidos na lista de medicações, mais a situação reprodutiva da ficha. */
export function metodosContraceptivos(medicacoes: Medicacao[], paciente: Paciente): Set<Metodo> {
  const out = new Set<Metodo>()
  for (const m of medicacoes) {
    const nome = `${m.nome} ${m.dose ?? ''} ${m.observacao ?? ''}`
    if (citaAlgum(nome, ['diu de cobre', 'diu cobre', 'cobre$'])) continue
    const generico = citaAlgum(nome, TERMOS.generico)
    if (citaAlgum(nome, TERMOS.estrogenio) || (generico && citaAlgum(nome, ['combinad']))) out.add('estrogenio')
    else if (citaAlgum(nome, TERMOS.diuHormonal)) out.add('diu-hormonal')
    else if (citaAlgum(nome, TERMOS.injetavelTrimestral)) out.add('injetavel-trimestral')
    else if (citaAlgum(nome, TERMOS.progestagenio)) out.add('progestagenio')
    else if (generico || citaAlgum(nome, TERMOS.progestagenioGenerico)) out.add('nao-especificado')
  }
  if (out.size === 0 && paciente.situacaoReprodutiva === 'contracepcao-hormonal') out.add('nao-especificado')
  return out
}

const fonte = {
  lamotrigina: { rotulo: 'MGH Center for Women’s Mental Health: lamotrigina e anticoncepcionais (2008)', url: 'https://womensmentalhealth.org/?p=399' },
  lamictalBula: {
    rotulo: 'Bula do Lamictal (FDA, 2025): interação com contraceptivos',
    url: 'https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/020241s068s069%2C020764s061s062%2C022251s032s033lbl.pdf',
  },
  fsrh: { rotulo: 'FSRH CEU (2022): interações com a contracepção hormonal', url: 'https://apps.nhslothian.scot/files/sites/2/drug-interactions-with-hormonal-contraception-5may2022.pdf' },
  modafinila: { rotulo: 'Bula do Stavigile (modafinila)', url: 'https://www.saudedireta.com.br/catinc/drugs/bulas/stavigile.pdf' },
  valproatoMhra: { rotulo: 'MHRA: valproato e riscos reprodutivos (2025)', url: 'https://www.gov.uk/guidance/valproate-reproductive-risks' },
  valproato2018: {
    rotulo: 'MHRA (2018): valproato contraindicado sem programa de prevenção da gravidez',
    url: 'https://www.gov.uk/drug-safety-update/valproate-medicines-epilim-depakote-contraindicated-in-women-and-girls-of-childbearing-potential-unless-conditions-of-pregnancy-prevention-programme-are-met',
  },
  wesseloo: {
    rotulo: 'Wesseloo et al., Am J Psychiatry 2016: recaída pós-parto no transtorno bipolar',
    url: 'https://womensmentalhealth.org/posts/risk-of-postpartum-illness-in-women-with-histories-of-bipolar-disorder-or-postpartum-psychosis/',
  },
  indutores: { rotulo: 'NHS SPS: contracepção com medicamentos indutores enzimáticos', url: 'https://sps.nhs.uk/articles/using-contraception-with-enzyme-inducing-medicines' },
  litio: {
    rotulo: 'NHS GGC: lítio na gestação e na amamentação',
    url: 'https://rightdecisions.scot.nhs.uk/mypsych-app/working-in-greater-glasgow-clyde/medicines-companion/antidepressants-mood-stabilisers/use-of-lithium-in-pregnancy-breastfeeding',
  },
}

export const REGRAS: Record<IdRegra, RegraAlerta> = {
  'lamotrigina-contraceptivo': {
    id: 'lamotrigina-contraceptivo',
    titulo: 'Lamotrigina com anticoncepcional hormonal',
    gatilho:
      'Lamotrigina em uso e contracepção hormonal (na situação reprodutiva da ficha ou um anticoncepcional na lista de medicações), exceto quando o único método é DIU hormonal ou injetável trimestral. Importância alta quando o método tem estrogênio; média quando o método não é conhecido ou é só de progestágeno.',
    fontes: [fonte.lamictalBula, fonte.fsrh, fonte.lamotrigina],
  },
  'valproato-idade-fertil': {
    id: 'valproato-idade-fertil',
    titulo: 'Valproato em quem pode engravidar',
    gatilho:
      'Valproato (ácido valproico, divalproato) em uso, situação reprodutiva diferente de menopausa e "não se aplica" (ou pergunta "Menstrua atualmente?" sem resposta), e idade de 10 a 55 anos quando a data de nascimento existe. Importância alta sempre; texto próprio para gestante.',
    fontes: [fonte.valproatoMhra, fonte.valproato2018],
  },
  'pos-parto-bipolar': {
    id: 'pos-parto-bipolar',
    titulo: 'Pós-parto com histórico de humor elevado',
    gatilho:
      'Gestante, ou pós-parto há menos de 12 meses, com histórico de transtorno bipolar, mania/hipomania ou psicose pós-parto marcado na ficha, ou com padrão hipomaníaco, maníaco ou misto nos registros diários. Sem o histórico respondido, o app pergunta.',
    fontes: [fonte.wesseloo],
  },
  'indutor-contraceptivo': {
    id: 'indutor-contraceptivo',
    titulo: 'Indutor enzimático com anticoncepcional hormonal',
    gatilho:
      'Carbamazepina, oxcarbazepina, eslicarbazepina, fenitoína, fenobarbital, primidona, rufinamida, perampanel, topiramato (qualquer dose; importância média abaixo de 200 mg/dia), modafinila, armodafinila, rifampicina, rifabutina, efavirenz, nevirapina, ritonavir ou hipérico em uso ou suspensos há até 28 dias, com contracepção hormonal que não seja só DIU hormonal ou injetável trimestral.',
    fontes: [fonte.indutores, fonte.fsrh, fonte.modafinila],
  },
  'litio-gestacao-pos-parto': {
    id: 'litio-gestacao-pos-parto',
    titulo: 'Lítio na gestação ou no pós-parto',
    gatilho: 'Lítio em uso e situação gestante ou pós-parto há menos de 12 meses.',
    fontes: [fonte.litio],
  },
}

export const ORDEM_REGRAS: IdRegra[] = ['lamotrigina-contraceptivo', 'valproato-idade-fertil', 'pos-parto-bipolar', 'indutor-contraceptivo', 'litio-gestacao-pos-parto']

function idade(nascimento: DiaISO | undefined, hoje: DiaISO): number | null {
  if (!nascimento) return null
  const [a, m, d] = nascimento.split('-').map(Number)
  const [ha, hm, hd] = hoje.split('-').map(Number)
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0)
}

const DIAS_POS_PARTO = 365

/** Pós-parto há menos de 12 meses (sem data, vale enquanto a ficha disser pós-parto). */
function emPosParto(p: Paciente, hoje: DiaISO): boolean {
  if (p.situacaoReprodutiva !== 'pos-parto') return false
  return !p.situacaoDesde || diferencaDias(hoje, p.situacaoDesde) <= DIAS_POS_PARTO
}

function semanasDesde(p: Paciente, hoje: DiaISO): number | null {
  if (!p.situacaoDesde) return null
  return Math.floor(diferencaDias(hoje, p.situacaoDesde) / 7)
}

const rotuloMed = (m: Medicacao) => `${m.nome}${m.dose ? ` ${m.dose}` : ''}`
const nomes = (meds: Medicacao[], termos: string[]) => meds.filter((m) => citaAlgum(m.nome, termos)).map(rotuloMed)

/** Dose em mg por dia lida do texto ("100 mg", "2x 100mg", "100 mg 2x ao dia"); null se não der para ler. */
export function doseDiariaMg(texto: string): number | null {
  const t = normalizar(texto)
  const mg = t.match(/(\d+(?:[.,]\d+)?)\s*mg/)
  if (!mg) return null
  const vezes = t.match(/(\d)\s*x/) ?? t.match(/(\d)\s*vezes/)
  const intervalo = t.match(/\b(6|8|12)\s+\1\s*h/) // "12/12h" vira "12 12h"
  const porDia = vezes ? Number(vezes[1]) : intervalo ? 24 / Number(intervalo[1]) : 1
  return Number(mg[1].replace(',', '.')) * porDia
}

export function avaliarAlertas({ paciente: p, medicacoes, suspensas, hoje, humorElevadoNosRegistros }: ContextoAlertas): ResultadoAlertas {
  const alertas: AlertaMedicacao[] = []
  const metodos = metodosContraceptivos(medicacoes, p)
  const situacao = p.situacaoReprodutiva
  const gestante = situacao === 'gestante'
  const posParto = emPosParto(p, hoje)
  // "Menstrua atualmente?" sem resposta grava "nao-se-aplica" (domain/cadastro.ts), mas ninguém disse isso.
  const semResposta = p.menstrua === 'nao-informado'
  // Sem acompanhar o ciclo e com a situação no padrão, ou sem resposta, não sabemos se a pessoa pode engravidar.
  const situacaoIncerta = semResposta || (!p.acompanharCiclo && situacao === 'ciclando')

  // 1. Lamotrigina + anticoncepcional
  const lamo = nomes(medicacoes, TERMOS.lamotrigina)
  // DIU hormonal e injetável trimestral: efeito sobre a lamotrigina não esperado (FSRH 2022).
  const metodosLamo = [...metodos].filter((m) => m !== 'diu-hormonal' && m !== 'injetavel-trimestral')
  if (lamo.length && metodosLamo.length) {
    const comEstrogenio = metodos.has('estrogenio')
    const desconhecido = metodos.has('nao-especificado')
    alertas.push({
      regra: REGRAS['lamotrigina-contraceptivo'],
      importancia: comEstrogenio ? 'alta' : 'media',
      medicacoes: lamo,
      resumo: comEstrogenio
        ? 'O estrogênio do anticoncepcional pode baixar o nível da lamotrigina pela metade.'
        : desconhecido
          ? 'Se o anticoncepcional tiver estrogênio, o nível da lamotrigina pode cair pela metade.'
          : 'Método só de progestágeno: efeito pequeno sobre o nível da lamotrigina; a lamotrigina pode reduzir um pouco o efeito do progestágeno.',
      texto: comEstrogenio
        ? 'O estrogênio do anticoncepcional acelera a eliminação da lamotrigina: o nível cai cerca de 50% e pode dobrar ao fim da semana de pausa. Oscilações de humor ou efeitos colaterais (tontura, visão dupla, falta de coordenação) que acompanham a cartela podem ser efeito da interação, e não do ciclo. Começar ou parar o anticoncepcional muda o nível da lamotrigina: quem prescreve precisa saber. Levar a quem prescreve.'
        : desconhecido
          ? 'Se o anticoncepcional tiver estrogênio (pílula combinada, anel, adesivo, injetável mensal), o nível da lamotrigina cai cerca de 50% e pode dobrar ao fim da semana de pausa; oscilações que acompanham a cartela podem ser farmacológicas. Vale confirmar o método e levar a quem prescreve.'
          : 'Com método só de progestágeno, o nível da lamotrigina muda pouco (com desogestrel pode subir um pouco em algumas pessoas). No sentido inverso, a lamotrigina pode reduzir um pouco a exposição ao progestágeno da minipílula e do implante. Se houver troca para um método com estrogênio, o nível da lamotrigina cai cerca de 50%. Vale levar a quem prescreve e a quem acompanha a contracepção.',
      nota: desconhecido && !comEstrogenio ? 'Composição não identificada: registre o anticoncepcional com o nome comercial ou com o estrogênio e o progestágeno (drospirenona e levonorgestrel, por exemplo, também entram em pílulas combinadas).' : undefined,
    })
  }

  // 2. Valproato em quem pode engravidar
  const valp = nomes(medicacoes, TERMOS.valproato)
  const anos = idade(p.nascimento, hoje)
  const podeEngravidar = situacao !== 'menopausa' && (situacao !== 'nao-se-aplica' || semResposta) && (anos === null || (anos >= 10 && anos <= 55))
  if (valp.length && podeEngravidar) {
    alertas.push({
      regra: REGRAS['valproato-idade-fertil'],
      importancia: 'alta',
      medicacoes: valp,
      resumo: gestante ? 'Valproato na gestação: alto risco de malformação e de problemas de desenvolvimento.' : 'O valproato exige programa de prevenção da gravidez em quem pode engravidar.',
      texto: gestante
        ? 'Gestante em uso de valproato: cerca de 1 em cada 9 bebês expostos tem malformação e 3 a 4 em cada 10 crianças têm problemas de desenvolvimento. Levar a quem prescreve e ao obstetra com urgência. Não suspender por conta própria.'
        : `${situacaoIncerta ? 'Se a pessoa pode engravidar: o' : 'O'} valproato é contraindicado em quem pode engravidar, a menos que siga um programa de prevenção da gravidez (contracepção eficaz e revisão anual dos riscos com o especialista). Na gestação, cerca de 1 em cada 9 bebês expostos tem malformação e 3 a 4 em cada 10 crianças têm problemas de desenvolvimento. Vale confirmar com quem prescreve se o programa está sendo seguido. Não suspender por conta própria.`,
      nota: semResposta
        ? 'A ficha está sem resposta em "Menstrua atualmente?". Se não se aplica, responda "Não" e escolha "Não se aplica".'
        : situacaoIncerta
          ? 'A ficha não acompanha o ciclo. Se não se aplica, marque a situação reprodutiva como "Não se aplica".'
          : undefined,
    })
  }

  // 3. Pós-parto (ou gestação) com histórico de humor elevado
  const periodoDeRisco = gestante || posParto
  const perguntarHistorico = periodoDeRisco && p.historicoHumorElevado === undefined
  if (periodoDeRisco && (p.historicoHumorElevado || humorElevadoNosRegistros)) {
    const semanas = posParto ? semanasDesde(p, hoje) : null
    const origem = p.historicoHumorElevado ? 'histórico marcado na ficha' : 'padrão de humor elevado nos registros diários'
    alertas.push({
      regra: REGRAS['pos-parto-bipolar'],
      importancia: 'alta',
      medicacoes: [],
      resumo: gestante ? 'Com histórico de humor elevado, o pós-parto é o período de maior risco de recaída.' : 'Com histórico de bipolar ou psicose pós-parto, cerca de 1 em 3 mulheres tem recaída no pós-parto.',
      texto: `${semanas !== null ? `${semanas === 1 ? '1 semana' : `${semanas} semanas`} após o parto. ` : ''}Em mulheres com transtorno bipolar, cerca de 37% têm recaída no pós-parto (66% entre as que ficaram sem medicação na gestação e 23% entre as que usaram profilaxia); com histórico só de psicose pós-parto, cerca de 31%. ${
        gestante
          ? 'Vale levar a quem prescreve, antes do parto, o planejamento da prevenção e do acompanhamento das primeiras semanas.'
          : 'Vale acompanhar sono e humor de perto e levar a quem prescreve o plano de prevenção.'
      }`,
      nota: `Origem: ${origem}.${p.historicoHumorElevado ? '' : ' Os números vêm de estudos com diagnóstico de transtorno bipolar ou psicose pós-parto; um padrão nos registros não é diagnóstico.'}`,
    })
  }

  // 4. Indutor enzimático + anticoncepcional (o efeito dura até 28 dias depois de parar o indutor)
  const indutEmUso = medicacoes.filter((m) => citaAlgum(m.nome, INDUTORES))
  const indutSuspensos = (suspensas ?? []).filter((m) => citaAlgum(m.nome, INDUTORES) && !indutEmUso.some((u) => normalizar(u.nome) === normalizar(m.nome)))
  const afetados = [...metodos].filter((m) => m === 'estrogenio' || m === 'progestagenio' || m === 'nao-especificado')
  if ((indutEmUso.length || indutSuspensos.length) && afetados.length) {
    const todos = [...indutEmUso, ...indutSuspensos]
    const soTopiramato = todos.every((m) => citaAlgum(m.nome, TERMOS.topiramato))
    const mgTopiramato = soTopiramato ? todos.map((m) => doseDiariaMg(`${m.nome} ${m.dose ?? ''} ${m.frequencia ?? ''}`)) : []
    const topiramatoBaixo = soTopiramato && mgTopiramato.every((mg) => mg !== null && mg < 200)
    const soDesconhecido = afetados.includes('nao-especificado') && afetados.length === 1
    const suspensosTexto = indutSuspensos.map((m) => `${m.nome} parou há ${diferencaDias(hoje, m.fim!)} ${diferencaDias(hoje, m.fim!) === 1 ? 'dia' : 'dias'}`)
    alertas.push({
      regra: REGRAS['indutor-contraceptivo'],
      importancia: soDesconhecido || topiramatoBaixo ? 'media' : 'alta',
      medicacoes: [...indutEmUso.map(rotuloMed), ...indutSuspensos.map((m) => `${rotuloMed(m)} (suspensa)`)],
      resumo: `${soTopiramato ? 'O topiramato' : 'O indutor enzimático'} pode reduzir a eficácia do anticoncepcional hormonal.`,
      texto: `${
        soTopiramato
          ? 'O topiramato pode reduzir a eficácia do anticoncepcional hormonal. O efeito está bem descrito a partir de 200 mg por dia, mas, como o topiramato também faz mal ao feto, a FSRH recomenda considerar o risco em qualquer dose. '
          : ''
      }Indutores enzimáticos reduzem a eficácia da pílula combinada, do injetável mensal, da minipílula, do anel, do adesivo e do implante, e o efeito dura até 28 dias depois de parar o indutor: há risco de gravidez não planejada, e vários desses remédios fazem mal ao feto. DIU e injetável trimestral não são afetados. Também interferem na pílula do dia seguinte: quem prescreve precisa saber se ela for usada. ${
        suspensosTexto.length ? `${suspensosTexto.join('; ')}; o efeito pode durar até 28 dias. ` : ''
      }Vale levar a quem prescreve e a quem acompanha a contracepção.`,
    })
  }

  // 5. Lítio na gestação ou no pós-parto
  const lit = nomes(medicacoes, TERMOS.litio)
  if (lit.length && periodoDeRisco) {
    alertas.push({
      regra: REGRAS['litio-gestacao-pos-parto'],
      importancia: 'alta',
      medicacoes: lit,
      resumo: gestante ? 'O nível do lítio muda na gestação e pode subir de repente logo após o parto.' : 'Logo após o parto, o nível do lítio pode subir para a faixa tóxica.',
      texto: gestante
        ? 'Na gestação o nível do lítio muda (tende a cair com o aumento da filtração dos rins) e, logo depois do parto, pode subir de repente para a faixa tóxica. As diretrizes pedem dosagens do nível ao longo da gestação, mais próximas no fim e logo depois do parto: vale confirmar com quem prescreve se esse acompanhamento está combinado. Levar a quem prescreve e ao obstetra.'
        : 'Logo depois do parto o nível do lítio pode subir para a faixa tóxica: tremor grosseiro, diarreia, vômitos ou confusão pedem avaliação médica imediata. Vale combinar com quem prescreve o acompanhamento do nível e a amamentação.',
    })
  }

  const ordem = (a: AlertaMedicacao) => (a.importancia === 'alta' ? 0 : 1)
  alertas.sort((a, b) => ordem(a) - ordem(b))
  return { alertas, perguntarHistorico }
}

/** Medicações em uso num dia: sem fim, ou com fim depois do dia; e já iniciadas. */
export function emUso(medicacoes: Medicacao[], hoje: DiaISO): Medicacao[] {
  return medicacoes.filter((m) => (!m.fim || m.fim >= hoje) && (!m.inicio || m.inicio <= hoje))
}

/** Medicações suspensas nos últimos `dias` dias (fim entre hoje − dias e ontem). */
export function suspensasRecentes(medicacoes: Medicacao[], hoje: DiaISO, dias = 28): Medicacao[] {
  // Uma linha encerrada por ajuste de dose não é suspensão: o mesmo remédio continua em outra linha.
  const continuam = new Set(medicacoes.filter((m) => !m.fim || m.fim >= hoje).map((m) => nomeComparavel(m.nome)))
  return medicacoes.filter((m) => m.fim && m.fim < hoje && diferencaDias(hoje, m.fim) <= dias && !continuam.has(nomeComparavel(m.nome)))
}
