import { diasEntre } from './datas'
import { resolvedorDeEquivalencias } from './equivalencia'
import { semAcento } from './importacao'
import type { CausaCaderno, CausaErro, EstadoApp, RegistroCausa, TagErro } from './tipos'

/**
 * Causa dos erros e a intervenção de cada uma.
 *
 * A causa é marcada à mão (opcional) ao lançar questões ou depois, na tela Erros. O app nunca supõe a causa:
 * erro sem causa marcada aparece como "sem causa informada". Cada causa aponta para um tipo de intervenção
 * diferente, que o plano de recuperação usa.
 */

export interface InfoCausa {
  id: CausaErro
  nome: string
  /** Nome curto para os botões. */
  curto: string
  /** Intervenção recomendada para essa causa. */
  intervencao: string
  /** Intervenção pronta que o plano de recuperação usa ('diagnostico' = começa por um diagnóstico). */
  intervencaoId: string
  principal: boolean
  link: string
}

/** As intervenções prontas. Cada tag escolhe uma; o plano de recuperação monta as atividades a partir dela. */
export const INTERVENCOES: { id: string; nome: string; texto: string }[] = [
  { id: 'teoria', nome: 'Teoria direcionada', texto: 'Estudo teórico direcionado ao assunto, seguido de questões.' },
  { id: 'esquecimento', nome: 'Revisão espaçada e refazer os erros', texto: 'Revisão espaçada do assunto e refação dos erros depois de alguns dias.' },
  { id: 'interpretacao', nome: 'Resolução comentada', texto: 'Resolução comentada: grifar o que a questão pede antes de olhar as alternativas.' },
  { id: 'desatencao', nome: 'Resolução controlada', texto: 'Resolução controlada, sem pressa, com análise de cada erro.' },
  { id: 'confusao', nome: 'Estudo comparativo', texto: 'Estudo comparativo: uma tabela lado a lado dos conceitos que se misturam.' },
  { id: 'calculo', nome: 'Cálculo passo a passo', texto: 'Refazer os cálculos passo a passo e treinar a conta isolada.' },
  { id: 'pratica', nome: 'Exercícios práticos', texto: 'Exercícios práticos aplicados ao assunto, do mais simples ao mais cobrado.' },
  { id: 'chute', nome: 'Estudar antes de responder', texto: 'Estudar o assunto antes de responder: só marcar quando souber justificar.' },
  { id: 'tempo', nome: 'Exercícios cronometrados', texto: 'Exercícios cronometrados, com o tempo por questão da prova.' },
  { id: 'diagnostico', nome: 'Diagnóstico primeiro', texto: 'Diagnóstico: resolver questões do assunto e marcar a causa de cada erro antes de escolher a intervenção.' },
]
export const textoDaIntervencao = (id: string) => (INTERVENCOES.find((i) => i.id === id) ?? INTERVENCOES[INTERVENCOES.length - 1]).texto

/**
 * As tags padrão. As cinco principais são as dos cadernos de erros do Danillo (Teoria, Esqueci, Interpretação,
 * Desatenção, Decoreba). As causas que já existiam e não têm tag equivalente (confusão, cálculo, aplicação, chute, tempo)
 * continuam valendo, como tags secundárias, para o histórico não se perder.
 */
export const TAGS_PADRAO: TagErro[] = [
  { id: 'teoria', nome: 'Teoria', intervencao: 'teoria', principal: true },
  { id: 'esquecimento', nome: 'Esqueci', intervencao: 'esquecimento', principal: true },
  { id: 'interpretacao', nome: 'Interpretação', intervencao: 'interpretacao', principal: true },
  { id: 'desatencao', nome: 'Desatenção', intervencao: 'desatencao', principal: true },
  { id: 'decoreba', nome: 'Decoreba', intervencao: 'esquecimento', principal: true },
  { id: 'confusao', nome: 'Confusão entre conceitos', curto: 'Confusão', intervencao: 'confusao', principal: false },
  { id: 'calculo', nome: 'Erro de cálculo', curto: 'Cálculo', intervencao: 'calculo', principal: false },
  { id: 'pratica', nome: 'Dificuldade de aplicação prática', curto: 'Aplicação', intervencao: 'pratica', principal: false },
  { id: 'chute', nome: 'Chute', intervencao: 'chute', principal: false },
  { id: 'tempo', nome: 'Falta de tempo', curto: 'Tempo', intervencao: 'tempo', principal: false },
]

/** As tags do plano: as guardadas, ou as padrão. Tags padrão que faltam (plano antigo editado) entram no fim. */
export const tagsDe = (e: Pick<EstadoApp, 'tagsErro'>): TagErro[] => {
  if (!e.tagsErro) return TAGS_PADRAO
  const ids = new Set(e.tagsErro.map((t) => t.id))
  return [...e.tagsErro, ...TAGS_PADRAO.filter((t) => !ids.has(t.id))]
}

export function infoDaCausa(c: CausaErro, tags: TagErro[] = TAGS_PADRAO): InfoCausa {
  const t = tags.find((x) => x.id === c)
  if (!t) return { id: c, nome: c, curto: c, intervencao: textoDaIntervencao('diagnostico'), intervencaoId: 'diagnostico', principal: false, link: '' }
  const iid = INTERVENCOES.some((i) => i.id === t.intervencao) ? t.intervencao : 'diagnostico'
  return { id: t.id, nome: t.nome, curto: t.curto ?? t.nome, intervencao: textoDaIntervencao(iid), intervencaoId: iid, principal: t.principal, link: t.link ?? '' }
}

/** Intervenção pronta usada para os erros de uma tag ('diagnostico' quando a tag não escolheu). */
export const intervencaoDaTag = (e: Pick<EstadoApp, 'tagsErro'>, id: CausaErro | null): string => (id ? infoDaCausa(id, tagsDe(e)).intervencaoId : 'diagnostico')

const semAc = (t: string) => semAcento(t.trim()).toLowerCase()
/** Acha a tag pelo id ou pelo nome (sem acento, sem maiúsculas). */
export const acharTag = (tags: TagErro[], nome: string): TagErro | undefined => {
  const n = semAc(nome)
  return tags.find((t) => t.id === nome || semAc(t.nome) === n || semAc(t.curto ?? '') === n)
}

const idDoNomeTag = (nome: string, usados: Set<string>) => {
  const base = semAc(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tag'
  let id = base
  for (let i = 2; usados.has(id); i++) id = `${base}-${i}`
  return id
}

/** Cria uma tag nova. Sem intervenção escolhida, ela usa o diagnóstico. Nome repetido não cria outra. */
export function adicionarTag(e: EstadoApp, nome: string, intervencao = 'diagnostico', link = ''): { estado: EstadoApp; tag: TagErro | null } {
  const n = nome.trim().replace(/\s+/g, ' ')
  if (!n) return { estado: e, tag: null }
  const tags = tagsDe(e)
  const ja = acharTag(tags, n)
  if (ja) return { estado: e, tag: ja }
  const tag: TagErro = { id: idDoNomeTag(n, new Set(tags.map((t) => t.id))), nome: n, intervencao, principal: true, ...(link.trim() ? { link: link.trim() } : {}) }
  return { estado: { ...e, tagsErro: [...tags, tag] }, tag }
}

/** Muda nome, link ou intervenção de uma tag. */
export function editarTag(e: EstadoApp, id: string, mudanca: Partial<Pick<TagErro, 'nome' | 'link' | 'intervencao' | 'principal'>>): EstadoApp {
  const tags = tagsDe(e)
  if (!tags.some((t) => t.id === id)) return e
  const nome = mudanca.nome !== undefined ? mudanca.nome.trim().replace(/\s+/g, ' ') : undefined
  if (nome === '') return e
  return { ...e, tagsErro: tags.map((t) => (t.id === id ? { ...t, ...mudanca, ...(nome !== undefined ? { nome } : {}), ...(mudanca.link !== undefined ? { link: mudanca.link.trim() } : {}) } : t)) }
}

/** Tira uma tag que nunca foi usada (as que já têm erros marcados ficam, para não perder o histórico). */
export function podeRemoverTag(e: EstadoApp, id: string): boolean {
  if (TAGS_PADRAO.some((t) => t.id === id)) return false
  return !(e.causasErros ?? []).some((c) => c.causa === id) && !(e.causasCaderno ?? []).some((c) => c.tag === id)
}
export function removerTag(e: EstadoApp, id: string): EstadoApp {
  return podeRemoverTag(e, id) ? { ...e, tagsErro: tagsDe(e).filter((t) => t.id !== id) } : e
}

/** Número do caderno no link do Tec (…/cadernos/105455847), ou null. */
export const idDoLinkDoCaderno = (link: string | undefined): string | null => /cadernos\/(\d+)/.exec(link ?? '')?.[1] ?? null

const novoId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export interface NovaCausa {
  data: string
  materiaId: string
  topico: string
  causa: CausaErro
  qtd: number
  logId?: string
}

/** Marca a causa de `qtd` erros. Quantidade inválida não muda nada. */
export function marcarCausa(e: EstadoApp, c: NovaCausa): EstadoApp {
  const qtd = Math.floor(c.qtd)
  if (!Number.isFinite(qtd) || qtd < 1 || !c.materiaId) return e
  const r: RegistroCausa = { id: novoId(), ...c, topico: c.topico.trim(), qtd }
  return { ...e, causasErros: [...(e.causasErros ?? []), r] }
}

export function removerCausa(e: EstadoApp, id: string): EstadoApp {
  return { ...e, causasErros: (e.causasErros ?? []).filter((c) => c.id !== id) }
}

/** Tira as causas ligadas a linhas do Log que saíram. */
export function limparCausasSemLog(e: EstadoApp): EstadoApp {
  if (!e.causasErros?.length) return e
  const ids = new Set(e.log.map((l) => l.id))
  const ficam = e.causasErros.filter((c) => !c.logId || ids.has(c.logId))
  return ficam.length === e.causasErros.length ? e : { ...e, causasErros: ficam.length ? ficam : undefined }
}

export interface MarcaDeCausa {
  materiaId: string
  topico: string
  causa: CausaErro
  qtd: number
  /** Veio do caderno da tag no Tec (confirmada pela leitura), e não de uma marcação à mão. */
  doCaderno: boolean
  data?: string
  logId?: string
}

const chaveTopico = (materiaId: string, topico: string) => `${materiaId}|${semAc(topico)}`

/**
 * Todas as causas confirmadas: as marcadas à mão e as lidas dos cadernos por tag. Se o caderno da tag já informa
 * quantos erros daquele tópico têm essa causa, vale o caderno (a fotografia mais recente) e a marcação à mão da mesma
 * tag e tópico sai da conta, para o mesmo erro não contar duas vezes.
 */
export function marcasEfetivas(e: Pick<EstadoApp, 'causasErros' | 'causasCaderno'>): MarcaDeCausa[] {
  const cad = e.causasCaderno ?? []
  const cobertas = new Set(cad.map((c) => `${chaveTopico(c.materiaId, c.topico)}|${c.tag}`))
  const manuais: MarcaDeCausa[] = (e.causasErros ?? [])
    .filter((c) => !cobertas.has(`${chaveTopico(c.materiaId, c.topico)}|${c.causa}`))
    .map((c) => ({ materiaId: c.materiaId, topico: c.topico, causa: c.causa, qtd: c.qtd, doCaderno: false, data: c.data, logId: c.logId }))
  const doCad: MarcaDeCausa[] = cad.filter((c) => c.noCaderno > 0).map((c) => ({ materiaId: c.materiaId, topico: c.topico, causa: c.tag, qtd: c.noCaderno, doCaderno: true, data: c.leitura }))
  return [...manuais, ...doCad]
}

export interface FiltroCausas {
  materiaId?: string
  /** Só os erros deste item do edital (pela equivalência Tec × edital). */
  itemN?: number
  /** Só os erros desta data em diante (AAAA-MM-DD). */
  desde?: string
  /** Só os erros desta banca (linhas do Log com banca informada; causas marcadas sem ligação a uma linha ficam de fora). */
  banca?: string
}

export interface LinhaCausa {
  causa: CausaErro
  qtd: number
  /** Parte dos erros com causa marcada (0 a 1). */
  parte: number
  /** Quantos desses erros vêm do caderno da tag no Tec. */
  doCaderno: number
}

export interface ResumoCausas {
  /** Erros do Log (resolvidas − acertos) dentro do filtro. */
  erros: number
  /** Erros que receberam causa. */
  marcados: number
  /** Erros sem causa informada. */
  semCausa: number
  porCausa: LinhaCausa[]
  /** Causa que mais aparece, só quando há dado suficiente (3 erros marcados e liderança clara). */
  predominante: CausaErro | null
  /** Poucos erros marcados: o padrão ainda pode mudar. */
  provisorio: boolean
}

export const MIN_MARCADOS = 3
export const MARCADOS_CONFIAVEL = 8

/** Padrões das causas, de todas as matérias, de uma matéria ou de um assunto. */
export function resumoDasCausas(e: EstadoApp, f: FiltroCausas = {}): ResumoCausas {
  const resolver = f.itemN !== undefined ? resolvedorDeEquivalencias(e) : null
  const noFiltro = (materiaId: string, topico: string) => {
    if (f.materiaId && materiaId !== f.materiaId) return false
    if (f.itemN !== undefined) return resolver!(materiaId, topico).item?.n === f.itemN
    return true
  }
  const bancaDe = (logId?: string) => (logId ? e.log.find((l) => l.id === logId)?.banca : undefined)
  const mesmaBanca = (b: string | undefined) => !f.banca || semAcento((b ?? '').trim()) === semAcento(f.banca.trim())
  const erros = e.log
    .filter((l) => noFiltro(l.materiaId, l.topico) && (!f.desde || l.data >= f.desde) && mesmaBanca(l.banca))
    .reduce((s, l) => s + Math.max(0, l.resolvidas - l.acertos), 0)
  const soma = new Map<CausaErro, number>()
  const doCad = new Map<CausaErro, number>()
  let marcados = 0
  for (const c of marcasEfetivas(e)) {
    if (!noFiltro(c.materiaId, c.topico)) continue
    // A causa lida do caderno não tem data nem banca por questão: fica de fora desses filtros.
    if (c.doCaderno && (f.desde || f.banca)) continue
    if (f.desde && c.data && c.data < f.desde) continue
    if (f.banca && !mesmaBanca(bancaDe(c.logId))) continue
    soma.set(c.causa, (soma.get(c.causa) ?? 0) + c.qtd)
    if (c.doCaderno) doCad.set(c.causa, (doCad.get(c.causa) ?? 0) + c.qtd)
    marcados += c.qtd
  }
  const ordem = new Map(tagsDe(e).map((t, i) => [t.id, i]))
  const porCausa = [...soma.keys()]
    .sort((a, b) => (ordem.get(a) ?? 999) - (ordem.get(b) ?? 999))
    .map((causa) => ({ causa, qtd: soma.get(causa)!, parte: marcados ? soma.get(causa)! / marcados : 0, doCaderno: doCad.get(causa) ?? 0 }))
    .sort((a, b) => b.qtd - a.qtd)
  const lider = porCausa[0]
  const predominante = lider && marcados >= MIN_MARCADOS && (porCausa.length === 1 || lider.qtd > porCausa[1].qtd) ? lider.causa : null
  return { erros: Math.max(erros, marcados), marcados, semCausa: Math.max(0, erros - marcados), porCausa, predominante, provisorio: marcados < MARCADOS_CONFIAVEL }
}

// ---------------------------------------------------------------- causa provável (sugestão a confirmar)

export type ConfiancaCausa = 'media' | 'baixa'

export interface SugestaoDeCausa {
  materiaId: string
  topico: string
  causa: CausaErro
  confianca: ConfiancaCausa
  /** O que nos registros levou a esta sugestão, em palavras. */
  evidencia: string
  /** Erros do tópico ainda sem causa marcada (os que a confirmação marca). */
  erros: number
}

export const LIMITES_CAUSA = {
  /** Acertos com o campo de chutes informado, no mínimo, para sugerir "chute". */
  minAcertosChute: 5,
  /** Parte dos acertos informados que foi chute. */
  parteChute: 0.3,
  /** Questões mínimas antes e depois da pausa para sugerir "esquecimento". */
  minQuestoes: 10,
  /** Dias entre o trecho bom e o ruim. */
  pausaDias: 14,
  bom: 0.7,
  ruim: 0.5,
  /** Acerto no tópico (com 10+ questões) abaixo do qual a teoria é a hipótese. */
  teoria: 0.45,
  /** Erros recorrentes no caderno de erros para sugerir "confusão". */
  recorrentes: 3,
} as const
const LC = LIMITES_CAUSA
const pctc = (v: number) => `${Math.round(v * 100)}%`

/**
 * Sugere a causa provável dos erros ainda sem causa, por tópico, a partir do que já está nos registros. É só hipótese:
 * a pessoa confirma com um toque (vira uma marcação como as outras) ou ignora. Sem evidência suficiente, nenhuma sugestão.
 *
 * Regras, em ordem (a primeira que bate):
 *  1. Chute: parte grande dos acertos informados como chute → o acerto não mostra conhecimento.
 *  2. Esquecimento: acerto bom num trecho antigo e ruim depois de uma pausa de 14 dias ou mais.
 *  3. Confusão: erros recorrentes no caderno do Tec e acerto mediano (nem baixo, nem alto).
 *  4. Falta de teoria: acerto baixo com 10 questões ou mais, sem trecho bom antes.
 */
export function sugestoesDeCausa(e: EstadoApp): SugestaoDeCausa[] {
  const norm = (t: string) => semAcento(t.trim()).toLowerCase()
  const grupos = new Map<string, { materiaId: string; topico: string; linhas: EstadoApp['log'] }>()
  for (const l of e.log) {
    if (!l.topico.trim() || l.resolvidas <= 0) continue
    const k = `${l.materiaId}|${norm(l.topico)}`
    const g = grupos.get(k) ?? { materiaId: l.materiaId, topico: l.topico.trim(), linhas: [] }
    g.linhas.push(l)
    grupos.set(k, g)
  }
  const marcados = new Map<string, number>()
  for (const c of marcasEfetivas(e)) marcados.set(`${c.materiaId}|${norm(c.topico)}`, (marcados.get(`${c.materiaId}|${norm(c.topico)}`) ?? 0) + c.qtd)
  const out: SugestaoDeCausa[] = []
  for (const [k, g] of grupos) {
    const erros = g.linhas.reduce((s, l) => s + Math.max(0, l.resolvidas - l.acertos), 0) - (marcados.get(k) ?? 0)
    if (erros < 1) continue
    const linhas = [...g.linhas].sort((a, b) => a.data.localeCompare(b.data))
    const resolvidas = linhas.reduce((s, l) => s + l.resolvidas, 0)
    const acertos = linhas.reduce((s, l) => s + l.acertos, 0)
    const base = { materiaId: g.materiaId, topico: g.topico, erros }
    // 1. chute
    const inf = linhas.filter((l) => l.chutes !== undefined)
    const acInf = inf.reduce((s, l) => s + l.acertos, 0)
    const chutes = inf.reduce((s, l) => s + (l.chutes ?? 0), 0)
    if (acInf >= LC.minAcertosChute && chutes / acInf >= LC.parteChute) {
      out.push({ ...base, causa: 'chute', confianca: acInf >= 10 ? 'media' : 'baixa', evidencia: `${chutes} de ${acInf} acertos informados foram chute (${pctc(chutes / acInf)}).` })
      continue
    }
    // 2. esquecimento
    const ultima = linhas[linhas.length - 1].data
    const corte = linhas.filter((l) => diasEntre(l.data, ultima) >= LC.pausaDias)
    const depois = linhas.filter((l) => diasEntre(l.data, ultima) < LC.pausaDias)
    const soma = (ls: typeof linhas) => ({ r: ls.reduce((s, l) => s + l.resolvidas, 0), a: ls.reduce((s, l) => s + l.acertos, 0) })
    const ant = soma(corte)
    const dep = soma(depois)
    const intervalo = corte.length && depois.length ? diasEntre(corte[corte.length - 1].data, depois[0].data) : 0
    if (ant.r >= LC.minQuestoes && dep.r >= LC.minQuestoes && intervalo >= LC.pausaDias && ant.a / ant.r >= LC.bom && dep.a / dep.r < LC.ruim) {
      out.push({ ...base, causa: 'esquecimento', confianca: 'media', evidencia: `Acertava ${pctc(ant.a / ant.r)} (${ant.r} questões) e depois de ${intervalo} dias sem o assunto caiu para ${pctc(dep.a / dep.r)} (${dep.r} questões).` })
      continue
    }
    // 3. confusão
    const rec = e.errosTec?.topicos.filter((t) => t.materiaId === g.materiaId && norm(t.topico) === norm(g.topico)).reduce((s, t) => s + t.recorrentes, 0) ?? 0
    const acerto = acertos / resolvidas
    if (rec >= LC.recorrentes && resolvidas >= LC.minQuestoes && acerto >= LC.ruim && acerto < LC.bom) {
      out.push({ ...base, causa: 'confusao', confianca: 'baixa', evidencia: `${rec} erros recorrentes no caderno do Tec, com acerto mediano de ${pctc(acerto)} em ${resolvidas} questões: pode ser conceito confundido.` })
      continue
    }
    // 4. teoria
    if (resolvidas >= LC.minQuestoes && acerto < LC.teoria) {
      out.push({ ...base, causa: 'teoria', confianca: resolvidas >= 20 ? 'media' : 'baixa', evidencia: `Acerto de ${pctc(acerto)} em ${resolvidas} questões, sem um trecho bom antes: o conteúdo provavelmente ainda não está firme.` })
    }
  }
  return out.sort((a, b) => b.erros - a.erros || a.topico.localeCompare(b.topico))
}

export interface ErrosSemCausa {
  materiaId: string
  topico: string
  erros: number
}

/** Erros do Log (por matéria e tópico) que ainda não têm causa marcada, do tópico com mais erros para o com menos. */
export function errosSemCausaPorTopico(e: EstadoApp): ErrosSemCausa[] {
  const norm = (t: string) => semAcento(t.trim()).toLowerCase()
  const grupos = new Map<string, ErrosSemCausa>()
  for (const l of e.log) {
    if (!l.topico.trim() || l.resolvidas <= 0) continue
    const k = `${l.materiaId}|${norm(l.topico)}`
    const g = grupos.get(k) ?? { materiaId: l.materiaId, topico: l.topico.trim(), erros: 0 }
    g.erros += Math.max(0, l.resolvidas - l.acertos)
    grupos.set(k, g)
  }
  for (const c of marcasEfetivas(e)) {
    const g = grupos.get(`${c.materiaId}|${norm(c.topico)}`)
    if (g) g.erros -= c.qtd
  }
  return [...grupos.values()].filter((g) => g.erros >= 1).sort((a, b) => b.erros - a.erros || a.topico.localeCompare(b.topico))
}

/**
 * Marca a mesma causa, de uma vez, nos erros ainda sem causa dos tópicos escolhidos (sem prévia nova: quem chama já mostrou a lista).
 * Só marca o que está sem causa, então repetir a operação não conta duas vezes; tópico que não tem mais erro sem causa é ignorado.
 */
export function marcarCausaEmLote(e: EstadoApp, alvos: { materiaId: string; topico: string }[], causa: CausaErro, hoje: string): EstadoApp {
  const norm = (t: string) => semAcento(t.trim()).toLowerCase()
  const livres = new Map(errosSemCausaPorTopico(e).map((g) => [`${g.materiaId}|${norm(g.topico)}`, g]))
  let n = e
  const feitos = new Set<string>()
  for (const a of alvos) {
    const k = `${a.materiaId}|${norm(a.topico)}`
    const g = livres.get(k)
    if (!g || feitos.has(k)) continue
    feitos.add(k)
    n = marcarCausa(n, { data: hoje, materiaId: g.materiaId, topico: g.topico, causa, qtd: g.erros })
  }
  return n
}

/** Confirma várias sugestões de uma vez (as que a pessoa deixou marcadas na prévia). */
export function confirmarSugestoesEmLote(e: EstadoApp, sugestoes: SugestaoDeCausa[], hoje: string): EstadoApp {
  const atuais = new Map(sugestoesDeCausa(e).map((s) => [`${s.materiaId}|${s.topico}`, s]))
  return sugestoes.reduce((n, s) => {
    const vivo = atuais.get(`${s.materiaId}|${s.topico}`)
    return vivo && vivo.causa === s.causa ? confirmarSugestaoDeCausa(n, vivo, hoje) : n
  }, e)
}

/** Aceita a sugestão: marca a causa nos erros do tópico que ainda estavam sem causa. */
export function confirmarSugestaoDeCausa(e: EstadoApp, s: SugestaoDeCausa, hoje: string): EstadoApp {
  return marcarCausa(e, { data: hoje, materiaId: s.materiaId, topico: s.topico, causa: s.causa, qtd: s.erros })
}

// ---------------------------------------------------------------- cadernos de erros por tag (leitura do Tec)

/** Uma linha do caderno de uma tag: [matéria, tópico, questões no caderno, refeitas acertos, refeitas erros]. */
export type LinhaCadernoTag = { materiaId: string; topico: string; noCaderno: number; refeitasAcertos: number; refeitasErros: number }

/**
 * Grava o que o caderno de uma tag diz: onde (matéria e tópico) e por quê (a tag) ele errou.
 *
 * - É uma fotografia: ler de novo troca a anterior daquela tag, nunca soma. Ler duas vezes dá o mesmo resultado.
 * - Não mexe no Log: a questão do caderno de erros já foi contada quando foi resolvida no caderno da matéria. Aqui só entra
 *   a causa. Refazer e acertar também não conta como erro novo nem como questão nova: vira só "refeitas acertadas".
 * - `substituir: false` junta partes de uma leitura grande: troca só os tópicos que vieram na parte.
 */
export function aplicarCadernoDaTag(e: EstadoApp, tag: string, linhas: LinhaCadernoTag[], leitura: string, substituir = true): EstadoApp {
  const resto = (e.causasCaderno ?? []).filter((c) => {
    if (c.tag !== tag) return true
    if (substituir) return false
    return !linhas.some((l) => l.materiaId === c.materiaId && semAc(l.topico) === semAc(c.topico))
  })
  const novas: CausaCaderno[] = []
  for (const l of linhas) {
    const topico = l.topico.replace(/\s+/g, ' ').trim()
    if (!topico || l.noCaderno < 1) continue
    const i = novas.findIndex((x) => x.materiaId === l.materiaId && semAc(x.topico) === semAc(topico))
    if (i >= 0) {
      const x = novas[i]
      novas[i] = { ...x, noCaderno: x.noCaderno + l.noCaderno, refeitasAcertos: x.refeitasAcertos + l.refeitasAcertos, refeitasErros: x.refeitasErros + l.refeitasErros }
    } else novas.push({ tag, materiaId: l.materiaId, topico, noCaderno: l.noCaderno, refeitasAcertos: l.refeitasAcertos, refeitasErros: l.refeitasErros, leitura })
  }
  const tudo = [...resto, ...novas]
  return { ...e, causasCaderno: tudo.length ? tudo : undefined }
}

export interface ResumoDaTag {
  tag: TagErro
  /** Erros dessa tag lidos do caderno. */
  erros: number
  topicos: number
  refeitasAcertos: number
  refeitasErros: number
  /** Data da última leitura do caderno dessa tag ('' = nunca lido). */
  leitura: string
}

/** Para cada tag, o que a última leitura do caderno dela mostrou. */
export function resumoDosCadernosPorTag(e: EstadoApp): ResumoDaTag[] {
  return tagsDe(e).map((tag) => {
    const l = (e.causasCaderno ?? []).filter((c) => c.tag === tag.id)
    return {
      tag,
      erros: l.reduce((s, c) => s + c.noCaderno, 0),
      topicos: l.length,
      refeitasAcertos: l.reduce((s, c) => s + c.refeitasAcertos, 0),
      refeitasErros: l.reduce((s, c) => s + c.refeitasErros, 0),
      leitura: l.reduce((m, c) => (c.leitura > m ? c.leitura : m), ''),
    }
  })
}
