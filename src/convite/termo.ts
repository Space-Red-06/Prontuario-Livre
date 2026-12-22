// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import { PRAZO_GUARDA } from '../domain/guarda'
import { MODULOS, type Modulo } from './tipos'

/**
 * Termo de consentimento do diário, mostrado no app da paciente. A versão e a hora do aceite chegam ao
 * prontuário. Mudou o texto de forma relevante: suba a versão e diga em MUDANCAS o que mudou.
 */
export const VERSAO_TERMO = 3

/** O que mudou em cada versão, para quem aceitou uma anterior (LGPD, art. 8º, § 6º). */
const MUDANCAS: Record<number, string> = {
  3: `O que chega ao prontuário agora fica guardado por ${PRAZO_GUARDA}. O termo que você aceitou dizia pelo menos 5 anos.`,
}

export function mudancasDoTermo(versaoAceita: number): string[] {
  return Object.entries(MUDANCAS).filter(([v]) => Number(v) > versaoAceita).map(([, texto]) => texto)
}

export interface SecaoTermo {
  titulo: string
  paragrafos: string[]
}

export function dadosCompartilhados(modulos: Modulo[]): string[] {
  const itens = ['Humor do dia: tristeza, euforia, irritação e ansiedade, de nada a forte (nada, leve, médio, forte)']
  if (modulos.includes('sono')) itens.push('Horas de sono e, se você quiser, os horários de deitar e levantar')
  if (modulos.includes('menstruacao')) itens.push('Dias de menstruação e a intensidade do fluxo')
  if (modulos.includes('sintomas')) itens.push('Sintomas que costumam variar com o ciclo, como cansaço, apetite e concentração')
  if (modulos.includes('medicacao')) itens.push('Se tomou a medicação do dia')
  if (modulos.includes('substancias')) itens.push('Se usou álcool ou outras drogas no dia')
  itens.push('O que você escrever no campo de nota, se escrever')
  return itens
}

export function rotulosModulos(modulos: Modulo[]): string[] {
  return ['Humor', ...MODULOS.filter((m) => modulos.includes(m.id)).map((m) => m.rotulo)]
}

/** Texto do termo. `profissional` é o nome que a psicóloga pôs no convite (ou uma forma genérica). */
export function textoTermo(profissional: string | undefined, modulos: Modulo[]): SecaoTermo[] {
  const quem = profissional?.trim() || 'o profissional que acompanha você'
  return [
    {
      titulo: 'Para que serve',
      paragrafos: [
        `Este diário serve para o seu acompanhamento psicológico com ${quem}. Registrar todo dia ajuda a perceber padrões de humor, sono e ciclo que a memória da sessão não pega.`,
        'O diário não faz diagnóstico. O que ele mostra é discutido com você nas sessões.',
      ],
    },
    {
      titulo: 'O que é compartilhado',
      paragrafos: dadosCompartilhados(modulos),
    },
    {
      titulo: 'Quem lê e como é guardado',
      paragrafos: [
        `Só ${quem} consegue ler. Cada registro sai do seu celular cifrado, e o servidor que leva os dados até o prontuário não consegue abrir nada. Esse servidor é da Cloudflare e pode ficar fora do Brasil.`,
        'Seus registros também ficam guardados neste celular, cifrados. Se você criar um PIN, quem pegar o seu celular por pouco tempo não abre o diário. O PIN não segura alguém que fique muito tempo com o celular e saiba atacar o aparelho: por isso, use também o bloqueio de tela do celular.',
        `O que chega ao prontuário passa a fazer parte dele e fica guardado, com sigilo, por ${PRAZO_GUARDA}.`,
      ],
    },
    {
      titulo: 'Seus direitos',
      paragrafos: [
        'Você pode ver e exportar tudo o que registrou, aqui no app, quando quiser.',
        'Você pode parar a qualquer momento, pelo botão "Sair do diário". O envio para na hora. O que já chegou ao prontuário continua lá, pelas regras de guarda, e você pode pedir para ver ou corrigir.',
        'Preencher é voluntário. Deixe em branco o que não quiser contar.',
      ],
    },
    {
      titulo: 'Em caso de crise',
      paragrafos: [
        'O diário não é lido na hora e não serve para emergências. Se você estiver em risco, ligue para o CVV (188, de graça, 24 horas), para o SAMU (192) ou procure um pronto-socorro.',
      ],
    },
  ]
}
