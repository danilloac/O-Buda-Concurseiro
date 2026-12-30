// Incidência e tendência vindas das árvores do Tec. Distribuição CONDICIONAL ao conteúdo do edital ativo:
// q(a,t) = questões mapeadas ao assunto a no período t; Q(m,t) = questões mapeadas da matéria m no mesmo período (denominador).
// Fora do edital, pendente, sem classificação e agrupado não entram. Sem dado = desconhecido (nunca zero inventado).
import { criterioPadrao, idadeEmAnos } from '../provasAnteriores'
import type { EstadoApp } from '../tipos'
import { classificarInstantaneo, type Classificacao } from './escopo'
import { avisosDaSerie } from './avisos'
import { chaveDosFiltros, instantaneosEfetivos } from './serie'
import type { EstadoFontes, Instantaneo } from './tipos'
import { previsaoDosUniversos } from './universos'

export const VERSAO_INCIDENCIA_FONTES = 'incidencia-fontes-v1'
export const PARAMETROS_FONTES = { janelaRecenteAnos: 2, deltaMinimoPP: 0.5, amostraMinimaPorJanela: 20 } as const

export type TendenciaDaFonte = 'alta' | 'estavel' | 'queda' | 'inconclusiva' | 'indisponivel'

export interface PontoDaSerie {
  instantaneoId: string
  serieId: string
  periodo: string
  /** Contagem do assunto e denominador (mapeadas da matéria) no período. */
  q: number
  Q: number
  taxa: number | null
  parcial: boolean
}

export interface IncidenciaDoItem {
  n: number
  materiaId: string
  /** Soma das questões mapeadas ao item, sem peso. */
  observadas: number
  /** Taxa média ponderada pela recência: Σ(w·q) ÷ Σ(w·Q), entre 0 e 1. null = sem denominador. */
  taxa: number | null
  taxaHistorica: number | null
  taxaRecente: number | null
  deltaPP: number | null
  tendencia: TendenciaDaFonte
  pontos: PontoDaSerie[]
}

export interface ResultadoDasFontes {
  versao: string
  porItem: Map<number, IncidenciaDoItem>
  instantaneos: { id: string; rotulo: string; classificacao: Classificacao }[]
  descartados: { id: string; motivo: string }[]
  /** Existe pelo menos uma questão mapeada ao edital. Sem isso a fonte não é evidência. */
  temEvidencia: boolean
  semDadosElegiveis: boolean
  recencia: { ligada: boolean; meiaVidaAnos: number }
  /** Limites do que a evidência afirma (anuladas, corte, bancas misturadas, filtros diferentes). */
  avisos: string[]
}

const peso = (ligada: boolean, meiaVida: number, fim: string, hoje: string) => {
  if (!ligada) return 1
  const idade = idadeEmAnos(fim > hoje ? hoje : fim, hoje) ?? 0
  return Math.pow(2, -idade / meiaVida)
}

/** Fonte efetiva em uso: só a escolha 'arvores' alimenta o motor. 'provas' e 'comparar' deixam as provas como estão. */
export const usaArvores = (e: Pick<EstadoApp, 'fontes'>) => e.fontes?.efetiva?.modo === 'arvores'

export function incidenciaDasFontes(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias' | 'criterioProvas'> & { fontes?: EstadoFontes }, hoje: string, serieIds?: string[]): ResultadoDasFontes {
  const f = e.fontes
  const criterio = e.criterioProvas ?? criterioPadrao('')
  const recencia = { ligada: criterio.recencia, meiaVidaAnos: criterio.meiaVidaAnos || 2 }
  const vazio: ResultadoDasFontes = { versao: VERSAO_INCIDENCIA_FONTES, porItem: new Map(), instantaneos: [], descartados: [], temEvidencia: false, semDadosElegiveis: true, recencia, avisos: [] }
  if (!f) return vazio
  const { usados: todos, descartados } = instantaneosEfetivos(f, hoje, serieIds ?? f.efetiva?.serieIds)
  // Séries com filtros diferentes não são comparáveis no tempo (banca, cargo, escopo, corte, anuladas): não se misturam numa taxa só.
  // Fica o grupo com mais períodos (empate: o primeiro); os outros aparecem como descartados e a tela pede uma escolha.
  const chaveSerie = (id: string) => chaveDosFiltros(f.series.find((s) => s.id === id)!.filtros)
  const grupos = new Map<string, typeof todos>()
  for (const i of todos) grupos.set(chaveSerie(i.serieId), [...(grupos.get(chaveSerie(i.serieId)) ?? []), i])
  const melhor = [...grupos.values()].sort((a, b) => b.length - a.length)[0] ?? []
  const usados = melhor
  for (const i of todos) if (!melhor.includes(i)) descartados.push({ instantaneo: i, motivo: 'A série tem filtros diferentes das demais ativas: os anos só se comparam com o mesmo filtro. Escolha uma série.' })
  const avisos = [...new Set(usados.flatMap((i) => avisosDaSerie(f.series.find((s) => s.id === i.serieId)!)))]
  const rotulo = (i: Instantaneo) => `${f.series.find((s) => s.id === i.serieId)?.rotulo ?? i.serieId} (${i.periodoInicio.slice(0, 4)}${i.periodoFim.slice(0, 4) !== i.periodoInicio.slice(0, 4) ? `–${i.periodoFim.slice(0, 4)}` : ''})`
  const itens = new Map(e.editalItens.map((i) => [i.n, i.materiaId]))
  const acc = new Map<number, { pontos: PontoDaSerie[]; obs: number }>()
  const instantaneos: ResultadoDasFontes['instantaneos'] = []
  const pesosPorInst = new Map<string, number>()

  for (const i of usados) {
    const c = classificarInstantaneo(e, f, i)
    instantaneos.push({ id: i.id, rotulo: rotulo(i), classificacao: c })
    pesosPorInst.set(i.id, peso(recencia.ligada, recencia.meiaVidaAnos, i.periodoFim, hoje))
    const Qmat = new Map<string, number>()
    const qItem = new Map<number, number>()
    for (const p of c.parcelas) {
      if (p.estado !== 'mapeado' || p.itemN === null || !p.materiaPlanoId) continue
      Qmat.set(p.materiaPlanoId, (Qmat.get(p.materiaPlanoId) ?? 0) + p.contagem)
      qItem.set(p.itemN, (qItem.get(p.itemN) ?? 0) + p.contagem)
    }
    // todo item de matéria com denominador no período recebe um ponto (q = 0 quando nada foi mapeado a ele: zero condicional, não "desconhecido")
    for (const [n, materiaId] of itens) {
      const Q = Qmat.get(materiaId) ?? 0
      if (Q <= 0) continue
      const q = qItem.get(n) ?? 0
      const a = acc.get(n) ?? { pontos: [], obs: 0 }
      a.pontos.push({ instantaneoId: i.id, serieId: i.serieId, periodo: `${i.periodoInicio} a ${i.periodoFim}`, q, Q, taxa: q / Q, parcial: i.parcial })
      a.obs += q
      acc.set(n, a)
    }
  }

  const porItem = new Map<number, IncidenciaDoItem>()
  for (const [n, a] of acc) {
    const materiaId = itens.get(n)!
    let num = 0
    let den = 0
    for (const p of a.pontos) {
      const w = pesosPorInst.get(p.instantaneoId) ?? 1
      num += w * p.q
      den += w * p.Q
    }
    const idadeDe = (p: PontoDaSerie) => idadeEmAnos(p.periodo.split(' a ')[1], hoje) ?? 0
    const recentes = a.pontos.filter((p) => idadeDe(p) <= PARAMETROS_FONTES.janelaRecenteAnos)
    const antigos = a.pontos.filter((p) => idadeDe(p) > PARAMETROS_FONTES.janelaRecenteAnos)
    const soma = (l: PontoDaSerie[]) => ({ q: l.reduce((s, p) => s + p.q, 0), Q: l.reduce((s, p) => s + p.Q, 0) })
    const r = soma(recentes)
    const h = soma(antigos)
    let tendencia: TendenciaDaFonte = 'indisponivel'
    let deltaPP: number | null = null
    const taxaRecente = r.Q > 0 ? r.q / r.Q : null
    const taxaHistorica = h.Q > 0 ? h.q / h.Q : null
    if (a.pontos.length >= 2) {
      if (taxaRecente !== null && taxaHistorica !== null) {
        deltaPP = (taxaRecente - taxaHistorica) * 100
        tendencia = r.Q < PARAMETROS_FONTES.amostraMinimaPorJanela || h.Q < PARAMETROS_FONTES.amostraMinimaPorJanela ? 'inconclusiva' : deltaPP >= PARAMETROS_FONTES.deltaMinimoPP ? 'alta' : deltaPP <= -PARAMETROS_FONTES.deltaMinimoPP ? 'queda' : 'estavel'
      } else tendencia = 'inconclusiva'
    }
    porItem.set(n, { n, materiaId, observadas: a.obs, taxa: den > 0 ? num / den : null, taxaHistorica, taxaRecente, deltaPP, tendencia, pontos: a.pontos })
  }
  const temEvidencia = instantaneos.some((i) => !i.classificacao.semDadosElegiveis)
  return { versao: VERSAO_INCIDENCIA_FONTES, porItem, instantaneos, descartados: descartados.map((d) => ({ id: d.instantaneo.id, motivo: d.motivo })), temEvidencia, semDadosElegiveis: !temEvidencia, recencia, avisos }
}

/**
 * Aplica a fonte nos itens do edital (ItemEdital.incid/pct), no mesmo formato que as provas usam. incid = taxa × 100 (por 100 questões
 * mapeadas da matéria), a parte do item dentro da matéria é a taxa normalizada. Sem evidência elegível a incidência fica desconhecida
 * (nada da foto antiga volta). Matéria sem nenhum ponto fica como "sem dados".
 */
export function aplicarFontesNosItens<T extends Pick<EstadoApp, 'editalItens' | 'materias' | 'equivalencias' | 'criterioProvas'> & { fontes?: EstadoFontes }>(e: T, hoje: string): T {
  // Novo cálculo (U2/U3 e modelos A/B/C), só quando a pessoa ligou. Um só serviço de previsão: o resto do app lê estes itens.
  if (e.fontes?.universos?.ativo) {
    const pv = previsaoDosUniversos(e as never, hoje)
    if (pv) {
      return {
        ...e,
        editalItens: e.editalItens.map((i) => {
          const v = pv.porItem.get(i.n)
          // provisória (transferência da banca sem histórico do alvo) NÃO vira incidência medida
          if (!v || v.estado !== 'medida' || v.taxa === null) return { ...i, incid: undefined, pct: undefined }
          return { ...i, incid: Math.round(v.taxa * 10000) / 100, pct: v.taxa }
        }),
      }
    }
  }
  const r = incidenciaDasFontes(e, hoje)
  if (!r.temEvidencia) return { ...e, editalItens: e.editalItens.map((i) => (i.incid === undefined && i.pct === undefined ? i : { ...i, incid: undefined, pct: undefined })) }
  const somaMat = new Map<string, number>()
  for (const [, v] of r.porItem) somaMat.set(v.materiaId, (somaMat.get(v.materiaId) ?? 0) + (v.taxa ?? 0))
  return {
    ...e,
    editalItens: e.editalItens.map((i) => {
      const v = r.porItem.get(i.n)
      if (!v || v.taxa === null) return { ...i, incid: undefined, pct: undefined }
      const total = somaMat.get(i.materiaId) ?? 0
      return { ...i, incid: Math.round(v.taxa * 10000) / 100, pct: total > 0 ? v.taxa / total : undefined }
    }),
  }
}
