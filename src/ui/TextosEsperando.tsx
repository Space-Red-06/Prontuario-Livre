// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCofre, useVersaoCofre } from './contexto'
import { textosEsperando } from './rascunho'
import { ir } from './rotas'

/**
 * "Texto não salvo em Sessão e Ficha": o app fechou ou bloqueou no meio e abriu em outra tela. Sem paciente,
 * mostra só o que não é de nenhuma (cadastro novo, agenda, seus dados).
 */
export function TextosEsperando({ pacienteId = '' }: { pacienteId?: string }) {
  const cofre = useCofre()
  useVersaoCofre()
  const lugares = textosEsperando(cofre, pacienteId)
  if (lugares.length === 0) return null
  return (
    <div className="textos-esperando" role="status">
      <p>Há texto que você escreveu e não salvou antes de o app bloquear ou fechar.</p>
      <div className="acoes-esquerda">
        {lugares.map((l) => (
          <button key={l.rotulo} type="button" className="botao-secundario" onClick={() => ir(l.caminho)}>
            Continuar: {l.rotulo}
          </button>
        ))}
        <button
          type="button"
          className="botao-link"
          onClick={() => confirm(`Descartar o texto não salvo de ${lugares.map((l) => l.rotulo).join(', ')}?`) && void cofre.apagarRascunhosDe(pacienteId)}
        >
          Descartar
        </button>
      </div>
    </div>
  )
}
