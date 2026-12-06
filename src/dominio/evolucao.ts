import { contar, pctVisto } from './edital'
import { totais } from './log'
import { itensComQuestoes } from './materias'
import type { EstadoApp, FrenteSessao, GiroFechado } from './tipos'

// Números de "como estou indo?": tempo por dia, constância, metas dos giros e
// recortes por período. O tempo vem das sessões (v9); dias anteriores às
// sessões usam uma estimativa pelas questões do Log (resolvidas × min por inédita).

const paraUTC = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
/** Soma dias a uma data AAAA-MM-DD. */
export function somarDias(iso: string, n: number): string {
  return new Date(paraUTC(iso) + n * 86_400_000).toISOString().slice(0, 10)
}

export interface DiaDeEstudo {
  data: string
  minutos: number // o maior entre sessões e a estimativa pelo Log
  sessoes: number // minutos registrados em sessões
  estimado: boolean // sem sessões: só a estimativa pelas questões
  conta: boolean // chegou ao mínimo da constância
}

/** Minutos estudados em cada dia (só dias com algo registrado). */
export function minutosPorDia(e: Pick<EstadoApp, 'sessoes' | 'log' | 'parametros'>): Map<string, { sessoes: number; log: number }> {
  const m = new Map<string, { sessoes: number; log: number }>()
  for (const s of e.sessoes ?? []) {
    if (s.semDia) continue
    const x = m.get(s.data) ?? { sessoes: 0, log: 0 }
    x.sessoes += s.minutos
    m.set(s.data, x)
  }
  const porQuestao = e.parametros.minPorInedita || 0
  for (const l of e.log) {
    // A planilha do Tec soma de uma vez questões de vários dias: não vira tempo estimado do dia.
    if (l.obs === 'Tec (planilha)') continue
    const x = m.get(l.data) ?? { sessoes: 0, log: 0 }
    x.log += l.resolvidas * porQuestao
    m.set(l.data, x)
  }
  return m
}

export function diaDeEstudo(mapa: ReturnType<typeof minutosPorDia>, data: string, minimo: number): DiaDeEstudo {
  const x = mapa.get(data)
  const sessoes = x?.sessoes ?? 0
  const log = Math.round(x?.log ?? 0)
  const minutos = Math.max(sessoes, log)
  return { data, minutos, sessoes, estimado: sessoes === 0 && log > 0, conta: minutos >= minimo && minutos > 0 }
}

/** Os últimos `n` dias até hoje (o mais antigo primeiro). */
export function faixaConstancia(e: Pick<EstadoApp, 'sessoes' | 'log' | 'parametros'>, hoje: string, n = 30): DiaDeEstudo[] {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  return Array.from({ length: n }, (_, i) => diaDeEstudo(mapa, somarDias(hoje, i - n + 1), minimo))
}

export interface Sequencias {
  atual: number // dias seguidos até hoje (ou até ontem, se hoje ainda não contou)
  recorde: number
  hojeConta: boolean
}

export function sequencias(e: Pick<EstadoApp, 'sessoes' | 'log' | 'parametros'>, hoje: string): Sequencias {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  const conta = (d: string) => diaDeEstudo(mapa, d, minimo).conta
  const hojeConta = conta(hoje)
  let atual = 0
  for (let d = hojeConta ? hoje : somarDias(hoje, -1); conta(d); d = somarDias(d, -1)) atual++
  const datas = [...mapa.keys()].filter((d) => d <= hoje && conta(d)).sort()
  let recorde = 0
  let corrida = 0
  let anterior = ''
  for (const d of datas) {
    corrida = anterior && somarDias(anterior, 1) === d ? corrida + 1 : 1
    recorde = Math.max(recorde, corrida)
    anterior = d
  }
  return { atual, recorde: Math.max(recorde, atual), hojeConta }
}

export interface ResumoTopo {
  hoje: number // min
  mes: number // min
  acertoMes: number | null
  questoesMes: number
  editalPct: number
  editalVistos: number
  editalTotal: number
}

/** Os três números do topo do Hoje: tempo, acerto e edital. */
export function resumoTopo(e: EstadoApp, hoje: string): ResumoTopo {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  const inicioMes = `${hoje.slice(0, 8)}01`
  let mes = 0
  for (const d of mapa.keys()) if (d >= inicioMes && d <= hoje) mes += diaDeEstudo(mapa, d, minimo).minutos
  const t = totais(e.log.filter((l) => l.data >= inicioMes && l.data <= hoje))
  const c = contar(e.editalItens, e.edital, itensComQuestoes(e))
  const total = e.editalItens.length
  return {
    hoje: diaDeEstudo(mapa, hoje, minimo).minutos,
    mes,
    acertoMes: t.pct,
    questoesMes: t.resolvidas,
    editalPct: pctVisto(c),
    editalVistos: total - c['Não visto'],
    editalTotal: total,
  }
}

export const fmtMin = (min: number) => {
  const m = Math.round(min)
  if (m < 60) return `${m}min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`
}

// ---------- metas da semana ----------

export interface GiroNaMeta {
  numero: number
  batida: boolean | null // null = em andamento
  rotulo: string
}

/** Um giro bate a meta quando todas as matérias chegam ao mínimo. */
export function giroBateu(g: GiroFechado): boolean {
  if (g.concluidas !== undefined) return g.concluidas >= g.totalMaterias
  if (g.feitas !== undefined && g.meta !== undefined) return g.feitas >= g.meta
  return false
}

/** Os últimos giros fechados (o mais antigo primeiro) e o atual. */
export function giroAGiro(e: EstadoApp, n = 5): GiroNaMeta[] {
  const fechados = e.historico.slice(-n).map((g) => ({ numero: g.numero, batida: giroBateu(g), rotulo: `G${g.numero}` }))
  return [...fechados, { numero: e.giro.numero, batida: null, rotulo: `G${e.giro.numero}` }]
}

export interface DiaDaSemana {
  data: string
  rotulo: string // SEG, TER…
  minutos: number
  estimado: boolean
  futuro: boolean
}

const SIGLAS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']

/** Os 7 dias do giro atual (a partir do início do giro), com os minutos de cada um. */
export function diasDoGiro(e: EstadoApp, hoje: string): DiaDaSemana[] {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  const inicio = e.giro.inicio
  const n = Math.max(7, Math.min(14, Math.floor((paraUTC(hoje) - paraUTC(inicio)) / 86_400_000) + 1))
  return Array.from({ length: n }, (_, i) => {
    const data = somarDias(inicio, i)
    const d = diaDeEstudo(mapa, data, minimo)
    return { data, rotulo: SIGLAS[new Date(paraUTC(data)).getUTCDay()], minutos: d.minutos, estimado: d.estimado, futuro: data > hoje }
  })
}

// ---------- recortes por período (Painel) ----------

export type Periodo = 7 | 30 | 90 | 'tudo'

export interface TempoNoPeriodo {
  inicio: string
  dias: number // dias no período
  diasEstudados: number
  constancia: number // 0 a 1
  minutos: number // só sessões
  mediaPorDiaEstudado: number
  porMateria: { materiaId: string | null; nome: string; minutos: number }[]
  porFrente: { frente: FrenteSessao; minutos: number }[]
  semanas: { inicio: string; minutos: number }[]
}

export function tempoNoPeriodo(e: EstadoApp, hoje: string, periodo: Periodo): TempoNoPeriodo {
  const comDia = (e.sessoes ?? []).filter((s) => !s.semDia)
  const datas = [...comDia.map((s) => s.data), ...e.log.map((l) => l.data)].sort()
  const primeiro = datas[0] ?? hoje
  const inicio = periodo === 'tudo' ? primeiro : somarDias(hoje, -(periodo - 1))
  const dias = Math.max(1, Math.floor((paraUTC(hoje) - paraUTC(inicio)) / 86_400_000) + 1)
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  let diasEstudados = 0
  for (let i = 0; i < dias; i++) if (diaDeEstudo(mapa, somarDias(inicio, i), minimo).conta) diasEstudados++
  const ss = comDia.filter((s) => s.data >= inicio && s.data <= hoje)
  const minutos = ss.reduce((s, x) => s + x.minutos, 0)
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
  const pm = new Map<string, number>()
  const pf = new Map<FrenteSessao, number>()
  for (const s of ss) {
    const k = s.materiaId ?? 'erros'
    pm.set(k, (pm.get(k) ?? 0) + s.minutos)
    pf.set(s.frente, (pf.get(s.frente) ?? 0) + s.minutos)
  }
  const diasComSessao = new Set(ss.map((s) => s.data)).size
  // semanas de 7 dias contadas para trás a partir de hoje
  const nSem = Math.min(13, Math.ceil(dias / 7))
  const semanas = Array.from({ length: nSem }, (_, i) => {
    const ini = somarDias(hoje, -7 * (nSem - i) + 1)
    const fim = somarDias(ini, 6)
    return { inicio: ini, minutos: ss.filter((s) => s.data >= ini && s.data <= fim).reduce((a, x) => a + x.minutos, 0) }
  })
  return {
    inicio,
    dias,
    diasEstudados,
    constancia: diasEstudados / dias,
    minutos,
    mediaPorDiaEstudado: diasComSessao ? minutos / diasComSessao : 0,
    porMateria: [...pm]
      .map(([k, minutos]) => ({ materiaId: k === 'erros' ? null : k, nome: k === 'erros' ? 'Caderno de erros' : (nomes.get(k) ?? k), minutos }))
      .sort((a, b) => b.minutos - a.minutos),
    porFrente: (['nucleo', 'cauda', 'revisao', 'erros'] as FrenteSessao[]).map((f) => ({ frente: f, minutos: pf.get(f) ?? 0 })).filter((x) => x.minutos > 0),
    semanas,
  }
}

export const NOME_FRENTE: Record<FrenteSessao, string> = {
  nucleo: 'Questões (núcleo)',
  cauda: 'Questões (cauda)',
  revisao: 'Revisão de teoria',
  erros: 'Caderno de erros',
}
