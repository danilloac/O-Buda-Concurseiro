// Previsão de tendência dos assuntos (prompt de correção, P0.3).
//
// A incidência futura de um assunto não é a frequência acumulada: um assunto que caiu muito há cinco anos e pouco nas
// provas recentes perde participação, e o inverso ganha. Tudo aqui é função pura, sem chamar IA e sem inventar dado.
//
// UMA só recência (para não contar duas vezes): os pesos do critério do plano (meia-vida, padrão 2 anos) dão a taxa
// ponderada, que já é a previsão. A tendência é medida à parte (janela recente × anterior, com suavização) e só
//  - explica a previsão (alta, estável, queda, inconclusiva, com força e confiança), e
//  - aplica um AJUSTE extra (limitado a ±25% e normalizado depois pela matéria) quando o backtest temporal mostra que
//    ele melhora a previsão ('auto') ou quando a pessoa o liga à mão.
//
// Normalização: a taxa de um assunto é questões ÷ oportunidades (total da prova), nunca contagem bruta.
// Falta de prova não é queda: sem prova recente ou anterior, ou com poucas provas datadas, a tendência é "inconclusiva".

import { TOLERANCIA_ERRO } from './dpq'
import {
  criteriosIguais,
  criterioPadrao,
  dias,
  escalaDaProva,
  idadeEmAnos,
  incidenciaDasProvas,
  motivoDeFora,
  oportunidadesDaProva,
  pesoDaProva,
  rotuloDaProva,
  semDadosDaProva,
  type CriterioProvas,
  type IncidenciaDasProvas,
  type ProvaAnterior,
} from './provasAnteriores'

export const VERSAO_TENDENCIA = 'tendencia-v1'

export const PARAMETROS_TENDENCIA = {
  /** Meia-vida inicial da recência (anos). Ajustável; o backtest sugere outra. */
  meiaVidaAnos: 2,
  /** Provas com até esta idade formam a janela recente; as mais antigas, a anterior. */
  janelaRecenteAnos: 2,
  /** Suavização: o prior pesa como estas oportunidades (questões) em cada janela. */
  oportunidadesDoPrior: 100,
  /** Mínimo de |z| e de variação (pontos percentuais) para chamar de alta ou queda. */
  zMinimo: 1.5,
  deltaMinimoPP: 0.5,
  /** Provas datadas (com total) para existir tendência e para a tendência valer por padrão. */
  provasMinimas: 3,
  /** O ajuste de tendência muda a taxa no máximo ±25%, e menos quando a confiança é menor. */
  tetoDoAjuste: 0.25,
  impulso: { baixa: 0.35, media: 0.7, alta: 1 },
  /** Faixa da previsão: ±1,28 erro padrão (80%). */
  zDaFaixa: 1.28,
  backtest: {
    /** Provas anteriores necessárias para testar uma prova. */
    treinoMinimo: 3,
    /** Provas de teste para a calibração valer. */
    testesMinimos: 3,
    /** O ajuste só vale se reduzir o erro do modelo de recência em pelo menos 2%. */
    ganhoMinimo: 0.02,
    meiasVidas: [1, 2, 3, 5],
  },
} as const

export type EstadoDaTendencia = 'alta' | 'estavel' | 'queda' | 'inconclusiva'
export type ConfiancaDaTendencia = 'baixa' | 'media' | 'alta'

/** Uma prova na série: só entra com total conhecido (a taxa é por oportunidade). Sem data, fica de fora das janelas. */
export interface ProvaDaSerie {
  id: string
  rotulo: string
  data: string
  datada: boolean
  ano: string
  banca: string
  /** Oportunidades: questões com destino conhecido (sem as não classificadas). É o denominador da taxa. */
  total: number
  /** Oportunidades ÷ total da prova (1 = tudo classificado). */
  cobertura: number
  /** Contagens já com a escala (questão ligada a mais de um assunto) aplicada. */
  contagens: Record<number, number>
  /** Peso de semelhança do critério (1 quando desligada); a recência é calculada por referência. */
  semelhanca: number
}

export interface SerieDasProvas {
  provas: ProvaDaSerie[]
  /** Provas elegíveis sem o total da prova: ficam fora da taxa por oportunidade. */
  semTotal: number
  fora: number
}

export function serieDasProvas(provas: ProvaAnterior[], criterio: CriterioProvas, hoje: string): SerieDasProvas {
  const lista: ProvaDaSerie[] = []
  let semTotal = 0
  let fora = 0
  for (const p of provas) {
    if (motivoDeFora(p, criterio.filtro, hoje)) {
      fora++
      continue
    }
    const { oportunidades, cobertura } = oportunidadesDaProva(p)
    if (!p.total || p.total <= 0 || oportunidades <= 0) {
      semTotal++
      continue
    }
    const escala = escalaDaProva(p)
    const contagens: Record<number, number> = {}
    for (const [n, q] of Object.entries(p.contagens)) if (q > 0) contagens[Number(n)] = q * escala
    const datada = !semDadosDaProva(p) && dias(p.data) !== null
    lista.push({
      id: p.id,
      rotulo: rotuloDaProva(p),
      data: p.data,
      datada,
      ano: datada ? p.data.slice(0, 4) : '',
      banca: p.banca.trim(),
      total: oportunidades,
      cobertura,
      contagens,
      semelhanca: pesoDaProva(p, { ...criterio, recencia: false }, hoje).semelhanca,
    })
  }
  return { provas: lista, semTotal, fora }
}

export interface BaseDaTendencia {
  datadas: number
  semData: number
  semTotal: number
  anos: number
  /** Há provas datadas suficientes (e em mais de uma data) para a tendência valer por padrão. */
  suficiente: boolean
  motivo: string
}

export function baseDaTendencia(provas: ProvaAnterior[], criterio: CriterioProvas, hoje: string): BaseDaTendencia {
  const s = serieDasProvas(provas, criterio, hoje)
  const datadas = s.provas.filter((p) => p.datada)
  const anos = new Set(datadas.map((p) => p.data)).size
  const suficiente = datadas.length >= PARAMETROS_TENDENCIA.provasMinimas && anos >= 2
  const motivo = suficiente
    ? `${datadas.length} provas com data e total`
    : datadas.length < PARAMETROS_TENDENCIA.provasMinimas
      ? `só ${datadas.length} prova(s) com data e total; são necessárias ${PARAMETROS_TENDENCIA.provasMinimas}`
      : 'as provas têm todas a mesma data'
  return { datadas: datadas.length, semData: s.provas.length - datadas.length, semTotal: s.semTotal, anos, suficiente, motivo }
}

// ---------------------------------------------------------------- critério do plano (padrão e escolhido)

/** O critério com a recência de 2 anos ligada: o que vale por padrão quando há base. */
export function criterioComTendencia(banca = ''): CriterioProvas {
  return { ...criterioPadrao(banca), recencia: true, meiaVidaAnos: PARAMETROS_TENDENCIA.meiaVidaAnos }
}

/**
 * A pessoa escolheu o critério? Sim se marcou "Usar no plano" (origem), ou se ele difere dos dois padrões do app
 * (sem recência e com a recência de 2 anos). Critério igual a um padrão foi só gravado pelo app e pode mudar.
 */
export function criterioEscolhido(salvo: CriterioProvas | undefined, banca = ''): boolean {
  if (!salvo) return false
  if (salvo.origem === 'usuario') return true
  return !criteriosIguais(salvo, criterioPadrao(banca)) && !criteriosIguais(salvo, criterioComTendencia(banca))
}

export interface CriterioEfetivo {
  criterio: CriterioProvas
  /** escolhido = a pessoa fixou; padrao-tendencia = recência de 2 anos por haver base; padrao = sem recência (pouca base). */
  origem: 'escolhido' | 'padrao-tendencia' | 'padrao'
  base: BaseDaTendencia
}

export function criterioEfetivo(salvo: CriterioProvas | undefined, provas: ProvaAnterior[], banca: string, hoje: string): CriterioEfetivo {
  const alvo = salvo?.alvo.banca ? salvo.alvo.banca : banca
  if (salvo && criterioEscolhido(salvo, alvo)) return { criterio: salvo, origem: 'escolhido', base: baseDaTendencia(provas, salvo, hoje) }
  const base = baseDaTendencia(provas, criterioPadrao(alvo), hoje)
  if (base.suficiente) return { criterio: criterioComTendencia(alvo), origem: 'padrao-tendencia', base }
  return { criterio: criterioPadrao(alvo), origem: 'padrao', base }
}

// ---------------------------------------------------------------- séries e tendência por assunto

export interface PontoDoAno {
  ano: string
  provas: number
  questoes: number
  oportunidades: number
  /** questões ÷ oportunidades (0 a 1). */
  taxa: number
}

export interface TendenciaDoAssunto {
  n: number
  estado: EstadoDaTendencia
  /** Por que é inconclusiva (vazio nas demais). */
  motivo: string
  confianca: ConfiancaDaTendencia
  /** Incidência histórica simples: questões ÷ oportunidades, todas as provas com total. null = sem prova. */
  historica: number | null
  /** Taxa suavizada da janela recente e da anterior. null quando a janela não tem prova. */
  recente: number | null
  anterior: number | null
  /** recente − anterior, em pontos percentuais. null quando inconclusiva. */
  deltaPP: number | null
  z: number
  /** 0 a 1: quanto a variação se destaca do ruído (|z| ÷ 3). */
  forca: number
  /** Taxa ponderada pelos pesos do critério (recência e semelhança). null = sem prova. */
  ponderada: number | null
  /** Multiplicador do ajuste de tendência (1 = nenhum), já limitado pelo teto e pela confiança. */
  multiplicador: number
  /** Previsão da taxa na próxima prova (ponderada × ajuste, se o ajuste vale) e a faixa de 80%. */
  previsao: number | null
  faixa: [number, number] | null
  provasRecentes: number
  provasAnteriores: number
  provasDatadas: number
  /** Oportunidades (questões das provas) ponderadas: o tamanho efetivo da amostra. */
  amostraEfetiva: number
  /** Nenhuma ocorrência nas provas: ausência medida (pode ser real ou falta de cobertura da matéria). */
  semOcorrencia: boolean
  serie: PontoDoAno[]
}

export interface OpcoesDeCalculo {
  /** Data de referência: as idades são medidas até ela. No backtest é a data da prova testada. */
  ref: string
  meiaVidaAnos: number
  /** Liga os pesos de recência na taxa ponderada. */
  recencia: boolean
  /** Aplica o multiplicador de tendência à previsão. */
  ajuste: boolean
  /** Usa o peso de semelhança do critério. */
  semelhanca?: boolean
}

const pesoRecencia = (idade: number | null, meiaVida: number) => (idade === null ? 1 : Math.pow(0.5, idade / Math.max(0.25, meiaVida)))

export function calcularTendencias(serie: ProvaDaSerie[], itens: number[], o: OpcoesDeCalculo): Map<number, TendenciaDoAssunto> {
  const P = PARAMETROS_TENDENCIA
  const k = P.oportunidadesDoPrior
  const idades = serie.map((p) => (p.datada ? idadeEmAnos(p.data, o.ref) : null))
  const pesos = serie.map((p, i) => (o.recencia ? pesoRecencia(idades[i], o.meiaVidaAnos) : 1) * (o.semelhanca === false ? 1 : p.semelhanca))
  const recentes = serie.map((p, i) => p.datada && (idades[i] ?? 99) <= P.janelaRecenteAnos)
  const anteriores = serie.map((p, i) => p.datada && !recentes[i])
  const nRec = recentes.filter(Boolean).length
  const nAnt = anteriores.filter(Boolean).length
  const nDatadas = nRec + nAnt
  const anosDistintos = new Set(serie.filter((p) => p.datada).map((p) => p.ano)).size
  const datadasSerie = serie.filter((p) => p.datada)
  const coberturaMedia = datadasSerie.length ? datadasSerie.reduce((s, p) => s + p.cobertura, 0) / datadasSerie.length : 1
  let confianca: ConfiancaDaTendencia = nRec >= 3 && nAnt >= 3 && anosDistintos >= 3 ? 'alta' : nRec >= 2 && nAnt >= 2 ? 'media' : 'baixa'
  // Provas só em parte classificadas: a taxa é a parte entre as classificadas, então a confiança cai um nível.
  if (coberturaMedia < 0.8) confianca = confianca === 'alta' ? 'media' : 'baixa'
  let motivoGeral = ''
  if (nDatadas < P.provasMinimas) motivoGeral = `só ${nDatadas} prova(s) com data e total; são necessárias ${P.provasMinimas}`
  else if (nRec === 0) motivoGeral = `nenhuma prova dos últimos ${P.janelaRecenteAnos} anos: falta de prova não é queda`
  else if (nAnt === 0) motivoGeral = `nenhuma prova anterior aos últimos ${P.janelaRecenteAnos} anos para comparar`

  const out = new Map<number, TendenciaDoAssunto>()
  for (const n of itens) {
    let c = 0
    let N = 0
    let cp = 0
    let Np = 0
    let recC = 0
    let recN = 0
    let antC = 0
    let antN = 0
    const porAno = new Map<string, PontoDoAno>()
    serie.forEach((p, i) => {
      const q = p.contagens[n] ?? 0
      c += q
      N += p.total
      cp += q * pesos[i]
      Np += p.total * pesos[i]
      if (recentes[i]) {
        recC += q
        recN += p.total
      }
      if (anteriores[i]) {
        antC += q
        antN += p.total
      }
      if (p.datada) {
        const a = porAno.get(p.ano) ?? { ano: p.ano, provas: 0, questoes: 0, oportunidades: 0, taxa: 0 }
        a.provas++
        a.questoes += q
        a.oportunidades += p.total
        porAno.set(p.ano, a)
      }
    })
    const serieAno = [...porAno.values()].sort((a, b) => a.ano.localeCompare(b.ano)).map((a) => ({ ...a, taxa: a.oportunidades ? a.questoes / a.oportunidades : 0 }))
    const historica = N > 0 ? c / N : null
    const ponderada = Np > 0 ? cp / Np : null

    const prior = recN + antN > 0 ? (recC + antC) / (recN + antN) : 0
    const recente = recN > 0 ? (recC + k * prior) / (recN + k) : null
    const anterior = antN > 0 ? (antC + k * prior) / (antN + k) : null
    let estado: EstadoDaTendencia = 'inconclusiva'
    let deltaPP: number | null = null
    let z = 0
    if (!motivoGeral && recente !== null && anterior !== null) {
      const delta = recente - anterior
      const var0 = Math.max(prior * (1 - prior), 1e-4)
      z = delta / Math.sqrt(var0 * (1 / (recN + k) + 1 / (antN + k)))
      deltaPP = delta * 100
      estado = Math.abs(deltaPP) >= P.deltaMinimoPP && Math.abs(z) >= P.zMinimo ? (delta > 0 ? 'alta' : 'queda') : 'estavel'
    }
    const conf: ConfiancaDaTendencia = estado === 'inconclusiva' ? 'baixa' : confianca
    const forca = estado === 'inconclusiva' ? 0 : Math.min(1, Math.abs(z) / 3)
    const multiplicador = estado === 'alta' || estado === 'queda' ? 1 + P.tetoDoAjuste * P.impulso[conf] * Math.tanh(z / 3) : 1
    const base = ponderada
    const previsao = base === null ? null : o.ajuste ? base * multiplicador : base
    let faixa: [number, number] | null = null
    if (previsao !== null && Np > 0) {
      const erro = Math.sqrt((Math.max(previsao, 1e-6) * (1 - Math.min(previsao, 0.999))) / Math.max(Np, 1))
      faixa = [Math.max(0, previsao - P.zDaFaixa * erro), previsao + P.zDaFaixa * erro]
    }
    out.set(n, {
      n,
      estado,
      motivo: estado === 'inconclusiva' ? motivoGeral : '',
      confianca: conf,
      historica,
      recente,
      anterior,
      deltaPP,
      z,
      forca,
      ponderada,
      multiplicador,
      previsao,
      faixa,
      provasRecentes: nRec,
      provasAnteriores: nAnt,
      provasDatadas: nDatadas,
      amostraEfetiva: Np,
      semOcorrencia: c === 0 && N > 0,
      serie: serieAno,
    })
  }
  return out
}

// ---------------------------------------------------------------- backtest temporal

export interface ResultadoDoBacktest {
  /** Provas usadas como teste (cada uma só com provas de data anterior). */
  testes: number
  /** Há provas de teste suficientes para a calibração valer. */
  calibrado: boolean
  /** O ajuste de tendência reduziu o erro da recência no mínimo exigido. */
  validado: boolean
  /** Erro médio absoluto da taxa por assunto, em pontos percentuais, por modelo (null sem teste). */
  mae: { simples: number | null; recencia: number | null; tendencia: number | null }
  /** Erro de cada meia-vida testada (modelo de recência) e a melhor. */
  porMeiaVida: { anos: number; mae: number }[]
  melhorMeiaVida: number | null
  detalhe: { rotulo: string; data: string; treino: number; simples: number; recencia: number; tendencia: number }[]
  /** Por que não calibrou (vazio quando calibrado). */
  motivo: string
  limites: string[]
}

const LIMITES_BACKTEST = [
  'Mede o erro da taxa por assunto, em pontos percentuais por questão da prova, não a nota nem a chance de aprovação.',
  'Cada prova testada só usa provas de data anterior; provas sem data ou sem total ficam fora.',
  'Poucas provas dão resultado instável: com menos de 3 provas de teste o app mostra "não calibrado" e não ajusta nada sozinho.',
]

function previsoesDe(treino: ProvaDaSerie[], itens: number[], ref: string, meiaVida: number, modelo: 'simples' | 'recencia' | 'tendencia', usarSemelhanca: boolean): Map<number, number> {
  const t = calcularTendencias(treino, itens, { ref, meiaVidaAnos: meiaVida, recencia: modelo !== 'simples', ajuste: modelo === 'tendencia', semelhanca: usarSemelhanca })
  const out = new Map<number, number>()
  for (const [n, x] of t) out.set(n, (modelo === 'simples' ? x.historica : x.previsao) ?? 0)
  return out
}

export function backtestTemporal(provas: ProvaAnterior[], criterio: CriterioProvas, itens: number[], hoje: string): ResultadoDoBacktest {
  const P = PARAMETROS_TENDENCIA.backtest
  const serie = serieDasProvas(provas, criterio, hoje).provas.filter((p) => p.datada)
  const vazio = (motivo: string): ResultadoDoBacktest => ({
    testes: 0,
    calibrado: false,
    validado: false,
    mae: { simples: null, recencia: null, tendencia: null },
    porMeiaVida: [],
    melhorMeiaVida: null,
    detalhe: [],
    motivo,
    limites: LIMITES_BACKTEST,
  })
  if (!itens.length) return vazio('sem assuntos para prever')
  const meia = criterio.meiaVidaAnos > 0 ? criterio.meiaVidaAnos : PARAMETROS_TENDENCIA.meiaVidaAnos
  const semelhanca = criterio.semelhanca
  const testes: { teste: ProvaDaSerie; treino: ProvaDaSerie[] }[] = []
  for (const t of serie) {
    const d = dias(t.data)!
    const treino = serie.filter((p) => dias(p.data)! < d - 0.5)
    if (treino.length >= P.treinoMinimo && new Set(treino.map((p) => p.data)).size >= 2) testes.push({ teste: t, treino })
  }
  if (!testes.length) return vazio(`são necessárias ao menos ${P.treinoMinimo + 1} provas datadas, com ${P.treinoMinimo} anteriores à testada (há ${serie.length})`)

  const erro = (prev: Map<number, number>, t: ProvaDaSerie) => {
    let s = 0
    for (const n of itens) s += Math.abs((prev.get(n) ?? 0) - (t.contagens[n] ?? 0) / t.total)
    return (s / itens.length) * 100
  }
  const detalhe: ResultadoDoBacktest['detalhe'] = []
  const soma = { simples: 0, recencia: 0, tendencia: 0 }
  const porHL = P.meiasVidas.map((anos) => ({ anos, mae: 0 }))
  for (const { teste, treino } of testes) {
    const eS = erro(previsoesDe(treino, itens, teste.data, meia, 'simples', semelhanca), teste)
    const eR = erro(previsoesDe(treino, itens, teste.data, meia, 'recencia', semelhanca), teste)
    const eT = erro(previsoesDe(treino, itens, teste.data, meia, 'tendencia', semelhanca), teste)
    soma.simples += eS
    soma.recencia += eR
    soma.tendencia += eT
    porHL.forEach((h) => (h.mae += erro(previsoesDe(treino, itens, teste.data, h.anos, 'recencia', semelhanca), teste)))
    detalhe.push({ rotulo: teste.rotulo, data: teste.data, treino: treino.length, simples: eS, recencia: eR, tendencia: eT })
  }
  const n = testes.length
  const mae = { simples: soma.simples / n, recencia: soma.recencia / n, tendencia: soma.tendencia / n }
  const porMeiaVida = porHL.map((h) => ({ anos: h.anos, mae: h.mae / n }))
  const melhor = porMeiaVida.reduce((a, b) => (b.mae < a.mae ? b : a))
  const calibrado = n >= P.testesMinimos
  // Ajuste preditivo validado = melhora ABSOLUTA acima da tolerância numérica E relativa mínima; empate (inclusive 0 contra 0) fica com o
  // modelo simples, como no motor por matéria. A tendência descritiva (a série) continua sendo mostrada sem este selo.
  const validado = calibrado && mae.recencia - mae.tendencia > TOLERANCIA_ERRO && mae.tendencia <= mae.recencia * (1 - P.ganhoMinimo)
  return {
    testes: n,
    calibrado,
    validado,
    mae,
    porMeiaVida,
    melhorMeiaVida: melhor.anos,
    detalhe,
    motivo: calibrado ? '' : `${n} prova(s) de teste; são necessárias ${P.testesMinimos} (ao menos ${P.testesMinimos + P.treinoMinimo} provas datadas)`,
    limites: LIMITES_BACKTEST,
  }
}

// ---------------------------------------------------------------- incidência prevista (a que o plano grava)

export interface IncidenciaPrevista extends IncidenciaDasProvas {
  /** Multiplicador de tendência aplicado a cada item (só os que mudaram). */
  ajustes: Map<number, number>
  /** O ajuste de tendência foi aplicado a esta conta. */
  ajusteAplicado: boolean
  /** Assuntos novos sem contagem: valem a parte média da matéria, de modo provisório, até haver dado. */
  provisorios: Set<number>
  backtest: ResultadoDoBacktest | null
}

const cache = new WeakMap<ProvaAnterior[], Map<string, ResultadoDoBacktest>>()

export function backtestComCache(provas: ProvaAnterior[], criterio: CriterioProvas, itens: number[], hoje: string): ResultadoDoBacktest {
  const chave = JSON.stringify([criterio.filtro, criterio.recencia, criterio.meiaVidaAnos, criterio.semelhanca, criterio.alvo, itens.length, hoje])
  let porChave = cache.get(provas)
  if (!porChave) cache.set(provas, (porChave = new Map()))
  let r = porChave.get(chave)
  if (!r) porChave.set(chave, (r = backtestTemporal(provas, criterio, itens, hoje)))
  return r
}

/**
 * A incidência ponderada do critério (recência, semelhança, taxa por oportunidade) com o ajuste de tendência e o prior dos assuntos novos.
 * É a conta que o plano grava em ItemEdital.incid, para Hoje, Matriz, Pontos e Nota simulada lerem a mesma previsão.
 * `itensDaMateria` liga cada item à matéria (a parte de um assunto novo é a média da matéria).
 */
export function incidenciaPrevista(
  provas: ProvaAnterior[],
  criterio: CriterioProvas,
  hoje: string,
  opcoes: { itensDaMateria?: Map<number, string>; novos?: Set<number>; emprestimos?: Map<number, number> } = {},
): IncidenciaPrevista {
  const base = incidenciaDasProvas(provas, criterio, hoje)
  const porItem = new Map(base.porItem)
  const ajustes = new Map<number, number>()
  const provisorios = new Set<number>()
  let backtest: ResultadoDoBacktest | null = null
  let ajusteAplicado = false

  const modo = criterio.tendencia ?? 'auto'
  const baseT = baseDaTendencia(provas, criterio, hoje)
  if (modo !== 'desligado' && baseT.suficiente && porItem.size) {
    const itens = [...porItem.keys()]
    if (modo === 'auto') {
      backtest = backtestComCache(provas, criterio, itens, hoje)
      ajusteAplicado = backtest.validado
    } else ajusteAplicado = true
    if (ajusteAplicado) {
      const serie = serieDasProvas(provas, criterio, hoje).provas
      const t = calcularTendencias(serie, itens, { ref: hoje, meiaVidaAnos: criterio.meiaVidaAnos, recencia: criterio.recencia, ajuste: true })
      for (const [n, x] of t) {
        if (x.multiplicador !== 1 && porItem.has(n)) {
          porItem.set(n, Math.round(porItem.get(n)! * x.multiplicador * 100) / 100)
          ajustes.set(n, x.multiplicador)
        }
      }
    }
  }

  // Item que só cai num concurso do plano e usa a incidência do item parecido (ligação conferida pela pessoa).
  // Contagem própria, se existir, vale mais; nenhuma prova é somada duas vezes.
  if (opcoes.emprestimos?.size) {
    const direta = new Set(base.porItem.keys())
    for (const [para, de] of opcoes.emprestimos) {
      const v = porItem.get(de)
      if (!direta.has(para) && v !== undefined && v > 0) porItem.set(para, v)
    }
  }

  // Assunto novo no edital (retificação), sem nenhuma contagem: não vale zero por inexistência antiga; recebe a parte
  // média dos assuntos da matéria que já têm contagem, marcada como provisória.
  if (opcoes.novos?.size && opcoes.itensDaMateria) {
    const somaPorMateria = new Map<string, { soma: number; qtd: number }>()
    for (const [n, v] of porItem) {
      const m = opcoes.itensDaMateria.get(n)
      if (!m || !(v > 0)) continue
      const x = somaPorMateria.get(m) ?? { soma: 0, qtd: 0 }
      x.soma += v
      x.qtd++
      somaPorMateria.set(m, x)
    }
    for (const n of opcoes.novos) {
      if ((porItem.get(n) ?? 0) > 0) continue
      const x = somaPorMateria.get(opcoes.itensDaMateria.get(n) ?? '')
      if (!x) continue
      porItem.set(n, Math.round((x.soma / x.qtd) * 100) / 100)
      provisorios.add(n)
    }
  }
  return { ...base, porItem, ajustes, ajusteAplicado, provisorios, backtest }
}
