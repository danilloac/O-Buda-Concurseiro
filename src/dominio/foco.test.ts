import { describe, expect, it } from 'vitest'
import { avancar, fmtRelogio, iniciar, minutosEstudados, mostrador, novoRelogio, pausar, trocarModo, zerar } from './foco'

const MIN = 60000

describe('relógio do modo foco', () => {
  it('timer conta até a meta, avisa uma vez e segue em tempo extra', () => {
    let r = iniciar(novoRelogio(30), 0)
    let a = avancar(r, 29 * MIN)
    expect(a.eventos).toEqual([])
    expect(mostrador(a.relogio).ms).toBe(MIN)
    a = avancar(a.relogio, 31 * MIN)
    expect(a.eventos).toEqual(['fim-timer'])
    expect(mostrador(a.relogio)).toMatchObject({ ms: MIN, extra: true })
    a = avancar(a.relogio, 32 * MIN)
    expect(a.eventos).toEqual([])
    r = a.relogio
    expect(minutosEstudados(r)).toBe(32)
  })

  it('pausar não conta o tempo parado', () => {
    let r = iniciar(novoRelogio(30, 25, 5, 'cronometro'), 0)
    r = pausar(r, 10 * MIN)
    r = avancar(r, 50 * MIN).relogio
    r = iniciar(r, 60 * MIN)
    r = avancar(r, 65 * MIN).relogio
    expect(minutosEstudados(r)).toBe(15)
  })

  it('pomodoro só conta o foco e atravessa fases', () => {
    let r = iniciar(novoRelogio(60, 25, 5, 'pomodoro'), 0)
    const a = avancar(r, 62 * MIN) // 25 foco, 5 pausa, 25 foco, 5 pausa, 2 foco
    expect(a.eventos).toEqual(['fim-foco', 'fim-pausa', 'fim-foco', 'fim-pausa'])
    r = a.relogio
    expect(r.ciclos).toBe(2)
    expect(r.fase).toBe('foco')
    expect(minutosEstudados(r)).toBe(52)
    expect(mostrador(r).ms).toBe(23 * MIN)
  })

  it('trocar de modo guarda o tempo e zerar limpa', () => {
    let r = iniciar(novoRelogio(20, 25, 5, 'cronometro'), 0)
    r = trocarModo(r, 'timer', 25 * MIN)
    expect(minutosEstudados(r)).toBe(25)
    expect(r.avisouFim).toBe(true)
    r = zerar(r)
    expect(r.estudoMs).toBe(0)
    expect(r.rodando).toBe(false)
  })

  it('formata horas e minutos', () => {
    expect(fmtRelogio(90 * MIN)).toBe('1:30:00')
    expect(fmtRelogio(65000)).toBe('01:05')
  })
})
