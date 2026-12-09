import type { EstadoApp } from './tipos'

// Zerar os registros do plano ativo, mantendo a estrutura (matérias, edital, horas,
// provas, lembretes e anotações). Cada parte pode ser zerada à parte.

export type ParteZerar = 'estudos' | 'questoes' | 'simulados' | 'giros' | 'edital'

export const PARTES_ZERAR: { id: ParteZerar; nome: string; detalhe: string; padrao: boolean }[] = [
  { id: 'estudos', nome: 'Estudos', detalhe: 'Sessões registradas, minutos do giro atual e revisões agendadas.', padrao: true },
  { id: 'questoes', nome: 'Questões', detalhe: 'Log de questões, leituras do Tec e caderno de erros.', padrao: true },
  { id: 'simulados', nome: 'Simulados', detalhe: 'Simulados lançados.', padrao: true },
  { id: 'giros', nome: 'Giros', detalhe: 'Histórico de giros fechados. O giro volta a ser o 1, começando hoje.', padrao: true },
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
    n = { ...n, log: [], historicoBase: undefined, importacoes: [], tecBase: undefined, tecPlanilhaEm: undefined, errosTec: { leitura: '', materias: [], topicos: [] } }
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
