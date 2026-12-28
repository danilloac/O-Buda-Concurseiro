import { describe, expect, it } from 'vitest'
import { AJUDA_PROVAS, MINIMO_PREVISAO, MINIMO_TENDENCIA, situacaoDasProvas } from './ajudaProvas'
import { PARAMETROS_TENDENCIA } from './tendencia'

const p = (data: string, total: number | null = 100) => ({ data, total })

describe('ajuda de provas', () => {
  it('usa os mesmos mínimos do cálculo', () => {
    expect(MINIMO_TENDENCIA).toBe(PARAMETROS_TENDENCIA.provasMinimas)
    expect(MINIMO_PREVISAO).toBe(PARAMETROS_TENDENCIA.backtest.treinoMinimo + PARAMETROS_TENDENCIA.backtest.testesMinimos)
  })
  it('diz quantas faltam para a tendência', () => {
    const s = situacaoDasProvas([p('2024-05-01'), p('2023-05-01')])
    expect(s.validas).toBe(2)
    expect(s.frase).toContain('com mais 1 a tendência pode aparecer')
  })
  it('não promete solidez com três provas', () => {
    const s = situacaoDasProvas([p('2025-05-01'), p('2024-05-01'), p('2023-05-01')])
    expect(s.frase).toContain('confiança baixa')
  })
  it('conta sem data e sem total à parte', () => {
    const s = situacaoDasProvas([p('2025-05-01'), p(''), p('2024-01-01', null)])
    expect(s).toMatchObject({ total: 3, validas: 1, semData: 1, semTotal: 1 })
  })
  it('cita as anuladas', () => {
    expect(AJUDA_PROVAS.ter.itens.join(' ')).toContain('anuladas contam')
  })
})
