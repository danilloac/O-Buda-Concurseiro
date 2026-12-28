// Visão de Desempenho (redesign, etapa 4, seção 7): acerto no período e pontos de atenção por matéria.
// Só reúne o que o motor já calcula (acertoPorPeriodo, dominioDaMateria). Falta de dado nunca vira 0%.

import { somarDias } from './evolucao'
import { acertoPorPeriodo, type Comparacao, type Medida } from './indicadores'
import { dominioDaMateria, type Dominio } from './dominioMateria'
import type { EstadoApp, Materia } from './tipos'

export type PeriodoVisao = 7 | 30 | 'ciclo'

export interface JanelaVisao {
  periodo: PeriodoVisao
  de: string
  ate: string
  rotulo: string
}

export function janelaDaVisao(e: Pick<EstadoApp, 'giro'>, hoje: string, periodo: PeriodoVisao): JanelaVisao {
  if (periodo === 'ciclo') {
    const ini = /^\d{4}-\d{2}-\d{2}$/.test(e.giro.inicio) && e.giro.inicio <= hoje ? e.giro.inicio : hoje
    return { periodo, de: ini, ate: hoje, rotulo: `ciclo ${e.giro.numero}` }
  }
  return { periodo, de: somarDias(hoje, 1 - periodo), ate: hoje, rotulo: `últimos ${periodo} dias` }
}

export interface AcertoDaVisao {
  medida: Medida
  /** Só nos períodos de 7 e 30 dias (o ciclo não tem período anterior de mesmo tamanho). */
  comparacao: Comparacao | null
  aviso: string | null
}

export function acertoDaVisao(e: Pick<EstadoApp, 'log' | 'giro'>, hoje: string, periodo: PeriodoVisao): AcertoDaVisao {
  if (periodo === 'ciclo') {
    const j = janelaDaVisao(e, hoje, 'ciclo')
    const ls = e.log.filter((l) => l.data >= j.de && l.data <= j.ate)
    const n = ls.reduce((s, l) => s + l.resolvidas, 0)
    const ac = ls.reduce((s, l) => s + l.acertos, 0)
    return { medida: { valor: n > 0 ? ac / n : null, n }, comparacao: null, aviso: n > 0 ? 'O ciclo não tem período anterior de mesmo tamanho: sem comparação.' : 'Sem questões neste ciclo.' }
  }
  const c = acertoPorPeriodo(e.log, hoje, periodo).comparacao
  return { medida: c.atual, comparacao: c, aviso: c.aviso }
}

export interface MateriaNaVisao {
  materia: Materia
  dominio: Dominio
}

export interface DominioDasMaterias {
  /** Crítico ou fraco, do mais fraco ao menos fraco (pelo domínio estimado). */
  atencao: MateriaNaVisao[]
  /** Sem questões suficientes: ficam à parte, sem número. */
  semDiagnostico: MateriaNaVisao[]
  diagnosticadas: number
  /** Diagnosticadas com domínio estimado na meta de acerto ou acima. */
  naMeta: number
  total: number
}

export function dominioDasMaterias(e: Pick<EstadoApp, 'log' | 'historicoBase' | 'parametros' | 'materias'> & Partial<Pick<EstadoApp, 'sessoes'>>, hoje: string): DominioDasMaterias {
  const linhas = e.materias.map((materia) => ({ materia, dominio: dominioDaMateria(e, materia, hoje) }))
  const diag = linhas.filter((l) => l.dominio.estado !== 'Não diagnosticado')
  return {
    atencao: diag.filter((l) => l.dominio.estado === 'Crítico' || l.dominio.estado === 'Fraco').sort((a, b) => a.dominio.estimado - b.dominio.estimado),
    semDiagnostico: linhas.filter((l) => l.dominio.estado === 'Não diagnosticado'),
    diagnosticadas: diag.length,
    naMeta: diag.filter((l) => l.dominio.estimado >= e.parametros.metaAcerto).length,
    total: linhas.length,
  }
}
