import type { EstadoApp } from '../tipos'
import { metodoPorId, type PerfilAprendizagem } from './perfil'

/**
 * Material de estudo que a pessoa cadastrou (ou importou, com prévia) e ligou a um assunto e/ou método. É opcional: nenhum plano
 * depende dele. O app nunca abre, lê nem inventa o conteúdo; guarda só nome, link e o ponto de retomada que a pessoa informar.
 */
export interface MaterialDeEstudo {
  id: string
  nome: string
  /** Só http ou https. */
  link?: string
  /** Trecho ou posição para retomar: "cap. 3, p. 40", "12:30 da aula". */
  retomada?: string
  /** Métodos do catálogo a que serve. Vazio = qualquer método. */
  metodoIds: string[]
  /** Escopo: matéria e, se houver, o item estável do edital. Sem matéria = serve a qualquer assunto. */
  materiaId?: string
  n?: number
  fonte: 'manual' | 'importado'
  criadoEm: string
  arquivado?: boolean
}

export const NOME_MAX = 120
export const RETOMADA_MAX = 200

/** Aceita só endereços http(s) bem formados. Qualquer outra coisa (javascript:, data:, texto solto) é recusada. */
export function linkValido(texto: string | undefined | null): string | null {
  const t = (texto ?? '').trim()
  if (!t || t.length > 2000) return null
  try {
    const u = new URL(t)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

export interface EntradaDeMaterial {
  nome: string
  link?: string
  retomada?: string
  metodoIds?: string[]
  materiaId?: string
  n?: number
  fonte?: MaterialDeEstudo['fonte']
}

const limpo = (t: string | undefined, max: number) => (t ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
const mesmoEscopo = (a: Pick<MaterialDeEstudo, 'materiaId' | 'n'>, b: Pick<MaterialDeEstudo, 'materiaId' | 'n'>) => a.materiaId === b.materiaId && a.n === b.n

export type ResultadoDeMaterial = { ok: true; estado: EstadoApp; material: MaterialDeEstudo; repetido: boolean } | { ok: false; erro: string }

/**
 * Cadastra um material. Repetir o mesmo link (ou o mesmo nome sem link) no mesmo escopo não duplica: reaproveita o que existe
 * (e reabre se estava arquivado), juntando os métodos novos.
 */
export function adicionarMaterial(e: EstadoApp, entrada: EntradaDeMaterial, agora: string): ResultadoDeMaterial {
  const nome = limpo(entrada.nome, NOME_MAX)
  if (!nome) return { ok: false, erro: 'Dê um nome ao material.' }
  const textoLink = (entrada.link ?? '').trim()
  const link = textoLink ? linkValido(textoLink) : null
  if (textoLink && !link) return { ok: false, erro: 'O link precisa começar com http:// ou https://.' }
  const lista = e.materiais ?? []
  const escopo = { materiaId: entrada.materiaId, n: entrada.materiaId ? entrada.n : undefined }
  const metodoIds = [...new Set(entrada.metodoIds ?? [])].sort()
  const igual = lista.find((m) => mesmoEscopo(m, escopo) && (link ? m.link === link : !m.link && m.nome.toLowerCase() === nome.toLowerCase()))
  if (igual) {
    const unidos = [...new Set([...igual.metodoIds, ...metodoIds])].sort()
    const retomada = limpo(entrada.retomada, RETOMADA_MAX) || igual.retomada
    const novo: MaterialDeEstudo = { ...igual, metodoIds: unidos, ...(retomada ? { retomada } : {}), arquivado: undefined }
    delete novo.arquivado
    const mudou = JSON.stringify(novo) !== JSON.stringify(igual)
    return { ok: true, repetido: true, material: novo, estado: mudou ? { ...e, materiais: lista.map((m) => (m.id === igual.id ? novo : m)) } : e }
  }
  const n = lista.reduce((mx, m) => Math.max(mx, Number(m.id.replace(/^m-/, '')) || 0), 0) + 1
  const retomada = limpo(entrada.retomada, RETOMADA_MAX)
  const material: MaterialDeEstudo = {
    id: `m-${n}`,
    nome,
    ...(link ? { link } : {}),
    ...(retomada ? { retomada } : {}),
    metodoIds,
    ...(escopo.materiaId ? { materiaId: escopo.materiaId } : {}),
    ...(escopo.materiaId && escopo.n !== undefined ? { n: escopo.n } : {}),
    fonte: entrada.fonte ?? 'manual',
    criadoEm: agora,
  }
  return { ok: true, repetido: false, material, estado: { ...e, materiais: [...lista, material] } }
}

export function editarMaterial(e: EstadoApp, id: string, mudanca: Partial<Pick<MaterialDeEstudo, 'nome' | 'retomada' | 'link' | 'metodoIds' | 'arquivado'>>): EstadoApp {
  const lista = e.materiais ?? []
  const atual = lista.find((m) => m.id === id)
  if (!atual) return e
  const novo: MaterialDeEstudo = { ...atual }
  if (mudanca.nome !== undefined) novo.nome = limpo(mudanca.nome, NOME_MAX) || atual.nome
  if (mudanca.retomada !== undefined) {
    const r = limpo(mudanca.retomada, RETOMADA_MAX)
    if (r) novo.retomada = r
    else delete novo.retomada
  }
  if (mudanca.link !== undefined) {
    const l = mudanca.link.trim() ? linkValido(mudanca.link) : null
    if (l) novo.link = l
    else if (!mudanca.link.trim()) delete novo.link
  }
  if (mudanca.metodoIds) novo.metodoIds = [...new Set(mudanca.metodoIds)].sort()
  if (mudanca.arquivado !== undefined) {
    if (mudanca.arquivado) novo.arquivado = true
    else delete novo.arquivado
  }
  return JSON.stringify(novo) === JSON.stringify(atual) ? e : { ...e, materiais: lista.map((m) => (m.id === id ? novo : m)) }
}

/**
 * Materiais que servem a um assunto e método: o mais específico primeiro (item do edital, depois matéria, depois geral).
 * Um material com métodos definidos só aparece para esses métodos. Arquivados ficam de fora. Sem material: lista vazia (nunca inventa).
 */
export function materiaisDoAlvo(e: Pick<EstadoApp, 'materiais'>, alvo: { materiaId: string; n?: number; metodoIds?: string[] }): MaterialDeEstudo[] {
  const peso = (m: MaterialDeEstudo): number | null => {
    if (m.arquivado) return null
    if (m.metodoIds.length && alvo.metodoIds && !m.metodoIds.some((id) => alvo.metodoIds!.includes(id))) return null
    const doMetodo = m.metodoIds.length && alvo.metodoIds ? 0.5 : 0 // feito para este método: vem antes de um geral do mesmo nível
    if (m.materiaId === undefined) return 1 + doMetodo
    if (m.materiaId !== alvo.materiaId) return null
    if (m.n === undefined) return 2 + doMetodo
    return m.n === alvo.n ? 4 + doMetodo : null
  }
  return (e.materiais ?? [])
    .map((m) => ({ m, p: peso(m) }))
    .filter((x): x is { m: MaterialDeEstudo; p: number } => x.p !== null)
    .sort((a, b) => b.p - a.p || a.m.nome.localeCompare(b.m.nome))
    .map((x) => x.m)
}

// ---------------------------------------------------------------- importar metadados de recurso (resposta colada de outra IA)

export const FORMATO_MATERIAIS = 'buda-materiais'
export const VERSAO_MATERIAIS = 1

export interface ItemPrevisto {
  posicao: number
  situacao: 'aceito' | 'recusado'
  motivo?: string
  /** Avisos que não impedem (por exemplo, link que o app não verificou). */
  avisos: string[]
  entrada?: EntradaDeMaterial
  repetido?: boolean
}

export interface PreviaDeMateriais {
  ok: boolean
  erro?: string
  itens: ItemPrevisto[]
}

/**
 * Lê e valida o JSON colado. Cada item precisa apontar para um assunto que EXISTE no plano (matéria e item do edital) e, se citar
 * um método, para um método do catálogo. O app não confere se o link existe e não aceita nada que não seja http(s). Nada é gravado aqui.
 */
export function lerMateriais(texto: string, e: EstadoApp, perfil: PerfilAprendizagem): PreviaDeMateriais {
  let bruto: unknown
  try {
    bruto = JSON.parse(texto.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''))
  } catch {
    return { ok: false, erro: 'Isto não é um JSON válido. Cole só a resposta da IA, no formato pedido.', itens: [] }
  }
  const obj = bruto as { formato?: unknown; versao?: unknown; itens?: unknown } | null
  if (!obj || typeof obj !== 'object' || obj.formato !== FORMATO_MATERIAIS) return { ok: false, erro: `O formato precisa ser "${FORMATO_MATERIAIS}".`, itens: [] }
  if (obj.versao !== VERSAO_MATERIAIS) return { ok: false, erro: `Versão ${String(obj.versao)} não é aceita; use a versão ${VERSAO_MATERIAIS}.`, itens: [] }
  if (!Array.isArray(obj.itens)) return { ok: false, erro: 'Faltou a lista "itens".', itens: [] }
  if (obj.itens.length > 50) return { ok: false, erro: 'São itens demais de uma vez (máximo 50).', itens: [] }
  const itens: ItemPrevisto[] = obj.itens.map((x, i): ItemPrevisto => {
    const posicao = i + 1
    const it = x as { nome?: unknown; link?: unknown; retomada?: unknown; metodoId?: unknown; alvo?: { materiaId?: unknown; n?: unknown } } | null
    const recusa = (motivo: string): ItemPrevisto => ({ posicao, situacao: 'recusado', motivo, avisos: [] })
    if (!it || typeof it !== 'object') return recusa('Item em formato inválido.')
    if (typeof it.nome !== 'string' || !it.nome.trim()) return recusa('Sem nome.')
    const materiaId = it.alvo?.materiaId
    const n = it.alvo?.n
    if (typeof materiaId !== 'string' || typeof n !== 'number') return recusa('Sem o assunto a que se refere (matéria e número do item do edital).')
    if (!e.materias.some((m) => m.id === materiaId)) return recusa(`A matéria "${materiaId}" não existe neste plano.`)
    if (!e.editalItens.some((t) => t.materiaId === materiaId && t.n === n)) return recusa(`O item ${n} do edital não existe nessa matéria.`)
    const avisos: string[] = []
    let link: string | undefined
    if (typeof it.link === 'string' && it.link.trim()) {
      const l = linkValido(it.link)
      if (!l) return recusa('O link não é http(s).')
      link = l
      avisos.push('Link informado pela IA e não verificado pelo app: confira antes de confiar.')
    }
    let metodoIds: string[] = []
    if (it.metodoId !== undefined && it.metodoId !== null && it.metodoId !== '') {
      if (typeof it.metodoId !== 'string' || !metodoPorId(perfil, it.metodoId)) return recusa(`O método "${String(it.metodoId)}" não existe no catálogo.`)
      metodoIds = [it.metodoId]
    }
    const entrada: EntradaDeMaterial = { nome: it.nome, ...(link ? { link } : {}), ...(typeof it.retomada === 'string' && it.retomada.trim() ? { retomada: it.retomada } : {}), metodoIds, materiaId, n, fonte: 'importado' }
    const teste = adicionarMaterial(e, entrada, '')
    if (!teste.ok) return recusa(teste.erro)
    return { posicao, situacao: 'aceito', avisos, entrada, repetido: teste.repetido }
  })
  return { ok: true, itens }
}

/** Grava só os itens aceitos da prévia. Não toca em nota, incidência, preferência nem em material já existente além de juntar métodos ao repetido. */
export function importarMateriais(e: EstadoApp, previa: PreviaDeMateriais, agora: string): { estado: EstadoApp; adicionados: number; repetidos: number } {
  let atual = e
  let adicionados = 0
  let repetidos = 0
  for (const it of previa.itens) {
    if (it.situacao !== 'aceito' || !it.entrada) continue
    const r = adicionarMaterial(atual, it.entrada, agora)
    if (!r.ok) continue
    atual = r.estado
    if (r.repetido) repetidos++
    else adicionados++
  }
  return { estado: atual, adicionados, repetidos }
}
