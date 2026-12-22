// SPDX-FileCopyrightText: 2026 Space-Red-06 e colaboradores
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Agendamento, ConfigAgenda, SerieAgenda } from './agenda'
import type { Modulo, Sangramento, SintomaCiclo } from '../convite/tipos'
import type { DiaISO } from './datas'

export type Nivel = 0 | 1 | 2 | 3

export type SituacaoReprodutiva =
  | 'ciclando'
  | 'contracepcao-hormonal'
  | 'gestante'
  | 'pos-parto'
  | 'perimenopausa'
  | 'menopausa'
  | 'nao-se-aplica'

/** Resposta à pergunta "Menstrua atualmente?". Nunca se deduz do gênero. Ausente em cadastros antigos. */
export type Menstrua = 'sim' | 'nao' | 'nao-informado'

export interface Paciente {
  tipo: 'paciente'
  nome: string
  nomeSocial?: string
  /** Texto livre com sugestões na interface; opcional. */
  genero?: string
  pronomes?: string
  menstrua?: Menstrua
  nascimento?: DiaISO
  contato?: string
  /** Número usado no lembrete pela agenda (só dígitos, com 55). Sem ele, a agenda tenta ler o contato. */
  whatsapp?: string
  contatoEmergencia?: string
  demanda?: string
  objetivos?: string
  acompanharCiclo: boolean
  situacaoReprodutiva: SituacaoReprodutiva
  situacaoDesde?: DiaISO
  /** Histórico de transtorno bipolar, mania/hipomania ou psicose pós-parto (usado nos alertas de medicação e fase reprodutiva). Ausente = não informado. */
  historicoHumorElevado?: boolean
  status: 'ativa' | 'encerrada'
  encerramento?: { data: DiaISO; motivo: string; encaminhamento?: string }
  /** Combinado de pagamento; ausente = ainda não configurado. */
  cobranca?: Cobranca
}

export type FormaPagamento = 'pix' | 'dinheiro' | 'cartao' | 'transferencia' | 'outro'

/**
 * Como as sessões desta paciente são pagas, por padrão. Cada sessão guarda o próprio pagamento;
 * isto só preenche o formulário de sessão nova.
 * - avulso: cada sessão é paga (ou fica pendente) por si; `pagaNaSessao` já marca como paga no fim da sessão.
 * - pacote: as sessões consomem um pacote pré-pago; sem saldo, ficam como não pagas.
 * - sem-cobranca: atendimento gratuito ou social.
 */
export interface Cobranca {
  modo: 'avulso' | 'pacote' | 'sem-cobranca'
  pagaNaSessao: boolean
  valorSessaoCentavos?: number
  formaPadrao?: FormaPagamento
  /** CPF da paciente (beneficiária no recibo do Receita Saúde). */
  cpf?: string
  /** Quem paga, quando não é a própria paciente. */
  pagadorNome?: string
  pagadorCpf?: string
}

export interface Medicacao {
  tipo: 'medicacao'
  pacienteId: string
  nome: string
  dose: string
  frequencia?: string
  prescritor?: string
  inicio?: DiaISO
  fim?: DiaISO
  observacao?: string
}

export interface Alergia {
  tipo: 'alergia'
  pacienteId: string
  substancia: string
  reacao?: string
  gravidade?: 'leve' | 'moderada' | 'grave'
}

export interface Alerta {
  tipo: 'alerta'
  pacienteId: string
  texto: string
  categoria: 'risco' | 'clinico' | 'administrativo'
  fixado: boolean
}

export type NivelRisco = 'nao-avaliado' | 'ausente' | 'baixo' | 'moderado' | 'alto'

export interface Sessao {
  tipo: 'sessao'
  pacienteId: string
  data: DiaISO
  duracaoMin?: number
  modalidade: 'presencial' | 'online'
  resumo: string
  intervencoes?: string
  plano?: string
  risco: NivelRisco
  /** Ausente nas sessões antigas ou importadas: pagamento não informado. */
  pagamento?: PagamentoSessao
  /** Nome do arquivo de onde a anotação foi importada (papel fotografado, Word, PDF). */
  importadoDe?: string
}

/**
 * Pagamento de uma sessão.
 * - avulso: paga quando `pagoEm` existe; sem ele, está pendente.
 * - pacote: consome um crédito do pacote mais antigo com saldo que já valia na data; sem saldo, está pendente
 *   pelo `valorCentavos` (preço da sessão avulsa).
 * - sem-cobranca: não entra em nenhum total.
 */
export interface PagamentoSessao {
  modo: 'avulso' | 'pacote' | 'sem-cobranca'
  valorCentavos?: number
  pagoEm?: DiaISO
  forma?: FormaPagamento
  /** Recibo já emitido no Receita Saúde. */
  recibo?: boolean
}

/** Pacote de sessões pagas adiantado. */
export interface Pacote {
  tipo: 'pacote'
  pacienteId: string
  sessoes: number
  valorCentavos?: number
  /** Ausente = pacote combinado, ainda não pago. */
  pagoEm?: DiaISO
  /** Primeira data de sessão que o pacote cobre. */
  inicio: DiaISO
  forma?: FormaPagamento
  recibo?: boolean
  observacao?: string
}

/**
 * Fechamento de um mês (AAAA-MM) ou de um ano (AAAA): fotografia dos totais no dia em que foi fechado.
 * O id é `fechamento:<periodo>`, para dois aparelhos fecharem o mesmo período sem duplicar.
 */
export interface Fechamento {
  tipo: 'fechamento'
  periodo: string
  fechadoEm: DiaISO
  recebidoCentavos: number
  pendenteCentavos: number
  sessoes: number
  observacao?: string
}

/** Dados do próprio profissional, usados nos relatórios e encaminhamentos. Registro único, id `profissional`. */
export interface Profissional {
  tipo: 'profissional'
  nome: string
  crp?: string
  contato?: string
  cidade?: string
  /** CPF do profissional (arquivo do Receita Saúde e recibos). */
  cpf?: string
  /** "Psicóloga" ou "Psicólogo", no carimbo dos documentos. */
  titulo?: string
}

/**
 * Cópia de documento entregue a alguém (encaminhamento, relatório), como pede a Res. CFP 01/2009, art. 2º, V:
 * data, finalidade e destinatário. O texto fica como foi emitido.
 */
export interface DocumentoEmitido {
  tipo: 'documento'
  pacienteId: string
  data: DiaISO
  titulo: string
  finalidade: string
  destinatario: string
  texto: string
  modelo?: 'declaracao' | 'relatorio' | 'contrato' | 'termo' | 'encaminhamento' | 'outro'
  /** Aceite do contrato ou do termo. */
  aceiteEm?: DiaISO
  /** Protocolo de entrega (Res. CFP 06/2019, art. 16). */
  entregueEm?: DiaISO
}

/** Anotações que não entram no prontuário entregue à paciente (registro documental restrito). */
export interface RegistroRestrito {
  tipo: 'restrito'
  pacienteId: string
  data: DiaISO
  texto: string
}

export interface Menstruacao {
  tipo: 'menstruacao'
  pacienteId: string
  inicio: DiaISO
  fim?: DiaISO
  fluxo?: 'leve' | 'moderado' | 'intenso'
  fonte: 'sessao' | 'diario' | 'importado'
  /** Calculada dos dias de sangramento do diário da paciente (recalculada a cada importação; não editar à mão). */
  derivadaDoDiario?: true
}

export interface RegistroDiario {
  tipo: 'diario'
  pacienteId: string
  data: DiaISO
  elevado?: Nivel
  deprimido?: Nivel
  irritavel?: Nivel
  ansioso?: Nivel
  energia?: Nivel
  horasSono?: number
  deitar?: string
  levantar?: string
  adesao?: 'total' | 'parcial' | 'nenhuma'
  alcool?: boolean
  drogas?: boolean
  nota?: string
  fonte: 'paciente' | 'retrospectivo'
  /** Sangramento do dia, vindo do diário da paciente. As menstruações derivadas saem daqui. */
  sangramento?: Sangramento
  /** Sintomas do ciclo (itens a partir do DSM-5 para TDPM), vindos do diário da paciente. */
  sintomas?: Partial<Record<SintomaCiclo, Nivel>>
  /** Presente quando o dia veio do app da paciente: de qual convite, a versão e quando ela preencheu. */
  origem?: { convite: string; hlc: string; preenchidoEm: string }
}

/**
 * Convite do diário da paciente (docs/DIARIO.md). Guarda o segredo da caixa e a chave privada que
 * decifra o que a paciente envia; por estar no cofre, todos os aparelhos pareados conseguem receber.
 */
export interface Convite {
  tipo: 'convite'
  pacienteId: string
  /** Segredo do link (16 bytes, base64url): gera o id da caixa e o token de escrita. */
  segredo: string
  /** Token de leitura da caixa, que só a psicóloga tem. */
  leitura: string
  /** Token de leitura anterior, enquanto o relay não confirma a troca (sync/trocaDeChave.ts). */
  leituraAnterior?: string
  chavePrivada: JsonWebKey
  chavePublica: string
  relay: string
  /** Endereço do app da paciente usado no link. */
  enderecoDiario: string
  modulos: Modulo[]
  nomeProfissional?: string
  /** Confirmação da psicóloga: paciente maior de idade, ou responsável autorizou (LGPD art. 14). */
  autorizacao: 'maior' | 'responsavel'
  criadoEm: string
  status: 'ativo' | 'encerrado'
  encerradoEm?: string
  /** Aceite do termo no aparelho da paciente. */
  consentimento?: { versao: number; aceitoEm: string }
  /** A paciente saiu do diário pelo próprio app. */
  saidaEm?: string
  /** Ids aleatórios dos celulares que já enviaram por este convite. Mais de um pode ser link vazado. */
  aparelhos?: string[]
}

/** Uma aplicação de escala de rastreio (PHQ-9 ou GAD-7). A pontuação não é gravada: sai de `respostas`. */
export interface AplicacaoEscala {
  tipo: 'escala'
  pacienteId: string
  escala: 'phq9' | 'gad7'
  data: DiaISO
  /** Uma resposta por item, de 0 (nenhuma vez) a 3 (quase todos os dias). */
  respostas: Nivel[]
  /** Pergunta final de dificuldade funcional (não entra na soma). */
  dificuldade?: Nivel
  modo: 'sessao' | 'autopreenchida'
  observacao?: string
  /** Alerta de risco criado a partir desta aplicação (item 9 do PHQ-9 acima de 0). */
  alertaId?: string
}

export type Registro =
  | Paciente
  | Medicacao
  | Alergia
  | Alerta
  | Sessao
  | RegistroRestrito
  | Menstruacao
  | RegistroDiario
  | SerieAgenda
  | Agendamento
  | ConfigAgenda
  | Pacote
  | Fechamento
  | AplicacaoEscala
  | Profissional
  | DocumentoEmitido
  | Convite

export type TipoRegistro = Registro['tipo']

export type RegistroDoTipo<T extends TipoRegistro> = Extract<Registro, { tipo: T }>

/** Tipos de registro que pertencem a uma paciente (têm `pacienteId`). */
export const TIPOS_DA_PACIENTE = ['medicacao', 'alergia', 'alerta', 'sessao', 'restrito', 'menstruacao', 'diario', 'pacote', 'documento', 'serie-agenda', 'agendamento', 'escala', 'convite'] as const satisfies readonly TipoRegistro[]

export const ID_PROFISSIONAL = 'profissional'

export const ROTULO_SITUACAO: Record<SituacaoReprodutiva, string> = {
  ciclando: 'Ciclando naturalmente',
  'contracepcao-hormonal': 'Contracepção hormonal',
  gestante: 'Gestante',
  'pos-parto': 'Pós-parto',
  perimenopausa: 'Perimenopausa',
  menopausa: 'Menopausa',
  'nao-se-aplica': 'Não se aplica',
}
