// A tendência do plano inteiro: o critério em vigor, a base de provas, a tendência de cada assunto e o backtest.
// Telas e o motor (dominioAssunto) leem daqui; nada é gravado.

import { emprestimosValidos } from './emprestimos'
import { hojeISO } from './datas'
import { provasBancaDe, provasDoEstado } from './importacao'
import { itensNovos } from './itensNovos'
import {
  backtestComCache,
  baseDaTendencia,
  calcularTendencias,
  criterioEfetivo,
  incidenciaPrevista,
  serieDasProvas,
  VERSAO_TENDENCIA,
  type BaseDaTendencia,
  type CriterioEfetivo,
  type ResultadoDoBacktest,
  type TendenciaDoAssunto,
} from './tendencia'
import type { EstadoApp } from './tipos'

export interface TendenciaDoPlano {
  versao: string
  dataDeCorte: string
  efetivo: CriterioEfetivo
  base: BaseDaTendencia
  /** Tendência por nº do item do edital; vazio sem provas com total. */
  porItem: Map<number, TendenciaDoAssunto>
  backtest: ResultadoDoBacktest | null
  /** O ajuste de tendência está valendo (backtest validou ou foi ligado à mão). */
  ajusteAplicado: boolean
  novos: Set<number>
  /** Recortes que sustentam os números: provas na série e quantas ficaram de fora. */
  fontes: { naSerie: number; semTotal: number; fora: number; bancas: string[]; periodo: { de: string; ate: string } | null }
}

type Fonte = Pick<EstadoApp, 'provasAnteriores' | 'editalItens' | 'criterioProvas' | 'provas' | 'parametros' | 'central' | 'materias'>

const cache = new WeakMap<object, Map<string, TendenciaDoPlano>>()

export function tendenciaDoPlano(e: Fonte, hoje = hojeISO()): TendenciaDoPlano {
  const chaveObj = (e.provasAnteriores ?? e.editalItens) as object
  const chave = `${hoje}|${e.criterioProvas ? JSON.stringify(e.criterioProvas) : ''}|${e.editalItens.length}|${e.central?.versoes.length ?? 0}|${e.provas.length}`
  let porChave = cache.get(chaveObj)
  const guardado = porChave?.get(chave)
  if (guardado) return guardado
  const provas = provasDoEstado(e)
  const efetivo = criterioEfetivo(e.criterioProvas, provas, provasBancaDe(e), hoje)
  const criterio = efetivo.criterio
  const base = baseDaTendencia(provas, criterio, hoje)
  const itens = e.editalItens.map((i) => i.n)
  const serie = serieDasProvas(provas, criterio, hoje)
  const modo = criterio.tendencia ?? 'auto'
  const backtest = base.suficiente && modo !== 'desligado' ? backtestComCache(provas, criterio, itens, hoje) : null
  const ajusteAplicado = base.suficiente && (modo === 'ligado' || (modo === 'auto' && !!backtest?.validado))
  const porItem = serie.provas.length
    ? calcularTendencias(serie.provas, itens, { ref: hoje, meiaVidaAnos: criterio.meiaVidaAnos, recencia: criterio.recencia, ajuste: ajusteAplicado })
    : new Map<number, TendenciaDoAssunto>()
  const datas = serie.provas.filter((p) => p.datada).map((p) => p.data).sort()
  const r: TendenciaDoPlano = {
    versao: VERSAO_TENDENCIA,
    dataDeCorte: hoje,
    efetivo,
    base,
    porItem,
    backtest,
    ajusteAplicado,
    novos: itensNovos(e),
    fontes: {
      naSerie: serie.provas.length,
      semTotal: serie.semTotal,
      fora: serie.fora,
      bancas: [...new Set(serie.provas.map((p) => p.banca).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      periodo: datas.length ? { de: datas[0], ate: datas[datas.length - 1] } : null,
    },
  }
  if (!porChave) cache.set(chaveObj, (porChave = new Map()))
  porChave.set(chave, r)
  return r
}

export const ROTULO_TENDENCIA = { alta: 'em alta', estavel: 'estável', queda: 'em queda', inconclusiva: 'inconclusiva' } as const

const pct = (v: number, casas = 1) => `${(v * 100).toFixed(casas).replace('.', ',')}%`
const pp = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')} p.p.`

/** Frase curta para "Por que esta?": o que a tendência fez com a previsão, citando o recorte e a amostra. */
export function fraseDaTendencia(t: TendenciaDoAssunto | undefined, plano: Pick<TendenciaDoPlano, 'fontes' | 'ajusteAplicado'>, novo = false): string | null {
  if (novo) return 'Assunto novo no edital: sem prova que o cobrasse, a previsão é provisória (parte média da matéria) e vale um diagnóstico antes de qualquer conclusão.'
  if (!t || t.historica === null) return null
  if (t.semOcorrencia) return `Nunca apareceu nas ${plano.fontes.naSerie} provas analisadas; ausência medida, não garantia.`
  const recorte = `${t.provasRecentes} prova(s) recentes e ${t.provasAnteriores} anteriores${plano.fontes.bancas.length ? `, banca ${plano.fontes.bancas.join(' e ')}` : ''}`
  if (t.estado === 'inconclusiva') return `Tendência inconclusiva (${t.motivo}); a previsão usa a taxa ponderada de ${pct(t.ponderada ?? 0)}.`
  const sentido = t.estado === 'alta' ? 'subiu' : t.estado === 'queda' ? 'caiu' : 'ficou estável'
  const efeito = t.estado === 'estavel' ? '' : plano.ajusteAplicado ? ` A previsão ${t.estado === 'alta' ? 'subiu' : 'baixou'} cerca de ${Math.abs(Math.round((t.multiplicador - 1) * 100))}% por isso.` : ' O peso da recência já embute isso na previsão.'
  return `Tendência ${ROTULO_TENDENCIA[t.estado]}: a taxa ${sentido} de ${pct(t.anterior ?? 0)} para ${pct(t.recente ?? 0)} (${pp(t.deltaPP ?? 0)}), confiança ${t.confianca} (${recorte}).${efeito}`
}

/**
 * A incidência gravada nos itens ainda reflete o critério em vigor? Com a tendência por padrão, a recência muda com os
 * dias e a base de provas muda quando entra prova nova; esta conta só pede recálculo quando a parte de algum assunto na
 * matéria mudaria mais de meio ponto percentual (para não regravar o plano todo dia). Critério escolhido pela pessoa nunca é refeito aqui.
 */
export function incidenciaDesatualizada(e: Fonte, hoje = hojeISO()): boolean {
  if (!e.provasAnteriores?.length) return false
  const provas = e.provasAnteriores
  const ef = criterioEfetivo(e.criterioProvas, provas, provasBancaDe(e), hoje)
  if (ef.origem === 'escolhido') return false
  const itensDaMateria = new Map(e.editalItens.map((i) => [i.n, i.materiaId]))
  const prevista = incidenciaPrevista(provas, ef.criterio, hoje, { novos: itensNovos(e), itensDaMateria, emprestimos: emprestimosValidos(e) })
  if (!prevista.porItem.size) return false
  const somaGravada = new Map<string, number>()
  const somaNova = new Map<string, number>()
  for (const i of e.editalItens) {
    somaGravada.set(i.materiaId, (somaGravada.get(i.materiaId) ?? 0) + (i.incid ?? 0))
    somaNova.set(i.materiaId, (somaNova.get(i.materiaId) ?? 0) + (prevista.porItem.get(i.n) ?? 0))
  }
  for (const i of e.editalItens) {
    const a = somaGravada.get(i.materiaId) ? (i.incid ?? 0) / somaGravada.get(i.materiaId)! : 0
    const b = somaNova.get(i.materiaId) ? (prevista.porItem.get(i.n) ?? 0) / somaNova.get(i.materiaId)! : 0
    if (Math.abs(a - b) > 0.005) return true
  }
  return false
}
