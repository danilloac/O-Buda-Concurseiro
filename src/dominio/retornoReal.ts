import { somarDias } from './evolucao'
import { linhasDoGiro } from './giro'
import { pesosNaProva, prioridadesDasMaterias } from './dominioMateria'
import { NOME_FRENTE } from './evolucao'
import type { EstadoApp, FrenteSessao, LogQuestao } from './tipos'

/**
 * Retorno real por hora de estudo (seção 13 do prompt de auditoria).
 *
 * O ganho de pontos por hora que o app usa para escolher o que estudar é uma estimativa do futuro (domínio × peso na prova).
 * Aqui está o outro lado: o que aconteceu de fato. Para cada matéria, compara o acerto do período anterior com o do período
 * atual (mesmo tamanho), traduz a diferença em pontos de nota com o peso da matéria na prova e divide pelo tempo estudado
 * (sessões) no período atual.
 *
 * Cuidados que o app respeita:
 *  - só calcula com amostra mínima nos dois períodos e com tempo mínimo estudado; senão diz "sem dados" (nunca zero);
 *  - é associação, não causa: o acerto pode subir por prova mais fácil, por estudo anterior ou por acaso;
 *  - o retorno por método (frente de estudo) só mostra a participação de cada frente no tempo das matérias que melhoraram.
 */

export const LIMITES_RETORNO = {
  /** Questões mínimas em cada período. */
  minQuestoes: 10,
  /** Minutos mínimos estudados na matéria no período atual. */
  minMinutos: 30,
  /** Questões mínimas, em cada período, para a confiança subir de "baixa" para "média". */
  confiancaMedia: 30,
} as const
const L = LIMITES_RETORNO

export type ConfiancaRetorno = 'baixa' | 'média'

export interface LinhaRetorno {
  materiaId: string
  nome: string
  dificuldade: string
  /** Minutos de sessões da matéria no período atual, por frente. */
  minutos: number
  porFrente: Partial<Record<FrenteSessao, number>>
  antes: { resolvidas: number; acerto: number | null }
  depois: { resolvidas: number; acerto: number | null }
  /** Acerto só em questões inéditas (linhas em que você informou as refeitas), nos dois períodos; null = não informado. */
  ineditas: { antes: number | null; depois: number | null }
  /** Diferença de acerto (0 a 1); null = sem amostra para comparar. */
  delta: number | null
  /** Pontos de nota que a diferença vale (peso da matéria na prova). null = matéria fora da prova ou sem amostra. */
  pontos: number | null
  /** Pontos por hora observados; null = sem dados suficientes. */
  porHora: number | null
  /** Estimativa futura do motor (pontos por hora do tempo ideal), para comparar. null = fora do ciclo. */
  estimado: number | null
  confianca: ConfiancaRetorno
  /** Por que não há número, quando não há. */
  semDados: string | null
}

export interface RetornoReal {
  dias: number
  periodo: { de: string; ate: string }
  antes: { de: string; ate: string }
  linhas: LinhaRetorno[]
  /** Participação de cada frente no tempo das matérias com retorno positivo medido (só descritivo). */
  metodos: { frente: FrenteSessao; nome: string; minutos: number; parte: number }[]
  /** Pontos por hora observados somando todas as matérias com número. null = nenhuma. */
  totalPorHora: number | null
}

const acerto = (ls: LogQuestao[]) => {
  const r = ls.reduce((s, l) => s + l.resolvidas, 0)
  return { resolvidas: r, acerto: r > 0 ? ls.reduce((s, l) => s + Math.min(l.acertos, l.resolvidas), 0) / r : null }
}
const soInéditas = (ls: LogQuestao[]) => {
  const inf = ls.filter((l) => l.refeitas !== undefined)
  const r = inf.reduce((s, l) => s + l.resolvidas - (l.refeitas ?? 0), 0)
  if (r < 5) return null
  return inf.reduce((s, l) => s + l.acertos - (l.acertosRefeitas ?? 0), 0) / r
}

export function retornoReal(e: EstadoApp, hoje: string, dias = 30): RetornoReal {
  const de = somarDias(hoje, -(dias - 1))
  const antesAte = somarDias(de, -1)
  const antesDe = somarDias(antesAte, -(dias - 1))
  const naProva = pesosNaProva(e, hoje)
  const prio = prioridadesDasMaterias(e, linhasDoGiro(e), hoje)
  const linhas: LinhaRetorno[] = []
  for (const m of e.materias) {
    const ls = e.log.filter((l) => l.materiaId === m.id)
    const agora = ls.filter((l) => l.data >= de && l.data <= hoje)
    const antes = ls.filter((l) => l.data >= antesDe && l.data <= antesAte)
    const porFrente: Partial<Record<FrenteSessao, number>> = {}
    let minutos = 0
    for (const s of e.sessoes ?? []) {
      if (s.materiaId !== m.id || s.data < de || s.data > hoje) continue
      porFrente[s.frente] = (porFrente[s.frente] ?? 0) + s.minutos
      minutos += s.minutos
    }
    const a = acerto(antes)
    const d = acerto(agora)
    if (!minutos && !a.resolvidas && !d.resolvidas) continue
    let semDados: string | null = null
    if (a.resolvidas < L.minQuestoes) semDados = `Só ${a.resolvidas} questões no período anterior (mínimo ${L.minQuestoes}).`
    else if (d.resolvidas < L.minQuestoes) semDados = `Só ${d.resolvidas} questões no período atual (mínimo ${L.minQuestoes}).`
    else if (minutos < L.minMinutos) semDados = `Só ${minutos} min de estudo registrados no período (mínimo ${L.minMinutos}).`
    const delta = a.acerto !== null && d.acerto !== null && a.resolvidas >= L.minQuestoes && d.resolvidas >= L.minQuestoes ? d.acerto - a.acerto : null
    const p = naProva.get(m.id)
    const pontos = delta !== null && p ? delta * p.questoes * p.valorQ : null
    const porHora = !semDados && pontos !== null ? pontos / (minutos / 60) : null
    linhas.push({
      materiaId: m.id,
      nome: m.nome,
      dificuldade: m.nivel,
      minutos,
      porFrente,
      antes: a,
      depois: d,
      ineditas: { antes: soInéditas(antes), depois: soInéditas(agora) },
      delta,
      pontos,
      porHora,
      estimado: prio.get(m.id)?.porHora ?? null,
      confianca: Math.min(a.resolvidas, d.resolvidas) >= L.confiancaMedia ? 'média' : 'baixa',
      semDados: semDados ?? (pontos === null && p === undefined ? 'A matéria não está na prova objetiva da Nota simulada: sem pontos para medir.' : null),
    })
  }
  linhas.sort((x, y) => (y.porHora ?? -Infinity) - (x.porHora ?? -Infinity) || y.minutos - x.minutos)

  const comNumero = linhas.filter((l) => l.porHora !== null)
  const total = comNumero.length ? comNumero.reduce((s, l) => s + (l.pontos ?? 0), 0) / (comNumero.reduce((s, l) => s + l.minutos, 0) / 60) : null
  const melhoraram = comNumero.filter((l) => (l.pontos ?? 0) > 0)
  const soma = new Map<FrenteSessao, number>()
  for (const l of melhoraram) for (const [f, mi] of Object.entries(l.porFrente) as [FrenteSessao, number][]) soma.set(f, (soma.get(f) ?? 0) + mi)
  const tot = [...soma.values()].reduce((s, v) => s + v, 0)
  const metodos = [...soma].map(([frente, minutos]) => ({ frente, nome: NOME_FRENTE[frente], minutos, parte: tot ? minutos / tot : 0 })).sort((a, b) => b.minutos - a.minutos)
  return { dias, periodo: { de, ate: hoje }, antes: { de: antesDe, ate: antesAte }, linhas, metodos, totalPorHora: total }
}
