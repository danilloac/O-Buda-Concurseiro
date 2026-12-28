import { describe, expect, it } from 'vitest'
import { assuntosDoEstado } from './dominioAssunto'
import { pontosPorHora, prioridadesDasMaterias } from './dominioMateria'
import { analiseDaIncidencia } from './incidencia'
import { gruposAgendadas } from './agendadas'
import { blocosDaFila, feitoHoje, revisoesDeHoje, revisoesPendentes } from './blocosDoDia'
import { horasDoDiaReal, linhasDoGiro, oQueFazerAgora, planoDoDia, resumoDoGiro } from './giro'
import { calcularNota } from './notaSimulada'
import { filaDoDia } from './sessoes'
import { comTrt4, comTrt8, HOJE, plano } from './concursos.test.helpers'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp, LogQuestao, RevisaoAgendada, SessaoEstudo } from './tipos'

/**
 * LINHA DE BASE DO MOTOR (redesign UX/UI, etapa 1).
 *
 * Congela, com dados fictícios, o que o motor decide: ordem do Hoje, ganho por hora, incidência, nota simulada e revisões.
 * As etapas visuais do redesign (tokens, navegação, Hoje, foco, telas) não podem mudar nenhum destes números.
 * Se este teste quebrar numa tarefa só de visual, o visual mexeu no cálculo: desfaça. Se a regra de negócio mudou de propósito,
 * confira a mudança e atualize o snapshot com `npx vitest run -u src/dominio/linhaDeBase.test.ts`.
 */

const arredondar = (v: unknown): unknown => {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : String(v)
  if (v instanceof Map) return [...v.entries()].map(([k, x]) => [k, arredondar(x)])
  if (v instanceof Set) return [...v].map(arredondar)
  if (Array.isArray(v)) return v.map(arredondar)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, arredondar(x)]))
  return v
}

const prova = (id: string, banca: string, data: string, contagens: Record<number, number>): ProvaAnterior => ({
  id,
  concurso: '',
  banca,
  orgao: '',
  cargo: '',
  data,
  total: Object.values(contagens).reduce((a, b) => a + b, 0),
  anuladas: 0,
  anuladasNasContagens: 'nao',
  fonte: 'fixture',
  contagens,
  ativa: true,
  adicionadaEm: '2026-12-01',
})

let n = 0
const reg = (materiaId: string, data: string, resolvidas: number, acertos: number, topico = ''): LogQuestao => ({ id: `q${++n}`, data, materiaId, topico, resolvidas, acertos, obs: '' })
const ses = (materiaId: string, data: string, minutos: number, frente: SessaoEstudo['frente'] = 'nucleo'): SessaoEstudo => ({ id: `s${++n}`, data, materiaId, frente, minutos, topico: '', obs: '', origem: 'registro', giro: 0 })
const agenda = (id: string, materiaId: string, topico: string, data: string, status: RevisaoAgendada['status'] = 'pendente'): RevisaoAgendada => ({ id, materiaId, topico, estudadoEm: '2026-12-20', data, intervalo: 7, status })

/** Plano fictício: 2 concursos, 4 matérias, 2 provas anteriores, registros, sessões e revisões agendadas. Nada vem do banco real. */
function cenario(): EstadoApp {
  const e0 = comTrt8(comTrt4(plano()))
  const itens = e0.editalItens
  const porMateria = (id: string) => itens.filter((i) => i.materiaId === id).map((i) => i.n)
  const [p1, p2, p3] = porMateria('port')
  const [d1, d2] = porMateria('dir')
  const [t1, t2, t3] = porMateria('ti')
  return {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: { port: { nucleo: 60, cauda: 0, revisao: 0, aula: 0 } }, errosMin: 10 },
    provasAnteriores: [
      prova('a', 'FCC', '2025-06-01', { [p1]: 4, [p2]: 2, [d1]: 5, [t1]: 8, [t2]: 3 }),
      prova('b', 'Cebraspe', '2026-03-01', { [p1]: 3, [p3]: 3, [d2]: 4, [t1]: 6, [t3]: 5 }),
    ],
    log: [
      ...e0.log,
      reg('port', '2026-12-26', 15, 9, 'Sintaxe'),
      reg('ti', '2026-12-27', 12, 4, 'Redes'),
      reg('ti', '2026-12-27', 8, 7, 'Segurança'),
      reg('dir', '2026-12-10', 20, 18, 'Constitucional'),
      reg('mat', '2026-12-24', 10, 3, 'Porcentagem'),
    ],
    sessoes: [ses('port', '2026-12-28', 25), ses('ti', '2026-12-27', 40), ses('dir', '2026-12-26', 30)],
    agendadas: [agenda('r1', 'ti', 'Redes', '2026-12-26'), agenda('r2', 'dir', 'Constitucional', '2026-12-28'), agenda('r3', 'port', 'Sintaxe', '2027-01-02'), agenda('r4', 'mat', 'Porcentagem', '2026-12-20', 'feita')],
    revisao: [
      { id: 'tr1', materia: 'Tecnologia da Informação', topico: 'Redes', observacao: '', incidencia: 'Alta', acumulado: 0.4, status: 'Não compreendido', recorrente: true, entrouEm: '2026-12-15' },
    ] as unknown as EstadoApp['revisao'],
  }
}

describe('linha de base do motor (dados fictícios congelados)', () => {
  const e = cenario()
  const linhas = linhasDoGiro(e)

  it('ganho por hora de cada matéria e ordem de prioridade', () => {
    const prioridades = prioridadesDasMaterias(e, linhas, HOJE)
    const porHora = pontosPorHora(prioridades)
    expect(arredondar({ prioridades, porHora })).toMatchSnapshot()
  })

  it('ordem do Hoje: plano do dia e fila', () => {
    const horas = horasDoDiaReal(e, HOJE, HOJE)
    const feito = feitoHoje(e.sessoes, HOJE)
    const porHora = pontosPorHora(prioridadesDasMaterias(e, linhas, HOJE))
    const p = planoDoDia(e, 3, linhas, feito.ineditas, feito, HOJE, porHora)
    const resumo = resumoDoGiro(e, linhas)
    const urgencias = p.fase === 'descanso' ? [] : oQueFazerAgora(e, linhas, resumo, p.fase)
    const fila = filaDoDia(p, urgencias, e.materias[0].id, [], blocosDaFila(e, p, HOJE))
    const fila15 = filaDoDia(planoDoDia(e, 0.25, linhas, feito.ineditas, feito, HOJE, porHora), urgencias, e.materias[0].id, [], blocosDaFila(e, p, HOJE))
    expect(horas).toBeGreaterThanOrEqual(0)
    expect(arredondar({ plano: p, fila: fila.map((x) => [x.chave, x.frente, x.minutos]), fila15: fila15.map((x) => [x.chave, x.frente, x.minutos]) })).toMatchSnapshot()
  })

  it('incidência por assunto e domínio/ganho por assunto', () => {
    const inc = analiseDaIncidencia(e, HOJE)
    const assuntos = assuntosDoEstado(e, HOJE)
    expect(arredondar({ incidencia: inc.assuntos, cobertura: inc.cobertura, temProvas: inc.temProvas, escopo: inc.escopo })).toMatchSnapshot('incidencia')
    expect(arredondar([...assuntos.entries()].map(([id, m]) => [id, m.assuntos.map((a) => [a.n, a.ganho, a.dominio.estimado, a.incidencia.parte, a.incidencia.esperado])]))).toMatchSnapshot('assuntos')
  })

  it('nota simulada', () => {
    expect(arredondar(calcularNota(e, HOJE))).toMatchSnapshot()
  })

  it('revisões do dia e agendadas', () => {
    const pend = revisoesPendentes(e, HOJE)
    const hoje = revisoesDeHoje(e, 60, HOJE)
    expect(arredondar({ pendentes: pend.map((r) => [r.chave, r.origem, r.topico]), hoje: hoje.itens.map((r) => [r.chave, r.minutos]), grupos: gruposAgendadas(e, HOJE) })).toMatchSnapshot()
  })

  it('é determinístico: duas execuções, mesmo resultado', () => {
    const a = arredondar(calcularNota(cenario(), HOJE))
    const b = arredondar(calcularNota(cenario(), HOJE))
    expect(b).toEqual(a)
  })
})
