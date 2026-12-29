import { resolvedorDeEquivalencias } from './equivalencia'
import type { EstadoApp, LogQuestao } from './tipos'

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
  /** Período das avaliações usadas (primeira e última data). null = nenhuma avaliação com inéditas. */
  janela?: { de: string; ate: string } | null
  /** 'limitada' quando alguma linha do período não informa as refeitas: o app conta tudo como inédita e avisa. */
  qualidade?: 'boa' | 'limitada'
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
  const semInformar = linhas.filter((l) => l.refeitas === undefined).length
  const base = {
    avaliacoes: aval.length,
    minutos: minutos ?? 0,
    inicio: null as number | null,
    fim: null as number | null,
    janela: aval.length ? { de: aval[0].data, ate: aval[aval.length - 1].data } : null,
    qualidade: (semInformar > 0 ? 'limitada' : 'boa') as 'boa' | 'limitada',
  }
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

export interface SinaisDaMateria {
  mem: SinalMemorizacao
  est: SinalEstagnacao
}

/** Sinais de uma matéria a partir do Log e das sessões do plano (só minutos de estudo da mesma matéria). */
export function sinaisDaMateria(e: Pick<EstadoApp, 'log' | 'sessoes'>, materiaId: string): SinaisDaMateria {
  const linhas = e.log.filter((l) => l.materiaId === materiaId)
  const minutos = (e.sessoes ?? []).filter((s) => s.materiaId === materiaId).reduce((a, s) => a + s.minutos, 0)
  return { mem: sinalDeMemorizacao(linhas), est: sinalDeEstagnacao(linhas, minutos > 0 ? minutos : null) }
}

/** Sinais de UM assunto do edital: só as linhas do Log (e as sessões) cujo tópico está ligado a ele. Evita misturar assuntos diferentes. */
export function sinaisDoAssunto(e: EstadoApp, materiaId: string, n: number): SinaisDaMateria {
  const resolver = resolvedorDeEquivalencias(e)
  const doAssunto = (t: string) => resolver(materiaId, t).item?.n === n
  const linhas = e.log.filter((l) => l.materiaId === materiaId && doAssunto(l.topico))
  const minutos = (e.sessoes ?? []).filter((s) => s.materiaId === materiaId && s.topico.trim() && doAssunto(s.topico)).reduce((a, s) => a + s.minutos, 0)
  return { mem: sinalDeMemorizacao(linhas), est: sinalDeEstagnacao(linhas, minutos > 0 ? minutos : null) }
}

/**
 * Como os sinais mudam a ATIVIDADE (nunca a ordem do ganho de pontos): estagnação troca o método antes da reavaliação;
 * possível memorização manda reavaliar só com inéditas. Devolve as atividades com o mesmo total de minutos mais o bloco
 * de troca de método (10 min), que entra no custo do plano.
 */
export const MIN_TROCA_DE_METODO = 10

export function ajustarAtividades<A extends { titulo: string; como: string; minutos: number }>(atividades: A[], s: SinaisDaMateria): { atividades: A[]; frases: string[] } {
  const frases: string[] = []
  let out = atividades
  if (s.mem.estado === 'possivel' && out.length) {
    const i = out.length - 1
    out = out.map((a, k) => (k === i ? { ...a, como: `${a.como} Só questões inéditas: o acerto nas refeitas pode ser memorização.` } : a))
    frases.push(s.mem.frase)
  }
  if (s.est.estado === 'estagnado' && out.length) {
    const i = out.length - 1
    const troca = { titulo: 'Trocar o método', como: 'O método até aqui não melhorou o acerto em inéditas. Mude: teoria direcionada, comparação de conceitos ou questões comentadas, em vez de repetir o mesmo.', minutos: MIN_TROCA_DE_METODO } as A
    out = [...out.slice(0, i), troca, out[i]]
    frases.push(s.est.frase)
  }
  return { atividades: out, frases }
}
