import { somarDias } from './evolucao'
import { horasDoDia, linhasDoGiro, resumoDoGiro, temRevisaoPendente } from './giro'
import { minutosNoDia } from './sessoes'
import type { EstadoApp, Parametros, TipoDeDia } from './tipos'

/**
 * Tipos de dia e aviso de meta que não cabe no tempo.
 *
 * O tipo de dia troca só as horas de HOJE (EstadoApp.horasHoje), sem mexer na rotina da semana: amanhã o dia volta ao
 * que a rotina diz. Os minutos de cada tipo têm um padrão (dia cheio 60, normal 120, tranquilo 180) que pode ser
 * editado em Parametros.tiposDeDia. "Sem disponibilidade" zera as horas e não deixa atividade obrigatória.
 */

export const TIPOS_PADRAO = { cheio: 60, normal: 120, tranquilo: 180 } as const

export const NOME_DO_TIPO: Record<TipoDeDia, string> = {
  cheio: 'Dia cheio',
  normal: 'Dia normal',
  tranquilo: 'Dia tranquilo',
  sem: 'Sem disponibilidade',
}

export const TIPOS_DE_DIA: TipoDeDia[] = ['cheio', 'normal', 'tranquilo', 'sem']

/** Minutos de cada tipo de dia (o padrão, ou o que a pessoa editou). */
export function minutosDoTipo(p: Pick<Parametros, 'tiposDeDia'>, tipo: TipoDeDia): number {
  if (tipo === 'sem') return 0
  const v = p.tiposDeDia?.[tipo]
  return typeof v === 'number' && v >= 5 ? Math.min(960, Math.round(v)) : TIPOS_PADRAO[tipo]
}

/** O dia de hoje vira do tipo escolhido. Vale só hoje: a rotina da semana não muda. */
export function definirTipoDeDia(e: EstadoApp, tipo: TipoDeDia, hoje: string): EstadoApp {
  return { ...e, horasHoje: { data: hoje, horas: minutosDoTipo(e.parametros, tipo) / 60, tipo } }
}

/** Guarda os minutos de um tipo de dia (5 a 960). */
export function editarTipoDeDia(e: EstadoApp, tipo: Exclude<TipoDeDia, 'sem'>, minutos: number): EstadoApp {
  const v = Math.min(960, Math.max(5, Math.round(minutos)))
  return { ...e, parametros: { ...e.parametros, tiposDeDia: { ...TIPOS_PADRAO, ...e.parametros.tiposDeDia, [tipo]: v } } }
}

/** Hoje foi marcado "Sem disponibilidade"? */
export const diaSemDisponibilidade = (e: Pick<EstadoApp, 'horasHoje'>, hoje: string): boolean => e.horasHoje?.data === hoje && e.horasHoje.tipo === 'sem'

/** Tipo de dia escolhido para hoje (null = o da rotina ou horas ajustadas à mão). */
export function tipoDeHoje(e: Pick<EstadoApp, 'horasHoje' | 'parametros'>, hoje: string): TipoDeDia | null {
  const h = e.horasHoje
  if (!h || h.data !== hoje || !h.tipo) return null
  // Se as horas foram mexidas depois (±30 min), o tipo deixa de valer.
  return h.tipo === 'sem' ? (h.horas === 0 ? 'sem' : null) : Math.abs(h.horas * 60 - minutosDoTipo(e.parametros, h.tipo)) < 1 ? h.tipo : null
}

// ---------------------------------------------------------------- meta que não cabe

export interface AvisoDeTempo {
  /** Minutos que faltam para os mínimos do Ciclo (matérias, caderno de erros e revisão). */
  falta: number
  /** Minutos livres nos dias da janela, já descontando o que foi registrado hoje e as pausas. */
  disponivel: number
  /** Último dia da janela. */
  ate: string
  /** Dias da janela com tempo disponível. */
  diasComTempo: number
  recomendacoes: string[]
}

const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`)

/**
 * Os mínimos que faltam no Ciclo cabem no tempo que resta? A janela é a semana de referência do Ciclo (7 dias desde o
 * início; se ela já passou, os próximos 7 dias). Só entram dados reais: horas da rotina (ou ajustadas hoje), pausas
 * marcadas e o que já foi registrado hoje. Sem horas fixas na rotina (giroLivre) não há o que comparar e nada é dito.
 * Quando não cabe, recomenda ajustes: horas a somar por dia e as matérias que mais rendem pontos para priorizar.
 */
export function avisoDeTempo(e: EstadoApp, hoje: string, pontosPorHora?: Map<string, number>): AvisoDeTempo | null {
  if (e.parametros.giroLivre) return null
  const linhas = linhasDoGiro(e)
  const resumo = resumoDoGiro(e, linhas)
  const pendentes = linhas
    .map((l) => ({ l, falta: Math.max(0, l.metas.minimo - l.minutos) }))
    .filter((x) => x.falta > 0)
  const errosFalta = Math.max(0, resumo.errosFaixa.minimo - resumo.errosMin)
  const revisaoFalta = temRevisaoPendente(e) ? Math.max(0, resumo.revisaoFaixa.minimo - resumo.revisaoMin) : 0
  const falta = pendentes.reduce((s, x) => s + x.falta, 0) + errosFalta + revisaoFalta
  if (falta <= 0) return null

  const fimRef = e.giro.inicio ? somarDias(e.giro.inicio, 6) : somarDias(hoje, 6)
  const ate = fimRef >= hoje ? fimRef : somarDias(hoje, 6)
  const folgas = new Set(e.folgas ?? [])
  let disponivel = 0
  let diasComTempo = 0
  for (let d = hoje; d <= ate; d = somarDias(d, 1)) {
    if (folgas.has(d)) continue
    const horas = d === hoje && e.horasHoje?.data === hoje ? e.horasHoje.horas : horasDoDia(e.parametros, d)
    const min = Math.max(0, Math.round(horas * 60) - (d === hoje ? minutosNoDia(e.sessoes ?? [], hoje) : 0))
    if (min > 0) diasComTempo++
    disponivel += min
  }
  if (falta <= disponivel) return null

  const recomendacoes: string[] = []
  const deficit = falta - disponivel
  if (diasComTempo > 0) {
    const porDia = Math.ceil(deficit / diasComTempo / 5) * 5
    recomendacoes.push(`Somar cerca de ${fmtMin(porDia)} por dia nos ${diasComTempo} ${diasComTempo === 1 ? 'dia' : 'dias'} com tempo até ${ate.slice(8)}/${ate.slice(5, 7)} fecha a conta.`)
  } else recomendacoes.push(`Não há tempo na rotina até ${ate.slice(8)}/${ate.slice(5, 7)}: libere horas em algum dia, ou aceite levar o que falta para o próximo Ciclo.`)
  if (pontosPorHora && pendentes.length > 1) {
    const ordenadas = pendentes
      .map((x) => ({ nome: x.l.materia.nome, pph: pontosPorHora.get(x.l.materia.id) ?? 0 }))
      .filter((x) => x.pph > 0)
      .sort((a, b) => b.pph - a.pph)
    if (ordenadas.length >= 2) {
      recomendacoes.push(`Com pouco tempo, garanta primeiro o mínimo de ${ordenadas.slice(0, 2).map((x) => x.nome).join(' e ')}, que mais rendem pontos por hora.`)
      const ultimo = ordenadas[ordenadas.length - 1]
      recomendacoes.push(`${ultimo.nome} rende menos por hora: se algo precisar ficar para depois, que seja ela.`)
    }
  }
  return { falta, disponivel, ate, diasComTempo, recomendacoes }
}

/** Frase principal do aviso. */
export const textoDoAviso = (a: AvisoDeTempo): string =>
  `Os mínimos que faltam no Ciclo somam ${fmtMin(a.falta)}, e o tempo livre até ${a.ate.slice(8)}/${a.ate.slice(5, 7)} é ${fmtMin(a.disponivel)}. Não cabe tudo.`
