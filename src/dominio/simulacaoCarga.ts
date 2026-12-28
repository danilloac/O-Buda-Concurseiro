import { tempoAteProva, type TempoAteProva } from './tempoAteProva'
import type { EstadoApp } from './tipos'

/**
 * Simulação de carga diária (seção 14, T40): "e se eu estudasse 60, 120 ou 180 min por dia?".
 *
 * Roda o MESMO cálculo de `tempoAteProva` sobre uma cópia do estado com a rotina trocada. Nada é gravado: o plano real
 * não muda (a função não toca no estado recebido). Dias de pausa (sem horas na rotina) e folgas marcadas continuam
 * sem estudo; só os dias com horas passam a ter a carga simulada.
 */
export const CARGAS_SIMULADAS = [60, 120, 180] as const

export interface CenarioDeCarga {
  /** Minutos por dia com estudo nesta hipótese. */
  minutosPorDia: number
  disponivel: number
  necessario: number
  cabe: boolean
  /** Minutos que faltam (0 se cabe). */
  falta: number
  /** Demandas que ficam sem tempo (títulos). */
  semTempo: string[]
  /** O total pedido é só o que tem estimativa: o esforço real pode ser maior. */
  incompleto: boolean
}

export function estadoComCarga(e: EstadoApp, minutosPorDia: number): EstadoApp {
  const horas = Math.max(0, minutosPorDia) / 60
  const algumDia = e.parametros.horasSemana.some((h) => h > 0)
  return {
    ...e,
    horasHoje: null,
    parametros: { ...e.parametros, horasSemana: e.parametros.horasSemana.map((h) => (h > 0 || !algumDia ? horas : 0)) },
  }
}

export function simularCargas(e: EstadoApp, hoje: string, cargas: readonly number[] = CARGAS_SIMULADAS): CenarioDeCarga[] | null {
  const resultados: CenarioDeCarga[] = []
  for (const m of cargas) {
    const t: TempoAteProva | null = tempoAteProva(estadoComCarga(e, m), hoje)
    if (!t) return null
    resultados.push({
      minutosPorDia: m,
      disponivel: t.disponivel,
      necessario: t.necessario,
      cabe: t.cabe,
      falta: Math.max(0, t.necessario - t.disponivel),
      semTempo: t.demandas.filter((d) => d.minutos !== null && d.cabe < d.minutos).map((d) => d.titulo),
      incompleto: t.incompleto || t.cobertura.assuntosDesconhecidos > 0,
    })
  }
  return resultados
}
