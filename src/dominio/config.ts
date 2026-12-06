import type { EstadoApp, Lembrete, Materia, Parametros, Prova } from './tipos'

export function alterarParametros(e: EstadoApp, patch: Partial<Parametros>): EstadoApp {
  return { ...e, parametros: { ...e.parametros, ...patch } }
}

/** Gera um id curto a partir do nome, sem repetir os existentes. */
export function idDoNome(nome: string, existentes: string[]): string {
  const base =
    nome
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'item'
  let id = base
  for (let i = 2; existentes.includes(id); i++) id = `${base}-${i}`
  return id
}

/** Muda uma matéria. Entrar ou sair do giro também ajusta a ordem do ciclo. */
export function alterarMateria(e: EstadoApp, id: string, patch: Partial<Omit<Materia, 'id'>>): EstadoApp {
  const materias = e.materias.map((m) => (m.id === id ? { ...m, ...patch } : m))
  let ordem = e.giro.ordem
  if (patch.entraNoGiro === true && !ordem.includes(id)) ordem = [...ordem, id]
  if (patch.entraNoGiro === false) ordem = ordem.filter((x) => x !== id)
  return { ...e, materias, giro: { ...e.giro, ordem } }
}

export function novaMateria(e: EstadoApp, nome: string): EstadoApp {
  const limpo = nome.trim()
  if (!limpo) return e
  const id = idDoNome(limpo, e.materias.map((m) => m.id))
  const m = materiaNova(id, limpo, true)
  return { ...e, materias: [...e.materias, m], giro: { ...e.giro, ordem: [...e.giro.ordem, id] } }
}

/** Matéria com peso padrão (1 item do edital, bloco de Específicos), nível automático. */
export function materiaNova(id: string, nome: string, entraNoGiro: boolean, itensEdital = 1): Materia {
  return { id, nome, entraNoGiro, nivel: 'Dificuldade', nivelAuto: true, temCauda: false, itensEdital, pesoBloco: 2, questoesProva: null }
}

/** Divisão do tempo: as três partes precisam somar 100%. Devolve a mensagem do problema. */
export function validarDivisao(p: Pick<Parametros, 'pctErros' | 'pctIneditas' | 'pctRevisao'>): string | null {
  const soma = Math.round((p.pctErros + p.pctIneditas + p.pctRevisao) * 100)
  if (soma !== 100) return `Erros, inéditas e revisão somam ${soma}%. Ajuste para dar 100%.`
  return null
}

export function salvarProva(e: EstadoApp, p: Omit<Prova, 'id'> & { id?: string }): EstadoApp {
  const id = p.id ?? idDoNome(p.nome, e.provas.map((x) => x.id))
  const prova: Prova = { id, nome: p.nome.trim(), banca: p.banca.trim(), data: p.data, ...(typeof p.naHoje === 'boolean' ? { naHoje: p.naHoje } : {}) }
  const existe = e.provas.some((x) => x.id === id)
  const provas = existe ? e.provas.map((x) => (x.id === id ? prova : x)) : [...e.provas, prova]
  return { ...e, provas: ordenarProvas(provas) }
}

/** Provas por data; as de pré-edital (sem data) vão para o fim. */
export function ordenarProvas(provas: Prova[]): Prova[] {
  return [...provas].sort((a, b) => (a.data ? 0 : 1) - (b.data ? 0 : 1) || a.data.localeCompare(b.data))
}

export const removerProva = (e: EstadoApp, id: string): EstadoApp => ({ ...e, provas: e.provas.filter((p) => p.id !== id) })

export function novoLembrete(e: EstadoApp, nome: string, nota = ''): EstadoApp {
  if (!nome.trim()) return e
  const l: Lembrete = { id: idDoNome(nome, e.lembretes.map((x) => x.id)), nome: nome.trim(), nota: nota.trim(), feito: false }
  return { ...e, lembretes: [...e.lembretes, l] }
}

export const alterarLembrete = (e: EstadoApp, id: string, patch: Partial<Omit<Lembrete, 'id'>>): EstadoApp => ({
  ...e,
  lembretes: e.lembretes.map((l) => (l.id === id ? { ...l, ...patch } : l)),
})

export const removerLembrete = (e: EstadoApp, id: string): EstadoApp => ({ ...e, lembretes: e.lembretes.filter((l) => l.id !== id) })

export interface OpcoesNovoConcurso {
  nome: string
  manterMaterias: boolean
  manterParametros: boolean
  manterProvas: boolean
}

/**
 * Começa um concurso do zero: apaga Log, revisão, histórico, caderno de erros e o
 * progresso no edital, e abre o Giro 1 hoje. Matérias, parâmetros e provas ficam se pedido.
 */
export function novoConcurso(e: EstadoApp, o: OpcoesNovoConcurso, hoje: string, padrao: Parametros): EstadoApp {
  const materias = o.manterMaterias ? e.materias : []
  const nome = o.nome.trim()
  const base = o.manterParametros ? e.parametros : padrao
  return {
    ...e,
    parametros: { ...base, concurso: nome || base.concurso },
    provas: o.manterProvas ? e.provas : [],
    materias,
    giro: { numero: 1, inicio: hoje, ordem: materias.filter((m) => m.entraNoGiro).map((m) => m.id), marcacoes: {}, errosMin: 0 },
    historico: [],
    revisao: [],
    lembretes: e.lembretes.map((l) => ({ ...l, feito: false })),
    log: [],
    errosTec: { leitura: '', materias: [], topicos: [] },
    editalItens: [],
    edital: {},
    importacoes: [],
    horasHoje: null,
    notaSimulada: undefined,
  }
}
