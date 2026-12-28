import type { Parametros } from './tipos'

/**
 * Custo estimado de uma intervenção completa, em horas, para o retorno por hora (pontos de nota ÷ horas).
 *
 * O tempo ideal da matéria no Ciclo é uma COTA de agenda (quanto cabe na semana), não uma medida de quanto é preciso
 * para chegar à meta. Por isso ele não entra no divisor: mudar as horas da semana, o nível automático ou o tamanho do
 * ciclo mexeria no retorno sem que nada do estudo mudasse. O divisor é o que a intervenção custa:
 *   estudo (uma sessão de teoria, `minPorRevisao`) + prática e reavaliação (10 questões inéditas, 15 se o assunto está
 *   crítico, a `minPorInedita` cada, as mesmas do plano de recuperação).
 * É uma estimativa provisória, igual para todos os assuntos do mesmo estado: serve para comparar, não para prometer prazo.
 */
export const INEDITAS_DA_REAVALIACAO = 10
export const INEDITAS_DA_REAVALIACAO_CRITICO = 15
const SESSAO_MINIMA_MIN = 5

export interface CustoDaIntervencao {
  /** Uma sessão de teoria, em horas. */
  estudo: number
  /** As questões inéditas que provam que o ganho veio, em horas. */
  reavaliacao: number
  /** Soma: horas até reavaliar. */
  total: number
}

export function custoDaIntervencao(p: Pick<Parametros, 'minPorRevisao' | 'minPorInedita'>, critico: boolean): CustoDaIntervencao {
  const estudo = Math.max(SESSAO_MINIMA_MIN, p.minPorRevisao || 30) / 60
  const reavaliacao = ((critico ? INEDITAS_DA_REAVALIACAO_CRITICO : INEDITAS_DA_REAVALIACAO) * p.minPorInedita) / 60
  return { estudo, reavaliacao, total: estudo + reavaliacao }
}

/**
 * Um assunto que é 1/REFERENCIA ou mais da matéria custa uma intervenção inteira; os menores custam a parte proporcional.
 * Assim o custo da matéria vale no máximo REFERENCIA intervenções e não depende de como o edital fatia o mesmo conteúdo
 * (5 ou 14 itens com os mesmos pontos dão o mesmo retorno). Piso de 15 min por assunto (passada mínima).
 */
export const REFERENCIA_DE_ASSUNTOS = 5
const PISO_DO_ASSUNTO_H = 15 / 60

export function custoDoAssunto(p: Pick<Parametros, 'minPorRevisao' | 'minPorInedita'>, critico: boolean, parte: number): CustoDaIntervencao {
  const cheio = custoDaIntervencao(p, critico)
  const f = Math.min(1, Math.max(0, parte) * REFERENCIA_DE_ASSUNTOS)
  const total = Math.max(PISO_DO_ASSUNTO_H, cheio.total * f)
  const k = cheio.total > 0 ? total / cheio.total : 0
  return { estudo: cheio.estudo * k, reavaliacao: cheio.reavaliacao * k, total }
}

/** Pontos por hora sem dividir por zero: custo ou ganho nulos dão 0. */
export const retornoPorHora = (ganho: number, horas: number): number => (ganho > 0 && horas > 0 ? ganho / horas : 0)
