import { diasEntre } from './datas'
import { assuntosDoEstado, ehAprendido, grupoDoAssunto, pontuacao, type Assunto, type GrupoMatriz } from './dominioAssunto'
import { statusDe } from './edital'
import { resolvedorDeEquivalencias } from './equivalencia'
import type { EstadoApp } from './tipos'

/**
 * Edital verticalizado inteligente: junta, por item do edital, o que o app já calcula
 * (domínio, incidência, ganho de pontos) com o que foi registrado (questões, tempo, revisões).
 * Nada é calculado aqui de novo: usa assuntosDoEstado, a mesma conta da Matriz de assuntos e da Evolução.
 */

export type Aprendizado = 'aprendido' | 'estudado' | 'nao-visto'
export type Prioridade = 'alta' | 'media' | 'baixa' | 'manutencao' | 'sem-dados'

export interface LinhaEdital {
  assunto: Assunto
  grupo: GrupoMatriz
  /** Aprendido = domínio confiável na meta; estudado = marcado no edital (ou com questões), sem domínio comprovado. */
  aprendizado: Aprendizado
  prioridade: Prioridade
  /** Posição por ganho de pontos por hora entre todos os itens com ganho (1 = maior); null sem ganho calculado. */
  posicao: number | null
  /** Minutos de sessões cujo tópico é este item (pela equivalência). Só conta sessões com tópico registrado. */
  minutos: number
  /** Revisões agendadas pendentes deste item, e quantas já venceram. */
  revisoes: number
  revisoesAtrasadas: number
  /** Dias desde o último estudo/questão deste item (null se nunca). */
  diasSemEstudar: number | null
}

export const ROTULO_PRIORIDADE: Record<Prioridade, string> = {
  alta: 'prioridade alta',
  media: 'prioridade média',
  baixa: 'prioridade baixa',
  manutencao: 'manutenção',
  'sem-dados': 'sem dados',
}

const PESO_PRIORIDADE: Record<Prioridade, number> = { alta: 0, media: 1, manutencao: 2, baixa: 3, 'sem-dados': 4 }

/** Alta = alta incidência e baixo domínio; média = falta diagnóstico ou baixa incidência e baixo domínio. */
export function prioridadeDoGrupo(g: GrupoMatriz): Prioridade {
  switch (g) {
    case 'desenvolver':
      return 'alta'
    case 'diagnosticar':
    case 'condicionada':
      return 'media'
    case 'manter':
      return 'manutencao'
    case 'reduzida':
      return 'baixa'
    default:
      return 'sem-dados'
  }
}

export function linhasDoEdital(e: EstadoApp, hoje: string): Map<number, LinhaEdital> {
  const porMateria = assuntosDoEstado(e, hoje)
  const resolver = resolvedorDeEquivalencias(e)
  const meta = e.parametros.metaAcerto
  const todos = [...porMateria.values()].flatMap((d) => d.assuntos)

  const posicao = new Map<number, number>()
  todos
    .filter((a) => a.ganho > 0)
    .sort((a, b) => pontuacao(b) - pontuacao(a) || a.n - b.n)
    .forEach((a, k) => posicao.set(a.n, k + 1))

  const minutos = new Map<number, number>()
  const ultimoSessao = new Map<number, string>()
  for (const s of e.sessoes ?? []) {
    if (!s.materiaId || !s.topico.trim()) continue
    const item = resolver(s.materiaId, s.topico).item
    if (!item) continue
    minutos.set(item.n, (minutos.get(item.n) ?? 0) + s.minutos)
    if (s.data > (ultimoSessao.get(item.n) ?? '')) ultimoSessao.set(item.n, s.data)
  }
  const pendentes = new Map<number, { total: number; atrasadas: number }>()
  for (const r of e.agendadas ?? []) {
    if (r.status !== 'pendente' || !r.topico.trim()) continue
    const item = resolver(r.materiaId, r.topico).item
    if (!item) continue
    const x = pendentes.get(item.n) ?? { total: 0, atrasadas: 0 }
    x.total++
    if (r.data < hoje) x.atrasadas++
    pendentes.set(item.n, x)
  }

  const out = new Map<number, LinhaEdital>()
  for (const a of todos) {
    const grupo = grupoDoAssunto(a)
    const visto = statusDe(e.edital, a.n) !== 'Não visto' || a.dominio.resolvidas > 0 || (minutos.get(a.n) ?? 0) > 0
    const ult = [a.dominio.ultimo, ultimoSessao.get(a.n)].filter((d): d is string => !!d).sort().pop() ?? null
    const p = pendentes.get(a.n)
    out.set(a.n, {
      assunto: a,
      grupo,
      aprendizado: ehAprendido(a, meta) ? 'aprendido' : visto ? 'estudado' : 'nao-visto',
      prioridade: prioridadeDoGrupo(grupo),
      posicao: posicao.get(a.n) ?? null,
      minutos: minutos.get(a.n) ?? 0,
      revisoes: p?.total ?? 0,
      revisoesAtrasadas: p?.atrasadas ?? 0,
      diasSemEstudar: ult ? diasEntre(ult, hoje) : null,
    })
  }
  return out
}

export type OrdemEdital = 'edital' | 'prioridade' | 'pontos'

/** Ordena os itens de uma matéria. A ordem do edital é a padrão; as outras desempatam pela ordem do edital. */
export function ordenarItens<T extends { n: number }>(itens: T[], ordem: OrdemEdital, linhas: Map<number, LinhaEdital>): T[] {
  if (ordem === 'edital') return itens
  const v = (i: T) => linhas.get(i.n)
  return [...itens].sort((a, b) => {
    const x = v(a)
    const y = v(b)
    if (!x || !y) return (x ? 0 : 1) - (y ? 0 : 1) || a.n - b.n
    if (ordem === 'pontos') return y.assunto.ganho - x.assunto.ganho || pontuacao(y.assunto) - pontuacao(x.assunto) || a.n - b.n
    return PESO_PRIORIDADE[x.prioridade] - PESO_PRIORIDADE[y.prioridade] || pontuacao(y.assunto) - pontuacao(x.assunto) || a.n - b.n
  })
}

export type FiltroAprendizado = 'todos' | 'aprendidos' | 'so-estudados' | 'revisao' | 'prioridade'

export function passaNoFiltro(l: LinhaEdital | undefined, f: FiltroAprendizado): boolean {
  if (f === 'todos') return true
  if (!l) return false
  if (f === 'aprendidos') return l.aprendizado === 'aprendido'
  if (f === 'so-estudados') return l.aprendizado === 'estudado'
  if (f === 'revisao') return l.revisoes > 0
  return l.prioridade === 'alta'
}

export interface ResumoEdital {
  total: number
  aprendidos: number
  soEstudados: number
  naoVistos: number
  comRevisaoPendente: number
  /** Soma do ganho estimado dos itens ainda abaixo da meta (pontos possíveis); só itens com incidência. */
  pontosPossiveis: number
}

export function resumoDoEdital(itens: { n: number }[], linhas: Map<number, LinhaEdital>): ResumoEdital {
  const r: ResumoEdital = { total: itens.length, aprendidos: 0, soEstudados: 0, naoVistos: 0, comRevisaoPendente: 0, pontosPossiveis: 0 }
  for (const i of itens) {
    const l = linhas.get(i.n)
    if (!l) {
      r.naoVistos++
      continue
    }
    if (l.aprendizado === 'aprendido') r.aprendidos++
    else if (l.aprendizado === 'estudado') r.soEstudados++
    else r.naoVistos++
    if (l.revisoes > 0) r.comRevisaoPendente++
    r.pontosPossiveis += l.assunto.ganho
  }
  return r
}
