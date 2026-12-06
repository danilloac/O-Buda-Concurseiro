import { definirErros, somarMinutos, type ItemUrgencia, type PlanoDoDia } from './giro'
import type { EstadoApp, FrenteSessao, SessaoEstudo } from './tipos'

// Sessões de estudo com data (v9). Cada registro (folha Registrar ou modo foco)
// vira uma sessão e, se a data cai no giro atual, soma os minutos no giro,
// exatamente como antes. As sessões alimentam constância e histórico diário.

const novoId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export interface NovaSessao {
  data: string
  materiaId: string | null
  frente: FrenteSessao
  minutos: number
  topico?: string
  obs?: string
  origem?: SessaoEstudo['origem']
}

/** A data cai no giro atual? (do início do giro em diante) */
export const noGiroAtual = (e: Pick<EstadoApp, 'giro'>, data: string) => data >= e.giro.inicio

/** Guarda a sessão e soma no giro atual quando a data é do giro. */
export function registrarSessao(e: EstadoApp, n: NovaSessao): EstadoApp {
  const minutos = Math.max(0, Math.round(n.minutos))
  if (minutos <= 0) return e
  const conta = noGiroAtual(e, n.data)
  const sessao: SessaoEstudo = {
    id: novoId(),
    data: n.data,
    materiaId: n.frente === 'erros' ? null : n.materiaId,
    frente: n.frente,
    minutos,
    topico: (n.topico ?? '').trim(),
    obs: (n.obs ?? '').trim(),
    origem: n.origem ?? 'registro',
    giro: conta ? e.giro.numero : 0,
  }
  let novo: EstadoApp = { ...e, sessoes: [...(e.sessoes ?? []), sessao] }
  if (conta) {
    if (n.frente === 'erros') novo = definirErros(novo, (novo.giro.errosMin ?? 0) + minutos)
    else if (n.materiaId) novo = somarMinutos(novo, n.materiaId, n.frente, minutos)
  }
  return novo
}

/** A sessão tem um dia de verdade? (as "sem dia" contam no giro, mas não na constância nem no dia a dia) */
export const comDia = (s: SessaoEstudo) => !s.semDia

/** Minutos registrados em sessões num dia. */
export function minutosNoDia(sessoes: SessaoEstudo[], data: string): number {
  return sessoes.reduce((s, x) => (x.data === data && comDia(x) ? s + x.minutos : s), 0)
}

// ---------- fila "Próximo estudo" ----------

export interface ItemFila {
  chave: string
  frente: FrenteSessao
  materiaId?: string
  titulo: string
  detalhe: string
  minutos: number
  /** Tópico já preenchido ao registrar (revisões). */
  topico?: string
}

/** Caderno de erros e revisões já fatiados para hoje (ver blocosDoDia.ts). */
export interface BlocosDaFila {
  erros?: ItemFila | null
  revisoes?: ItemFila[]
}

/**
 * A sequência do dia, na ordem do plano: as inéditas de cada matéria (ordem do giro),
 * com a parte de hoje do caderno de erros e as revisões do dia intercaladas entre elas
 * (para não ficarem escondidas no fim). Itens já pulados hoje vão para o fim.
 * Sem plano para hoje (sem horas ou giro no máximo), usa "O que fazer agora".
 */
export function filaDoDia(
  plano: PlanoDoDia,
  urgencias: ItemUrgencia[],
  revisaoMateriaId: string | undefined,
  pulados: string[] = [],
  blocos?: BlocosDaFila,
): ItemFila[] {
  const materias: ItemFila[] = []
  for (const m of plano.materias) {
    const parte: FrenteSessao = m.nucleo > 0 || !m.cauda ? 'nucleo' : 'cauda'
    materias.push({
      chave: `m:${m.materia.id}`,
      frente: parte,
      materiaId: m.materia.id,
      titulo: m.materia.nome,
      detalhe: m.materia.temCauda ? (m.cauda && m.nucleo ? `Questões do núcleo, depois ${m.cauda} min de cauda` : parte === 'cauda' ? 'Questões da cauda' : 'Questões do núcleo') : 'Questões inéditas',
      minutos: m.minutos,
    })
  }
  const extras: ItemFila[] = []
  if (blocos) {
    if (blocos.erros) extras.push(blocos.erros)
    extras.push(...(blocos.revisoes ?? []))
  } else {
    if (plano.erros > 0) extras.push({ chave: 'erros', frente: 'erros', titulo: 'Caderno de erros', detalhe: 'Refazer as questões erradas', minutos: plano.erros })
    if (plano.revisao > 0 && plano.topicos.length > 0) {
      const t = plano.topicos[0]
      extras.push({ chave: 'revisao', frente: 'revisao', materiaId: revisaoMateriaId, titulo: `Revisão: ${t.materia}`, detalhe: t.topico, minutos: plano.revisao })
    }
  }
  // Sem matérias no plano de hoje (dia sem horas ou giro no máximo): o que falta para o mínimo.
  let base = materias
  if (!base.length && (plano.minutosTotais === 0 || extras.length === 0)) {
    base = []
    for (const u of urgencias) {
      const frente: FrenteSessao = u.tipo === 'erros' ? 'erros' : u.tipo === 'revisao' ? 'revisao' : u.tipo === 'cauda' ? 'cauda' : 'nucleo'
      if (frente === 'revisao' && !revisaoMateriaId) continue
      // Erros e revisão já vêm fatiados nos blocos do dia.
      if (frente === 'erros' && extras.some((x) => x.frente === 'erros')) continue
      if (frente === 'revisao' && extras.some((x) => x.frente === 'revisao')) continue
      base.push({
        chave: u.materia ? `u:${u.materia.id}:${frente}` : `u:${frente}`,
        frente,
        materiaId: frente === 'revisao' ? revisaoMateriaId : u.materia?.id,
        titulo: u.rotulo.replace(' — ', ': '),
        detalhe: `Faltam ${u.faltam} min para o mínimo da semana`,
        minutos: Math.max(5, Math.min(60, Math.round(u.faltam / 5) * 5)),
      })
    }
  }
  // Uma matéria, um bloco (erros ou revisão), outra matéria, outro bloco…
  const itens: ItemFila[] = []
  const resto = [...base]
  if (resto.length) itens.push(resto.shift()!)
  for (const x of extras) {
    itens.push(x)
    if (resto.length) itens.push(resto.shift()!)
  }
  itens.push(...resto)
  const pul = new Set(pulados)
  return [...itens.filter((x) => !pul.has(x.chave)), ...pulados.map((c) => itens.find((x) => x.chave === c)).filter((x): x is ItemFila => !!x)]
}

/** Tira a sessão e, se ela somou no giro atual, desconta os minutos do giro. */
export function removerSessao(e: EstadoApp, id: string): EstadoApp {
  const s = (e.sessoes ?? []).find((x) => x.id === id)
  if (!s) return e
  let novo: EstadoApp = { ...e, sessoes: e.sessoes.filter((x) => x.id !== id) }
  if (s.giro === e.giro.numero) {
    if (s.frente === 'erros') novo = definirErros(novo, Math.max(0, (novo.giro.errosMin ?? 0) - s.minutos))
    else if (s.materiaId) {
      const atual = novo.giro.marcacoes[s.materiaId]?.[s.frente] ?? 0
      novo = somarMinutos(novo, s.materiaId, s.frente, -Math.min(atual, s.minutos))
    }
  }
  return novo
}

// ---------- botões +5/−5 da tela Giro ----------

/**
 * +5/+15/−5 da tela Giro. Somar vira uma sessão de hoje (para aparecer no Dia a dia);
 * tirar desconta das sessões mais recentes dessa matéria e frente no giro e, se não
 * houver sessão, só dos minutos marcados sem data.
 */
export function ajustarNoGiro(e: EstadoApp, materiaId: string | null, frente: FrenteSessao, delta: number, hoje: string): EstadoApp {
  const d = Math.round(delta)
  if (d === 0) return e
  if (d > 0)
    return registrarSessao(e, {
      data: hoje < e.giro.inicio ? e.giro.inicio : hoje,
      materiaId,
      frente,
      minutos: d,
      origem: 'giro',
    })
  const atualGiro = frente === 'erros' ? (e.giro.errosMin ?? 0) : materiaId ? (e.giro.marcacoes[materiaId]?.[frente] ?? 0) : 0
  const tirar = Math.min(atualGiro, -d)
  if (tirar <= 0) return e
  const desta = (s: SessaoEstudo) => s.giro === e.giro.numero && s.frente === frente && (frente === 'erros' || s.materiaId === materiaId)
  // Tira primeiro das sessões mais recentes (o que a pessoa acabou de somar).
  const ordem = (e.sessoes ?? [])
    .map((s, i) => ({ s, i }))
    .filter((x) => desta(x.s))
    .sort((a, b) => (a.s.data === b.s.data ? b.i - a.i : a.s.data < b.s.data ? 1 : -1))
  let resto = tirar
  const novosMin = new Map<string, number>()
  for (const { s } of ordem) {
    if (resto <= 0) break
    const t = Math.min(resto, s.minutos)
    novosMin.set(s.id, s.minutos - t)
    resto -= t
  }
  const sessoes = (e.sessoes ?? []).flatMap((s) => {
    const m = novosMin.get(s.id)
    if (m === undefined) return [s]
    return m > 0 ? [{ ...s, minutos: m }] : []
  })
  const novo: EstadoApp = { ...e, sessoes }
  if (frente === 'erros') return definirErros(novo, atualGiro - tirar)
  return somarMinutos(novo, materiaId!, frente, -tirar)
}

// ---------- minutos do giro sem sessão ----------

export interface MinutosSemData {
  materiaId: string | null // null = caderno de erros
  frente: FrenteSessao
  minutos: number
}

/**
 * Minutos que estão no giro atual mas em nenhuma sessão: vieram da planilha
 * (giro inicial) ou foram marcados no +5 da tela Giro antes de virar sessão.
 */
export function minutosSemData(e: EstadoApp): MinutosSemData[] {
  const emSessao = new Map<string, number>()
  const chave = (m: string | null, f: FrenteSessao) => `${m ?? ''}|${f}`
  for (const s of e.sessoes ?? []) {
    if (s.giro !== e.giro.numero) continue
    const k = chave(s.frente === 'erros' ? null : s.materiaId, s.frente)
    emSessao.set(k, (emSessao.get(k) ?? 0) + s.minutos)
  }
  const fora: MinutosSemData[] = []
  const ordem = [...e.giro.ordem, ...Object.keys(e.giro.marcacoes).filter((id) => !e.giro.ordem.includes(id))]
  for (const id of ordem) {
    const m = e.giro.marcacoes[id]
    if (!m || !e.materias.some((x) => x.id === id)) continue
    for (const f of ['nucleo', 'cauda', 'revisao'] as const) {
      const sobra = (m[f] ?? 0) - (emSessao.get(chave(id, f)) ?? 0)
      if (sobra > 0) fora.push({ materiaId: id, frente: f, minutos: sobra })
    }
  }
  const erros = (e.giro.errosMin ?? 0) - (emSessao.get(chave(null, 'erros')) ?? 0)
  if (erros > 0) fora.push({ materiaId: null, frente: 'erros', minutos: erros })
  return fora
}

/** Tira do giro atual os minutos sem data de uma matéria e frente (apagar no cartão "sem data"). */
export function apagarSemData(e: EstadoApp, x: Pick<MinutosSemData, 'materiaId' | 'frente'>): EstadoApp {
  const item = minutosSemData(e).find((y) => y.materiaId === x.materiaId && y.frente === x.frente)
  if (!item) return e
  if (item.frente === 'erros') return definirErros(e, (e.giro.errosMin ?? 0) - item.minutos)
  return somarMinutos(e, item.materiaId!, item.frente, -item.minutos)
}

/**
 * Corrige minutos sem data como se fossem um registro: saem do giro e voltam
 * como sessão com os dados escolhidos (que soma no giro se a data for do giro).
 */
export function editarSemData(
  e: EstadoApp,
  x: Pick<MinutosSemData, 'materiaId' | 'frente'>,
  m: Pick<SessaoEstudo, 'minutos' | 'data' | 'topico' | 'obs' | 'materiaId' | 'frente'>,
): EstadoApp {
  const sem = apagarSemData(e, x)
  if (sem === e) return e
  return registrarSessao(sem, { ...m, origem: 'giro' })
}

/** Dá uma data aos minutos sem sessão: viram sessões do giro atual, sem somar de novo no giro. */
export function datarMinutosSemData(e: EstadoApp, data: string, semDia = false): EstadoApp {
  const fora = minutosSemData(e)
  if (!fora.length) return e
  const dia = data < e.giro.inicio ? e.giro.inicio : data
  const novas: SessaoEstudo[] = fora.map((x) => ({
    id: novoId(),
    data: dia,
    materiaId: x.materiaId,
    frente: x.frente,
    minutos: x.minutos,
    topico: '',
    obs: semDia ? 'Veio sem dia (planilha ou +5 antigo)' : 'Marcado no giro sem data',
    origem: 'giro',
    giro: e.giro.numero,
    ...(semDia ? { semDia: true } : {}),
  }))
  return { ...e, sessoes: [...(e.sessoes ?? []), ...novas] }
}

/** Dá um dia às sessões "sem dia" do giro atual (continuam no giro). */
export function datarSemDia(e: EstadoApp, data: string): EstadoApp {
  const dia = data < e.giro.inicio ? e.giro.inicio : data
  if (!(e.sessoes ?? []).some((s) => s.semDia)) return e
  return {
    ...e,
    sessoes: e.sessoes.map((s) => {
      if (!s.semDia) return s
      const { semDia: _, ...resto } = s
      return s.giro === e.giro.numero ? { ...resto, data: dia } : resto
    }),
  }
}

const vazia = () => ({ nucleo: 0, cauda: 0, revisao: 0 })

/**
 * Uma fonte só: os minutos do giro atual são a soma das sessões dele. Minutos que estejam
 * só no giro (planilha, +5 antigo) viram sessões "sem dia" no início do giro, e o giro é
 * recalculado a partir das sessões. Devolve o mesmo objeto quando nada muda.
 */
export function alinharGiro(e: EstadoApp): EstadoApp {
  if (!e.giro) return e
  const n = datarMinutosSemData(e, e.giro.inicio, true)
  const marc: Record<string, { nucleo: number; cauda: number; revisao: number }> = {}
  let erros = 0
  for (const s of n.sessoes ?? []) {
    if (s.giro !== n.giro.numero) continue
    if (s.frente === 'erros') erros += s.minutos
    else if (s.materiaId) (marc[s.materiaId] ??= vazia())[s.frente] += s.minutos
  }
  const atual = n.giro.marcacoes
  const ids = new Set([...Object.keys(atual), ...Object.keys(marc)])
  let igual = (n.giro.errosMin ?? 0) === erros
  for (const id of ids) {
    const a = atual[id] ?? vazia()
    const b = marc[id] ?? vazia()
    if ((a.nucleo ?? 0) !== b.nucleo || (a.cauda ?? 0) !== b.cauda || (a.revisao ?? 0) !== b.revisao) igual = false
  }
  if (igual) return n
  return { ...n, giro: { ...n.giro, marcacoes: marc, errosMin: erros } }
}

/** Corrige uma sessão (minutos, data, tópico, comentário), acertando o giro. */
export function editarSessao(e: EstadoApp, id: string, m: Partial<Pick<SessaoEstudo, 'minutos' | 'data' | 'topico' | 'obs' | 'materiaId' | 'frente'>>): EstadoApp {
  const s = (e.sessoes ?? []).find((x) => x.id === id)
  if (!s) return e
  // Sessão de um giro já fechado, no mesmo dia: só corrige os campos. Sem isso, uma sessão
  // do dia em que o giro fechou passaria a somar no giro novo (que começa nesse mesmo dia).
  if (s.giro !== e.giro.numero && (m.data ?? s.data) === s.data) {
    const minutos = Math.max(0, Math.round(m.minutos ?? s.minutos))
    if (minutos <= 0) return removerSessao(e, id)
    const patch: SessaoEstudo = {
      ...s,
      ...m,
      minutos,
      topico: (m.topico ?? s.topico).trim(),
      obs: (m.obs ?? s.obs).trim(),
      materiaId: (m.frente ?? s.frente) === 'erros' ? null : (m.materiaId ?? s.materiaId),
    }
    return { ...e, sessoes: e.sessoes.map((x) => (x.id === id ? patch : x)) }
  }
  const sem = removerSessao(e, id)
  const com = registrarSessao(sem, { ...s, ...m, origem: s.origem })
  if (com === sem) return sem // virou zero minutos: fica apagada
  const nova = com.sessoes[com.sessoes.length - 1]
  // "Sem dia" só deixa de ser quando a data muda.
  const semDia = s.semDia && (m.data ?? s.data) === s.data ? { semDia: true as const } : {}
  // Mantém o id e a posição original na lista.
  const i = e.sessoes.findIndex((x) => x.id === id)
  const lista = com.sessoes.slice(0, -1)
  lista.splice(i, 0, { ...nova, ...semDia, id })
  return { ...com, sessoes: lista }
}
