import { resolvedorDeEquivalencias } from './equivalencia'
import type { EstadoApp } from './tipos'

/**
 * Ganho provável da intervenção (auditoria de regressão, P0 "retorno por hora").
 *
 * Três números diferentes, que não se misturam:
 *  - ganho POTENCIAL: quanto a nota sobe se o assunto (ou a matéria) chegar à meta de acerto (`ganho`);
 *  - ganho PROVÁVEL: parte do potencial que uma intervenção costuma fechar (potencial × taxa de captura);
 *  - horas até reavaliar: o custo da intervenção (custoIntervencao.ts).
 * A prioridade por hora continua sendo potencial ÷ horas. A taxa de captura é a mesma para todos os assuntos, então
 * multiplicá-la não reordena nada; ela serve para dizer o que esperar, não para escolher. Usá-la na ordem seria contar
 * o mesmo sinal duas vezes.
 *
 * Calibração: cada plano de recuperação fechado é uma medida. Acerto antes do plano (Log do assunto antes de `desde`),
 * acerto na reavaliação e meta dão a fração da distância até a meta que a intervenção fechou:
 *   captura = (acerto depois − acerto antes) ÷ (meta − acerto antes), entre 0 e 1.
 * Com pelo menos MIN_RESULTADOS medidas, a taxa central é a mediana e a faixa vai do primeiro ao terceiro quartil.
 * Com menos, vale uma faixa PROVISÓRIA fixa (25% a 75%, central 50%): é um ponto de partida declarado, não um dado.
 * É associação, não causa: o assunto pode ter melhorado por outros motivos, e planos nascem de resultados ruins
 * (regressão à média puxa a taxa para cima).
 */

export const MIN_RESULTADOS = 3
/** Questões mínimas do assunto antes do plano e na reavaliação para o resultado virar medida. */
export const MIN_QUESTOES_MEDIDA = 5
export const CAPTURA_PROVISORIA = { central: 0.5, min: 0.25, max: 0.75 } as const

export interface CapturaDaIntervencao {
  /** Fração do ganho potencial que a intervenção costuma fechar. */
  central: number
  min: number
  max: number
  origem: 'provisoria' | 'observada'
  /** Planos fechados que entraram na calibração (0 quando provisória). */
  amostra: number
}

export interface GanhoProvavel {
  valor: number
  min: number
  max: number
}

const quantil = (ordenados: number[], q: number): number => {
  if (ordenados.length === 1) return ordenados[0]
  const pos = (ordenados.length - 1) * q
  const i = Math.floor(pos)
  const f = pos - i
  return ordenados[i] + (ordenados[Math.min(ordenados.length - 1, i + 1)] - ordenados[i]) * f
}

export function capturasObservadas(e: Pick<EstadoApp, 'resultadosRecuperacao' | 'log' | 'editalItens' | 'equivalencias' | 'materias'>): number[] {
  const resultados = e.resultadosRecuperacao ?? []
  if (!resultados.length) return []
  const resolver = resolvedorDeEquivalencias(e)
  const out: number[] = []
  for (const r of resultados) {
    if (r.acerto === null || r.feitas < MIN_QUESTOES_MEDIDA) continue
    const n = Number(r.chave.split('|')[1])
    if (!Number.isFinite(n)) continue
    let q = 0
    let ac = 0
    for (const l of e.log) {
      if (l.materiaId !== r.materiaId || l.data >= r.desde || resolver(l.materiaId, l.topico).item?.n !== n) continue
      q += l.resolvidas
      ac += Math.min(l.acertos, l.resolvidas)
    }
    if (q < MIN_QUESTOES_MEDIDA) continue
    const antes = ac / q
    if (antes >= r.meta) continue // já estava na meta: não há distância para medir
    out.push(Math.min(1, Math.max(0, (r.acerto - antes) / (r.meta - antes))))
  }
  return out
}

export function capturaDaIntervencao(e: Pick<EstadoApp, 'resultadosRecuperacao' | 'log' | 'editalItens' | 'equivalencias' | 'materias'>): CapturaDaIntervencao {
  const medidas = capturasObservadas(e).sort((a, b) => a - b)
  if (medidas.length < MIN_RESULTADOS) return { ...CAPTURA_PROVISORIA, origem: 'provisoria', amostra: 0 }
  return { central: quantil(medidas, 0.5), min: quantil(medidas, 0.25), max: quantil(medidas, 0.75), origem: 'observada', amostra: medidas.length }
}

/** Ganho provável a partir do potencial. Ganho nulo ou negativo dá zero. */
export function ganhoProvavel(ganhoPotencial: number, c: CapturaDaIntervencao): GanhoProvavel {
  const g = Math.max(0, ganhoPotencial)
  return { valor: g * c.central, min: g * c.min, max: g * c.max }
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const num = (v: number) => v.toFixed(2).replace('.', ',')

/** Frase do "Por que esta?": ganho provável com faixa e a origem da taxa. */
export function fraseDoGanhoProvavel(ganhoPotencial: number, c: CapturaDaIntervencao): string {
  const g = ganhoProvavel(ganhoPotencial, c)
  const faixa = `faixa de ${num(g.min)} a ${num(g.max)}`
  if (c.origem === 'observada')
    return `Ganho provável ao reavaliar: cerca de ${num(g.valor)} ponto (${faixa}), pela taxa de ${pct(c.central)} do que falta até a meta que seus ${c.amostra} planos de recuperação fechados costumam atingir. É associação, não garantia.`
  return `Ganho provável ao reavaliar: cerca de ${num(g.valor)} ponto (${faixa}). Taxa provisória de ${pct(c.min)} a ${pct(c.max)} do ganho potencial, sem calibração: ela é calibrada com seus planos de recuperação fechados (faltam ${MIN_RESULTADOS} com medida). Não reordena as matérias.`
}
