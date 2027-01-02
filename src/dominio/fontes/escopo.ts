// Filtro do edital: cada parcela exclusiva da árvore vira dentro (mapeada), fora, pendente, sem classificação no Tec ou agrupada.
// O edital é a referência de escopo; ausência de correspondência NUNCA vira "fora" sozinha.
import { parecenca } from '../importacao'
import { chaveTec, sugerirMateria } from '../tecPlanilha'
import type { EstadoApp, ItemEdital } from '../tipos'
import { conferir, type Parcela } from './reconciliar'
import { normChave, type ArvoreLida, type NoLido } from './leitor'
import type { DestinoDoNo, EstadoFontes, Instantaneo } from './tipos'

export type EstadoDaParcela = 'mapeado' | 'fora' | 'pendente' | 'sem-classificacao' | 'agrupado'
export type OrigemDoMapeamento = 'decisao' | 'equivalencia' | 'nome-exato' | 'ancestral' | 'sugestao' | 'nenhuma'

export interface ParcelaClassificada extends Parcela {
  estado: EstadoDaParcela
  /** Matéria do plano (quando a matéria da árvore foi ligada a uma). */
  materiaPlanoId: string | null
  itemN: number | null
  itensN?: number[]
  origem: OrigemDoMapeamento
  sugestao?: { n: number; item: string; nota: number }
}

export interface Totais {
  bruto: number
  mapeado: number
  fora: number
  pendente: number
  semClassificacao: number
  agrupado: number
}

export interface Classificacao {
  parcelas: ParcelaClassificada[]
  totais: Totais
  /** Mapeado ÷ (bruto − fora): o que ainda é do escopo e já tem destino. null sem universo elegível. */
  coberturaElegivel: number | null
  /** Mapeado ÷ bruto (denominador diferente, rotulado à parte). */
  taxaMapeamentoBruto: number | null
  /** Matéria da árvore (id do nó raiz) → matéria do plano ou 'fora' ou null (pendente). */
  materias: Map<string, { nome: string; materiaPlanoId: string | null; fora: boolean }>
  semDadosElegiveis: boolean
}

const zero = (): Totais => ({ bruto: 0, mapeado: 0, fora: 0, pendente: 0, semClassificacao: 0, agrupado: 0 })
const CHAVE_ESTADO: Record<EstadoDaParcela, keyof Totais> = { mapeado: 'mapeado', fora: 'fora', pendente: 'pendente', 'sem-classificacao': 'semClassificacao', agrupado: 'agrupado' }

/** Decisão do nó ou do ancestral mais próximo (a de baixo vence). */
function decisaoDe(noId: string, porId: Map<string, { paiId: string | null }>, decisoes: Record<string, DestinoDoNo>): { d: DestinoDoNo; ancestral: boolean } | null {
  let id: string | null = noId
  let primeiro = true
  while (id) {
    const d = decisoes[id]
    if (d) return { d, ancestral: !primeiro }
    id = porId.get(id)?.paiId ?? null
    primeiro = false
  }
  return null
}

export function classificar(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'>, f: Pick<EstadoFontes, 'decisoes'>, nosArvore: { id: string; nome: string; paiId: string | null }[], parcelas: Parcela[]): Classificacao {
  const porId = new Map(nosArvore.map((n) => [n.id, n]))
  const materias = new Map<string, { nome: string; materiaPlanoId: string | null; fora: boolean }>()
  const itensDaMateria = new Map<string, ItemEdital[]>()
  for (const i of e.editalItens) itensDaMateria.set(i.materiaId, [...(itensDaMateria.get(i.materiaId) ?? []), i])

  const resolverMateria = (raizId: string, nome: string) => {
    const dec = f.decisoes[raizId]
    if (dec?.destino === 'fora') return { materiaPlanoId: null, fora: true }
    if (dec?.destino === 'materia') return { materiaPlanoId: dec.materiaId, fora: false }
    return { materiaPlanoId: sugerirMateria(e.materias, nome), fora: false }
  }
  for (const p of parcelas) if (!materias.has(p.materiaId)) materias.set(p.materiaId, { nome: p.materia, ...resolverMateria(p.materiaId, p.materia) })

  const totais = zero()
  const out: ParcelaClassificada[] = parcelas.map((p) => {
    const m = materias.get(p.materiaId)!
    const base = { ...p, materiaPlanoId: m.materiaPlanoId, itemN: null as number | null }
    let r: ParcelaClassificada
    if (m.fora) r = { ...base, estado: 'fora', origem: 'decisao' }
    else if (p.semClassificacao) {
      // "Sem Classificação" do Tec fica de fora das contas, a não ser que a pessoa o ligue a itens (ou o marque fora) por decisão própria.
      const dec = f.decisoes[p.noId]
      if (dec?.destino === 'item') r = { ...base, estado: 'mapeado', itemN: dec.n, origem: 'decisao' }
      else if (dec?.destino === 'itens') r = { ...base, estado: 'agrupado', itensN: dec.ns, origem: 'decisao' }
      else if (dec?.destino === 'fora') r = { ...base, estado: 'fora', origem: 'decisao' }
      else r = { ...base, estado: 'sem-classificacao', origem: 'nenhuma' }
    } else {
      const dec = decisaoDe(p.noId, porId, f.decisoes)
      if (dec?.d.destino === 'fora') r = { ...base, estado: 'fora', origem: 'decisao' }
      else if (dec?.d.destino === 'item') r = { ...base, estado: 'mapeado', itemN: dec.d.n, origem: 'decisao' }
      else if (dec?.d.destino === 'itens') r = { ...base, estado: 'agrupado', itensN: dec.d.ns, origem: 'decisao' }
      else if (!m.materiaPlanoId) r = { ...base, estado: 'pendente', origem: 'nenhuma' }
      else {
        const itens = itensDaMateria.get(m.materiaPlanoId) ?? []
        // do próprio nó para cima: equivalência confirmada, depois nome igual ao item do edital
        let alvo: ParcelaClassificada | null = null
        let id: string | null = p.noId
        let nivel = 0
        while (id && !alvo) {
          const no: { nome: string; paiId: string | null } = porId.get(id)!
          const eq = e.equivalencias?.[chaveTec(m.materiaPlanoId, no.nome)]
          if (eq && !eq.rejeitada && eq.n > 0) alvo = { ...base, estado: 'mapeado', itemN: eq.n, origem: 'equivalencia' }
          else {
            const nn = normChave(no.nome)
            const exato = itens.find((i) => normChave(i.item) === nn)
            if (exato) alvo = { ...base, estado: 'mapeado', itemN: exato.n, origem: nivel === 0 ? 'nome-exato' : 'ancestral' }
          }
          id = no.paiId
          nivel++
        }
        if (alvo) r = alvo
        else {
          let melhor: { n: number; item: string; nota: number } | undefined
          for (const i of itens) {
            const nota = parecenca(p.nome, i.item)
            if (nota >= 0.6 && (!melhor || nota > melhor.nota)) melhor = { n: i.n, item: i.item, nota }
          }
          r = { ...base, estado: 'pendente', origem: melhor ? 'sugestao' : 'nenhuma', ...(melhor ? { sugestao: melhor } : {}) }
        }
      }
    }
    totais.bruto += r.contagem
    totais[CHAVE_ESTADO[r.estado]] += r.contagem
    return r
  })
  const elegivel = totais.bruto - totais.fora
  return {
    parcelas: out,
    totais,
    coberturaElegivel: elegivel > 0 ? totais.mapeado / elegivel : null,
    taxaMapeamentoBruto: totais.bruto > 0 ? totais.mapeado / totais.bruto : null,
    materias,
    semDadosElegiveis: totais.mapeado === 0,
  }
}

/** Classifica um instantâneo guardado (reconstrói a conferência a partir dos nós). */
export function classificarInstantaneo(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'>, f: Pick<EstadoFontes, 'decisoes'>, i: Instantaneo): Classificacao {
  const conf = conferir(arvoreDoInstantaneo(i))
  return classificar(e, f, i.nos, conf.parcelas)
}

export function arvoreDoInstantaneo(i: Instantaneo): ArvoreLida {
  const nos: NoLido[] = []
  const porId = new Map<string, NoLido>()
  for (const n of i.nos) {
    const pai = n.paiId ? porId.get(n.paiId) : null
    const no: NoLido = { id: n.id, nome: n.nome, nivel: n.nivel, caminho: [...(pai?.caminho ?? []), n.nome], paiId: n.paiId, filhos: [], contagem: n.contagem, percentual: n.percentual, linha: 0, semClassificacao: !!n.semClassificacao, ...(n.recolhido ? { recolhido: true } : {}), ...(n.contagemDerivada ? { contagemDerivada: true } : {}) }
    pai?.filhos.push(n.id)
    nos.push(no)
    porId.set(n.id, no)
  }
  return { versaoParser: i.parserVersao, formato: 'indentado', nos, raizes: nos.filter((n) => !n.paiId).map((n) => n.id), totalDeclarado: i.totalDeclarado, linhasNaoLidas: [], avisos: [], linhasTotal: 0, temHierarquia: nos.some((n) => n.filhos.length) }
}

/** Marca como "fora do edital" todas as matérias da árvore sem correspondência (uma confirmação só; nunca automático). */
export function marcarMateriasSemCorrespondenciaComoFora(f: EstadoFontes, c: Classificacao): EstadoFontes {
  const decisoes = { ...f.decisoes }
  for (const [id, m] of c.materias) if (!m.materiaPlanoId && !m.fora) decisoes[id] = { destino: 'fora' }
  return { ...f, decisoes }
}
