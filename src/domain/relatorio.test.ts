// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest'
import { documentoEmTexto, montarRelatorio, PARTES_POR_FINALIDADE, type DadosRelatorio } from './relatorio'
import type { Paciente, RegistroDiario, Sessao } from './tipos'

// Dados fictícios (o CPF é um exemplo clássico de tutorial de validação).
const paciente: Paciente = {
  tipo: 'paciente',
  nome: 'Ana Teste',
  acompanharCiclo: false,
  situacaoReprodutiva: 'ciclando',
  status: 'ativa',
  demanda: 'Ansiedade.',
  cobranca: { modo: 'avulso', pagaNaSessao: true, cpf: '52998224725', valorSessaoCentavos: 20000 },
}
const sessao = (data: string, resumo: string): Sessao => ({
  tipo: 'sessao',
  pacienteId: 'p',
  data,
  modalidade: 'presencial',
  resumo,
  risco: 'baixo',
  pagamento: { modo: 'avulso', valorCentavos: 20000, pagoEm: data, forma: 'pix' },
})
const dados: DadosRelatorio = {
  paciente,
  profissional: { tipo: 'profissional', nome: 'Dra. Teste', crp: '06/123456', cpf: '39053344705' },
  medicacoes: [{ tipo: 'medicacao', pacienteId: 'p', nome: 'Sertralina', dose: '50 mg', inicio: '2026-01-10' }],
  alergias: [],
  alertas: [],
  sessoes: [sessao('2026-02-01', 'Relato da primeira sessão.'), sessao('2026-03-01', 'Relato da segunda sessão.')],
  menstruacoes: [],
  diario: [],
}

describe('montarRelatorio', () => {
  it('segue a Res. CFP 06/2019 e nunca leva pagamento, CPF ou registro restrito', () => {
    const doc = montarRelatorio(dados, { finalidade: 'psiquiatra', partes: PARTES_POR_FINALIDADE.psiquiatra, destinatario: 'Dr. X', motivo: 'Avaliação', analise: 'Piora recente.' }, '2026-03-10')
    const titulos = doc.secoes.map((s) => s.titulo)
    for (const t of ['Identificação', 'Descrição da demanda', 'Procedimento', 'Análise', 'Conclusão']) expect(titulos).toContain(t)
    const texto = documentoEmTexto(doc)
    expect(texto).toContain('Sertralina')
    expect(texto).toContain('Dra. Teste')
    expect(texto).not.toMatch(/R\$|200,00|52998224725|529\.982|pix/i)
    // Para o psiquiatra, a evolução sessão a sessão não vai.
    expect(texto).not.toContain('Relato da primeira sessão')
  })

  it('a evolução só entra quando escolhida e respeita o período', () => {
    const doc = montarRelatorio(dados, { finalidade: 'psicologo', partes: ['identificacao', 'evolucao'], destinatario: '', motivo: '', analise: '', desde: '2026-02-15' }, '2026-03-10')
    const texto = documentoEmTexto(doc)
    expect(texto).toContain('Relato da segunda sessão')
    expect(texto).not.toContain('Relato da primeira sessão')
  })

  it('os sinais do relatório são os da tela: um registro por dia, com o da paciente e o da sessão juntos', () => {
    const dia = (i: number) => `2026-03-0${i}`
    const daPaciente: RegistroDiario[] = [1, 2, 3, 4, 5].map((i) => ({
      tipo: 'diario',
      pacienteId: 'p',
      data: dia(i),
      elevado: 3,
      fonte: 'paciente',
      origem: { convite: 'c', hlc: 'h', preenchidoEm: `${dia(i)}T12:00:00Z` },
    }))
    // Anotação da sessão só com o sono: sozinha, ela quebraria a sequência de dias com humor elevado.
    const daSessao: RegistroDiario = { tipo: 'diario', pacienteId: 'p', data: dia(3), horasSono: 5, fonte: 'retrospectivo' }
    const doc = montarRelatorio({ ...dados, diario: [...daPaciente, daSessao] }, { finalidade: 'psiquiatra', partes: ['sinais'], destinatario: '', motivo: '', analise: '' }, '2026-03-10')
    expect(documentoEmTexto(doc)).toContain('hipomaníaco')
  })
})
