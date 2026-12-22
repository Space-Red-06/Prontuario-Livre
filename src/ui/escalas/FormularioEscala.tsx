// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { hojeLocal } from '../../domain/datas'
import { ESCALAS, pontuar, textoAlertaRisco, type IdEscala } from '../../domain/escalas'
import type { AplicacaoEscala, Nivel } from '../../domain/tipos'
import { Campo } from '../comum'
import { useCofre } from '../contexto'
import { Formulario } from '../Formulario'
import { chaveRascunho } from '../rascunho'

export interface ResultadoSalvo {
  escala: IdEscala
  total: number | null
  faixa: string | null
  alertaCriado: boolean
}

interface Props {
  pacienteId: string
  escala: IdEscala
  /** Aplicação existente (edição). */
  inicial?: { id: string; dados: AplicacaoEscala }
  aoSalvar: (r: ResultadoSalvo) => void
  aoCancelar: () => void
}

/**
 * Formulário de uma escala (PHQ-9 ou GAD-7). Exige todas as respostas: o app não estima item faltando.
 * Com o item 9 do PHQ-9 acima de 0, salvar fixa um alerta de risco no topo da paciente.
 */
export function FormularioEscala({ pacienteId, escala, inicial, aoSalvar, aoCancelar }: Props) {
  const cofre = useCofre()
  const def = ESCALAS[escala]
  const hoje = hojeLocal()
  const [respostas, setRespostas] = useState<(Nivel | undefined)[]>(() => def.itens.map((_, i) => inicial?.dados.respostas[i]))
  const [modo, setModo] = useState<AplicacaoEscala['modo']>(inicial?.dados.modo ?? 'sessao')
  const [enviado, setEnviado] = useState(false)
  const faltam = respostas.filter((r) => r === undefined).length
  const parcial = pontuar({ escala, respostas: respostas.map((r) => r ?? -1) as Nivel[] })
  const soma = respostas.reduce<number>((s, r) => s + (r ?? 0), 0)
  const itemRisco = def.itemRisco !== null ? respostas[def.itemRisco] : undefined
  const riscoMarcado = itemRisco !== undefined && itemRisco > 0
  const prefixo = `${escala}-${inicial?.id ?? 'nova'}`
  const rapido = modo === 'sessao'

  const salvar = async (form: HTMLFormElement) => {
    setEnviado(true)
    if (faltam > 0) {
      const primeiro = respostas.findIndex((r) => r === undefined)
      form.querySelector<HTMLInputElement>(`input[name="${prefixo}-item-${primeiro}"]`)?.focus()
      return false
    }
    const d = new FormData(form)
    const dificuldade = d.get('dificuldade')
    const dados: AplicacaoEscala = {
      tipo: 'escala',
      pacienteId,
      escala,
      data: String(d.get('data') || hoje),
      respostas: respostas as Nivel[],
      dificuldade: dificuldade === null || dificuldade === '' ? undefined : (Number(dificuldade) as Nivel),
      modo,
      observacao: String(d.get('observacao') ?? '').trim() || undefined,
      alertaId: inicial?.dados.alertaId,
    }
    const r = pontuar(dados)
    const anterior = inicial?.dados
    const valorAntes = anterior && def.itemRisco !== null ? (anterior.respostas[def.itemRisco] ?? 0) : 0
    const valorAgora = r.valorItemRisco ?? 0
    const existente = dados.alertaId ? cofre.obter(dados.alertaId, 'alerta') : undefined
    let alertaCriado = false
    if (valorAgora > 0) {
      if (existente) {
        // O texto acompanha o item 9 e a data, se ninguém o editou.
        const textoAntigo = anterior ? textoAlertaRisco(anterior.data, valorAntes) : ''
        const textoNovo = textoAlertaRisco(dados.data, valorAgora)
        if (existente.dados.texto === textoAntigo && textoNovo !== textoAntigo) await cofre.salvar({ ...existente.dados, texto: textoNovo }, existente.id)
      } else if (!anterior || valorAgora !== valorAntes) {
        // Cria só quando o item 9 passa a ser positivo ou muda. Se o alerta foi excluído depois da avaliação
        // e o item 9 não mudou, editar outro item não o recria.
        dados.alertaId = await cofre.salvar({ tipo: 'alerta', pacienteId, categoria: 'risco', fixado: true, texto: textoAlertaRisco(dados.data, valorAgora) })
        alertaCriado = true
      }
    } else if (existente && valorAntes > 0) {
      if (confirm('O item 9 passou para 0. Excluir também o alerta de risco criado por esta aplicação?')) {
        await cofre.excluir(existente.id)
        dados.alertaId = undefined
      }
    }
    await cofre.salvar(dados, inicial?.id)
    aoSalvar({ escala, total: r.total, faixa: r.faixa?.rotulo ?? null, alertaCriado })
    return true
  }

  return (
    <Formulario
      rascunho={chaveRascunho('escala', pacienteId, `${escala}|${inicial?.id ?? ''}`)}
      className="cartao form-escala"
      noValidate
      aria-labelledby={`${prefixo}-titulo`}
      aoEnviar={(e) => salvar(e.currentTarget)}
    >
      <header className="form-escala-topo">
        <h3 id={`${prefixo}-titulo`}>
          {def.sigla} <span className="txt-fraco">· {def.nome.toLowerCase()}</span>
        </h3>
        <p className="txt-fraco nota">Rastreio de domínio público, para acompanhar a evolução. Não é teste psicológico do SATEPSI nem diagnóstico.</p>
      </header>

      <div className="linha">
        <Campo rotulo="Data da aplicação">
          <input type="date" name="data" max={hoje} defaultValue={inicial?.dados.data ?? hoje} required />
        </Campo>
        <Campo rotulo="Quem respondeu">
          <select name="modo" value={modo} onChange={(e) => setModo(e.target.value as AplicacaoEscala['modo'])}>
            <option value="sessao">Aplicada na sessão</option>
            <option value="autopreenchida">A própria paciente, sozinha</option>
          </select>
        </Campo>
      </div>

      <p className="enunciado-escala">{def.enunciado}</p>

      {rapido && (
        <div className="legenda-escala">
          <ul className="legenda-valores" aria-label="Valores das respostas">
            {def.opcoes.map((rotulo, v) => (
              <li key={v}>
                <strong>{v}</strong> {rotulo.toLowerCase()}
              </li>
            ))}
          </ul>
          <span className="ate-agora" aria-live="polite">
            Até agora: <strong>{soma}</strong>
            {faltam > 0 ? <span className="txt-fraco"> · faltam {faltam === 1 ? '1 item' : `${faltam} itens`}</span> : null}
          </span>
        </div>
      )}

      <ol className="itens-escala">
        {def.itens.map((texto, i) => {
          const sem = enviado && respostas[i] === undefined
          const destaqueRisco = def.itemRisco === i && riscoMarcado
          return (
            <li key={i}>
              <fieldset
                className={`item-escala${rapido ? ' item-rapido' : ''}${sem ? ' item-sem-resposta' : ''}${destaqueRisco ? ' item-risco-marcado' : ''}`}
                aria-describedby={sem ? `${prefixo}-erro-${i}` : undefined}
              >
                <legend>
                  <span className="item-num">{i + 1}.</span> {texto}
                </legend>
                <div className={rapido ? 'botoes-nivel' : 'opcoes-escala'}>
                  {def.opcoes.map((rotulo, v) => (
                    <label key={v} title={rapido ? rotulo : undefined}>
                      <input
                        type="radio"
                        name={`${prefixo}-item-${i}`}
                        value={v}
                        aria-label={rapido ? `${v}, ${rotulo}` : undefined}
                        checked={respostas[i] === v}
                        onChange={() => setRespostas((rs) => rs.map((r, k) => (k === i ? (v as Nivel) : r)))}
                      />
                      {rapido ? (
                        <span aria-hidden="true">{v}</span>
                      ) : (
                        <span>
                          {rotulo} <span className="opcao-valor">({v})</span>
                        </span>
                      )}
                    </label>
                  ))}
                </div>
                {sem && (
                  <p id={`${prefixo}-erro-${i}`} className="erro">
                    Escolha uma resposta.
                  </p>
                )}
                {destaqueRisco && (
                  <p className="aviso-risco-item" role="alert">
                    <strong>Risco:</strong> avalie ainda nesta sessão. Ao salvar, um alerta de risco fica fixado no topo da paciente.
                  </p>
                )}
              </fieldset>
            </li>
          )
        })}
      </ol>

      <fieldset className="item-escala">
        <legend>{def.perguntaDificuldade} <span className="txt-fraco">(opcional, não entra na soma)</span></legend>
        <div className="opcoes-escala">
          {def.opcoesDificuldade.map((rotulo, v) => (
            <label key={v}>
              <input type="radio" name="dificuldade" value={v} defaultChecked={inicial?.dados.dificuldade === v} />
              <span>{rotulo}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Campo rotulo="Observação (opcional)">
        <textarea name="observacao" rows={2} defaultValue={inicial?.dados.observacao} />
      </Campo>

      <div className="total-escala" aria-live="polite">
        {modo === 'autopreenchida' ? (
          <span className="txt-fraco">O total fica escondido enquanto a paciente responde e aparece depois de salvar.</span>
        ) : faltam > 0 ? (
          <span>
            Parcial: {soma} · faltam {faltam === 1 ? '1 item' : `${faltam} itens`}
          </span>
        ) : (
          <span>
            <strong>
              Total: {parcial.total} de {def.maximo}
            </strong>{' '}
            · {parcial.faixa?.rotulo}
          </span>
        )}
      </div>
      {enviado && faltam > 0 && <p className="erro">Faltam respostas: o total só é calculado com todos os itens.</p>}

      <div className="acoes">
        <button type="button" className="botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <button className="botao">Salvar {def.sigla}</button>
      </div>
    </Formulario>
  )
}
