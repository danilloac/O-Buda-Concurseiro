import { partesDosItens } from './incidencia'
import { resolvedorDeEquivalencias } from './equivalencia'
import { regrasDe, type ResultadoNota } from './notaSimulada'
import type { EstadoApp, ItemEdital } from './tipos'

/**
 * "Onde ganho mais pontos": cada tópico do Log LIGADO a um item do edital vale um pedaço das questões da
 * matéria na prova. Se o acerto nele subir até a meta, a nota simulada sobe quanto? O ranking cruza o peso
 * do item no edital (incidência medida, relevância ou divisão igual provisória), o quanto falta de acerto e
 * o peso da matéria na prova. Tópico sem item do edital NÃO entra: sem ligação não há como saber quanto ele
 * cai, e estimar pelo volume praticado confundiria o que a pessoa estudou com o que a banca cobra. Eles
 * aparecem à parte (`topicosSemLigacao`), com a ação de ligar em Tec × edital.
 */

export const MINIMO_QUESTOES_PONTOS = 5

/**
 * De onde vem o peso do tópico. Só do edital (item ligado pelo Tec × edital): o volume de questões que a
 * pessoa resolveu mede o que ela praticou, nunca quanto a banca cobra, então não vira peso.
 */
export type FontePeso = 'edital'

export interface LinhaPontos {
  chave: string
  materiaId: string
  materia: string
  topico: string
  resolvidas: number
  acertos: number
  pct: number
  /** Parte do tópico na matéria (0 a 1). */
  parte: number
  fonte: FontePeso
  item: ItemEdital | null
  /** Questões da prova estimadas para o tópico. */
  questoes: number
  /** Quanto a nota final (0 a 10) sobe se o tópico chegar à meta de acerto. */
  ganho: number
  /** % da matéria se este tópico chegar à meta (para simular na Nota simulada). */
  pctMateriaSimulado: number | null
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Peso de cada item do edital dentro da matéria: a parte informada (pct), senão a incidência
 * contada nas provas (incid), senão todos os itens iguais.
 */
function pesoDosItens(itens: ItemEdital[]): Map<number, number> {
  const out = new Map<number, number>()
  const porMateria = new Map<string, ItemEdital[]>()
  for (const i of itens) porMateria.set(i.materiaId, [...(porMateria.get(i.materiaId) ?? []), i])
  for (const lista of porMateria.values()) {
    // A parte já gravada no item (edital importado ou planilha) vale primeiro; sem ela, a regra única da incidência.
    const comPct = lista.some((i) => typeof i.pct === 'number' && i.pct > 0)
    const { partes } = partesDosItens(lista)
    lista.forEach((i, k) => out.set(i.n, comPct ? (i.pct ?? 0) : partes[k]))
  }
  return out
}

export function ondeGanhoMaisPontos(
  e: Pick<EstadoApp, 'log' | 'materias' | 'editalItens' | 'equivalencias' | 'parametros' | 'notaSimulada'>,
  res: ResultadoNota,
  o: { minimo?: number } = {},
): LinhaPontos[] {
  const minimo = o.minimo ?? MINIMO_QUESTOES_PONTOS
  const meta = e.parametros.metaAcerto
  const fator = regrasDe(e).anulaErrada ? 2 : 1
  const resolver = resolvedorDeEquivalencias(e)
  const pesoItem = pesoDosItens(e.editalItens)
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))

  // Questões e valor de 1 questão de cada matéria na prova, vindos da nota simulada.
  const naProva = new Map<string, { questoes: number; valorQ: number; pct: number | null }>()
  for (const b of res.blocos) for (const l of b.linhas) naProva.set(l.materia.id, { questoes: l.questoes, valorQ: b.valorQuestao, pct: l.pctMedido })

  // Tópicos do Log, por matéria.
  const grupos = new Map<string, { materiaId: string; topico: string; resolvidas: number; acertos: number }>()
  for (const l of e.log) {
    if (!l.topico.trim() || !naProva.has(l.materiaId)) continue
    const k = `${l.materiaId}|${norm(l.topico)}`
    const g = grupos.get(k) ?? { materiaId: l.materiaId, topico: l.topico.replace(/\s+/g, ' ').trim(), resolvidas: 0, acertos: 0 }
    g.resolvidas += l.resolvidas
    g.acertos += l.acertos
    grupos.set(k, g)
  }
  const topicos = [...grupos.entries()].map(([chave, g]) => ({ chave, ...g, item: resolver(g.materiaId, g.topico).item }))

  // Vários tópicos do Tec ligados ao mesmo item dividem o peso dele por igual (não pelas questões feitas).
  const topicosPorItem = new Map<number, number>()
  for (const t of topicos) if (t.item) topicosPorItem.set(t.item.n, (topicosPorItem.get(t.item.n) ?? 0) + 1)

  // Acerto da matéria no Log todo, para simular quando a nota não tem acerto medido nela (ex.: giro novo).
  const acertoMateria = new Map<string, { r: number; a: number }>()
  for (const t of topicos) {
    const x = acertoMateria.get(t.materiaId) ?? { r: 0, a: 0 }
    x.r += t.resolvidas
    x.a += t.acertos
    acertoMateria.set(t.materiaId, x)
  }

  const linhas: LinhaPontos[] = []
  for (const t of topicos) {
    if (t.resolvidas < minimo) continue
    if (!t.item) continue
    const prova = naProva.get(t.materiaId)!
    const parte = (pesoItem.get(t.item.n) ?? 0) / (topicosPorItem.get(t.item.n) || 1)
    const fonte: FontePeso = 'edital'
    const pct = t.acertos / t.resolvidas
    const questoes = prova.questoes * parte
    const subir = Math.max(0, meta - pct)
    const ganho = questoes * subir * fator * prova.valorQ
    linhas.push({
      chave: t.chave,
      materiaId: t.materiaId,
      materia: nomes.get(t.materiaId) ?? t.materiaId,
      topico: t.topico,
      resolvidas: t.resolvidas,
      acertos: t.acertos,
      pct,
      parte,
      fonte,
      item: t.item,
      questoes,
      ganho,
      pctMateriaSimulado: (() => {
        const am = acertoMateria.get(t.materiaId)
        const base = prova.pct ?? (am && am.r ? am.a / am.r : null)
        return base === null ? null : Math.min(1, base + parte * subir)
      })(),
    })
  }
  return linhas.filter((l) => l.ganho > 0.0005).sort((a, b) => b.ganho - a.ganho || a.pct - b.pct)
}

export interface TopicoSemLigacao {
  materiaId: string
  materia: string
  topico: string
  resolvidas: number
}

/** Tópicos praticados que o ranking não pôde pesar porque ainda não têm item do edital (nem estão marcados fora do escopo). */
export function topicosSemLigacao(
  e: Pick<EstadoApp, 'log' | 'materias' | 'editalItens' | 'equivalencias'>,
  o: { minimo?: number } = {},
): TopicoSemLigacao[] {
  const minimo = o.minimo ?? MINIMO_QUESTOES_PONTOS
  const resolver = resolvedorDeEquivalencias(e)
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
  const grupos = new Map<string, TopicoSemLigacao>()
  for (const l of e.log) {
    if (!l.topico.trim() || !nomes.has(l.materiaId)) continue
    const k = `${l.materiaId}|${norm(l.topico)}`
    const g = grupos.get(k) ?? { materiaId: l.materiaId, materia: nomes.get(l.materiaId) ?? '', topico: l.topico.replace(/\s+/g, ' ').trim(), resolvidas: 0 }
    g.resolvidas += l.resolvidas
    grupos.set(k, g)
  }
  return [...grupos.values()]
    .filter((g) => g.resolvidas >= minimo && !resolver(g.materiaId, g.topico).item && !resolver(g.materiaId, g.topico).foraDoEscopo)
    .sort((a, b) => b.resolvidas - a.resolvidas)
}
