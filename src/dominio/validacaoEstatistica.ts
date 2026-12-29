// Validação cronológica (backtest) do que o app promete, com a regra do prompt de 29/12: nunca prometer acurácia sem evidência.
//  - previsão por tópico: a participação de cada tópico dentro da matéria, prevista só com provas anteriores;
//  - retorno em pontos por hora: o ranking do ganho esperado confrontado com o ganho realmente observado depois.
// Sem dados suficientes, o resultado diz "estimativa não validada" e o motivo; nada é inventado.

import { dias, norm, type ProvaAnterior } from './provasAnteriores'
import type { EstadoApp } from './tipos'

export type SituacaoValidacao = 'validada' | 'nao-validada'

// ---------------------------------------------------------------- previsão por tópico

export interface ResultadoTopicos {
  situacao: SituacaoValidacao
  /** Pares (prova-alvo, matéria) previstos só com exames anteriores. */
  amostra: number
  modelos: { nome: 'neutro' | 'media' | 'ponderado'; maePontos: number }[]
  motivo: string
}

const EXAMES_MINIMOS = 3
const QUESTOES_MINIMAS_NA_MATERIA = 5
const AMOSTRA_MINIMA = 6
const MELHORIA_MINIMA = 0.05

/**
 * Prevê, para cada prova (da mais antiga à mais nova) e matéria, a participação de cada tópico usando só provas estritamente
 * anteriores e distintas (cadernos do mesmo exame contam uma vez). Compara divisão neutra, média simples e média ponderada por recência.
 * Erro = diferença absoluta média, em pontos percentuais da matéria.
 */
export function backtestDeTopicos(provas: ProvaAnterior[], itens: Pick<EstadoApp['editalItens'][number], 'n' | 'materiaId'>[], meiaVidaAnos = 2): ResultadoTopicos {
  const porMateria = new Map<string, number[]>()
  for (const i of itens) porMateria.set(i.materiaId, [...(porMateria.get(i.materiaId) ?? []), i.n])
  const exames = new Map<string, ProvaAnterior>()
  for (const p of provas) {
    if (p.ativa === false || p.semDados || dias(p.data) === null) continue
    const chave = [p.concurso, p.orgao, p.cargo, p.banca, p.data].map((x) => norm(String(x))).join('|')
    const atual = exames.get(chave)
    if (!atual || Object.keys(p.contagens).length > Object.keys(atual.contagens).length) exames.set(chave, p)
  }
  const lista = [...exames.values()].sort((a, b) => dias(a.data)! - dias(b.data)!)
  const erros = { neutro: 0, media: 0, ponderado: 0 }
  let amostra = 0
  for (let i = EXAMES_MINIMOS; i < lista.length; i++) {
    const alvo = lista[i]
    const anteriores = lista.slice(0, i).filter((p) => dias(p.data)! < dias(alvo.data)!)
    for (const ns of porMateria.values()) {
      const soma = (p: ProvaAnterior) => ns.reduce((s, n) => s + Math.max(0, p.contagens[n] ?? 0), 0)
      if (ns.length < 2 || soma(alvo) < QUESTOES_MINIMAS_NA_MATERIA) continue
      const uteis = anteriores.filter((p) => soma(p) >= QUESTOES_MINIMAS_NA_MATERIA)
      if (uteis.length < EXAMES_MINIMOS) continue
      const share = (p: ProvaAnterior) => ns.map((n) => Math.max(0, p.contagens[n] ?? 0) / soma(p))
      const real = share(alvo)
      const pesos = uteis.map((p) => Math.pow(2, -(dias(alvo.data)! - dias(p.data)!) / 365.25 / meiaVidaAnos))
      const sw = pesos.reduce((s, w) => s + w, 0)
      const media = ns.map((_, k) => uteis.reduce((s, p) => s + share(p)[k], 0) / uteis.length)
      const pond = ns.map((_, k) => uteis.reduce((s, p, j) => s + pesos[j] * share(p)[k], 0) / sw)
      const mae = (prev: number[]) => (prev.reduce((s, v, k) => s + Math.abs(v - real[k]), 0) / ns.length) * 100
      erros.neutro += mae(ns.map(() => 1 / ns.length))
      erros.media += mae(media)
      erros.ponderado += mae(pond)
      amostra++
    }
  }
  const modelos = (['neutro', 'media', 'ponderado'] as const).map((nome) => ({ nome, maePontos: amostra ? erros[nome] / amostra : 0 }))
  const m = (nome: string) => modelos.find((x) => x.nome === nome)!.maePontos
  if (amostra < AMOSTRA_MINIMA)
    return { situacao: 'nao-validada', amostra, modelos, motivo: `Estimativa não validada: só ${amostra} previsão(ões) cronológica(s) possível(is) (precisa de ${AMOSTRA_MINIMA}, com ${EXAMES_MINIMOS}+ exames anteriores e ${QUESTOES_MINIMAS_NA_MATERIA}+ questões na matéria). A distribuição por tópico segue como relevância auxiliar, não como previsão calibrada.` }
  const melhor = Math.min(m('media'), m('ponderado'))
  if (melhor <= m('neutro') * (1 - MELHORIA_MINIMA))
    return { situacao: 'validada', amostra, modelos, motivo: `Em ${amostra} previsões fora da amostra, a participação pelos tópicos das provas anteriores errou ${melhor.toFixed(1).replace('.', ',')} pontos percentuais contra ${m('neutro').toFixed(1).replace('.', ',')} da divisão igual.` }
  return { situacao: 'nao-validada', amostra, modelos, motivo: `Estimativa não validada: em ${amostra} previsões, usar os tópicos das provas anteriores não foi melhor que dividir por igual (${melhor.toFixed(1).replace('.', ',')} contra ${m('neutro').toFixed(1).replace('.', ',')} pontos percentuais). O app mostra a divisão como auxiliar.` }
}

// ---------------------------------------------------------------- retorno em pontos por hora

export interface ResultadoRetorno {
  situacao: SituacaoValidacao
  cortes: number
  /** Observações (matéria em um corte) com questões medidas antes e depois. */
  observacoes: number
  /** Correlação de postos (Spearman) média entre o ranking previsto e o ganho observado, por modelo. */
  modelos: { nome: 'ganho-marginal' | 'incidencia-x-dificuldade' | 'dificuldade' | 'incidencia'; spearman: number }[]
  motivo: string
}

const OBSERVACOES_MINIMAS = 15
const MATERIAS_POR_CORTE = 3
const QUESTOES_MINIMAS_POR_JANELA = 10

function postos(v: number[]): number[] {
  const ordem = v.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x)
  const r = new Array<number>(v.length)
  for (let a = 0; a < ordem.length; ) {
    let b = a
    while (b + 1 < ordem.length && ordem[b + 1].x === ordem[a].x) b++
    for (let k = a; k <= b; k++) r[ordem[k].i] = (a + b) / 2 + 1
    a = b + 1
  }
  return r
}
export function spearman(a: number[], b: number[]): number | null {
  if (a.length < 3) return null
  const ra = postos(a)
  const rb = postos(b)
  const ma = ra.reduce((s, x) => s + x, 0) / ra.length
  const mb = rb.reduce((s, x) => s + x, 0) / rb.length
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < ra.length; i++) {
    num += (ra[i] - ma) * (rb[i] - mb)
    da += (ra[i] - ma) ** 2
    db += (rb[i] - mb) ** 2
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : null
}

/**
 * Backtest do ranking de retorno: em cada corte no tempo, o ganho esperado de cada matéria é calculado SÓ com o acerto anterior ao corte
 * (questões esperadas × distância até a meta) e confrontado com o ganho observado depois (questões × variação do acerto).
 * Limites que o resultado declara: o custo em horas não é conhecido no passado (o ranking compara o ganho, não o ganho por hora);
 * as questões esperadas são as atuais; só entram matérias que a pessoa de fato estudou depois (viés de seleção); a regressão à média
 * favorece quem partia de acerto baixo, por isso a previsão é comparada com baselines e não com zero.
 */
export function backtestDoRetorno(e: Pick<EstadoApp, 'log' | 'parametros'>, questoesEsperadas: Map<string, number>): ResultadoRetorno {
  const meta = e.parametros.metaAcerto
  const log = e.log.filter((l) => l.resolvidas > 0 && dias(l.data) !== null)
  const datas = [...new Set(log.map((l) => dias(l.data)!))].sort((a, b) => a - b)
  const nomes = ['ganho-marginal', 'incidencia-x-dificuldade', 'dificuldade', 'incidencia'] as const
  const vazio = (motivo: string, cortes = 0, observacoes = 0): ResultadoRetorno => ({ situacao: 'nao-validada', cortes, observacoes, modelos: nomes.map((nome) => ({ nome, spearman: 0 })), motivo })
  if (datas.length < 4) return vazio('Estimativa não validada: o histórico de questões tem poucos dias para separar o antes do depois.')
  const ini = datas[0]
  const fim = datas[datas.length - 1]
  const acc = Object.fromEntries(nomes.map((n) => [n, [] as number[]])) as Record<(typeof nomes)[number], number[]>
  let observacoes = 0
  let cortes = 0
  for (const f of [0.4, 0.6, 0.8]) {
    const corte = ini + (fim - ini) * f
    const por = new Map<string, { a: number; ra: number; d: number; rd: number }>()
    for (const l of log) {
      const t = dias(l.data)!
      const x = por.get(l.materiaId) ?? { a: 0, ra: 0, d: 0, rd: 0 }
      if (t < corte) {
        x.a += l.acertos
        x.ra += l.resolvidas
      } else {
        x.d += l.acertos
        x.rd += l.resolvidas
      }
      por.set(l.materiaId, x)
    }
    const aptas = [...por].filter(([id, x]) => x.ra >= QUESTOES_MINIMAS_POR_JANELA && x.rd >= QUESTOES_MINIMAS_POR_JANELA && (questoesEsperadas.get(id) ?? 0) > 0)
    if (aptas.length < MATERIAS_POR_CORTE) continue
    const q = aptas.map(([id]) => questoesEsperadas.get(id)!)
    const antes = aptas.map(([, x]) => x.a / x.ra)
    const real = aptas.map(([, x], k) => q[k] * (x.d / x.rd - x.a / x.ra))
    const pred = {
      'ganho-marginal': antes.map((a, k) => q[k] * Math.max(0, meta - a)),
      'incidencia-x-dificuldade': antes.map((a, k) => q[k] * (1 - a)),
      dificuldade: antes.map((a) => 1 - a),
      incidencia: q,
    }
    const r = nomes.map((n) => spearman(pred[n], real))
    if (r.some((x) => x === null)) continue
    nomes.forEach((n, k) => acc[n].push(r[k]!))
    cortes++
    observacoes += aptas.length
  }
  if (observacoes < OBSERVACOES_MINIMAS) return vazio(`Estimativa não validada: ${observacoes} observação(ões) com questões medidas antes e depois (precisa de ${OBSERVACOES_MINIMAS}). O ganho por hora é uma estimativa, não uma promessa.`, cortes, observacoes)
  const modelos = nomes.map((nome) => ({ nome, spearman: acc[nome].reduce((s, x) => s + x, 0) / acc[nome].length }))
  const meu = modelos[0].spearman
  const melhorBase = Math.max(...modelos.slice(1).map((m) => m.spearman))
  const fmt = (v: number) => v.toFixed(2).replace('.', ',')
  if (meu > 0 && meu >= melhorBase + 0.05)
    return { situacao: 'validada', cortes, observacoes, modelos, motivo: `Em ${observacoes} observações, a ordem do ganho esperado acompanhou o ganho observado (correlação ${fmt(meu)}) melhor que o melhor baseline (${fmt(melhorBase)}). Isso mede a ordem, não é causalidade nem garantia de nota.` }
  return { situacao: 'nao-validada', cortes, observacoes, modelos, motivo: `Estimativa não validada: em ${observacoes} observações, o ganho esperado (correlação ${fmt(meu)}) não superou o melhor baseline (${fmt(melhorBase)}) de forma clara.` }
}

