// Modo Comparar (lado a lado, sem somar), validação temporal das árvores e composição provisória por matéria.
import { TOLERANCIA_ERRO } from '../dpq'
import { analiseDaIncidencia } from '../incidencia'
import { idadeEmAnos } from '../provasAnteriores'
import type { EstadoApp } from '../tipos'
import { classificarInstantaneo } from './escopo'
import { incidenciaDasFontes, type ResultadoDasFontes } from './incidencia'
import { instantaneosEfetivos } from './serie'
import type { EstadoFontes } from './tipos'

export interface LinhaComparada {
  n: number
  item: string
  materiaId: string
  /** Parte do assunto dentro da matéria pelas provas (0 a 1). null = sem medida. */
  provas: number | null
  /** Parte pelas árvores (taxa normalizada na matéria). null = sem medida. */
  arvores: number | null
  diferencaPP: number | null
}

/** Duas previsões lado a lado. Nunca soma nem escolhe: são medidas do mesmo sinal por caminhos diferentes. */
export function compararFontes(e: EstadoApp, hoje: string): { linhas: LinhaComparada[]; provasNaConta: number; periodosArvores: number } {
  const provas = analiseDaIncidencia(e, hoje)
  const arv = incidenciaDasFontes(e, hoje, [])
  const soma = new Map<string, number>()
  for (const v of arv.porItem.values()) soma.set(v.materiaId, (soma.get(v.materiaId) ?? 0) + (v.taxa ?? 0))
  const linhas = e.editalItens.map((i) => {
    const a = provas.assuntos.get(i.n)
    const p = a && a.estado === 'medida' ? a.parte : null
    const v = arv.porItem.get(i.n)
    const t = soma.get(i.materiaId) ?? 0
    const r = v?.taxa != null && t > 0 ? v.taxa / t : null
    return { n: i.n, item: i.item, materiaId: i.materiaId, provas: p, arvores: r, diferencaPP: p !== null && r !== null ? (r - p) * 100 : null }
  })
  return { linhas, provasNaConta: provas.rastro.provasConsideradas, periodosArvores: arv.instantaneos.length }
}

// ---------------------------------------------------------------- validação temporal (leave-future-out)

export interface ValidacaoDasArvores {
  situacao: 'validada' | 'nao-validada'
  motivo: string
  periodosDeTeste: number
  testes: number
  erroHistorico: number | null
  erroRecencia: number | null
  melhoraRelativa: number | null
}
export const PARAMETROS_VALIDACAO_ARVORES = { periodosMinimosDeTeste: 3, melhoraMinima: 0.02 } as const

/**
 * Treina em períodos anteriores e prevê a taxa do período seguinte, nos mesmos escopos e denominadores, comparando a taxa histórica
 * simples com a de recência. Só vale com períodos de teste suficientes, melhora absoluta acima da tolerância e relativa acima do mínimo;
 * empate (inclusive 0 contra 0) não valida. Mede previsão do PRÓXIMO período do banco do Tec, não a próxima prova específica.
 */
export function validarArvores(r: ResultadoDasFontes, meiaVidaAnos = 2): ValidacaoDasArvores {
  let eH = 0
  let eR = 0
  let testes = 0
  const periodos = new Set<string>()
  const fimDe = (periodo: string) => periodo.split(' a ')[1]
  for (const v of r.porItem.values()) {
    const p = v.pontos
    for (let k = 1; k < p.length; k++) {
      const treino = p.slice(0, k)
      const alvo = p[k]
      const w = (x: (typeof p)[number]) => Math.pow(2, -(idadeEmAnos(fimDe(x.periodo), fimDe(alvo.periodo)) ?? 0) / meiaVidaAnos)
      const hist = treino.reduce((s, x) => s + x.q, 0) / treino.reduce((s, x) => s + x.Q, 0)
      const rec = treino.reduce((s, x) => s + w(x) * x.q, 0) / treino.reduce((s, x) => s + w(x) * x.Q, 0)
      eH += Math.abs(hist - (alvo.taxa ?? 0))
      eR += Math.abs(rec - (alvo.taxa ?? 0))
      testes++
      periodos.add(alvo.instantaneoId)
    }
  }
  const base = { periodosDeTeste: periodos.size, testes, erroHistorico: testes ? eH / testes : null, erroRecencia: testes ? eR / testes : null }
  if (periodos.size < PARAMETROS_VALIDACAO_ARVORES.periodosMinimosDeTeste) return { ...base, situacao: 'nao-validada', motivo: `Faltam períodos: são precisos ${PARAMETROS_VALIDACAO_ARVORES.periodosMinimosDeTeste} períodos prevendo o seguinte (4 anos da mesma série).`, melhoraRelativa: null }
  const ganho = eH - eR
  const rel = eH > 0 ? ganho / eH : 0
  if (Math.abs(ganho) <= TOLERANCIA_ERRO || (eH <= TOLERANCIA_ERRO && eR <= TOLERANCIA_ERRO)) return { ...base, situacao: 'nao-validada', motivo: 'Empate nos erros (inclusive 0 contra 0): a recência não está provada.', melhoraRelativa: rel }
  if (rel < PARAMETROS_VALIDACAO_ARVORES.melhoraMinima) return { ...base, situacao: 'nao-validada', motivo: 'A recência não melhorou a previsão o bastante (ou piorou).', melhoraRelativa: rel }
  return { ...base, situacao: 'validada', motivo: 'A recência previu o período seguinte melhor que a taxa histórica simples.', melhoraRelativa: rel }
}

// ---------------------------------------------------------------- composição provisória por matéria

export interface ComposicaoDasArvores {
  aplicavel: boolean
  motivo: string
  linhas: { materiaId: string; nome: string; questoes: number; participacao: number }[]
}

/**
 * Participação de cada matéria do edital no conjunto de questões das árvores, só quando a série cobre o conteúdo completo, a árvore
 * está marcada como completa e todas as matérias estão ligadas (ou confirmadas fora do edital). É participação no conjunto, não
 * média por prova, e é PROVISÓRIA: a DPQ continua vindo das provas reais e esta composição não é fundida com ela.
 */
export function composicaoDasArvores(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'>, f: EstadoFontes, hoje: string): ComposicaoDasArvores {
  const { usados } = instantaneosEfetivos(f, hoje, [])
  if (!usados.length) return { aplicavel: false, motivo: 'Nenhuma árvore ativa.', linhas: [] }
  const soma = new Map<string, number>()
  for (const i of usados) {
    const serie = f.series.find((s) => s.id === i.serieId)
    if (serie?.filtros.escopo !== 'conteudo-completo') return { aplicavel: false, motivo: `A série "${serie?.rotulo}" não está marcada como conteúdo completo: a proporção dela não é a da prova inteira.`, linhas: [] }
    if (i.arvoreCompleta !== true) return { aplicavel: false, motivo: 'Há árvore sem confirmação de que está completa (ramos expandidos).', linhas: [] }
    const c = classificarInstantaneo(e, f, i)
    for (const m of c.materias.values()) if (!m.fora && !m.materiaPlanoId) return { aplicavel: false, motivo: `A matéria "${m.nome}" ainda não foi ligada ao edital nem marcada como fora: o denominador seria incerto.`, linhas: [] }
    for (const p of c.parcelas) if (p.estado !== 'fora' && p.materiaPlanoId) soma.set(p.materiaPlanoId, (soma.get(p.materiaPlanoId) ?? 0) + p.contagem)
  }
  const total = [...soma.values()].reduce((s, v) => s + v, 0)
  if (total <= 0) return { aplicavel: false, motivo: 'Sem questões ligadas ao edital.', linhas: [] }
  return {
    aplicavel: true,
    motivo: 'Participação provisória no conjunto de questões (não é média por prova).',
    linhas: [...soma].map(([materiaId, questoes]) => ({ materiaId, nome: e.materias.find((m) => m.id === materiaId)?.nome ?? materiaId, questoes, participacao: questoes / total })).sort((a, b) => b.participacao - a.participacao),
  }
}
