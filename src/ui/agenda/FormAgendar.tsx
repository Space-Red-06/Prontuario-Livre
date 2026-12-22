// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { conflitos, descreverSerie, horaValida, ocorrencias, type Modalidade } from '../../domain/agenda'
import { hojeLocal } from '../../domain/datas'
import { Campo } from '../comum'
import { useCofre } from '../contexto'
import { Formulario } from '../Formulario'
import { nomeExibido } from '../Pacientes'
import { chaveRascunho } from '../rascunho'
import { useConfigAgenda, useDadosAgenda } from './dados'
import { Dialogo } from './Dialogo'
import { AvisoConflito } from './FolhaOcorrencia'

/** Próxima hora cheia, para sugerir no formulário. */
function proximaHora(agora = new Date()): string {
  const h = Math.min(agora.getHours() + 1, 21)
  return `${String(h).padStart(2, '0')}:00`
}

export function FormAgendar({ pacienteId, data: dataInicial, aoFechar }: { pacienteId?: string; data?: string; aoFechar: () => void }) {
  const cofre = useCofre()
  const config = useConfigAgenda()
  const dados = useDadosAgenda()
  const ativas = [...dados.fichas.entries()].filter(([, p]) => p.status === 'ativa').sort(([, a], [, b]) => nomeExibido(a).localeCompare(nomeExibido(b), 'pt-BR'))
  const [paciente, setPaciente] = useState(pacienteId ?? ativas[0]?.[0] ?? '')
  const [data, setData] = useState(dataInicial ?? hojeLocal())
  const [hora, setHora] = useState(proximaHora())
  const [duracao, setDuracao] = useState(config.duracaoPadrao)
  const [repeticao, setRepeticao] = useState('1')
  const [erro, setErro] = useState<string | null>(null)

  const choques = horaValida(hora) && data ? conflitos(ocorrencias(dados, data, data), data, hora, duracao) : []
  const fixa = repeticao !== '0'

  if (ativas.length === 0) {
    return (
      <Dialogo titulo="Agendar sessão" aoFechar={aoFechar}>
        <p>Nenhuma paciente ativa. Cadastre uma paciente na lista antes de agendar.</p>
      </Dialogo>
    )
  }

  return (
    <Dialogo titulo="Agendar sessão" aoFechar={aoFechar}>
      <Formulario
        rascunho={chaveRascunho('agendar', pacienteId)}
        className="folha"
        aoEnviar={async (e) => {
          const modalidade: Modalidade = new FormData(e.currentTarget).get('modalidade') === 'online' ? 'online' : 'presencial'
          try {
            if (fixa) {
              await cofre.salvar({ tipo: 'serie-agenda', pacienteId: paciente, inicio: data, hora, duracaoMin: duracao, intervaloSemanas: Number(repeticao), modalidade })
            } else {
              await cofre.salvar({ tipo: 'agendamento', pacienteId: paciente, data, hora, duracaoMin: duracao, modalidade })
            }
            aoFechar()
            return true
          } catch (err) {
            setErro(err instanceof Error ? err.message : String(err))
            return false
          }
        }}
      >
        {!pacienteId && (
          <Campo rotulo="Paciente">
            <select name="paciente" value={paciente} onChange={(e) => setPaciente(e.target.value)} required>
              {ativas.map(([id, p]) => (
                <option key={id} value={id}>
                  {nomeExibido(p)}
                </option>
              ))}
            </select>
          </Campo>
        )}
        <div className="linha">
          <Campo rotulo={fixa ? 'Primeira sessão' : 'Data'}>
            <input type="date" name="data" value={data} onChange={(e) => setData(e.target.value)} required />
          </Campo>
          <Campo rotulo="Hora">
            <input type="time" name="hora" value={hora} onChange={(e) => setHora(e.target.value)} required step={300} />
          </Campo>
          <Campo rotulo="Duração (min)">
            <input type="number" name="duracao" min={10} max={240} step={5} value={duracao} onChange={(e) => setDuracao(Number(e.target.value) || config.duracaoPadrao)} required />
          </Campo>
          <Campo rotulo="Modalidade">
            <select name="modalidade" defaultValue="presencial">
              <option value="presencial">Presencial</option>
              <option value="online">Online</option>
            </select>
          </Campo>
        </div>
        <Campo rotulo="Repetição" dica={fixa && data && horaValida(hora) ? `${descreverSerie({ inicio: data, hora, intervaloSemanas: Number(repeticao) })}, sem data para acabar.` : undefined}>
          <select name="repeticao" value={repeticao} onChange={(e) => setRepeticao(e.target.value)}>
            <option value="1">Toda semana (horário fixo)</option>
            <option value="2">A cada 2 semanas</option>
            <option value="0">Só esta vez</option>
          </select>
        </Campo>
        {choques.length > 0 && <AvisoConflito choques={choques} dados={dados} />}
        <div className="acoes">
          <button type="button" className="botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="botao">Agendar</button>
        </div>
        {erro && <p className="erro">{erro}</p>}
      </Formulario>
    </Dialogo>
  )
}
