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

export type ConfiancaSugestao = 'alta' | 'media' | 'baixa'

export interface Equivalencia {
  item: ItemEdital | null
  origem: 'manual' | 'ia' | 'auto' | 'nenhuma'
  nota?: number // parecença da sugestão automática (0 a 1)
  /** Confiança da sugestão automática (alta 0,8+, média 0,6+, baixa o resto). Só em origem 'auto'. */
  confianca?: ConfiancaSugestao
  /** Marcado à mão (ou pela IA) como assunto que não faz parte do edital: não é pendência. */
  foraDoEscopo?: boolean
  /** A pessoa recusou a sugestão do app: o tópico fica sem item (pendência) e a sugestão não volta sozinha. */
  rejeitada?: boolean
  /**
   * Outros itens que o mesmo tópico cobre (tópico abrangente). `item` continua sendo o principal; as questões do tópico
   * são divididas entre todos (ver dominioAssunto), nunca contadas em dobro. Vazio na maioria dos tópicos.
   */
  extras?: ItemEdital[]
}

/**
 * Em que pé está a ligação de um tópico do Tec com o edital:
 *  - sugerida: o app achou pelo nome e ninguém confirmou (conta nas contas, mas marcada como sugerida);
 *  - confirmada: a pessoa (ou a IA colada por ela) ligou a um item;
 *  - parcial: confirmada e o tópico cobre mais de um item (as questões são divididas, nunca contadas em dobro);
 *  - rejeitada: a pessoa recusou a sugestão; sem item, é pendência;
 *  - fora: fora do escopo do edital (não é pendência);
 *  - sem: nenhum item parece com o tópico.
 */
export type SituacaoEquivalencia = 'sugerida' | 'confirmada' | 'parcial' | 'rejeitada' | 'fora' | 'sem'

export function situacaoDaEquivalencia(eq: Equivalencia): SituacaoEquivalencia {
  if (eq.foraDoEscopo) return 'fora'
  if (eq.rejeitada) return 'rejeitada'
  if (!eq.item) return 'sem'
  if (eq.origem === 'auto') return 'sugerida'
  return eq.extras?.length ? 'parcial' : 'confirmada'
}

export const ROTULO_SITUACAO: Record<SituacaoEquivalencia, string> = {
  sugerida: 'sugerida',
  confirmada: 'confirmada',
  parcial: 'parcial (cobre vários itens)',
  rejeitada: 'sugestão recusada',
  fora: 'fora do escopo',
  sem: 'sem item',
}

export const confiancaDaNota = (nota: number): ConfiancaSugestao => (nota >= 0.8 ? 'alta' : nota >= 0.6 ? 'media' : 'baixa')

/**
 * Abreviações e nomes alternativos que o Tec e o edital usam para a mesma coisa. Aplicadas antes de comparar as
 * palavras, em texto sem acento e minúsculo. Só entram siglas e variações que não mudam o sentido.
 */
const SINONIMOS: [RegExp, string][] = [
  [/\b(sgbds?|bds?)\b/g, 'banco de dados'],
  [/\bpoo\b/g, 'orientacao a objetos'],
  [/\boo\b/g, 'orientacao a objetos'],
  [/\bso\b/g, 'sistemas operacionais'],
  [/\blgpd\b/g, 'lei geral de protecao de dados'],
  [/\bcf( ?\/? ?88)?\b/g, 'constituicao federal'],
  [/\bcpp\b/g, 'processo penal'],
  [/\bcpc\b/g, 'processo civil'],
  [/\bcp\b/g, 'codigo penal'],
  [/\bcc\b/g, 'codigo civil'],
  [/\bcdc\b/g, 'defesa do consumidor'],
  [/\bia\b/g, 'inteligencia artificial'],
  [/\bml\b/g, 'aprendizado de maquina'],
  [/\bseguranca da informacao\b/g, 'seguranca informacao'],
  [/\bseguranca de informacoes?\b/g, 'seguranca informacao'],
  [/\bredes de computadores\b/g, 'redes computadores'],
  [/\bdevops\b/g, 'dev ops'],
  [/\bscrum\b/g, 'metodos ageis scrum'],
  [/\bhttps\b/g, 'http'],
]
export function normalizarTexto(s: string): string {
  let t = semAcento(s).toLowerCase()
  for (const [re, por] of SINONIMOS) t = t.replace(re, por)
  return t
}

/** Números do texto (versões, leis, normas), sem pontos e sem zeros à esquerda: "Java 17", "Lei 8.112/1990". */
export function numerosDoTexto(s: string): string[] {
  return [...new Set((semAcento(s).match(/\d[\d.]*\d|\d/g) ?? []).map((n) => n.replace(/\./g, '').replace(/^0+(?=\d)/, '')))]
}
/** Tópico e item falam de números diferentes (Java 8 × Java 17, ISO 27001 × 27002): não são o mesmo assunto. */
export function versoesDiferentes(topico: string, item: string): boolean {
  const a = numerosDoTexto(topico)
  const b = numerosDoTexto(item)
  return a.length > 0 && b.length > 0 && !a.some((n) => b.includes(n))
}

export const CORTE_AUTO = 0.5

const PARADAS = new Set(
  'de da do das dos e em a o as os na no nas nos para com por sua seu suas seus ao aos lei art arts sobre entre etc outros outras outro topicos mesclados conceitos conceito gerais geral nocoes basicos basicas fundamentos assuntos assunto temas tipos'.split(' '),
)
/** Palavras (raízes de 6 letras) que contam na comparação. */
export function raizes(s: string, fora: Set<string> = new Set()): string[] {
  return [
    ...new Set(
      normalizarTexto(s)
        .replace(/[^a-z0-9 ]/g, ' ')
        .split(' ')
        .filter((w) => (w.length > 2 || /^(ti|ia|ip|bi|so)$/.test(w)) && !PARADAS.has(w))
        .map((w) => (/^\d+$/.test(w) ? w : w.slice(0, 6)))
        .filter((w) => !fora.has(w)),
    ),
  ]
}

export interface Candidato {
  item: ItemEdital
  nota: number
  confianca: ConfiancaSugestao
  /** Tópico e item falam de números diferentes (versões): descartado como sugestão automática. */
  versaoDiferente: boolean
}

/** Itens parecidos com o tópico, do mais ao menos parecido, mesmo abaixo do corte automático (para a pessoa escolher). */
export function candidatosDoTopico(itens: ItemEdital[], topico: string, nomeMateria = '', minimo = 0.3, max = 3): Candidato[] {
  if (!itens.length) return []
  const fora = new Set(raizes(nomeMateria))
  const t = raizes(topico, fora)
  if (!t.length) return []
  const porItem = itens.map((i) => new Set(raizes(i.item, fora)))
  const N = itens.length
  const peso = (w: string) => Math.log(1 + N / Math.max(1, porItem.filter((r) => r.has(w)).length))
  const pesos = t.map(peso)
  const total = pesos.reduce((a, b) => a + b, 0)
  const out: Candidato[] = []
  itens.forEach((i, k) => {
    const r = porItem[k]
    if (!r.size) return
    let comum = 0
    t.forEach((w, j) => r.has(w) && (comum += pesos[j]))
    // Também o contrário: o item curto inteiro dentro do tópico ("UML" ⊂ "UML 2.5.1").
    const cobreItem = [...r].filter((w) => t.includes(w)).length / r.size
    const nota = Math.max(comum / total, cobreItem === 1 && comum / total >= 0.34 ? 0.75 : 0)
    if (nota < minimo) return
    out.push({ item: i, nota, confianca: confiancaDaNota(nota), versaoDiferente: versoesDiferentes(topico, i.item) })
  })
  // Na dúvida entre notas quase iguais, o item mais específico (subtópico, nível 2) ganha do tópico abrangente.
  out.sort((a, b) => (Math.abs(b.nota - a.nota) < 0.05 ? (b.item.nivel ?? 1) - (a.item.nivel ?? 1) || b.nota - a.nota : b.nota - a.nota))
  return out.slice(0, max)
}

/**
 * Item do edital mais parecido com o tópico, dentro dos itens da matéria. Cada palavra do
 * tópico pesa pelo quanto é rara nos itens da matéria (uma palavra que não está em item nenhum
 * pesa o máximo), e as palavras do nome da matéria não contam ("Padrões de Projeto
 * (Engenharia de Software)" não vira o item "Engenharia de Software"). Siglas e nomes alternativos são
 * normalizados, e itens com número diferente (Java 8 × Java 17) não valem como sugestão automática.
 */
export function sugerirItem(itens: ItemEdital[], topico: string, nomeMateria = ''): { item: ItemEdital; nota: number; confianca: ConfiancaSugestao } | null {
  const c = candidatosDoTopico(itens, topico, nomeMateria, CORTE_AUTO, 10).find((x) => !x.versaoDiferente)
  return c ? { item: c.item, nota: c.nota, confianca: c.confianca } : null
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
    if (s && salvo !== undefined) {
      const extras = salvo ? (s.outros ?? []).map((o) => itemSalvo(e.editalItens, { ...s, n: o.n, item: o.item })).filter((i): i is ItemEdital => !!i && i.n !== salvo.n && i.materiaId === salvo.materiaId) : []
      const recusada = salvo === null && !!s.rejeitada
      r = { item: salvo, origem: s.origem, foraDoEscopo: salvo === null && !recusada ? true : undefined, rejeitada: recusada ? true : undefined, extras: extras.length ? extras : undefined }
    }
    else if (topico.trim()) {
      const sug = sugerirItem(itens, topico, nomes.get(materiaId) ?? '')
      if (sug) r = { item: sug.item, origem: 'auto', nota: sug.nota, confianca: sug.confianca }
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
  const outros = item ? equivalencias[k]?.outros?.filter((o) => o.n !== item.n) : undefined
  if (item === undefined) delete equivalencias[k]
  else equivalencias[k] = item ? { n: item.n, item: item.item, origem, ...(outros?.length ? { outros } : {}) } : { n: 0, item: '', origem }
  return { ...e, equivalencias }
}

/** A pessoa recusa a sugestão do app para o tópico: fica sem item e a sugestão não volta sozinha. */
export function rejeitarSugestao(e: EstadoApp, materiaId: string, topico: string): EstadoApp {
  return { ...e, equivalencias: { ...(e.equivalencias ?? {}), [chaveTec(materiaId, topico)]: { n: 0, item: '', origem: 'manual', rejeitada: true } } }
}

// ---------------------------------------------------------------------------
// Equivalência pela IA (opcional): manda os tópicos e os itens, recebe "T3: 42".
// ---------------------------------------------------------------------------

export function promptEquivalencias(itens: ItemEdital[], topicos: { topico: string }[], nomeMateria: string): string {
  return `Matéria: ${nomeMateria}

Abaixo estão os assuntos da árvore do Tec Concursos (T1, T2...) e os itens do edital (número e texto). Para CADA assunto do Tec, diga o número do item do edital que trata do mesmo conteúdo (o mais específico).

Considere:
- Sinônimos e siglas (SGBD = banco de dados, POO = orientação a objetos, LGPD = Lei Geral de Proteção de Dados).
- Hierarquia: um assunto pode ser parte de um item maior do edital; ou ser abrangente e cobrir vários itens.
- Versões e normas: Java 8 não é Java 17, ITIL 3 não é ITIL 4, Lei 8.666 não é Lei 14.133. Se o número ou a versão forem diferentes, não é o mesmo assunto.

Responda SOMENTE com uma linha por assunto, num destes formatos:
T1: 42        (um item do edital)
T2: 42, 57    (o assunto cobre vários itens; o primeiro é o principal)
T3: 0         (nenhum item do edital corresponde: assunto fora do edital)
Sem comentários, sem títulos.

ITENS DO EDITAL:
${itens.map((i) => `${i.n} ${i.item}`).join('\n')}

ASSUNTOS DO TEC:
${topicos.map((t, j) => `T${j + 1} ${t.topico}`).join('\n')}
`
}

/** Lê a resposta "T3: 42" (ou "T3: 42, 57" para vários itens, ou "T3: 0" para fora do edital) e grava as equivalências (só números de itens da matéria). */
export function aplicarRespostaIA(e: EstadoApp, materiaId: string, topicos: { topico: string }[], texto: string): { estado: EstadoApp; ligados: number; parciais: number; foraDoEscopo: number } {
  const itens = new Map(e.editalItens.filter((i) => i.materiaId === materiaId).map((i) => [i.n, i]))
  let estado = e
  let ligados = 0
  let parciais = 0
  let fora = 0
  for (const m of texto.matchAll(/T(\d+)\s*[:=-]\s*(\d+(?:\s*[,;+]\s*\d+)*)/gi)) {
    const t = topicos[Number(m[1]) - 1]
    const numeros = m[2].split(/[,;+]/).map((x) => Number(x.trim()))
    const n = numeros[0]
    if (!t) continue
    if (n === 0) {
      estado = definirEquivalencia(estado, materiaId, t.topico, null, 'ia')
      fora++
    } else if (itens.has(n)) {
      estado = definirEquivalencia(estado, materiaId, t.topico, itens.get(n)!, 'ia')
      ligados++
      const extras = [...new Set(numeros.slice(1))].filter((x) => x !== n && itens.has(x))
      for (const x of extras) estado = adicionarItemExtra(estado, materiaId, t.topico, itens.get(n)!, itens.get(x)!)
      if (extras.length) parciais++
    }
  }
  return { estado, ligados, parciais, foraDoEscopo: fora }
}

/**
 * Faz o tópico abrangente cobrir mais um item do edital. O item principal (o já ligado) continua; as questões do tópico
 * passam a ser divididas entre os itens em dominioAssunto, então o total de questões não muda. Só vale para itens da
 * mesma matéria. Se o tópico ainda só tinha sugestão automática, ela é confirmada junto.
 */
export function adicionarItemExtra(e: EstadoApp, materiaId: string, topico: string, principal: ItemEdital, extra: ItemEdital): EstadoApp {
  if (extra.n === principal.n || extra.materiaId !== principal.materiaId || principal.materiaId !== materiaId) return e
  const k = chaveTec(materiaId, topico)
  const atual = e.equivalencias?.[k]
  const base = atual && atual.n === principal.n ? atual : { n: principal.n, item: principal.item, origem: 'manual' as const }
  const outros = [...(base.outros ?? []).filter((o) => o.n !== extra.n), { n: extra.n, item: extra.item }]
  return { ...e, equivalencias: { ...(e.equivalencias ?? {}), [k]: { ...base, outros } } }
}

export function removerItemExtra(e: EstadoApp, materiaId: string, topico: string, n: number): EstadoApp {
  const k = chaveTec(materiaId, topico)
  const atual = e.equivalencias?.[k]
  if (!atual?.outros) return e
  const outros = atual.outros.filter((o) => o.n !== n)
  const { outros: _o, ...resto } = atual
  return { ...e, equivalencias: { ...(e.equivalencias ?? {}), [k]: outros.length ? { ...resto, outros } : resto } }
}

/**
 * Nomes do Tec ligados a um item do edital (o do próprio item ou, nos tópicos abrangentes, um dos extras), na ordem
 * de quem tem mais questões. Vazio quando nenhum tópico do Tec foi visto para o item: aí o assunto só tem o nome do edital.
 */
export function nomesTecDoItem(e: Pick<EstadoApp, 'log' | 'errosTec' | 'editalItens' | 'equivalencias' | 'materias'>, materiaId: string, n: number): string[] {
  const resolver = resolvedorDeEquivalencias(e)
  return topicosDoTec(e)
    .filter((t) => {
      const eq = resolver(t.materiaId, t.topico)
      // Tópico de outra matéria só vale quando foi ligado à mão a este assunto.
      if (t.materiaId !== materiaId && (eq.origem === 'auto' || eq.item?.materiaId !== materiaId)) return false
      return eq.item?.n === n || !!eq.extras?.some((x) => x.n === n)
    })
    .sort((a, b) => b.resolvidas - a.resolvidas)
    .map((t) => t.topico)
}

/** Texto do assunto: "Nome no Tec (3.2 · Nome no edital)". Sem nome do Tec, só o do edital, sem fingir que é do Tec. */
export function rotuloDoAssunto(tec: string[], n: number, item: string): { principal: string; entreParenteses: string | null; semTec: boolean } {
  if (!tec.length) return { principal: item, entreParenteses: null, semTec: true }
  const nome = tec.length > 1 ? `${tec[0]} e mais ${tec.length - 1}` : tec[0]
  return { principal: nome, entreParenteses: `${n} · ${item}`, semTec: false }
}
