import { contar, pctVisto } from './edital'
import { totais } from './log'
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
  conta: boolean // chegou ao mínimo da constância
  folga?: boolean // dia de folga marcado (e sem estudo que conte)
}

// ---------- folgas: dias que não quebram a sequência ----------

/** Segunda-feira da semana de uma data. */
export function inicioDaSemana(iso: string): string {
  const dow = new Date(paraUTC(iso)).getUTCDay() // 0 = domingo
  return somarDias(iso, -((dow + 6) % 7))
}
export const limiteDeFolgas = (e: Pick<EstadoApp, 'parametros'>) => Math.max(0, e.parametros.folgasPorSemana ?? 1)
export const ehFolga = (e: Pick<EstadoApp, 'folgas'>, data: string) => (e.folgas ?? []).includes(data)
/** Folgas marcadas na semana (segunda a domingo) da data. */
export function folgasNaSemana(e: Pick<EstadoApp, 'folgas'>, data: string): number {
  const ini = inicioDaSemana(data)
  const fim = somarDias(ini, 6)
  return (e.folgas ?? []).filter((d) => d >= ini && d <= fim).length
}
/** Dá para marcar folga nesse dia? Só de hoje em diante e dentro do limite da semana. */
export function podeMarcarFolga(e: Pick<EstadoApp, 'folgas' | 'parametros'>, data: string, hoje: string): boolean {
  if (data < hoje) return false
  return ehFolga(e, data) || folgasNaSemana(e, data) < limiteDeFolgas(e)
}
/** Marca ou tira a folga de um dia. */
export function alternarFolga<T extends Pick<EstadoApp, 'folgas' | 'parametros'>>(e: T, data: string, hoje: string): T {
  const atual = e.folgas ?? []
  if (atual.includes(data)) return { ...e, folgas: atual.filter((d) => d !== data) }
  if (!podeMarcarFolga(e, data, hoje)) return e
  return { ...e, folgas: [...atual, data].sort() }
}

/** Minutos estudados em cada dia: só os registros (sessões) contam tempo; questões do Log não viram tempo. */
export function minutosPorDia(e: Pick<EstadoApp, 'sessoes'>): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of e.sessoes ?? []) m.set(s.data, (m.get(s.data) ?? 0) + s.minutos)
  return m
}

export function diaDeEstudo(mapa: ReturnType<typeof minutosPorDia>, data: string, minimo: number, folgas: string[] = []): DiaDeEstudo {
  const minutos = mapa.get(data) ?? 0
  const conta = minutos >= minimo && minutos > 0
  return { data, minutos, sessoes: minutos, conta, folga: !conta && folgas.includes(data) }
}

/** Os últimos `n` dias até hoje (o mais antigo primeiro). */
export function faixaConstancia(e: Pick<EstadoApp, 'sessoes' | 'log' | 'parametros' | 'folgas'>, hoje: string, n = 30): DiaDeEstudo[] {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  return Array.from({ length: n }, (_, i) => diaDeEstudo(mapa, somarDias(hoje, i - n + 1), minimo, e.folgas))
}

/** Todos os dias de `de` até `ate` (inclusive), com minutos, folga e se contou. */
export function diasEntre(e: Pick<EstadoApp, 'sessoes' | 'log' | 'parametros' | 'folgas'>, de: string, ate: string): DiaDeEstudo[] {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  const dias: DiaDeEstudo[] = []
  for (let d = de; d <= ate; d = somarDias(d, 1)) dias.push(diaDeEstudo(mapa, d, minimo, e.folgas))
  return dias
}

/** Dia da semana com segunda = 0. */
export function diaDaSemanaSeg(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number)
  return (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7
}

/** Último dia do mês (AAAA-MM-DD) de um mês 1-12. */
export function ultimoDiaDoMes(ano: number, mes: number): string {
  return new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10)
}

export interface Sequencias {
  atual: number // dias seguidos até hoje (ou até ontem, se hoje ainda não contou)
  recorde: number
  hojeConta: boolean
}

export function sequencias(e: Pick<EstadoApp, 'sessoes' | 'log' | 'parametros' | 'folgas'>, hoje: string): Sequencias {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  const folgas = e.folgas ?? []
  const conta = (d: string) => diaDeEstudo(mapa, d, minimo).conta
  // Dia de folga segura a sequência: não soma, mas também não quebra.
  const segura = (d: string) => conta(d) || folgas.includes(d)
  const hojeConta = conta(hoje)
  let atual = 0
  for (let d = segura(hoje) ? hoje : somarDias(hoje, -1); segura(d); d = somarDias(d, -1)) if (conta(d)) atual++
  const datas = [...mapa.keys()].filter((d) => d <= hoje && conta(d)).sort()
  let recorde = 0
  let corrida = 0
  let anterior = ''
  for (const d of datas) {
    let emendou = !!anterior
    for (let x = anterior ? somarDias(anterior, 1) : d; emendou && x < d; x = somarDias(x, 1)) if (!folgas.includes(x)) emendou = false
    corrida = emendou ? corrida + 1 : 1
    recorde = Math.max(recorde, corrida)
    anterior = d
  }
  return { atual, recorde: Math.max(recorde, atual), hojeConta }
}

/** Recado curto e sem cobrança sobre a constância de hoje (ou null se não há o que dizer). */
export function recadoDeConstancia(e: Pick<EstadoApp, 'sessoes' | 'log' | 'parametros' | 'folgas'>, hoje: string): string | null {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  const dia = (d: string) => diaDeEstudo(mapa, d, minimo, e.folgas)
  const h = dia(hoje)
  if (h.conta) return null
  if (h.folga) return 'Hoje é dia de folga: a sequência segue de pé.'
  const o = dia(somarDias(hoje, -1))
  const s = sequencias(e, hoje)
  if (!o.conta && !o.folga && s.atual === 0 && s.recorde > 0) return 'Ontem ficou de fora, e tudo bem. Hoje é um novo dia.'
  return null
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
  const c = contar(e.editalItens, e.edital)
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
  futuro: boolean
}

const SIGLAS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']

/** Sempre 7 dias, um de cada dia da semana: a partir do início do giro; se o giro já passou de 7 dias, os últimos 7 até hoje. */
export function diasDoGiro(e: EstadoApp, hoje: string): DiaDaSemana[] {
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  const seteAtras = somarDias(hoje, -6)
  const inicio = e.giro.inicio < seteAtras ? seteAtras : e.giro.inicio
  return Array.from({ length: 7 }, (_, i) => {
    const data = somarDias(inicio, i)
    const d = diaDeEstudo(mapa, data, minimo)
    return { data, rotulo: SIGLAS[new Date(paraUTC(data)).getUTCDay()], minutos: d.minutos, futuro: data > hoje }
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
  const datas = [...(e.sessoes ?? []).map((s) => s.data), ...e.log.map((l) => l.data)].sort()
  const primeiro = datas[0] ?? hoje
  const inicio = periodo === 'tudo' ? primeiro : somarDias(hoje, -(periodo - 1))
  const dias = Math.max(1, Math.floor((paraUTC(hoje) - paraUTC(inicio)) / 86_400_000) + 1)
  const mapa = minutosPorDia(e)
  const minimo = e.parametros.minConstancia ?? 20
  let diasEstudados = 0
  for (let i = 0; i < dias; i++) if (diaDeEstudo(mapa, somarDias(inicio, i), minimo).conta) diasEstudados++
  const ss = (e.sessoes ?? []).filter((s) => s.data >= inicio && s.data <= hoje)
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
    porFrente: (['nucleo', 'cauda', 'revisao', 'erros', 'aula'] as FrenteSessao[]).map((f) => ({ frente: f, minutos: pf.get(f) ?? 0 })).filter((x) => x.minutos > 0),
    semanas,
  }
}

export const NOME_FRENTE: Record<FrenteSessao, string> = {
  nucleo: 'Questões (núcleo)',
  cauda: 'Questões (cauda)',
  revisao: 'Revisão de teoria',
  erros: 'Caderno de erros',
  aula: 'Aula/Áudio',
}
