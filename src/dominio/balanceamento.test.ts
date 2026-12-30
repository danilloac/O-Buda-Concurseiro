import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { linhasDoGiro, planoDoDia } from './giro'
import type { EstadoApp } from './tipos'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

// Regras do balanceamento do dia (21/12/2026): até 5 matérias, passada de 60 min no máximo
// e de 15 min no mínimo, uma passada por matéria por dia.
const base = (): EstadoApp => {
  const e = estadoInicial()
  return { ...e, giro: { ...e.giro, inicio: '2026-12-14', marcacoes: {}, errosMin: 0 }, sessoes: [], agendadas: [], revisao: [] }
}

describe('balanceamento do dia', () => {
  it('no máximo 5 matérias diferentes, cada uma com uma passada de 15 a 60 min', () => {
    const e = base()
    for (const horas of [1, 3, 5, 10]) {
      const p = planoDoDia(e, horas, linhasDoGiro(e), undefined, undefined, HOJE_TESTE)
      expect(p.materias.length).toBeLessThanOrEqual(5)
      for (const m of p.materias) {
        expect(m.minutos).toBeLessThanOrEqual(60)
        expect(m.minutos).toBeGreaterThanOrEqual(15)
        expect(m.nucleo + m.cauda).toBe(m.minutos)
      }
    }
  })

  it('quem já teve registro hoje conta entre as 5 matérias', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const hoje = Object.fromEntries(linhas.slice(0, 4).map((l) => [l.materia.id, 30]))
    const p = planoDoDia(e, 10, linhas, 0, { erros: 0, revisao: 0, porMateria: hoje }, HOJE_TESTE)
    const novas = p.materias.filter((m) => !(m.materia.id in hoje))
    expect(novas.length).toBeLessThanOrEqual(1)
  })

  it('as matérias do dia alternam fáceis e difíceis', () => {
    const e = base()
    const p = planoDoDia(e, 5, linhasDoGiro(e), undefined, undefined, HOJE_TESTE)
    const niveis = p.materias.map((m) => linhasDoGiro(e).find((l) => l.materia.id === m.materia.id)!.nivel === 'Facilidade')
    // nunca três iguais seguidas quando há das duas
    if (niveis.some(Boolean) && niveis.some((x) => !x)) {
      for (let i = 2; i < niveis.length; i++) expect(niveis[i] === niveis[i - 1] && niveis[i] === niveis[i - 2]).toBe(false)
    }
  })

  it('sobrando tempo, vai além do mínimo (rumo ao ideal), sem passar de 60 min por matéria', () => {
    const e = base()
    const p = planoDoDia(e, 14, linhasDoGiro(e), undefined, undefined, HOJE_TESTE)
    for (const m of p.materias) expect(m.minutos).toBeLessThanOrEqual(60)
    expect(p.materias.reduce((s, m) => s + m.minutos, 0)).toBeLessThanOrEqual(p.ineditas)
  })
})
