// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { ID_CONFIG_AGENDA, MENSAGEM_PADRAO, type ConfigAgenda as Config } from '../../domain/agenda'
import { hojeLocal, somarDias } from '../../domain/datas'
import { MARCADORES_LEMBRETE, montarMensagem } from '../../domain/lembrete'
import { Campo } from '../comum'
import { useCofre } from '../contexto'
import { Formulario } from '../Formulario'
import { chaveRascunho } from '../rascunho'
import { useConfigAgenda } from './dados'
import { Dialogo } from './Dialogo'

export function ConfigAgenda({ aoFechar }: { aoFechar: () => void }) {
  const cofre = useCofre()
  const atual = useConfigAgenda()
  const [mensagem, setMensagem] = useState(atual.mensagemLembrete)
  const exemplo = montarMensagem(mensagem, { nome: 'Ana Souza', data: somarDias(hojeLocal(), 1), hora: '14:30', modalidade: 'presencial' })

  return (
    <Dialogo titulo="Lembretes e cobrança" aoFechar={aoFechar}>
      <Formulario
        rascunho={chaveRascunho('lembretes')}
        className="folha"
        aoEnviar={async (e) => {
          const d = new FormData(e.currentTarget)
          const config: Config = {
            tipo: 'config-agenda',
            mensagemLembrete: mensagem.trim() || MENSAGEM_PADRAO,
            horasAvisoMinimo: Math.max(0, Number(d.get('horas')) || 0),
            cobrarFaltas: d.get('cobrarFaltas') === 'on',
            duracaoPadrao: Math.max(10, Number(d.get('duracao')) || 50),
            nomeNoCalendario: atual.nomeNoCalendario,
          }
          await cofre.salvar(config, ID_CONFIG_AGENDA)
          aoFechar()
          return true
        }}
      >
        <Campo rotulo="Mensagem do lembrete pelo WhatsApp">
          <textarea name="mensagem" rows={4} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
        </Campo>
        <details className="folha-previa">
          <summary>Palavras entre chaves que viram os dados da sessão</summary>
          <ul className="lista-simples">
            {MARCADORES_LEMBRETE.map((m) => (
              <li key={m.marcador}>
                <code>{m.marcador}</code> {m.descricao}
              </li>
            ))}
          </ul>
        </details>
        <div className="previa-mensagem">
          <span className="campo-rotulo">Como fica</span>
          <p className="texto-livre">{exemplo}</p>
        </div>
        <p className="txt-fraco nota">A mensagem sai do aparelho pelo WhatsApp, sem a cifra do app. Evite pôr nela qualquer dado clínico.</p>
        {mensagem !== MENSAGEM_PADRAO && (
          <button type="button" className="botao-link" onClick={() => setMensagem(MENSAGEM_PADRAO)}>
            Voltar à mensagem padrão
          </button>
        )}

        <fieldset className="grupo-opcoes">
          <legend className="campo-rotulo">Cobrança de faltas e desmarcações</legend>
          <p className="txt-fraco nota">O app só deixa a cobrança marcada; você confirma ou desmarca em cada caso.</p>
          <label className="opcao">
            <input type="checkbox" name="cobrarFaltas" defaultChecked={atual.cobrarFaltas} /> Cobrar falta sem aviso
          </label>
          <Campo rotulo="Cobrar desmarcação avisada com menos de (horas)">
            <input type="number" name="horas" min={0} max={168} step={1} defaultValue={atual.horasAvisoMinimo} />
          </Campo>
        </fieldset>
        <Campo rotulo="Duração padrão da sessão (min)">
          <input type="number" name="duracao" min={10} max={240} step={5} defaultValue={atual.duracaoPadrao} />
        </Campo>
        <div className="acoes">
          <button type="button" className="botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button className="botao">Salvar</button>
        </div>
      </Formulario>
    </Dialogo>
  )
}
