import { chaveItem } from './provasAnteriores'
import type { EstadoApp } from './tipos'

/**
 * Assuntos que entraram no edital por retificação (não estavam na primeira versão guardada). Como nenhuma prova
 * antiga podia cobrá-los, a ausência de contagem NÃO é ausência comprovada: o plano os prevê de modo provisório
 * e reserva um diagnóstico. Sem versões guardadas (ou só uma), não há como saber e a lista é vazia.
 */
export function itensNovos(e: Pick<EstadoApp, 'central' | 'editalItens' | 'materias'>): Set<number> {
  const versoes = [...(e.central?.versoes ?? [])].sort((a, b) => a.numero - b.numero)
  const novos = new Set<number>()
  if (versoes.length < 2) return novos
  const primeira = new Set(versoes[0].itens.map((i) => chaveItem(i.materia, i.texto)))
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
  for (const i of e.editalItens) {
    const materia = nomes.get(i.materiaId)
    if (materia && !primeira.has(chaveItem(materia, i.item))) novos.add(i.n)
  }
  return novos
}

/** nº do item → id da matéria (para repartir a parte provisória pela matéria). */
export const materiaDosItens = (e: Pick<EstadoApp, 'editalItens'>): Map<number, string> => new Map(e.editalItens.map((i) => [i.n, i.materiaId]))
