// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useState } from 'react'
import { estadoAtual, ROTULO_FASE } from '../domain/ciclo'
import { formatarDia, hojeLocal } from '../domain/datas'
import { interpretarMenstrua } from '../domain/cadastro'
import { nomeComparavel } from '../domain/medicacao'
import type { Menstrua, Paciente } from '../domain/tipos'
import { CamposCiclo } from './CamposCadastro'
import { AgendaDeHoje } from './agenda/AgendaDeHoje'
import { Campo, Secao, Vazio } from './comum'
import { criarPacienteExemplo } from '../domain/exemplo'
import { useCofre, useRegistros } from './contexto'
import { Formulario } from './Formulario'
import { Instalacao } from './Instalacao'
import { LembreteBackup } from './LembreteBackup'
import { ehDesktop, ehInstalado } from './plataforma'
import { chaveRascunho, textosEsperando } from './rascunho'
import { ir } from './rotas'
import { TextosEsperando } from './TextosEsperando'

export function nomeExibido(p: Paciente): string {
  return p.nomeSocial || p.nome
}

export function Pacientes() {
  const cofre = useCofre()
  const pacientes = useRegistros('paciente')
  const menstruacoes = useRegistros('menstruacao')
  const sessoes = useRegistros('sessao')
  const alertas = useRegistros('alerta')
  const [busca, setBusca] = useState('')
  const [criando, setCriando] = useState(() => cofre.rascunho(chaveRascunho('cadastro')) !== undefined)
  const [verEncerradas, setVerEncerradas] = useState(false)
  const hoje = hojeLocal()

  const termo = nomeComparavel(busca)
  const lista = pacientes
    .filter((p) => verEncerradas || p.dados.status === 'ativa' || textosEsperando(cofre, p.id).length > 0)
    .filter((p) => !termo || nomeComparavel(`${p.dados.nome} ${p.dados.nomeSocial ?? ''}`).includes(termo))
    .sort((a, b) => nomeExibido(a.dados).localeCompare(nomeExibido(b.dados), 'pt-BR'))

  return (
    <div>
      <div className="barra-titulo">
        <h1>Pacientes</h1>
        <div className="acoes-barra-titulo">
          <button type="button" className="botao-secundario" onClick={() => ir(`/importar?t=${Date.now()}`)}>
            Importar
          </button>
          <button type="button" className="botao" onClick={() => setCriando((c) => !c)}>
            {criando ? 'Cancelar' : 'Adicionar paciente'}
          </button>
        </div>
      </div>

      {!criando && <TextosEsperando />}
      {pacientes.length > 0 && <LembreteBackup />}

      {criando && (
        <Formulario
          rascunho={chaveRascunho('cadastro')}
          className="cartao"
          aoEnviar={async (e) => {
            const d = new FormData(e.currentTarget)
            const id = await cofre.salvar({
              tipo: 'paciente',
              nome: String(d.get('nome')).trim(),
              nomeSocial: String(d.get('nomeSocial') ?? '').trim() || undefined,
              ...interpretarMenstrua((String(d.get('menstrua') ?? '') || undefined) as Menstrua | undefined, String(d.get('escolha') ?? '')),
              status: 'ativa',
            })
            ir(`/paciente/${id}/ficha`)
            return true
          }}
        >
          <Campo rotulo="Nome civil">
            <input name="nome" required autoFocus />
          </Campo>
          <Campo rotulo="Nome social (opcional)">
            <input name="nomeSocial" />
          </Campo>
          <CamposCiclo />
          <div className="acoes">
            <button className="botao">Criar e abrir ficha</button>
          </div>
        </Formulario>
      )}

      <AgendaDeHoje />

      <div className="filtros">
        <input type="search" placeholder="Buscar por nome" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar paciente" />
        <label className="opcao">
          <input type="checkbox" checked={verEncerradas} onChange={(e) => setVerEncerradas(e.target.checked)} /> Mostrar acompanhamentos encerrados
        </label>
      </div>

      {lista.length === 0 ? (
        pacientes.length === 0 ? (
          <div className="cartao">
            <Vazio>Nenhum cadastro ainda. Comece por "Adicionar paciente".</Vazio>
            <p className="txt-fraco nota">Quer ver como os gráficos ficam antes de digitar dados reais? Crie uma paciente fictícia com 4 meses de registros. Depois é só excluir.</p>
            <div>
              <button type="button" className="botao-secundario" onClick={async () => ir(`/paciente/${await criarPacienteExemplo(cofre, hoje)}/ciclo`)}>
                Criar paciente de exemplo
              </button>
            </div>
          </div>
        ) : (
          <Vazio>Ninguém encontrado com esse filtro.</Vazio>
        )
      ) : (
        <ul className="lista-pacientes">
          {lista.map(({ id, dados: p }) => {
            const estado = p.acompanharCiclo ? estadoAtual(menstruacoes.filter((m) => m.dados.pacienteId === id).map((m) => m.dados), hoje, p.situacaoReprodutiva) : null
            const ultima = sessoes
              .filter((s) => s.dados.pacienteId === id)
              .map((s) => s.dados.data)
              .sort()
              .at(-1)
            const fixados = alertas.filter((a) => a.dados.pacienteId === id && a.dados.fixado)
            return (
              <li key={id}>
                <button type="button" className="cartao-paciente" onClick={() => ir(`/paciente/${id}`)}>
                  <span className="nome">{nomeExibido(p)}</span>
                  <span className="detalhes">
                    {textosEsperando(cofre, id).length > 0 && <span className="selo selo-pendente">Texto não salvo</span>}
                    {p.status === 'encerrada' && <span className="selo">Encerrada</span>}
                    {estado?.tipo === 'ativo' && (
                      <span className={`selo selo-fase fase-borda-${estado.fase}`}>
                        {estado.hormonal && estado.fase === 'indeterminada' ? `Dia ${estado.dia} do ciclo` : `${ROTULO_FASE[estado.fase]} · dia ${estado.dia}`}
                      </span>
                    )}
                    {fixados.some((a) => a.dados.categoria === 'risco') && <span className="selo selo-risco">Risco</span>}
                    <span className="txt-fraco">{ultima ? `Última sessão ${formatarDia(ultima)}` : 'Sem sessões'}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {!ehDesktop() && !ehInstalado() && (
        <Secao titulo="Usar como app no celular">
          <Instalacao />
        </Secao>
      )}
    </div>
  )
}
