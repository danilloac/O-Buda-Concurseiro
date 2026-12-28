import { diasEntre } from './datas'
import { provasDoPlano } from './cartaoProva'
import { rascunhoDoEstado } from './importacao'
import { mapaDePontos } from './mapaPontos'
import { blocoDaMateria, calcularNota } from './notaSimulada'
import type { EstadoApp, Prova } from './tipos'

// Modo reta final: nas últimas semanas antes da prova do plano, o dia dá mais tempo a caderno de erros,
// revisão e simulado, e as matérias que entram são escolhidas pelo retorno: primeiro as dos blocos abaixo
// da nota mínima (eliminatório), depois as de maior ganho de pontos por hora (o mesmo cálculo do Próximo).
// Conteúdo novo não é proibido nem obrigatório: entra se o retorno por hora compensar (ver frasesDaReta).
// As regras do balanceamento do dia (até 5 matérias, passada de 15 a 60 min, sem repetir) continuam.

/** Quantos dias antes da prova a reta final começa, quando a pessoa não escolheu outro número. */
export const DIAS_RETA_FINAL = 21
/**
 * Parte do dia que vai para erros e revisão na reta final (o resto vai para as matérias).
 * Não é mais fixa: parte do piso e sobe com o que está pendente, dentro destes limites.
 *  - Caderno de erros: de 15% a 35% (sobe 1 ponto por erro recorrente no Erros Tec, até 15 pontos).
 *  - Revisão: de 20% a 45% (sobe 3 pontos por revisão marcada atrasada ou para hoje, até 20 pontos,
 *    e mais 5 pontos na última semana). Sem revisão pendente, vai a 0.
 *  - Juntas, erros + revisão nunca passam de 65% do dia: sobram pelo menos 35% para as matérias.
 */
export const PCT_ERROS_MIN_RETA = 0.15
export const PCT_ERROS_MAX_RETA = 0.35
export const PCT_REVISAO_MIN_RETA = 0.2
export const PCT_REVISAO_MAX_RETA = 0.45
export const PCT_ERROS_REVISAO_MAX_RETA = 0.65
/** Última semana: revisão ganha mais espaço. */
export const DIAS_ULTIMA_SEMANA = 7
/** Sem simulado há mais que isso, a reta final pede um. */
export const DIAS_SEM_SIMULADO = 7

export const retaLigada = (e: EstadoApp) => e.parametros.retaFinal !== false
export const diasDaReta = (e: EstadoApp) => Math.max(7, Math.min(60, e.parametros.diasRetaFinal ?? DIAS_RETA_FINAL))

export interface RetaFinal {
  prova: Prova
  /** Dias até a prova (2 em diante: a véspera e o dia têm mensagem própria). */
  dias: number
  pctErros: number
  pctRevisao: number
  /** Por que os percentuais deste dia são estes (aparece no cartão da Hoje). */
  motivoErros: string
  motivoRevisao: string
  /** Matérias de blocos abaixo da nota mínima na Nota simulada (risco eliminatório): id → nome do bloco. */
  emRisco: Record<string, string>
}

/** A prova mais próxima do plano ativo que ainda não passou e tem data. */
export function proximaProva(e: EstadoApp, hoje: string): { prova: Prova; dias: number } | null {
  let melhor: { prova: Prova; dias: number } | null = null
  for (const p of provasDoPlano(e.provas, e.parametros.concurso)) {
    if (!p.data) continue
    const dias = diasEntre(hoje, p.data)
    if (dias < 0) continue
    if (!melhor || dias < melhor.dias) melhor = { prova: p, dias }
  }
  return melhor
}

/** A reta final do plano hoje, ou null (desligada, sem prova com data, longe demais ou na véspera). */
export function retaFinalDe(e: EstadoApp, hoje: string): RetaFinal | null {
  if (!retaLigada(e)) return null
  const p = proximaProva(e, hoje)
  if (!p || p.dias < 2 || p.dias > diasDaReta(e)) return null
  const a = percentuaisDaReta(e, hoje, p.dias)
  return { prova: p.prova, dias: p.dias, ...a, emRisco: materiasEmRisco(e, hoje) }
}

const pctInteiro = (v: number) => Math.round(v * 100)

/** Percentuais de erros e revisão do dia na reta final, com o motivo (limites em PCT_*_RETA). */
export function percentuaisDaReta(e: EstadoApp, hoje: string, dias: number) {
  const recorrentes = (e.errosTec?.materias ?? []).reduce((s, m) => s + (m.recorrentes ?? 0), 0)
  let pctErros = Math.min(PCT_ERROS_MAX_RETA, PCT_ERROS_MIN_RETA + Math.min(0.15, recorrentes * 0.01))
  const agendadas = (e.agendadas ?? []).filter((r) => r.status === 'pendente' && r.data <= hoje).length
  let pctRevisao = Math.min(PCT_REVISAO_MAX_RETA, PCT_REVISAO_MIN_RETA + Math.min(0.2, agendadas * 0.03) + (dias <= DIAS_ULTIMA_SEMANA ? 0.05 : 0))
  pctRevisao = Math.min(PCT_REVISAO_MAX_RETA, pctRevisao)
  if (pctErros + pctRevisao > PCT_ERROS_REVISAO_MAX_RETA) pctErros = Math.max(PCT_ERROS_MIN_RETA, PCT_ERROS_REVISAO_MAX_RETA - pctRevisao)
  const motivoErros =
    recorrentes > 0
      ? `${recorrentes} ${recorrentes === 1 ? 'erro recorrente' : 'erros recorrentes'} no Erros Tec (piso de ${pctInteiro(PCT_ERROS_MIN_RETA)}%, vai até ${pctInteiro(PCT_ERROS_MAX_RETA)}%)`
      : `sem erros recorrentes lidos do Tec: fica no piso de ${pctInteiro(PCT_ERROS_MIN_RETA)}%`
  const motivoRevisao =
    (agendadas > 0 ? `${agendadas} ${agendadas === 1 ? 'revisão marcada atrasada ou para hoje' : 'revisões marcadas atrasadas ou para hoje'}` : 'nenhuma revisão marcada atrasada') +
    (dias <= DIAS_ULTIMA_SEMANA ? ', mais 5 pontos por ser a última semana' : '') +
    ` (piso de ${pctInteiro(PCT_REVISAO_MIN_RETA)}%, vai até ${pctInteiro(PCT_REVISAO_MAX_RETA)}%)`
  return { pctErros, pctRevisao, motivoErros, motivoRevisao }
}

/** Matérias de blocos da prova cuja nota (com dados) está abaixo da nota mínima do bloco. */
export function materiasEmRisco(e: EstadoApp, hoje: string): Record<string, string> {
  const out: Record<string, string> = {}
  const res = calcularNota(e, hoje)
  const abaixo = new Set(res.blocos.filter((b) => b.abaixoDoMinimo).map((b) => b.nome))
  if (!abaixo.size) return out
  for (const m of e.materias) {
    const b = blocoDaMateria(e, m)
    if (abaixo.has(b)) out[m.id] = b
  }
  return out
}

export interface PesoDaMateria {
  /** Parte dos pontos da prova (0 a 1). */
  parte: number
  /** Está na Zona de pontos (as matérias que juntas valem metade da prova). */
  dinheiro: boolean
}

/** Peso de cada matéria (pelo id) no quadro de provas e no edital, o mesmo da tela Pontos da prova. */
export function pesosDasMaterias(e: EstadoApp): Map<string, PesoDaMateria> {
  const mapa = mapaDePontos(rascunhoDoEstado(e).materias)
  const out = new Map<string, PesoDaMateria>()
  for (const m of e.materias) {
    const x = mapa.materias.find((y) => y.nome === m.nome)
    if (x) out.set(m.id, { parte: x.parte, dinheiro: x.dinheiro })
  }
  return out
}

export interface SituacaoSimulado {
  /** Dias desde o último simulado, null se nunca fez. */
  desde: number | null
  precisa: boolean
}

export function situacaoDoSimulado(e: EstadoApp, hoje: string): SituacaoSimulado {
  const datas = (e.simulados ?? []).map((s) => s.data).filter((d) => d && d <= hoje)
  if (!datas.length) return { desde: null, precisa: true }
  const ultimo = datas.reduce((a, b) => (a > b ? a : b))
  const desde = diasEntre(ultimo, hoje)
  return { desde, precisa: desde >= DIAS_SEM_SIMULADO }
}
