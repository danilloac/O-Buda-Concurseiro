import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { dominioDaMateria, pontosPorHora, prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro, planoDoDia } from './giro'
import { tenhoPouco } from './tenhoMinutos'
import type { EstadoApp, LogQuestao } from './tipos'

const HOJE = '2026-12-28'
const base = (): EstadoApp => {
  const e = estadoInicial()
  return { ...e, giro: { ...e.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 }, sessoes: [], agendadas: [], revisao: [], log: [], historicoBase: [] }
}
const reg = (materiaId: string, resolvidas: number, acertos: number, data = '2026-12-20'): LogQuestao => ({
  id: `${materiaId}-${data}-${resolvidas}`,
  data,
  materiaId,
  topico: 't',
  resolvidas,
  acertos,
  obs: '',
})

describe('domínio da matéria', () => {
  it('sem questões: não diagnosticado, sem dados e provisório', () => {
    const e = base()
    const d = dominioDaMateria(e, e.materias[0], HOJE)
    expect(d.estado).toBe('Não diagnosticado')
    expect(d.confianca).toBe('sem dados')
    expect(d.provisorio).toBe(true)
    expect(d.observado).toBeNull()
  })

  it('100% em 2 questões não vale o mesmo que 90% em 100', () => {
    const e = base()
    const m = e.materias[0]
    const pouco = dominioDaMateria({ ...e, log: [reg(m.id, 2, 2)] }, m, HOJE)
    const muito = dominioDaMateria({ ...e, log: [reg(m.id, 100, 90)] }, m, HOJE)
    expect(pouco.observado).toBe(1)
    expect(pouco.estimado).toBeLessThan(muito.estimado)
    expect(pouco.confianca).toBe('baixa')
    expect(muito.confianca).toBe('alta')
    expect(muito.provisorio).toBe(false)
  })

  it('classifica pelo acerto estimado', () => {
    const e = base()
    const m = e.materias[0]
    const estado = (r: number, a: number) => dominioDaMateria({ ...e, log: [reg(m.id, r, a)] }, m, HOJE).estado
    expect(estado(40, 12)).toBe('Crítico')
    expect(estado(40, 22)).toBe('Fraco')
    expect(estado(40, 28)).toBe('Em desenvolvimento')
    expect(estado(60, 52)).toBe('Bom')
    expect(estado(100, 95)).toBe('Dominado')
    expect(estado(8, 8)).toBe('Bom') // pouca amostra não chega a Dominado
  })

  it('dominado e parado há mais de 14 dias vira em manutenção', () => {
    const e = base()
    const m = e.materias[0]
    expect(dominioDaMateria({ ...e, log: [reg(m.id, 100, 95, '2026-11-01')] }, m, HOJE).estado).toBe('Em manutenção')
  })

  it('o desempenho recente pesa mais que o antigo', () => {
    const e = base()
    const m = e.materias[0]
    const melhorando = dominioDaMateria({ ...e, log: [reg(m.id, 30, 12, '2026-10-01'), reg(m.id, 30, 24, '2026-12-27')] }, m, HOJE)
    const piorando = dominioDaMateria({ ...e, log: [reg(m.id, 30, 24, '2026-10-01'), reg(m.id, 30, 12, '2026-12-27')] }, m, HOJE)
    expect(melhorando.estimado).toBeGreaterThan(piorando.estimado)
    expect(melhorando.observado).toBe(piorando.observado)
  })
})

describe('prioridade por ganho de pontos', () => {
  it('é determinística e dá mais ganho a matéria fraca e pesada na prova', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const a = prioridadesDasMaterias(e, linhas, HOJE)
    const b = prioridadesDasMaterias(e, linhas, HOJE)
    expect([...a.values()].map((x) => x.porHora)).toEqual([...b.values()].map((x) => x.porHora))
    const pesada = [...a.values()].filter((p) => !p.foraDaProva).sort((x, y) => y.questoes - x.questoes)[0]
    const e2 = { ...e, log: [reg(pesada.materiaId, 60, 18)] }
    const depois = prioridadesDasMaterias(e2, linhas, HOJE).get(pesada.materiaId)!
    expect(depois.ganho).toBeGreaterThan(pesada.ganho)
    expect(depois.dominio.estado).toBe('Crítico')
  })

  it('matéria que já bate a meta não rende ganho', () => {
    const e = base()
    const id = e.materias[0].id
    const p = prioridadesDasMaterias({ ...e, log: [reg(id, 200, 190)] }, linhasDoGiro(e), HOJE).get(id)!
    expect(p.ganho).toBe(0)
  })

  it('o ganho escolhe as matérias do dia e ordena dentro de cada nível, mantendo os limites', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const pph = pontosPorHora(prioridadesDasMaterias(e, linhas, HOJE))
    const alvo = [...pph].sort((a, b) => a[1] - b[1])[0][0] // a de menor ganho
    const forcado = new Map(pph).set(alvo, 999)
    const p = planoDoDia(e, 4, linhas, 0, { erros: 0, revisao: 0 }, '2026-11-20', forcado)
    const nivel = linhas.find((l) => l.materia.id === alvo)!.nivel
    const mesmoNivel = p.materias.filter((m) => linhas.find((l) => l.materia.id === m.materia.id)!.nivel === nivel)
    expect(mesmoNivel[0].materia.id).toBe(alvo)
    expect(p.materias.length).toBeLessThanOrEqual(5)
    for (const m of p.materias) {
      expect(m.minutos).toBeLessThanOrEqual(60)
      expect(m.minutos).toBeGreaterThanOrEqual(15)
    }
  })

  it('sem pontos por hora o plano é o de antes (distância da meta, alternando níveis)', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const antes = planoDoDia(e, 4, linhas, 0, { erros: 0, revisao: 0 }, '2026-11-20')
    const igual = planoDoDia(e, 4, linhas, 0, { erros: 0, revisao: 0 }, '2026-11-20', undefined)
    expect(igual.materias.map((m) => m.materia.id)).toEqual(antes.materias.map((m) => m.materia.id))
  })
})

describe('textos do Por que esta?', () => {
  it('avisa quando é provisório', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const m = e.materias[0]
    const pr = prioridadesDasMaterias({ ...e, log: [reg(m.id, 3, 1)] }, linhas, HOJE)
    expect(tenhoPouco(pr.get(m.id)!)).toBe(true)
  })
})
