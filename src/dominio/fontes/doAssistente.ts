// Árvores do Tec coladas no assistente de importar edital: viram UMA árvore da Central de Fontes (uma série, um instantâneo com o período
// do filtro que a pessoa disse ter usado). A colagem de cada matéria é guardada no rascunho; ao salvar, tudo entra junto. Nada é contado duas vezes:
// a mesma matéria colada de novo substitui a anterior, e esta via nunca cria prova nem mexe nas provas já importadas.
import { conferir } from './reconciliar'
import { lerArvore, normChave } from './leitor'
import { importar, novaSerie, filtrosVazios, hash } from './serie'
import { classificarInstantaneo, type OrigemDoMapeamento } from './escopo'
import type { EstadoApp, ItemEdital } from '../tipos'
import type { DestinoDoNo, EstadoFontes, SerieEstatistica } from './tipos'

export interface ArvoresDoAssistente {
  /** Anos do filtro de período que a pessoa usou no Tec (5, 10…). Nunca presumido: vem da escolha dela. */
  anos: number
  /** A pessoa confirmou que copiou com todos os ramos abertos (árvore completa). */
  completa: boolean
  /** Uma colagem por matéria (chave = raízes normalizadas). */
  colagens: { chave: string; raizes: string[]; total: number; texto: string; /** Matéria do edital em cujo campo a árvore foi colada: a ligação já é conhecida. */ materia?: string }[]
}

/** Escolha feita na página de equivalências do assistente: item do edital (pelo texto) ou null = fora do edital. */
export interface EscolhaDoAssistente { materia: string; item: string | null }

export interface ColagemLida { raizes: string[]; total: number }

/** A colagem é uma árvore do Tec com níveis e contagens? Senão volta null (o assistente cai no caminho antigo, "Assunto (n)"). */
export function lerColagemDoAssistente(texto: string): ColagemLida | null {
  if (!texto.trim()) return null
  const a = lerArvore(texto)
  if (!a.temHierarquia || !a.nos.length) return null
  const c = conferir(a)
  if (!c.nos.length || c.totalReconstruido <= 0) return null
  const raizes = a.raizes.map((id) => a.nos.find((n) => n.id === id)?.nome ?? '').filter(Boolean)
  return raizes.length ? { raizes, total: c.totalReconstruido } : null
}

/** Soma a colagem de uma matéria. Colagem com a mesma matéria (mesma raiz) substitui a anterior: nunca soma duas vezes. */
export function somarColagem(atual: ArvoresDoAssistente | undefined, texto: string, anos: number, completa: boolean): ArvoresDoAssistente | null {
  const lida = lerColagemDoAssistente(texto)
  if (!lida) return null
  const chaves = lida.raizes.map((r) => normChave(r))
  const resto = (atual?.colagens ?? []).filter((c) => !c.raizes.some((r) => chaves.includes(normChave(r))))
  const nova = { chave: [...chaves].sort().join('|'), raizes: lida.raizes, total: lida.total, texto: texto.trim() }
  return { anos, completa: (atual?.completa ?? true) && completa, colagens: [...resto, nova] }
}

/**
 * Cola a árvore no campo de UMA matéria do edital. A colagem anterior dessa matéria (ou outra com a mesma raiz do Tec) é substituída:
 * nunca soma duas vezes. A raiz do Tec ("TI - Redes de Computadores") fica ligada à matéria do campo, mesmo com outro nome no edital.
 */
export function colarNaMateria(atual: ArvoresDoAssistente | undefined, materia: string, texto: string, anos: number, completa: boolean): ArvoresDoAssistente | null {
  const lida = lerColagemDoAssistente(texto)
  if (!lida) return null
  const chaves = lida.raizes.map((r) => normChave(r))
  const alvo = normChave(materia)
  const resto = (atual?.colagens ?? []).filter((c) => normChave(c.materia ?? '') !== alvo && !c.raizes.some((r) => chaves.includes(normChave(r))))
  const nova = { chave: `materia:${alvo}`, materia, raizes: lida.raizes, total: lida.total, texto: texto.trim() }
  return { anos, completa: (atual?.colagens.length ? atual.completa : true) && completa, colagens: [...resto, nova] }
}

export const colagemDaMateria = (a: ArvoresDoAssistente | undefined, materia: string) => a?.colagens.find((c) => normChave(c.materia ?? '') === normChave(materia))

/**
 * Liga ao plano o que o assistente já sabe: a raiz de cada árvore vai para a matéria em cujo campo foi colada, e as escolhas da página de
 * equivalências viram decisões da Central de Fontes (o item é achado pelo texto, então vale mesmo se a numeração do edital mudar).
 */
export function ligarAoPlano(f: EstadoFontes, a: ArvoresDoAssistente | undefined, materiaIdDe: (nome: string) => string | undefined, escolhas: Record<string, EscolhaDoAssistente> | undefined, itens: ItemEdital[]): EstadoFontes {
  const decisoes: Record<string, DestinoDoNo> = { ...f.decisoes }
  for (const c of a?.colagens ?? []) {
    const id = c.materia ? materiaIdDe(c.materia) : undefined
    if (id) for (const r of c.raizes) decisoes[normChave(r)] = { destino: 'materia', materiaId: id }
  }
  for (const [noId, e] of Object.entries(escolhas ?? {})) {
    if (e.item === null) { decisoes[noId] = { destino: 'fora' }; continue }
    const mid = materiaIdDe(e.materia)
    const daMateria = itens.filter((i) => i.materiaId === mid)
    // pelo texto exato; se o app guardou o item com outra grafia (acento, espaço, pontuação), pelo texto normalizado
    const it = daMateria.find((i) => i.item === e.item) ?? daMateria.find((i) => normChave(i.item) === normChave(e.item!))
    if (it) decisoes[noId] = { destino: 'item', n: it.n, item: it.item }
  }
  return { ...f, decisoes }
}

export interface LinhaDeEquivalencia {
  noId: string
  nome: string
  caminho: string[]
  contagem: number
  /** Itens do edital que recebem o assunto (texto). */
  itens: string[]
  origem: OrigemDoMapeamento
  sugestao?: string
}

export interface EquivalenciasDaMateria {
  /** Matéria do edital (o campo onde a árvore foi colada). */
  materia: string
  materiaPlanoId: string | null
  raizes: string[]
  questoes: number
  ligadas: LinhaDeEquivalencia[]
  pendentes: LinhaDeEquivalencia[]
  fora: LinhaDeEquivalencia[]
}

/** O que a árvore do assistente diz sobre cada matéria: o que o app já ligou sozinho, o que falta ligar e o que ficou fora do edital. */
export function equivalenciasDoAssistente(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'> & { fontes?: EstadoFontes }, serieId: string | null, a: ArvoresDoAssistente | undefined): EquivalenciasDaMateria[] {
  const f = e.fontes
  const inst = f && serieId ? f.instantaneos.find((i) => i.serieId === serieId && i.ativo && !i.substituidoPor) : undefined
  if (!f || !inst) return []
  const c = classificarInstantaneo(e, f, inst)
  const texto = (n: number) => e.editalItens.find((i) => i.n === n)?.item ?? `item ${n}`
  const materiaDaRaiz = (nomeRaiz: string) => a?.colagens.find((x) => x.raizes.some((r) => normChave(r) === normChave(nomeRaiz)))?.materia ?? nomeRaiz
  const grupos = new Map<string, EquivalenciasDaMateria>()
  for (const p of c.parcelas) {
    if (p.estado === 'sem-classificacao' || p.contagem <= 0) continue
    const materia = materiaDaRaiz(p.materia)
    const g = grupos.get(materia) ?? { materia, materiaPlanoId: p.materiaPlanoId, raizes: [], questoes: 0, ligadas: [], pendentes: [], fora: [] }
    if (!g.raizes.includes(p.materia)) g.raizes.push(p.materia)
    g.questoes += p.contagem
    const base = { noId: p.noId, nome: p.nome, caminho: p.caminho, contagem: p.contagem, origem: p.origem }
    if (p.estado === 'mapeado' && p.itemN !== null) g.ligadas.push({ ...base, itens: [texto(p.itemN)] })
    else if (p.estado === 'agrupado') g.ligadas.push({ ...base, itens: (p.itensN ?? []).map(texto) })
    else if (p.estado === 'fora') g.fora.push({ ...base, itens: [] })
    else g.pendentes.push({ ...base, itens: [], ...(p.sugestao ? { sugestao: p.sugestao.item } : {}) })
    grupos.set(materia, g)
  }
  const ordem = (a?.colagens ?? []).map((x) => x.materia ?? '')
  return [...grupos.values()].sort((x, y) => (ordem.indexOf(x.materia) + 1 || 999) - (ordem.indexOf(y.materia) + 1 || 999))
}

export const retirarColagem = (a: ArvoresDoAssistente, chave: string): ArvoresDoAssistente | undefined => {
  const colagens = a.colagens.filter((c) => c.chave !== chave)
  return colagens.length ? { ...a, colagens } : undefined
}

const somaDias = (iso: string, dias: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10) }
/** Período de `anos` anos terminando em `hoje`: de (hoje − anos + 1 dia) a hoje. */
export function periodoDeAnos(hoje: string, anos: number): { inicio: string; fim: string } {
  const d = new Date(`${hoje}T12:00:00Z`)
  d.setUTCFullYear(d.getUTCFullYear() - anos)
  return { inicio: somaDias(d.toISOString().slice(0, 10), 1), fim: hoje }
}
const spanEmAnos = (ini: string, fim: string) => Math.round((new Date(`${fim}T12:00:00Z`).getTime() - new Date(`${ini}T12:00:00Z`).getTime()) / (365.25 * 86400000))

export interface AlvoDaSerie { banca: string; orgao: string; cargo: string; area: string }

export interface ResultadoDoAssistente {
  fontes: EstadoFontes
  /** O que aconteceu, em palavras, para o aviso depois de salvar. */
  avisos: string[]
  /** A incidência do plano passou a vir da árvore (só quando o plano não tinha provas nem escolha anterior). */
  passouParaArvores: boolean
  serieId: string | null
}

/**
 * Grava as árvores do assistente na Central: série por banca/cargo, um instantâneo com todas as matérias coladas. Se a série já tem árvore ativa
 * com o mesmo período, as matérias que não foram coladas agora continuam e as coladas agora substituem as antigas. Não altera provas.
 * `semProvas`: o plano (e o rascunho) não têm prova nenhuma; só então a fonte efetiva passa para "árvores" quando ainda não havia escolha.
 */
export function gravarArvoresDoAssistente(f0: EstadoFontes | undefined, a: ArvoresDoAssistente | undefined, alvo: AlvoDaSerie, hoje: string, semProvas: boolean): ResultadoDoAssistente {
  const f = f0 ?? { schemaVersion: 1 as const, series: [], instantaneos: [], decisoes: {} }
  if (!a?.colagens.length) return { fontes: f, avisos: [], passouParaArvores: false, serieId: null }
  const partes = [alvo.banca, alvo.orgao, alvo.area || alvo.cargo].map((x) => x.trim()).filter(Boolean)
  const rotulo = (partes.join(' · ') || 'Árvore do Tec') + ' · assistente'
  const id = `serie-${hash(rotulo.trim()).slice(0, 8)}`
  const filtros = { ...filtrosVazios(), bancas: alvo.banca.trim() ? [alvo.banca.trim()] : [], orgaos: alvo.orgao.trim() ? [alvo.orgao.trim()] : [], cargos: alvo.cargo.trim() ? [alvo.cargo.trim()] : [], area: alvo.area.trim() }
  let fontes: EstadoFontes = f
  let serie: SerieEstatistica | undefined = fontes.series.find((s) => s.id === id)
  if (!serie) { serie = novaSerie(rotulo, filtros, hoje, id); fontes = { ...fontes, series: [...fontes.series, serie] } }

  // Árvore já guardada desta série: o mesmo período é reaproveitado e as matérias de antes que não foram coladas agora continuam.
  const ativa = fontes.instantaneos.find((i) => i.serieId === id && i.ativo && !i.substituidoPor)
  const avisos: string[] = []
  let periodo = periodoDeAnos(hoje, a.anos)
  let colagens = a.colagens.map((c) => c.texto)
  if (ativa) {
    if (spanEmAnos(ativa.periodoInicio, ativa.periodoFim) === a.anos) {
      periodo = { inicio: ativa.periodoInicio, fim: ativa.periodoFim }
      const novas = new Set(a.colagens.flatMap((c) => c.raizes.map((r) => normChave(r))))
      const antigas = separarPorRaiz(ativa.textoOrigem).filter((b) => !novas.has(normChave(b.raiz)))
      colagens = [...antigas.map((b) => b.texto), ...colagens]
    } else avisos.push(`A árvore que já estava guardada cobre outro período (${ativa.periodoInicio.slice(0, 4)} a ${ativa.periodoFim.slice(0, 4)}). A nova fica guardada à parte e só uma delas conta; escolha qual na Central de Fontes, em Previsão e ativação.`)
  }
  const texto = colagens.join('\n\n')
  const arvore = lerArvore(texto)
  const conferencia = conferir(arvore)
  const r = importar(fontes, { serieId: id, periodoInicio: periodo.inicio, periodoFim: periodo.fim, capturadoEm: hoje, hoje, arvore, conferencia, texto, arvoreCompleta: a.completa ? true : null })
  fontes = r.fontes
  avisos.push(
    r.resultado.tipo === 'identico'
      ? 'Essa árvore do Tec já estava na Central de Fontes: nada foi contado de novo.'
      : `Árvore do Tec guardada na Central de Fontes (${arvore.raizes.length} matéria(s), ${conferencia.totalReconstruido} questões, filtro de ${a.anos} anos).`,
  )

  let passou = false
  const efet = fontes.efetiva
  if (!efet && semProvas) {
    fontes = { ...fontes, efetiva: { modo: 'arvores', serieIds: [id], desde: hoje } }
    passou = true
  } else if (efet?.modo === 'arvores' && !efet.serieIds.includes(id)) {
    fontes = { ...fontes, efetiva: { ...efet, serieIds: [...efet.serieIds, id] } }
  } else if (!(efet?.modo === 'arvores')) {
    avisos.push('O plano já tem provas importadas (ou uma escolha de fonte): as contas continuam pelas provas e nada foi somado. Para usar a árvore, escolha “Árvores do Tec” em Previsão e ativação.')
  }
  return { fontes, avisos, passouParaArvores: passou, serieId: id }
}

/** Separa o texto de uma colagem com várias matérias em blocos por raiz (nível 0), pelas linhas lidas. */
function separarPorRaiz(texto: string): { raiz: string; texto: string }[] {
  const a = lerArvore(texto)
  const linhas = texto.replace(/\r/g, '').split('\n')
  const raizes = a.raizes.map((id) => a.nos.find((n) => n.id === id)).filter((n): n is NonNullable<typeof n> => !!n).sort((x, y) => x.linha - y.linha)
  if (raizes.length <= 1) return raizes.length ? [{ raiz: raizes[0].nome, texto: texto.trim() }] : []
  return raizes.map((r, i) => ({ raiz: r.nome, texto: linhas.slice(Math.max(0, r.linha - 1), i + 1 < raizes.length ? raizes[i + 1].linha - 1 : undefined).join('\n').trim() }))
}

// ---------------------------------------------------------------- prompt de equivalências por matéria (IA externa)

const CURTO = (s: string) => (s.length > 120 ? `${s.slice(0, 120)}…` : s)

export interface PromptDaMateria {
  texto: string
  /** Rótulo do prompt (T1, T2…) → nó do Tec. */
  ids: Map<string, string>
  /** Número do item no prompt (1, 2…) → texto do item do edital. */
  numeros: Map<number, string>
}

/**
 * Prompt de UMA matéria: os assuntos do Tec ainda sem ligação (com o caminho e as questões) e os itens do edital dessa matéria. A pessoa leva o
 * prompt à IA; ele já carrega a árvore, então não é preciso anexar nada. A IA só sugere destino: as quantidades vêm da árvore colada no app.
 */
export function promptDaMateria(materia: string, raizesTec: string[], itens: string[], assuntos: Pick<LinhaDeEquivalencia, 'noId' | 'caminho' | 'nome' | 'contagem'>[]): PromptDaMateria {
  const ids = new Map(assuntos.map((a, k) => [`T${k + 1}`, a.noId]))
  const numeros = new Map(itens.map((t, k) => [k + 1, t]))
  const caminho = (a: (typeof assuntos)[number]) => (a.caminho.length > 1 ? a.caminho.slice(1) : a.caminho).join(' > ')
  const texto = `Preciso ligar os assuntos da árvore do Tec Concursos da matéria "${raizesTec.join(', ') || materia}" aos itens do edital da matéria "${materia}" do meu concurso. Só ligue quando o conteúdo for realmente o mesmo (ou quando o assunto do Tec estiver claramente dentro do item). Não invente quantidades, não some nada e não crie itens novos.

ASSUNTOS DO TEC (id | caminho na árvore | questões)
${assuntos.map((a, k) => `T${k + 1} | ${caminho(a)} | ${a.contagem}`).join('\n')}

ITENS DO EDITAL DE ${materia.toUpperCase()} (número | texto)
${itens.map((t, k) => `${k + 1} | ${CURTO(t)}`).join('\n')}

RESPONDA SÓ COM UM JSON, uma entrada por assunto do Tec:
[{"id":"T1","destino":3,"justificativa":"mesmo tema"}, {"id":"T2","destino":"fora","justificativa":"não consta no edital"}, {"id":"T3","destino":"pendente","justificativa":"ambíguo entre 4 e 5"}]
- "destino" é o NÚMERO de um único item do edital acima, ou "fora" (só se o conteúdo claramente não está no edital), ou "pendente" quando houver dúvida.
- Na dúvida, use "pendente". Uma frase curta na justificativa.`
  return { texto, ids, numeros }
}

export interface RespostaDaMateria {
  escolhas: Record<string, EscolhaDoAssistente>
  ligadas: number
  fora: number
  pendentes: number
  /** Linhas que não puderam ser usadas (id desconhecido, item que não existe, repetida). */
  rejeitadas: number
  /** A resposta não era um JSON legível. */
  ilegivel: boolean
}

/** Lê a resposta da IA para o prompt de uma matéria. "pendente" fica para a pessoa ligar à mão. */
export function lerRespostaDaMateria(resposta: string, p: Pick<PromptDaMateria, 'ids' | 'numeros'>, materia: string): RespostaDaMateria {
  const vazio: RespostaDaMateria = { escolhas: {}, ligadas: 0, fora: 0, pendentes: 0, rejeitadas: 0, ilegivel: true }
  const limpa = resposta.replace(/```(?:json)?/gi, '').trim()
  const ini = limpa.indexOf('[')
  const fim = limpa.lastIndexOf(']')
  let dados: unknown
  try {
    dados = JSON.parse(ini >= 0 && fim > ini ? limpa.slice(ini, fim + 1) : limpa)
  } catch {
    return vazio
  }
  if (!Array.isArray(dados)) return vazio
  const r: RespostaDaMateria = { ...vazio, ilegivel: false }
  const vistos = new Set<string>()
  for (const d of dados) {
    const o = (d && typeof d === 'object' ? d : {}) as { id?: unknown; destino?: unknown }
    const rotulo = String(o.id ?? '').trim().toUpperCase()
    const noId = p.ids.get(rotulo)
    if (!noId || vistos.has(rotulo)) { r.rejeitadas++; continue }
    vistos.add(rotulo)
    if (o.destino === 'fora') { r.escolhas[noId] = { materia, item: null }; r.fora++; continue }
    if (o.destino === 'pendente' || o.destino === null || o.destino === undefined) { r.pendentes++; continue }
    const item = p.numeros.get(Number(o.destino))
    if (!item) { r.rejeitadas++; continue }
    r.escolhas[noId] = { materia, item }
    r.ligadas++
  }
  return r
}
