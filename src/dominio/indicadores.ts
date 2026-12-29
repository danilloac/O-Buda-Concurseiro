import { diasEntre } from './datas'
import { assuntosDoEstado, ehAprendido } from './dominioAssunto'
import { somarDias } from './evolucao'
import { resolvedorDeEquivalencias } from './equivalencia'
import { semAcento } from './importacao'
import { semanaDe } from './log'
import { REGRAS_PADRAO } from './notaSimulada'
import { projetarNota } from './projecaoNota'
import type { EstadoApp, LogQuestao, Simulado } from './tipos'

/**
 * Indicadores de evolução (seção 15 do prompt de 28/12): medem se o preparo mudou, não só o esforço.
 *
 * Tudo vem do que o app já guarda (Log de questões, sessões, revisões agendadas, simulados, edital e equivalências).
 * Dois indicadores dependem de dado novo e opcional no Log: `refeitas` e `acertosRefeitas`. Linhas antigas não
 * dizem se eram inéditas ou refeitas, então ficam fora da separação e entram só como "não informadas": o app
 * nunca supõe nada sobre elas.
 *
 * Toda comparação é entre dois períodos de mesmo tamanho (o atual e o imediatamente anterior), sempre com o tamanho
 * da amostra. Com amostra pequena a medida aparece como "sem dados" ou "provisória", nunca como certeza.
 */

export const LIMITES_INDICADORES = {
  /** Questões mínimas em cada período para a variação do acerto valer. */
  minQuestoes: 20,
  /** Questões mínimas para um assunto entrar na evolução por assunto. */
  minPorAssunto: 5,
  /** Dias sem questões do assunto para a próxima rodada contar como "depois de uma pausa" (retenção). */
  pausaDias: 14,
  /** Questões mínimas antes e depois de uma revisão para medir o efeito dela. */
  minAntesDepois: 5,
  /** Dias depois da revisão que contam como "depois". */
  janelaDepoisRevisao: 30,
  /** Erros num assunto, no período, para o erro contar como recorrente. */
  errosRecorrente: 3,
  /** Diferença (pontos de 0 a 1) na parte de refeitas entre os dois períodos que torna a comparação pouco confiável. */
  difMistura: 0.2,
  /** Pontos de 0 a 1 de variação abaixo dos quais o acerto "ficou igual". */
  estavel: 0.02,
} as const
const L = LIMITES_INDICADORES

export const PERIODOS = [7, 14, 30, 60, 90] as const
export type PeriodoDias = (typeof PERIODOS)[number]

export interface Janela {
  /** Primeiro e último dia (inclusive). */
  de: string
  ate: string
}

/** Período atual (os últimos `dias` dias até hoje) e o anterior, de mesmo tamanho. */
export function janelasDe(hoje: string, dias: number): { atual: Janela; anterior: Janela } {
  const atual = { de: somarDias(hoje, 1 - dias), ate: hoje }
  return { atual, anterior: { de: somarDias(atual.de, -dias), ate: somarDias(atual.de, -1) } }
}
const dentro = (data: string, j: Janela) => data >= j.de && data <= j.ate

/** Uma medida com o tamanho da amostra em que se apoia. `valor` null = sem dados. */
export interface Medida {
  valor: number | null
  /** Tamanho da amostra (questões, revisões ou minutos, conforme o indicador). */
  n: number
}

export interface Comparacao {
  atual: Medida
  anterior: Medida
  /** atual − anterior, só quando as duas medidas existem e a amostra de cada uma passa do mínimo. */
  variacao: number | null
  /** Por que a variação não é confiável (amostra pequena, mistura de questões diferente…). */
  aviso: string | null
}

function comparar(atual: Medida, anterior: Medida, minimo: number, avisoExtra: string | null = null): Comparacao {
  const ok = atual.valor !== null && anterior.valor !== null && atual.n >= minimo && anterior.n >= minimo
  let aviso: string | null = null
  if (atual.valor === null) aviso = 'Sem dados neste período.'
  else if (anterior.valor === null) aviso = 'Sem dados no período anterior para comparar.'
  else if (!ok) aviso = `Amostra pequena (mínimo de ${minimo} em cada período): variação provisória.`
  else if (avisoExtra) aviso = avisoExtra
  return { atual, anterior, variacao: atual.valor !== null && anterior.valor !== null ? atual.valor - anterior.valor : null, aviso: ok ? avisoExtra : aviso ?? avisoExtra }
}

const pctDe = (acertos: number, resolvidas: number): number | null => (resolvidas > 0 ? acertos / resolvidas : null)
const soma = (ls: LogQuestao[], f: (l: LogQuestao) => number) => ls.reduce((s, l) => s + f(l), 0)
const naJanela = (ls: LogQuestao[], j: Janela) => ls.filter((l) => dentro(l.data, j))
const norm = (s: string) => semAcento(s).replace(/\s+/g, ' ').trim().toLowerCase()

// ------------------------------------------------------------ 1. acerto por período

export interface SemanaAcerto {
  semana: string
  resolvidas: number
  pct: number | null
}

export interface AcertoPeriodo {
  comparacao: Comparacao
  /** Últimas semanas (segunda a domingo), da mais antiga para a mais nova. */
  semanas: SemanaAcerto[]
}

export function acertoPorPeriodo(log: LogQuestao[], hoje: string, dias: number, semanas = 8): AcertoPeriodo {
  const { atual, anterior } = janelasDe(hoje, dias)
  const medida = (j: Janela): Medida => {
    const ls = naJanela(log, j)
    const n = soma(ls, (l) => l.resolvidas)
    return { valor: pctDe(soma(ls, (l) => l.acertos), n), n }
  }
  const aviso = misturaDiferente(log, atual, anterior)
  const ini = semanaDe(hoje)
  const lista: SemanaAcerto[] = []
  for (let k = semanas - 1; k >= 0; k--) {
    const s = somarDias(ini, -7 * k)
    const ls = log.filter((l) => semanaDe(l.data) === s)
    const n = soma(ls, (l) => l.resolvidas)
    lista.push({ semana: s, resolvidas: n, pct: pctDe(soma(ls, (l) => l.acertos), n) })
  }
  return { comparacao: comparar(medida(atual), medida(anterior), L.minQuestoes, aviso), semanas: lista }
}

/** Parte das questões informadas que eram refeitas num período (null sem informação). */
function parteRefeitas(ls: LogQuestao[]): number | null {
  const inf = ls.filter((l) => l.refeitas !== undefined)
  const n = soma(inf, (l) => l.resolvidas)
  return n > 0 ? soma(inf, (l) => l.refeitas ?? 0) / n : null
}
/** Aviso quando a mistura de inéditas e refeitas mudou muito entre os períodos: o acerto deixa de ser comparável. */
function misturaDiferente(log: LogQuestao[], a: Janela, b: Janela): string | null {
  const pa = parteRefeitas(naJanela(log, a))
  const pb = parteRefeitas(naJanela(log, b))
  if (pa === null || pb === null) return null
  return Math.abs(pa - pb) >= L.difMistura
    ? `A parte de questões refeitas mudou de ${Math.round(pb * 100)}% para ${Math.round(pa * 100)}%: o acerto dos dois períodos não é diretamente comparável. Veja o acerto só nas inéditas.`
    : null
}

// ------------------------------------------------------------ 2. inéditas × refeitas

export interface InéditasRefeitas {
  /** Acerto só nas questões inéditas (linhas em que a pessoa informou quantas eram refeitas). */
  ineditas: Comparacao
  /** Acerto só nas refeitas. */
  refeitas: Comparacao
  /** Questões do período atual em linhas sem a informação (não entram nas duas medidas acima). */
  naoInformadas: number
  /** Questões do período atual em linhas com a informação. */
  informadas: number
  /** Nenhuma linha do Log (em qualquer data) traz a informação: o indicador ainda não começou. */
  semInformacao: boolean
}

export function ineditasERefeitas(log: LogQuestao[], hoje: string, dias: number): InéditasRefeitas {
  const { atual, anterior } = janelasDe(hoje, dias)
  const informadas = (j: Janela) => naJanela(log, j).filter((l) => l.refeitas !== undefined)
  const med = (j: Janela, refeita: boolean): Medida => {
    const ls = informadas(j)
    const n = soma(ls, (l) => (refeita ? l.refeitas ?? 0 : l.resolvidas - (l.refeitas ?? 0)))
    const ac = soma(ls, (l) => (refeita ? l.acertosRefeitas ?? 0 : l.acertos - (l.acertosRefeitas ?? 0)))
    return { valor: pctDe(ac, n), n }
  }
  const noAtual = naJanela(log, atual)
  const inf = noAtual.filter((l) => l.refeitas !== undefined)
  return {
    ineditas: comparar(med(atual, false), med(anterior, false), L.minQuestoes),
    refeitas: comparar(med(atual, true), med(anterior, true), L.minQuestoes),
    informadas: soma(inf, (l) => l.resolvidas),
    naoInformadas: soma(noAtual, (l) => l.resolvidas) - soma(inf, (l) => l.resolvidas),
    semInformacao: !log.some((l) => l.refeitas !== undefined),
  }
}

// ------------------------------------------------------------ 3 e 4. tempo por questão e produtividade

export interface TempoPorQuestao {
  /** Segundos por questão. */
  comparacao: Comparacao
  /** Questões do período atual cujo dia e matéria não têm sessão de questões registrada (ficam de fora). */
  semSessao: number
}

/**
 * Tempo por questão: minutos das sessões de questões (Raiz e Ramos) dividido pelas questões lançadas no Log no
 * mesmo dia e na mesma matéria. Dias em que só um dos dois existe não entram (o tempo seria inventado).
 */
/** Limites de plausibilidade do tempo por questão de um dia: abaixo ou acima disso o dia é tratado como erro de registro. */
export const SEG_MIN_POR_QUESTAO = 10
export const SEG_MAX_POR_QUESTAO = 900

export function tempoPorQuestao(e: Pick<EstadoApp, 'log' | 'sessoes'>, hoje: string, dias: number): TempoPorQuestao {
  const { atual, anterior } = janelasDe(hoje, dias)
  const minutosDe = new Map<string, number>()
  for (const s of e.sessoes ?? []) {
    if ((s.frente !== 'nucleo' && s.frente !== 'cauda') || !s.materiaId) continue
    const k = `${s.data}|${s.materiaId}`
    minutosDe.set(k, (minutosDe.get(k) ?? 0) + s.minutos)
  }
  const questoesDe = new Map<string, number>()
  for (const l of e.log) {
    const k = `${l.data}|${l.materiaId}`
    questoesDe.set(k, (questoesDe.get(k) ?? 0) + l.resolvidas)
  }
  const med = (j: Janela): { m: Medida; sem: number } => {
    let min = 0
    let q = 0
    let sem = 0
    for (const [k, n] of questoesDe) {
      if (!dentro(k.slice(0, 10), j)) continue
      const m = minutosDe.get(k)
      // Dia com ritmo impossível (cronômetro esquecido ligado, questões lançadas em outro dia) não vira média: fica de fora.
      const seg = m && m > 0 ? (m * 60) / n : null
      if (m && m > 0 && seg !== null && seg >= SEG_MIN_POR_QUESTAO && seg <= SEG_MAX_POR_QUESTAO) {
        min += m
        q += n
      } else sem += n
    }
    return { m: { valor: q > 0 ? (min * 60) / q : null, n: q }, sem }
  }
  const a = med(atual)
  return { comparacao: comparar(a.m, med(anterior).m, L.minQuestoes), semSessao: a.sem }
}

/** Acertos por hora de estudo (todas as frentes): sinal de produtividade que cai quando há muito tempo sem resultado. */
export function produtividadePorHora(e: Pick<EstadoApp, 'log' | 'sessoes'>, hoje: string, dias: number): { acertosPorHora: Comparacao; questoesPorHora: Comparacao } {
  const { atual, anterior } = janelasDe(hoje, dias)
  const horas = (j: Janela) => (e.sessoes ?? []).filter((s) => dentro(s.data, j)).reduce((s, x) => s + x.minutos, 0) / 60
  const med = (j: Janela, f: (l: LogQuestao) => number): Medida => {
    const h = horas(j)
    return { valor: h > 0 ? soma(naJanela(e.log, j), f) / h : null, n: Math.round(horas(j) * 60) }
  }
  // Amostra em minutos: 60 min de estudo por período é o piso para não tratar um dia isolado como tendência.
  return {
    acertosPorHora: comparar(med(atual, (l) => l.acertos), med(anterior, (l) => l.acertos), 60),
    questoesPorHora: comparar(med(atual, (l) => l.resolvidas), med(anterior, (l) => l.resolvidas), 60),
  }
}

// ------------------------------------------------------------ assunto de uma linha do Log

/** Dá a chave do assunto de cada linha: o item do edital ligado ao tópico, ou o próprio tópico do Tec. */
function chaveDoAssunto(e: EstadoApp) {
  const resolver = resolvedorDeEquivalencias(e)
  return (l: Pick<LogQuestao, 'materiaId' | 'topico'>): { chave: string; nome: string; nivel: number } | null => {
    if (!l.topico.trim()) return null
    const eq = resolver(l.materiaId, l.topico)
    if (eq.item) return { chave: `${l.materiaId}|i${eq.item.n}`, nome: eq.item.item, nivel: eq.item.nivel ?? 1 }
    return { chave: `${l.materiaId}|t${norm(l.topico)}`, nome: l.topico.trim(), nivel: 2 }
  }
}

// ------------------------------------------------------------ 5. evolução por assunto

export interface EvolucaoAssunto {
  chave: string
  materiaId: string
  nome: string
  /** 1 = tópico do edital, 2 = subtópico (ou tópico do Tec sem item no edital). */
  nivel: number
  atual: Medida
  anterior: Medida
  variacao: number
}

export interface EvolucaoDosAssuntos {
  melhoraram: EvolucaoAssunto[]
  pioraram: EvolucaoAssunto[]
  /** Assuntos comparáveis (amostra mínima nos dois períodos). */
  comparaveis: number
  /** Assuntos com questões no período, mas sem amostra para comparar. */
  semAmostra: number
}

export function evolucaoPorAssunto(e: EstadoApp, hoje: string, dias: number, topo = 5): EvolucaoDosAssuntos {
  const { atual, anterior } = janelasDe(hoje, dias)
  const chaveDe = chaveDoAssunto(e)
  const g = new Map<string, { materiaId: string; nome: string; nivel: number; a: [number, number]; b: [number, number] }>()
  for (const l of e.log) {
    const inA = dentro(l.data, atual)
    const inB = dentro(l.data, anterior)
    if (!inA && !inB) continue
    const k = chaveDe(l)
    if (!k) continue
    const x = g.get(k.chave) ?? { materiaId: l.materiaId, nome: k.nome, nivel: k.nivel, a: [0, 0], b: [0, 0] }
    const alvo = inA ? x.a : x.b
    alvo[0] += l.resolvidas
    alvo[1] += l.acertos
    g.set(k.chave, x)
  }
  const lista: EvolucaoAssunto[] = []
  let semAmostra = 0
  for (const [chave, x] of g) {
    if (x.a[0] < L.minPorAssunto || x.b[0] < L.minPorAssunto) {
      if (x.a[0] > 0) semAmostra++
      continue
    }
    lista.push({
      chave,
      materiaId: x.materiaId,
      nome: x.nome,
      nivel: x.nivel,
      atual: { valor: x.a[1] / x.a[0], n: x.a[0] },
      anterior: { valor: x.b[1] / x.b[0], n: x.b[0] },
      variacao: x.a[1] / x.a[0] - x.b[1] / x.b[0],
    })
  }
  const ord = (s: number) => (a: EvolucaoAssunto, b: EvolucaoAssunto) => s * (b.variacao - a.variacao) || b.atual.n - a.atual.n
  return {
    melhoraram: lista.filter((a) => a.variacao >= L.estavel).sort(ord(1)).slice(0, topo),
    pioraram: lista.filter((a) => a.variacao <= -L.estavel).sort(ord(-1)).slice(0, topo),
    comparaveis: lista.length,
    semAmostra,
  }
}

// ------------------------------------------------------------ 6. retenção

export interface Retencao {
  /** Acerto nas questões feitas depois de uma pausa de pelo menos `pausaDias` no assunto. */
  depoisDaPausa: Comparacao
  /** Acerto nas demais questões do mesmo período (para comparar com o acima). */
  semPausa: Medida
}

/**
 * Retenção: o assunto ficou `pausaDias` ou mais sem questões e voltou. O acerto dessa volta mostra o quanto do
 * conteúdo ficou. Só conta a primeira linha de cada retomada; os outros registros do dia seguem o dia.
 */
export function retencao(e: EstadoApp, hoje: string, dias: number): Retencao {
  const { atual, anterior } = janelasDe(hoje, dias)
  const chaveDe = chaveDoAssunto(e)
  const porAssunto = new Map<string, LogQuestao[]>()
  for (const l of e.log) {
    const k = chaveDe(l)
    if (!k) continue
    porAssunto.set(k.chave, [...(porAssunto.get(k.chave) ?? []), l])
  }
  const depois: LogQuestao[] = []
  const sem: LogQuestao[] = []
  for (const ls of porAssunto.values()) {
    const ord = [...ls].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
    let ultimo: string | null = null
    let diaDaPausa: string | null = null
    for (const l of ord) {
      if (ultimo === null) {
        // Primeiro contato: não há o que reter.
      } else if (l.data !== ultimo) {
        diaDaPausa = diasEntre(ultimo, l.data) >= L.pausaDias ? l.data : null
      }
      if (ultimo !== null) (diaDaPausa === l.data ? depois : sem).push(l)
      ultimo = l.data
    }
  }
  const med = (ls: LogQuestao[], j: Janela): Medida => {
    const x = naJanela(ls, j)
    const n = soma(x, (l) => l.resolvidas)
    return { valor: pctDe(soma(x, (l) => l.acertos), n), n }
  }
  return { depoisDaPausa: comparar(med(depois, atual), med(depois, anterior), L.minAntesDepois), semPausa: med(sem, atual) }
}

// ------------------------------------------------------------ 7. efetividade das revisões

export interface EfetividadeRevisoes {
  /** Revisões feitas no período. */
  feitas: number
  /** Dessas, as que tinham questões do assunto antes e depois para medir. */
  avaliadas: number
  /** Acerto agregado antes e depois das revisões avaliadas. */
  antes: Medida
  depois: Medida
  /** depois − antes (pontos de 0 a 1), só com pelo menos uma revisão avaliada. */
  ganho: number | null
  provisorio: boolean
}

export function efetividadeDasRevisoes(e: EstadoApp, hoje: string, dias: number): EfetividadeRevisoes {
  const { atual } = janelasDe(hoje, dias)
  const resolver = resolvedorDeEquivalencias(e)
  const igual = (materiaId: string, a: string, b: string) => {
    if (norm(a) === norm(b)) return true
    const x = resolver(materiaId, a).item
    const y = resolver(materiaId, b).item
    return !!x && !!y && x.n === y.n
  }
  const feitas = (e.agendadas ?? []).filter((r) => r.status === 'feita' && r.resolvidaEm && dentro(r.resolvidaEm, atual))
  let avaliadas = 0
  const antes = { n: 0, ac: 0 }
  const depois = { n: 0, ac: 0 }
  for (const r of feitas) {
    if (!r.topico.trim()) continue
    const dia = r.resolvidaEm as string
    const lim = somarDias(dia, L.janelaDepoisRevisao)
    const doAssunto = e.log.filter((l) => l.materiaId === r.materiaId && l.topico.trim() && igual(r.materiaId, l.topico, r.topico))
    const a = doAssunto.filter((l) => l.data < dia)
    const d = doAssunto.filter((l) => l.data >= dia && l.data <= lim && l.data <= hoje)
    const na = soma(a, (l) => l.resolvidas)
    const nd = soma(d, (l) => l.resolvidas)
    if (na < L.minAntesDepois || nd < L.minAntesDepois) continue
    avaliadas++
    antes.n += na
    antes.ac += soma(a, (l) => l.acertos)
    depois.n += nd
    depois.ac += soma(d, (l) => l.acertos)
  }
  const ma: Medida = { valor: pctDe(antes.ac, antes.n), n: antes.n }
  const md: Medida = { valor: pctDe(depois.ac, depois.n), n: depois.n }
  return { feitas: feitas.length, avaliadas, antes: ma, depois: md, ganho: ma.valor !== null && md.valor !== null ? md.valor - ma.valor : null, provisorio: avaliadas < 3 }
}

// ------------------------------------------------------------ 8. erros recorrentes

export interface ErroRecorrente {
  chave: string
  materiaId: string
  nome: string
  errosAtual: number
  errosAnterior: number
  questoesAtual: number
}

export interface EvolucaoErrosRecorrentes {
  /** Assuntos com `errosRecorrente` ou mais erros nos dois períodos seguidos. */
  persistem: ErroRecorrente[]
  /** Tinham erros recorrentes no período anterior e agora, com prática suficiente, acertam a meta. */
  superados: ErroRecorrente[]
  /** Passaram a ter erros recorrentes agora. */
  novos: ErroRecorrente[]
}

export function evolucaoDosErrosRecorrentes(e: EstadoApp, hoje: string, dias: number): EvolucaoErrosRecorrentes {
  const { atual, anterior } = janelasDe(hoje, dias)
  const chaveDe = chaveDoAssunto(e)
  const g = new Map<string, { materiaId: string; nome: string; qa: number; ea: number; eb: number; aca: number }>()
  for (const l of e.log) {
    const inA = dentro(l.data, atual)
    if (!inA && !dentro(l.data, anterior)) continue
    const k = chaveDe(l)
    if (!k) continue
    const x = g.get(k.chave) ?? { materiaId: l.materiaId, nome: k.nome, qa: 0, ea: 0, eb: 0, aca: 0 }
    if (inA) {
      x.qa += l.resolvidas
      x.ea += l.resolvidas - l.acertos
      x.aca += l.acertos
    } else x.eb += l.resolvidas - l.acertos
    g.set(k.chave, x)
  }
  const meta = e.parametros.metaAcerto
  const out: EvolucaoErrosRecorrentes = { persistem: [], superados: [], novos: [] }
  for (const [chave, x] of g) {
    const r: ErroRecorrente = { chave, materiaId: x.materiaId, nome: x.nome, errosAtual: x.ea, errosAnterior: x.eb, questoesAtual: x.qa }
    const antes = x.eb >= L.errosRecorrente
    const agora = x.ea >= L.errosRecorrente
    if (antes && agora) out.persistem.push(r)
    else if (agora) out.novos.push(r)
    else if (antes && x.qa >= L.minPorAssunto && x.aca / x.qa >= meta) out.superados.push(r)
  }
  const porErros = (a: ErroRecorrente, b: ErroRecorrente) => b.errosAtual - a.errosAtual || b.errosAnterior - a.errosAnterior
  out.persistem.sort(porErros)
  out.novos.sort(porErros)
  out.superados.sort((a, b) => b.errosAnterior - a.errosAnterior)
  return out
}

// ------------------------------------------------------------ 9. ganho estimado de pontos

export interface GanhoDePontos {
  /** Nota do cenário intermediário no início do período e hoje (null sem dados). */
  antes: number | null
  agora: number | null
  variacao: number | null
  /** Questões em que a projeção de hoje se apoia. */
  resolvidas: number
  provisorio: boolean
  /** Sem estrutura de prova ou sem questões. */
  semDados: boolean
}

/**
 * Compara a nota projetada (cenário intermediário) com e sem as questões do período. Nos dois lados o acerto vem
 * de todo o Log até a data, para a comparação valer. É uma estimativa, não um resultado.
 */
export function ganhoEstimadoDePontos(e: EstadoApp, hoje: string, dias: number): GanhoDePontos {
  const { atual } = janelasDe(hoje, dias)
  const base = (ate: string): EstadoApp => ({
    ...e,
    log: e.log.filter((l) => l.data <= ate),
    historicoBase: undefined,
    notaSimulada: { ...REGRAS_PADRAO, ...(e.notaSimulada ?? {}), blocos: { ...(e.notaSimulada?.blocos ?? REGRAS_PADRAO.blocos) }, acertoDe: 'tudo' },
  })
  const nota = (ate: string) => {
    const p = projetarNota(base(ate), ate)
    return p ? { nota: p.cenarios.find((c) => c.id === 'intermediario')?.nota ?? null, resolvidas: p.resolvidas, provisoria: p.provisoria } : null
  }
  const antes = nota(somarDias(atual.de, -1))
  const agora = nota(hoje)
  const a = antes?.nota ?? null
  const b = agora?.nota ?? null
  return {
    antes: a,
    agora: b,
    variacao: a !== null && b !== null ? b - a : null,
    resolvidas: agora?.resolvidas ?? 0,
    provisorio: !agora || agora.provisoria || !antes || antes.provisoria,
    semDados: b === null,
  }
}

// ------------------------------------------------------------ 10. evolução por banca (simulados)

export interface EvolucaoBanca {
  banca: string
  simulados: number
  questoes: number
  /** Acerto de cada simulado, do mais antigo ao mais novo. */
  serie: { data: string; nome: string; pct: number; questoes: number }[]
  /** Último − anterior (pontos de 0 a 1); null com um só simulado. */
  variacao: number | null
}

const pctSimulado = (s: Simulado) => {
  const q = s.linhas.reduce((x, l) => x + l.questoes, 0)
  return { q, pct: q > 0 ? s.linhas.reduce((x, l) => x + l.certas, 0) / q : null }
}

/**
 * Evolução por banca dos simulados (que têm banca). Simulados sem banca informada ficam de fora; as questões do Log
 * com banca informada têm a sua própria comparação (evolucaoPorBancaDoLog).
 */
export function evolucaoPorBanca(simulados: Simulado[]): EvolucaoBanca[] {
  const g = new Map<string, EvolucaoBanca['serie']>()
  for (const s of simulados) {
    const banca = s.banca.trim()
    const { q, pct } = pctSimulado(s)
    if (!banca || pct === null) continue
    g.set(banca, [...(g.get(banca) ?? []), { data: s.data, nome: s.nome, pct, questoes: q }])
  }
  return [...g.entries()]
    .map(([banca, ser]) => {
      const serie = ser.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
      return {
        banca,
        simulados: serie.length,
        questoes: serie.reduce((x, s) => x + s.questoes, 0),
        serie,
        variacao: serie.length >= 2 ? serie[serie.length - 1].pct - serie[serie.length - 2].pct : null,
      }
    })
    .sort((a, b) => b.simulados - a.simulados || a.banca.localeCompare(b.banca))
}

// ------------------------------------------------------------ 10b. evolução por banca (Log)

export interface EvolucaoBancaLog {
  banca: string
  /** Acerto nas questões da banca, no período atual e no anterior (mesma regra de amostra das outras comparações). */
  comparacao: Comparacao
  /** Questões da banca no Log, em qualquer período. */
  total: number
}

/**
 * Evolução por banca com as questões do Log em que a banca foi informada (campo opcional de Registrar). Linhas sem banca
 * não entram em nenhuma banca: o app não supõe a banca de registros antigos.
 */
export function evolucaoPorBancaDoLog(e: Pick<EstadoApp, 'log'>, hoje: string, dias: number): { bancas: EvolucaoBancaLog[]; semBanca: number } {
  const { atual, anterior } = janelasDe(hoje, dias)
  const por = new Map<string, { nome: string; ls: LogQuestao[] }>()
  let semBanca = 0
  for (const l of e.log) {
    const nome = (l.banca ?? '').trim()
    if (!nome) {
      semBanca += l.resolvidas
      continue
    }
    const k = norm(nome)
    const g = por.get(k) ?? { nome, ls: [] }
    g.ls.push(l)
    por.set(k, g)
  }
  const med = (ls: LogQuestao[]): Medida => ({ valor: pctDe(soma(ls, (l) => l.acertos), soma(ls, (l) => l.resolvidas)), n: soma(ls, (l) => l.resolvidas) })
  const bancas = [...por.values()]
    .map((g) => ({ banca: g.nome, comparacao: comparar(med(naJanela(g.ls, atual)), med(naJanela(g.ls, anterior)), L.minQuestoes), total: soma(g.ls, (l) => l.resolvidas) }))
    .sort((a, b) => b.total - a.total || a.banca.localeCompare(b.banca))
  return { bancas, semBanca }
}

// ------------------------------------------------------------ 11. cobertura do edital

export interface CoberturaEvolucao {
  totalItens: number
  /** Itens com pelo menos uma questão no Log (pela equivalência Tec × edital), no início do período e hoje. */
  comQuestoesAntes: number
  comQuestoesAgora: number
  /** Itens com domínio confiável na meta: estudado não é aprendido. */
  aprendidos: number
  /** Questões do Log em tópicos sem item no edital: a cobertura é só um piso. */
  questoesSemItem: number
}

export function coberturaDoEdital(e: EstadoApp, hoje: string, dias: number): CoberturaEvolucao {
  const { atual } = janelasDe(hoje, dias)
  const resolver = resolvedorDeEquivalencias(e)
  const primeira = new Map<number, string>()
  let semItem = 0
  for (const l of e.log) {
    if (l.resolvidas <= 0) continue
    const item = l.topico.trim() ? resolver(l.materiaId, l.topico).item : null
    if (!item) {
      semItem += l.resolvidas
      continue
    }
    const p = primeira.get(item.n)
    if (!p || l.data < p) primeira.set(item.n, l.data)
  }
  const corte = somarDias(atual.de, -1)
  const meta = e.parametros.metaAcerto
  const assuntos = [...assuntosDoEstado(e, hoje).values()].flatMap((d) => d.assuntos)
  return {
    totalItens: e.editalItens.length,
    comQuestoesAntes: [...primeira.values()].filter((d) => d <= corte).length,
    comQuestoesAgora: primeira.size,
    aprendidos: assuntos.filter((a) => ehAprendido(a, meta)).length,
    questoesSemItem: semItem,
  }
}

// ------------------------------------------------------------ conjunto

export interface Indicadores {
  dias: number
  atual: Janela
  anterior: Janela
  acerto: AcertoPeriodo
  inRef: InéditasRefeitas
  tempo: TempoPorQuestao
  produtividade: ReturnType<typeof produtividadePorHora>
  assuntos: EvolucaoDosAssuntos
  retencao: Retencao
  revisoes: EfetividadeRevisoes
  erros: EvolucaoErrosRecorrentes
  pontos: GanhoDePontos
  bancas: EvolucaoBanca[]
  bancasLog: ReturnType<typeof evolucaoPorBancaDoLog>
  cobertura: CoberturaEvolucao
}

export function indicadoresDeEvolucao(e: EstadoApp, hoje: string, dias: number): Indicadores {
  const { atual, anterior } = janelasDe(hoje, dias)
  return {
    dias,
    atual,
    anterior,
    acerto: acertoPorPeriodo(e.log, hoje, dias),
    inRef: ineditasERefeitas(e.log, hoje, dias),
    tempo: tempoPorQuestao(e, hoje, dias),
    produtividade: produtividadePorHora(e, hoje, dias),
    assuntos: evolucaoPorAssunto(e, hoje, dias),
    retencao: retencao(e, hoje, dias),
    revisoes: efetividadeDasRevisoes(e, hoje, dias),
    erros: evolucaoDosErrosRecorrentes(e, hoje, dias),
    pontos: ganhoEstimadoDePontos(e, hoje, dias),
    bancas: evolucaoPorBanca(e.simulados ?? []),
    bancasLog: evolucaoPorBancaDoLog(e, hoje, dias),
    cobertura: coberturaDoEdital(e, hoje, dias),
  }
}
