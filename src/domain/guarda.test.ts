import { describe, expect, it } from 'vitest'
import { mudancasDoTermo, textoTermo, VERSAO_TERMO } from '../convite/termo'
import { camposContratoIniciais, secoesContrato, secoesTermo } from './documentos'
import { PRAZO_GUARDA } from './guarda'
import type { Paciente } from './tipos'

const paciente = { tipo: 'paciente', nome: 'Ana Souza', status: 'ativa' } as Paciente

describe('prazo de guarda do prontuário', () => {
  it('é o mesmo no contrato, no termo de consentimento e no termo do diário', () => {
    const contrato = secoesContrato(camposContratoIniciais([])).map((s) => s.texto)
    const termo = secoesTermo({ paciente, profissional: { nome: 'Marina Lopes', crp: '06/123456' }, data: '2026-12-22' }, { sincronizacaoNuvem: true, escalas: true, online: true }).map((s) => s.texto)
    const diario = textoTermo('Marina', []).flatMap((s) => s.paragrafos)
    for (const textos of [contrato, termo, diario]) {
      expect(textos.join('\n')).toContain(PRAZO_GUARDA)
      expect(textos.join('\n')).not.toMatch(/\b5 anos/)
    }
  })

  it('quem aceitou uma versão anterior do termo do diário vê o que mudou', () => {
    expect(mudancasDoTermo(2).join(' ')).toContain('20 anos')
    expect(mudancasDoTermo(VERSAO_TERMO)).toEqual([])
  })
})
