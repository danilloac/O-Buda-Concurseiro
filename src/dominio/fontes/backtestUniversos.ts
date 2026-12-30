// Backtest temporal (walk-forward) dos modelos A, B e C. Puro e determinístico; não toca no estado do app.
// Regras: para cada ano de teste só entram períodos que TERMINAM antes dele; período que atravessa o ano de teste (árvore agregada
// que o contém) é excluído e contado; o gabarito/classificação do ano de teste nunca entra na previsão; os três modelos usam os
// mesmos casos e a mesma DPQ (aqui só se mede a distribuição dos assuntos dentro da matéria).
import type { EstadoApp } from '../tipos'
import { classificarInstantaneo } from './escopo'
import { instantaneosEfetivos } from './serie'
import type { EstadoFontes } from './tipos'
import { elegibilidadeDosUniversos, preverMateria, PARAMETROS_UNIVERSOS, type ConfigUniversos, type EntradaItem, type ModeloPrevisao, type ParametrosModelo } from './universos'

export interface PeriodoContagens { id: string; de: number; ate: number; contagens: Record<string, number> }
export interface DadosMateria { materia: string; topicos: string[]; u2: PeriodoContagens[]; u3: PeriodoContagens[] }
export interface ParametrosBacktest { meiaVidaAnos: number; janelaRecenteAnos: number; modelo: Omit<ParametrosModelo, 'alfaMax'> & { alfaMax: number }; minimoDeCasos: number }

export const PARAMETROS_BACKTEST: ParametrosBacktest = {
  meiaVidaAnos: 2,
  janelaRecenteAnos: 2,
  modelo: { alfaMax: PARAMETROS_UNIVERSOS.alfaMax, fatorSimilaridade: 0.6, amostraMinima: PARAMETROS_UNIVERSOS.amostraMinima, periodosMinimos: PARAMETROS_UNIVERSOS.periodosMinimos, credMax: PARAMETROS_UNIVERSOS.credMax, credK: PARAMETROS_UNIVERSOS.credK },
  minimoDeCasos: 8,
}

export interface CasoDoBacktest {
  materia: string
  ano: number
  /** Por modelo: null = sem estimativa (nunca zero). */
  erros: Record<ModeloPrevisao, { maePP: number; tvd: number } | null>
  alfa: number
}
export interface ResumoDoModelo { casosComEstimativa: number; semEstimativa: number; maePP: number | null; tvd: number | null }
export interface ResultadoBacktest {
  casos: CasoDoBacktest[]
  porModelo: Record<ModeloPrevisao, ResumoDoModelo>
  /** Mesmos casos para os três: só onde A, B e C têm estimativa. */
  comparaveis: { casos: number; A: ResumoDoModelo; B: ResumoDoModelo; C: ResumoDoModelo }
  periodosExcluidos: { id: string; motivo: string }[]
  veredito: 'inconclusivo' | 'diferenca-observada'
  texto: string
}

const MODELOS: ModeloPrevisao[] = ['A', 'B', 'C']
const total = (c: Record<string, number>, ts: string[]) => ts.reduce((s, t) => s + (c[t] ?? 0), 0)

function taxas(periodos: PeriodoContagens[], ts: string[], peso: (p: PeriodoContagens) => number): { taxa: Map<string, number>; Q: number } | null {
  let den = 0
  const num = new Map(ts.map((t) => [t, 0]))
  let Q = 0
  for (const p of periodos) {
    const q = total(p.contagens, ts)
    if (q <= 0) continue
    const w = peso(p)
    den += w * q
    Q += q
    for (const t of ts) num.set(t, (num.get(t) ?? 0) + w * (p.contagens[t] ?? 0))
  }
  return den > 0 ? { taxa: new Map(ts.map((t) => [t, (num.get(t) ?? 0) / den])), Q } : null
}

export function backtestUniversos(dados: DadosMateria[], par: ParametrosBacktest = PARAMETROS_BACKTEST, anosDeTeste?: number[]): ResultadoBacktest {
  const casos: CasoDoBacktest[] = []
  const excluidos: { id: string; motivo: string }[] = []
  for (const m of dados) {
    const anos = [...new Set(m.u2.filter((p) => p.de === p.ate).map((p) => p.ate))].sort((a, b) => a - b)
    for (const y of anos) {
      if (anosDeTeste && !anosDeTeste.includes(y)) continue
      const real = m.u2.find((p) => p.de === p.ate && p.ate === y)!
      const Qreal = total(real.contagens, m.topicos)
      if (Qreal <= 0) continue
      // períodos que atravessam o ano de teste ou o contêm não podem treinar: não dá para tirar a prova de dentro da árvore agregada
      for (const p of [...m.u2, ...m.u3]) if (p.id !== real.id && p.de <= y && p.ate >= y) excluidos.push({ id: p.id, motivo: `Período ${p.de}–${p.ate} contém o ano de teste ${y}: excluído do treino.` })
      const treina = (l: PeriodoContagens[]) => l.filter((p) => p.ate < y)
      const u2 = treina(m.u2)
      const u3 = treina(m.u3)
      const recente = (p: PeriodoContagens) => y - p.ate <= par.janelaRecenteAnos
      const A = taxas(u2, m.topicos, (p) => Math.pow(2, -(y - p.ate) / par.meiaVidaAnos))
      const T = taxas(u2.filter((p) => !recente(p)), m.topicos, () => 1)
      const Trec = taxas(u2.filter(recente), m.topicos, () => 1)
      const B0 = taxas(u3.filter((p) => !recente(p)), m.topicos, () => 1)
      const B1 = taxas(u3.filter(recente), m.topicos, () => 1)
      const itens: EntradaItem[] = m.topicos.map((t, i) => ({ n: i, A: A?.taxa.get(t) ?? null, T: T?.taxa.get(t) ?? null, Trec: Trec?.taxa.get(t) ?? null, B0: B0?.taxa.get(t) ?? null, B1: B1?.taxa.get(t) ?? null }))
      const prev = preverMateria({ itens, QB0: B0?.Q ?? 0, QB1: B1?.Q ?? 0, periodosB: u3.length, QRecU2: Trec?.Q ?? 0 }, par.modelo, 'C')
      const erros = { A: null, B: null, C: null } as CasoDoBacktest['erros']
      const verdade = m.topicos.map((t) => (real.contagens[t] ?? 0) / Qreal)
      for (const mod of MODELOS) {
        const est = m.topicos.map((_, i) => { const v = prev.porItem.get(i)!; return mod === 'A' ? v.A : mod === 'B' ? v.B : v.C })
        if (est.some((x) => x === null)) continue
        const d = est.map((x, i) => Math.abs((x as number) - verdade[i]))
        erros[mod] = { maePP: (100 * d.reduce((s, x) => s + x, 0)) / d.length, tvd: 0.5 * d.reduce((s, x) => s + x, 0) }
      }
      casos.push({ materia: m.materia, ano: y, erros, alfa: prev.alfa })
    }
  }
  const resumo = (l: CasoDoBacktest[], mod: ModeloPrevisao): ResumoDoModelo => {
    const ok = l.filter((c) => c.erros[mod])
    const media = (k: 'maePP' | 'tvd') => (ok.length ? ok.reduce((s, c) => s + (c.erros[mod]![k]), 0) / ok.length : null)
    return { casosComEstimativa: ok.length, semEstimativa: l.length - ok.length, maePP: media('maePP'), tvd: media('tvd') }
  }
  const comuns = casos.filter((c) => c.erros.A && c.erros.B && c.erros.C)
  const porModelo = { A: resumo(casos, 'A'), B: resumo(casos, 'B'), C: resumo(casos, 'C') }
  const veredito = comuns.length >= par.minimoDeCasos ? 'diferenca-observada' : 'inconclusivo'
  const texto = veredito === 'inconclusivo'
    ? `Inconclusivo / pendente de dados reais: só ${comuns.length} caso(s) com estimativa dos três modelos (mínimo ${par.minimoDeCasos}). Nenhum modelo é declarado melhor.`
    : 'Diferença observada nestes casos, sem garantia de desempenho futuro. Não há modelo declarado melhor globalmente: confirme em outras bancas, áreas e anos.'
  const vistos = new Set<string>()
  return { casos, porModelo, comparaveis: { casos: comuns.length, A: resumo(comuns, 'A'), B: resumo(comuns, 'B'), C: resumo(comuns, 'C') }, periodosExcluidos: excluidos.filter((x) => (vistos.has(x.id + x.motivo) ? false : (vistos.add(x.id + x.motivo), true))), veredito, texto }
}

/** Escolhe α (limite) numa grade usando SÓ os anos de calibração e mede nos anos de avaliação, sem reusar a avaliação para calibrar. */
export function calibrarAlfa(dados: DadosMateria[], grade: number[], anosCalibracao: number[], anosAvaliacao: number[], par: ParametrosBacktest = PARAMETROS_BACKTEST) {
  const sobreposto = anosCalibracao.some((a) => anosAvaliacao.includes(a))
  if (sobreposto) throw new Error('Calibração e avaliação não podem compartilhar anos.')
  let melhor: { alfaMax: number; tvd: number } | null = null
  for (const g of grade) {
    const r = backtestUniversos(dados, { ...par, modelo: { ...par.modelo, alfaMax: g } }, anosCalibracao)
    const t = r.porModelo.C.tvd
    if (t !== null && (melhor === null || t < melhor.tvd - 1e-12)) melhor = { alfaMax: g, tvd: t }
  }
  const usado = melhor?.alfaMax ?? par.modelo.alfaMax
  const avaliacao = backtestUniversos(dados, { ...par, modelo: { ...par.modelo, alfaMax: usado } }, anosAvaliacao)
  return { alfaMax: usado, calibrado: melhor !== null, tvdCalibracao: melhor?.tvd ?? null, avaliacao, pendencia: melhor === null ? 'Dados de calibração insuficientes: α mantido no valor provisório.' : null }
}

// ---------------------------------------------------------------- dados reais do app → backtest


/** Monta, por matéria, os períodos de U2 e U3 (contagens por assunto do edital) a partir das árvores já importadas e elegíveis. */
export function dadosDoEstado(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias' | 'criterioProvas' | 'provas' | 'provasAnteriores'> & { fontes?: EstadoFontes }, cfg: Pick<ConfigUniversos, 'u2SerieIds' | 'u3SerieIds'>, hoje: string): DadosMateria[] {
  const f = e.fontes
  if (!f) return []
  const ele = elegibilidadeDosUniversos(e, f, cfg, hoje)
  const periodos = (ids: string[]) => {
    if (!ids.length) return []
    return instantaneosEfetivos(f, hoje, ids).usados.map((i) => ({ i, c: classificarInstantaneo(e as never, f, i) }))
  }
  const u2 = periodos(ele.u2.series)
  const u3 = periodos(ele.u3.series)
  const out: DadosMateria[] = []
  for (const m of e.materias) {
    const itens = e.editalItens.filter((x) => x.materiaId === m.id)
    if (!itens.length) continue
    const conv = (l: typeof u2): PeriodoContagens[] => l.map(({ i, c }) => {
      const contagens: Record<string, number> = {}
      for (const p of c.parcelas) if (p.estado === 'mapeado' && p.itemN !== null && p.materiaPlanoId === m.id) contagens[String(p.itemN)] = (contagens[String(p.itemN)] ?? 0) + p.contagem
      return { id: i.id, de: Number(i.periodoInicio.slice(0, 4)), ate: Number(i.periodoFim.slice(0, 4)), contagens }
    }).filter((p) => Object.keys(p.contagens).length > 0)
    const a = conv(u2)
    if (a.length) out.push({ materia: m.nome, topicos: itens.map((x) => String(x.n)), u2: a, u3: conv(u3) })
  }
  return out
}
