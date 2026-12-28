import type { PrioridadeConcurso } from './tipos'

// Peso de um concurso nas prioridades: importância que a pessoa dá × urgência pela data da prova.
// Fica num arquivo próprio para o plano (vários concursos no mesmo plano) e a tela Concursos (vários planos) usarem a mesma conta.

export const FATOR_PRIORIDADE: Record<PrioridadeConcurso, number> = { baixa: 0.6, normal: 1, alta: 1.5 }
export const NOME_PRIORIDADE: Record<PrioridadeConcurso, string> = { baixa: 'Baixa', normal: 'Normal', alta: 'Alta' }

/** Quanto a proximidade da prova pesa: prova perto vale mais. Sem data = 1; prova que já passou = 0 (concurso encerrado). */
export function fatorUrgencia(dias: number | null): number {
  if (dias === null) return 1
  if (dias < 0) return 0
  if (dias <= 30) return 1.5
  if (dias <= 60) return 1.25
  if (dias <= 120) return 1.1
  return 1
}

