import { semAcento } from './importacao'
import { chaveTec } from './tecPlanilha'
import type { EstadoApp, ItemEdital } from './tipos'

/**
 * Equivalência entre os tópicos da árvore do Tec (o nome que aparece no Log, no caderno de
 * erros e na planilha exportada) e os itens do edital do plano.
 *
 * O app liga sozinho cada tópico ao item mais parecido da mesma matéria. O que o Danillo
 * (ou a IA) confirmar fica guardado em `equivalencias` e vale mais que a sugestão. O item é
 * guardado com o texto, para continuar certo se o edital for reimportado e os números mudarem.
 */

/** Equivalência guardada: nº e texto do item; n = 0 quer dizer "sem item no edital". */
export type EquivalenciaSalva = NonNullable<EstadoApp['equivalencias']>[string]

export interface Equivalencia {
  item: ItemEdital | null
  origem: 'manual' | 'ia' | 'auto' | 'nenhuma'
  nota?: number // parecença da sugestão automática (0 a 1)
}

export const CORTE_AUTO = 0.5

const PARADAS = new Set(
  'de da do das dos e em a o as os na no nas nos para com por sua seu suas seus ao aos lei art arts sobre entre etc outros outras outro topicos mesclados conceitos conceito gerais geral nocoes basicos basicas fundamentos assuntos assunto temas tipos'.split(' '),
)
/** Palavras (raízes de 6 letras) que contam na comparação. */
export function raizes(s: string, fora: Set<string> = new Set()): string[] {
  return [
    ...new Set(
      semAcento(s)
        .replace(/[^a-z0-9 ]/g, ' ')
        .split(' ')
        .filter((w) => (w.length > 2 || /^(ti|ia|ip|bi|so)$/.test(w)) && !PARADAS.has(w))
        .map((w) => (/^\d+$/.test(w) ? w : w.slice(0, 6)))
        .filter((w) => !fora.has(w)),
    ),
  ]
}

/**
 * Item do edital mais parecido com o tópico, dentro dos itens da matéria. Cada palavra do
 * tópico pesa pelo quanto é rara nos itens da matéria (uma palavra que não está em item nenhum
 * pesa o máximo), e as palavras do nome da matéria não contam ("Padrões de Projeto
 * (Engenharia de Software)" não vira o item "Engenharia de Software").
 */
export function sugerirItem(itens: ItemEdital[], topico: string, nomeMateria = ''): { item: ItemEdital; nota: number } | null {
  if (!itens.length) return null
  const fora = new Set(raizes(nomeMateria))
  const t = raizes(topico, fora)
  if (!t.length) return null
  const porItem = itens.map((i) => new Set(raizes(i.item, fora)))
  const N = itens.length
  const peso = (w: string) => Math.log(1 + N / Math.max(1, porItem.filter((r) => r.has(w)).length))
  const pesos = t.map(peso)
  const total = pesos.reduce((a, b) => a + b, 0)
  let melhor: { item: ItemEdital; nota: number } | null = null
  itens.forEach((i, k) => {
    const r = porItem[k]
    if (!r.size) return
    let comum = 0
    t.forEach((w, j) => r.has(w) && (comum += pesos[j]))
    // Também o contrário: o item curto inteiro dentro do tópico ("UML" ⊂ "UML 2.5.1").
    const cobreItem = [...r].filter((w) => t.includes(w)).length / r.size
    const nota = Math.max(comum / total, cobreItem === 1 && comum / total >= 0.34 ? 0.75 : 0)
    if (nota >= CORTE_AUTO && (!melhor || nota > melhor.nota)) melhor = { item: i, nota }
  })
  return melhor
}

/** Acha o item guardado: pelo número, se o texto ainda bate; senão pelo texto. */
function itemSalvo(itens: ItemEdital[], s: EquivalenciaSalva): ItemEdital | null | undefined {
  if (s.n === 0) return null
  const porN = itens.find((i) => i.n === s.n)
  if (porN && porN.item === s.item) return porN
  return itens.find((i) => i.item === s.item) // undefined = o item sumiu do edital
}

export type Resolvedor = (materiaId: string, topico: string) => Equivalencia

/**
 * Monta a função que dá a equivalência de qualquer tópico do plano. Guarda as sugestões já
 * calculadas: as telas chamam várias vezes para os mesmos tópicos.
 */
export function resolvedorDeEquivalencias(e: Pick<EstadoApp, 'editalItens' | 'equivalencias'> & { materias?: EstadoApp['materias'] }): Resolvedor {
  const porMateria = new Map<string, ItemEdital[]>()
  for (const i of e.editalItens) porMateria.set(i.materiaId, [...(porMateria.get(i.materiaId) ?? []), i])
  const salvas = e.equivalencias ?? {}
  const nomes = new Map((e.materias ?? []).map((m) => [m.id, m.nome]))
  const cache = new Map<string, Equivalencia>()
  return (materiaId, topico) => {
    const k = chaveTec(materiaId, topico)
    const ja = cache.get(k)
    if (ja) return ja
    let r: Equivalencia = { item: null, origem: 'nenhuma' }
    const s = salvas[k]
    const itens = porMateria.get(materiaId) ?? []
    const salvo = s ? itemSalvo(e.editalItens, s) : undefined
    if (s && salvo !== undefined) r = { item: salvo, origem: s.origem }
    else if (topico.trim()) {
      const sug = sugerirItem(itens, topico, nomes.get(materiaId) ?? '')
      if (sug) r = { item: sug.item, origem: 'auto', nota: sug.nota }
    }
    cache.set(k, r)
    return r
  }
}

/** Tópicos do Tec que o plano conhece (Log e caderno de erros), por matéria, com as questões. */
export function topicosDoTec(e: Pick<EstadoApp, 'log' | 'errosTec'>): { materiaId: string; topico: string; resolvidas: number }[] {
  const m = new Map<string, { materiaId: string; topico: string; resolvidas: number }>()
  const somar = (materiaId: string, topico: string, q: number) => {
    const t = topico.replace(/\s+/g, ' ').trim()
    if (!t) return
    const k = chaveTec(materiaId, t)
    const x = m.get(k) ?? { materiaId, topico: t, resolvidas: 0 }
    x.resolvidas += q
    m.set(k, x)
  }
  for (const l of e.log) somar(l.materiaId, l.topico, l.resolvidas)
  for (const t of e.errosTec.topicos) somar(t.materiaId, t.topico, 0)
  return [...m.values()]
}

/** Guarda (ou tira, com item undefined) a equivalência de um tópico. */
export function definirEquivalencia(e: EstadoApp, materiaId: string, topico: string, item: ItemEdital | null | undefined, origem: EquivalenciaSalva['origem'] = 'manual'): EstadoApp {
  const equivalencias = { ...(e.equivalencias ?? {}) }
  const k = chaveTec(materiaId, topico)
  if (item === undefined) delete equivalencias[k]
  else equivalencias[k] = item ? { n: item.n, item: item.item, origem } : { n: 0, item: '', origem }
  return { ...e, equivalencias }
}

// ---------------------------------------------------------------------------
// Equivalência pela IA (opcional): manda os tópicos e os itens, recebe "T3: 42".
// ---------------------------------------------------------------------------

export function promptEquivalencias(itens: ItemEdital[], topicos: { topico: string }[], nomeMateria: string): string {
  return `Matéria: ${nomeMateria}

Abaixo estão os assuntos da árvore do Tec Concursos (T1, T2...) e os itens do edital (número e texto). Para CADA assunto do Tec, diga o número do item do edital que trata do mesmo conteúdo (o mais específico). Se nenhum item corresponde, responda 0.

Responda SOMENTE com uma linha por assunto, no formato
T1: 42
T2: 0
Sem comentários, sem títulos.

ITENS DO EDITAL:
${itens.map((i) => `${i.n} ${i.item}`).join('\n')}

ASSUNTOS DO TEC:
${topicos.map((t, j) => `T${j + 1} ${t.topico}`).join('\n')}
`
}

/** Lê a resposta "T3: 42" e grava as equivalências (só números de itens da matéria). */
export function aplicarRespostaIA(e: EstadoApp, materiaId: string, topicos: { topico: string }[], texto: string): { estado: EstadoApp; ligados: number } {
  const itens = new Map(e.editalItens.filter((i) => i.materiaId === materiaId).map((i) => [i.n, i]))
  let estado = e
  let ligados = 0
  for (const m of texto.matchAll(/T(\d+)\s*[:=-]\s*(\d+)/gi)) {
    const t = topicos[Number(m[1]) - 1]
    const n = Number(m[2])
    if (!t) continue
    if (n === 0) estado = definirEquivalencia(estado, materiaId, t.topico, null, 'ia')
    else if (itens.has(n)) {
      estado = definirEquivalencia(estado, materiaId, t.topico, itens.get(n)!, 'ia')
      ligados++
    }
  }
  return { estado, ligados }
}
