import type { CausaErro } from '../tipos'
import type { ContextoExecucao } from './metodos'

/**
 * Evidências do motor de aprendizagem adaptativa. Ficam no PLANO (cada plano tem as suas) e nunca se misturam entre
 * planos ou pessoas sem uma equivalência válida. Todos os campos são opcionais no estado: um backup antigo, sem nenhum
 * deles, continua válido e o app trata o método como "desconhecido" (nada é inferido de "aula" ou "revisão").
 */

/** O problema que a intervenção tenta resolver. `desconhecida` = ainda sem diagnóstico; nunca é suposta. */
export type SinalDoProblema = 'nao-dominado' | 'esquecimento' | 'confusao' | 'interpretacao' | 'desatencao' | 'calculo' | 'aplicacao' | 'chute' | 'tempo' | 'memorizacao' | 'estagnacao' | 'desconhecida' | 'dominado'

export type PapelDaEtapa = 'estudo' | 'pratica' | 'diagnostico' | 'avaliacao' | 'consolidacao'

export interface EtapaDeProtocolo {
  metodoId: string
  papel: PapelDaEtapa
  minutos: number
  /** Questões da etapa (quando é de questões). */
  questoes?: number
}

/** Um protocolo é uma sequência de etapas com uma regra de reavaliação. O resultado é do protocolo inteiro, não de cada etapa. */
export interface Protocolo {
  id: string
  /** Sobe quando as etapas mudam: o histórico guarda a versão que foi executada. */
  versao: number
  nome: string
  objetivo: string
  sinais: SinalDoProblema[]
  etapas: EtapaDeProtocolo[]
  reavaliar: { ineditasMin: number; retencaoDias: number }
  personalizado?: boolean
  arquivado?: boolean
}

export type StatusDaIntervencao = 'planejada' | 'em-andamento' | 'concluida' | 'interrompida' | 'abortada' | 'recusada'

export type EstadoDoResultado = 'pendente' | 'melhorou' | 'inconclusivo' | 'sem-melhora' | 'piorou' | 'meta-atingida' | 'abortado' | 'pendente-retencao'

export interface CandidatoConsiderado {
  protocoloId: string
  /** Por que entrou ou saiu: "bloqueado no seu perfil", "já tentado sem melhora", "não cabe em 15 min"... */
  motivo: string
  descartado: boolean
}

/** Por que o app escolheu o que escolheu: a regra, o que ele viu e o que deixou de fora. */
export interface RegistroDaRecomendacao {
  versaoDaRegra: number
  candidatos: CandidatoConsiderado[]
  dados: string[]
  valorPrevisto?: number
  custoHoras?: number
  confianca: 'provisoria' | 'baixa' | 'media' | 'alta'
}

export interface ResultadoDaIntervencao {
  estado: EstadoDoResultado
  baseline?: { ineditas: number; acertos: number; ate: string }
  pos?: { ineditas: number; acertos: number }
  retencao?: { ineditas: number; acertos: number }
  /** Mudança em pontos percentuais de acerto (NÃO é ponto de nota). null = sem os dois lados. */
  deltaPp: number | null
  minutosAtribuiveis: number
  /** Ganho estimado de nota, em pontos de prova, quando dá para converter. null = não calculado. */
  ganhoEstimado: number | null
  confianca: 'insuficiente' | 'provisoria' | 'limitada' | 'moderada' | 'alta'
  /** Se o acerto do pós se manteve na retenção: 'pendente' = ainda não medida (o resultado é imediato e provisório). */
  sustentacao: 'boa' | 'baixa' | 'pendente'
  /** A tentativa tem os dois lados com inéditas suficientes: só estas entram na comparação entre métodos. */
  valida: boolean
  razao: string
}

export interface Intervencao {
  id: string
  /** Item estável do edital: chave `materiaId|n`, a mesma dos planos de recuperação. */
  chave: string
  materiaId: string
  n: number
  /** 1 na primeira tentativa do assunto, 2 na segunda... Dá o controle de tentativas e o cooldown. */
  tentativa: number
  protocoloPlanejadoId: string | null
  /** O que foi de fato feito. Resultado e eficácia contam para este, nunca para o planejado quando eles diferem. */
  protocoloExecutadoId: string | null
  /** Se o protocolo foi trocado no meio do caminho: o original e por quê. */
  original?: { protocoloId: string | null; justificativa: string }
  sinal: SinalDoProblema
  /** Minutos que o protocolo escolhido prevê (estudo e questões). Ao registrar tanto, a tentativa se encerra sozinha. Ausente = só se encerra à mão. */
  minutosPlanejados?: number
  /** Meta de acerto no dia em que a tentativa começou (o resultado é medido contra ela). */
  meta?: number
  causa: CausaErro | null
  statusDaCausa: 'confirmada' | 'hipotese' | 'desconhecida'
  contexto: ContextoExecucao
  /** Feita junto de outra atividade (caminhar, treinar...): não é estudo concentrado e não se compara a ele. */
  paralelo: boolean
  inicio: string // AAAA-MM-DD
  fim?: string
  status: StatusDaIntervencao
  /** Minutos reais, das sessões ligadas. Nunca duplica minutos do Foco, do Ciclo ou das importações. */
  minutos: number
  sessaoIds: string[]
  fonte: 'recomendacao' | 'manual'
  motivo: string
  recomendacao?: RegistroDaRecomendacao
  resultado?: ResultadoDaIntervencao
  /** Data prevista para medir a retenção. */
  retencaoEm?: string
}

export type PapelDaAvaliacao = 'baseline' | 'pre' | 'pos' | 'retencao'
export type OrigemIneditas = 'confirmada' | 'declarada' | 'desconhecida'

export interface Avaliacao {
  id: string
  /** Tentativa a que pertence. null = baseline avulso (antes de qualquer tentativa). */
  intervencaoId: string | null
  papel: PapelDaAvaliacao
  chave: string
  data: string // AAAA-MM-DD
  /** Linha do Log de onde veio (a avaliação nunca duplica a questão: só aponta para ela). */
  logId?: string
  ineditas: number
  acertos: number
  total: number
  origemIneditas: OrigemIneditas
  banca?: string
  segundosPorQuestao?: number
  chutes?: number
  qualidade: 'boa' | 'limitada' | 'excluida'
  motivoExclusao?: string
  /** 'manual' = a pessoa ligou esta linha à tentativa (vale mesmo no mesmo dia); 'auto' = o app ligou pela data. */
  vinculo?: 'manual' | 'auto'
}
