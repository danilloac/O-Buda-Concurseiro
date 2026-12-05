import { describe, expect, it } from 'vitest'
import { cartaoDaProva, cartoesDasProvas } from './cartaoProva'
import { ordenarProvas } from './config'

const prova = (data: string, id = 'trt') => ({ id, nome: id.toUpperCase(), banca: 'FCC', data })

describe('cartões das provas', () => {
  it('conta os dias quando faltam 2 ou mais', () => {
    expect(cartaoDaProva(prova('2026-12-10'), '2026-12-05')).toMatchObject({ fase: 'contagem', dias: 5 })
    expect(cartaoDaProva(prova('2026-12-07'), '2026-12-05')).toMatchObject({ fase: 'contagem', dias: 2 })
  })
  it('deseja boa prova na véspera', () => {
    expect(cartaoDaProva(prova('2026-12-06'), '2026-12-05')).toMatchObject({ fase: 'vespera', titulo: 'Boa prova!' })
  })
  it('motiva no dia da prova', () => {
    const c = cartaoDaProva(prova('2026-12-05'), '2026-12-05')
    expect(c?.fase).toBe('dia')
    expect(c?.mensagem).toBeTruthy()
  })
  it('fala de descanso até 2 dias depois e some no terceiro', () => {
    expect(cartaoDaProva(prova('2026-12-04'), '2026-12-05')?.fase).toBe('descanso')
    expect(cartaoDaProva(prova('2026-12-03'), '2026-12-05')?.fase).toBe('descanso')
    expect(cartaoDaProva(prova('2026-12-02'), '2026-12-05')).toBeNull()
  })
  it('prova sem data é pré-edital, com mensagem fixa no mesmo dia', () => {
    const a = cartaoDaProva(prova(''), '2026-12-05')
    expect(a).toMatchObject({ fase: 'pre-edital', sub: 'Pré-edital' })
    expect(cartaoDaProva(prova(''), '2026-12-05')?.titulo).toBe(a?.titulo)
  })
  it('plano sem provas ganha um cartão de pré-edital', () => {
    expect(cartoesDasProvas([], '2026-12-05', 'PF')).toEqual([expect.objectContaining({ fase: 'pre-edital', nome: 'PF' })])
  })
  it('põe o dia da prova e a véspera antes da contagem, e pré-edital no fim', () => {
    const c = cartoesDasProvas([prova('', 'pf'), prova('2027-01-20', 'trt4'), prova('2026-12-06', 'tjpb'), prova('2026-11-01', 'velha')], '2026-12-05')
    expect(c.map((x) => x.fase)).toEqual(['vespera', 'contagem', 'pre-edital'])
  })
  it('ordena provas sem data por último', () => {
    expect(ordenarProvas([prova('', 'a'), prova('2027-01-01', 'b')]).map((p) => p.id)).toEqual(['b', 'a'])
  })
})
