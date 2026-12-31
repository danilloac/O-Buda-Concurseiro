// O que a árvore do Tec importada diz sobre cada item do edital: quais nós já estão ligados a ele (por decisão, equivalência ou nome) e quais
// ainda aguardam decisão. É a mesma classificação das Pendências da Central de Fontes, lida pelo Hoje e pelo domínio por assunto.
import type { EstadoApp } from '../tipos'
import { classificarInstantaneo } from './escopo'
import { instantaneosEfetivos } from './serie'
import { normChave } from './leitor'
import type { EstadoFontes } from './tipos'

export interface NoLivre {
  nome: string
  materiaPlanoId: string | null
  /** O app já sugeriu um item (nota alta): só falta a confirmação. */
  sugestaoN?: number
}

export interface LigacaoDaArvore {
  /** Há árvore do Tec importada e ativa. */
  existe: boolean
  /** A árvore foi marcada como completa (cobre todo o conteúdo das matérias): só então "nenhum nó parecido" vale como "não existe no Tec". */
  completa: boolean
  /** Item do edital (n) → nomes dos nós do Tec ligados a ele, do mais ao menos frequente. */
  mapeados: Map<number, string[]>
  /** Nós que aguardam decisão (nem ligados nem marcados como fora do edital). */
  livres: NoLivre[]
  /** Nós ligados a um item por decisão da pessoa na Central de Fontes (chave: matéria|nome do nó normalizado → n do item). O Log usa isto para medir o assunto pelas questões do tópico de mesmo nome. */
  pontes: Map<string, number>
}

export const chavePonte = (materiaId: string, nome: string) => `${materiaId}|${normChave(nome)}`

export function ligacaoDaArvore(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'> & { fontes?: EstadoFontes }, hoje: string): LigacaoDaArvore {
  const vazio: LigacaoDaArvore = { existe: false, completa: false, mapeados: new Map(), livres: [], pontes: new Map() }
  const f = e.fontes
  if (!f) return vazio
  const { usados } = instantaneosEfetivos(f, hoje, [])
  if (!usados.length) return vazio
  const contagem = new Map<number, Map<string, number>>()
  const livres = new Map<string, NoLivre>()
  const pontes = new Map<string, number>()
  const soma = (n: number, nome: string, q: number) => {
    const m = contagem.get(n) ?? new Map<string, number>()
    m.set(nome, (m.get(nome) ?? 0) + q)
    contagem.set(n, m)
  }
  for (const i of usados) {
    for (const p of classificarInstantaneo(e, f, i).parcelas) {
      if (p.estado === 'mapeado' && p.itemN !== null) {
        soma(p.itemN, p.nome, p.contagem)
        if (p.origem === 'decisao' && p.materiaPlanoId) pontes.set(chavePonte(p.materiaPlanoId, p.nome), p.itemN)
      }
      else if (p.estado === 'agrupado') for (const n of p.itensN ?? []) soma(n, p.nome, p.contagem)
      else if (p.estado === 'pendente' && !livres.has(p.nome)) livres.set(p.nome, { nome: p.nome, materiaPlanoId: p.materiaPlanoId, ...(p.sugestao ? { sugestaoN: p.sugestao.n } : {}) })
    }
  }
  const mapeados = new Map<number, string[]>()
  for (const [n, m] of contagem) mapeados.set(n, [...m.entries()].sort((a, b) => b[1] - a[1]).map(([nome]) => nome))
  return { existe: true, completa: usados.some((i) => i.arvoreCompleta === true), mapeados, livres: [...livres.values()], pontes }
}
