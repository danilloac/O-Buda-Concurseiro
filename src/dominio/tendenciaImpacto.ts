// Impacto de a tendência valer por padrão: o plano com o critério antigo (soma pura das provas) contra o plano com o
// critério em vigor. Serve ao aviso da primeira vez e a nenhum cálculo: nada aqui é gravado.

import { assuntoSugerido, assuntosDoEstado } from './dominioAssunto'
import { aplicarCriterioDasProvas, provasBancaDe } from './importacao'
import { mapaDoEstado } from './mapaPontos'
import { criterioEfetivo } from './tendencia'
import { criterioPadrao } from './provasAnteriores'
import type { EstadoApp } from './tipos'

export interface MudancaDeTopico {
  materia: string
  texto: string
  antes: number
  depois: number
}

export interface MudancaDeSugestao {
  materia: string
  antes: string
  depois: string
}

export interface ImpactoDaTendencia {
  /** Tópicos cuja previsão de questões mais mudou (maior mudança primeiro). */
  topicos: MudancaDeTopico[]
  /** Matérias em que o assunto que o Hoje sugere é outro. */
  sugestoes: MudancaDeSugestao[]
  /** Quantos tópicos mudaram a previsão em mais de 0,1 questão. */
  mudaram: number
}

export function impactoDaTendencia(e: EstadoApp, hoje: string): ImpactoDaTendencia | null {
  const provas = e.provasAnteriores ?? []
  if (!provas.length) return null
  const banca = provasBancaDe(e)
  const ef = criterioEfetivo(e.criterioProvas, provas, banca, hoje)
  const antes = aplicarCriterioDasProvas({ ...e, criterioProvas: undefined }, criterioPadrao(banca), hoje)
  const depois = aplicarCriterioDasProvas({ ...e, criterioProvas: undefined }, ef.criterio, hoje)
  const esperado = (x: EstadoApp) => new Map(mapaDoEstado(x, hoje).materias.flatMap((m) => m.topicos.map((t) => [`${m.nome}|${t.texto}`, { materia: m.nome, texto: t.texto, v: t.esperado ?? 0 }] as const)))
  const a = esperado(antes)
  const d = esperado(depois)
  const topicos: MudancaDeTopico[] = []
  for (const [k, x] of d) topicos.push({ materia: x.materia, texto: x.texto, antes: a.get(k)?.v ?? 0, depois: x.v })
  topicos.sort((p, q) => Math.abs(q.depois - q.antes) - Math.abs(p.depois - p.antes))
  const mudaram = topicos.filter((t) => Math.abs(t.depois - t.antes) > 0.1).length

  const sugestoes: MudancaDeSugestao[] = []
  const pa = assuntosDoEstado(antes, hoje)
  const pd = assuntosDoEstado(depois, hoje)
  for (const m of e.materias) {
    const x = assuntoSugerido(pa.get(m.id))
    const y = assuntoSugerido(pd.get(m.id))
    if (x && y && x.n !== y.n) sugestoes.push({ materia: m.nome, antes: x.item, depois: y.item })
  }
  return { topicos: topicos.slice(0, 6).filter((t) => Math.abs(t.depois - t.antes) > 0.05), sugestoes, mudaram }
}
