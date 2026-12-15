import { errosPorMateria } from './erros'
import { arred, ehLeve, nivelDaMateria } from './giro'
import type { PlanoDoDia } from './giro'
import type { BlocosDaFila, ItemFila } from './sessoes'
import type { EstadoApp, SessaoEstudo } from './tipos'

// O caderno de erros entra no dia pelo tempo (todas as matérias juntas, em
// ordem aleatória). As revisões são fatiadas: só as que cabem no tempo de hoje
// (as agendadas vencidas primeiro, depois os tópicos da fila de teoria
// revisados há mais tempo).

const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export interface FeitoHoje {
  ineditas: number
  erros: number
  revisao: number
  /** Minutos de inéditas (núcleo, cauda, aula) de hoje em cada matéria. */
  porMateria: Record<string, number>
}

/** Minutos já registrados hoje em cada frente. */
export function feitoHoje(sessoes: SessaoEstudo[] | undefined, hoje: string): FeitoHoje {
  const f: FeitoHoje = { ineditas: 0, erros: 0, revisao: 0, porMateria: {} }
  for (const s of sessoes ?? []) {
    if (s.data !== hoje) continue
    if (s.frente === 'erros') f.erros += s.minutos
    else if (s.frente === 'revisao') f.revisao += s.minutos
    else {
      f.ineditas += s.minutos
      if (s.materiaId) f.porMateria[s.materiaId] = (f.porMateria[s.materiaId] ?? 0) + s.minutos
    }
  }
  return f
}

/** Erros no caderno (última leitura do Tec), de todas as matérias. */
export function errosNoCaderno(estado: EstadoApp): number {
  return errosPorMateria(estado.errosTec).reduce((s, l) => s + Math.max(0, l.noCaderno), 0)
}

/** Texto do caderno de erros: todas as matérias juntas, em ordem aleatória. */
export function textoDoCaderno(estado: EstadoApp): string {
  const n = errosNoCaderno(estado)
  const base = 'Todas as matérias juntas, em ordem aleatória'
  return n > 0 ? `${base} · ${n} ${n === 1 ? 'erro' : 'erros'} no caderno` : base
}

export interface RevisaoDoDia {
  chave: string
  origem: 'agendada' | 'fila'
  materiaId?: string
  materia: string
  topico: string
  /** Agendada: há quantos dias do estudo (1, 7, 30…) e se está atrasada. */
  intervalo?: number
  atrasada?: boolean
  recorrente?: boolean
}

/** Todas as revisões pendentes, na ordem em que entram no dia. */
export function revisoesPendentes(estado: EstadoApp, hoje: string): RevisaoDoDia[] {
  const nome = (id: string) => estado.materias.find((m) => m.id === id)?.nome ?? ''
  const idPorNome = (n: string) => estado.materias.find((m) => sem(m.nome) === sem(n))?.id
  const agendadas = (estado.agendadas ?? [])
    .filter((r) => r.status === 'pendente' && r.data <= hoje && estado.materias.some((m) => m.id === r.materiaId))
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
    .map<RevisaoDoDia>((r) => ({
      chave: `rev:a:${r.id}`,
      origem: 'agendada',
      materiaId: r.materiaId,
      materia: nome(r.materiaId),
      topico: r.topico,
      intervalo: r.intervalo,
      atrasada: r.data < hoje,
    }))
  // Última revisão de cada tópico da fila de teoria (pelas sessões de revisão com tópico).
  const ultima = new Map<string, string>()
  const revistoHoje = new Set<string>()
  for (const s of estado.sessoes ?? []) {
    if (s.frente !== 'revisao' || !s.materiaId || !s.topico || s.data > hoje) continue
    const k = `${s.materiaId}|${sem(s.topico)}`
    if (s.data === hoje) revistoHoje.add(k)
    else if ((ultima.get(k) ?? '') < s.data) ultima.set(k, s.data)
  }
  const jaAgendado = new Set(agendadas.map((a) => `${a.materiaId}|${sem(a.topico)}`))
  const fila = estado.revisao
    .filter((t) => t.status !== 'Compreendido')
    .map((t, i) => {
      const materiaId = idPorNome(t.materia)
      const k = `${materiaId}|${sem(t.topico)}`
      return { t, i, materiaId, k, ultima: ultima.get(k) ?? '' }
    })
    .filter((x) => !jaAgendado.has(x.k) && !revistoHoje.has(x.k))
    .sort((a, b) => (a.ultima < b.ultima ? -1 : a.ultima > b.ultima ? 1 : a.i - b.i))
    .map<RevisaoDoDia>((x) => ({
      chave: `rev:t:${x.t.id}`,
      origem: 'fila',
      materiaId: x.materiaId,
      materia: x.t.materia,
      topico: x.t.topico,
      recorrente: x.t.recorrente,
    }))
  return intercalarRevisoes(estado, [...agendadas, ...fila])
}

/**
 * Mesma regra do ciclo para a sequência da revisão: depois de uma matéria pesada
 * (Dificuldade) vem uma leve (Facilidade), e a mesma matéria não se repete em
 * seguida. Escolhe sempre o primeiro da lista (a prioridade) que respeita isso;
 * se nenhum respeita, segue a prioridade.
 */
export function intercalarRevisoes<T extends { materiaId?: string; materia: string }>(estado: EstadoApp, itens: T[]): T[] {
  const cache = new Map<string, boolean>()
  const leve = (x: T) => {
    const m = estado.materias.find((mm) => mm.id === x.materiaId) ?? estado.materias.find((mm) => sem(mm.nome) === sem(x.materia))
    if (!m) return true
    if (!cache.has(m.id)) cache.set(m.id, ehLeve(nivelDaMateria(m, estado.log, estado.historicoBase)))
    return cache.get(m.id)!
  }
  const chave = (x: T) => x.materiaId ?? sem(x.materia)
  const resto = [...itens]
  const out: T[] = []
  while (resto.length) {
    const ant = out[out.length - 1]
    let k = 0
    if (ant) {
      const outra = (x: T) => chave(x) !== chave(ant)
      const k1 = leve(ant) ? resto.findIndex(outra) : resto.findIndex((x) => outra(x) && leve(x))
      const k2 = k1 < 0 ? resto.findIndex(outra) : k1
      k = k2 < 0 ? 0 : k2
    }
    out.push(resto.splice(k, 1)[0])
  }
  return out
}

export interface RevisoesHoje {
  itens: (RevisaoDoDia & { minutos: number })[]
  pendentes: number
}

/** As revisões que cabem nos minutos de revisão (uma por sessão de revisão). */
export function revisoesDeHoje(estado: EstadoApp, minutos: number, hoje: string): RevisoesHoje {
  const todas = revisoesPendentes(estado, hoje)
  if (minutos <= 0 || !todas.length) return { itens: [], pendentes: todas.length }
  const porSessao = Math.max(5, estado.parametros.minPorRevisao || 30)
  const n = Math.min(todas.length, Math.max(1, Math.round(minutos / porSessao)))
  const cada = Math.max(5, arred(minutos / n))
  return { itens: todas.slice(0, n).map((r) => ({ ...r, minutos: cada })), pendentes: todas.length }
}

const fmtDias = (n: number) => (n === 1 ? '1 dia' : `${n} dias`)

export function detalheDaRevisao(r: RevisaoDoDia): string {
  const t = r.topico || 'Matéria toda'
  if (r.origem === 'fila') return `${t} · fila de teoria${r.recorrente ? ', erro recorrente' : ''}`
  return `${t} · revisão de ${fmtDias(r.intervalo ?? 0)}${r.atrasada ? ', atrasada' : ''}`
}

/**
 * Caderno de erros e revisões já fatiados para a fila de hoje, descontando o que
 * já foi feito hoje. `plano` é o plano do dia com o tempo cheio de erros e revisão.
 */
export function blocosDaFila(estado: EstadoApp, plano: Pick<PlanoDoDia, 'erros' | 'revisao'>, hoje: string): BlocosDaFila {
  const feito = feitoHoje(estado.sessoes, hoje)
  let erros: ItemFila | null = null
  const faltaErros = plano.erros - feito.erros
  if (plano.erros > 0 && faltaErros >= 5) {
    erros = {
      chave: 'erros',
      frente: 'erros',
      titulo: 'Caderno de erros',
      detalhe: textoDoCaderno(estado),
      minutos: Math.max(5, arred(faltaErros)),
    }
  }
  const faltaRevisao = plano.revisao - feito.revisao
  const rev = faltaRevisao >= 5 ? revisoesDeHoje(estado, faltaRevisao, hoje) : { itens: [] }
  const revisoes: ItemFila[] = rev.itens.map((r) => ({
    chave: r.chave,
    frente: 'revisao',
    materiaId: r.materiaId,
    titulo: `Revisão: ${r.materia}`,
    detalhe: detalheDaRevisao(r),
    minutos: r.minutos,
    topico: r.topico,
  }))
  return { erros, revisoes }
}
