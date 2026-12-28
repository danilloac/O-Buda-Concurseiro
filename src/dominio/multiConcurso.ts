import { diasEntre } from './datas'
import { resumoDoGiro } from './giro'
import { provasDoPlano } from './cartaoProva'
import { assuntosDoEstado, type Assunto, type AssuntosDaMateria } from './dominioAssunto'
import { type PrioridadeMateria } from './dominioMateria'
import { raizes, resolvedorDeEquivalencias, sugerirItem } from './equivalencia'
import { semAcento } from './importacao'
import { todosOsPlanos, type Cofre } from './planos'
import { chaveTec } from './tecPlanilha'
import type { ConfigConcursos, EstadoApp, ItemEdital, LigacaoAssunto, LogQuestao, PrioridadeConcurso } from './tipos'

/**
 * Estudar para vários concursos ao mesmo tempo.
 *
 * Princípios (decididos com o Danillo; a conta é toda determinística, sem IA):
 *  - Cada plano continua sendo um concurso com edital, Ciclo e registros próprios. Nada é copiado entre planos:
 *    os registros ficam no plano em que foram feitos e os outros planos os LEEM por cima (visaoDoPlano), só para
 *    domínio e prioridade. Assim zerar ou excluir num plano vale na hora para os outros, e nada conta em dobro.
 *  - Dois assuntos de editais diferentes só valem como "o mesmo" quando a ligação é certa (mesma matéria e mesmo
 *    texto) ou foi confirmada pela pessoa. Ligação provável (parecida pelo nome) espera confirmação e não conta.
 *  - Com um concurso só em foco, nada muda: nenhuma função daqui altera o resultado de hoje.
 *  - Ganho combinado do assunto = ganho no plano + ganho nos outros concursos em foco onde ele também cai,
 *    cada um multiplicado pelo fator do concurso (prioridade pessoal × urgência pela data da prova). O esforço
 *    é contado uma vez só, porque estudar uma vez serve a todos.
 */

export const FATOR_PRIORIDADE: Record<PrioridadeConcurso, number> = { baixa: 0.6, normal: 1, alta: 1.5 }
export const NOME_PRIORIDADE: Record<PrioridadeConcurso, string> = { baixa: 'Baixa', normal: 'Normal', alta: 'Alta' }

/** Quanto a proximidade da prova pesa: prova perto vale mais. Sem data = 1; prova que já passou = 0 (concurso encerrado). */
export function fatorUrgencia(dias: number | null): number {
  if (dias === null) return 1
  if (dias < 0) return 0
  if (dias <= 30) return 1.5
  if (dias <= 60) return 1.25
  if (dias <= 120) return 1.1
  return 1
}

/** Nota mínima da parecença para o app sugerir uma ligação que não é pelo texto idêntico. */
export const CORTE_LIGACAO = 0.6

export const configVazia = (): ConfigConcursos => ({ emFoco: [], prioridade: {}, ligacoes: [] })

export interface PlanoEmFoco {
  id: string
  nome: string
  estado: EstadoApp
  /** Dias até a próxima prova do plano (null = sem data). */
  dias: number | null
  /** Plano com provas cadastradas e todas já passaram. */
  encerrado: boolean
  prioridade: PrioridadeConcurso
  /** prioridade pessoal × urgência; 0 = encerrado. */
  fator: number
}

const idDe = (e: EstadoApp) => e.planoId ?? 'principal'

export function descreverPlano(e: EstadoApp, k: ConfigConcursos | undefined, hoje: string): PlanoEmFoco {
  const provas = provasDoPlano(e.provas, e.parametros.concurso)
  const futuras = provas.filter((p) => p.data >= hoje).sort((a, b) => a.data.localeCompare(b.data))
  const dias = futuras[0] ? diasEntre(hoje, futuras[0].data) : null
  const encerrado = provas.length > 0 && futuras.length === 0
  const prioridade = k?.prioridade[idDe(e)] ?? 'normal'
  return {
    id: idDe(e),
    nome: e.parametros.concurso || 'Sem nome',
    estado: e,
    dias,
    encerrado,
    prioridade,
    fator: encerrado ? 0 : FATOR_PRIORIDADE[prioridade] * fatorUrgencia(dias),
  }
}

/**
 * Os concursos estudados juntos: os planos marcados em foco que ainda têm prova. Só há "vários" quando o plano
 * ativo está entre eles e são pelo menos dois; senão devolve [] e o app trabalha com o plano ativo, como sempre.
 */
export function planosEmFoco(c: Cofre, hoje: string): PlanoEmFoco[] {
  const k = c.concursos
  if (!k || k.emFoco.length < 2) return []
  const todos = todosOsPlanos(c)
  const ativo = idDe(c.atual)
  if (!k.emFoco.includes(ativo)) return []
  const lista = todos.filter((e) => k.emFoco.includes(idDe(e))).map((e) => descreverPlano(e, k, hoje))
  const vivos = lista.filter((p) => !p.encerrado)
  return vivos.length >= 2 && vivos.some((p) => p.id === ativo) ? vivos : []
}

// ------------------------------------------------------------------------------- ligações

const norm = (s: string) => semAcento(s).replace(/\s+/g, ' ').trim()
const nodo = (planoId: string, n: number) => `${planoId}#${n}`
const chaveDeLigacao = (a: { planoId: string; item: string }, b: { planoId: string; item: string }) =>
  [`${a.planoId}#${norm(a.item)}`, `${b.planoId}#${norm(b.item)}`].sort().join('~')

export interface PontaResolvida {
  planoId: string
  nomePlano: string
  n: number
  item: string
  materiaId: string
  materia: string
}

export interface LigacaoSugerida {
  chave: string
  a: PontaResolvida
  b: PontaResolvida
  /** certa = mesma matéria e mesmo texto; provável = parecida pelo nome (espera confirmação). */
  forca: 'certa' | 'provavel'
  nota: number
}

export type SituacaoLigacao = 'automatica' | 'confirmada' | 'pendente' | 'desfeita'

export interface LigacaoDoPar extends LigacaoSugerida {
  situacao: SituacaoLigacao
  origem: 'sugestao' | 'manual'
}

const resolverPonta = (e: EstadoApp, i: ItemEdital): PontaResolvida => ({
  planoId: idDe(e),
  nomePlano: e.parametros.concurso || 'Sem nome',
  n: i.n,
  item: i.item,
  materiaId: i.materiaId,
  materia: e.materias.find((m) => m.id === i.materiaId)?.nome ?? '',
})

/** Parecença entre dois nomes de matéria (0 a 1): 1 se iguais sem acento; senão a sobreposição das raízes das palavras. */
function parecencaDeMaterias(a: string, b: string): number {
  if (norm(a) === norm(b)) return 1
  const ra = raizes(a)
  const rb = raizes(b)
  if (!ra.length || !rb.length) return 0
  const comum = ra.filter((x) => rb.includes(x)).length
  return comum / Math.max(ra.length, rb.length)
}

/** Sugere ligações entre os assuntos de dois planos, matéria a matéria. Não olha decisões já tomadas. */
export function sugerirLigacoesDoPar(a: EstadoApp, b: EstadoApp): LigacaoSugerida[] {
  const out: LigacaoSugerida[] = []
  const usadasB = new Set<number>()
  for (const ma of a.materias) {
    const itensA = a.editalItens.filter((i) => i.materiaId === ma.id)
    if (!itensA.length) continue
    // A matéria do outro plano que mais se parece (de nome igual, ou com palavras em comum).
    let melhor: { m: (typeof b.materias)[number]; p: number } | null = null
    for (const mb of b.materias) {
      const p = parecencaDeMaterias(ma.nome, mb.nome)
      if (p >= 0.6 && (!melhor || p > melhor.p)) melhor = { m: mb, p }
    }
    if (!melhor) continue
    const mb = melhor.m
    const itensB = b.editalItens.filter((i) => i.materiaId === mb.id)
    if (!itensB.length) continue
    const porTexto = new Map<string, ItemEdital[]>()
    for (const i of itensB) porTexto.set(norm(i.item), [...(porTexto.get(norm(i.item)) ?? []), i])
    for (const ia of itensA) {
      // 1) mesmo texto: ligação certa.
      const iguais = (porTexto.get(norm(ia.item)) ?? []).filter((i) => !usadasB.has(i.n))
      if (iguais.length) {
        usadasB.add(iguais[0].n)
        const pa = resolverPonta(a, ia)
        const pb = resolverPonta(b, iguais[0])
        out.push({ chave: chaveDeLigacao(pa, pb), a: pa, b: pb, forca: 'certa', nota: 1 })
        continue
      }
      // 2) parecido pelo nome, nos dois sentidos: provável.
      const sug = sugerirItem(
        itensB.filter((i) => !usadasB.has(i.n)),
        ia.item,
        mb.nome,
      )
      if (!sug || sug.nota < CORTE_LIGACAO) continue
      const volta = sugerirItem(itensA, sug.item.item, ma.nome)
      if (!volta || volta.item.n !== ia.n) continue
      usadasB.add(sug.item.n)
      const pa = resolverPonta(a, ia)
      const pb = resolverPonta(b, sug.item)
      out.push({ chave: chaveDeLigacao(pa, pb), a: pa, b: pb, forca: 'provavel', nota: sug.nota })
    }
  }
  return out
}

function acharItem(e: EstadoApp, item: string): ItemEdital | undefined {
  const n = norm(item)
  return e.editalItens.find((i) => norm(i.item) === n)
}

/**
 * Todas as ligações entre os planos em foco, cada uma com a situação: automática (certa), pendente (provável, não
 * conta), confirmada (a pessoa confirmou ou criou) ou desfeita. Só as automáticas e confirmadas valem na conta.
 */
export function ligacoesDosPlanos(planos: EstadoApp[], k: ConfigConcursos | undefined): LigacaoDoPar[] {
  const decisoes = new Map((k?.ligacoes ?? []).map((l) => [l.chave, l]))
  const porId = new Map(planos.map((e) => [idDe(e), e]))
  const vistas = new Set<string>()
  const out: LigacaoDoPar[] = []
  for (let x = 0; x < planos.length; x++)
    for (let y = x + 1; y < planos.length; y++)
      for (const s of sugerirLigacoesDoPar(planos[x], planos[y])) {
        const d = decisoes.get(s.chave)
        vistas.add(s.chave)
        const situacao: SituacaoLigacao = d ? (d.estado === 'confirmada' ? 'confirmada' : 'desfeita') : s.forca === 'certa' ? 'automatica' : 'pendente'
        out.push({ ...s, situacao, origem: 'sugestao' })
      }
  // Ligações criadas à mão (ou corrigidas) que o app não sugeriria.
  for (const d of decisoes.values()) {
    if (vistas.has(d.chave) || d.estado !== 'confirmada') continue
    const ea = porId.get(d.a.planoId)
    const eb = porId.get(d.b.planoId)
    if (!ea || !eb) continue
    const ia = acharItem(ea, d.a.item)
    const ib = acharItem(eb, d.b.item)
    if (!ia || !ib) continue
    out.push({ chave: d.chave, a: resolverPonta(ea, ia), b: resolverPonta(eb, ib), forca: 'provavel', nota: 1, situacao: 'confirmada', origem: 'manual' })
  }
  return out
}

export const contaNaLigacao = (l: LigacaoDoPar): boolean => l.situacao === 'automatica' || l.situacao === 'confirmada'

/** Registra a decisão da pessoa sobre uma ligação (confirmar, desfazer ou criar à mão). */
export function decidirLigacao(k: ConfigConcursos | undefined, l: Pick<LigacaoDoPar, 'chave' | 'a' | 'b' | 'origem'>, estado: 'confirmada' | 'desfeita'): ConfigConcursos {
  const base = k ?? configVazia()
  const nova: LigacaoAssunto = {
    chave: l.chave,
    a: { planoId: l.a.planoId, item: l.a.item },
    b: { planoId: l.b.planoId, item: l.b.item },
    estado,
    origem: l.origem,
  }
  return { ...base, ligacoes: [...base.ligacoes.filter((x) => x.chave !== l.chave), nova] }
}

/** Volta a ligação ao que o app sugere (apaga a decisão). */
export function esquecerDecisao(k: ConfigConcursos | undefined, chave: string): ConfigConcursos {
  const base = k ?? configVazia()
  return { ...base, ligacoes: base.ligacoes.filter((x) => x.chave !== chave) }
}

/** Corrige uma ligação: o assunto de `a` passa a ser o de `novo` no outro plano (a sugestão antiga é desfeita). */
export function corrigirLigacao(k: ConfigConcursos | undefined, antiga: LigacaoDoPar, novo: PontaResolvida | null): ConfigConcursos {
  let r = decidirLigacao(k, antiga, 'desfeita')
  if (!novo) return r
  const lado = antiga.a.planoId === novo.planoId ? antiga.b : antiga.a
  const nova = { chave: chaveDeLigacao(lado, novo), a: lado, b: novo, origem: 'manual' as const }
  r = decidirLigacao(r, nova, 'confirmada')
  return r
}

// ------------------------------------------------------------------------------- grupos

export interface Grupos {
  /** Assunto (plano#n) → grupo. Só entram assuntos ligados. */
  deNodo: Map<string, number>
  membros: Map<number, { planoId: string; n: number }[]>
}

/** Une os assuntos ligados (A~B e B~C ficam no mesmo grupo). */
export function gruposDasLigacoes(ligacoes: LigacaoDoPar[]): Grupos {
  const pai = new Map<string, string>()
  const raiz = (x: string): string => {
    let r = x
    while ((pai.get(r) ?? r) !== r) r = pai.get(r)!
    pai.set(x, r)
    return r
  }
  for (const l of ligacoes) {
    if (!contaNaLigacao(l)) continue
    const a = nodo(l.a.planoId, l.a.n)
    const b = nodo(l.b.planoId, l.b.n)
    pai.set(a, pai.get(a) ?? a)
    pai.set(b, pai.get(b) ?? b)
    pai.set(raiz(a), raiz(b))
  }
  const ids = new Map<string, number>()
  const deNodo = new Map<string, number>()
  const membros = new Map<number, { planoId: string; n: number }[]>()
  for (const x of pai.keys()) {
    const r = raiz(x)
    if (!ids.has(r)) ids.set(r, ids.size)
    const g = ids.get(r)!
    deNodo.set(x, g)
    const [planoId, n] = x.split('#')
    membros.set(g, [...(membros.get(g) ?? []), { planoId, n: Number(n) }])
  }
  return { deNodo, membros }
}

// ------------------------------------------------------------------------------- leitura compartilhada

const chaveDeLinha = (l: LogQuestao) => `${l.data}|${norm(l.topico)}|${l.resolvidas}|${l.acertos}`

/**
 * O plano `alvo` visto junto com o que os outros concursos em foco já estudaram nos assuntos ligados.
 * É uma visão para calcular domínio e prioridade, nunca é gravada: as linhas "emprestadas" têm id próprio e
 * somem sozinhas se o registro original for zerado ou excluído. Linhas que o plano já tem (mesmo id, ou mesma
 * data, tópico e contagem, como as leituras do Tec que entram em todos os planos) não são contadas de novo.
 */
export function visaoDoPlano(alvo: EstadoApp, outros: EstadoApp[], grupos: Grupos): EstadoApp {
  if (!outros.length || !grupos.deNodo.size) return alvo
  const meuId = idDe(alvo)
  const nomesComBase = new Set((alvo.historicoBase ?? []).map((b) => norm(b.materia)))
  const ids = new Set(alvo.log.map((l) => l.id))
  const chaves = new Set(alvo.log.map(chaveDeLinha))
  const emprestadas: LogQuestao[] = []
  const equivalencias = { ...(alvo.equivalencias ?? {}) }
  for (const o of outros) {
    const resolver = resolvedorDeEquivalencias(o)
    const nomeO = o.parametros.concurso || 'outro concurso'
    for (const l of o.log) {
      if (l.resolvidas <= 0) continue
      const eq = resolver(l.materiaId, l.topico)
      if (!eq.item) continue
      const g = grupos.deNodo.get(nodo(idDe(o), eq.item.n))
      if (g === undefined) continue
      const meu = (grupos.membros.get(g) ?? []).find((m) => m.planoId === meuId)
      const item = meu && alvo.editalItens.find((i) => i.n === meu.n)
      if (!item) continue
      const materia = alvo.materias.find((m) => m.id === item.materiaId)
      // O histórico trazido de outro plano já entra por matéria: não soma de novo.
      if (!materia || nomesComBase.has(norm(materia.nome))) continue
      const id = `emprestada:${idDe(o)}:${l.id}`
      if (ids.has(id) || chaves.has(chaveDeLinha(l)) || ids.has(l.id)) continue
      const topico = `${nomeO}: ${l.topico}`
      emprestadas.push({ ...l, id, materiaId: item.materiaId, materiaNome: materia.nome, topico })
      equivalencias[chaveTec(item.materiaId, topico)] = { n: item.n, item: item.item, origem: 'manual' }
    }
  }
  if (!emprestadas.length) return alvo
  return { ...alvo, log: [...alvo.log, ...emprestadas], equivalencias }
}

// ------------------------------------------------------------------------------- ganho combinado

export interface ServeA {
  /** Nomes dos outros concursos em foco onde o assunto também cai. */
  concursos: string[]
  /** Ganho dos outros concursos (já pelo fator de cada um, na escala do plano ativo). */
  extra: number
}

export interface VisaoConcursos {
  /** Há mais de um concurso em foco e o ativo é um deles. */
  multi: boolean
  planos: PlanoEmFoco[]
  ligacoes: LigacaoDoPar[]
  /** O plano ativo com a leitura dos outros (igual ao plano ativo quando não é multi). */
  estado: EstadoApp
  /** Assunto do plano ativo (materiaId|n) → onde mais ele cai e o ganho extra. */
  serve: Map<string, ServeA>
  /** Visão de cada plano em foco (para a tela Concursos). */
  visoes: Map<string, EstadoApp>
}

export const chaveAssunto = (materiaId: string, n: number) => `${materiaId}|${n}`

const SEM_VISAO = (c: Cofre): VisaoConcursos => ({ multi: false, planos: [], ligacoes: [], estado: c.atual, serve: new Map(), visoes: new Map() })

/** Tudo o que os vários concursos mudam no plano ativo. Com um concurso só em foco, devolve o plano ativo como está. */
export function visaoDosConcursos(c: Cofre, hoje: string): VisaoConcursos {
  const planos = planosEmFoco(c, hoje)
  if (planos.length < 2) return SEM_VISAO(c)
  const estados = planos.map((p) => p.estado)
  const ligacoes = ligacoesDosPlanos(estados, c.concursos)
  const grupos = gruposDasLigacoes(ligacoes)
  const visoes = new Map(planos.map((p) => [p.id, visaoDoPlano(p.estado, estados.filter((e) => idDe(e) !== p.id), grupos)]))
  const ativo = idDe(c.atual)
  const meu = planos.find((p) => p.id === ativo)!
  const serve = new Map<string, ServeA>()
  if (grupos.deNodo.size) {
    const meusAssuntos = [...assuntosDoEstado(visoes.get(ativo)!, hoje).values()].flatMap((d) => d.assuntos)
    const porNodo = new Map<string, Assunto>()
    for (const p of planos) {
      if (p.id === ativo) continue
      for (const d of assuntosDoEstado(visoes.get(p.id)!, hoje).values()) for (const a of d.assuntos) porNodo.set(nodo(p.id, a.n), a)
    }
    for (const a of meusAssuntos) {
      const g = grupos.deNodo.get(nodo(ativo, a.n))
      if (g === undefined) continue
      let extra = 0
      const nomes: string[] = []
      for (const m of grupos.membros.get(g) ?? []) {
        if (m.planoId === ativo) continue
        const p = planos.find((x) => x.id === m.planoId)
        if (!p) continue
        nomes.push(p.nome)
        const o = porNodo.get(nodo(p.id, m.n))
        if (o && meu.fator > 0) extra += (o.ganho * p.fator) / meu.fator
      }
      if (nomes.length) serve.set(chaveAssunto(a.materiaId, a.n), { concursos: [...new Set(nomes)], extra })
    }
  }
  return { multi: true, planos, ligacoes, estado: visoes.get(ativo)!, serve, visoes }
}

/** Soma o ganho dos outros concursos nos assuntos e nas matérias do plano ativo (o esforço fica o mesmo: estudar uma vez serve a todos). */
export function comGanhoCompartilhado(
  assuntos: Map<string, AssuntosDaMateria>,
  prioridades: Map<string, PrioridadeMateria>,
  serve: Map<string, ServeA>,
): { assuntos: Map<string, AssuntosDaMateria>; prioridades: Map<string, PrioridadeMateria> } {
  if (!serve.size) return { assuntos, prioridades }
  const extraMateria = new Map<string, number>()
  const novosAssuntos = new Map<string, AssuntosDaMateria>()
  for (const [id, d] of assuntos) {
    novosAssuntos.set(id, {
      ...d,
      assuntos: d.assuntos.map((a) => {
        const s = serve.get(chaveAssunto(a.materiaId, a.n))
        if (!s) return a
        extraMateria.set(a.materiaId, (extraMateria.get(a.materiaId) ?? 0) + s.extra)
        const ganho = a.ganho + s.extra
        return { ...a, ganho, porHora: ganho / a.horas, serve: s.concursos }
      }),
    })
  }
  const novasPrioridades = new Map<string, PrioridadeMateria>()
  for (const [id, p] of prioridades) {
    const extra = extraMateria.get(id) ?? 0
    if (!extra) {
      novasPrioridades.set(id, p)
      continue
    }
    const ganho = p.ganho + extra
    novasPrioridades.set(id, { ...p, ganho, porHora: ganho / p.horas })
  }
  return { assuntos: novosAssuntos, prioridades: novasPrioridades }
}

// ------------------------------------------------------------------------------- ranking entre concursos

export interface LinhaRanking {
  /** Assunto do primeiro plano em que aparece (texto de exibição). */
  item: string
  materia: string
  /** Cada concurso em que o assunto cai, com o domínio nele. */
  em: { planoId: string; nome: string; n: number; estado: string; estimado: number; resolvidas: number; ganho: number }[]
  /** Soma dos ganhos pelo fator de cada concurso. */
  ganho: number
  /** Esforço de referência, uma vez só. */
  horas: number
  porHora: number
  compartilhado: boolean
  provisorio: boolean
}

/** Onde estudar primeiro considerando todos os concursos em foco: o ganho por hora, com o assunto em comum contado uma vez. */
export function rankingDosConcursos(v: VisaoConcursos, hoje: string): LinhaRanking[] {
  if (!v.multi) return []
  const grupos = gruposDasLigacoes(v.ligacoes)
  const vistos = new Set<string>()
  const out: LinhaRanking[] = []
  const porPlano = new Map(v.planos.map((p) => [p.id, assuntosDoEstado(v.visoes.get(p.id)!, hoje)]))
  for (const p of v.planos) {
    const nomes = new Map(p.estado.materias.map((m) => [m.id, m.nome]))
    for (const d of porPlano.get(p.id)!.values())
      for (const a of d.assuntos) {
        const chave = nodo(p.id, a.n)
        if (vistos.has(chave) || a.faixa === 'fora') continue
        const g = grupos.deNodo.get(chave)
        const nos = g === undefined ? [{ planoId: p.id, n: a.n }] : grupos.membros.get(g)!
        const em: LinhaRanking['em'] = []
        let provisorio = false
        let horas = 0
        for (const m of nos) {
          const q = v.planos.find((x) => x.id === m.planoId)
          if (!q) continue
          const o = [...porPlano.get(q.id)!.values()].flatMap((x) => x.assuntos).find((x) => x.n === m.n)
          if (!o) continue
          vistos.add(nodo(q.id, m.n))
          em.push({ planoId: q.id, nome: q.nome, n: o.n, estado: o.dominio.estado, estimado: o.dominio.estimado, resolvidas: o.dominio.resolvidas, ganho: o.ganho * q.fator })
          horas = Math.max(horas, o.horas)
          provisorio = provisorio || o.provisorio
        }
        if (!em.length) continue
        const ganho = em.reduce((s, x) => s + x.ganho, 0)
        out.push({ item: a.item, materia: nomes.get(a.materiaId) ?? '', em, ganho, horas, porHora: horas > 0 ? ganho / horas : 0, compartilhado: em.length > 1, provisorio })
      }
  }
  return out.filter((x) => x.ganho > 0.0005).sort((a, b) => b.porHora - a.porHora)
}

export interface TempoDoConcurso {
  id: string
  nome: string
  /** Minutos registrados no Ciclo deste plano. */
  noCiclo: number
  /** Soma dos ideais do Ciclo deste plano. */
  idealDoCiclo: number
}

/**
 * Onde o tempo de cada concurso fica. O tempo estudado pertence ao plano onde foi registrado e nunca é copiado
 * para os outros: o outro plano só lê o domínio (visaoDoPlano). Por isso um assunto em comum não conta duas vezes
 * no Ciclo nem na soma de horas, e zerar/excluir num plano vale para todos.
 */
export function tempoDosConcursos(planos: PlanoEmFoco[]): TempoDoConcurso[] {
  return planos.map((p) => {
    const r = resumoDoGiro(p.estado)
    return { id: p.id, nome: p.nome, noCiclo: r.minutos, idealDoCiclo: r.meta }
  })
}
