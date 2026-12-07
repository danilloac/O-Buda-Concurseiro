import { errosPorMateria } from './erros'
import { arred, ehLeve, nivelDaMateria } from './giro'
import type { PlanoDoDia } from './giro'
import type { BlocosDaFila, ItemFila } from './sessoes'
import type { EstadoApp, SessaoEstudo } from './tipos'

// Caderno de erros e revisões são longos demais para caber num dia. Aqui eles
// viram "a parte de hoje": um pedaço do caderno de erros (girando entre as
// matérias dia após dia) e algumas revisões (as agendadas vencidas primeiro,
// depois os tópicos da fila de teoria revisados há mais tempo).

const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export interface FeitoHoje {
  ineditas: number
  erros: number
  revisao: number
}

/** Minutos já registrados hoje em cada frente. */
export function feitoHoje(sessoes: SessaoEstudo[] | undefined, hoje: string): FeitoHoje {
  const f: FeitoHoje = { ineditas: 0, erros: 0, revisao: 0 }
  for (const s of sessoes ?? []) {
    if (s.data !== hoje) continue
    if (s.frente === 'erros') f.erros += s.minutos
    else if (s.frente === 'revisao') f.revisao += s.minutos
    else f.ineditas += s.minutos
  }
  return f
}

export interface PedacoErros {
  materiaId: string
  nome: string
  questoes: number
  /** Quando a matéria sozinha não cabe num dia: "1 de 3". */
  fatia?: string
}

export interface ParteErros {
  numero: number // 1…total
  total: number
  pedacos: PedacoErros[]
  questoes: number // erros desta parte
  noCaderno: number // erros no caderno todo
}

/**
 * Divide o caderno de erros (última leitura do Tec) em partes que cabem no tempo
 * de erros de um dia, começando pelas matérias em que mais erra para o peso.
 */
export function partesDoCaderno(estado: EstadoApp, minutosDoDia: number): Omit<ParteErros, 'numero'>[] {
  const cap = Math.max(1, Math.floor(minutosDoDia / Math.max(0.5, estado.parametros.minPorErro || 1.5)))
  const nome = (id: string) => estado.materias.find((m) => m.id === id)?.nome ?? id
  const linhas = errosPorMateria(estado.errosTec).filter((l) => l.noCaderno > 0)
  const noCaderno = linhas.reduce((s, l) => s + l.noCaderno, 0)
  const partes: PedacoErros[][] = []
  let atual: PedacoErros[] = []
  let soma = 0
  const fechar = () => {
    if (atual.length) partes.push(atual)
    atual = []
    soma = 0
  }
  for (const l of linhas) {
    if (l.noCaderno > cap) {
      // Matéria grande: vira várias partes só dela.
      fechar()
      const n = Math.ceil(l.noCaderno / cap)
      for (let i = 0; i < n; i++) {
        const q = i < n - 1 ? cap : l.noCaderno - cap * (n - 1)
        partes.push([{ materiaId: l.materiaId, nome: nome(l.materiaId), questoes: q, fatia: `${i + 1} de ${n}` }])
      }
      continue
    }
    if (soma + l.noCaderno > cap) fechar()
    atual.push({ materiaId: l.materiaId, nome: nome(l.materiaId), questoes: l.noCaderno })
    soma += l.noCaderno
  }
  fechar()
  return partes.map((p) => ({ total: partes.length, pedacos: p, questoes: p.reduce((s, x) => s + x.questoes, 0), noCaderno }))
}

/**
 * A parte do caderno de erros de hoje. Avança uma parte a cada dia em que você
 * fez caderno de erros (dia sem erros não pula parte) e volta ao começo no fim.
 */
export function parteDeHoje(estado: EstadoApp, minutosDoDia: number, hoje: string): ParteErros | null {
  const partes = partesDoCaderno(estado, minutosDoDia)
  if (!partes.length) return null
  const dias = new Set((estado.sessoes ?? []).filter((s) => s.frente === 'erros' && s.data < hoje).map((s) => s.data))
  const i = dias.size % partes.length
  return { ...partes[i], numero: i + 1 }
}

export function textoDaParte(p: ParteErros): string {
  const nomes = p.pedacos.map((x) => (x.fatia ? `${x.nome} (${x.fatia})` : x.nome))
  const lista = nomes.length > 2 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes.join(' e ')
  return `${lista} · ${p.questoes} ${p.questoes === 1 ? 'erro' : 'erros'}`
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
    const parte = parteDeHoje(estado, plano.erros, hoje)
    erros = {
      chave: 'erros',
      frente: 'erros',
      titulo: 'Caderno de erros',
      detalhe: parte ? `Parte ${parte.numero} de ${parte.total}: ${textoDaParte(parte)}` : 'Refazer as questões erradas',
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
