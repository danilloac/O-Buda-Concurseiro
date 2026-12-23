import { diasEntre } from './datas'
import { diasEntre as diasDoPeriodo } from './evolucao'
import { acertoDaMateria } from './giro'
import { totais } from './log'
import type { DesafioCiclo, EstadoApp, LogQuestao } from './tipos'

// Desafio do ciclo: uma meta por vez, criada a partir do ponto mais fraco (tópico ou matéria
// com acerto abaixo da meta). Só valem os registros feitos a partir do dia em que foi criado.

export const QUESTOES_TOPICO = 20
export const QUESTOES_MATERIA = 30
export const DIAS_CONSTANCIA = 5
/** Mínimo de questões para um tópico ou matéria contar como "ponto fraco". */
export const MIN_TOPICO = 8
export const MIN_MATERIA = 15

const norm = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()

export interface PontoFraco {
  tipo: 'topico' | 'materia'
  materiaId: string
  topico?: string
  resolvidas: number
  pct: number
}

/** Pontos fracos do mais fraco ao menos fraco: tópicos primeiro (mais concretos), depois matérias. */
export function pontosFracos(e: EstadoApp): PontoFraco[] {
  const meta = e.parametros.metaAcerto
  const doCiclo = new Set(e.materias.filter((m) => m.entraNoGiro).map((m) => m.id))
  const porTopico = new Map<string, { materiaId: string; topico: string; linhas: LogQuestao[] }>()
  for (const l of e.log) {
    if (!doCiclo.has(l.materiaId) || !l.topico.trim() || l.resolvidas <= 0) continue
    const chave = `${l.materiaId}|${norm(l.topico)}`
    const g = porTopico.get(chave) ?? { materiaId: l.materiaId, topico: l.topico.trim(), linhas: [] }
    g.linhas.push(l)
    porTopico.set(chave, g)
  }
  const topicos: PontoFraco[] = []
  for (const g of porTopico.values()) {
    const t = totais(g.linhas)
    if (t.pct !== null && t.resolvidas >= MIN_TOPICO && t.pct < meta) topicos.push({ tipo: 'topico', materiaId: g.materiaId, topico: g.topico, resolvidas: t.resolvidas, pct: t.pct })
  }
  topicos.sort((a, b) => a.pct - b.pct || b.resolvidas - a.resolvidas)

  const materias: PontoFraco[] = []
  for (const m of e.materias) {
    if (!m.entraNoGiro) continue
    const { resolvidas, acertos } = acertoDaMateria(m, e.log, e.historicoBase)
    if (resolvidas >= MIN_MATERIA && acertos / resolvidas < meta) materias.push({ tipo: 'materia', materiaId: m.id, resolvidas, pct: acertos / resolvidas })
  }
  materias.sort((a, b) => a.pct - b.pct || b.resolvidas - a.resolvidas)
  return [...topicos.slice(0, 5), ...materias.slice(0, 3)]
}

/** Acerto a alcançar: um passo acima do atual (cerca de 10 pontos), em múltiplos de 5%, sem passar da meta do plano. */
export function alvoDoDesafio(pctAtual: number, metaAcerto: number): number {
  const passo = Math.ceil((pctAtual + 0.1) * 20) / 20
  return Math.min(metaAcerto, Math.max(0.6, passo))
}

const novoId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

/** Monta o desafio do ciclo. `trocas` pula para o próximo ponto fraco; sem pontos fracos vira um desafio de constância. */
export function montarDesafio(e: EstadoApp, hoje: string, trocas = 0): DesafioCiclo {
  const fracos = pontosFracos(e)
  const base = { id: novoId(), giro: e.giro.numero, criadoEm: hoje, trocas }
  if (fracos.length === 0) return { ...base, tipo: 'constancia', meta: DIAS_CONSTANCIA }
  const p = fracos[trocas % fracos.length]
  const alvo = alvoDoDesafio(p.pct, e.parametros.metaAcerto)
  return p.tipo === 'topico'
    ? { ...base, tipo: 'topico', materiaId: p.materiaId, topico: p.topico, meta: QUESTOES_TOPICO, alvo }
    : { ...base, tipo: 'materia', materiaId: p.materiaId, meta: QUESTOES_MATERIA, alvo }
}

/** O desafio que vale agora: o último, se foi criado neste ciclo. */
export function desafioAtual(e: Pick<EstadoApp, 'desafios' | 'giro'>): DesafioCiclo | null {
  const d = (e.desafios ?? [])[(e.desafios ?? []).length - 1]
  return d && d.giro === e.giro.numero ? d : null
}

/** O último desafio, de ciclo anterior e sem cumprir (para avisar que passou). */
export function desafioPerdido(e: Pick<EstadoApp, 'desafios' | 'giro'>): DesafioCiclo | null {
  const d = (e.desafios ?? [])[(e.desafios ?? []).length - 1]
  return d && d.giro < e.giro.numero && !d.cumpridoEm ? d : null
}

export interface ProgressoDesafio {
  feito: number
  meta: number
  /** Acerto nas questões do desafio; null sem questões ou na constância. */
  pct: number | null
  alvo: number | null
  /** 0 a 1, para a barra. */
  fracao: number
  cumprido: boolean
  /** Resolveu as questões mas o acerto ainda está abaixo do alvo. */
  faltaAcerto: boolean
  /** Questões certas que faltam para chegar ao alvo, se continuar acertando tudo. */
  faltaAcertos: number
}

export function progressoDoDesafio(e: Pick<EstadoApp, 'log' | 'sessoes' | 'parametros' | 'folgas'>, d: DesafioCiclo, hoje: string): ProgressoDesafio {
  if (d.tipo === 'constancia') {
    const dias = hoje >= d.criadoEm ? diasDoPeriodo(e, d.criadoEm, hoje).filter((x) => x.conta).length : 0
    return { feito: Math.min(dias, d.meta), meta: d.meta, pct: null, alvo: null, fracao: Math.min(1, dias / d.meta), cumprido: dias >= d.meta, faltaAcerto: false, faltaAcertos: 0 }
  }
  const alvoTopico = d.topico ? norm(d.topico) : null
  const linhas = e.log.filter((l) => l.data >= d.criadoEm && l.materiaId === d.materiaId && (alvoTopico === null || norm(l.topico) === alvoTopico))
  const t = totais(linhas)
  const alvo = d.alvo ?? 0.7
  const bateuQuestoes = t.resolvidas >= d.meta
  const bateuAcerto = t.pct !== null && t.pct >= alvo
  // Quantas certas seguidas faltam: (acertos + x) / (resolvidas + x) >= alvo.
  const faltaAcertos = bateuAcerto || alvo >= 1 ? 0 : Math.max(0, Math.ceil((alvo * t.resolvidas - t.acertos) / (1 - alvo)))
  return {
    feito: Math.min(t.resolvidas, d.meta),
    meta: d.meta,
    pct: t.pct,
    alvo,
    fracao: Math.min(1, t.resolvidas / d.meta),
    cumprido: bateuQuestoes && bateuAcerto,
    faltaAcerto: bateuQuestoes && !bateuAcerto,
    faltaAcertos,
  }
}

/** Cria o desafio deste ciclo (a menos que já exista um). */
export function criarDesafio(e: EstadoApp, hoje: string): EstadoApp {
  if (desafioAtual(e)) return e
  return { ...e, desafios: [...(e.desafios ?? []), montarDesafio(e, hoje)] }
}

/** Troca o desafio em andamento pelo próximo ponto fraco. Um desafio cumprido não se troca. */
export function trocarDesafio(e: EstadoApp, hoje: string): EstadoApp {
  const atual = desafioAtual(e)
  if (!atual || atual.cumpridoEm) return e
  const novo = montarDesafio(e, hoje, atual.trocas + 1)
  return { ...e, desafios: [...(e.desafios ?? []).slice(0, -1), novo] }
}

/** Marca como cumprido o desafio atual quando a meta foi batida. Devolve o mesmo estado se nada mudou. */
export function concluirDesafio(e: EstadoApp, hoje: string): EstadoApp {
  const d = desafioAtual(e)
  if (!d || d.cumpridoEm || !progressoDoDesafio(e, d, hoje).cumprido) return e
  return { ...e, desafios: (e.desafios ?? []).map((x) => (x.id === d.id ? { ...x, cumpridoEm: hoje } : x)) }
}

export const desafiosCumpridos = (e: Pick<EstadoApp, 'desafios'>) => (e.desafios ?? []).filter((d) => d.cumpridoEm).length

/** Ainda dá tempo? Dias desde a criação (para o texto "há N dias"). */
export const diasDesdeCriacao = (d: DesafioCiclo, hoje: string) => Math.max(0, diasEntre(d.criadoEm, hoje))
