import { describe, expect, it } from 'vitest'
import { avancar, fmtRelogio, iniciar, minutosEstudados, mostrador, normalizar, novoRelogio, pausar, pausaTotalMs, trocarModo, zerar } from './foco'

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

describe('estudo e pausa contados separados', () => {
  it('a pausa manual não entra no estudo e é somada à parte', () => {
    let r = iniciar(novoRelogio(30, 25, 5, 'cronometro'), 0)
    r = pausar(r, 10 * MIN)
    expect(pausaTotalMs(r, 10 * MIN)).toBe(0)
    expect(pausaTotalMs(r, 14 * MIN)).toBe(4 * MIN) // pausa em andamento já aparece
    r = iniciar(r, 16 * MIN)
    expect(r.pausaMs).toBe(6 * MIN)
    r = avancar(r, 21 * MIN).relogio
    expect(minutosEstudados(r)).toBe(15)
    r = pausar(r, 21 * MIN)
    r = iniciar(r, 23 * MIN)
    expect(pausaTotalMs(r, 30 * MIN)).toBe(8 * MIN)
    expect(minutosEstudados(r)).toBe(15)
  })

  it('o intervalo do pomodoro conta como pausa, não como estudo', () => {
    const r = avancar(iniciar(novoRelogio(60, 25, 5, 'pomodoro'), 0), 33 * MIN).relogio // 25 foco, 5 pausa, 3 foco
    expect(minutosEstudados(r)).toBe(28)
    expect(pausaTotalMs(r, 33 * MIN)).toBe(5 * MIN)
  })

  it('zerar limpa a pausa e iniciar só conta pausa de quem já pausou', () => {
    let r = iniciar(novoRelogio(30), 100 * MIN)
    expect(r.pausaMs).toBe(0) // primeira partida não é pausa
    r = pausar(r, 105 * MIN)
    r = zerar(iniciar(r, 110 * MIN))
    expect(pausaTotalMs(r, 200 * MIN)).toBe(0)
  })

  it('relógio salvo no formato antigo continua: estudo mantido, pausa começa em zero', () => {
    const antigo = { modo: 'timer', rodando: true, ultimoTick: 1000, estudoMs: 12 * MIN, fase: 'foco', faseMs: 0, ciclos: 0, alvoMin: 25, focoMin: 25, pausaMin: 5, avisouFim: false }
    const r = normalizar(antigo)!
    expect(r.estudoMs).toBe(12 * MIN)
    expect(r.pausaMs).toBe(0)
    const a = avancar(r, 1000 + 3 * MIN).relogio
    expect(minutosEstudados(a)).toBe(15)
    expect(normalizar(null)).toBeNull()
    expect(normalizar({ estudoMs: 'x', alvoMin: -3 })!.alvoMin).toBe(30)
  })
})
