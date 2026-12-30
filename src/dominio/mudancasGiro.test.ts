import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { metasDoGiro, nivelDaMateria } from './giro'
import { mudancasDoGiro } from './mudancasGiro'
import type { EstadoApp } from './tipos'

const INICIO = '2026-12-14'

const base = (): EstadoApp => {
  const e = estadoInicial()
  const materias = e.materias.map((m) => ({ ...m, nivelAuto: m.nivel === 'Lei seca' ? m.nivelAuto : true }))
  return { ...e, materias, log: [], historicoBase: [], giro: { ...e.giro, inicio: INICIO, marcacoes: {}, errosMin: 0 } }
}

describe('O que mudou ao fechar o ciclo', () => {
  it('sem questões no ciclo, nada muda', () => {
    const m = mudancasDoGiro(base())
    expect(m.trocaramNivel).toEqual([])
    expect(m.tempos).toEqual([])
  })

  it('matéria que cai abaixo de 70% vira difícil, ganha tempo e mexe nas outras', () => {
    const e = base()
    const alvo = e.materias.find((m) => m.entraNoGiro && m.nivel !== 'Lei seca')!
    const antes: EstadoApp = { ...e, log: [{ id: 'a', data: '2026-12-01', materiaId: alvo.id, topico: '', resolvidas: 10, acertos: 9, obs: '' }] }
    const depois: EstadoApp = {
      ...antes,
      log: [...antes.log, { id: 'b', data: '2026-12-15', materiaId: alvo.id, topico: '', resolvidas: 40, acertos: 20, obs: '' }],
    }
    expect(nivelDaMateria(alvo, antes.log)).toBe('Facilidade')
    expect(nivelDaMateria(alvo, depois.log)).toBe('Dificuldade')
    const m = mudancasDoGiro(depois)
    expect(m.trocaramNivel.map((x) => x.materia.id)).toEqual([alvo.id])
    const x = m.trocaramNivel[0]
    expect(x.questoesNoGiro).toBe(40)
    expect(x.acertoNoGiro).toBe(0.5)
    expect(x.depois.ideal).toBeGreaterThan(x.antes.ideal)
    // "depois" é exatamente o tempo do giro novo
    expect(x.depois.ideal).toBe(metasDoGiro(depois).get(alvo.id)!.ideal)
    expect(x.antes.ideal).toBe(metasDoGiro(antes).get(alvo.id)!.ideal)
    // a primeira da lista é a de maior diferença
    expect(m.tempos[0].materia.id).toBe(alvo.id)
  })
})
