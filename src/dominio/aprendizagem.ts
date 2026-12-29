import type { LogQuestao } from './tipos'

/**
 * Falsa aprendizagem e estagnação (seção 9.3, T21 e T38). Tudo conta, sem IA, e nunca afirma a causa.
 *
 *  - Possível memorização: acerto nas refeitas bem acima do acerto nas inéditas, cada lado com amostra mínima.
 *    Diz "possível" e sugere reavaliar com inéditas; não declara causa.
 *  - Estagnação: investimento suficiente (minutos e avaliações) e nenhuma melhoria entre a primeira e a última metade
 *    das avaliações com questões inéditas. Sem amostra, é "inconclusivo" e o motivo aparece.
 */
export const LIMITES_APRENDIZAGEM = {
  minPorLado: 10,
  difMemorizacao: 0.2,
  minAvaliacoes: 4,
  minInedLinha: 5,
  minMinutos: 120,
  melhoriaMinima: 0.05,
}

export type EstadoMemorizacao = 'possivel' | 'sem-sinal' | 'sem-dado'

export interface SinalMemorizacao {
  estado: EstadoMemorizacao
  acertoRefeitas: number | null
  acertoIneditas: number | null
  nRefeitas: number
  nIneditas: number
  frase: string
}

type L = Pick<LogQuestao, 'data' | 'resolvidas' | 'acertos' | 'refeitas' | 'acertosRefeitas'>

export function sinalDeMemorizacao(linhas: L[]): SinalMemorizacao {
  let nRef = 0
  let aRef = 0
  let nIn = 0
  let aIn = 0
  for (const l of linhas) {
    // Só entra a linha em que se sabe separar: sem `refeitas` o app não supõe nada.
    if (l.refeitas === undefined || l.acertosRefeitas === undefined) continue
    const ref = Math.min(l.refeitas, l.resolvidas)
    const aRefL = Math.min(l.acertosRefeitas, ref)
    nRef += ref
    aRef += aRefL
    nIn += l.resolvidas - ref
    aIn += Math.max(0, l.acertos - aRefL)
  }
  const m = LIMITES_APRENDIZAGEM.minPorLado
  const base = { nRefeitas: nRef, nIneditas: nIn, acertoRefeitas: nRef ? aRef / nRef : null, acertoIneditas: nIn ? aIn / nIn : null }
  if (nRef < m || nIn < m) {
    return { ...base, estado: 'sem-dado', frase: `Sem dado para separar refeitas de inéditas (${nRef} refeitas e ${nIn} inéditas informadas; preciso de ${m} de cada).` }
  }
  const dif = (base.acertoRefeitas ?? 0) - (base.acertoIneditas ?? 0)
  if (dif >= LIMITES_APRENDIZAGEM.difMemorizacao) {
    return { ...base, estado: 'possivel', frase: `Acerto de ${Math.round((base.acertoRefeitas ?? 0) * 100)}% nas refeitas contra ${Math.round((base.acertoIneditas ?? 0) * 100)}% nas inéditas. Pode ser memorização das questões, mas não dá para afirmar a causa: reavalie com questões inéditas.` }
  }
  return { ...base, estado: 'sem-sinal', frase: 'Refeitas e inéditas têm acerto parecido: nenhum sinal de memorização.' }
}

export type EstadoEstagnacao = 'estagnado' | 'progredindo' | 'inconclusivo'

export interface SinalEstagnacao {
  estado: EstadoEstagnacao
  /** Acerto da primeira e da última metade das avaliações com inéditas. */
  inicio: number | null
  fim: number | null
  avaliacoes: number
  minutos: number
  frase: string
}

/** `minutos` é o tempo de estudo do mesmo assunto/matéria no período (das sessões); sem ele não se afirma estagnação. */
export function sinalDeEstagnacao(linhas: L[], minutos: number | null): SinalEstagnacao {
  const L = LIMITES_APRENDIZAGEM
  const aval = linhas
    .map((l) => {
      const ref = l.refeitas === undefined ? 0 : Math.min(l.refeitas, l.resolvidas)
      const aRef = l.acertosRefeitas === undefined ? 0 : Math.min(l.acertosRefeitas, ref)
      return { data: l.data, n: l.resolvidas - ref, a: Math.max(0, l.acertos - aRef) }
    })
    .filter((x) => x.n >= L.minInedLinha)
    .sort((x, y) => x.data.localeCompare(y.data))
  const base = { avaliacoes: aval.length, minutos: minutos ?? 0, inicio: null as number | null, fim: null as number | null }
  if (minutos === null) return { ...base, estado: 'inconclusivo', frase: 'Sem tempo registrado neste assunto: não dá para dizer se o esforço foi suficiente.' }
  if (aval.length < L.minAvaliacoes) return { ...base, estado: 'inconclusivo', frase: `Só ${aval.length} avaliação(ões) com questões inéditas; preciso de ${L.minAvaliacoes} para comparar.` }
  const metade = Math.floor(aval.length / 2)
  const taxa = (xs: typeof aval) => xs.reduce((s, x) => s + x.a, 0) / xs.reduce((s, x) => s + x.n, 0)
  const inicio = taxa(aval.slice(0, metade))
  const fim = taxa(aval.slice(aval.length - metade))
  const comTaxas = { ...base, inicio, fim }
  if (minutos < L.minMinutos) return { ...comTaxas, estado: 'inconclusivo', frase: `Só ${minutos} min investidos; preciso de ${L.minMinutos} para falar em estagnação.` }
  if (fim - inicio < L.melhoriaMinima) {
    return { ...comTaxas, estado: 'estagnado', frase: `Acerto em inéditas foi de ${Math.round(inicio * 100)}% para ${Math.round(fim * 100)}% em ${aval.length} avaliações e ${minutos} min. Sem melhora clara: troque o método (teoria direcionada, comparação de conceitos, questões comentadas ou cronometradas) e reavalie. Pode também ser dificuldade da amostra.` }
  }
  return { ...comTaxas, estado: 'progredindo', frase: `Acerto em inéditas subiu de ${Math.round(inicio * 100)}% para ${Math.round(fim * 100)}%.` }
}
