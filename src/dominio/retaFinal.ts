import { diasEntre } from './datas'
import { provasDoPlano } from './cartaoProva'
import { rascunhoDoEstado } from './importacao'
import { mapaDePontos } from './mapaPontos'
import type { EstadoApp, Prova } from './tipos'

// Modo reta final: nas últimas semanas antes da prova do plano, o dia troca matéria nova por
// caderno de erros, revisão e simulado, e as matérias que ainda entram vêm pela Zona de pontos.
// As regras do balanceamento do dia (até 5 matérias, passada de 15 a 60 min, sem repetir) continuam.

/** Quantos dias antes da prova a reta final começa, quando a pessoa não escolheu outro número. */
export const DIAS_RETA_FINAL = 21
/** Parte do dia que vai para erros e revisão na reta final (o resto vai para as matérias). */
export const PCT_ERROS_RETA = 0.25
export const PCT_REVISAO_RETA = 0.35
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
  return { prova: p.prova, dias: p.dias, pctErros: PCT_ERROS_RETA, pctRevisao: PCT_REVISAO_RETA }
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
