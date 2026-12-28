import { somarDias } from './evolucao'
import { reajustarSeguintes } from './revisaoAdaptativa'
import type { EstadoApp, RevisaoAgendada, Simulado } from './tipos'

// Revisões com data marcada (1, 7, 30, 60 dias depois do estudo) e simulados.

const novoId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export function agendarRevisoes(e: EstadoApp, a: { materiaId: string; topico: string; estudadoEm: string; intervalos: number[] }): EstadoApp {
  const ints = [...new Set(a.intervalos.filter((n) => n > 0))].sort((x, y) => x - y)
  if (!ints.length) return e
  const novas: RevisaoAgendada[] = ints.map((n) => ({
    id: novoId('r'),
    materiaId: a.materiaId,
    topico: a.topico.trim(),
    estudadoEm: a.estudadoEm,
    data: somarDias(a.estudadoEm, n),
    intervalo: n,
    status: 'pendente',
  }))
  return { ...e, agendadas: [...(e.agendadas ?? []), ...novas] }
}

export function marcarAgendada(e: EstadoApp, id: string, status: RevisaoAgendada['status'], hoje: string): EstadoApp {
  const n = {
    ...e,
    agendadas: (e.agendadas ?? []).map((r) => (r.id === id ? { ...r, status, resolvidaEm: status === 'pendente' ? undefined : hoje } : r)),
  }
  // Revisão feita: as seguintes da cadeia ganham prazo conforme o desempenho.
  return status === 'feita' ? reajustarSeguintes(n, id, hoje) : n
}

export function apagarAgendada(e: EstadoApp, id: string): EstadoApp {
  return { ...e, agendadas: (e.agendadas ?? []).filter((r) => r.id !== id) }
}

/**
 * Uma sessão de revisão conclui as revisões vencidas da matéria (até a data da sessão).
 * Com tópico, só as do mesmo tópico; sem tópico, todas as vencidas da matéria.
 */
export function concluirPelaSessao(e: EstadoApp, materiaId: string, topico: string, data: string): EstadoApp {
  const t = sem(topico)
  const feitas: string[] = []
  const agendadas = (e.agendadas ?? []).map((r) => {
    if (r.status !== 'pendente' || r.materiaId !== materiaId || r.data > data) return r
    if (t && r.topico && sem(r.topico) !== t) return r
    feitas.push(r.id)
    return { ...r, status: 'feita' as const, resolvidaEm: data }
  })
  if (!feitas.length) return e
  return feitas.reduce((n, id) => reajustarSeguintes(n, id, data), { ...e, agendadas })
}

export interface GruposAgendadas {
  hoje: RevisaoAgendada[]
  atrasadas: RevisaoAgendada[]
  proximas: RevisaoAgendada[]
  feitas: RevisaoAgendada[]
  ignoradas: RevisaoAgendada[]
}

export function gruposAgendadas(e: Pick<EstadoApp, 'agendadas'>, hoje: string): GruposAgendadas {
  const g: GruposAgendadas = { hoje: [], atrasadas: [], proximas: [], feitas: [], ignoradas: [] }
  for (const r of e.agendadas ?? []) {
    if (r.status === 'feita') g.feitas.push(r)
    else if (r.status === 'ignorada') g.ignoradas.push(r)
    else if (r.data === hoje) g.hoje.push(r)
    else if (r.data < hoje) g.atrasadas.push(r)
    else g.proximas.push(r)
  }
  const porData = (a: RevisaoAgendada, b: RevisaoAgendada) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)
  g.atrasadas.sort(porData)
  g.proximas.sort(porData)
  g.feitas.sort((a, b) => -porData(a, b))
  g.ignoradas.sort((a, b) => -porData(a, b))
  return g
}

// ---------- simulados ----------

export interface TotaisSimulado {
  questoes: number
  certas: number
  erradas: number
  pontos: number
  pontosMax: number
  pct: number | null
  pctPontos: number | null
}

export function totaisSimulado(s: Pick<Simulado, 'linhas'>): TotaisSimulado {
  let questoes = 0
  let certas = 0
  let pontos = 0
  let pontosMax = 0
  for (const l of s.linhas) {
    const q = Math.max(0, l.questoes)
    const c = Math.min(q, Math.max(0, l.certas))
    questoes += q
    certas += c
    pontos += c * l.peso
    pontosMax += q * l.peso
  }
  return { questoes, certas, erradas: questoes - certas, pontos, pontosMax, pct: questoes ? certas / questoes : null, pctPontos: pontosMax ? pontos / pontosMax : null }
}

export function salvarSimulado(e: EstadoApp, s: Omit<Simulado, 'id'> & { id?: string }): EstadoApp {
  const linhas = s.linhas.filter((l) => l.questoes > 0)
  const lista = e.simulados ?? []
  if (s.id && lista.some((x) => x.id === s.id)) return { ...e, simulados: lista.map((x) => (x.id === s.id ? { ...s, id: s.id!, linhas } : x)) }
  return { ...e, simulados: [...lista, { ...s, id: novoId('sim'), linhas }] }
}

export function apagarSimulado(e: EstadoApp, id: string): EstadoApp {
  return { ...e, simulados: (e.simulados ?? []).filter((x) => x.id !== id) }
}

/** Acerto por matéria somando todos os simulados (da mais fraca para a mais forte). */
export function materiasNosSimulados(e: EstadoApp): { materiaId: string; questoes: number; certas: number; pct: number }[] {
  const m = new Map<string, { questoes: number; certas: number }>()
  for (const s of e.simulados ?? [])
    for (const l of s.linhas) {
      const x = m.get(l.materiaId) ?? { questoes: 0, certas: 0 }
      x.questoes += l.questoes
      x.certas += Math.min(l.questoes, l.certas)
      m.set(l.materiaId, x)
    }
  return [...m].map(([materiaId, x]) => ({ materiaId, ...x, pct: x.questoes ? x.certas / x.questoes : 0 })).sort((a, b) => a.pct - b.pct)
}
