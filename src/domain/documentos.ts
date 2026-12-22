// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { formatarDia, type DiaISO } from './datas'
import { textoResumoEscalas } from './escalas'
import { PRAZO_GUARDA } from './guarda'
import type { BlocoDoc, Documento } from './relatorio'
import type { AplicacaoEscala, Paciente, Sessao } from './tipos'

/**
 * Modelos de documento: declaração e relatório psicológico (Res. CFP 06/2019, arts. 9º e 11),
 * contrato de prestação de serviços e termo de consentimento. Cada modelo vira um Documento
 * (o mesmo formato do encaminhamento), que a tela deixa editar antes de emitir.
 * A cópia de tudo que é emitido fica no prontuário (Res. CFP 01/2009): ver DocumentoEmitido.
 */

// Formato comum com o encaminhamento (src/domain/relatorio.ts): a mesma prévia e a mesma impressão.
export type { BlocoDoc, Documento, SecaoDoc } from './relatorio'

export type ModeloCFP = 'declaracao' | 'relatorio' | 'contrato' | 'termo'

export const MODELOS: Record<ModeloCFP, { titulo: string; descricao: string; norma: string }> = {
  declaracao: {
    titulo: 'Declaração',
    descricao: 'Comparecimento ou acompanhamento, com dias e horários. Sem sintomas nem estados psicológicos.',
    norma: 'Res. CFP 06/2019, art. 9º',
  },
  relatorio: {
    titulo: 'Relatório Psicológico',
    descricao: 'Identificação, demanda, procedimento, análise e conclusão. Exige entrevista devolutiva.',
    norma: 'Res. CFP 06/2019, art. 11',
  },
  contrato: {
    titulo: 'Contrato de prestação de serviços psicológicos',
    descricao: 'Honorários, faltas, sigilo e limites, atendimento online e encerramento.',
    norma: 'Código de Ética; Res. CFP 9/2024, art. 7º',
  },
  termo: {
    titulo: 'Termo de consentimento livre e esclarecido',
    descricao: 'Atendimento, registro em prontuário e proteção dos dados (LGPD), com assinatura da paciente.',
    norma: 'Res. CFP 01/2009; Lei 13.709/2018',
  },
}

export interface DadosProfissional {
  nome: string
  crp?: string
  cidade?: string
  contato?: string
  /** "Psicóloga" ou "Psicólogo", no carimbo. */
  titulo?: string
}

export interface ContextoDoc {
  paciente: Paciente
  profissional: DadosProfissional
  /** Data de emissão. */
  data: DiaISO
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function dataPorExtenso(dia: DiaISO): string {
  const [a, m, d] = dia.split('-').map(Number)
  return `${d === 1 ? '1º' : d} de ${MESES[m - 1]} de ${a}`
}

export function localEData(cidade: string | undefined, dia: DiaISO): string {
  return `${cidade?.trim() ? `${cidade.trim()}, ` : ''}${dataPorExtenso(dia)}`
}

export function nomeNoDocumento(p: Paciente): string {
  return p.nomeSocial?.trim() || p.nome
}

/** Linhas do carimbo: nome, título e CRP. */
export function carimbo(p: DadosProfissional): string[] {
  const segunda = [p.titulo?.trim(), p.crp?.trim() ? `CRP ${p.crp.trim()}` : ''].filter(Boolean).join(' · ')
  return [p.nome.trim(), ...(segunda ? [segunda] : [])]
}

/** Dados que faltam no perfil para o documento cumprir a resolução (nome e CRP no carimbo). */
export function faltasNoPerfil(p: DadosProfissional | undefined): string[] {
  const out: string[] = []
  if (!p?.nome?.trim()) out.push('seu nome')
  if (!p?.crp?.trim()) out.push('o CRP')
  if (!p?.cidade?.trim()) out.push('a cidade')
  return out
}

const RODAPE = 'Documento sigiloso. Páginas numeradas e rubricadas; assinatura na última página (Res. CFP 06/2019, art. 5º, § 8º).'

const p = (texto: string): BlocoDoc => ({ tipo: 'paragrafo', texto })

function paragrafos(texto: string): BlocoDoc[] {
  return texto
    .split(/\n\s*\n/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map(p)
}

function validade(texto: string | undefined): BlocoDoc[] {
  const t = texto?.trim()
  return t ? [p(`Prazo de validade do conteúdo deste documento: ${t}.`)] : []
}

// ---------------------------------------------------------------- Declaração

export interface CamposDeclaracao {
  finalidade: string
  tipo: 'comparecimento' | 'acompanhamento'
  /** Comparecimento: dia e horário. */
  dia?: DiaISO
  horaInicio?: string
  horaFim?: string
  /** Acompanhamento: desde quando, como (dias e horários) e até quando. */
  desde?: DiaISO
  frequencia?: string
  ate?: DiaISO
  modalidade: 'presencial' | 'online'
  /** Endereço do consultório (presencial). */
  endereco?: string
  acompanhante?: string
  validade?: string
}

const hora = (h: string | undefined) => (h ? h.replace(':', 'h').replace(/h00$/, 'h') : '')

export function textoDeclaracao(ctx: ContextoDoc, c: CamposDeclaracao): string {
  const nome = nomeNoDocumento(ctx.paciente)
  const onde = c.modalidade === 'online' ? 'por videochamada' : c.endereco?.trim() ? `no consultório situado em ${c.endereco.trim()}` : 'presencialmente, no consultório'
  let quando: string
  if (c.tipo === 'comparecimento') {
    const horario = c.horaInicio ? `, das ${hora(c.horaInicio)}${c.horaFim ? ` às ${hora(c.horaFim)}` : ''}` : ''
    quando = `compareceu a atendimento psicológico no dia ${c.dia ? formatarDia(c.dia) : '___/___/______'}${horario}, ${onde}`
  } else {
    const fim = c.ate ? `, encerrado em ${formatarDia(c.ate)}` : ', em andamento'
    quando = `está em acompanhamento psicológico desde ${c.desde ? formatarDia(c.desde) : '___/___/______'}, com sessões ${c.frequencia?.trim() || '______'}, ${onde}${fim}`
    if (c.ate) quando = quando.replace('está em acompanhamento', 'esteve em acompanhamento')
  }
  const acomp = c.acompanhante?.trim() ? ` ${c.acompanhante.trim()} esteve presente como acompanhante.` : ''
  return `Declaro, para fins de ${c.finalidade.trim() || '______'}, que ${nome} ${quando}.${acomp}`
}

export function gerarDeclaracao(ctx: ContextoDoc, c: CamposDeclaracao, texto = textoDeclaracao(ctx, c)): Documento {
  return {
    titulo: 'Declaração',
    secoes: [{ titulo: '', blocos: [...paragrafos(texto), ...validade(c.validade)] }],
    local: localEData(ctx.profissional.cidade, ctx.data),
    assinatura: carimbo(ctx.profissional),
    rodape: RODAPE,
  }
}

// ---------------------------------------------------------------- Relatório psicológico

export interface CamposRelatorio {
  solicitante: string
  finalidade: string
  demanda: string
  procedimento: string
  analise: string
  conclusao: string
  validade?: string
  /** Nota final facultativa do art. 11, § 6º, III. */
  notaFinal: boolean
}

export const NOTA_FINAL_RELATORIO =
  'Este documento tem caráter sigiloso e extrajudicial e destina-se exclusivamente à finalidade indicada na identificação. A psicóloga ou o psicólogo não se responsabiliza pelo uso dado a ele após a entrevista devolutiva.'

/** Texto inicial do procedimento a partir das sessões: número de encontros, período, duração média e modalidade (art. 11, § 4º, I). */
export function resumoProcedimento(sessoes: Pick<Sessao, 'data' | 'duracaoMin' | 'modalidade'>[]): string {
  if (sessoes.length === 0) return ''
  const ord = [...sessoes].sort((a, b) => (a.data < b.data ? -1 : 1))
  const duracoes = ord.map((s) => s.duracaoMin).filter((d): d is number => typeof d === 'number' && d > 0)
  const media = duracoes.length ? Math.round(duracoes.reduce((s, d) => s + d, 0) / duracoes.length) : null
  const modos = new Set(ord.map((s) => s.modalidade))
  const modalidade = modos.size === 2 ? 'nas modalidades presencial e online' : modos.has('online') ? 'na modalidade online' : 'na modalidade presencial'
  const n = ord.length
  const periodo = n === 1 ? `em ${formatarDia(ord[0].data)}` : `entre ${formatarDia(ord[0].data)} e ${formatarDia(ord[n - 1].data)}`
  return `Foram realizados ${n === 1 ? '1 atendimento' : `${n} atendimentos`} de psicoterapia individual ${periodo}${media ? `, com duração média de ${media} minutos` : ''}, ${modalidade}. Referencial teórico-metodológico: ______.`
}

export function gerarRelatorio(ctx: ContextoDoc, c: CamposRelatorio): Documento {
  const autoria = carimbo(ctx.profissional).join(', ')
  const conclusao = [...paragrafos(c.conclusao), ...validade(c.validade)]
  if (c.notaFinal) conclusao.push(p(NOTA_FINAL_RELATORIO))
  return {
    titulo: 'Relatório Psicológico',
    secoes: [
      {
        titulo: 'Identificação',
        blocos: [
          {
            tipo: 'campos',
            pares: [
              ['Pessoa atendida', nomeNoDocumento(ctx.paciente)],
              ['Solicitante', c.solicitante.trim() || '—'],
              ['Finalidade', c.finalidade.trim() || '—'],
              ['Autoria', autoria],
            ],
          },
        ],
      },
      { titulo: 'Descrição da demanda', blocos: paragrafos(c.demanda) },
      { titulo: 'Procedimento', blocos: paragrafos(c.procedimento) },
      { titulo: 'Análise', blocos: paragrafos(c.analise) },
      { titulo: 'Conclusão', blocos: conclusao },
    ],
    local: localEData(ctx.profissional.cidade, ctx.data),
    assinatura: carimbo(ctx.profissional),
    rodape: RODAPE,
  }
}

/** O que falta para o relatório ter as cinco partes do art. 11. */
export function faltasNoRelatorio(c: CamposRelatorio): string[] {
  const out: string[] = []
  if (!c.finalidade.trim()) out.push('finalidade')
  if (!c.demanda.trim()) out.push('descrição da demanda')
  if (!c.procedimento.trim()) out.push('procedimento')
  if (!c.analise.trim()) out.push('análise')
  if (!c.conclusao.trim()) out.push('conclusão')
  return out
}

// ---------------------------------------------------------------- Contrato

export interface CamposContrato {
  responsavel?: string
  frequencia: string
  duracaoMin: number
  modalidade: 'presencial' | 'online' | 'ambas'
  localOuPlataforma: string
  valor: string
  pagamento: string
  reajuste: string
  avisoFaltaHoras: number
  ferias: string
  contatoEntreSessoes: string
}

export const CONTRATO_PADRAO: Omit<CamposContrato, 'valor' | 'localOuPlataforma'> = {
  frequencia: 'semanais',
  duracaoMin: 50,
  modalidade: 'presencial',
  pagamento: 'por sessão, até o dia do atendimento, por Pix ou transferência',
  reajuste: 'uma vez por ano, com aviso de 30 dias',
  avisoFaltaHoras: 24,
  ferias: 'As férias de cada parte são combinadas com pelo menos 30 dias de antecedência e não são cobradas.',
  contatoEntreSessoes: 'Mensagens servem para combinar horários. Assuntos clínicos ficam para a sessão, salvo urgência.',
}

/** Seções do contrato como texto editável (título → parágrafos separados por linha em branco). */
export function secoesContrato(c: CamposContrato): { titulo: string; texto: string }[] {
  const modalidade = c.modalidade === 'ambas' ? 'presencial ou online, conforme combinado' : c.modalidade
  const onde = c.localOuPlataforma.trim() ? ` (${c.localOuPlataforma.trim()})` : ''
  const secoes = [
    {
      titulo: '1. Do serviço',
      texto: `Atendimento psicológico (psicoterapia individual) em sessões ${c.frequencia.trim()} de ${c.duracaoMin} minutos, na modalidade ${modalidade}${onde}. A psicoterapia não tem duração definida de antemão: objetivos e andamento são revistos em conjunto ao longo do processo.`,
    },
    {
      titulo: '2. Honorários',
      texto: `O valor de cada sessão é ${c.valor.trim() || 'R$ ______'}, pago ${c.pagamento.trim()}. O valor pode ser reajustado ${c.reajuste.trim()}.\n\nOs recibos são emitidos pelo Receita Saúde (Receita Federal), no CPF de quem paga.`,
    },
    {
      titulo: '3. Faltas, atrasos e remarcações',
      texto: `Faltas avisadas com pelo menos ${c.avisoFaltaHoras} horas de antecedência podem ser remarcadas, conforme a disponibilidade, sem cobrança. Faltas sem esse aviso são cobradas. Atrasos não estendem o horário de término da sessão.\n\n${c.ferias.trim()}`,
    },
    {
      titulo: '4. Sigilo e seus limites',
      texto:
        'Tudo o que é dito nas sessões é sigiloso (Código de Ética Profissional do Psicólogo, art. 9º). O sigilo só pode ser quebrado nas situações previstas no art. 10 do Código, como risco grave à vida ou à integridade da pessoa atendida ou de terceiros, buscando o menor prejuízo e restrito às informações estritamente necessárias.\n\nDocumentos sobre o atendimento só são emitidos com o conhecimento da pessoa atendida e para a finalidade combinada.',
    },
    {
      titulo: '5. Registro e guarda',
      texto: `As sessões são registradas em prontuário, como exige o Conselho Federal de Psicologia (Res. CFP 01/2009). A pessoa atendida tem direito de acesso ao prontuário. O prontuário é guardado, com sigilo, por ${PRAZO_GUARDA}.`,
    },
  ]
  if (c.modalidade !== 'presencial') {
    secoes.push({
      titulo: `${secoes.length + 1}. Atendimento online`,
      texto: `As sessões online acontecem por ${c.localOuPlataforma.trim() || '______'}, escolhida por proteger o sigilo da conversa (Res. CFP 9/2024, art. 7º). As duas partes ficam em local reservado e ninguém grava a sessão sem acordo por escrito. Se a conexão cair, a psicóloga ou o psicólogo liga de volta; persistindo a falha, a sessão é remarcada sem cobrança.\n\nEm urgência fora do horário da sessão, procure SAMU (192), CVV (188) ou o CAPS da sua região.`,
    })
  }
  secoes.push(
    { titulo: `${secoes.length + 1}. Contato entre as sessões`, texto: c.contatoEntreSessoes.trim() },
    {
      titulo: `${secoes.length + 2}. Encerramento`,
      texto:
        'Qualquer das partes pode encerrar o acompanhamento, de preferência com uma sessão de fechamento. Se for o caso, a psicóloga ou o psicólogo faz o encaminhamento adequado.',
    },
  )
  return secoes
}

function partes(ctx: ContextoDoc, responsavel?: string): BlocoDoc {
  const pares: [string, string][] = [
    ['Psicóloga(o)', carimbo(ctx.profissional).join(', ')],
    ['Pessoa atendida', nomeNoDocumento(ctx.paciente)],
  ]
  if (responsavel?.trim()) pares.push(['Responsável legal', responsavel.trim()])
  return { tipo: 'campos', pares }
}

function assinaturaDaPessoa(ctx: ContextoDoc, responsavel?: string): BlocoDoc {
  const quem = responsavel?.trim() ? `${responsavel.trim()} (responsável legal)` : nomeNoDocumento(ctx.paciente)
  return p(`______________________________\n${quem}`)
}

/**
 * Contrato e termo: partes, seções de texto, e no fim local e data seguidos das duas assinaturas
 * (a da pessoa atendida aqui, a do profissional com carimbo em `assinatura`). Por isso `local` fica vazio.
 */
export function gerarDeTextos(titulo: string, ctx: ContextoDoc, textos: { titulo: string; texto: string }[], responsavel?: string): Documento {
  return {
    titulo,
    secoes: [
      { titulo: 'Partes', blocos: [partes(ctx, responsavel)] },
      ...textos.map((s) => ({ titulo: s.titulo, blocos: paragrafos(s.texto) })),
      { titulo: '', blocos: [p(localEData(ctx.profissional.cidade, ctx.data)), assinaturaDaPessoa(ctx, responsavel)] },
    ],
    local: '',
    assinatura: carimbo(ctx.profissional),
    rodape: RODAPE,
  }
}

// ---------------------------------------------------------------- Termo de consentimento

export interface CamposTermo {
  responsavel?: string
  /** O cofre sincroniza por servidor na nuvem (Cloudflare): cita a transferência internacional. */
  sincronizacaoNuvem: boolean
  escalas: boolean
  online: boolean
}

export function secoesTermo(ctx: ContextoDoc, c: CamposTermo): { titulo: string; texto: string }[] {
  const nome = nomeNoDocumento(ctx.paciente)
  const quem = c.responsavel?.trim() ? `Eu, ${c.responsavel.trim()}, responsável legal por ${nome}, declaro` : `Eu, ${nome}, declaro`
  const nuvem = c.sincronizacaoNuvem
    ? ' Para sincronizar os aparelhos da psicóloga ou do psicólogo, uma cópia cifrada passa por um servidor da Cloudflare, que pode ficar fora do Brasil (transferência internacional, Lei 13.709/2018, art. 33). Esse servidor não tem a chave e não consegue ler o conteúdo.'
    : ''
  const secoes = [
    {
      titulo: '1. Atendimento',
      texto: `${quem} que fui informada(o) sobre a natureza do atendimento psicológico, que é voluntário e pode ser interrompido a qualquer momento.`,
    },
    {
      titulo: '2. Registro em prontuário',
      texto: `O atendimento é registrado em prontuário, como exige o Conselho Federal de Psicologia (Res. CFP 01/2009). Tenho direito de acesso ao prontuário e a cópias dos documentos emitidos sobre mim. O prontuário é guardado por ${PRAZO_GUARDA}.`,
    },
    {
      titulo: '3. Proteção dos dados',
      texto: `Os dados de saúde são dados pessoais sensíveis (Lei 13.709/2018, art. 11) e são usados para prestar o atendimento e cumprir obrigações profissionais. O prontuário fica num aplicativo que guarda tudo cifrado nos aparelhos da psicóloga ou do psicólogo.${nuvem} Os dados não são compartilhados com terceiros sem a minha autorização, salvo obrigação legal, e não passam por inteligência artificial.`,
    },
  ]
  if (c.escalas) {
    secoes.push({
      titulo: `${secoes.length + 1}. Questionários de acompanhamento`,
      texto: 'Poderei responder a questionários de rastreio, como o PHQ-9 e o GAD-7, para acompanhar a evolução. Eles não dão diagnóstico e as respostas ficam no prontuário.',
    })
  }
  if (c.online) {
    secoes.push({
      titulo: `${secoes.length + 1}. Atendimento online`,
      texto:
        'Nas sessões online, fico em local reservado e não gravo a sessão sem acordo por escrito. Fui informada(o) da plataforma usada e de como o sigilo é protegido (Res. CFP 9/2024, art. 7º), e de que, em urgência, posso procurar SAMU (192), CVV (188) ou o CAPS da minha região.',
    })
  }
  secoes.push({
    titulo: `${secoes.length + 1}. Meus direitos`,
    texto:
      'Posso retirar este consentimento a qualquer momento, sem prejuízo do atendimento já feito, ressalvada a guarda obrigatória do prontuário. Posso pedir informações, acesso ou correção dos meus dados (Lei 13.709/2018, art. 18).',
  })
  return secoes
}

/**
 * Texto simples de um Documento, para a cópia arquivada (DocumentoEmitido.texto). Difere de documentoEmTexto
 * (relatorio.ts) porque pula título de seção vazio e local vazio (declaração, contrato e termo).
 */
export function documentoEmTextoSimples(d: Documento): string {
  const linhas: string[] = [d.titulo.toUpperCase(), '']
  for (const s of d.secoes) {
    if (s.titulo) linhas.push(s.titulo, '')
    for (const b of s.blocos) {
      if (b.tipo === 'paragrafo') linhas.push(b.texto, '')
      else if (b.tipo === 'lista') linhas.push(...b.itens.map((i) => `- ${i}`), '')
      else if (b.tipo === 'campos') linhas.push(...b.pares.map(([k, v]) => `${k}: ${v}`), '')
      else linhas.push(b.titulo, ...b.linhas, '')
    }
  }
  if (d.local) linhas.push(d.local, '')
  linhas.push('______________________________', ...d.assinatura)
  return linhas.join('\n')
}

// ---------------------------------------------------------------- Valores iniciais dos formulários

type SessaoBase = Pick<Sessao, 'data' | 'duracaoMin' | 'modalidade'>

const ordenarSessoes = <T extends SessaoBase>(sessoes: T[]) => [...sessoes].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))

/** Declaração de comparecimento na última sessão (ou hoje), com a modalidade dela; acompanhamento desde a primeira. */
export function camposDeclaracaoIniciais(sessoes: SessaoBase[], hoje: DiaISO): CamposDeclaracao {
  const ord = ordenarSessoes(sessoes)
  const ultima = ord.at(-1)
  return {
    finalidade: '',
    tipo: 'comparecimento',
    dia: ultima?.data ?? hoje,
    desde: ord[0]?.data,
    frequencia: 'semanais',
    modalidade: ultima?.modalidade ?? 'presencial',
  }
}

/** Contrato com a modalidade e a duração mais comuns nas sessões já registradas. */
export function camposContratoIniciais(sessoes: SessaoBase[]): CamposContrato {
  const modos = new Set(sessoes.map((s) => s.modalidade))
  const duracoes = sessoes.map((s) => s.duracaoMin).filter((d): d is number => typeof d === 'number' && d > 0)
  const contagem = new Map<number, number>()
  for (const d of duracoes) contagem.set(d, (contagem.get(d) ?? 0) + 1)
  const maisComum = [...contagem.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0]
  return {
    ...CONTRATO_PADRAO,
    duracaoMin: maisComum ?? CONTRATO_PADRAO.duracaoMin,
    modalidade: modos.size === 2 ? 'ambas' : modos.has('online') ? 'online' : 'presencial',
    valor: '',
    localOuPlataforma: '',
  }
}

/** Frase para o procedimento do relatório com o último resultado de cada escala, como fonte complementar. */
export function fraseEscalasProcedimento(aplicacoes: AplicacaoEscala[]): string {
  const linhas = textoResumoEscalas(aplicacoes)
  if (linhas.length === 0) return ''
  const siglas = linhas.map((l) => l.split(' ')[0])
  const nomes = siglas.length === 1 ? `o questionário de rastreio ${siglas[0]}` : `os questionários de rastreio ${siglas.slice(0, -1).join(', ')} e ${siglas.at(-1)}`
  return `Como fonte complementar de informação, sem finalidade diagnóstica, foram usados ${nomes} (domínio público; não são testes psicológicos do SATEPSI). Último resultado: ${linhas.join('; ')}.`
}

const TERMOS_CLINICOS = ['ansiedade', 'ansios', 'depress', 'transtorno', 'diagnost', 'cid', 'sintoma', 'crise', 'panico', 'bipolar', 'tdah', 'tept', 'tdpm', 'surto', 'psicose', 'suicid', 'automutila']

/** Termos clínicos num texto de declaração, que não deve ter sintomas nem estados psicológicos (art. 9º, § 1º). */
export function termosClinicosNaDeclaracao(texto: string): string[] {
  const palavras = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
  const achados = new Set<string>()
  for (const w of palavras) {
    for (const t of TERMOS_CLINICOS) {
      if (t === 'cid' ? w === 'cid' || /^cid-?\d/.test(w) || /^f\d{2}/.test(w) : w.startsWith(t)) achados.add(w)
    }
  }
  return [...achados]
}

/** Título sugerido para a janela de impressão, que vira o nome do PDF. */
export function nomeArquivoDocumento(titulo: string, paciente: Paciente, data: DiaISO): string {
  return `${titulo} - ${nomeNoDocumento(paciente)} - ${data}`
}
