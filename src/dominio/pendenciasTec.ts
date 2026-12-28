import { candidatosDoTopico, definirEquivalencia, resolvedorDeEquivalencias, topicosDoTec, type Candidato } from './equivalencia'
import { pesosNaProva } from './dominioMateria'
import type { EstadoApp } from './tipos'

/**
 * Pendências do mapeamento Tec × edital, ordenadas pelo que mais pesa: questões afetadas × importância da matéria na prova.
 *
 * Um tópico do Tec com questões no Log só entra no cálculo por assunto quando está ligado a um item do edital. As pendências são
 * os tópicos sem ligação. Os que a pessoa marcou "fora do escopo" não são pendência e saem das contas de cobertura.
 */

export type MotivoPendencia = 'sem-item' | 'versao' | 'duvidosa'

export interface PendenciaTec {
  materiaId: string
  materia: string
  topico: string
  /** Questões do Log neste tópico. */
  questoes: number
  /** Peso da matéria na prova, relativo à média (1 = média; sem peso conhecido, 1). */
  importancia: number
  /** Questões afetadas × importância: a ordem das pendências. */
  impacto: number
  motivo: MotivoPendencia
  /** Parecidos para a pessoa escolher (podem ter versão diferente: nesse caso vêm marcados). */
  candidatos: Candidato[]
}

export interface ResumoTec {
  /** Questões do Log em tópicos de matérias com edital. */
  totalQuestoes: number
  vinculadas: number
  foraDoEscopo: number
  pendentes: number
  /** Parte das questões que contam para o edital (vinculadas ÷ (total − fora do escopo)); null sem questões. */
  pctVinculadas: number | null
  pendencias: PendenciaTec[]
}

export function pendenciasDoTec(e: EstadoApp, hoje: string): ResumoTec {
  const resolver = resolvedorDeEquivalencias(e)
  const naProva = pesosNaProva(e, hoje)
  const medias = [...naProva.values()].map((p) => p.questoes).filter((q) => q > 0)
  const media = medias.length ? medias.reduce((s, v) => s + v, 0) / medias.length : 0
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
  const itensDe = new Map<string, typeof e.editalItens>()
  for (const i of e.editalItens) itensDe.set(i.materiaId, [...(itensDe.get(i.materiaId) ?? []), i])

  let total = 0
  let vinculadas = 0
  let fora = 0
  const pendencias: PendenciaTec[] = []
  for (const t of topicosDoTec(e)) {
    const itens = itensDe.get(t.materiaId)
    if (!itens?.length || t.resolvidas <= 0) continue
    total += t.resolvidas
    const eq = resolver(t.materiaId, t.topico)
    if (eq.item) {
      vinculadas += t.resolvidas
      continue
    }
    if (eq.foraDoEscopo) {
      fora += t.resolvidas
      continue
    }
    const candidatos = candidatosDoTopico(itens, t.topico, nomes.get(t.materiaId) ?? '')
    const importancia = media > 0 ? (naProva.get(t.materiaId)?.questoes ?? media) / media : 1
    pendencias.push({
      materiaId: t.materiaId,
      materia: nomes.get(t.materiaId) ?? '',
      topico: t.topico,
      questoes: t.resolvidas,
      importancia,
      impacto: t.resolvidas * importancia,
      motivo: candidatos.some((c) => c.versaoDiferente) ? 'versao' : candidatos.length ? 'duvidosa' : 'sem-item',
      candidatos,
    })
  }
  pendencias.sort((a, b) => b.impacto - a.impacto || b.questoes - a.questoes || a.topico.localeCompare(b.topico))
  const pendentes = pendencias.reduce((s, p) => s + p.questoes, 0)
  const base = total - fora
  return { totalQuestoes: total, vinculadas, foraDoEscopo: fora, pendentes, pctVinculadas: base > 0 ? vinculadas / base : null, pendencias }
}

/** Confirma de uma vez as sugestões automáticas de confiança alta (de uma matéria ou de todas). Devolve quantas ligou. */
export function confirmarSugestoesAltas(e: EstadoApp, materiaId?: string): { estado: EstadoApp; ligados: number } {
  const resolver = resolvedorDeEquivalencias(e)
  let estado = e
  let ligados = 0
  for (const t of topicosDoTec(e)) {
    if (materiaId && t.materiaId !== materiaId) continue
    const eq = resolver(t.materiaId, t.topico)
    if (eq.origem === 'auto' && eq.item && eq.confianca === 'alta') {
      estado = definirEquivalencia(estado, t.materiaId, t.topico, eq.item)
      ligados++
    }
  }
  return { estado, ligados }
}

export const textoDoMotivo: Record<MotivoPendencia, string> = {
  'sem-item': 'Nenhum item do edital parece com este tópico.',
  versao: 'Há item parecido, mas com número ou versão diferente: confira antes de ligar.',
  duvidosa: 'Há itens parecidos, mas nenhum com certeza suficiente para ligar sozinho.',
}
