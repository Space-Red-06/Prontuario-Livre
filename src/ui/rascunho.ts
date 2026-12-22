// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Cofre } from '../cofre/cofre'
import { useCofre } from './contexto'

const ESPERA_MS = 800

/** Nome e endereço da tela de cada formulário que guarda rascunho. Sem paciente, `p` vem vazio. */
const LUGARES = {
  cadastro: { rotulo: 'Cadastro de paciente', caminho: () => '/' },
  sessao: { rotulo: 'Sessão', caminho: (p: string) => `/paciente/${p}/sessoes` },
  restrito: { rotulo: 'Registro restrito', caminho: (p: string) => `/paciente/${p}/sessoes` },
  dia: { rotulo: 'Registro do dia', caminho: (p: string) => `/paciente/${p}/ciclo` },
  menstruacao: { rotulo: 'Menstruação', caminho: (p: string) => `/paciente/${p}/ciclo` },
  convite: { rotulo: 'Convite do diário', caminho: (p: string) => `/paciente/${p}/ciclo` },
  escala: { rotulo: 'Escala', caminho: (p: string) => `/paciente/${p}/escalas` },
  combinado: { rotulo: 'Combinado de pagamento', caminho: (p: string) => `/paciente/${p}/pagamentos` },
  pacote: { rotulo: 'Pacote', caminho: (p: string) => `/paciente/${p}/pagamentos` },
  ficha: { rotulo: 'Ficha', caminho: (p: string) => `/paciente/${p}/ficha` },
  medicacao: { rotulo: 'Medicação', caminho: (p: string) => `/paciente/${p}/ficha` },
  dose: { rotulo: 'Ajuste de dose', caminho: (p: string) => `/paciente/${p}/ficha` },
  alergia: { rotulo: 'Alergia', caminho: (p: string) => `/paciente/${p}/ficha` },
  observacao: { rotulo: 'Observação', caminho: (p: string) => `/paciente/${p}/ficha` },
  encerramento: { rotulo: 'Encerramento', caminho: (p: string) => `/paciente/${p}/ficha` },
  documento: { rotulo: 'Documento', caminho: (p: string) => `/paciente/${p}/ficha` },
  encaminhar: { rotulo: 'Encaminhar ou exportar', caminho: (p: string) => `/paciente/${p}/encaminhar` },
  importar: { rotulo: 'Importação', caminho: (p: string) => (p ? `/paciente/${p}/importar` : '/importar') },
  agendar: { rotulo: 'Agendamento', caminho: (p: string) => (p ? `/paciente/${p}/sessoes` : '/agenda') },
  ocorrencia: { rotulo: 'Agenda', caminho: (p: string) => `/paciente/${p}/sessoes` },
  lembretes: { rotulo: 'Lembretes e cobrança', caminho: () => '/agenda' },
  'seus-dados': { rotulo: 'Seus dados', caminho: () => '/financeiro' },
}

type Tipo = keyof typeof LUGARES
/** `tipo|paciente|detalhe`. O id da paciente vai na chave para apagar os rascunhos junto com ela. */
export type ChaveRascunho = `${Tipo}|${string}|${string}`

export const chaveRascunho = (tipo: Tipo, pacienteId = '', detalhe = ''): ChaveRascunho => `${tipo}|${pacienteId}|${detalhe}`

/** Detalhe do primeiro rascunho desse tipo, para a tela abrir de novo o formulário certo. */
export function detalheComRascunho(cofre: Cofre, tipo: Tipo, pacienteId = ''): string | undefined {
  const inicio = `${tipo}|${pacienteId}|`
  return cofre.chavesDeRascunho().find((c) => c.startsWith(inicio))?.slice(inicio.length)
}

/** Telas com texto esperando para ser salvo, sem repetir a mesma. Id vazio: o que não é de paciente nenhuma. */
export function textosEsperando(cofre: Cofre, pacienteId: string): { rotulo: string; caminho: string }[] {
  const partes = cofre.chavesDeRascunho().map((c) => c.split('|'))
  const tipos = new Set(partes.filter(([tipo, p]) => p === pacienteId && tipo in LUGARES).map(([tipo]) => tipo as Tipo))
  return [...tipos].map((t) => ({ rotulo: LUGARES[t].rotulo, caminho: LUGARES[t].caminho(pacienteId) }))
}

/** Envio em andamento: salvar pode montar o formulário de novo antes de o rascunho ser apagado. */
const enviando = new Set<string>()
/** O que cada formulário aberto tem sem salvar: quem é montado de novo com a mesma chave continua daqui. */
const abertos = new Map<string, Aberto>()
interface Aberto {
  ler: (() => unknown) | null
  /** Sair da tela guarda o texto em vez de apagar (ver guardarAbertos). */
  manter: boolean
  recuperado: boolean
}

/** Antes de sair sem perguntar: o que está escrito fica no rascunho em vez de ser apagado. Devolve se havia algo. */
export function guardarAbertos(): boolean {
  const comTexto = [...abertos.values()].filter((a) => (a.ler ? a.ler() !== null : a.recuperado))
  for (const a of comTexto) a.manter = true
  return comTexto.length > 0
}

/**
 * Guarda no cofre, cifrado, o que está escrito e ainda não foi salvo. Volta quando o app tranca sozinho no
 * meio do texto ou é fechado pelo sistema em segundo plano. Sair da tela com o cofre aberto (salvar, cancelar
 * ou confirmar que quer sair) apaga, menos quando quem navega chama `guardarAbertos`. Formulários usam `Formulario`, que faz isso com todos os campos.
 */
export function useRascunho<T>(chave: ChaveRascunho) {
  const cofre = useCofre()
  const [recuperado] = useState(() => (enviando.has(chave) ? undefined : ((abertos.get(chave)?.ler?.() as T | null | undefined) ?? cofre.rascunho<T>(chave))))
  const eu = useRef<Aberto & { ler: (() => T | null) | null }>({ ler: null, manter: false, recuperado: recuperado !== undefined })
  const falta = useRef(false)
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined)

  const gravar = useCallback(() => {
    clearTimeout(relogio.current)
    if (!falta.current) return
    falta.current = false
    void cofre.guardarRascunho(chave, eu.current.ler?.() ?? null).catch(() => undefined)
  }, [cofre, chave])

  /** `ler` roda só na hora de gravar. null = nada a guardar. */
  const anotar = useCallback(
    (ler: () => T | null) => {
      eu.current.ler = ler
      eu.current.manter = false
      falta.current = true
      clearTimeout(relogio.current)
      relogio.current = setTimeout(gravar, ESPERA_MS)
    },
    [gravar],
  )

  const descartar = useCallback(() => {
    eu.current.ler = null
    eu.current.recuperado = false
    falta.current = true
    gravar()
  }, [gravar])

  /** Roda um envio; o rascunho só some se `enviar` devolver true. */
  const aoSalvar = useCallback(
    async (enviar: () => Promise<boolean>) => {
      enviando.add(chave)
      try {
        const salvou = await enviar()
        if (salvou) descartar()
        return salvou
      } finally {
        enviando.delete(chave)
      }
    },
    [chave, descartar],
  )

  useEffect(() => {
    const este = eu.current
    abertos.set(chave, este)
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') gravar()
    }
    document.addEventListener('visibilitychange', aoEsconder)
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder)
      const guardar = cofre.fechado || este.manter
      if (guardar) gravar()
      if (abertos.get(chave) === este) abertos.delete(chave)
      if (guardar) return
      // Um instante depois: o mesmo formulário pode ter sido refeito, e o app pode ter trancado nesse meio tempo.
      setTimeout(() => {
        if (!abertos.has(chave) && !cofre.fechado) descartar()
      }, 0)
    }
  }, [cofre, chave, gravar, descartar])

  return { recuperado, anotar, descartar, aoSalvar }
}

/** useState que sobrevive ao bloqueio (ver useRascunho). O terceiro valor diz se veio de um rascunho. */
export function useEstadoComRascunho<T>(chave: ChaveRascunho, inicial: () => T): [T, (novo: T) => void, boolean] {
  const { recuperado, anotar } = useRascunho<T>(chave)
  const [valor, setValor] = useState<T>(() => recuperado ?? inicial())
  const mudar = (novo: T) => {
    setValor(novo)
    anotar(() => (novo === '' ? null : novo))
  }
  return [valor, mudar, recuperado !== undefined]
}
