// Universos estatísticos independentes (U1, U2, U3) e modelos de previsão A/B/C. Versão 1.
//   U1 composição (questões por matéria): NUNCA muda por causa de U2/U3. Continua em fonteDpq/provas/edital (ver dpqArvores.ts).
//   U2 perfil histórico de assuntos: distribuição dos tópicos DENTRO da matéria (alvo e similares escolhidos).
//   U3 tendência da banca: mudança das taxas dos tópicos dentro da matéria (só a banca do concurso).
// Tudo local, determinístico e desligado por padrão: sem `fontes.universos.ativo` nada muda (modo anterior preservado).
import { alvoDoPlano } from '../dpqProvas'
import { idadeEmAnos, norm } from '../provasAnteriores'
import type { EstadoApp } from '../tipos'
import { incidenciaDasFontes, PARAMETROS_FONTES, type IncidenciaDoItem, type ResultadoDasFontes } from './incidencia'
import { instantaneosEfetivos } from './serie'
import type { EstadoFontes, SerieEstatistica } from './tipos'

export const VERSAO_UNIVERSOS = 'universos-v1'
export type ModeloPrevisao = 'A' | 'B' | 'C'

/** Parâmetros iniciais, NÃO validados empiricamente. Cada um é editável na configuração e fica registrado na explicação. */
export const PARAMETROS_UNIVERSOS = {
  /** Limite da força de transferência da tendência (não é percentual de acerto). */
  alfaMax: 0.5,
  /** Questões mapeadas mínimas por matéria e janela para a tendência valer. */
  amostraMinima: 30,
  /** Períodos independentes mínimos (somando as duas janelas) para a tendência valer. */
  periodosMinimos: 2,
  /** Credibilidade máxima da amostra recente do próprio alvo e o tamanho (em questões) que dá metade dela. */
  credMax: 0.3,
  credK: 60,
} as const

/** Categorias de similaridade da fonte com o concurso-alvo. Pesos iniciais ilustrativos; a pessoa confirma a categoria. */
export const CATEGORIAS_SIMILARIDADE = [
  { id: 'mesmo-grupo-igual', peso: 1, rotulo: 'Mesmo órgão/grupo, cargo ou área igual, mesma banca' },
  { id: 'mesmo-grupo-similar', peso: 0.9, rotulo: 'Órgão do mesmo grupo, cargo ou área similar, mesma banca' },
  { id: 'comparavel', peso: 0.8, rotulo: 'Outro órgão comparável, cargo ou área similar, mesma banca' },
  { id: 'outros-igual', peso: 0.6, rotulo: 'Outros órgãos, mesma banca, cargo ou área comparável' },
  { id: 'outros-parcial', peso: 0.3, rotulo: 'Outros órgãos, mesma banca, cargo ou área parcialmente semelhante' },
  { id: 'incompativel', peso: 0, rotulo: 'Cargo incompatível ou outra banca (não elegível para U3)' },
] as const
export type CategoriaSimilaridade = (typeof CATEGORIAS_SIMILARIDADE)[number]['id']
export const pesoDaCategoria = (c: CategoriaSimilaridade) => CATEGORIAS_SIMILARIDADE.find((x) => x.id === c)?.peso ?? 0

export interface ConfigUniversos {
  versao: typeof VERSAO_UNIVERSOS
  /** Interruptor do novo cálculo. false = tudo como era antes. */
  ativo: boolean
  modelo: ModeloPrevisao
  /** Séries que alimentam U2 e U3. Uma série pode estar nas duas (uma observação nunca entra duas vezes na MESMA conta). */
  u2SerieIds: string[]
  u3SerieIds: string[]
  similaridade: CategoriaSimilaridade
  alfaMax: number
  credMax: number
  amostraMinima: number
  alteradoEm: string
  /** Estado de antes da última mudança, para desfazer: nada se perde. null = o modo anterior (sem universos). */
  anterior?: { universos: Omit<ConfigUniversos, 'anterior'> | null; efetiva: EstadoFontes['efetiva'] | null } | null
}

export const configPadrao = (hoje: string): ConfigUniversos => ({ versao: VERSAO_UNIVERSOS, ativo: false, modelo: 'A', u2SerieIds: [], u3SerieIds: [], similaridade: 'outros-igual', alfaMax: PARAMETROS_UNIVERSOS.alfaMax, credMax: PARAMETROS_UNIVERSOS.credMax, amostraMinima: PARAMETROS_UNIVERSOS.amostraMinima, alteradoEm: hoje, anterior: null })

// ---------------------------------------------------------------- elegibilidade das séries

export interface ElegibilidadeDoUniverso {
  /** Séries aceitas neste universo. */
  series: string[]
  /** Por que as outras ficaram de fora (ou o que falta). */
  motivos: { serieId: string | null; motivo: string }[]
}

const eleSerie = (s: SerieEstatistica, u: 'U2' | 'U3', bancaAlvo: string | null): string | null => {
  const f = s.filtros
  if (f.amostragem === 'cortada') return 'Amostra cortada (por desempenho ou seleção): não mede a banca.'
  if (f.anuladas === 'excluidas') return 'Tem anuladas removidas: elas contam na incidência da banca. Refaça o filtro incluindo-as.'
  if (u === 'U3') {
    if (!bancaAlvo) return 'A banca do seu concurso ainda não foi informada: a tendência da banca fica pendente.'
    if (f.bancas.length === 0) return 'A série não diz a banca: não dá para saber se é a banca do seu concurso.'
    if (f.bancas.some((b) => norm(b) !== norm(bancaAlvo))) return `Outra banca na série (${f.bancas.join(', ')}): não representa a tendência da banca do seu concurso.`
  }
  return null
}

/** Quais das séries escolhidas podem alimentar cada universo. Filtros rígidos antes de qualquer peso. */
export function elegibilidadeDosUniversos(e: Pick<EstadoApp, 'provas' | 'criterioProvas' | 'provasAnteriores' | 'editalItens'>, f: EstadoFontes | undefined, cfg: Pick<ConfigUniversos, 'u2SerieIds' | 'u3SerieIds'>, hoje: string): { u2: ElegibilidadeDoUniverso; u3: ElegibilidadeDoUniverso; bancaAlvo: string | null } {
  const banca = alvoDoPlano(e, hoje).banca?.trim() || null
  const por = (ids: string[], u: 'U2' | 'U3'): ElegibilidadeDoUniverso => {
    const r: ElegibilidadeDoUniverso = { series: [], motivos: [] }
    if (!ids.length) r.motivos.push({ serieId: null, motivo: u === 'U2' ? 'Nenhuma série escolhida para o perfil histórico de assuntos.' : 'Nenhuma série escolhida para a tendência da banca.' })
    for (const id of ids) {
      const s = f?.series.find((x) => x.id === id)
      if (!s) { r.motivos.push({ serieId: id, motivo: 'Série não encontrada.' }); continue }
      const m = eleSerie(s, u, banca)
      if (m) r.motivos.push({ serieId: id, motivo: `${s.rotulo}: ${m}` })
      else r.series.push(id)
    }
    return r
  }
  return { u2: por(cfg.u2SerieIds, 'U2'), u3: por(cfg.u3SerieIds, 'U3'), bancaAlvo: banca }
}

// ---------------------------------------------------------------- núcleo matemático (puro)

export interface EntradaItem {
  n: number
  /** U2 histórico (períodos antes da janela recente) e recente do próprio alvo; null = sem dado (nunca zero inventado). */
  T: number | null
  Trec: number | null
  /** Distribuição geral de U2 (todos os períodos, com recência). */
  A: number | null
  /** U3 na referência histórica e na janela recente. */
  B0: number | null
  B1: number | null
}
export interface EntradaMateria {
  itens: EntradaItem[]
  /** Questões mapeadas de U3 em cada janela, períodos de U3 e questões mapeadas recentes de U2 (denominadores). */
  QB0: number
  QB1: number
  periodosB: number
  QRecU2: number
}
export interface ParametrosModelo { alfaMax: number; fatorSimilaridade: number; amostraMinima: number; periodosMinimos: number; credMax: number; credK: number }
export type EstadoDoItem = 'medida' | 'provisoria' | 'sem-dados'
export interface PrevisaoDoItem {
  n: number
  A: number | null
  B: number | null
  C: number | null
  /** Modelo realmente usado para este item e se foi por falta do pedido. */
  usado: ModeloPrevisao | null
  fallback: boolean
  estado: EstadoDoItem
  taxa: number | null
  T: number | null
  B0: number | null
  B1: number | null
  deltaB: number | null
  /** Antes e depois da normalização do híbrido (para mostrar a alteração). */
  vAntes: number | null
  nota: string
}
export interface PrevisaoDaMateria {
  alfa: number
  fatorEvidencia: number
  credibilidade: number
  /** Soma dos candidatos antes de normalizar. */
  somaAntes: number | null
  motivoSemTendencia: string | null
  porItem: Map<number, PrevisaoDoItem>
}

const soma = (v: number[]) => v.reduce((s, x) => s + x, 0)
/** Normaliza para somar 1; null se a soma não for positiva (nada de inventar normalização). */
function normalizar(v: Map<number, number>): Map<number, number> | null {
  const s = soma([...v.values()])
  if (!(s > 0)) return null
  return new Map([...v].map(([k, x]) => [k, x / s]))
}

/** Fórmulas da seção 9: A = alvo histórico; B = banca recente; C = max(0, T + α·(B1 − B0)), normalizado, com credibilidade limitada da amostra recente do alvo. */
export function preverMateria(ent: EntradaMateria, par: ParametrosModelo, pedido: ModeloPrevisao): PrevisaoDaMateria {
  const itens = ent.itens
  const comparavel = ent.QB0 >= par.amostraMinima && ent.QB1 >= par.amostraMinima && ent.periodosB >= par.periodosMinimos
  const temB = itens.some((i) => i.B0 !== null) && itens.some((i) => i.B1 !== null)
  let motivo: string | null = null
  if (!temB) motivo = 'Sem tendência da banca nesta matéria (faltam dados nas duas janelas).'
  else if (!comparavel) motivo = `Amostra insuficiente da banca nesta matéria (mínimo ${par.amostraMinima} questões em cada janela e ${par.periodosMinimos} períodos).`
  const fatorEvid = comparavel && temB ? Math.min(1, ent.QB0 / (2 * par.amostraMinima), ent.QB1 / (2 * par.amostraMinima)) : 0
  const alfa = Math.max(0, Math.min(1, par.alfaMax)) * Math.max(0, Math.min(1, par.fatorSimilaridade)) * fatorEvid

  // A: distribuição do alvo já vem por item. B: distribuição recente da banca (normalizada nos itens com dado).
  const bMap = new Map(itens.filter((i) => i.B1 !== null).map((i) => [i.n, i.B1 as number]))
  const bNorm = comparavel ? normalizar(bMap) : null
  const aMap = new Map(itens.filter((i) => i.A !== null).map((i) => [i.n, i.A as number]))
  const aNorm = normalizar(aMap)

  // C: só itens com histórico T. Item novo sem histórico mapeado não ganha taxa inventada.
  const base = itens.filter((i) => i.T !== null)
  let cNorm: Map<number, number> | null = null
  let vAntes = new Map<number, number>()
  let somaAntes: number | null = null
  let cred = 0
  if (base.length && fatorEvid > 0) {
    // T precisa estar numa base comparável: renormaliza só os itens com histórico para somar 1 antes de aplicar a mudança.
    const tN = normalizar(new Map(base.map((i) => [i.n, i.T as number])))
    if (tN) {
      for (const i of base) vAntes.set(i.n, Math.max(0, (tN.get(i.n) ?? 0) + alfa * ((i.B1 ?? 0) - (i.B0 ?? 0))))
      somaAntes = soma([...vAntes.values()])
      cNorm = normalizar(vAntes)
      // amostra recente do próprio alvo (janela que NÃO entrou em T): mistura convexa com credibilidade limitada
      const trN = normalizar(new Map(itens.filter((i) => i.Trec !== null && i.T !== null).map((i) => [i.n, i.Trec as number])))
      if (cNorm && trN && ent.QRecU2 > 0) {
        cred = Math.min(1, Math.max(0, par.credMax)) * (ent.QRecU2 / (ent.QRecU2 + par.credK))
        cNorm = new Map([...cNorm].map(([n, c]) => [n, (1 - cred) * c + cred * (trN.get(n) ?? 0)]))
      }
    }
  }

  const porItem = new Map<number, PrevisaoDoItem>()
  for (const i of itens) {
    const A = aNorm?.get(i.n) ?? null
    const B = bNorm?.get(i.n) ?? null
    const C = cNorm?.get(i.n) ?? null
    let usado: ModeloPrevisao | null = null
    let fallback = false
    let estado: EstadoDoItem = 'sem-dados'
    let taxa: number | null = null
    let nota = ''
    const pegaA = () => { if (A !== null) { usado = 'A'; taxa = A; estado = 'medida' } }
    const pegaB = () => { if (B !== null) { usado = 'B'; taxa = B; estado = 'provisoria'; nota = 'Transferência provisória da banca recente: não é incidência medida no alvo.' } }
    if (pedido === 'A') { pegaA(); if (usado === null) { pegaB(); fallback = usado !== null } }
    else if (pedido === 'B') {
      if (B !== null) { usado = 'B'; taxa = B; estado = 'medida'; nota = 'Distribuição recente da banca (não histórico do alvo).' }
      else { pegaA(); fallback = usado !== null; if (fallback) nota = 'Sem dado recente da banca: usei o histórico do alvo, sem ajuste.' }
    } else {
      if (C !== null) { usado = 'C'; taxa = C; estado = 'medida' }
      else { pegaA(); fallback = usado !== null; if (fallback) nota = motivo ? `Sem ajuste da banca: ${motivo}` : 'Item sem histórico comparável: usei o histórico do alvo.'; if (usado === null) { pegaB(); fallback = usado !== null } }
    }
    porItem.set(i.n, { n: i.n, A, B, C, usado, fallback, estado, taxa, T: i.T, B0: i.B0, B1: i.B1, deltaB: i.B0 !== null && i.B1 !== null ? i.B1 - i.B0 : null, vAntes: vAntes.get(i.n) ?? null, nota })
  }
  return { alfa, fatorEvidencia: fatorEvid, credibilidade: cred, somaAntes, motivoSemTendencia: motivo, porItem }
}

// ---------------------------------------------------------------- do estado para a previsão

export interface PrevisaoUniversos {
  versao: string
  modelo: ModeloPrevisao
  porItem: Map<number, PrevisaoDoItem & { materiaId: string }>
  porMateria: Map<string, PrevisaoDaMateria>
  elegibilidade: ReturnType<typeof elegibilidadeDosUniversos>
  u2: ResultadoDasFontes
  u3: ResultadoDasFontes
  /** Séries usadas ao mesmo tempo em U2 e U3: servem às duas finalidades, mas é uma comparação, nunca uma soma. */
  seriesCompartilhadas: string[]
  pendencias: string[]
}

const vazioFontes = (r: ResultadoDasFontes): ResultadoDasFontes => ({ ...r, porItem: new Map(), instantaneos: [], descartados: [], temEvidencia: false, semDadosElegiveis: true, avisos: [] })
const janela = (p: { periodo: string }, hoje: string) => ((idadeEmAnos(p.periodo.split(' a ')[1], hoje) ?? 0) <= PARAMETROS_FONTES.janelaRecenteAnos ? 'recente' : 'antiga')

/** Denominadores por janela (questões mapeadas da matéria) a partir dos pontos de qualquer item dela. */
function denominadores(itens: IncidenciaDoItem[], hoje: string) {
  const ref = itens.find((i) => i.pontos.length) ?? null
  let antigo = 0
  let recente = 0
  const periodos = new Set<string>()
  for (const i of itens) for (const p of i.pontos) periodos.add(p.instantaneoId)
  if (ref) for (const p of ref.pontos) { if (janela(p, hoje) === 'recente') recente += p.Q; else antigo += p.Q }
  return { antigo, recente, periodos: periodos.size }
}

export function previsaoDosUniversos(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias' | 'criterioProvas' | 'provas' | 'provasAnteriores'> & { fontes?: EstadoFontes }, hoje: string, cfg: ConfigUniversos | undefined = e.fontes?.universos): PrevisaoUniversos | null {
  const f = e.fontes
  if (!f || !cfg) return null
  const ele = elegibilidadeDosUniversos(e, f, cfg, hoje)
  const roda = (ids: string[]) => (ids.length ? incidenciaDasFontes(e, hoje, ids) : null)
  const base = incidenciaDasFontes(e, hoje, ['__nenhuma__'])
  const u2 = roda(ele.u2.series) ?? vazioFontes(base)
  const u3 = roda(ele.u3.series) ?? vazioFontes(base)
  const par = { amostraMinima: cfg.amostraMinima, periodosMinimos: PARAMETROS_UNIVERSOS.periodosMinimos, credK: PARAMETROS_UNIVERSOS.credK, credMax: cfg.credMax, alfaMax: cfg.alfaMax, fatorSimilaridade: pesoDaCategoria(cfg.similaridade) }
  const porMateria = new Map<string, PrevisaoDaMateria>()
  const porItem: PrevisaoUniversos['porItem'] = new Map()
  const ids = new Set(e.editalItens.map((i) => i.materiaId))
  for (const mid of ids) {
    const ns = e.editalItens.filter((i) => i.materiaId === mid).map((i) => i.n)
    const d2 = ns.map((n) => u2.porItem.get(n)).filter((x): x is IncidenciaDoItem => !!x)
    const d3 = ns.map((n) => u3.porItem.get(n)).filter((x): x is IncidenciaDoItem => !!x)
    const den3 = denominadores(d3, hoje)
    const den2 = denominadores(d2, hoje)
    const ent: EntradaMateria = {
      itens: ns.map((n) => { const a = u2.porItem.get(n); const b = u3.porItem.get(n); return { n, T: a?.taxaHistorica ?? null, Trec: a?.taxaRecente ?? null, A: a?.taxa ?? null, B0: b?.taxaHistorica ?? null, B1: b?.taxaRecente ?? null } }),
      QB0: den3.antigo, QB1: den3.recente, periodosB: den3.periodos, QRecU2: den2.recente,
    }
    const r = preverMateria(ent, par, cfg.modelo)
    porMateria.set(mid, r)
    for (const [n, v] of r.porItem) porItem.set(n, { ...v, materiaId: mid })
  }
  const compart = cfg.u2SerieIds.filter((s) => cfg.u3SerieIds.includes(s))
  const pendencias: string[] = []
  for (const m of [...ele.u2.motivos, ...ele.u3.motivos]) pendencias.push(m.motivo)
  // F1: fonte descartada por duplicidade ou possível sobreposição aparece aqui, dita em palavras (o registro continua guardado)
  for (const d of instantaneosEfetivos(f, hoje, []).descartados) if (/^(Duplicata comprovada|Possível sobreposição)/.test(d.motivo)) pendencias.push(`Fonte descartada: ${d.instantaneo.periodoInicio}–${d.instantaneo.periodoFim}. ${d.motivo}`)
  if (ele.u3.series.length && ![...porMateria.values()].some((m) => m.alfa > 0)) pendencias.push('Nenhuma matéria tem amostra recente e histórica suficiente da banca: a tendência não ajusta nada.')
  if (compart.length) pendencias.push('Há série usada nos dois universos: ela serve às duas finalidades, mas a comparação entre janelas dela mesma não prova tendência da banca.')
  return { versao: VERSAO_UNIVERSOS, modelo: cfg.modelo, porItem, porMateria, elegibilidade: ele, u2, u3, seriesCompartilhadas: compart, pendencias }
}

/** Questões esperadas do assunto = questões da matéria (U1) × taxa condicional escolhida. Soma = questões da matéria (itens com taxa medida). */
export const questoesEsperadas = (questoesDaMateria: number, taxa: number | null) => (taxa === null ? null : questoesDaMateria * taxa)

// ---------------------------------------------------------------- gravar e desfazer (nada se perde)

type CampoConfig = Omit<ConfigUniversos, 'anterior' | 'alteradoEm' | 'versao'>

/** Grava a configuração guardando o estado anterior para desfazer. Ligar o novo cálculo coloca a fonte efetiva em árvores (com o estado anterior guardado). */
export function gravarUniversos(f: EstadoFontes, nova: CampoConfig, hoje: string): EstadoFontes {
  const { anterior: _a, ...atual } = f.universos ?? ({} as ConfigUniversos)
  void _a
  const anterior = { universos: f.universos ? (atual as Omit<ConfigUniversos, 'anterior'>) : null, efetiva: f.efetiva ?? null }
  const cfg: ConfigUniversos = { ...nova, versao: VERSAO_UNIVERSOS, alteradoEm: hoje, anterior }
  const efetiva = nova.ativo && f.efetiva?.modo !== 'arvores' ? { modo: 'arvores' as const, serieIds: [], desde: hoje } : f.efetiva
  return { ...f, universos: cfg, efetiva }
}

/** Volta ao que era antes da última mudança (inclusive "sem universos"). */
export function desfazerUniversos(f: EstadoFontes): EstadoFontes {
  const ant = f.universos?.anterior
  if (!f.universos || ant === undefined || ant === null) return f
  const { efetiva, ...resto } = f
  const voltou: EstadoFontes = { ...resto, ...(ant.efetiva ? { efetiva: ant.efetiva } : {}) }
  if (ant.universos) return { ...voltou, universos: { ...ant.universos, anterior: null } }
  const { universos: _u, ...semUniversos } = voltou as EstadoFontes & { universos?: unknown }
  void _u; void efetiva
  return semUniversos as EstadoFontes
}

/** Novo cálculo ligado, mas sem nenhuma taxa medida (séries ausentes, inelegíveis ou sem edital ligado): não vale. Nunca apaga a incidência que existe. */
export function universosSemEvidencia(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias' | 'criterioProvas' | 'provas' | 'provasAnteriores'> & { fontes?: EstadoFontes }, hoje: string): boolean {
  if (!e.fontes?.universos?.ativo) return false
  const pv = previsaoDosUniversos(e, hoje)
  return !pv || ![...pv.porItem.values()].some((v) => v.estado === 'medida')
}
