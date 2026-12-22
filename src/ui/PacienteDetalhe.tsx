// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useRef } from 'react'
import { estadoAtual, ROTULO_FASE } from '../domain/ciclo'
import { hojeLocal } from '../domain/datas'
import { ROTULO_SITUACAO } from '../domain/tipos'
import { useCofre, useRegistros, useVersaoCofre } from './contexto'
import { nomeExibido } from './Pacientes'
import { ir, useRota } from './rotas'
import { Resumo } from './abas/Resumo'
import { Sessoes } from './abas/Sessoes'
import { CicloHumor } from './abas/CicloHumor'
import { Ficha } from './abas/Ficha'
import { AbaPagamentos } from './financeiro/AbaPagamentos'
import { Importar } from './importar/Importar'
import { Encaminhar } from './exportar/Encaminhar'
import { Escalas } from './escalas/Escalas'
import { useChipAtivoVisivel } from './chipAtivo'
import { irComAviso, irSemAviso } from './textoNaoSalvo'
import { useMidia } from './midia'
import { ParaEstaSessao } from './abas/ParaEstaSessao'
import { MedicacoesEmUso } from './abas/Resumo'

const ABAS = [
  { id: 'resumo', rotulo: 'Resumo' },
  { id: 'sessoes', rotulo: 'Sessões' },
  { id: 'ciclo', rotulo: 'Ciclo e humor', curto: 'Ciclo' },
  { id: 'pagamentos', rotulo: 'Pagamentos', curto: 'R$' },
  { id: 'ficha', rotulo: 'Ficha' },
] as const

export function PacienteDetalhe({ id, aba = 'resumo' }: { id: string; aba?: string }) {
  const cofre = useCofre()
  useVersaoCofre()
  const { params } = useRota()
  // Escalas é uma visão dentro de Ciclo e humor (chip), não uma aba própria.
  const abaDoTopo = aba === 'escalas' ? 'ciclo' : aba
  const raiz = useRef<HTMLDivElement>(null)
  const refSubabas = useChipAtivoVisivel<HTMLDivElement>(aba)
  const refAbas = useChipAtivoVisivel<HTMLElement>(abaDoTopo)
  const largo = useMidia('(min-width: 1800px)')
  const item = cofre.obter(id, 'paciente')
  const alergias = useRegistros('alergia', id)
  const alertas = useRegistros('alerta', id)
  const menstruacoes = useRegistros('menstruacao', id)

  if (!item) {
    return (
      <p className="aviso">
        Cadastro não encontrado. <button className="botao-link" onClick={() => ir('/')}>Voltar à lista</button>
      </p>
    )
  }
  const p = item.dados
  const estado = p.acompanharCiclo ? estadoAtual(menstruacoes.map((m) => m.dados), hojeLocal(), p.situacaoReprodutiva) : null
  // `t` muda a cada pedido da barra de ações. A aba que já está aberta reage ao pedido sem ser montada de novo,
  // para não apagar um texto que a profissional esteja escrevendo.
  const pedido = params.get('t') ?? 'inicial'

  // Texto digitado e ainda não salvo nesta tela: some se a aba mudar, então pergunta antes.
  const irSeguro = (caminho: string, abaAlvo: string) => {
    if (abaAlvo !== aba) irComAviso(caminho, raiz.current)
    else irSemAviso(caminho)
  }

  return (
    <div ref={raiz}>
      <div className="linha-voltar">
        <button type="button" className="botao-link" onClick={() => irSeguro('/', '')}>
          ← Pacientes
        </button>
        <button type="button" className="botao-link" onClick={() => irSeguro(`/paciente/${id}/encaminhar`, 'encaminhar')}>
          Encaminhar ou exportar
        </button>
      </div>
      <header className="cabecalho-paciente">
        <h1>
          {nomeExibido(p)} {p.pronomes && <span className="txt-fraco">({p.pronomes})</span>}
        </h1>
        {p.nomeSocial && <div className="txt-fraco">Nome civil: {p.nome}</div>}
        <div className="selos">
          {p.status === 'encerrada' && <span className="selo">Encerrada</span>}
          {estado?.tipo === 'ativo' && (
            <span className={`selo selo-fase fase-borda-${estado.fase}`}>
              {estado.hormonal && estado.fase === 'indeterminada' ? `Dia ${estado.dia} do ciclo` : `${ROTULO_FASE[estado.fase]} · dia ${estado.dia}`}
            </span>
          )}
          {p.acompanharCiclo && p.situacaoReprodutiva !== 'ciclando' && <span className="selo">{ROTULO_SITUACAO[p.situacaoReprodutiva]}</span>}
          {alergias.map((a) => (
            <span key={a.id} className="selo selo-alergia">
              {a.dados.gravidade ? `Alergia ${a.dados.gravidade}: ` : 'Alergia: '}
              {a.dados.substancia}
            </span>
          ))}
        </div>
        {alertas
          .filter((a) => a.dados.fixado)
          .map((a) => (
            <div key={a.id} className={`alerta-fixado alerta-${a.dados.categoria}`}>
              {a.dados.categoria === 'risco' && <strong className="alerta-rotulo">Risco: </strong>}
              {a.dados.texto}
            </div>
          ))}
      </header>

      <nav className="acoes-paciente" aria-label="Registrar">
        <button type="button" className="botao" aria-label="Nova sessão" onClick={() => irSeguro(`/paciente/${id}/sessoes?nova=1&t=${Date.now()}`, 'sessoes')}>
          <span className="acao-longa">Nova sessão</span>
          <span className="acao-curta">Sessão</span>
        </button>
        <button type="button" className="botao-secundario" aria-label="Registrar dia" onClick={() => irSeguro(`/paciente/${id}/ciclo?registrar=dia&t=${Date.now()}`, 'ciclo')}>
          <span className="acao-longa">Registrar dia</span>
          <span className="acao-curta">Dia</span>
        </button>
        {p.acompanharCiclo && (
          <button type="button" className="botao-secundario" onClick={() => irSeguro(`/paciente/${id}/ciclo?foco=menstruacao&t=${Date.now()}`, 'ciclo')}>
            Menstruação
          </button>
        )}
      </nav>

      <nav ref={refAbas} className="abas" aria-label="Seções do prontuário">
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-current={abaDoTopo === a.id ? 'page' : undefined}
            className={abaDoTopo === a.id ? 'aba ativa' : 'aba'}
            onClick={() => irSeguro(`/paciente/${id}/${a.id}`, a.id)}
          >
            <span className="rotulo-longo">{a.rotulo}</span>
            <span className="rotulo-curto">
              {'curto' in a ? a.curto : a.rotulo}
              {/* "R$" sozinho não diz a seção: o leitor de tela ouve "R$ Pagamentos" (o nome contém o texto visível). */}
              {'curto' in a && a.curto.length < 3 && <span className="so-leitor"> {a.rotulo}</span>}
            </span>
          </button>
        ))}
      </nav>

      {abaDoTopo === 'ciclo' && (
        <div ref={refSubabas} className="seletor-visoes subabas" role="group" aria-label="Ciclo e humor">
          <button type="button" className="visao-botao" aria-pressed={aba === 'ciclo'} onClick={() => irSeguro(`/paciente/${id}/ciclo`, 'ciclo')}>
            Diário e gráficos
          </button>
          <button type="button" className="visao-botao" aria-pressed={aba === 'escalas'} onClick={() => irSeguro(`/paciente/${id}/escalas`, 'escalas')}>
            Escalas (PHQ-9, GAD-7)
          </button>
        </div>
      )}

      <div className="paciente-corpo">
        <div className="paciente-principal">
          {aba === 'resumo' && <Resumo pacienteId={id} paciente={p} />}
          {aba === 'sessoes' && <Sessoes pedido={pedido} pacienteId={id} paciente={p} abrirNova={params.get('nova') === '1'} />}
          {aba === 'ciclo' && (
            <CicloHumor
              pedido={pedido}
              pacienteId={id}
              paciente={p}
              abrirRegistro={params.get('registrar') === 'dia'}
              foco={params.get('foco')}
              desde={params.get('desde')}
            />
          )}
          {aba === 'escalas' && <Escalas pacienteId={id} paciente={p} />}
          {aba === 'ficha' && <Ficha pacienteId={id} paciente={p} />}
          {aba === 'pagamentos' && <AbaPagamentos pacienteId={id} paciente={p} />}
          {aba === 'importar' && <Importar key={pedido} pacienteId={id} />}
          {aba === 'encaminhar' && <Encaminhar pacienteId={id} paciente={p} />}
        </div>
        {/* A partir de 1800 px: resumo clínico fixo ao lado das outras abas (o CSS esconde abaixo disso). */}
        {aba !== 'resumo' && largo && (
          <aside className="coluna-resumo" aria-label="Resumo clínico">
            <ParaEstaSessao pacienteId={id} />
            <MedicacoesEmUso pacienteId={id} />
          </aside>
        )}
      </div>
    </div>
  )
}
