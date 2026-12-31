// Pendências da ligação com o edital: lista por nó, decisão em lote, prompt para IA externa só dos nós não resolvidos e leitura
// validada da resposta. A IA só sugere destino; o app nunca recebe contagem dela e nada vale sem a pessoa confirmar na prévia.
import type { EstadoApp } from '../tipos'
import { classificarInstantaneo } from './escopo'
import { instantaneosEfetivos } from './serie'
import type { DestinoDoNo, EstadoFontes } from './tipos'

export interface PendenciaDoNo {
  noId: string
  nome: string
  caminho: string[]
  materia: string
  materiaPlanoId: string | null
  contagem: number
  motivo: 'sem-materia' | 'sem-equivalencia' | 'sugestao'
  sugestao?: { n: number; item: string; nota: number }
}

/** Parcelas pendentes dos períodos ativos, somadas por nó (o mesmo nó em vários anos é uma decisão só). */
export function pendenciasDasFontes(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'>, f: EstadoFontes, hoje: string): { lista: PendenciaDoNo[]; questoes: number } {
  const mapa = new Map<string, PendenciaDoNo>()
  for (const i of instantaneosEfetivos(f, hoje, []).usados) {
    for (const p of classificarInstantaneo(e, f, i).parcelas) {
      if (p.estado !== 'pendente') continue
      const atual = mapa.get(p.noId)
      if (atual) atual.contagem += p.contagem
      else mapa.set(p.noId, { noId: p.noId, nome: p.nome, caminho: p.caminho, materia: p.materia, materiaPlanoId: p.materiaPlanoId, contagem: p.contagem, motivo: !p.materiaPlanoId ? 'sem-materia' : p.sugestao ? 'sugestao' : 'sem-equivalencia', ...(p.sugestao ? { sugestao: p.sugestao } : {}) })
    }
  }
  const lista = [...mapa.values()].sort((a, b) => b.contagem - a.contagem)
  return { lista, questoes: lista.reduce((s, p) => s + p.contagem, 0) }
}

export function decidirNos(f: EstadoFontes, noIds: string[], destino: DestinoDoNo): EstadoFontes {
  const decisoes = { ...f.decisoes }
  for (const id of noIds) decisoes[id] = destino
  return { ...f, decisoes }
}
export function removerDecisao(f: EstadoFontes, noId: string): EstadoFontes {
  const { [noId]: _tirada, ...resto } = f.decisoes
  return { ...f, decisoes: resto }
}

// ---------------------------------------------------------------- prompt para IA externa

const CURTO = (s: string) => (s.length > 90 ? `${s.slice(0, 90)}…` : s)

export function promptPendencias(e: Pick<EstadoApp, 'materias' | 'editalItens'>, pend: PendenciaDoNo[], limite = 60): { texto: string; ids: Map<string, string> } {
  const usadas = pend.slice(0, limite)
  const ids = new Map(usadas.map((p, k) => [`P${k + 1}`, p.noId]))
  const materiasUsadas = new Set(usadas.map((p) => p.materiaPlanoId).filter(Boolean) as string[])
  const itens = e.editalItens.filter((i) => !materiasUsadas.size || materiasUsadas.has(i.materiaId) || usadas.some((p) => !p.materiaPlanoId))
  const nomeMat = (id: string) => e.materias.find((m) => m.id === id)?.nome ?? id
  const texto = `Preciso ligar assuntos da árvore do Tec Concursos aos itens do edital do meu concurso. Só ligue quando o conteúdo for realmente o mesmo. Não invente quantidades, não some nada e não crie itens novos.

ASSUNTOS DO TEC (id | caminho completo)
${usadas.map((p, k) => `P${k + 1} | ${p.caminho.join(' > ')}`).join('\n')}

ITENS DO EDITAL (número | matéria | texto)
${itens.map((i) => `${i.n} | ${nomeMat(i.materiaId)} | ${CURTO(i.item)}`).join('\n')}

RESPONDA SÓ COM UM JSON, uma entrada por assunto do Tec:
[{"id":"P1","destino":12,"justificativa":"mesmo tema"}, {"id":"P2","destino":"fora","justificativa":"não consta no edital"}, {"id":"P3","destino":"pendente","justificativa":"ambíguo entre 4 e 5"}]
- "destino" é o NÚMERO de um único item do edital, ou "fora" (só se o conteúdo claramente não está no edital), ou "pendente" quando houver dúvida.
- Na dúvida, use "pendente". Uma frase curta na justificativa.`
  return { texto, ids }
}

export interface RespostaDePendencia {
  noId: string
  rotulo: string
  destino: DestinoDoNo | null
  justificativa: string
  /** Por que a linha não foi aceita (resposta inválida, item inexistente, id desconhecido). */
  rejeitada?: string
}

/** Valida a resposta colada. Nada é aplicado aqui: a tela mostra a prévia e a pessoa confirma. */
export function lerRespostaPendencias(resposta: string, ids: Map<string, string>, e: Pick<EstadoApp, 'editalItens'>): RespostaDePendencia[] {
  const limpa = resposta.replace(/```(?:json)?/gi, '').trim()
  const ini = limpa.indexOf('[')
  const fim = limpa.lastIndexOf(']')
  let dados: unknown
  try {
    dados = JSON.parse(ini >= 0 && fim > ini ? limpa.slice(ini, fim + 1) : limpa)
  } catch {
    return []
  }
  if (!Array.isArray(dados)) return []
  const itens = new Map(e.editalItens.map((i) => [i.n, i]))
  const vistos = new Set<string>()
  return dados.map((d: unknown) => {
    const o = (d && typeof d === 'object' ? d : {}) as { id?: unknown; destino?: unknown; justificativa?: unknown }
    const rotulo = String(o.id ?? '')
    const noId = ids.get(rotulo) ?? ''
    const justificativa = typeof o.justificativa === 'string' ? o.justificativa.slice(0, 200) : ''
    const base = { noId, rotulo, justificativa }
    if (!noId) return { ...base, destino: null, rejeitada: 'id que não estava na lista' }
    if (vistos.has(rotulo)) return { ...base, destino: null, rejeitada: 'id repetido' }
    vistos.add(rotulo)
    if (o.destino === 'fora') return { ...base, destino: { destino: 'fora' } as DestinoDoNo }
    if (o.destino === 'pendente') return { ...base, destino: null }
    const n = Number(o.destino)
    const item = Number.isInteger(n) ? itens.get(n) : undefined
    if (!item) return { ...base, destino: null, rejeitada: 'o item não existe no edital' }
    return { ...base, destino: { destino: 'item', n, item: item.item } as DestinoDoNo }
  })
}

export interface GrupoDePendencias { materia: string; itens: PendenciaDoNo[]; questoes: number; comSugestao: number }
export type FiltroDePendencias = 'todas' | 'com-sugestao' | 'sem-sugestao'

/** Agrupa por matéria (maior volume primeiro, bloqueios sem matéria no topo) para a tela não despejar centenas de linhas de uma vez. */
export function agruparPendencias(lista: PendenciaDoNo[], filtro: FiltroDePendencias = 'todas'): GrupoDePendencias[] {
  const ok = (p: PendenciaDoNo) => (filtro === 'todas' ? true : filtro === 'com-sugestao' ? !!p.sugestao : !p.sugestao)
  const m = new Map<string, PendenciaDoNo[]>()
  for (const p of lista.filter(ok)) {
    const k = p.materia || 'Sem matéria identificada'
    m.set(k, [...(m.get(k) ?? []), p])
  }
  const grupos = [...m.entries()].map(([materia, itens]) => ({ materia, itens: itens.sort((a, b) => b.contagem - a.contagem), questoes: itens.reduce((s, p) => s + p.contagem, 0), comSugestao: itens.filter((p) => p.sugestao).length }))
  const semMateria = (g: GrupoDePendencias) => (g.itens.every((p) => !p.materiaPlanoId) ? 0 : 1)
  return grupos.sort((a, b) => semMateria(a) - semMateria(b) || b.questoes - a.questoes)
}

/** Só as que têm sugestão do próprio app (revisáveis: a decisão pode ser desfeita). Nenhuma sem sugestão entra no lote. */
export const pendenciasComSugestaoSegura = (lista: PendenciaDoNo[]) => lista.filter((p) => !!p.sugestao)

/** As sem sugestão do app: as que precisam de uma decisão da pessoa e, sem ela, ficariam aguardando para sempre. */
export const pendenciasSemSugestao = (lista: PendenciaDoNo[]) => lista.filter((p) => !p.sugestao)

/** Marca vários nós de uma vez como fora do edital (a pessoa confirma antes; desfazível logo depois, e cada nó pode ser religado depois). */
export function marcarForaDoEdital(f: EstadoFontes, lista: PendenciaDoNo[]): EstadoFontes {
  return decidirNos(f, lista.map((p) => p.noId), { destino: 'fora' })
}

/** Confirma várias sugestões de uma vez. */
export function confirmarSugestoes(f: EstadoFontes, lista: PendenciaDoNo[]): EstadoFontes {
  return lista.reduce((g, p) => (p.sugestao ? decidirNos(g, [p.noId], { destino: 'item', n: p.sugestao.n, item: p.sugestao.item }) : g), f)
}
