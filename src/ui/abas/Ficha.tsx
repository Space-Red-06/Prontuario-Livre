// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { interpretarMenstrua, respostasDe } from '../../domain/cadastro'
import { formatarDia, hojeLocal } from '../../domain/datas'
import { PRAZO_GUARDA } from '../../domain/guarda'
import { formatarWhatsApp, numeroWhatsApp } from '../../domain/lembrete'
import { TIPOS_DA_PACIENTE, type Alerta, type Alergia, type Menstrua, type Paciente } from '../../domain/tipos'
import { CamposCiclo, CampoGenero, CampoPronomes } from '../CamposCadastro'
import { lerPronomes } from '../pronomes'
import { Campo, Dia, lerFormulario, Secao, Vazio } from '../comum'
import { conviteAtivo, encerrarConvitesDaPaciente } from '../../sync/caixas'
import { useCofre, useRegistros } from '../contexto'
import { ir } from '../rotas'
import { Documentos } from '../documentos/Documentos'
import { ajustarDose } from '../../domain/medicacao'
import { Formulario } from '../Formulario'
import { chaveRascunho, detalheComRascunho } from '../rascunho'

export function Ficha({ pacienteId, paciente }: { pacienteId: string; paciente: Paciente }) {
  const cofre = useCofre()
  const medicacoes = useRegistros('medicacao', pacienteId)
  const alergias = useRegistros('alergia', pacienteId)
  const alertas = useRegistros('alerta', pacienteId)
  const [salvo, setSalvo] = useState(false)
  const [erroWhatsApp, setErroWhatsApp] = useState<string | null>(null)
  const [ajustando, setAjustando] = useState<string | null>(() => detalheComRascunho(cofre, 'dose', pacienteId) ?? null)
  const hoje = hojeLocal()
  const comDiario = conviteAtivo(cofre, pacienteId) !== undefined
  const ordenadas = [...medicacoes].sort((a, b) => Number(!!a.dados.fim) - Number(!!b.dados.fim) || a.dados.nome.localeCompare(b.dados.nome, 'pt-BR'))

  return (
    <div>
      <Secao titulo="Identificação e demanda">
        <Formulario
          rascunho={chaveRascunho('ficha', pacienteId)}
          className="cartao"
          onChange={() => setSalvo(false)}
          aoEnviar={async (e) => {
            const f = lerFormulario(e.currentTarget)
            const ciclo = interpretarMenstrua(f.menstrua as Menstrua | undefined, f.escolha)
            const whatsapp = f.whatsapp ? numeroWhatsApp(f.whatsapp) : undefined
            if (whatsapp === null) {
              setErroWhatsApp('Não reconheci o número de WhatsApp. Inclua o DDD, por exemplo (11) 98765-4321.')
              return false
            }
            setErroWhatsApp(null)
            await cofre.salvar(
              {
                ...paciente,
                nome: f.nome ?? paciente.nome,
                nomeSocial: f.nomeSocial,
                genero: f.genero,
                pronomes: lerPronomes(new FormData(e.currentTarget)),
                nascimento: f.nascimento,
                contato: f.contato,
                whatsapp,
                contatoEmergencia: f.contatoEmergencia,
                demanda: f.demanda,
                objetivos: f.objetivos,
                ...ciclo,
                situacaoDesde: f.situacaoDesde,
              },
              pacienteId,
            )
            setSalvo(true)
            return true
          }}
        >
          <div className="linha">
            <Campo rotulo="Nome civil">
              <input name="nome" defaultValue={paciente.nome} required />
            </Campo>
            <Campo rotulo="Nome social">
              <input name="nomeSocial" defaultValue={paciente.nomeSocial} />
            </Campo>
            <CampoGenero valor={paciente.genero} />
            <CampoPronomes valor={paciente.pronomes} />
          </div>
          <div className="linha">
            <Campo rotulo="Nascimento">
              <input type="date" name="nascimento" defaultValue={paciente.nascimento} />
            </Campo>
            <Campo rotulo="Contato">
              <input name="contato" defaultValue={paciente.contato} />
            </Campo>
            <Campo rotulo="WhatsApp para lembretes" dica={!paciente.whatsapp && numeroWhatsApp(paciente.contato) ? `Em branco, usa o do contato: ${formatarWhatsApp(numeroWhatsApp(paciente.contato)!)}` : 'Com DDD'}>
              <input name="whatsapp" type="tel" inputMode="tel" autoComplete="off" defaultValue={paciente.whatsapp ? formatarWhatsApp(paciente.whatsapp) : ''} aria-invalid={erroWhatsApp ? true : undefined} />
            </Campo>
            <Campo rotulo="Contato de emergência">
              <input name="contatoEmergencia" defaultValue={paciente.contatoEmergencia} />
            </Campo>
          </div>
          <Campo rotulo="Avaliação da demanda">
            <textarea name="demanda" rows={3} defaultValue={paciente.demanda} />
          </Campo>
          <Campo rotulo="Objetivos do trabalho">
            <textarea name="objetivos" rows={2} defaultValue={paciente.objetivos} />
          </Campo>
          <div className="linha">
            <CamposCiclo inicial={respostasDe(paciente)} desdeInicial={paciente.situacaoDesde} />
          </div>
          <div className="acoes">
            {salvo && <span className="ok-texto">Salvo</span>}
            <button className="botao">Salvar ficha</button>
          </div>
          {erroWhatsApp && (
            <p className="erro" role="alert">
              {erroWhatsApp}
            </p>
          )}
        </Formulario>
      </Secao>

      <Secao titulo="Medicações">
        <details className="adicionar" open={medicacoes.length === 0}>
          <summary className="botao-secundario">+ Adicionar medicação</summary>
        <Formulario
          rascunho={chaveRascunho('medicacao', pacienteId)}
          className="linha-form"
          aoEnviar={async (e) => {
            const form = e.currentTarget
            const f = lerFormulario(form)
            if (!f.nome) return false
            await cofre.salvar({ tipo: 'medicacao', pacienteId, nome: f.nome, dose: f.dose ?? '', frequencia: f.frequencia, prescritor: f.prescritor, inicio: f.inicio, observacao: f.observacao })
            form.reset()
            return true
          }}
        >
          <Campo rotulo="Medicamento">
            <input name="nome" required />
          </Campo>
          <Campo rotulo="Dose">
            <input name="dose" placeholder="900 mg" />
          </Campo>
          <Campo rotulo="Frequência">
            <input name="frequencia" placeholder="à noite" />
          </Campo>
          <Campo rotulo="Prescritor">
            <input name="prescritor" />
          </Campo>
          <Campo rotulo="Início">
            <input type="date" name="inicio" defaultValue={hoje} />
          </Campo>
          <button className="botao-secundario">Adicionar</button>
        </Formulario>
        <p className="txt-fraco nota">O app reconhece algumas interações com a fase reprodutiva pelo nome digitado; não ver alerta não garante que não haja interação.</p>
        </details>
        <p className="txt-fraco nota">Mudou a dose? Use “Ajustar dose”: a linha atual termina na véspera, a nova começa na data e a mudança aparece no gráfico de humor.</p>
        {ordenadas.length === 0 ? (
          <Vazio>Nenhuma medicação registrada.</Vazio>
        ) : (
          <ul className="lista-simples">
            {ordenadas.map(({ id, dados: m }) => (
              <li key={id} className={m.fim ? 'encerrado' : undefined}>
                <strong>{m.nome}</strong> {m.dose} {m.frequencia && `· ${m.frequencia}`} {m.prescritor && <span className="txt-fraco">· {m.prescritor}</span>}{' '}
                <span className="txt-fraco">
                  · desde <Dia dia={m.inicio} />
                  {m.fim && (
                    <>
                      {' '}até <Dia dia={m.fim} />
                    </>
                  )}
                </span>{' '}
                {!m.fim && (
                  <button className="botao-link" aria-expanded={ajustando === id} onClick={() => setAjustando(ajustando === id ? null : id)}>
                    Ajustar dose
                  </button>
                )}{' '}
                {!m.fim && (
                  <button className="botao-link" onClick={() => confirm(`Encerrar ${m.nome} hoje?`) && cofre.salvar({ ...m, fim: hoje }, id)}>
                    Encerrar hoje
                  </button>
                )}{' '}
                <button className="botao-link" onClick={() => confirm('Excluir esta medicação do histórico?') && cofre.excluir(id)}>
                  Excluir
                </button>
                {ajustando === id && (
                  <Formulario
                    rascunho={chaveRascunho('dose', pacienteId, id)}
                    className="linha-form ajuste-dose"
                    aria-label={`Ajustar dose de ${m.nome}`}
                    aoEnviar={async (e) => {
                      const f = lerFormulario(e.currentTarget)
                      if (!f.dose || !f.data) return false
                      const r = ajustarDose(m, { dose: f.dose, frequencia: f.frequencia ?? '', data: f.data })
                      if (r.tipo === 'mesma-linha') {
                        await cofre.salvar(r.atualizada, id)
                      } else {
                        // A linha nova primeiro: se a segunda gravação falhar, sobra uma sobreposição visível, não um remédio sumido.
                        await cofre.salvar(r.nova)
                        await cofre.salvar(r.antiga, id)
                      }
                      setAjustando(null)
                      return true
                    }}
                  >
                    <Campo rotulo="Nova dose">
                      <input name="dose" required autoFocus placeholder={m.dose} />
                    </Campo>
                    <Campo rotulo="Frequência">
                      <input name="frequencia" defaultValue={m.frequencia} />
                    </Campo>
                    <Campo rotulo="A partir de">
                      <input type="date" name="data" required defaultValue={hoje} min={m.inicio} />
                    </Campo>
                    <div className="acoes">
                      <button className="botao-secundario">Salvar ajuste</button>
                      <button type="button" className="botao-link" onClick={() => setAjustando(null)}>
                        Cancelar
                      </button>
                    </div>
                  </Formulario>
                )}
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Alergias">
        <details className="adicionar" open={alergias.length === 0}>
          <summary className="botao-secundario">+ Adicionar alergia</summary>
        <Formulario
          rascunho={chaveRascunho('alergia', pacienteId)}
          className="linha-form"
          aoEnviar={async (e) => {
            const form = e.currentTarget
            const f = lerFormulario(form)
            if (!f.substancia) return false
            await cofre.salvar({ tipo: 'alergia', pacienteId, substancia: f.substancia, reacao: f.reacao, gravidade: f.gravidade as Alergia['gravidade'] })
            form.reset()
            return true
          }}
        >
          <Campo rotulo="Substância">
            <input name="substancia" required />
          </Campo>
          <Campo rotulo="Reação">
            <input name="reacao" />
          </Campo>
          <Campo rotulo="Gravidade">
            <select name="gravidade" defaultValue="">
              <option value="">Não informada</option>
              <option value="leve">Leve</option>
              <option value="moderada">Moderada</option>
              <option value="grave">Grave</option>
            </select>
          </Campo>
          <button className="botao-secundario">Adicionar</button>
        </Formulario>
        </details>
        {alergias.length === 0 ? (
          <Vazio>Nenhuma alergia registrada.</Vazio>
        ) : (
          <ul className="lista-simples">
            {alergias.map(({ id, dados: a }) => (
              <li key={id}>
                <strong>{a.substancia}</strong> {a.reacao && `· ${a.reacao}`} {a.gravidade && <span className="txt-fraco">· {a.gravidade}</span>}{' '}
                <button className="botao-link" onClick={() => confirm(`Excluir a alergia a ${a.substancia}?`) && cofre.excluir(id)}>
                  Excluir
                </button>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao titulo="Observações e alertas">
        <details className="adicionar" open={alertas.length === 0}>
          <summary className="botao-secundario">+ Adicionar observação</summary>
        <Formulario
          rascunho={chaveRascunho('observacao', pacienteId)}
          className="linha-form"
          aoEnviar={async (e) => {
            const form = e.currentTarget
            const f = lerFormulario(form)
            if (!f.texto) return false
            await cofre.salvar({ tipo: 'alerta', pacienteId, texto: f.texto, categoria: (f.categoria as Alerta['categoria']) ?? 'clinico', fixado: f.fixado === 'on' })
            form.reset()
            return true
          }}
        >
          <Campo rotulo="Observação">
            <input name="texto" required />
          </Campo>
          <Campo rotulo="Tipo">
            <select name="categoria" defaultValue="clinico">
              <option value="clinico">Clínica</option>
              <option value="risco">Risco</option>
              <option value="administrativo">Administrativa</option>
            </select>
          </Campo>
          <label className="opcao">
            <input type="checkbox" name="fixado" defaultChecked /> Fixar no topo
          </label>
          <button className="botao-secundario">Adicionar</button>
        </Formulario>
        </details>
        {alertas.length === 0 ? (
          <Vazio>Nenhuma observação.</Vazio>
        ) : (
          <ul className="lista-simples">
            {alertas.map(({ id, dados: a }) => (
              <li key={id}>
                <span className={`selo alerta-${a.categoria}`}>{a.categoria === 'risco' ? 'Risco' : a.categoria === 'clinico' ? 'Clínica' : 'Administrativa'}</span> {a.texto}{' '}
                <button className="botao-link" onClick={() => cofre.salvar({ ...a, fixado: !a.fixado }, id)}>
                  {a.fixado ? 'Desafixar' : 'Fixar'}
                </button>{' '}
                <button className="botao-link" onClick={() => confirm('Excluir esta observação?') && cofre.excluir(id)}>
                  Excluir
                </button>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Documentos pacienteId={pacienteId} paciente={paciente} />

      <Secao titulo="Encerramento">
        {paciente.status === 'encerrada' && paciente.encerramento ? (
          <div>
            <p>
              Encerrado em <Dia dia={paciente.encerramento.data} />: {paciente.encerramento.motivo}
              {paciente.encerramento.encaminhamento && ` · Encaminhamento: ${paciente.encerramento.encaminhamento}`}
            </p>
            <p className="txt-fraco nota">O prontuário continua guardado. O prazo é de {PRAZO_GUARDA}.</p>
            {comDiario && (
              <p className="aviso-texto" role="status">
                {paciente.encerramento.data > hoje
                  ? `A paciente pode usar o diário até ${formatarDia(paciente.encerramento.data)}.`
                  : 'O diário no celular da paciente ainda não foi encerrado, porque o servidor não respondeu. O app tenta de novo sozinho.'}
              </p>
            )}
            <p className="nota">
              Para mandar um relatório ao novo profissional ou o arquivo de transferência ao novo psicólogo, use{' '}
              <button type="button" className="botao-link" onClick={() => ir(`/paciente/${pacienteId}/encaminhar`)}>
                Encaminhar ou exportar
              </button>
              .
            </p>
            <button className="botao-secundario" onClick={() => cofre.salvar({ ...paciente, status: 'ativa', encerramento: undefined }, pacienteId)}>
              Reabrir acompanhamento
            </button>
          </div>
        ) : (
          <Formulario
            rascunho={chaveRascunho('encerramento', pacienteId)}
            className="linha-form"
            aoEnviar={async (e) => {
              const f = lerFormulario(e.currentTarget)
              const data = f.data ?? hoje
              const sobreDiario = comDiario
                ? ` O diário no celular da paciente ${data > hoje ? `também é encerrado, em ${formatarDia(data)}` : 'também é encerrado'}: ela não consegue mais mandar registros, e os que já chegaram ficam no prontuário.`
                : ''
              if (!f.motivo || !confirm(`Encerrar o acompanhamento? O prontuário continua guardado.${sobreDiario}`)) return false
              await cofre.salvar({ ...paciente, status: 'encerrada', encerramento: { data, motivo: f.motivo, encaminhamento: f.encaminhamento } }, pacienteId)
              // Sem internet o acompanhamento encerra do mesmo jeito; a busca automática do diário encerra o convite depois.
              if (data <= hoje) await encerrarConvitesDaPaciente(cofre, pacienteId).catch(() => undefined)
              ir(`/paciente/${pacienteId}`)
              return true
            }}
          >
            <Campo rotulo="Data">
              <input type="date" name="data" defaultValue={hoje} />
            </Campo>
            <Campo rotulo="Motivo">
              <input name="motivo" required />
            </Campo>
            <Campo rotulo="Encaminhamento" dica="O relatório para o profissional sai em Encaminhar ou exportar">
              <input name="encaminhamento" />
            </Campo>
            <div className="acoes">
              <button className="botao-secundario">Encerrar acompanhamento</button>
            </div>
          </Formulario>
        )}
      </Secao>

      <Secao titulo="Excluir paciente">
        <p className="txt-fraco nota">
          O prontuário deve ser guardado por {PRAZO_GUARDA}. Use a exclusão só para registros criados por engano ou para a paciente de exemplo.
        </p>
        <button
          type="button"
          className="botao-perigo"
          onClick={async () => {
            if (prompt(`Para excluir ${paciente.nome} e todos os registros dela, digite EXCLUIR`) !== 'EXCLUIR') return
            try {
              await encerrarConvitesDaPaciente(cofre, pacienteId)
            } catch {
              if (
                !confirm(
                  'Não deu para encerrar o diário no celular da paciente, porque o servidor não respondeu. Se excluir agora, o celular dela continua enviando registros que ninguém vai ler. Excluir mesmo assim?',
                )
              )
                return
            }
            await cofre.apagarRascunhosDe(pacienteId)
            const tipos = TIPOS_DA_PACIENTE
            for (const t of tipos) for (const item of cofre.listar(t)) if (item.dados.pacienteId === pacienteId) await cofre.excluir(item.id)
            await cofre.excluir(pacienteId)
            ir('/')
          }}
        >
          Excluir paciente e todos os registros
        </button>
      </Secao>
    </div>
  )
}
