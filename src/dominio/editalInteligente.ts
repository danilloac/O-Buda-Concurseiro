import { diasEntre } from './datas'
import { assuntosDoEstado, ehAprendido, grupoDoAssunto, pontuacao, type Assunto, type GrupoMatriz } from './dominioAssunto'
import { statusDe } from './edital'
import { resolvedorDeEquivalencias } from './equivalencia'
import { MIN_DIAGNOSTICO } from './dominioMateria'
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
  etapa: Etapa
  marcos: Record<Exclude<Etapa, 'nao-estudado'>, MarcoEtapa>
  /** A etapa só existe porque foi marcada à mão (nenhum registro a confirma). */
  /** A pessoa marcou o item no edital (qualquer status além de Não visto), independente do que o Log mostra. */
  marcadoAMao: boolean
  soManual: boolean
  /** Contradição entre o que foi marcado e o que os registros mostram. */
  aviso: string | null
}

/**
 * Progresso do item no edital (seção 21), derivado dos registros e não só do que foi marcado à mão.
 * Cada marco vale `auto` (veio do Log, das sessões ou das revisões), `manual` (só o status marcado no edital) ou `false`.
 * A etapa é o marco mais alto alcançado; o status manual continua existindo e nunca é sobrescrito.
 */
export type Etapa = 'nao-estudado' | 'teoria' | 'questoes' | 'diagnostico' | 'revisado' | 'aprendido' | 'dominado'
export type MarcoEtapa = 'auto' | 'manual' | false

export const ETAPAS: { id: Etapa; nome: string; como: string }[] = [
  { id: 'nao-estudado', nome: 'Não estudado', como: 'Sem status marcado, sessões, questões nem revisões.' },
  { id: 'teoria', nome: 'Teoria estudada', como: 'Status marcado como Teoria (ou mais) ou aula/áudio registrado com este tópico.' },
  { id: 'questoes', nome: 'Questões realizadas', como: 'Há questões no Log ligadas a este item pela equivalência Tec × edital.' },
  { id: 'diagnostico', nome: 'Diagnóstico concluído', como: `Ao menos ${MIN_DIAGNOSTICO} questões: o domínio já pode ser calculado (ainda provisório).` },
  { id: 'revisado', nome: 'Revisado', como: 'Revisão agendada feita, sessão de revisão com este tópico ou status Revisado.' },
  { id: 'aprendido', nome: 'Aprendido', como: 'Domínio estimado na meta com confiança (não provisório).' },
  { id: 'dominado', nome: 'Dominado', como: 'Domínio na faixa de dominado (85%+ com 30 questões ou mais).' },
]
const ORDEM_ETAPA: Etapa[] = ['dominado', 'aprendido', 'revisado', 'diagnostico', 'questoes', 'teoria']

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
  const aula = new Set<number>()
  const sessaoRevisao = new Set<number>()
  const ultimoSessao = new Map<number, string>()
  for (const s of e.sessoes ?? []) {
    if (!s.materiaId || !s.topico.trim()) continue
    const item = resolver(s.materiaId, s.topico).item
    if (!item) continue
    minutos.set(item.n, (minutos.get(item.n) ?? 0) + s.minutos)
    if (s.frente === 'aula') aula.add(item.n)
    if (s.frente === 'revisao') sessaoRevisao.add(item.n)
    if (s.data > (ultimoSessao.get(item.n) ?? '')) ultimoSessao.set(item.n, s.data)
  }
  const pendentes = new Map<number, { total: number; atrasadas: number }>()
  const feitas = new Set<number>()
  for (const r of e.agendadas ?? []) {
    if (r.status === 'feita' && r.topico.trim()) {
      const f = resolver(r.materiaId, r.topico).item
      if (f) feitas.add(f.n)
    }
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
    const manual = statusDe(e.edital, a.n)
    const nivelManual = ['Não visto', 'Teoria', 'Questões', 'Revisado'].indexOf(manual)
    const d = a.dominio
    const marcos: LinhaEdital['marcos'] = {
      teoria: aula.has(a.n) ? 'auto' : nivelManual >= 1 ? 'manual' : false,
      questoes: d.resolvidas > 0 ? 'auto' : nivelManual >= 2 ? 'manual' : false,
      diagnostico: d.resolvidas >= MIN_DIAGNOSTICO ? 'auto' : false,
      revisado: feitas.has(a.n) || sessaoRevisao.has(a.n) ? 'auto' : nivelManual >= 3 ? 'manual' : false,
      aprendido: ehAprendido(a, meta) ? 'auto' : false,
      dominado: d.estado === 'Dominado' || d.estado === 'Em manutenção' ? 'auto' : false,
    }
    const etapa = ORDEM_ETAPA.find((x) => marcos[x as keyof typeof marcos]) ?? 'nao-estudado'
    const aviso =
      nivelManual >= 3 && d.resolvidas >= MIN_DIAGNOSTICO && (d.estado === 'Crítico' || d.estado === 'Fraco')
        ? `Marcado como revisado, mas o acerto estimado é ${Math.round(d.estimado * 100)}% (${d.estado.toLowerCase()}): o item continua pedindo trabalho.`
        : nivelManual >= 2 && d.resolvidas === 0 && !a.topicosTec.length
          ? 'Marcado com questões, mas nenhum registro do Log está ligado a este item (confira em Tec × edital).'
          : null
    out.set(a.n, {
      etapa,
      marcos,
      marcadoAMao: nivelManual >= 1,
      soManual: etapa !== 'nao-estudado' && marcos[etapa as keyof typeof marcos] === 'manual',
      aviso,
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
  /** Itens que você marcou à mão como vistos (qualquer status além de Não visto). */
  marcadosAMao: number
  /** Itens com evidência registrada: questões no Log ligadas ao item ou sessões de estudo com o tópico. */
  comEvidencia: number
  /** Itens com questões do Log ligadas (medido, não marcado). */
  comQuestoes: number
  /** Soma do ganho estimado dos itens ainda abaixo da meta (pontos possíveis); só itens com incidência. */
  pontosPossiveis: number
}

export function resumoDoEdital(itens: { n: number }[], linhas: Map<number, LinhaEdital>): ResumoEdital {
  const r: ResumoEdital = { total: itens.length, aprendidos: 0, soEstudados: 0, naoVistos: 0, comRevisaoPendente: 0, marcadosAMao: 0, comEvidencia: 0, comQuestoes: 0, pontosPossiveis: 0 }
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
    if (l.marcadoAMao) r.marcadosAMao++
    if (l.assunto.dominio.resolvidas > 0 || l.minutos > 0) r.comEvidencia++
    if (l.assunto.dominio.resolvidas > 0) r.comQuestoes++
    r.pontosPossiveis += l.assunto.ganho
  }
  return r
}
