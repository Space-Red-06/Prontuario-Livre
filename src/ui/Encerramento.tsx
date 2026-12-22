// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { formatarDia, hojeLocal } from '../domain/datas'
import type { Paciente } from '../domain/tipos'
import { conviteAtivo } from '../sync/caixas'
import { useCofre, useVersaoCofre } from './contexto'

/** Depois do fim do acompanhamento, com o convite do diário ainda de pé. */
export const DIARIO_AINDA_ABERTO = 'ainda não foi encerrado, porque o servidor não respondeu. O app tenta de novo sozinho.'

/** O que falta no diário da paciente de um acompanhamento encerrado. Nada, se não há convite ativo. */
export function DiarioDepoisDoFim({ pacienteId, data }: { pacienteId: string; data: string }) {
  const cofre = useCofre()
  useVersaoCofre()
  if (!conviteAtivo(cofre, pacienteId)) return null
  return (
    <p className="aviso-texto" role="status">
      {data > hojeLocal() ? `A paciente pode usar o diário até ${formatarDia(data)}.` : `O diário no celular da paciente ${DIARIO_AINDA_ABERTO}`}
    </p>
  )
}

/** Alto do Resumo: é onde a tela cai depois de encerrar. */
export function AcompanhamentoEncerrado({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  if (paciente.status !== 'encerrada' || !paciente.encerramento) return null
  const { data } = paciente.encerramento
  return (
    <div className="acompanhamento-encerrado">
      <p role="status">
        Acompanhamento {data > hojeLocal() ? 'encerra' : 'encerrado'} em {formatarDia(data)}.
      </p>
      <DiarioDepoisDoFim pacienteId={pacienteId} data={data} />
    </div>
  )
}
