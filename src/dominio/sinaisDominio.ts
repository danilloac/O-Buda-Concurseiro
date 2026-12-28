import { diasEntre } from './datas'
import type { EstadoApp } from './tipos'

/**
 * Retenção e velocidade como sinais do diagnóstico de domínio (seção 14). Tudo conta, sem IA.
 *
 * Só entram com amostra suficiente. Sem amostra o app não supõe nada e diz por quê (`semDado`), em vez de forçar um número.
 *  - Retenção: o assunto (ou a matéria) ficou PAUSA_DIAS ou mais sem questões e voltou. Compara o acerto de antes da pausa com o de
 *    depois dela, cada lado com pelo menos MIN_RETENCAO questões. Só a pausa mais recente conta.
 *  - Velocidade: segundos por questão = minutos das sessões de questões (Raiz e Ramos) do dia ÷ questões do Log do mesmo dia e matéria.
 *    Precisa de MIN_VELOCIDADE questões com tempo registrado. É lenta se passar LENTO_VEZES a média da própria pessoa.
 *    Por assunto, só dias em que todas as questões da matéria são do mesmo assunto (senão o tempo seria dividido no chute).
 */
export const LIMITES_SINAIS = { pausaDias: 14, minRetencao: 8, minVelocidade: 20, lentoVezes: 1.5 }

export const PESO_RETENCAO_PADRAO = 0
/** Retenção e velocidade começam com peso 0 (só informam), para o plano não mudar sozinho com a atualização; entram no cálculo quando a pessoa dá peso em Ajustes. */
export const PESO_VELOCIDADE_PADRAO = 0
/** Quanto, no máximo, a velocidade lenta desconta do domínio estimado quando tem peso 1. */
const DESCONTO_LENTO = 0.1

export interface SinalRetencao {
  antes: number
  depois: number
  nAntes: number
  nDepois: number
  /** acerto depois ÷ acerto antes (1 = manteve). */
  razao: number
  /** Dias parado antes da volta. */
  dias: number
}

export interface SinalVelocidade {
  segPorQuestao: number
  /** Média de segundos por questão da própria pessoa (todas as matérias). */
  mediaSeg: number | null
  razao: number | null
  n: number
  lenta: boolean
}

export interface SinaisDominio {
  retencao: SinalRetencao | null
  velocidade: SinalVelocidade | null
  /** Por que um sinal não foi usado (amostra curta, sem tempo registrado...). */
  semDado: string[]
}

type L = { data: string; resolvidas: number; acertos: number }

export function retencaoDeLinhas(linhas: L[]): { sinal: SinalRetencao | null; motivo?: string } {
  const dias = new Map<string, { r: number; a: number }>()
  for (const l of linhas) {
    if (l.resolvidas <= 0) continue
    const x = dias.get(l.data) ?? { r: 0, a: 0 }
    x.r += l.resolvidas
    x.a += l.acertos
    dias.set(l.data, x)
  }
  const ord = [...dias.keys()].sort()
  let corte = -1
  for (let i = ord.length - 1; i >= 1; i--) {
    if (diasEntre(ord[i - 1], ord[i]) >= LIMITES_SINAIS.pausaDias) {
      corte = i
      break
    }
  }
  if (corte < 0) return { sinal: null, motivo: `Retenção: nenhuma pausa de ${LIMITES_SINAIS.pausaDias} dias ou mais entre questões.` }
  const soma = (xs: string[]) => xs.reduce((s, d) => ({ r: s.r + dias.get(d)!.r, a: s.a + dias.get(d)!.a }), { r: 0, a: 0 })
  const antes = soma(ord.slice(0, corte))
  const depois = soma(ord.slice(corte))
  if (antes.r < LIMITES_SINAIS.minRetencao || depois.r < LIMITES_SINAIS.minRetencao)
    return { sinal: null, motivo: `Retenção: houve pausa, mas faltam questões (${Math.round(antes.r)} antes e ${Math.round(depois.r)} depois; mínimo ${LIMITES_SINAIS.minRetencao} de cada lado).` }
  const a = antes.a / antes.r
  const d = depois.a / depois.r
  if (a <= 0) return { sinal: null, motivo: 'Retenção: o acerto antes da pausa era 0%, sem base para comparar.' }
  return { sinal: { antes: a, depois: d, nAntes: antes.r, nDepois: depois.r, razao: d / a, dias: diasEntre(ord[corte - 1], ord[corte]) } }
}

/** Média de segundos por questão da pessoa, nos dias com sessão de questões e Log da mesma matéria. null = sem amostra. */
export function minutosDeQuestoesPorDia(e: { sessoes?: EstadoApp['sessoes'] }): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of e.sessoes ?? []) {
    if ((s.frente !== 'nucleo' && s.frente !== 'cauda') || !s.materiaId) continue
    const k = `${s.data}|${s.materiaId}`
    m.set(k, (m.get(k) ?? 0) + s.minutos)
  }
  return m
}

export function mediaSegPorQuestao(e: Pick<EstadoApp, 'log' | 'sessoes'>): number | null {
  const min = minutosDeQuestoesPorDia(e)
  const q = new Map<string, number>()
  for (const l of e.log) q.set(`${l.data}|${l.materiaId}`, (q.get(`${l.data}|${l.materiaId}`) ?? 0) + l.resolvidas)
  let m = 0
  let n = 0
  for (const [k, t] of min) {
    const x = q.get(k)
    if (t > 0 && x) {
      m += t
      n += x
    }
  }
  return n >= LIMITES_SINAIS.minVelocidade ? (m * 60) / n : null
}

export function velocidadeDe(minutos: number, questoes: number, mediaSeg: number | null): { sinal: SinalVelocidade | null; motivo?: string } {
  if (questoes < LIMITES_SINAIS.minVelocidade)
    return { sinal: null, motivo: `Velocidade: só ${Math.round(questoes)} questões com tempo registrado (mínimo ${LIMITES_SINAIS.minVelocidade}).` }
  const seg = (minutos * 60) / questoes
  const razao = mediaSeg ? seg / mediaSeg : null
  return { sinal: { segPorQuestao: seg, mediaSeg, razao, n: questoes, lenta: razao !== null && razao >= LIMITES_SINAIS.lentoVezes } }
}

export function juntarSinais(r: ReturnType<typeof retencaoDeLinhas>, v: ReturnType<typeof velocidadeDe>): SinaisDominio {
  return { retencao: r.sinal, velocidade: v.sinal, semDado: [r.motivo, v.motivo].filter((x): x is string => !!x) }
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const seg = (v: number) => `${Math.round(v)} s`

export interface PesosSinais {
  retencao: number
  velocidade: number
}

/** Aplica os sinais ao domínio estimado e devolve o que foi usado (visível ao Danillo). */
export function aplicarSinais(estimado: number, s: SinaisDominio | undefined, pesos: PesosSinais): { estimado: number; usados: string[] } {
  const usados: string[] = []
  if (!s) return { estimado, usados }
  let v = estimado
  if (s.retencao) {
    const r = s.retencao
    const base = `Retenção: depois de ${r.dias} dias parado, o acerto foi de ${pct(r.antes)} (${Math.round(r.nAntes)} questões) para ${pct(r.depois)} (${Math.round(r.nDepois)} questões).`
    if (r.razao < 1 && pesos.retencao > 0) {
      v *= 1 - pesos.retencao * (1 - r.razao)
      usados.push(`${base} Entrou no estimado com peso ${pct(pesos.retencao)}.`)
    } else usados.push(`${base} ${r.razao >= 1 ? 'Sem queda: não mudou o estimado.' : 'Peso 0: não mudou o estimado.'}`)
  }
  if (s.velocidade) {
    const x = s.velocidade
    const base = `Velocidade: ${seg(x.segPorQuestao)} por questão${x.razao !== null ? ` (${x.razao.toFixed(1).replace('.', ',')}× a sua média de ${seg(x.mediaSeg!)})` : ''}, em ${Math.round(x.n)} questões.`
    if (x.lenta && pesos.velocidade > 0) {
      v *= 1 - pesos.velocidade * DESCONTO_LENTO
      usados.push(`${base} Lenta: entrou no estimado com peso ${pct(pesos.velocidade)}.`)
    } else usados.push(`${base} ${pesos.velocidade > 0 ? 'Dentro do normal: não mudou o estimado.' : 'Peso 0: só informativo, não mudou o estimado.'}`)
  }
  return { estimado: v, usados }
}
