import type { EstadoApp } from './tipos'
import { limparCausasSemLog } from './causasErros'

// Zerar os registros do plano ativo, mantendo a estrutura (matérias, edital, horas,
// provas, lembretes e anotações). Cada parte pode ser zerada à parte.

export type ParteZerar = 'estudos' | 'questoes' | 'simulados' | 'giros' | 'edital'

export const PARTES_ZERAR: { id: ParteZerar; nome: string; detalhe: string; padrao: boolean }[] = [
  { id: 'estudos', nome: 'Estudos', detalhe: 'Sessões registradas, minutos do ciclo atual e revisões agendadas.', padrao: true },
  { id: 'questoes', nome: 'Questões', detalhe: 'Log de questões, leituras do Tec e caderno de erros.', padrao: true },
  { id: 'simulados', nome: 'Simulados', detalhe: 'Simulados lançados.', padrao: true },
  { id: 'giros', nome: 'Ciclos', detalhe: 'Histórico de ciclos fechados. O ciclo volta a ser o 1, começando hoje.', padrao: true },
  { id: 'edital', nome: 'Progresso do edital', detalhe: 'Marcações de visto e revisado. Os itens do edital ficam.', padrao: false },
]

export interface ContagemZerar {
  estudos: number
  questoes: number
  simulados: number
  giros: number
  edital: number
}

/** Quantos registros cada parte tem hoje, para mostrar antes de zerar. */
export function contarRegistros(e: EstadoApp): ContagemZerar {
  const minutosGiro = Object.values(e.giro.marcacoes).some((m) => m.nucleo + m.cauda + m.revisao + (m.aula ?? 0) > 0) || e.giro.errosMin > 0
  return {
    estudos: (e.sessoes ?? []).length + (e.agendadas ?? []).length + (minutosGiro && !(e.sessoes ?? []).length ? 1 : 0),
    questoes: e.log.length,
    simulados: (e.simulados ?? []).length,
    giros: e.historico.length,
    edital: Object.keys(e.edital).length,
  }
}

export function zerarRegistros(e: EstadoApp, partes: ParteZerar[], hoje: string): EstadoApp {
  const z = new Set(partes)
  if (!z.size) return e
  let n: EstadoApp = { ...e }
  if (z.has('estudos')) {
    n = { ...n, sessoes: [], agendadas: [], horasHoje: null, giro: { ...n.giro, marcacoes: {}, errosMin: 0 } }
  }
  if (z.has('questoes')) {
    n = { ...n, log: [], causasErros: undefined, causasCaderno: undefined, historicoBase: undefined, importacoes: [], tecBase: undefined, tecPlanilhaEm: undefined, errosTec: { leitura: '', materias: [], topicos: [] } }
  }
  if (z.has('simulados')) n = { ...n, simulados: [] }
  if (z.has('giros')) {
    n = {
      ...n,
      historico: [],
      giro: { ...n.giro, numero: 1, inicio: hoje },
      // As sessões do giro atual passam a contar no giro 1; as de giros antigos ficam só no histórico.
      sessoes: (n.sessoes ?? []).map((s) => ({ ...s, giro: s.giro === e.giro.numero ? 1 : 0 })),
    }
  }
  if (z.has('edital')) n = { ...n, edital: {} }
  return { ...n, atualizadoEm: new Date().toISOString() }
}

export interface OpcoesZerarQuestoes {
  /** Só desta matéria; ausente = todas. */
  materiaId?: string
  /** Também esquece o ponto de partida do Tec (a próxima planilha volta a lançar tudo). Padrão: sim. */
  tecBase?: boolean
}

/** Quantas linhas e questões o Log tem (de uma matéria ou de todas). */
export function contarQuestoes(e: EstadoApp, materiaId?: string): { linhas: number; questoes: number } {
  const ls = materiaId ? e.log.filter((l) => l.materiaId === materiaId) : e.log
  return { linhas: ls.length, questoes: ls.reduce((s, l) => s + l.resolvidas, 0) }
}

/**
 * Zera só as questões lançadas no Log (de uma matéria ou de todas), sem mexer em
 * estudos, simulados, giros, edital nem no caderno de erros. Por padrão o ponto de
 * partida do Tec também sai, para a próxima planilha lançar de novo tudo o que o Tec tem.
 */
export function zerarQuestoes(e: EstadoApp, op: OpcoesZerarQuestoes = {}): EstadoApp {
  const { materiaId, tecBase = true } = op
  const nomeDa = materiaId ? e.materias.find((m) => m.id === materiaId)?.nome : undefined
  const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  const log = materiaId ? e.log.filter((l) => l.materiaId !== materiaId) : []
  const historicoBase = materiaId
    ? e.historicoBase?.filter((h) => !nomeDa || semAcento(h.materia) !== semAcento(nomeDa))
    : undefined
  let n: EstadoApp = limparCausasSemLog({ ...e, log, historicoBase: historicoBase?.length ? historicoBase : undefined })
  if (n.causasErros?.length && (materiaId || !log.length)) n = { ...n, causasErros: materiaId ? n.causasErros.filter((c) => c.materiaId !== materiaId) : undefined }
  if (n.causasCaderno?.length && (materiaId || !log.length)) {
    const ficam = materiaId ? n.causasCaderno.filter((c) => c.materiaId !== materiaId) : []
    n = { ...n, causasCaderno: ficam.length ? ficam : undefined }
  }
  if (tecBase && e.tecBase) {
    const base = materiaId ? Object.fromEntries(Object.entries(e.tecBase).filter(([k]) => !k.startsWith(materiaId + '|'))) : {}
    n = { ...n, tecBase: Object.keys(base).length ? base : undefined, tecPlanilhaEm: Object.keys(base).length ? n.tecPlanilhaEm : undefined }
  }
  return { ...n, atualizadoEm: new Date().toISOString() }
}
