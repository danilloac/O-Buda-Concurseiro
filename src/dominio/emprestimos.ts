// Plano com vários concursos: um item que só cai no concurso novo (ex.: "Só TRT 23") nenhuma prova antiga cobrou, porque
// as provas foram classificadas nos itens do edital antigo. Em vez de contar a mesma prova de novo, o item novo
// EMPRESTA a incidência do item parecido (a pessoa confere a ligação). Nenhuma prova é copiada nem somada duas vezes.

import type { EstadoApp } from './tipos'

export interface EmprestimoDeIncidencia {
  /** nº do item de onde vem a incidência. */
  de: number
  /** Texto dos dois itens quando a ligação foi feita: se algum deles mudar (edital substituído), a ligação deixa de valer. */
  textoDe: string
  textoPara: string
  /** 1 = escolhida à mão; menor = sugerida pelo texto. */
  confianca: number
  /** AAAA-MM-DD */
  em: string
}

/** Só as ligações cujos dois itens ainda existem com o mesmo texto e cujo item de origem não é ele mesmo. */
export function emprestimosValidos(e: Pick<EstadoApp, 'editalItens' | 'incidenciaEmprestada'>): Map<number, number> {
  const out = new Map<number, number>()
  const itens = new Map(e.editalItens.map((i) => [i.n, i.item]))
  for (const [k, x] of Object.entries(e.incidenciaEmprestada ?? {})) {
    const para = Number(k)
    if (para === x.de) continue
    if (itens.get(para) === x.textoPara && itens.get(x.de) === x.textoDe) out.set(para, x.de)
  }
  return out
}
