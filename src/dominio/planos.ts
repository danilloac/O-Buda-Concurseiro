import { provasDoPlano } from './cartaoProva'
import { novoConcurso } from './config'
import { materiaPeloNome } from './edital'
import type { BaseHistorica, ConfigConcursos, EstadoApp, LogQuestao, Parametros } from './tipos'

// Vários planos de estudo (um por edital). Cada plano é um EstadoApp completo; o app
// trabalha sempre com o plano ativo e guarda os outros ao lado. Na nuvem e no aparelho
// tudo vai num documento só: o plano ativo no topo (como antes) e os outros em
// `outrosPlanos`, para que uma versão antiga do app, ainda em cache, continue lendo.

export interface Cofre {
  atual: EstadoApp
  outros: EstadoApp[]
  /** Estudo para vários concursos: quais planos juntos, prioridade e ligações de assuntos. Ausente = um concurso por vez. */
  concursos?: ConfigConcursos
}

export type Armazenado = EstadoApp & { outrosPlanos?: EstadoApp[]; concursos?: ConfigConcursos }

export const novoPlanoId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Garante que o plano tem id (estados antigos não tinham). */
export function comId(e: EstadoApp): EstadoApp {
  return e.planoId ? e : { ...e, planoId: 'principal' }
}

export function serializar(c: Cofre): Armazenado {
  return { ...c.atual, outrosPlanos: c.outros, ...(c.concursos ? { concursos: c.concursos } : {}) }
}

/** Separa o documento salvo em plano ativo e outros. `migrar` atualiza cada plano. */
export function desserializar(bruto: unknown, migrar: (x: unknown) => EstadoApp): Cofre {
  const { outrosPlanos, concursos, ...resto } = (bruto ?? {}) as Partial<Armazenado>
  const atual = comId(migrar(resto))
  const outros = (Array.isArray(outrosPlanos) ? outrosPlanos : [])
    .map((o, i) => {
      const e = migrar(o)
      return e.planoId ? e : { ...e, planoId: `antigo-${i}` }
    })
    .filter((o) => o.planoId !== atual.planoId)
  return { atual, outros, ...(concursos ? { concursos } : {}) }
}

/** Todos os planos, o ativo primeiro e os outros na ordem em que foram criados. */
export const todosOsPlanos = (c: Cofre): EstadoApp[] => [c.atual, ...c.outros]

export function trocarPlano(c: Cofre, id: string): Cofre {
  if (c.atual.planoId === id) return c
  const alvo = c.outros.find((o) => o.planoId === id)
  if (!alvo) return c
  return { ...c, atual: alvo, outros: [...c.outros.filter((o) => o.planoId !== id), c.atual] }
}

/** Tira de vários concursos tudo o que fala do plano apagado. */
function semPlano(k: ConfigConcursos | undefined, id: string): ConfigConcursos | undefined {
  if (!k) return k
  const { [id]: _fora, ...prioridade } = k.prioridade
  return { emFoco: k.emFoco.filter((x) => x !== id), prioridade, ligacoes: k.ligacoes.filter((l) => l.a.planoId !== id && l.b.planoId !== id) }
}

/** Apaga um plano. Apagar o ativo passa para o primeiro dos outros; o último plano não se apaga. */
export function apagarPlano(c: Cofre, id: string): Cofre {
  if (c.atual.planoId === id) {
    if (!c.outros.length) return c
    const [proximo, ...resto] = c.outros
    return { ...c, atual: proximo, outros: resto, concursos: semPlano(c.concursos, id) }
  }
  return { ...c, outros: c.outros.filter((o) => o.planoId !== id), concursos: semPlano(c.concursos, id) }
}

export function renomearPlano(c: Cofre, id: string, nome: string): Cofre {
  const muda = (e: EstadoApp) => (e.planoId === id ? { ...e, parametros: { ...e.parametros, concurso: nome } } : e)
  return { ...c, atual: muda(c.atual), outros: c.outros.map(muda) }
}

/** O que fazer com o histórico de questões do plano de origem ao criar um plano. */
export type UsoHistorico = 'trazer' | 'balancear' | 'nao'

export interface OpcoesNovoPlano {
  nome: string
  /** Plano de onde vêm matérias, horas e histórico. */
  origemId: string
  copiarMaterias: boolean
  copiarParametros: boolean
  historico: UsoHistorico
}

/** Acerto somado por matéria (pelo nome), para balancear um plano novo sem copiar o Log. */
export function baseHistorica(e: Pick<EstadoApp, 'log' | 'materias' | 'historicoBase'>): BaseHistorica[] {
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
  const soma = new Map<string, BaseHistorica>()
  for (const b of e.historicoBase ?? []) soma.set(b.materia, { ...b })
  for (const l of e.log) {
    const nome = nomes.get(l.materiaId) ?? l.materiaNome
    if (!nome) continue
    const g = soma.get(nome) ?? { materia: nome, resolvidas: 0, acertos: 0 }
    g.resolvidas += l.resolvidas
    g.acertos += l.acertos
    soma.set(nome, g)
  }
  return [...soma.values()].filter((b) => b.resolvidas > 0)
}

/** Linhas do Log que apontam para matéria inexistente, mas trazem o nome: liga à matéria de mesmo nome. */
export function religar(e: EstadoApp): EstadoApp {
  const ids = new Set(e.materias.map((m) => m.id))
  let mudou = false
  const log = e.log.map((l) => {
    if (ids.has(l.materiaId) || !l.materiaNome) return l
    const m = materiaPeloNome(e.materias, l.materiaNome)
    if (!m) return l
    mudou = true
    return { ...l, materiaId: m.id }
  })
  return mudou ? { ...e, log } : e
}

/** Monta o estado de um plano novo a partir de um plano existente. */
export function planoNovo(origem: EstadoApp, o: OpcoesNovoPlano, hoje: string, padrao: Parametros): EstadoApp {
  const base = novoConcurso(origem, { nome: o.nome, manterMaterias: o.copiarMaterias, manterParametros: o.copiarParametros, manterProvas: false }, hoje, padrao)
  const nomes = new Map(origem.materias.map((m) => [m.id, m.nome]))
  let log: LogQuestao[] = []
  let historicoBase: BaseHistorica[] | undefined
  if (o.historico === 'trazer') {
    log = origem.log.map((l) => ({ ...l, materiaNome: nomes.get(l.materiaId) ?? l.materiaNome }))
  } else if (o.historico === 'balancear') {
    historicoBase = baseHistorica(origem)
  }
  const e: EstadoApp = {
    ...base,
    planoId: novoPlanoId(),
    criadoEm: hoje,
    parametros: { ...base.parametros, concurso: o.nome.trim() || 'Novo plano' },
    // Ao trazer o histórico com as mesmas matérias, o caderno de erros do Tec continua valendo.
    errosTec: o.historico === 'trazer' && o.copiarMaterias ? origem.errosTec : base.errosTec,
    importacoes: o.historico === 'trazer' ? origem.importacoes : [],
    log,
    historicoBase,
    sessoes: [],
    agendadas: [],
    simulados: [],
    anotacoes: {},
    atualizadoEm: new Date().toISOString(),
  }
  return religar(e)
}

export interface ResumoPlano {
  id: string
  nome: string
  ativo: boolean
  materias: number
  noGiro: number
  questoes: number
  sessoes: number
  itensEdital: number
  giro: number
  proximaProva: { nome: string; data: string } | null
  criadoEm?: string
}

export function resumoDoPlano(e: EstadoApp, ativo: boolean, hoje: string): ResumoPlano {
  const prova = provasDoPlano(e.provas, e.parametros.concurso).filter((p) => p.data >= hoje).sort((a, b) => a.data.localeCompare(b.data))[0]
  return {
    id: e.planoId ?? 'principal',
    nome: e.parametros.concurso || 'Sem nome',
    ativo,
    materias: e.materias.length,
    noGiro: e.materias.filter((m) => m.entraNoGiro).length,
    questoes: e.log.reduce((s, l) => s + l.resolvidas, 0),
    sessoes: (e.sessoes ?? []).length,
    itensEdital: e.editalItens.length,
    giro: e.giro.numero,
    proximaProva: prova ? { nome: prova.nome, data: prova.data } : null,
    criadoEm: e.criadoEm,
  }
}
