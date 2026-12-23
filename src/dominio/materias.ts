import { parecenca } from './importacao'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'

// Aba Matérias: tudo de uma matéria num lugar só, com os tópicos (itens do edital).

export interface UsoMateria {
  log: number
  sessoes: number
  topicos: number
  revisao: number
  agendadas: number
}

/** Quanto do plano depende da matéria (para avisar antes de apagar). */
export function usoDaMateria(e: EstadoApp, id: string): UsoMateria {
  const nome = e.materias.find((m) => m.id === id)?.nome
  return {
    log: e.log.filter((l) => l.materiaId === id).length,
    sessoes: (e.sessoes ?? []).filter((s) => s.materiaId === id).length,
    topicos: e.editalItens.filter((i) => i.materiaId === id).length,
    revisao: e.revisao.filter((t) => t.materia === nome).length,
    agendadas: (e.agendadas ?? []).filter((a) => a.materiaId === id).length,
  }
}

/** Apaga a matéria e tudo que é dela: tópicos, registros de questões, sessões, revisões e erros do Tec. */
export function removerMateria(e: EstadoApp, id: string): EstadoApp {
  const m = e.materias.find((x) => x.id === id)
  if (!m) return e
  const itens = new Set(e.editalItens.filter((i) => i.materiaId === id).map((i) => String(i.n)))
  const edital = Object.fromEntries(Object.entries(e.edital).filter(([n]) => !itens.has(n)))
  const marcacoes = { ...e.giro.marcacoes }
  delete marcacoes[id]
  const anotacoes = { ...(e.anotacoes ?? {}) }
  delete anotacoes[id]
  return {
    ...e,
    materias: e.materias.filter((x) => x.id !== id),
    giro: { ...e.giro, ordem: e.giro.ordem.filter((x) => x !== id), marcacoes },
    editalItens: e.editalItens.filter((i) => i.materiaId !== id),
    edital,
    log: e.log.filter((l) => l.materiaId !== id),
    sessoes: (e.sessoes ?? []).filter((s) => s.materiaId !== id),
    revisao: e.revisao.filter((t) => t.materia !== m.nome),
    agendadas: (e.agendadas ?? []).filter((a) => a.materiaId !== id),
    simulados: (e.simulados ?? []).map((s) => ({ ...s, linhas: s.linhas.filter((l) => l.materiaId !== id) })),
    errosTec: {
      ...e.errosTec,
      materias: e.errosTec.materias.filter((x) => x.materiaId !== id),
      topicos: e.errosTec.topicos.filter((x) => x.materiaId !== id),
    },
    anotacoes,
  }
}

/** Renomear a matéria também acerta o nome na fila de revisão (que guarda o nome). */
export function renomearMateria(e: EstadoApp, id: string, nome: string): EstadoApp {
  const limpo = nome.trim()
  const velho = e.materias.find((m) => m.id === id)?.nome
  if (!limpo || !velho) return e
  return {
    ...e,
    materias: e.materias.map((m) => (m.id === id ? { ...m, nome: limpo } : m)),
    revisao: e.revisao.map((t) => (t.materia === velho ? { ...t, materia: limpo } : t)),
  }
}

export const topicosDe = (e: EstadoApp, materiaId: string) => e.editalItens.filter((i) => i.materiaId === materiaId)

/** Se a matéria pesava pelo número de itens, acompanha o novo número de tópicos. */
function acertarItens(e: EstadoApp, materiaId: string, antes: number): EstadoApp {
  const depois = topicosDe(e, materiaId).length
  return {
    ...e,
    materias: e.materias.map((m) => (m.id === materiaId && (m.itensEdital === antes || antes === 0) && depois > 0 ? { ...m, itensEdital: depois } : m)),
  }
}

export function novoTopico(e: EstadoApp, materiaId: string, texto: string, nivel = 1): EstadoApp {
  const limpo = texto.trim()
  if (!limpo) return e
  const antes = topicosDe(e, materiaId).length
  const n = e.editalItens.reduce((max, i) => Math.max(max, i.n), 0) + 1
  const doMesmo = topicosDe(e, materiaId)
  const item: ItemEdital = { n, bloco: doMesmo[0]?.bloco ?? '', materiaId, item: limpo, edital: '', nivel }
  // Entra logo depois do último tópico da matéria, para o edital continuar agrupado.
  const ultimo = doMesmo.length ? e.editalItens.lastIndexOf(doMesmo[doMesmo.length - 1]) : e.editalItens.length - 1
  const editalItens = [...e.editalItens]
  editalItens.splice(ultimo + 1, 0, item)
  return acertarItens({ ...e, editalItens }, materiaId, antes)
}

export function alterarTopico(e: EstadoApp, n: number, patch: Partial<Pick<ItemEdital, 'item' | 'nivel' | 'edital'>>): EstadoApp {
  return { ...e, editalItens: e.editalItens.map((i) => (i.n === n ? { ...i, ...patch } : i)) }
}

export function removerTopico(e: EstadoApp, n: number): EstadoApp {
  const item = e.editalItens.find((i) => i.n === n)
  if (!item) return e
  const antes = topicosDe(e, item.materiaId).length
  const edital = { ...e.edital }
  delete edital[String(n)]
  return acertarItens({ ...e, editalItens: e.editalItens.filter((i) => i.n !== n), edital }, item.materiaId, antes)
}

/** Sobe (-1) ou desce (+1) o tópico entre os da mesma matéria. */
export function moverTopico(e: EstadoApp, n: number, direcao: -1 | 1): EstadoApp {
  const item = e.editalItens.find((i) => i.n === n)
  if (!item) return e
  const doMesmo = topicosDe(e, item.materiaId)
  const k = doMesmo.indexOf(item)
  const outro = doMesmo[k + direcao]
  if (!outro) return e
  const lista = [...e.editalItens]
  const a = lista.indexOf(item)
  const b = lista.indexOf(outro)
  ;[lista[a], lista[b]] = [lista[b], lista[a]]
  return { ...e, editalItens: lista }
}

export interface AcertoTopicos {
  /** nº do item do edital → questões e acertos dos tópicos do Tec/Log ligados a ele. */
  porItem: Map<number, { resolvidas: number; acertos: number; topicos: string[] }>
  /** Tópicos do Log que não parecem com nenhum item do edital. */
  soltos: { topico: string; resolvidas: number; acertos: number }[]
}

/**
 * Liga cada tópico do Log (nome do filtro do Tec) ao item do edital mais parecido da
 * mesma matéria, para mostrar o acerto ao lado do item. Sem parecença suficiente, fica solto.
 */
export function acertoPorItem(
  itens: ItemEdital[],
  linhas: LogQuestao[],
  corte = 0.5,
  /** Equivalência do plano (tópico do Tec → item do edital); sem ela, usa a parecença do nome. */
  equivalente?: (materiaId: string, topico: string) => { item: ItemEdital | null },
): AcertoTopicos {
  const porTopico = new Map<string, { resolvidas: number; acertos: number; materiaId: string }>()
  for (const l of linhas) {
    const k = l.topico.trim() || '(sem tópico)'
    const x = porTopico.get(k) ?? { resolvidas: 0, acertos: 0, materiaId: l.materiaId }
    x.resolvidas += l.resolvidas
    x.acertos += l.acertos
    porTopico.set(k, x)
  }
  const porItem: AcertoTopicos['porItem'] = new Map()
  const soltos: AcertoTopicos['soltos'] = []
  const ns = new Set(itens.map((i) => i.n))
  for (const [topico, x] of porTopico) {
    let melhor: { n: number; nota: number } | null = null
    if (equivalente) {
      const it = topico === '(sem tópico)' ? null : equivalente(x.materiaId, topico).item
      if (it && ns.has(it.n)) melhor = { n: it.n, nota: 1 }
    } else {
      for (const i of itens) {
        const nota = parecenca(topico, i.item)
        if (nota >= corte && (!melhor || nota > melhor.nota)) melhor = { n: i.n, nota }
      }
    }
    if (!melhor) {
      soltos.push({ topico, resolvidas: x.resolvidas, acertos: x.acertos })
      continue
    }
    const g = porItem.get(melhor.n) ?? { resolvidas: 0, acertos: 0, topicos: [] }
    g.resolvidas += x.resolvidas
    g.acertos += x.acertos
    g.topicos.push(topico)
    porItem.set(melhor.n, g)
  }
  soltos.sort((a, b) => b.resolvidas - a.resolvidas)
  return { porItem, soltos }
}

/** Palavra do nome da matéria → emoji que ajuda a reconhecê-la de relance (sem acento, minúsculas). */
const EMOJIS_MATERIA: [RegExp, string][] = [
  [/portugu|redac|redaç|interpreta/, '📖'],
  [/inform|tecnolog|computa/, '💻'],
  [/raciocin|matem|logic|estatist/, '🧩'],
  [/constitu/, '🏛️'],
  [/administr/, '🗂️'],
  [/process/, '📜'],
  [/trabalh|previd|seguridade/, '⚖️'],
  [/penal|crimin/, '🚔'],
  [/tribut|financ|contab|orcament|afo/, '💰'],
  [/civil|direito/, '⚖️'],
  [/atualid|geograf|histor/, '📰'],
  [/ingl|english/, '🌐'],
  [/etica|ético|etico/, '🤝'],
  [/saude|sus|enferm/, '🩺'],
]

/** Emoji de uma matéria pelo nome; 📚 quando nenhuma palavra bate. */
export function emojiDaMateria(nome: string): string {
  const n = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return EMOJIS_MATERIA.find(([re]) => re.test(n))?.[1] ?? '📚'
}

/** Emoji de um título da fila ("Português", "Revisão: Português", "Caderno de erros"). */
export function emojiDoTitulo(titulo: string): string {
  if (/^caderno de erros/i.test(titulo)) return '📝'
  if (/^revis/i.test(titulo)) return '🔁'
  return emojiDaMateria(titulo)
}
