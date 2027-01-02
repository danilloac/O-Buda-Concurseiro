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
/**
 * Escolha feita na página de equivalências do assistente para UM assunto do Tec: os itens do edital que ele cobre (pelo texto), ou
 * `item: null` = fora do edital. `itens` vale quando há; `item` sozinho é o formato antigo (um item só), ainda aceito.
 */
export interface EscolhaDoAssistente { materia: string; item: string | null; itens?: string[] }

/** Itens do edital de uma escolha (vazio = fora do edital). */
export const itensDaEscolha = (e: EscolhaDoAssistente): string[] => (e.itens?.length ? e.itens : e.item ? [e.item] : [])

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
    const textos = itensDaEscolha(e)
    if (!textos.length) { decisoes[noId] = { destino: 'fora' }; continue }
    const mid = materiaIdDe(e.materia)
    const daMateria = itens.filter((i) => i.materiaId === mid)
    // pelo texto exato; se o app guardou o item com outra grafia (acento, espaço, pontuação), pelo texto normalizado
    const achados = textos.map((t) => daMateria.find((i) => i.item === t) ?? daMateria.find((i) => normChave(i.item) === normChave(t))).filter((i): i is ItemEdital => !!i)
    const unicos = [...new Map(achados.map((i) => [i.n, i])).values()]
    if (unicos.length === 1) decisoes[noId] = { destino: 'item', n: unicos[0].n, item: unicos[0].item }
    else if (unicos.length > 1) decisoes[noId] = { destino: 'itens', ns: unicos.map((i) => i.n) }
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

// ---------------------------------------------------------------- cobertura do edital (cada item recebe assuntos do Tec)

export interface AssuntoDoTec { noId: string; nome: string; caminho: string[]; contagem: number; nivel: number }

export interface CoberturaDoItem {
  item: string
  /** Assuntos do Tec que caem neste item (ligados pelo nome, pela IA ou à mão). */
  assuntos: (LinhaDeEquivalencia & { escolhido: boolean })[]
  questoes: number
}

export interface CoberturaDaMateria {
  materia: string
  materiaPlanoId: string | null
  raizes: string[]
  questoes: number
  itens: CoberturaDoItem[]
  /** Itens do edital que ainda não têm nenhum assunto do Tec. */
  descobertos: string[]
  /** Assuntos do Tec que não cobrem nenhum item: ao salvar, ficam fora do edital. */
  sobrando: LinhaDeEquivalencia[]
  /** Todos os assuntos da árvore colada (menos a raiz), na ordem do Tec, para escolher. */
  assuntosTec: AssuntoDoTec[]
}

/**
 * A página de equivalências vista pelo edital: para cada item da matéria, os assuntos do Tec que o cobrem. O edital é a referência: todo item
 * precisa de pelo menos um assunto; assuntos do Tec que não entram em nenhum item sobram e ficam fora do edital.
 */
export function coberturaDoAssistente(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'> & { fontes?: EstadoFontes }, serieId: string | null, a: ArvoresDoAssistente | undefined, escolhas: Record<string, EscolhaDoAssistente> | undefined, itensDe: (materia: string, materiaPlanoId: string | null) => string[]): CoberturaDaMateria[] {
  const grupos = equivalenciasDoAssistente(e, serieId, a)
  const inst = e.fontes && serieId ? e.fontes.instantaneos.find((i) => i.serieId === serieId && i.ativo && !i.substituidoPor) : undefined
  return grupos.map((g) => {
    const itens = itensDe(g.materia, g.materiaPlanoId)
    const porItem = new Map(itens.map((t) => [t, [] as (LinhaDeEquivalencia & { escolhido: boolean })[]]))
    for (const l of g.ligadas) for (const t of l.itens) {
      const alvo = porItem.get(t) ?? [...porItem.entries()].find(([k]) => normChave(k) === normChave(t))?.[1]
      alvo?.push({ ...l, escolhido: !!escolhas?.[l.noId] })
    }
    const raizIds = new Set(g.raizes.map((r) => normChave(r)))
    const assuntosTec: AssuntoDoTec[] = (inst?.nos ?? [])
      .filter((n) => n.paiId !== null && raizIds.has(n.id.split(' › ')[0]))
      .map((n) => ({ noId: n.id, nome: n.nome, caminho: caminhoDoNo(inst!.nos, n.id), contagem: n.contagem ?? 0, nivel: n.nivel }))
    const cobertura = itens.map((t) => {
      const assuntos = porItem.get(t) ?? []
      return { item: t, assuntos, questoes: assuntos.reduce((s, x) => s + x.contagem, 0) }
    })
    return { materia: g.materia, materiaPlanoId: g.materiaPlanoId, raizes: g.raizes, questoes: g.questoes, itens: cobertura, descobertos: cobertura.filter((c) => !c.assuntos.length).map((c) => c.item), sobrando: g.pendentes, assuntosTec }
  })
}

function caminhoDoNo(nos: { id: string; nome: string; paiId: string | null }[], id: string): string[] {
  const porId = new Map(nos.map((n) => [n.id, n]))
  const out: string[] = []
  let atual = porId.get(id)
  while (atual) { out.unshift(atual.nome); atual = atual.paiId ? porId.get(atual.paiId) : undefined }
  return out
}

/** O que cada assunto do Tec cobre agora (as linhas "ligadas" da matéria). */
export type LigadasAgora = Pick<LinhaDeEquivalencia, 'noId' | 'itens'>[]

/**
 * Liga o assunto do Tec a mais um item, sem tirar os itens que ele já cobre. Se o assunto tem subassuntos já ligados a outros itens (pelo
 * nome, por exemplo), essas ligações ficam guardadas como escolhas: a decisão do assunto de cima não pode descobrir um item de baixo.
 */
export function ligarAssuntoAoItem(escolhas: Record<string, EscolhaDoAssistente> | undefined, materia: string, noId: string, item: string, ligadas: LigadasAgora): Record<string, EscolhaDoAssistente> {
  const out = { ...(escolhas ?? {}) }
  for (const l of ligadas) if (l.noId.startsWith(`${noId} › `) && !out[l.noId] && l.itens.length) out[l.noId] = { materia, item: l.itens[0], itens: l.itens }
  const atual = out[noId]
  const base = atual ? itensDaEscolha(atual) : (ligadas.find((l) => l.noId === noId)?.itens ?? [])
  const itens = [...new Set([...base, item])]
  out[noId] = { materia, item: itens[0], itens }
  return out
}

/** Tira o item da escolha do assunto; sem mais itens, a escolha sai (o assunto volta ao que o app liga sozinho). */
export function desligarAssuntoDoItem(escolhas: Record<string, EscolhaDoAssistente> | undefined, noId: string, item: string): Record<string, EscolhaDoAssistente> {
  const { [noId]: atual, ...resto } = escolhas ?? {}
  if (!atual) return resto
  const itens = itensDaEscolha(atual).filter((t) => t !== item)
  return itens.length ? { ...resto, [noId]: { ...atual, item: itens[0], itens } } : resto
}

/** Ao salvar: o que o Tec tem e não cobre nenhum item do edital fica fora do edital (dá para religar na Central de Fontes). */
export function sobrasForaDoEdital(f: EstadoFontes, cobertura: Pick<CoberturaDaMateria, 'sobrando'>[]): EstadoFontes {
  const decisoes = { ...f.decisoes }
  for (const c of cobertura) for (const s of c.sobrando) if (!decisoes[s.noId]) decisoes[s.noId] = { destino: 'fora' }
  return { ...f, decisoes }
}

// ---------------------------------------------------------------- prompt por matéria (IA externa): para cada item, os assuntos do Tec

const CURTO = (s: string) => (s.length > 120 ? `${s.slice(0, 120)}…` : s)

export interface PromptDaMateria {
  texto: string
  /** Rótulo do item no prompt (I1, I2…) → texto do item do edital. */
  itens: Map<string, string>
  /** Rótulo do assunto no prompt (T1, T2…) → nó do Tec. */
  assuntos: Map<string, string>
}

/**
 * Prompt de UMA matéria, do edital para o Tec: os itens do edital ainda sem assunto e todos os assuntos da árvore do Tec colada. A IA diz, para
 * cada item, quais assuntos do Tec o cobrem. Ela não recebe nem devolve quantidades: as contagens vêm da árvore colada no app.
 */
export function promptDaMateria(materia: string, raizesTec: string[], itens: string[], assuntos: Pick<AssuntoDoTec, 'noId' | 'caminho' | 'contagem'>[]): PromptDaMateria {
  const rotItens = new Map(itens.map((t, k) => [`I${k + 1}`, t]))
  const rotAssuntos = new Map(assuntos.map((a, k) => [`T${k + 1}`, a.noId]))
  const caminho = (a: (typeof assuntos)[number]) => (a.caminho.length > 1 ? a.caminho.slice(1) : a.caminho).join(' > ')
  const texto = `Preciso que todos os itens do edital da matéria "${materia}" do meu concurso fiquem cobertos por assuntos da árvore do Tec Concursos ("${raizesTec.join(', ') || materia}"). Para CADA item do edital abaixo, diga quais assuntos do Tec tratam desse conteúdo. Um item pode ter vários assuntos, e um assunto pode servir a mais de um item. Se um assunto tem subassuntos e todos servem ao item, basta o assunto de cima. Assuntos do Tec que não servem a nenhum item ficam de fora. Não invente assuntos, não crie itens e não traga quantidades.

ITENS DO EDITAL (id | texto)
${itens.map((t, k) => `I${k + 1} | ${CURTO(t)}`).join('\n')}

ASSUNTOS DO TEC (id | caminho na árvore)
${assuntos.map((a, k) => `T${k + 1} | ${caminho(a)}`).join('\n')}

RESPONDA SÓ COM UM JSON, uma entrada por item do edital:
[{"item":"I1","assuntos":["T3","T7"],"justificativa":"mesmo tema"}, {"item":"I2","assuntos":[],"justificativa":"o Tec não tem esse conteúdo"}]
- "assuntos" traz os ids dos assuntos do Tec que cobrem o item; lista vazia quando nenhum serve ou houver dúvida.
- Uma frase curta na justificativa.`
  return { texto, itens: rotItens, assuntos: rotAssuntos }
}

export interface RespostaDaMateria {
  escolhas: Record<string, EscolhaDoAssistente>
  /** Itens que a IA cobriu com pelo menos um assunto. */
  cobertos: number
  /** Itens que a IA deixou sem assunto: ficam para a mão. */
  semAssunto: number
  /** Linhas ou ids que não puderam ser usados (item ou assunto que não estava no prompt, repetidos). */
  rejeitadas: number
  ilegivel: boolean
}

/** Lê a resposta da IA. Cada assunto citado passa a cobrir os itens da resposta, somados aos que ele já cobria. */
export function lerRespostaDaMateria(resposta: string, p: Pick<PromptDaMateria, 'itens' | 'assuntos'>, materia: string, escolhas: Record<string, EscolhaDoAssistente> | undefined, ligadas: LigadasAgora): RespostaDaMateria {
  const vazio: RespostaDaMateria = { escolhas: escolhas ?? {}, cobertos: 0, semAssunto: 0, rejeitadas: 0, ilegivel: true }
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
  let atual = escolhas ?? {}
  const vistos = new Set<string>()
  for (const d of dados) {
    const o = (d && typeof d === 'object' ? d : {}) as { item?: unknown; assuntos?: unknown }
    const rot = String(o.item ?? '').trim().toUpperCase()
    const item = p.itens.get(rot)
    if (!item || vistos.has(rot)) { r.rejeitadas++; continue }
    vistos.add(rot)
    const lista = Array.isArray(o.assuntos) ? o.assuntos : []
    let usados = 0
    for (const x of lista) {
      const noId = p.assuntos.get(String(x).trim().toUpperCase())
      if (!noId) { r.rejeitadas++; continue }
      atual = ligarAssuntoAoItem(atual, materia, noId, item, ligadas)
      usados++
    }
    if (usados) r.cobertos++
    else r.semAssunto++
  }
  r.escolhas = atual
  return r
}
