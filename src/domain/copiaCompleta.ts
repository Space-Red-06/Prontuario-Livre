// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { ROTULO_SANGRAMENTO, SINTOMAS_CICLO } from '../convite/tipos'
import { formatarDia } from './datas'
import { ESCALAS, ORDEM_ESCALAS, serieEscala } from './escalas'
import type { BlocoDoc, SecaoDoc } from './relatorio'
import type { AplicacaoEscala, DocumentoEmitido, Menstruacao, RegistroDiario } from './tipos'

/**
 * Partes que a cópia do prontuário para a paciente leva por inteiro: a Res. CFP 01/2009 (art. 5º, II) dá
 * a ela acesso integral ao que está no prontuário, e o art. 2º, V, inclui as cópias dos documentos emitidos.
 * O registro restrito (art. 1º) é outro registro e não passa por aqui.
 */

export const TITULO_COPIA = 'Cópia do prontuário psicológico'

const DIFICULDADE = 'Dificuldade no dia a dia'

export function secaoEscalas(aplicacoes: AplicacaoEscala[]): SecaoDoc | null {
  const blocos: BlocoDoc[] = []
  for (const id of ORDEM_ESCALAS) {
    const pontos = serieEscala(aplicacoes, id)
    if (!pontos.length) continue
    const def = ESCALAS[id]
    blocos.push({ tipo: 'campos', pares: [[`${def.sigla} (${def.nome.toLowerCase()})`, '']] })
    blocos.push({ tipo: 'paragrafo', texto: `${def.enunciado} Respostas de 0 a 3, na ordem das perguntas: ${def.opcoes.map((o, i) => `${i} = ${o.toLowerCase()}`).join(', ')}.` })
    blocos.push({ tipo: 'lista', itens: def.itens.map((texto, i) => `Pergunta ${i + 1}: ${texto}`) })
    blocos.push({
      tipo: 'lista',
      itens: pontos.map(({ aplicacao: a, total, faixa }) =>
        [
          `${formatarDia(a.data)}: ${total === null ? 'incompleta' : `${total} de ${def.maximo} (${faixa!.rotulo})`}`,
          `Respostas: ${def.itens.map((_, i) => a.respostas[i] ?? 'sem resposta').join(', ')}`,
          a.dificuldade !== undefined && `${DIFICULDADE}: ${def.opcoesDificuldade[a.dificuldade].toLowerCase()}`,
          a.observacao && `Observação: ${a.observacao}`,
        ]
          .filter(Boolean)
          .join('. '),
      ),
    })
  }
  if (!blocos.length) return null
  blocos.push({ tipo: 'paragrafo', texto: 'As escalas são de rastreio e acompanham a evolução. A pontuação não é diagnóstico.' })
  return { titulo: 'Escalas', blocos }
}

/** Nomes dos níveis de 0 a 3 na tela em que cada registro foi feito. */
const NIVEIS_PACIENTE = ['nada', 'leve', 'médio', 'forte']
const NIVEIS_SESSAO = ['nada', 'leve', 'moderado', 'grave']
const ADESAO = { total: 'tomou tudo', parcial: 'tomou parte', nenhuma: 'não tomou' }

function linhaDoDia(r: RegistroDiario): string {
  const daPaciente = r.fonte === 'paciente'
  const niveis = daPaciente ? NIVEIS_PACIENTE : NIVEIS_SESSAO
  const nivel = (nome: string, v?: number) => v !== undefined && `${nome}: ${niveis[v]}`
  const horario = r.deitar || r.levantar ? ` (${r.deitar ?? '?'} às ${r.levantar ?? '?'})` : ''
  const sintomas = SINTOMAS_CICLO.filter((s) => (r.sintomas?.[s.id] ?? 0) > 0).map((s) => `${s.curto.toLowerCase()} (${niveis[r.sintomas![s.id]!]})`)
  const partes = [
    nivel(daPaciente ? 'tristeza' : 'humor deprimido', r.deprimido),
    nivel(daPaciente ? 'euforia' : 'humor elevado', r.elevado),
    nivel('irritação', r.irritavel),
    nivel('ansiedade', r.ansioso),
    nivel('energia', r.energia),
    r.horasSono !== undefined ? `sono: ${String(r.horasSono).replace('.', ',')} h${horario}` : horario && `sono:${horario}`,
    r.sangramento && `sangramento: ${ROTULO_SANGRAMENTO[r.sangramento].toLowerCase()}`,
    sintomas.length ? `sintomas: ${sintomas.join(', ')}` : r.sintomas && 'sintomas: nenhum',
    r.adesao && `medicação: ${ADESAO[r.adesao]}`,
    r.alcool && 'usou álcool',
    r.drogas && 'usou outras drogas',
    r.nota && `nota: ${r.nota}`,
  ].filter(Boolean)
  return `${formatarDia(r.data)}, ${daPaciente ? 'pela paciente' : 'na sessão'}: ${partes.join('; ') || 'sem respostas'}`
}

/** Todos os registros, dia a dia, sem juntar o da paciente com o da sessão: a cópia mostra o que foi escrito. */
export function secaoDiario(registros: RegistroDiario[], menstruacoes: Menstruacao[]): SecaoDoc | null {
  const blocos: BlocoDoc[] = []
  const porData = <T,>(lista: T[], data: (x: T) => string) => [...lista].sort((a, b) => (data(a) < data(b) ? -1 : data(a) > data(b) ? 1 : 0))
  if (menstruacoes.length) {
    blocos.push({ tipo: 'campos', pares: [['Menstruações', '']] })
    blocos.push({
      tipo: 'lista',
      itens: porData(menstruacoes, (m) => m.inicio).map((m) => `${formatarDia(m.inicio)}${m.fim ? ` a ${formatarDia(m.fim)}` : ''}${m.fluxo ? `, fluxo ${m.fluxo}` : ''}`),
    })
  }
  if (registros.length) {
    blocos.push({ tipo: 'campos', pares: [['Humor, sono e outros registros, dia a dia', '']] })
    blocos.push({ tipo: 'lista', itens: porData(registros, (r) => r.data).map(linhaDoDia) })
  }
  return blocos.length ? { titulo: 'Registros diários', blocos } : null
}

/**
 * Documentos emitidos, com o texto. Das cópias de prontuário anteriores só entra a linha de registro:
 * o conteúdo é o deste mesmo documento, e repetir cada cópia dentro da seguinte dobraria o tamanho a cada pedido.
 */
export function secaoDocumentos(documentos: DocumentoEmitido[]): SecaoDoc | null {
  if (!documentos.length) return null
  return {
    titulo: 'Documentos emitidos',
    blocos: [...documentos]
      .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
      .map((d) => ({
        tipo: 'sessao' as const,
        titulo: `${formatarDia(d.data)} · ${d.titulo}`,
        linhas: [
          d.finalidade && `Finalidade: ${d.finalidade}`,
          d.destinatario && `Destinatário: ${d.destinatario}`,
          d.aceiteEm && `Aceito em ${formatarDia(d.aceiteEm)}`,
          d.entregueEm && `Entregue em ${formatarDia(d.entregueEm)}`,
          ...(d.titulo === TITULO_COPIA ? [] : d.texto.split(/\n+/)),
        ]
          .map((l) => (l || '').trim())
          .filter(Boolean),
      })),
  }
}
