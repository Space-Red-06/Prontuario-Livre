// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { estadoAtual, ROTULO_FASE } from './ciclo'
import { secaoDiario, secaoDocumentos, secaoEscalas, TITULO_COPIA } from './copiaCompleta'
import { diferencaDias, formatarDia, type DiaISO } from './datas'
import { unificarDiario } from './diarioPaciente'
import { detectarSinais, ROTULO_SINAL } from './humor'
import { analisarPreMenstrual, ROTULO_DIMENSAO } from './premenstrual'
import { ROTULO_SITUACAO, type Alergia, type Alerta, type AplicacaoEscala, type DocumentoEmitido, type Medicacao, type Menstruacao, type NivelRisco, type Paciente, type Profissional, type RegistroDiario, type Sessao } from './tipos'

/**
 * Monta o relatório de encaminhamento a partir do prontuário, na estrutura do relatório psicológico da
 * Res. CFP 06/2019 (art. 11): identificação, descrição da demanda, procedimento, análise e conclusão.
 * Só entra o que o profissional marcar (Código de Ética, art. 6º, b, e art. 12: apenas o necessário).
 * O registro restrito e os dados de pagamento nunca entram.
 */

export type Finalidade = 'psiquiatra' | 'profissional' | 'psicologo' | 'paciente' | 'outro'

export const ROTULO_FINALIDADE: Record<Finalidade, string> = {
  psiquiatra: 'Psiquiatra ou médico',
  profissional: 'Outro profissional de saúde',
  psicologo: 'Troca de psicólogo',
  paciente: 'Cópia para a paciente',
  outro: 'Outro',
}

export const DESCRICAO_FINALIDADE: Record<Finalidade, string> = {
  psiquiatra: 'Avaliação ou ajuste de medicação. Leva medicações, alergias e os padrões de humor, sono e ciclo.',
  profissional: 'Trabalho conjunto (ginecologia, nutrição, terapia ocupacional…). Leva só o necessário para o objetivo.',
  psicologo: 'Continuidade do acompanhamento com outro psicólogo. Pode levar a evolução das sessões.',
  paciente: 'Prontuário inteiro, como a paciente tem direito (Res. CFP 01/2009, art. 5º, II).',
  outro: 'Escolha à mão o que incluir.',
}

export type Parte =
  | 'identificacao'
  | 'demanda'
  | 'procedimento'
  | 'medicacoes'
  | 'historicoMedicacoes'
  | 'alergias'
  | 'observacoes'
  | 'risco'
  | 'sinais'
  | 'ciclo'
  | 'sessoes'
  | 'evolucao'
  | 'escalas'
  | 'diario'
  | 'documentos'
  | 'encerramento'

export const ROTULO_PARTE: Record<Parte, string> = {
  identificacao: 'Identificação (nome, nascimento, pronomes)',
  demanda: 'Demanda e objetivos',
  procedimento: 'Procedimento (período, número e frequência das sessões)',
  medicacoes: 'Medicações em uso',
  historicoMedicacoes: 'Histórico de medicações',
  alergias: 'Alergias',
  observacoes: 'Observações clínicas',
  risco: 'Avaliações de risco',
  sinais: 'Sinais nos registros de humor e sono',
  ciclo: 'Ciclo menstrual e padrão pré-menstrual',
  sessoes: 'Lista de sessões (datas)',
  evolucao: 'Evolução completa das sessões',
  escalas: 'Escalas (PHQ-9 e GAD-7) com as respostas',
  diario: 'Registros diários e menstruações, dia a dia',
  documentos: 'Documentos emitidos, com o texto',
  encerramento: 'Encerramento do acompanhamento',
}

export const PARTES_POR_FINALIDADE: Record<Finalidade, Parte[]> = {
  psiquiatra: ['identificacao', 'demanda', 'procedimento', 'medicacoes', 'historicoMedicacoes', 'alergias', 'risco', 'sinais', 'ciclo'],
  profissional: ['identificacao', 'demanda', 'procedimento'],
  psicologo: ['identificacao', 'demanda', 'procedimento', 'medicacoes', 'historicoMedicacoes', 'alergias', 'observacoes', 'risco', 'sinais', 'ciclo', 'sessoes', 'evolucao'],
  paciente: ['identificacao', 'demanda', 'procedimento', 'medicacoes', 'historicoMedicacoes', 'alergias', 'observacoes', 'risco', 'sinais', 'ciclo', 'sessoes', 'evolucao', 'escalas', 'diario', 'documentos', 'encerramento'],
  outro: ['identificacao', 'demanda', 'procedimento'],
}

/** Partes que só cabem na cópia da própria paciente: para terceiros, o documento leva só o necessário. */
export const PARTES_SO_DA_PACIENTE: Parte[] = ['documentos']

export const TITULO_FINALIDADE: Record<Finalidade, string> = {
  psiquiatra: 'Relatório psicológico para encaminhamento',
  profissional: 'Relatório psicológico para encaminhamento',
  psicologo: 'Relatório psicológico para continuidade do acompanhamento',
  paciente: TITULO_COPIA,
  outro: 'Relatório psicológico',
}

export interface OpcoesRelatorio {
  finalidade: Finalidade
  partes: Parte[]
  destinatario: string
  motivo: string
  analise: string
  desde?: DiaISO
  ate?: DiaISO
  cidade?: string
}

export interface DadosRelatorio {
  paciente: Paciente
  profissional?: Profissional
  medicacoes: Medicacao[]
  alergias: Alergia[]
  alertas: Alerta[]
  sessoes: Sessao[]
  menstruacoes: Menstruacao[]
  diario: RegistroDiario[]
  escalas?: AplicacaoEscala[]
  documentos?: DocumentoEmitido[]
}

export type BlocoDoc =
  | { tipo: 'paragrafo'; texto: string }
  | { tipo: 'lista'; itens: string[] }
  | { tipo: 'campos'; pares: [string, string][] }
  | { tipo: 'sessao'; titulo: string; linhas: string[] }

export interface SecaoDoc {
  titulo: string
  blocos: BlocoDoc[]
}

export interface Documento {
  titulo: string
  secoes: SecaoDoc[]
  local: string
  assinatura: string[]
  rodape: string
}

const ROTULO_RISCO: Record<NivelRisco, string> = {
  'nao-avaliado': 'não avaliado',
  ausente: 'ausente',
  baixo: 'baixo',
  moderado: 'moderado',
  alto: 'alto',
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function dataPorExtenso(dia: DiaISO): string {
  const [a, m, d] = dia.split('-')
  return `${Number(d)} de ${MESES[Number(m) - 1]} de ${a}`
}

function idade(nascimento: DiaISO, hoje: DiaISO): number {
  const [a, m, d] = nascimento.split('-').map(Number)
  const [ha, hm, hd] = hoje.split('-').map(Number)
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0)
}

function frequencia(datas: DiaISO[]): string {
  if (datas.length < 2) return ''
  const intervalos: number[] = []
  for (let i = 1; i < datas.length; i++) intervalos.push(diferencaDias(datas[i], datas[i - 1]))
  intervalos.sort((a, b) => a - b)
  const med = intervalos[Math.floor(intervalos.length / 2)]
  if (med <= 8) return 'semanal'
  if (med <= 16) return 'quinzenal'
  if (med <= 35) return 'mensal'
  return 'irregular'
}

const textoMedicacao = (m: Medicacao) => [m.nome, m.dose, m.frequencia].filter(Boolean).join(' ') + (m.prescritor ? ` (prescrição: ${m.prescritor})` : '')

export function montarRelatorio(dados: DadosRelatorio, op: OpcoesRelatorio, hoje: DiaISO): Documento {
  const { paciente: p } = dados
  const copia = op.finalidade === 'paciente'
  const tem = (x: Parte) => op.partes.includes(x) && (copia || !PARTES_SO_DA_PACIENTE.includes(x))
  const noPeriodo = (d: DiaISO) => (!op.desde || d >= op.desde) && (!op.ate || d <= op.ate)
  const sessoes = dados.sessoes.filter((s) => noPeriodo(s.data)).sort((a, b) => (a.data < b.data ? -1 : 1))
  // Um registro por dia, como nos gráficos da tela: o da paciente vale e o da sessão completa o que faltar.
  const diario = unificarDiario(dados.diario)
  const secoes: SecaoDoc[] = []
  const prof = dados.profissional

  // 1. Identificação (sempre: quem é a pessoa atendida, quem solicita/recebe, quem escreve e para quê)
  const ident: [string, string][] = []
  const nome = p.nomeSocial ? `${p.nomeSocial} (nome civil: ${p.nome})` : p.nome
  ident.push(['Pessoa atendida', nome])
  if (tem('identificacao')) {
    if (p.pronomes) ident.push(['Pronomes', p.pronomes])
    if (p.nascimento) ident.push(['Nascimento', `${formatarDia(p.nascimento)} (${idade(p.nascimento, hoje)} anos)`])
    if (copia) {
      if (p.genero) ident.push(['Gênero', p.genero])
      if (p.contato) ident.push(['Contato', p.contato])
      if (p.contatoEmergencia) ident.push(['Contato de emergência', p.contatoEmergencia])
    }
  }
  if (op.destinatario.trim()) ident.push([op.finalidade === 'paciente' ? 'Solicitante' : 'Destinatário', op.destinatario.trim()])
  ident.push(['Finalidade', op.motivo.trim() || ROTULO_FINALIDADE[op.finalidade]])
  ident.push(['Autor(a)', [prof?.nome, prof?.crp && `CRP ${prof.crp}`].filter(Boolean).join(' · ') || '—'])
  secoes.push({ titulo: 'Identificação', blocos: [{ tipo: 'campos', pares: ident }] })

  // 2. Descrição da demanda
  if (tem('demanda') && (p.demanda || p.objetivos)) {
    const blocos: BlocoDoc[] = []
    if (p.demanda) blocos.push({ tipo: 'paragrafo', texto: p.demanda })
    if (p.objetivos) blocos.push({ tipo: 'paragrafo', texto: `Objetivos do trabalho: ${p.objetivos}` })
    secoes.push({ titulo: 'Descrição da demanda', blocos })
  }

  // 3. Procedimento
  if (tem('procedimento') && sessoes.length) {
    const datas = sessoes.map((s) => s.data)
    const modalidades = new Set(sessoes.map((s) => s.modalidade))
    const freq = frequencia(datas)
    const texto =
      `Acompanhamento psicológico de ${formatarDia(datas[0])} a ${formatarDia(datas[datas.length - 1])}, com ${sessoes.length} ${sessoes.length === 1 ? 'sessão' : 'sessões'}` +
      (freq && freq !== 'irregular' ? ` em frequência predominantemente ${freq}` : '') +
      `, na modalidade ${modalidades.size > 1 ? 'presencial e online' : modalidades.has('online') ? 'online' : 'presencial'}.`
    const blocos: BlocoDoc[] = [{ tipo: 'paragrafo', texto }]
    if (p.acompanharCiclo || diario.length) blocos.push({ tipo: 'paragrafo', texto: 'Foram usados registros diários de humor e sono e o acompanhamento do ciclo menstrual como apoio à observação clínica.' })
    secoes.push({ titulo: 'Procedimento', blocos })
  }

  // 4. Análise: o texto do profissional e, se marcados, os dados que o sustentam
  const med = (m: Medicacao) => textoMedicacao(m) + (copia && m.observacao ? ` (observação: ${m.observacao})` : '')
  const analise: BlocoDoc[] = []
  if (op.analise.trim()) for (const par of op.analise.trim().split(/\n\s*\n/)) analise.push({ tipo: 'paragrafo', texto: par.trim() })
  const emUso = dados.medicacoes.filter((m) => !m.fim || m.fim >= hoje)
  if (tem('medicacoes')) analise.push({ tipo: 'campos', pares: [['Medicações em uso', emUso.length ? '' : 'nenhuma registrada']] }, ...(emUso.length ? [{ tipo: 'lista' as const, itens: emUso.map(med) }] : []))
  if (tem('historicoMedicacoes')) {
    const antigas = dados.medicacoes.filter((m) => m.fim && m.fim < hoje).sort((a, b) => ((a.inicio ?? '') < (b.inicio ?? '') ? -1 : 1))
    if (antigas.length) analise.push({ tipo: 'campos', pares: [['Medicações anteriores', '']] }, { tipo: 'lista', itens: antigas.map((m) => `${med(m)}${m.inicio ? `, de ${formatarDia(m.inicio)}` : ''} até ${formatarDia(m.fim!)}`) })
  }
  if (tem('alergias')) analise.push({ tipo: 'campos', pares: [['Alergias', dados.alergias.length ? dados.alergias.map((a) => [a.substancia, a.reacao, a.gravidade].filter(Boolean).join(', ')).join('; ') : 'nenhuma registrada']] })
  if (tem('observacoes')) {
    const obs = dados.alertas.filter((a) => a.categoria !== 'administrativo')
    if (obs.length) analise.push({ tipo: 'campos', pares: [['Observações clínicas', '']] }, { tipo: 'lista', itens: obs.map((a) => a.texto) })
  }
  if (tem('risco')) {
    const avaliadas = sessoes.filter((s) => s.risco !== 'nao-avaliado')
    const ultima = avaliadas.at(-1)
    const relevantes = avaliadas.filter((s) => s.risco === 'moderado' || s.risco === 'alto')
    if (ultima) {
      let t = `Última avaliação de risco (${formatarDia(ultima.data)}): ${ROTULO_RISCO[ultima.risco]}.`
      if (relevantes.length) t += ` Risco moderado ou alto registrado em ${relevantes.map((s) => formatarDia(s.data)).join(', ')}.`
      analise.push({ tipo: 'paragrafo', texto: t })
    }
  }
  if (tem('sinais')) {
    const sinais = detectarSinais(diario.filter((d) => noPeriodo(d.data)), op.ate ?? hoje)
    if (sinais.length) {
      analise.push({ tipo: 'campos', pares: [['Padrões nos registros diários (sinalização, não diagnóstico)', '']] })
      analise.push({ tipo: 'lista', itens: sinais.map((s) => `${ROTULO_SINAL[s.tipo]}: ${s.descricao} (${formatarDia(s.inicio)}${s.fim !== s.inicio ? ` a ${formatarDia(s.fim)}` : ''})`) })
    }
  }
  if (tem('ciclo') && p.acompanharCiclo) {
    const estado = estadoAtual(dados.menstruacoes, hoje, p.situacaoReprodutiva)
    const itens: string[] = []
    if (p.situacaoReprodutiva !== 'ciclando') itens.push(`Situação reprodutiva: ${ROTULO_SITUACAO[p.situacaoReprodutiva].toLowerCase()}${p.situacaoDesde ? ` desde ${formatarDia(p.situacaoDesde)}` : ''}.`)
    if (estado.tipo === 'ativo') {
      itens.push(`Duração típica do ciclo: ${estado.estatistica.duracaoTipica} dias (${estado.estatistica.ciclosValidos === 1 ? '1 ciclo registrado' : `${estado.estatistica.ciclosValidos} ciclos registrados`}).`)
      itens.push(`Na data deste relatório: dia ${estado.dia} do ciclo${estado.fase !== 'indeterminada' && !estado.hormonal ? `, fase ${ROTULO_FASE[estado.fase].toLowerCase()} estimada` : ''}.`)
    }
    const pm = analisarPreMenstrual(dados.menstruacoes, diario)
    if (pm.padraoConsistente) itens.push(`Piora pré-menstrual consistente em ${pm.ciclosAlterados} de ${pm.ciclosAvaliaveis} ciclos avaliáveis (${pm.dimensoesAlteradas.map((d) => ROTULO_DIMENSAO[d].toLowerCase()).join(', ')}), pelos critérios adaptados do C-PASS. Sugere investigar TDPM ou exacerbação pré-menstrual.`)
    else if (pm.ciclosAvaliaveis) itens.push(`Sem padrão pré-menstrual consistente em ${pm.ciclosAvaliaveis === 1 ? '1 ciclo avaliável' : `${pm.ciclosAvaliaveis} ciclos avaliáveis`}.`)
    if (itens.length) analise.push({ tipo: 'campos', pares: [['Ciclo menstrual', '']] }, { tipo: 'lista', itens })
  }
  if (analise.length) secoes.push({ titulo: 'Análise', blocos: analise })

  // Sessões
  if (tem('evolucao') && sessoes.length) {
    secoes.push({
      titulo: 'Evolução das sessões',
      blocos: sessoes.map((s) => ({
        tipo: 'sessao' as const,
        titulo: `${formatarDia(s.data)} · ${s.modalidade === 'online' ? 'online' : 'presencial'}${s.duracaoMin ? ` · ${s.duracaoMin} min` : ''}`,
        linhas: [s.resumo, s.intervencoes && `Procedimentos e intervenções: ${s.intervencoes}`, s.plano && `Plano: ${s.plano}`, s.risco !== 'nao-avaliado' && `Risco avaliado: ${ROTULO_RISCO[s.risco]}`].filter((x): x is string => !!x),
      })),
    })
  } else if (tem('sessoes') && sessoes.length) {
    secoes.push({ titulo: 'Sessões realizadas', blocos: [{ tipo: 'paragrafo', texto: sessoes.map((s) => formatarDia(s.data)).join(', ') + '.' }] })
  }

  const extras = [
    tem('escalas') && secaoEscalas((dados.escalas ?? []).filter((e) => noPeriodo(e.data))),
    tem('diario') &&
      secaoDiario(
        dados.diario.filter((d) => noPeriodo(d.data)),
        dados.menstruacoes.filter((m) => noPeriodo(m.inicio)),
      ),
    tem('documentos') && secaoDocumentos((dados.documentos ?? []).filter((d) => noPeriodo(d.data))),
  ]
  for (const s of extras) if (s) secoes.push(s)
  if (tem('encerramento') && p.encerramento) {
    const { data, motivo, encaminhamento } = p.encerramento
    secoes.push({ titulo: 'Encerramento', blocos: [{ tipo: 'campos', pares: [['Data', formatarDia(data)], ['Motivo', motivo], ...(encaminhamento ? [['Encaminhamento', encaminhamento] as [string, string]] : [])] }] })
  }

  // 5. Conclusão
  const conclusao: BlocoDoc[] = []
  if (op.finalidade === 'psiquiatra') conclusao.push({ tipo: 'paragrafo', texto: `Encaminho ${p.nomeSocial || p.nome} para avaliação psiquiátrica${op.motivo.trim() ? `: ${op.motivo.trim()}` : ''}. Coloco-me à disposição para o trabalho conjunto.` })
  else if (op.finalidade === 'profissional') conclusao.push({ tipo: 'paragrafo', texto: `Encaminho ${p.nomeSocial || p.nome} para avaliação e acompanhamento${op.motivo.trim() ? `: ${op.motivo.trim()}` : ''}. Coloco-me à disposição para o trabalho conjunto.` })
  else if (op.finalidade === 'psicologo') conclusao.push({ tipo: 'paragrafo', texto: `Este relatório acompanha a transferência do acompanhamento psicológico de ${p.nomeSocial || p.nome}${op.motivo.trim() ? ` (${op.motivo.trim()})` : ''}, para dar continuidade ao trabalho. Coloco-me à disposição para esclarecimentos.` })
  if (conclusao.length) secoes.push({ titulo: 'Conclusão', blocos: conclusao })

  const assinatura = [prof?.nome ?? 'Nome do(a) psicólogo(a)', prof?.crp ? `Psicólogo(a) · CRP ${prof.crp}` : 'Psicólogo(a) · CRP', prof?.contato].filter((x): x is string => !!x)
  return {
    titulo: TITULO_FINALIDADE[op.finalidade],
    secoes,
    local: `${op.cidade?.trim() || prof?.cidade?.trim() || ''}${op.cidade?.trim() || prof?.cidade?.trim() ? ', ' : ''}${dataPorExtenso(hoje)}.`,
    assinatura,
    rodape:
      op.finalidade === 'paciente'
        ? 'Documento sigiloso, de uso da pessoa atendida.'
        : 'Documento sigiloso. Contém apenas as informações necessárias à finalidade indicada (Código de Ética Profissional do Psicólogo, arts. 6º e 12). Quem o recebe assume a responsabilidade de preservar o sigilo.',
  }
}

/** Versão em texto simples, para copiar para um e-mail ou editor e para a cópia guardada no prontuário. */
export function documentoEmTexto(doc: Documento): string {
  const out: string[] = [doc.titulo.toUpperCase(), '']
  for (const s of doc.secoes) {
    out.push(s.titulo.toUpperCase())
    for (const b of s.blocos) {
      if (b.tipo === 'paragrafo') out.push(b.texto)
      else if (b.tipo === 'lista') out.push(...b.itens.map((i) => `- ${i}`))
      else if (b.tipo === 'campos') out.push(...b.pares.map(([k, v]) => (v ? `${k}: ${v}` : `${k}:`)))
      else out.push(b.titulo, ...b.linhas, '')
    }
    out.push('')
  }
  out.push(doc.local, '', '', '______________________________', ...doc.assinatura, '', doc.rodape)
  return out.join('\n').replace(/\n{3,}/g, '\n\n')
}
