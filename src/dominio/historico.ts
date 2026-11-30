import { diasEntre } from './datas'
import { totais } from './log'
import type { EstadoApp, LogQuestao } from './tipos'

export interface LinhaHistorico {
  numero: number
  inicio: string
  fim: string // fechamento, ou hoje no giro em andamento
  emAndamento: boolean
  dias: number | null
  concluidas: number | null
  totalMaterias: number
  questoes: number
  acerto: number | null
  erros: string // "11 dias" (planilha), "9/11 matérias" (app até a v7) ou "85 min" (app)
  revisao: string
}

/** Questões do Log entre o início (inclusive) e o fechamento (exclusive) do giro. */
export function logDoGiro(log: LogQuestao[], inicio: string, fim: string | null): LogQuestao[] {
  return log.filter((l) => (!inicio || l.data >= inicio) && (fim === null || l.data < fim))
}

const contaDias = (n: number) => `${n} dia${n === 1 ? '' : 's'}`

/** Planilha: dias; app até a v7: matérias marcadas; app a partir da v8: minutos. */
function resumoFrente(dias: number | undefined, minutos: number | undefined, materias: number | undefined, total: number): string {
  if (dias !== undefined) return contaDias(dias)
  if (minutos !== undefined) return `${minutos} min`
  return `${materias ?? 0}/${total} matérias`
}

export function linhasDoHistorico(estado: EstadoApp, hoje: string, concluidasAgora: number, totalAgora: number): LinhaHistorico[] {
  const fechados = estado.historico.map((g): LinhaHistorico => {
    const t = totais(logDoGiro(estado.log, g.inicio, g.fechamento))
    return {
      numero: g.numero,
      inicio: g.inicio,
      fim: g.fechamento,
      emAndamento: false,
      dias: g.inicio ? diasEntre(g.inicio, g.fechamento) : null,
      concluidas: g.concluidas ?? null,
      totalMaterias: g.totalMaterias,
      questoes: t.resolvidas,
      acerto: t.pct,
      erros: resumoFrente(g.diasErros, g.errosMin, g.materiasComErros, g.totalMaterias),
      revisao: resumoFrente(g.diasRevisao, g.revisaoMin, g.materiasComRevisao, g.totalMaterias),
    }
  })
  const t = totais(logDoGiro(estado.log, estado.giro.inicio, null))
  const atual: LinhaHistorico = {
    numero: estado.giro.numero,
    inicio: estado.giro.inicio,
    fim: hoje,
    emAndamento: true,
    dias: diasEntre(estado.giro.inicio, hoje),
    concluidas: concluidasAgora,
    totalMaterias: totalAgora,
    questoes: t.resolvidas,
    acerto: t.pct,
    erros: `${estado.giro.errosMin ?? 0} min`,
    revisao: `${Object.values(estado.giro.marcacoes).reduce((soma, m) => soma + (m?.revisao ?? 0), 0)} min`,
  }
  return [...fechados, atual]
}

export function duracaoMedia(linhas: LinhaHistorico[]): number | null {
  const d = linhas.filter((l) => !l.emAndamento && l.dias !== null).map((l) => l.dias!)
  return d.length ? d.reduce((s, x) => s + x, 0) / d.length : null
}
