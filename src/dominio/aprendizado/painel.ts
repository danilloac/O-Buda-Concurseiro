import type { LinhaDeEficacia } from './intervencoes'

export interface PainelDeEficacia {
  /** Linhas com amostra para comparar métodos entre si, da maior para a menor taxa de retorno por hora. */
  ranking: LinhaDeEficacia[]
  /** Dados que existem mas não formam ranking. */
  semRanking: LinhaDeEficacia[]
  /** Há ranking de verdade só com pelo menos dois métodos comparáveis. */
  temRanking: boolean
  maxPp: number
}

/** Decide o que o painel mostra: nunca inventa ranking com um método só ou com amostra insuficiente. */
export function montarPainel(linhas: LinhaDeEficacia[]): PainelDeEficacia {
  const comparaveis = linhas.filter((l) => l.comparavel && l.deltaPp !== null).sort((a, b) => (b.retornoPpPorHora ?? -Infinity) - (a.retornoPpPorHora ?? -Infinity))
  const temRanking = comparaveis.length >= 2
  return {
    ranking: temRanking ? comparaveis : [],
    semRanking: temRanking ? linhas.filter((l) => !comparaveis.includes(l)) : linhas,
    temRanking,
    maxPp: Math.max(1, ...linhas.map((l) => Math.abs(l.deltaPp ?? 0))),
  }
}
