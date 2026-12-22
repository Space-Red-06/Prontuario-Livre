// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { cpfValido } from '../../domain/receitaSaude'
import { Campo, lerFormulario } from '../comum'
import { useCofre } from '../contexto'
import { Formulario } from '../Formulario'
import { chaveRascunho } from '../rascunho'
import { salvarProfissional, useProfissional } from './dados'

/** Dados do profissional, usados no arquivo do Receita Saúde, nos recibos e nos relatórios. */
export function SeusDados({ aoSalvar }: { aoSalvar?: () => void }) {
  const cofre = useCofre()
  const p = useProfissional()
  const [salvo, setSalvo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  return (
    <Formulario
      rascunho={chaveRascunho('seus-dados')}
      className="cartao"
      onChange={() => {
        setSalvo(false)
        setErro(null)
      }}
      aoEnviar={async (e) => {
        const f = lerFormulario(e.currentTarget)
        if (f.cpf && !cpfValido(f.cpf)) {
          setErro('CPF inválido: confira os números.')
          return false
        }
        await salvarProfissional(cofre, { nome: f.nome ?? '', titulo: f.titulo, crp: f.crp, cpf: f.cpf, contato: f.contato, cidade: f.cidade })
        setSalvo(true)
        aoSalvar?.()
        return true
      }}
    >
      <div className="linha">
        <Campo rotulo="Seu nome">
          <input name="nome" defaultValue={p?.nome} autoComplete="name" required />
        </Campo>
        <Campo rotulo="Título no carimbo">
          <input name="titulo" defaultValue={p?.titulo} list="titulos-profissional" placeholder="Psicóloga" />
        </Campo>
        <datalist id="titulos-profissional">
          <option value="Psicóloga" />
          <option value="Psicólogo" />
        </datalist>
      </div>
      <div className="linha">
        <Campo rotulo="CRP">
          <input name="crp" defaultValue={p?.crp} placeholder="06/123456" />
        </Campo>
        <Campo rotulo="CPF" dica="O mesmo do Carnê-Leão">
          <input name="cpf" defaultValue={p?.cpf} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" aria-invalid={!!erro} />
        </Campo>
      </div>
      <div className="linha">
        <Campo rotulo="Contato (telefone ou e-mail)">
          <input name="contato" defaultValue={p?.contato} />
        </Campo>
        <Campo rotulo="Cidade">
          <input name="cidade" defaultValue={p?.cidade} autoComplete="address-level2" />
        </Campo>
      </div>
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes">
        {salvo && <span className="ok-texto">Salvo</span>}
        <button className="botao">Salvar seus dados</button>
      </div>
    </Formulario>
  )
}
