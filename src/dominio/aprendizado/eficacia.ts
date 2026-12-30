/**
 * Cálculos de eficácia por tentativa e por protocolo (etapa 2). Funções puras, sem estado e sem IA.
 *
 * Unidades que nunca se misturam:
 *  - pp (pontos percentuais): mudança no ACERTO das questões. 10/20 → 15/20 é +25 pp.
 *  - pontos de prova: mudança na NOTA do concurso, vinda do motor de pontuação. +25 pp não é +25 pontos.
 *
 * Os limiares abaixo são heurísticas iniciais, configuráveis, e não uma validação estatística universal.
 */

export const CRITERIOS_EFICACIA = {
  /** Questões inéditas comparáveis mínimas em cada fase (antes e depois) para uma tentativa valer. */
  minInedFase: 10,
  /** Mudança mínima em pp para falar em melhora (ou piora, com sinal trocado). */
  melhoriaMinPp: 5,
  /** Queda da retenção em relação ao pós, em pp, a partir da qual a sustentação é baixa. */
  quedaRetencaoPp: 10,
  /** Questões mínimas na retenção para ela contar. */
  minRetencao: 5,
  /** Tentativas válidas e independentes para sair de "dados insuficientes" numa comparação entre métodos. */
  minTentativas: 3,
  /** Fração do tempo previsto de execução abaixo da qual o resultado é inconclusivo (pouca execução não prova nada sobre o método). */
  execucaoMinima: 0.5,
  /** Dias até medir a retenção. */
  retencaoDias: 7,
  /** Peso do prior no shrinkage, em "tentativas equivalentes". */
  pesoDoPrior: 3,
  /** Z do intervalo de Wilson (95%). */
  z: 1.96,
} as const

export type Criterios = { -readonly [K in keyof typeof CRITERIOS_EFICACIA]: number }

export interface Lado {
  /** Questões inéditas confirmadas. */
  ineditas: number
  acertos: number
}

const finito = (v: number): boolean => Number.isFinite(v)

/** Taxa de acerto; null quando não há questões (nunca NaN). */
export function taxa(l: Lado | null | undefined): number | null {
  if (!l || !(l.ineditas > 0)) return null
  return Math.min(1, Math.max(0, l.acertos / l.ineditas))
}

/** Mudança em pontos percentuais (100 × (depois − antes)); null se faltar um dos lados. Mantém o sinal: piora fica negativa. */
export function deltaPp(antes: Lado | null | undefined, depois: Lado | null | undefined): number | null {
  const a = taxa(antes)
  const d = taxa(depois)
  if (a === null || d === null) return null
  return Math.round((d - a) * 1000) / 10
}

/** Intervalo de Wilson para uma proporção. Sem questões, null. É um intervalo estatístico sob suposições simples (questões independentes). */
export function wilson(acertos: number, n: number, z: number = CRITERIOS_EFICACIA.z): { min: number; max: number } | null {
  if (!(n > 0)) return null
  const p = Math.min(1, Math.max(0, acertos / n))
  const z2 = z * z
  const den = 1 + z2 / n
  const centro = (p + z2 / (2 * n)) / den
  const meia = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / den
  return { min: Math.max(0, centro - meia), max: Math.min(1, centro + meia) }
}

/** Intervalo da diferença entre duas proporções (método de Newcombe, em pp). null se faltar um lado. */
export function intervaloDoDeltaPp(antes: Lado, depois: Lado): { min: number; max: number } | null {
  const a = wilson(antes.acertos, antes.ineditas)
  const d = wilson(depois.acertos, depois.ineditas)
  const pa = taxa(antes)
  const pd = taxa(depois)
  if (!a || !d || pa === null || pd === null) return null
  const dif = pd - pa
  const min = dif - Math.sqrt((pd - d.min) ** 2 + (a.max - pa) ** 2)
  const max = dif + Math.sqrt((d.max - pd) ** 2 + (pa - a.min) ** 2)
  return { min: Math.round(min * 1000) / 10, max: Math.round(max * 1000) / 10 }
}

/**
 * Fração da distância até a meta que a tentativa fechou: (depois − antes) ÷ (meta − antes), para antes abaixo da meta.
 * Pode ser negativa (piora) ou maior que 1; quem usa como previsão limita com `capturaPlausivel`. null quando antes já
 * está na meta (a distância é zero: avalie manutenção e retenção, não captura) ou falta um dos lados.
 */
export function fracaoDaDistancia(antes: Lado | null | undefined, depois: Lado | null | undefined, meta: number): number | null {
  const a = taxa(antes)
  const d = taxa(depois)
  if (a === null || d === null || !finito(meta) || a >= meta) return null
  return (d - a) / (meta - a)
}

/** Limita só a PREVISÃO de captura a 0..1; a evidência de piora fica guardada sem este corte. */
export const capturaPlausivel = (f: number): number => (finito(f) ? Math.min(1, Math.max(0, f)) : 0)

/** Horas a partir de minutos reais; null (e não zero) quando o tempo é desconhecido ou zero: o retorno por hora fica indisponível. */
export const horasDe = (minutos: number | null | undefined): number | null => (minutos && minutos > 0 && finito(minutos) ? minutos / 60 : null)

/** Retorno observado em pp por hora. null quando não há mudança calculável ou custo. Não é promessa de ganho na próxima hora. */
export function retornoObservadoPpPorHora(delta: number | null, minutos: number | null | undefined): number | null {
  const h = horasDe(minutos)
  if (delta === null || h === null) return null
  return Math.round((delta / h) * 10) / 10
}

/** Ganho provável em pontos de prova: potencial × captura, nunca acima do potencial e nunca negativo. */
export function ganhoProvavelDe(potencial: number, captura: number): number {
  const g = finito(potencial) ? Math.max(0, potencial) : 0
  return Math.min(g, g * capturaPlausivel(captura))
}

/** Retorno esperado em pontos de prova por hora; 0 sem ganho ou sem custo (nunca infinito). */
export function retornoEsperadoPorHora(ganhoProvavel: number, horas: number | null | undefined): number {
  return ganhoProvavel > 0 && horas && horas > 0 && finito(horas) ? ganhoProvavel / horas : 0
}

/**
 * Captura esperada por shrinkage: média das capturas observadas, ponderada por questões, puxada para o prior com peso
 * `pesoDoPrior` tentativas. Com poucos dados fica perto do prior; com muitos, perto do observado. Cada tentativa vale
 * uma observação (repetições correlacionadas não viram experimentos independentes).
 */
export function capturaSuavizada(observadas: { captura: number; peso: number }[], prior: number, pesoDoPrior: number = CRITERIOS_EFICACIA.pesoDoPrior): number {
  const validas = observadas.filter((o) => finito(o.captura) && o.peso > 0)
  if (!validas.length) return capturaPlausivel(prior)
  // O peso de cada tentativa é limitado a 1 "tentativa equivalente" pela raiz relativa de suas questões: nenhuma domina sozinha.
  const maior = Math.max(...validas.map((o) => o.peso))
  const w = validas.map((o) => Math.sqrt(o.peso / maior))
  const soma = validas.reduce((s, o, i) => s + w[i] * capturaPlausivel(o.captura), 0)
  const pesos = w.reduce((s, x) => s + x, 0)
  return (soma + pesoDoPrior * capturaPlausivel(prior)) / (pesos + pesoDoPrior)
}

export type ConfiancaDaTentativa = 'insuficiente' | 'provisoria' | 'limitada' | 'moderada'

/** Confiança de UMA tentativa: pela amostra dos dois lados. Uma tentativa só nunca passa de "moderada". */
export function confiancaDaTentativa(antes: Lado | null, depois: Lado | null, c: Criterios = CRITERIOS_EFICACIA): ConfiancaDaTentativa {
  if (!antes?.ineditas || !depois?.ineditas) return 'insuficiente'
  const menor = Math.min(antes.ineditas, depois.ineditas)
  if (menor < c.minInedFase) return 'provisoria'
  return menor >= c.minInedFase * 2 ? 'moderada' : 'limitada'
}

export type NivelDeEvidencia = 'sem-evidencia' | 'provisoria' | 'limitada' | 'moderada' | 'alta'

/** Nível de evidência de um método por número de tentativas válidas: o ranking só existe a partir de `minTentativas`. */
export function nivelDeEvidencia(tentativasValidas: number, c: Criterios = CRITERIOS_EFICACIA): NivelDeEvidencia {
  if (tentativasValidas <= 0) return 'sem-evidencia'
  if (tentativasValidas < c.minTentativas) return 'provisoria'
  if (tentativasValidas < c.minTentativas * 2) return 'limitada'
  if (tentativasValidas < c.minTentativas * 3) return 'moderada'
  return 'alta'
}

export const podeComparar = (tentativasValidas: number, c: Criterios = CRITERIOS_EFICACIA): boolean => tentativasValidas >= c.minTentativas
