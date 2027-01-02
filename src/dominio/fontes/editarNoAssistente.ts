// Correções do edital feitas na página de equivalências do assistente (a tela "Árvore do edital" saiu do fluxo): criar, renomear e excluir
// matérias e itens. A árvore do Tec colada e as escolhas de equivalência acompanham: renomear leva junto, excluir tira o que dependia.
import { normChave } from './leitor'
import type { MateriaRascunho, Rascunho } from '../importacao'
import { itensDaEscolha, type EscolhaDoAssistente } from './doAssistente'

const mesmoNome = (a: string, b: string) => normChave(a) === normChave(b)

/** Cria uma matéria vazia no fim (no bloco da última). null se o nome estiver vazio ou já existir. */
export function adicionarMateria(r: Rascunho, nome: string): Rascunho | null {
  const n = nome.trim()
  if (!n || r.materias.some((m) => mesmoNome(m.nome, n))) return null
  const bloco = r.materias[r.materias.length - 1]?.bloco ?? ''
  const nova: MateriaRascunho = { nome: n, bloco, itens: [], questoes: null, peso: 1 }
  return { ...r, materias: [...r.materias, nova] }
}

/** Renomeia a matéria; a árvore do Tec colada nela e as escolhas seguem o nome novo. null se o nome estiver vazio ou já for de outra. */
export function renomearMateria(r: Rascunho, de: string, para: string): Rascunho | null {
  const n = para.trim()
  if (!n || r.materias.some((m) => m.nome !== de && mesmoNome(m.nome, n))) return null
  if (n === de) return r
  const arvoresTec = r.arvoresTec && { ...r.arvoresTec, colagens: r.arvoresTec.colagens.map((c) => (c.materia === de ? { ...c, materia: n, chave: `materia:${normChave(n)}` } : c)) }
  const equivalenciasTec = r.equivalenciasTec && Object.fromEntries(Object.entries(r.equivalenciasTec).map(([k, e]) => [k, e.materia === de ? { ...e, materia: n } : e]))
  return { ...r, materias: r.materias.map((m) => (m.nome === de ? { ...m, nome: n } : m)), ...(arvoresTec ? { arvoresTec } : {}), ...(equivalenciasTec ? { equivalenciasTec } : {}) }
}

/** Exclui a matéria, a árvore do Tec colada nela e as escolhas de equivalência dela. */
export function excluirMateria(r: Rascunho, nome: string): Rascunho {
  const colagens = (r.arvoresTec?.colagens ?? []).filter((c) => c.materia !== nome)
  const equivalenciasTec = r.equivalenciasTec && Object.fromEntries(Object.entries(r.equivalenciasTec).filter(([, e]) => e.materia !== nome))
  const { arvoresTec: _sai, ...resto } = r
  return { ...resto, materias: r.materias.filter((m) => m.nome !== nome), ...(colagens.length ? { arvoresTec: { ...r.arvoresTec!, colagens } } : {}), ...(equivalenciasTec ? { equivalenciasTec } : {}) }
}

const comItens = (r: Rascunho, materia: string, f: (itens: MateriaRascunho['itens']) => MateriaRascunho['itens']) => ({ ...r, materias: r.materias.map((m) => (m.nome === materia ? { ...m, itens: f(m.itens) } : m)) })

/** Acrescenta um item no fim da matéria. null se vazio ou repetido na matéria. */
export function adicionarItem(r: Rascunho, materia: string, texto: string): Rascunho | null {
  const t = texto.trim()
  const m = r.materias.find((x) => x.nome === materia)
  if (!t || !m || m.itens.some((i) => mesmoNome(i.texto, t))) return null
  return comItens(r, materia, (itens) => [...itens, { texto: t, nivel: 1, relev: null, incid: 0 }])
}

/** Troca o texto do item; as escolhas que apontavam para o texto antigo passam para o novo. null se vazio ou repetido. */
export function editarItem(r: Rascunho, materia: string, indice: number, texto: string): Rascunho | null {
  const t = texto.trim()
  const m = r.materias.find((x) => x.nome === materia)
  const antigo = m?.itens[indice]?.texto
  if (!t || !m || antigo === undefined || m.itens.some((i, k) => k !== indice && mesmoNome(i.texto, t))) return null
  const troca = (x: string) => (x === antigo ? t : x)
  const equivalenciasTec = r.equivalenciasTec && Object.fromEntries(Object.entries(r.equivalenciasTec).map(([k, e]) => [k, e.materia === materia ? { ...e, item: e.item === null ? null : troca(e.item), ...(e.itens ? { itens: e.itens.map(troca) } : {}) } : e]))
  return { ...comItens(r, materia, (itens) => itens.map((i, k) => (k === indice ? { ...i, texto: t } : i))), ...(equivalenciasTec ? { equivalenciasTec } : {}) }
}

/** Exclui o item; os assuntos do Tec que tinham sido ligados a ele voltam para o ajuste à mão. */
export function excluirItem(r: Rascunho, materia: string, indice: number): Rascunho {
  const antigo = r.materias.find((x) => x.nome === materia)?.itens[indice]?.texto
  // O assunto do Tec deixa de cobrir o item excluído; se não cobria outro, volta para ser ligado de novo.
  const equivalenciasTec = r.equivalenciasTec && Object.fromEntries(
    Object.entries(r.equivalenciasTec).flatMap(([k, e]): [string, EscolhaDoAssistente][] => {
      if (e.materia !== materia || e.item === null) return [[k, e]]
      const itens = itensDaEscolha(e).filter((x) => x !== antigo)
      return itens.length ? [[k, { ...e, item: itens[0], ...(e.itens ? { itens } : {}) }]] : []
    }),
  )
  return { ...comItens(r, materia, (itens) => itens.filter((_, k) => k !== indice)), ...(equivalenciasTec ? { equivalenciasTec } : {}) }
}
