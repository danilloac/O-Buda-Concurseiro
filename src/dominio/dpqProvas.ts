// Adaptador: as provas anteriores guardadas no plano (contagens por item do edital) viram a entrada do motor DPQ
// (contagens por matéria do bloco, total, classificadas e fora do escopo). Nenhuma regra estatística mora aqui.

import { criterioDoPlano } from './incidencia'
import { noRecorte } from './edital'
import { coberturaDaProva } from './validacaoProva'
import { provasDoEstado } from './importacao'
import { escalaDaProva, identificada, motivoDeFora, norm, normalizarData, provaNoFuturo, semDadosDaProva, type ProvaAnterior } from './provasAnteriores'
import { PARAMETROS_DPQ, recenciaDpq, similaridadeDpq, type AlvoDpq, type ParametrosDpq, type ProvaDpq } from './dpq'
import type { EstadoApp } from './tipos'

/** Identidade do exame: cadernos equivalentes (mesma data, banca, cargo, órgão e concurso) repetem a mesma. */
export function exameDaProva(p: ProvaAnterior): string {
  if (!identificada(p)) return p.id
  return ['exame', p.concurso, p.orgao, p.cargo, p.banca, normalizarData(p.data)].map((x) => norm(String(x))).join('|')
}

export function provaParaDpq(e: Pick<EstadoApp, 'editalItens'> & Partial<Pick<EstadoApp, 'materias'>>, p: ProvaAnterior, concurso: string | 'todos'): ProvaDpq {
  const itens = noRecorte(e.editalItens, concurso)
  const materiaDoItem = new Map(itens.map((i) => [i.n, i.materiaId]))
  const escala = escalaDaProva(p)
  const porMateria: Record<string, number> = {}
  let classificadas = 0
  let foraDoConcurso = 0
  for (const [n, q] of Object.entries(p.contagens)) {
    if (!(q > 0)) continue
    const mid = materiaDoItem.get(Number(n))
    if (mid) {
      porMateria[mid] = (porMateria[mid] ?? 0) + q * escala
      classificadas += q * escala
    } else foraDoConcurso += q * escala // item de outro concurso do plano ou que saiu do edital: fora do escopo deste
  }
  // Questão com matéria conhecida mas sem tópico (linhas “SEM ITEM”, ainda pendentes ou ignoradas): conta na distribuição da matéria,
  // sem inventar o tópico. A que a pessoa já ligou a um item está em `contagens`; a marcada “fora do edital” está em foraEscopo.
  const porNome = new Map((e.materias ?? []).filter((m) => [...materiaDoItem.values()].includes(m.id)).map((m) => [norm(m.nome), m.id]))
  let porNomeIgnoradas = 0
  for (const r of p.naoMapeadas ?? []) {
    if (r.estado && r.estado.tipo !== 'ignorada') continue
    const mid = porNome.get(norm(r.materia))
    if (mid && r.questoes > 0) {
      porMateria[mid] = (porMateria[mid] ?? 0) + r.questoes
      classificadas += r.questoes
      if (r.estado?.tipo === 'ignorada') porNomeIgnoradas += r.questoes
    }
  }
  // O que a pessoa já resolveu sem ligar a item (aceitou como não identificada, ignorou): não vira proporção de matéria nenhuma,
  // mas também não deixa a prova "incompleta" (a lista pendente é que mostra o que falta decidir).
  const cob = coberturaDaProva(p)
  const aceitasSemItem = Math.max(0, cob.aceitas - (p.semClassificacao?.foraEscopo ?? 0) - porNomeIgnoradas)
  return {
    id: p.id,
    rotulo: [p.concurso, p.cargo, p.banca, p.data].map((x) => x.trim()).filter(Boolean).join(' · ') || 'Prova sem ficha',
    data: p.data,
    banca: p.banca,
    orgao: p.orgao,
    cargo: p.cargo,
    especialidade: p.especialidade,
    total: p.total,
    porMateria,
    classificadas,
    foraEscopo: (p.semClassificacao?.foraEscopo ?? 0) + foraDoConcurso,
    aceitasSemItem,
    ativa: p.ativa,
    exame: exameDaProva(p),
  }
}

const TEXTO_DO_FILTRO: Record<string, string> = { banca: 'banca', cargo: 'cargo', 'órgão': 'órgão', 'período': 'período', 'sem dados': 'sem ficha' }

/**
 * As provas do plano prontas para o motor, já com o UNIVERSO ESCOLHIDO pela pessoa (filtro de banca, cargo, órgão e período do critério
 * do plano): a mesma seleção da incidência, para o quadro, a nota e as prioridades enxergarem as mesmas provas. Prova fora do filtro
 * continua na lista, marcada com o motivo, para a tela explicar por que não entra. Prova sem ficha (contagens antigas somadas) não serve
 * de amostra: fica de fora.
 */
export function provasParaDpq(e: Pick<EstadoApp, 'provasAnteriores' | 'editalItens'> & Partial<Pick<EstadoApp, 'materias' | 'criterioProvas'>>, concurso: string | 'todos', hoje: string): ProvaDpq[] {
  const filtro = e.criterioProvas?.filtro
  return provasDoEstado(e)
    .filter((p) => !semDadosDaProva(p))
    .map((p) => {
      const d = provaParaDpq(e, p, concurso)
      const motivo = filtro ? motivoDeFora(p, filtro, hoje) : null
      return motivo && motivo !== 'desativada' ? { ...d, excluidaPor: TEXTO_DO_FILTRO[motivo] ?? motivo } : d
    })
}

/**
 * Parâmetros do critério do plano que o motor também respeita: recência e semelhança ligadas ou desligadas (desligada = peso 1 para todas
 * as provas) e a meia-vida da recência. Plano sem critério gravado (planos antigos) mantém o padrão do motor.
 */
export function parametrosDoCriterio(e: Partial<Pick<EstadoApp, 'criterioProvas'>>): Partial<ParametrosDpq> | undefined {
  const c = e.criterioProvas
  if (!c) return undefined
  const out: Partial<ParametrosDpq> = { usarRecencia: !!c.recencia, usarSemelhanca: !!c.semelhanca }
  if (c.recencia && c.meiaVidaAnos > 0 && c.meiaVidaAnos !== PARAMETROS_DPQ.meiaVidaAnos) out.meiaVidaAnos = c.meiaVidaAnos
  return out
}

export const alvoDoConcurso = (a: { banca: string; cargo: string; orgao: string }): AlvoDpq => ({ banca: a.banca, cargo: a.cargo, orgao: a.orgao })

/** Concurso-alvo do plano (banca, cargo e órgão) para a semelhança das provas. */
export function alvoDoPlano(e: Partial<Pick<EstadoApp, 'criterioProvas' | 'provasAnteriores' | 'editalItens' | 'provas'>>, hoje: string): AlvoDpq {
  const banca = e.provas?.[0]?.banca ?? ''
  const a = criterioDoPlano({ criterioProvas: e.criterioProvas, provasAnteriores: e.provasAnteriores, editalItens: e.editalItens ?? [] }, banca, hoje).alvo
  return alvoDoConcurso(a)
}

export interface ProvaParaReclassificar {
  prova: ProvaAnterior
  /** Questões ainda desconhecidas para a estatística (sem item, aceitas ou não). */
  desconhecidas: number
  coberturaReal: number
  /** Total de questões da prova. */
  total: number
  /** Quantas questões precisam ser classificadas (no mínimo) para a prova voltar à previsão: o custo mínimo da reclassificação. */
  custoParaVoltar: number
  /** Peso que a prova teria na previsão ao voltar (semelhança × recência do critério do plano). */
  pesoAoVoltar: number
  /** Informação ganha por questão reclassificada: pesoAoVoltar ÷ custoParaVoltar. A lista é ordenada por isto. */
  valorDaInformacao: number
}

/**
 * As provas que ficaram fora da composição por cobertura real insuficiente, das que mais ampliam a amostra por questão reclassificada
 * (peso que ganhariam na previsão ÷ questões que faltam classificar para voltar) para as que menos ampliam. A tela oferece o prompt de reanálise (`promptDeReanalise`) para colar em qualquer IA.
 * Só olha o que a estatística precisa: prova desativada, futura ou sem total não entra na lista.
 */
export function provasParaReclassificar(e: Pick<EstadoApp, 'provasAnteriores' | 'editalItens'> & Partial<Pick<EstadoApp, 'materias' | 'criterioProvas' | 'provas'>>, concurso: string | 'todos', hoje: string): ProvaParaReclassificar[] {
  const originais = new Map(provasDoEstado(e).map((p) => [p.id, p]))
  const par: ParametrosDpq = { ...PARAMETROS_DPQ, ...parametrosDoCriterio(e) }
  const alvo = alvoDoPlano(e, hoje)
  const out: ProvaParaReclassificar[] = []
  for (const d of provasParaDpq(e, concurso, hoje)) {
    const p = originais.get(d.id)
    if (!p || d.ativa === false || d.excluidaPor || d.total === null || !(d.total > 0) || provaNoFuturo(d.data, hoje)) continue
    const conhecidas = d.classificadas + d.foraEscopo
    const cobertura = Math.min(1, conhecidas / d.total)
    if (cobertura >= PARAMETROS_DPQ.coberturaMinima) continue
    const custoParaVoltar = Math.max(1, Math.ceil(PARAMETROS_DPQ.coberturaMinima * d.total - 1e-9) - conhecidas)
    const sim = par.usarSemelhanca ? similaridadeDpq(alvo, d, par).valor : 1
    const rec = par.usarRecencia ? recenciaDpq(d.data, hoje, par.meiaVidaAnos).valor : 1
    const pesoAoVoltar = sim * rec
    out.push({ prova: p, desconhecidas: Math.max(0, Math.round(d.total - conhecidas)), coberturaReal: cobertura, total: d.total, custoParaVoltar, pesoAoVoltar, valorDaInformacao: pesoAoVoltar / custoParaVoltar })
  }
  return out.sort((a, b) => b.valorDaInformacao - a.valorDaInformacao || b.desconhecidas - a.desconhecidas || a.prova.id.localeCompare(b.prova.id))
}
