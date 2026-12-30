import { provasDoPlano } from './cartaoProva'
import { novoConcurso } from './config'
import { materiaPeloNome } from './edital'
import type { BaseHistorica, ConfigConcursos, EstadoApp, LogQuestao, Parametros } from './tipos'
import { perfilNeutro, type PerfilAprendizagem } from './aprendizado/perfil'

// Vários planos de estudo (um por edital). Cada plano é um EstadoApp completo; o app
// trabalha sempre com o plano ativo e guarda os outros ao lado. Na nuvem e no aparelho
// tudo vai num documento só: o plano ativo no topo (como antes) e os outros em
// `outrosPlanos`, para que uma versão antiga do app, ainda em cache, continue lendo.

export interface Cofre {
  atual: EstadoApp
  outros: EstadoApp[]
  /** Estudo para vários concursos: quais planos juntos, prioridade e ligações de assuntos. Ausente = um concurso por vez. */
  concursos?: ConfigConcursos
  /** Perfil de aprendizagem da pessoa (preferências de métodos): vale para todos os planos. Sempre preenchido ao ler um documento salvo. */
  perfil?: PerfilAprendizagem
}

export type Armazenado = EstadoApp & { outrosPlanos?: EstadoApp[]; concursos?: ConfigConcursos; perfil?: PerfilAprendizagem }

export const novoPlanoId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Garante que o plano tem id (estados antigos não tinham). */
export function comId(e: EstadoApp): EstadoApp {
  return e.planoId ? e : { ...e, planoId: 'principal' }
}

export function serializar(c: Cofre): Armazenado {
  return { ...c.atual, outrosPlanos: c.outros, ...(c.concursos ? { concursos: c.concursos } : {}), ...(c.perfil ? { perfil: c.perfil } : {}) }
}

/** Separa o documento salvo em plano ativo e outros. `migrar` atualiza cada plano. */
export function desserializar(bruto: unknown, migrar: (x: unknown) => EstadoApp): Cofre {
  const { outrosPlanos, concursos, perfil, ...resto } = (bruto ?? {}) as Partial<Armazenado>
  const atual = comId(migrar(resto))
  const outros = (Array.isArray(outrosPlanos) ? outrosPlanos : [])
    .map((o, i) => {
      const e = migrar(o)
      return e.planoId ? e : { ...e, planoId: `antigo-${i}` }
    })
    .filter((o) => o.planoId !== atual.planoId)
  // Documento antigo, sem perfil: nasce um perfil neutro (uma vez; depois ele é lido como está). Nada é presumido.
  return { atual, outros, ...(concursos ? { concursos } : {}), perfil: perfilValido(perfil) ?? perfilNeutro(atual.criadoEm ?? (atual.atualizadoEm ?? '').slice(0, 10)) }
}

function perfilValido(p: unknown): PerfilAprendizagem | null {
  const x = p as Partial<PerfilAprendizagem> | null | undefined
  if (!x || typeof x !== 'object' || x.versao !== 1 || !Array.isArray(x.preferencias)) return null
  const neutro = perfilNeutro(typeof x.criadoEm === 'string' ? x.criadoEm : '')
  // Campos que faltarem (versões futuras ou arquivo incompleto) voltam ao padrão neutro, sem perder o resto.
  const familias = new Set(['auditiva', 'visual-consulta', 'visual-producao', 'teorica', 'ativa', 'questoes', 'pratica', 'personalizada'])
  const adequacao = x.adequacao && typeof x.adequacao === 'object' && !Array.isArray(x.adequacao)
    ? Object.fromEntries(Object.entries(x.adequacao).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).filter((f): f is string => typeof f === 'string' && familias.has(f))]))
    : undefined
  const { adequacao: _a, ...semAdequacao } = x as PerfilAprendizagem
  void _a
  return { ...neutro, ...semAdequacao, ...(adequacao && Object.keys(adequacao).length ? { adequacao: adequacao as PerfilAprendizagem['adequacao'] } : {}), personalizados: x.personalizados ?? [], ajustes: x.ajustes ?? {}, respostas: x.respostas ?? {}, contextosAudio: x.contextosAudio ?? [], experimentacao: x.experimentacao ?? neutro.experimentacao }
}

/** Todos os planos, o ativo primeiro e os outros na ordem em que foram criados. */
export const todosOsPlanos = (c: Cofre): EstadoApp[] => [c.atual, ...c.outros]

export const estaEmEspera = (e: EstadoApp): boolean => e.emEspera === true

/** Os planos que não estão em espera (o ativo primeiro). */
export const planosSemEspera = (c: Cofre): EstadoApp[] => todosOsPlanos(c).filter((e) => !estaEmEspera(e))

/** Os planos em espera, na ordem em que estão guardados. */
export const planosEmEspera = (c: Cofre): EstadoApp[] => c.outros.filter(estaEmEspera)

/** Plano que pode ser ativo no lugar do atual: o primeiro dos outros que não está em espera. */
export const candidatoAAtivo = (c: Cofre): EstadoApp | undefined => c.outros.find((o) => !estaEmEspera(o))

export function trocarPlano(c: Cofre, id: string): Cofre {
  if (c.atual.planoId === id) return c
  const alvo = c.outros.find((o) => o.planoId === id)
  // Plano em espera não vira ativo: antes é preciso retomá-lo.
  if (!alvo || estaEmEspera(alvo)) return c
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
    // O próximo ativo é o primeiro que não está em espera; sem ele, o plano ativo não se apaga.
    const proximo = candidatoAAtivo(c)
    if (!proximo) return c
    return { ...c, atual: proximo, outros: c.outros.filter((o) => o !== proximo), concursos: semPlano(c.concursos, id) }
  }
  return { ...c, outros: c.outros.filter((o) => o.planoId !== id), concursos: semPlano(c.concursos, id) }
}

/** Tira o plano do grupo de concursos em foco (ele continua guardado, com prioridade e ligações). */
function foraDoFoco(k: ConfigConcursos | undefined, id: string): ConfigConcursos | undefined {
  if (!k || !k.emFoco.includes(id)) return k
  return { ...k, emFoco: k.emFoco.filter((x) => x !== id) }
}

/**
 * Deixa o plano em espera: nada é apagado, ele só sai do foco e deixa de poder ser o ativo.
 * Pôr o plano ativo em espera exige outro plano (que não esteja em espera) para ficar no lugar:
 * `novoAtivoId`, ou o primeiro disponível. Sem outro, nada muda: sempre sobra um ativo.
 */
export function colocarEmEspera(c: Cofre, id: string, novoAtivoId?: string): Cofre {
  const marca = (e: EstadoApp): EstadoApp => ({ ...e, emEspera: true })
  if (c.atual.planoId === id) {
    const proximo = (novoAtivoId ? c.outros.find((o) => o.planoId === novoAtivoId && !estaEmEspera(o)) : undefined) ?? candidatoAAtivo(c)
    if (!proximo) return c
    return { ...c, atual: proximo, outros: [...c.outros.filter((o) => o !== proximo), marca(c.atual)], concursos: foraDoFoco(c.concursos, id) }
  }
  const alvo = c.outros.find((o) => o.planoId === id)
  if (!alvo || estaEmEspera(alvo)) return c
  return { ...c, outros: c.outros.map((o) => (o === alvo ? marca(o) : o)), concursos: foraDoFoco(c.concursos, id) }
}

/** Tira o plano da espera. Ele volta como era; continua fora do foco até a pessoa marcá-lo de novo. */
export function retomarPlano(c: Cofre, id: string): Cofre {
  const alvo = c.outros.find((o) => o.planoId === id)
  if (!alvo || !estaEmEspera(alvo)) return c
  const { emEspera: _fora, ...livre } = alvo
  return { ...c, outros: c.outros.map((o) => (o === alvo ? livre : o)) }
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
    // Plano novo nasce sem provas anteriores: trazer as de outro plano só por escolha explícita (Central > Provas > Aproveitar de outro plano).
    provasAnteriores: undefined,
    criterioProvas: undefined,
    incidenciaEmprestada: undefined,
    decisoesAssuntos: undefined,
    ultimaRetiradaDeProvas: undefined,
    ultimaRefacaoDeFontes: undefined,
    quadros: undefined,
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
  emEspera: boolean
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
    emEspera: estaEmEspera(e),
  }
}
