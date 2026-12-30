// Apresentação do resultado da conferência da resposta da IA (passo 4 do Planejar coleta).
// Só reorganiza o que validarResposta já decidiu: nenhuma regra de validação nasce nem muda aqui.
import { NOME_UNIVERSO, type Bloqueio, type ResultadoDaValidacao } from '../planejarFontes'

export interface ItemDoGrupo { motivo: string; nomes: { nome: string; codigo: string | null }[]; sugestao?: Bloqueio['sugestao'] }
export interface GrupoDeFeedback {
  chave: 'fora' | 'confira' | 'saber'
  titulo: string
  /** O que a pessoa precisa (ou não precisa) fazer com este grupo. */
  oQueFazer: string
  itens: ItemDoGrupo[]
}
export interface ResumoDaConferencia {
  titulo: string
  /** Frase curta dizendo se dá para seguir. */
  seguir: string
  podeContinuar: boolean
  erros: string[]
  grupos: GrupoDeFeedback[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Avisos e recusas iguais viram uma linha só, com a lista de nomes (o código fica em segundo plano). */
function agrupar(lista: Bloqueio[]): ItemDoGrupo[] {
  const por = new Map<string, ItemDoGrupo>()
  for (const b of lista) {
    const it = por.get(b.motivo) ?? { motivo: b.motivo, nomes: [], sugestao: b.sugestao }
    if (b.id) {
      const nome = b.nome ?? b.id
      if (!it.nomes.some((x) => x.codigo === b.id)) it.nomes.push({ nome, codigo: b.nome && b.nome !== b.id ? b.id : null })
    }
    por.set(b.motivo, it)
  }
  return [...por.values()]
}

export function resumirConferencia(r: ResultadoDaValidacao): ResumoDaConferencia {
  if (!r.ok || !r.plano) {
    return { titulo: 'Não consegui ler esta resposta', seguir: 'Nada foi aproveitado. Ajuste a resposta (ou peça à IA para corrigir) e confira de novo.', podeContinuar: false, erros: r.erros, grupos: [] }
  }
  const f = r.plano.filtros.length, p = r.plano.provas.length
  const prontos = [f ? plural(f, 'filtro', 'filtros') : '', p ? plural(p, 'prova', 'provas') : ''].filter(Boolean).join(' e ')
  const fora = r.bloqueios.length
  const titulo = prontos
    ? `${prontos} ${f + p === 1 ? 'pronto' : 'prontos'} para coletar${fora ? `, ${fora === 1 ? '1 ficou de fora' : `${fora} ficaram de fora`}` : ''}`
    : `Nada aproveitável nesta resposta${fora ? ` (${fora === 1 ? '1 item ficou de fora' : `${fora} itens ficaram de fora`})` : ''}`
  const podeContinuar = f + p > 0
  const confira = agrupar(r.avisos.filter((a) => a.nivel !== 'saber'))
  const saber = agrupar(r.avisos.filter((a) => a.nivel === 'saber'))
  const grupos: GrupoDeFeedback[] = []
  if (fora) grupos.push({ chave: 'fora', titulo: 'Ficou de fora', oQueFazer: 'Estes itens não entram na lista. Se você precisa deles, peça à IA para corrigir e cole a resposta de novo; se não, pode seguir sem eles.', itens: agrupar(r.bloqueios) })
  if (confira.length) grupos.push({ chave: 'confira', titulo: 'Confira', oQueFazer: 'Dá para continuar, mas confira estes pontos na hora de importar os dados.', itens: confira })
  if (saber.length) grupos.push({ chave: 'saber', titulo: 'Só para saber', oQueFazer: 'Nada a fazer.', itens: saber })
  return {
    titulo,
    seguir: podeContinuar
      ? 'Dá para continuar: guarde o plano e siga a lista de coleta abaixo.'
      : 'Não dá para continuar com esta resposta: peça à IA para corrigir os itens abaixo e cole de novo.',
    podeContinuar, erros: [], grupos,
  }
}

/** Para a legenda dos usos (U1, U2, U3) sempre pelo nome. */
export const nomeDoUso = (u: 'U1' | 'U2' | 'U3') => NOME_UNIVERSO[u]
