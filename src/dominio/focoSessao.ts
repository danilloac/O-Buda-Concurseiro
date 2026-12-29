// Sessão do modo foco: o que fica guardado no aparelho, como recuperar uma sessão salva por versão antiga
// e como concluir sem perder nem duplicar estudo. O relógio em si está em foco.ts; os cálculos do motor não mudam.
import { agendarAutomatico, concluirPelaSessao } from './agendadas'
import * as Rel from './foco'
import { registrar, validar, type Rascunho } from './log'
import { definirPareiEm } from './pareiEm'
import { registrarSessao } from './sessoes'
import type { EstadoApp, FrenteSessao, SessaoEstudo } from './tipos'

/** O que o aparelho guarda da sessão em andamento (chave `buda:foco:v1`). Os campos de tela (minimizado, salvando) não ficam aqui. */
export interface FocoSalvo<P> {
  /** Identifica esta sessão: uma conclusão só grava uma vez, mesmo com dois toques ou duas abas. */
  id: string
  preset: P
  relogio: Rel.Relogio
  /** Minutos já registrados hoje nesta mesma frente quando a sessão começou (microjanelas somam no mesmo objetivo). */
  feitoAntes: number
  /** Objetivo escrito pela pessoa; vazio ou ausente usa o objetivo sugerido. */
  objetivo?: string
}

export const novoFocoId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

/**
 * Lê o que estava guardado, inclusive o formato antigo (preset + relógio + minimizado + salvando, sem id e sem pausa contada).
 * Uma sessão em andamento antes da atualização continua: o relógio mantém o estudo e só ganha os campos novos.
 */
export function recuperarFoco<P extends object>(bruto: unknown, gerarId: () => string = novoFocoId): FocoSalvo<P> | null {
  if (!bruto || typeof bruto !== 'object') return null
  const b = bruto as { id?: unknown; preset?: unknown; relogio?: unknown; feitoAntes?: unknown; objetivo?: unknown }
  const relogio = Rel.normalizar(b.relogio)
  if (!relogio) return null
  const preset = (b.preset && typeof b.preset === 'object' ? b.preset : {}) as P
  const feitoAntes = typeof b.feitoAntes === 'number' && Number.isFinite(b.feitoAntes) && b.feitoAntes >= 0 ? b.feitoAntes : 0
  const objetivo = typeof b.objetivo === 'string' && b.objetivo.trim() ? b.objetivo.trim().slice(0, 140) : undefined
  return { id: typeof b.id === 'string' && b.id ? b.id : gerarId(), preset, relogio, feitoAntes, ...(objetivo ? { objetivo } : {}) }
}

/**
 * Mudou algo que as outras abas precisam saber? O tique do relógio (estudo que cresce) não conta: cada aba calcula o tempo
 * pelas marcas de hora. Só começo, pausa, retomada, troca de modo ou de meta, zerar e fim viram aviso.
 */
export function mudouParaAsOutras(a: FocoSalvo<unknown> | null, b: FocoSalvo<unknown> | null): boolean {
  if (!a || !b) return a !== b
  if (a.id !== b.id) return true
  const x = a.relogio
  const y = b.relogio
  return (
    (a.objetivo ?? '') !== (b.objetivo ?? '') ||
    x.rodando !== y.rodando ||
    x.modo !== y.modo ||
    x.alvoMin !== y.alvoMin ||
    x.focoMin !== y.focoMin ||
    x.pausaMin !== y.pausaMin ||
    x.fase !== y.fase ||
    x.ciclos !== y.ciclos ||
    (x.pausaMs ?? 0) !== (y.pausaMs ?? 0) ||
    y.estudoMs < x.estudoMs // zerou
  )
}

/** Frente do histórico que uma sessão de foco grava (o mesmo critério do registro manual). */
export function frenteDoFoco(alvo: string | undefined, parte: string | undefined): FrenteSessao {
  if (alvo === 'erros') return 'erros'
  if (parte === 'revisao' || alvo === 'revisao') return 'revisao'
  if (parte === 'cauda' || parte === 'aula') return parte
  return 'nucleo'
}

/** Minutos já registrados hoje no mesmo objetivo (mesma matéria e frente; caderno de erros inteiro). */
export function feitoNaFrente(sessoes: SessaoEstudo[] | undefined, hoje: string, materiaId: string | null, frente: FrenteSessao): number {
  let t = 0
  for (const s of sessoes ?? []) {
    if (s.data !== hoje || s.frente !== frente) continue
    if (frente === 'erros' || (s.materiaId ?? null) === materiaId) t += s.minutos
  }
  return t
}

export type ResultadoFoco = 'atingido' | 'parcial' | 'sem-tempo'

export interface Fechamento {
  resultado: ResultadoFoco
  /** Quanto falta da meta da sessão (0 se atingida). */
  faltam: number
  /** Minutos de hoje neste objetivo contando as janelas anteriores e esta. */
  somaHoje: number
}

/** Objetivo atingido ou parcial: a meta da sessão contra o que será salvo; as janelas anteriores do dia entram na soma. */
export function fechamentoDoFoco(metaMin: number, minutos: number, feitoAntes: number): Fechamento {
  const m = Math.max(0, Math.round(minutos))
  const meta = Math.max(0, Math.round(metaMin))
  return {
    resultado: m <= 0 ? 'sem-tempo' : meta > 0 && m < meta ? 'parcial' : 'atingido',
    faltam: Math.max(0, meta - m),
    somaHoje: Math.max(0, Math.round(feitoAntes)) + m,
  }
}

export interface QuestoesDoFoco {
  resolvidas: number
  acertos: number
  refeitas?: number
  acertosRefeitas?: number
  chutes?: number
}

export interface Conclusao {
  focoId: string
  data: string
  hoje: string
  materiaId: string | null // null = caderno de erros
  frente: FrenteSessao
  minutos: number
  topico: string
  obs: string
  questoes?: QuestoesDoFoco | null
  /** undefined = não mexeu no "Parei em". */
  parei?: string
  agendar: boolean
}

/** Mensagem de erro das questões opcionais, ou null. Usa a mesma validação do Log. */
export function validarQuestoes(q: QuestoesDoFoco, c: Pick<Conclusao, 'data' | 'materiaId'>): string | null {
  return validar(rascunho(q, { ...c, topico: '', obs: '' }))
}

function rascunho(q: QuestoesDoFoco, c: Pick<Conclusao, 'data' | 'materiaId' | 'topico' | 'obs'>): Rascunho {
  const r: Rascunho = { data: c.data, materiaId: c.materiaId ?? '', topico: c.topico, resolvidas: q.resolvidas, acertos: q.acertos, obs: c.obs }
  if (q.refeitas !== undefined) {
    r.refeitas = q.refeitas
    r.acertosRefeitas = q.acertosRefeitas ?? 0
  }
  if (q.chutes !== undefined) r.chutes = q.chutes
  return r
}

/**
 * Conclui a sessão de foco: grava o tempo de estudo (sem a pausa), as questões opcionais pelo Log que já existe,
 * o "Parei em" e as revisões. Idempotente: se esta sessão já foi gravada, devolve o estado como está.
 */
export function concluirFoco(e: EstadoApp, c: Conclusao): EstadoApp {
  if ((e.sessoes ?? []).some((s) => s.focoId === c.focoId)) return e
  const ehErros = c.frente === 'erros'
  let n = e
  if (c.minutos > 0)
    n = registrarSessao(n, {
      data: c.data,
      materiaId: ehErros ? null : c.materiaId,
      frente: c.frente,
      minutos: c.minutos,
      topico: c.topico,
      obs: c.obs,
      origem: 'foco',
      focoId: c.focoId,
    })
  if (c.questoes && c.materiaId && !ehErros) n = registrar(n, rascunho(c.questoes, c))
  if (!ehErros && c.materiaId) {
    if (c.parei !== undefined && c.parei.trim()) n = definirPareiEm(n, c.materiaId, c.parei, c.hoje)
    if (c.frente === 'revisao') n = concluirPelaSessao(n, c.materiaId, c.topico, c.data, c.minutos)
    else if (c.agendar && c.minutos > 0) n = agendarAutomatico(n, { materiaId: c.materiaId, topico: c.topico, estudadoEm: c.data }, c.hoje)
  }
  return n
}
