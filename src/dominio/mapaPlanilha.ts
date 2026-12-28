import { semAcento } from './importacao'
import { chaveTec } from './tecPlanilha'
import { topicosDoTec } from './equivalencia'
import type { EstadoApp, ItemEdital } from './tipos'

/**
 * Importa a aba "Mapa" da planilha (matéria, tópico do Tec, nº do item, texto do item) copiada
 * e colada. Só liga tópicos que o plano já conhece e nunca troca o que foi confirmado à mão ou
 * pela IA. A ligação só é "certa" quando o texto do item da planilha bate com o do edital do app
 * (os números podem ser outros); sem esse texto ou com texto diferente fica "duvidosa".
 */

export interface LinhaMapa {
  materia: string
  topico: string
  /** Nº do item na planilha; 0 = Geral ou Fora (sem item específico). */
  n: number
  /** "Geral" ou "Fora" quando a planilha marcou assim. */
  marca?: 'Geral' | 'Fora'
  /** Texto do item na planilha, sem o número. */
  textoItem: string
}

export function lerMapa(texto: string): LinhaMapa[] {
  const out: LinhaMapa[] = []
  for (const bruta of texto.split(/\r?\n/)) {
    const c = bruta.split('\t').map((x) => x.replace(/^"|"$/g, '').trim())
    if (c.length < 3 || !c[0] || !c[1]) continue
    const t = c[2]
    const marca = /^geral$/i.test(t) ? 'Geral' : /^fora$/i.test(t) ? 'Fora' : undefined
    if (!marca && !/^\d+$/.test(t)) continue // cabeçalho ou linha solta
    const textoItem = (c[3] ?? '').replace(/^\s*\d+\s*·\s*/, '')
    out.push({ materia: c[0], topico: c[1], n: marca ? 0 : Number(t), marca, textoItem: marca ? '' : textoItem })
  }
  return out
}

export type SituacaoMapa = 'certa' | 'duvidosa' | 'mantida' | 'sem-item'

export interface LigacaoMapa {
  materiaId: string
  topico: string
  item: ItemEdital | null
  situacao: SituacaoMapa
  motivo?: string
}

export interface PreviaMapa {
  ligacoes: LigacaoMapa[]
  /** Matérias do Mapa que não achei no plano. */
  materiasSemPar: string[]
  /** Linhas do Mapa cujos tópicos o plano ainda não conhece (ignoradas). */
  semTopico: number
}


function acharMateria(estado: EstadoApp, nome: string): string | undefined {
  const k = semAcento(nome)
  const ms = estado.materias
  return (ms.find((m) => semAcento(m.nome) === k) ?? ms.find((m) => semAcento(m.id) === k) ?? ms.find((m) => semAcento(m.nome).startsWith(k) || k.startsWith(semAcento(m.nome))))?.id
}

export function previaDoMapa(estado: EstadoApp, linhas: LinhaMapa[]): PreviaMapa {
  const conhecidos = new Map(topicosDoTec(estado).map((t) => [chaveTec(t.materiaId, t.topico), t]))
  const salvas = estado.equivalencias ?? {}
  const sem = new Set<string>()
  const vistos = new Set<string>()
  const ligacoes: LigacaoMapa[] = []
  let semTopico = 0
  for (const l of linhas) {
    const materiaId = acharMateria(estado, l.materia)
    if (!materiaId) {
      sem.add(l.materia)
      continue
    }
    const k = chaveTec(materiaId, l.topico)
    const t = conhecidos.get(k)
    if (!t) {
      semTopico++
      continue
    }
    if (vistos.has(k)) continue
    vistos.add(k)
    const s = salvas[k]
    if (s && (s.origem === 'manual' || s.origem === 'ia')) {
      ligacoes.push({ materiaId, topico: t.topico, item: null, situacao: 'mantida' })
      continue
    }
    if (!l.n) {
      ligacoes.push({ materiaId, topico: t.topico, item: null, situacao: 'sem-item', motivo: l.marca === 'Fora' ? 'Fora do edital' : 'Geral da matéria' })
      continue
    }
    const itens = estado.editalItens.filter((i) => i.materiaId === materiaId)
    const alvo = semAcento(l.textoItem)
    const porTexto = alvo ? itens.find((i) => semAcento(i.item) === alvo) : undefined
    if (porTexto) {
      ligacoes.push({ materiaId, topico: t.topico, item: porTexto, situacao: 'certa' })
      continue
    }
    // O item pode estar em outra matéria do plano (ex.: Docker, que a planilha põe em Sistemas
    // Operacionais mas o edital do app tem em Desenvolvimento). Só liga se o texto for idêntico
    // e único em todo o edital.
    const outras = alvo ? estado.editalItens.filter((i) => semAcento(i.item) === alvo) : []
    if (outras.length === 1) {
      const nomeOutra = estado.materias.find((m) => m.id === outras[0].materiaId)?.nome ?? outras[0].materiaId
      ligacoes.push({ materiaId, topico: t.topico, item: outras[0], situacao: 'certa', motivo: `Item de ${nomeOutra}` })
      continue
    }
    if (outras.length > 1) {
      ligacoes.push({ materiaId, topico: t.topico, item: null, situacao: 'duvidosa', motivo: `O texto do item ${l.n} aparece em mais de uma matéria do plano` })
      continue
    }
    const porN = itens.find((i) => i.n === l.n)
    if (porN) ligacoes.push({ materiaId, topico: t.topico, item: porN, situacao: 'duvidosa', motivo: alvo ? `A planilha diz "${l.textoItem}"` : 'A planilha colada não trouxe o texto do item' })
    else ligacoes.push({ materiaId, topico: t.topico, item: null, situacao: 'duvidosa', motivo: `Não achei o item ${l.n}${l.textoItem ? ' (' + l.textoItem + ')' : ''} no edital do plano` })
  }
  return { ligacoes, materiasSemPar: [...sem], semTopico }
}

/** Grava as ligações escolhidas (como confirmadas). Quem já estava confirmado não é tocado. */
export function aplicarMapa(estado: EstadoApp, ligacoes: LigacaoMapa[]): EstadoApp {
  const equivalencias = { ...(estado.equivalencias ?? {}) }
  for (const l of ligacoes) {
    if (l.situacao === 'mantida') continue
    const k = chaveTec(l.materiaId, l.topico)
    const s = equivalencias[k]
    if (s && (s.origem === 'manual' || s.origem === 'ia')) continue
    if (!l.item && l.situacao === 'duvidosa') continue
    equivalencias[k] = l.item ? { n: l.item.n, item: l.item.item, origem: 'manual' } : { n: 0, item: '', origem: 'manual' }
  }
  return { ...estado, equivalencias }
}
