import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { conquistas, proximasConquistas } from './conquistas'
import { concluirDesafio, criarDesafio, desafioAtual, desafioPerdido, progressoDoDesafio, trocarDesafio, alvoDoDesafio } from './desafio'
import type { EstadoApp, LogQuestao } from './tipos'

const HOJE = '2026-12-10'
let n = 0
const q = (materiaId: string, topico: string, resolvidas: number, acertos: number, data = '2026-12-01'): LogQuestao => ({ id: `t${n++}`, data, materiaId, topico, resolvidas, acertos, obs: '' })

const base = (log: LogQuestao[] = []): EstadoApp => {
  const e = estadoInicial()
  return { ...e, log, sessoes: [], desafios: undefined, giro: { ...e.giro, numero: 3 } }
}

describe('Desafio do ciclo', () => {
  it('escolhe o tópico mais fraco e define o alvo', () => {
    const e = base()
    const [m1, m2] = e.materias.filter((m) => m.entraNoGiro)
    const com = { ...e, log: [q(m1.id, 'Crase', 10, 4), q(m2.id, 'Regência', 10, 6), q(m1.id, 'Ortografia', 10, 9)] }
    const d = desafioAtual(criarDesafio(com, HOJE))!
    expect(d.tipo).toBe('topico')
    expect(d.topico).toBe('Crase')
    expect(d.materiaId).toBe(m1.id)
    expect(d.meta).toBe(20)
    expect(d.alvo).toBeCloseTo(0.6) // 40% + 10 pontos = 50%, mas o piso é 60%
  })

  it('sem pontos fracos vira desafio de constância', () => {
    const e = criarDesafio(base(), HOJE)
    expect(desafioAtual(e)?.tipo).toBe('constancia')
  })

  it('só conta questões feitas depois da criação e cumpre ao bater questões e acerto', () => {
    const e0 = base()
    const m = e0.materias.filter((x) => x.entraNoGiro)[0]
    let e = criarDesafio({ ...e0, log: [q(m.id, 'Crase', 10, 4)] }, HOJE)
    const d = desafioAtual(e)!
    expect(progressoDoDesafio(e, d, HOJE).feito).toBe(0)
    e = { ...e, log: [...e.log, q(m.id, 'crase ', 20, 11, HOJE)] }
    const p = progressoDoDesafio(e, d, HOJE)
    expect(p.feito).toBe(20)
    expect(p.faltaAcerto).toBe(true) // 55% < 60%
    expect(p.faltaAcertos).toBeGreaterThan(0)
    expect(concluirDesafio(e, HOJE)).toBe(e)
    e = { ...e, log: [...e.log, q(m.id, 'Crase', 10, 10, HOJE)] }
    expect(progressoDoDesafio(e, d, HOJE).cumprido).toBe(true)
    const fim = concluirDesafio(e, HOJE)
    expect(desafioAtual(fim)?.cumpridoEm).toBe(HOJE)
    expect(concluirDesafio(fim, HOJE)).toBe(fim)
  })

  it('trocar passa para o próximo ponto fraco; ciclo novo deixa o desafio antigo', () => {
    const e0 = base()
    const [m1, m2] = e0.materias.filter((x) => x.entraNoGiro)
    let e = criarDesafio({ ...e0, log: [q(m1.id, 'Crase', 10, 4), q(m2.id, 'Regência', 10, 6)] }, HOJE)
    expect(desafioAtual(e)?.topico).toBe('Crase')
    e = trocarDesafio(e, HOJE)
    expect(desafioAtual(e)?.topico).toBe('Regência')
    expect(e.desafios).toHaveLength(1)
    e = { ...e, giro: { ...e.giro, numero: 4 } }
    expect(desafioAtual(e)).toBeNull()
    expect(desafioPerdido(e)).not.toBeNull()
  })

  it('alvo nunca passa da meta do plano', () => {
    expect(alvoDoDesafio(0.75, 0.8)).toBe(0.8)
    expect(alvoDoDesafio(0.3, 0.8)).toBe(0.6)
  })
})

describe('Conquistas', () => {
  it('marca os marcos alcançados e sugere as próximas', () => {
    const e = { ...base([q('x', 'a', 120, 90)]), giro: { ...estadoInicial().giro, numero: 4 } }
    const lista = conquistas(e, HOJE)
    expect(lista.find((c) => c.id === 'ciclos-1')?.alcancada).toBe(true)
    expect(lista.find((c) => c.id === 'ciclos-3')?.alcancada).toBe(true)
    expect(lista.find((c) => c.id === 'questoes-100')?.alcancada).toBe(true)
    expect(lista.find((c) => c.id === 'questoes-500')?.alcancada).toBe(false)
    const prox = proximasConquistas(lista, 3)
    expect(prox).toHaveLength(3)
    expect(prox.every((c) => !c.alcancada)).toBe(true)
  })
})
