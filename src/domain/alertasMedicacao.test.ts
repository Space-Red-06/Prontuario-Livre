// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest'
import { avaliarAlertas, citaAlgum, emUso, metodosContraceptivos, suspensasRecentes } from './alertasMedicacao'
import { interpretarMenstrua } from './cadastro'
import type { DiaISO } from './datas'
import type { Medicacao, Paciente, SituacaoReprodutiva } from './tipos'

const HOJE: DiaISO = '2026-12-10'

const base: Paciente = {
  tipo: 'paciente',
  nome: 'X',
  acompanharCiclo: true,
  situacaoReprodutiva: 'ciclando',
  status: 'ativa',
}

const paciente = (extra: Partial<Paciente> = {}): Paciente => ({ ...base, ...extra })
const med = (nome: string, dose = ''): Medicacao => ({ tipo: 'medicacao', pacienteId: 'p', nome, dose })

function avaliar(p: Paciente, medicacoes: Medicacao[], humorElevadoNosRegistros = false) {
  return avaliarAlertas({ paciente: p, medicacoes, hoje: HOJE, humorElevadoNosRegistros })
}

const regrasDo = (r: ReturnType<typeof avaliar>) => r.alertas.map((a) => a.regra.id)

describe('citaAlgum', () => {
  it('termo com prefixo casa com o começo de uma palavra do nome', () => {
    expect(citaAlgum('Lamotrigina 100 mg', ['lamotrigin'])).toBe(true)
  })

  it('acento e caixa não importam', () => {
    expect(citaAlgum('LÍTIO', ['litio'])).toBe(true)
    expect(citaAlgum('Carbonato de lítio 900 mg', ['LITIO'])).toBe(true)
  })

  it('termo com $ só vale como palavra inteira', () => {
    expect(citaAlgum('Diurético', ['diu$'])).toBe(false)
    expect(citaAlgum('DIU Mirena', ['diu$'])).toBe(true)
  })

  it('nome sem nenhum dos termos não casa', () => {
    expect(citaAlgum('Sertralina 50 mg', ['lamotrigin', 'litio'])).toBe(false)
  })
})

describe('metodosContraceptivos', () => {
  const sem = paciente()

  it('Yasmin é estrogênio', () => {
    expect([...metodosContraceptivos([med('Yasmin')], sem)]).toEqual(['estrogenio'])
  })

  it('Cerazette é progestagênio', () => {
    expect([...metodosContraceptivos([med('Cerazette')], sem)]).toEqual(['progestagenio'])
  })

  it('DIU Mirena é DIU hormonal', () => {
    expect([...metodosContraceptivos([med('DIU Mirena')], sem)]).toEqual(['diu-hormonal'])
  })

  it('DIU de cobre não é método hormonal', () => {
    expect(metodosContraceptivos([med('DIU de cobre')], sem).size).toBe(0)
  })

  it('anticoncepcional combinado é estrogênio', () => {
    expect([...metodosContraceptivos([med('anticoncepcional combinado')], sem)]).toEqual(['estrogenio'])
  })

  it('anticoncepcional sem composição é não especificado', () => {
    expect([...metodosContraceptivos([med('anticoncepcional')], sem)]).toEqual(['nao-especificado'])
  })

  it('lista vazia com situação contracepção hormonal é não especificado', () => {
    expect([...metodosContraceptivos([], paciente({ situacaoReprodutiva: 'contracepcao-hormonal' }))]).toEqual(['nao-especificado'])
  })
})

describe('avaliarAlertas: lamotrigina', () => {
  it('lamotrigina com Yasmin dá alerta de importância alta', () => {
    const r = avaliar(paciente(), [med('Lamotrigina 100 mg'), med('Yasmin')])
    expect(regrasDo(r)).toEqual(['lamotrigina-contraceptivo'])
    expect(r.alertas[0].importancia).toBe('alta')
    expect(r.alertas[0].medicacoes).toEqual(['Lamotrigina 100 mg'])
  })

  it('lamotrigina com situação de contracepção hormonal sem método na lista dá importância média e nota', () => {
    const r = avaliar(paciente({ situacaoReprodutiva: 'contracepcao-hormonal' }), [med('Lamotrigina 100 mg')])
    expect(regrasDo(r)).toEqual(['lamotrigina-contraceptivo'])
    expect(r.alertas[0].importancia).toBe('media')
    expect(r.alertas[0].nota).toContain('Composição não identificada')
  })

  it('lamotrigina sozinha com situação ciclando não dá alerta', () => {
    const r = avaliar(paciente(), [med('Lamotrigina 100 mg')])
    expect(r.alertas).toEqual([])
    expect(r.perguntarHistorico).toBe(false)
  })
})

describe('avaliarAlertas: valproato', () => {
  const depakote = [med('Depakote 500 mg')]

  it('dispara para quem está ciclando', () => {
    const r = avaliar(paciente(), depakote)
    expect(regrasDo(r)).toEqual(['valproato-idade-fertil'])
    expect(r.alertas[0].importancia).toBe('alta')
    expect(r.alertas[0].texto.startsWith('O valproato')).toBe(true)
  })

  it.each<SituacaoReprodutiva>(['menopausa', 'nao-se-aplica'])('não dispara para situação %s', (situacao) => {
    expect(regrasDo(avaliar(paciente({ situacaoReprodutiva: situacao }), depakote))).toEqual([])
  })

  it('não dispara para quem tem 66 anos', () => {
    expect(regrasDo(avaliar(paciente({ nascimento: '1960-01-01' }), depakote))).toEqual([])
  })

  it('texto próprio para gestante', () => {
    const r = avaliar(paciente({ situacaoReprodutiva: 'gestante' }), depakote)
    expect(regrasDo(r)).toEqual(['valproato-idade-fertil'])
    expect(r.alertas[0].texto).toContain('Gestante')
  })

  it('sem acompanhar o ciclo e com situação ciclando, o texto começa pela condicional e tem nota', () => {
    const r = avaliar(paciente({ acompanharCiclo: false }), depakote)
    expect(r.alertas[0].texto.startsWith('Se a pessoa pode engravidar')).toBe(true)
    expect(r.alertas[0].nota).toBeDefined()
  })
})

describe('avaliarAlertas: pós-parto', () => {
  const posParto = paciente({ situacaoReprodutiva: 'pos-parto' })

  it('sem histórico respondido, pergunta e não dá alerta sem humor elevado nos registros', () => {
    const r = avaliar(posParto, [])
    expect(r.perguntarHistorico).toBe(true)
    expect(regrasDo(r)).not.toContain('pos-parto-bipolar')
  })

  it('com histórico de humor elevado marcado dá alerta', () => {
    const r = avaliar(paciente({ situacaoReprodutiva: 'pos-parto', historicoHumorElevado: true }), [])
    expect(regrasDo(r)).toEqual(['pos-parto-bipolar'])
    expect(r.perguntarHistorico).toBe(false)
  })

  it('com histórico marcado como não, mas humor elevado nos registros, dá alerta', () => {
    const r = avaliar(paciente({ situacaoReprodutiva: 'pos-parto', historicoHumorElevado: false }), [], true)
    expect(regrasDo(r)).toEqual(['pos-parto-bipolar'])
    expect(r.alertas[0].nota).toContain('padrão de humor elevado nos registros diários')
  })

  it('pós-parto há mais de 12 meses não dá alerta nem pergunta', () => {
    const r = avaliar(paciente({ situacaoReprodutiva: 'pos-parto', situacaoDesde: '2025-06-01', historicoHumorElevado: true }), [], true)
    expect(r.alertas).toEqual([])
    expect(r.perguntarHistorico).toBe(false)
  })

  it('texto começa com o número de semanas desde o parto', () => {
    const r = avaliar(paciente({ situacaoReprodutiva: 'pos-parto', situacaoDesde: '2026-11-12', historicoHumorElevado: true }), [])
    expect(r.alertas[0].texto.startsWith('4 semanas após o parto.')).toBe(true)
  })
})

describe('avaliarAlertas: indutores enzimáticos', () => {
  it('carbamazepina com Microvlar dá alerta de importância alta', () => {
    const r = avaliar(paciente(), [med('Carbamazepina 200 mg'), med('Microvlar')])
    const alerta = r.alertas.find((a) => a.regra.id === 'indutor-contraceptivo')
    expect(alerta?.importancia).toBe('alta')
  })

  it('carbamazepina com DIU Mirena não dá alerta de indutor', () => {
    const r = avaliar(paciente(), [med('Carbamazepina 200 mg'), med('DIU Mirena')])
    expect(regrasDo(r)).not.toContain('indutor-contraceptivo')
  })

  it('topiramato com Yaz começa com "O topiramato"', () => {
    const r = avaliar(paciente(), [med('Topiramato 200 mg'), med('Yaz')])
    const alerta = r.alertas.find((a) => a.regra.id === 'indutor-contraceptivo')
    expect(alerta?.texto.startsWith('O topiramato')).toBe(true)
  })
})

describe('avaliarAlertas: lítio', () => {
  const litio = [med('Carbonato de lítio 900 mg')]

  it('dispara para gestante', () => {
    expect(regrasDo(avaliar(paciente({ situacaoReprodutiva: 'gestante' }), litio))).toContain('litio-gestacao-pos-parto')
  })

  it('dispara para pós-parto sem data', () => {
    expect(regrasDo(avaliar(paciente({ situacaoReprodutiva: 'pos-parto' }), litio))).toContain('litio-gestacao-pos-parto')
  })

  it('não dispara para quem está ciclando', () => {
    expect(regrasDo(avaliar(paciente(), litio))).not.toContain('litio-gestacao-pos-parto')
  })
})

describe('avaliarAlertas: ordem', () => {
  it('alertas de importância alta vêm antes dos de importância média', () => {
    const r = avaliar(paciente(), [med('Lamotrigina 100 mg'), med('Depakote 500 mg'), med('anticoncepcional')])
    expect(r.alertas.map((a) => a.importancia)).toEqual(['alta', 'media'])
    expect(r.alertas.map((a) => a.regra.id)).toEqual(['valproato-idade-fertil', 'lamotrigina-contraceptivo'])
  })
})

describe('emUso', () => {
  it('exclui medicação que terminou antes de hoje e a que começa depois de hoje; inclui sem fim e com fim igual a hoje', () => {
    const meds = [
      { ...med('Encerrada'), fim: '2026-12-09' },
      { ...med('Futura'), inicio: '2026-12-11' },
      { ...med('Sem fim'), inicio: '2026-01-01' },
      { ...med('Termina hoje'), fim: HOJE },
    ]
    expect(emUso(meds, HOJE).map((m) => m.nome)).toEqual(['Sem fim', 'Termina hoje'])
  })
})

describe('metodosContraceptivos: nomes genéricos, marcas e progestágenos', () => {
  const metodo = (nome: string, dose = '') => [...metodosContraceptivos([med(nome, dose)], paciente())]

  it('Drospirenona sozinha é não especificado', () => {
    expect(metodo('Drospirenona')).toEqual(['nao-especificado'])
  })

  it('Levonorgestrel sozinho é não especificado', () => {
    expect(metodo('Levonorgestrel')).toEqual(['nao-especificado'])
  })

  it('Yasmin é estrogênio', () => {
    expect(metodo('Yasmin')).toEqual(['estrogenio'])
  })

  it('Cerazette é progestágeno', () => {
    expect(metodo('Cerazette')).toEqual(['progestagenio'])
  })

  it('Desogestrel com dose de 75 mcg é progestágeno', () => {
    expect(metodo('Desogestrel', '75 mcg')).toEqual(['progestagenio'])
  })

  it('Medroxiprogesterona sozinha (10 mg) é não especificado', () => {
    expect(metodo('Medroxiprogesterona', '10 mg')).toEqual(['nao-especificado'])
  })

  it('Depo-Provera é injetável trimestral', () => {
    expect(metodo('Depo-Provera')).toEqual(['injetavel-trimestral'])
  })

  it('"Contracep" é injetável trimestral', () => {
    expect(metodo('Contracep')).toEqual(['injetavel-trimestral'])
  })

  it('anticoncepcional não vira injetável', () => {
    expect(metodo('anticoncepcional')).toEqual(['nao-especificado'])
  })
})

describe('avaliarAlertas: casos com método contraceptivo', () => {
  it('lamotrigina com Drospirenona dá importância média e nota de composição não identificada', () => {
    const r = avaliar(paciente(), [med('Lamotrigina 100 mg'), med('Drospirenona')])
    expect(regrasDo(r)).toEqual(['lamotrigina-contraceptivo'])
    expect(r.alertas[0].importancia).toBe('media')
    expect(r.alertas[0].nota).toContain('Composição não identificada')
  })

  it('rifampicina com Yasmin dá indutor com importância alta', () => {
    const r = avaliar(paciente(), [med('Rifampicina', '300 mg'), med('Yasmin')])
    const alerta = r.alertas.find((a) => a.regra.id === 'indutor-contraceptivo')
    expect(alerta?.importancia).toBe('alta')
  })

  it('efavirenz com Cerazette dá indutor', () => {
    expect(regrasDo(avaliar(paciente(), [med('Efavirenz', '600 mg'), med('Cerazette')]))).toContain('indutor-contraceptivo')
  })

  it('ritonavir com Depo-Provera não dá indutor (injetável trimestral não é afetado)', () => {
    expect(regrasDo(avaliar(paciente(), [med('Ritonavir', '100 mg'), med('Depo-Provera')]))).not.toContain('indutor-contraceptivo')
  })

  it('o texto do indutor cita os 28 dias', () => {
    const r = avaliar(paciente(), [med('Rifampicina', '300 mg'), med('Yasmin')])
    const alerta = r.alertas.find((a) => a.regra.id === 'indutor-contraceptivo')
    expect(alerta?.texto).toContain('28 dias')
  })

  it('todo alerta tem resumo não vazio', () => {
    const r = avaliar(
      paciente({ situacaoReprodutiva: 'gestante', historicoHumorElevado: true }),
      [med('Lamotrigina 100 mg'), med('Yasmin'), med('Depakote 500 mg'), med('Rifampicina', '300 mg'), med('Carbonato de lítio 900 mg')],
    )
    expect(r.alertas.length).toBeGreaterThanOrEqual(4)
    for (const a of r.alertas) expect(a.resumo.trim()).not.toBe('')
  })
})

describe('revisão clínica: marcas brasileiras, textos e 28 dias', () => {
  const gestante = paciente({ situacaoReprodutiva: 'gestante' })
  it.each([
    ['Lamitor 100 mg', 'Yasmin', 'lamotrigina-contraceptivo'],
    ['Neural 50 mg', 'Yasmin', 'lamotrigina-contraceptivo'],
    ['Amato 100 mg', 'Yasmin', 'indutor-contraceptivo'],
    ['Oxcarb 300 mg', 'Yasmin', 'indutor-contraceptivo'],
    ['Stavigile 200 mg', 'Yasmin', 'indutor-contraceptivo'],
    ['Armodafinila 150 mg', 'Yasmin', 'indutor-contraceptivo'],
    ['Paxlovid', 'Yasmin', 'indutor-contraceptivo'],
  ])('%s com %s dispara %s', (remedio, aco, regra) => {
    expect(regrasDo(avaliar(paciente(), [med(remedio), med(aco)]))).toContain(regra)
  })

  it('Carbolim na gestação dispara o alerta do lítio', () => {
    expect(regrasDo(avaliar(gestante, [med('Carbolim 300 mg')]))).toContain('litio-gestacao-pos-parto')
  })

  it('nenhum texto fala em dose a ajustar nem manda ao psiquiatra', () => {
    const casos = [
      avaliar(paciente(), [med('Lamotrigina 100 mg'), med('Yasmin')]),
      avaliar(paciente(), [med('Lamotrigina 100 mg'), med('Cerazette')]),
      avaliar(paciente(), [med('Carbamazepina'), med('Yasmin')]),
      avaliar(gestante, [med('Carbonato de lítio'), med('Depakote')]),
      avaliar(paciente({ situacaoReprodutiva: 'pos-parto', historicoHumorElevado: true }), [med('Carbonato de lítio')]),
    ]
    for (const r of casos)
      for (const a of r.alertas) {
        expect(a.texto).not.toMatch(/ajuste de dose|psiquiatra/i)
        expect(a.texto).not.toMatch(/a cada 4 semanas/)
      }
  })

  it('topiramato abaixo de 200 mg por dia dá importância média; 100 mg 2x ao dia dá alta', () => {
    const baixo = avaliar(paciente(), [med('Topiramato', '50 mg'), med('Yasmin')]).alertas.find((a) => a.regra.id === 'indutor-contraceptivo')
    expect(baixo?.importancia).toBe('media')
    const alto = avaliar(paciente(), [{ ...med('Topiramato', '100 mg'), frequencia: '2x ao dia' }, med('Yasmin')]).alertas.find((a) => a.regra.id === 'indutor-contraceptivo')
    expect(alto?.importancia).toBe('alta')
  })

  it('carbamazepina suspensa há 10 dias com Yasmin ainda dá alerta; há 30 dias, não', () => {
    const suspensa = (fim: DiaISO) => ({ ...med('Carbamazepina 200 mg'), fim })
    const r10 = avaliarAlertas({ paciente: paciente(), medicacoes: [med('Yasmin')], suspensas: suspensasRecentes([suspensa('2026-11-30')], HOJE), hoje: HOJE, humorElevadoNosRegistros: false })
    const alerta = r10.alertas.find((a) => a.regra.id === 'indutor-contraceptivo')
    expect(alerta?.texto).toContain('parou há 10 dias')
    const r30 = avaliarAlertas({ paciente: paciente(), medicacoes: [med('Yasmin')], suspensas: suspensasRecentes([suspensa('2026-11-10')], HOJE), hoje: HOJE, humorElevadoNosRegistros: false })
    expect(regrasDo(r30)).not.toContain('indutor-contraceptivo')
  })

  it('padrão do diário traz a ressalva de que não é diagnóstico', () => {
    const r = avaliar(paciente({ situacaoReprodutiva: 'gestante', historicoHumorElevado: false }), [], true)
    expect(r.alertas.find((a) => a.regra.id === 'pos-parto-bipolar')?.nota).toContain('não é diagnóstico')
  })

  it('valproato com "Menstrua atualmente?" sem resposta dá alerta; com "Não se aplica" respondido, não', () => {
    const semResposta = avaliar(paciente({ nascimento: '1998-01-01', ...interpretarMenstrua(undefined, undefined) }), [med('Depakote', '500 mg')])
    const alerta = semResposta.alertas.find((a) => a.regra.id === 'valproato-idade-fertil')
    expect(alerta?.texto).toContain('Se a pessoa pode engravidar')
    expect(alerta?.nota).toContain('Menstrua atualmente?')
    const respondido = avaliar(paciente({ nascimento: '1998-01-01', ...interpretarMenstrua('nao', 'nao-se-aplica') }), [med('Depakote', '500 mg')])
    expect(regrasDo(respondido)).not.toContain('valproato-idade-fertil')
  })
})
