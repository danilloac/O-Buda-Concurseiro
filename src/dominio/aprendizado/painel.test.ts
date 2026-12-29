import { describe, expect, it } from 'vitest'
import { montarPainel } from './painel'
import type { LinhaDeEficacia } from './intervencoes'

const linha = (p: Partial<LinhaDeEficacia>): LinhaDeEficacia => ({
  protocoloId: 'p-a', paralelo: false, tentativas: 3, validas: 3, pendentes: 0, inconclusivas: 0, abortadas: 0, semMelhora: 0, pioraram: 0,
  questoesPre: 30, questoesPos: 30, questoesRetencao: 0, minutos: 60, deltaPp: 10, intervalo: { min: 2, max: 18 }, retornoPpPorHora: 10,
  retencaoPp: null, evidencia: 'limitada', comparavel: true, ultima: '2027-01-10', ...p,
})

describe('painel de eficácia', () => {
  it('sem tentativas: sem ranking e sem dados', () => {
    const p = montarPainel([])
    expect(p.temRanking).toBe(false)
    expect(p.ranking).toEqual([])
    expect(p.semRanking).toEqual([])
    expect(p.maxPp).toBe(1)
  })
  it('um método comparável só não forma ranking', () => {
    const p = montarPainel([linha({})])
    expect(p.temRanking).toBe(false)
    expect(p.semRanking).toHaveLength(1)
  })
  it('dois métodos comparáveis formam ranking por retorno por hora; o sem amostra fica de fora', () => {
    const p = montarPainel([linha({ protocoloId: 'a', retornoPpPorHora: 5 }), linha({ protocoloId: 'b', retornoPpPorHora: 20 }), linha({ protocoloId: 'c', comparavel: false, validas: 1 })])
    expect(p.temRanking).toBe(true)
    expect(p.ranking.map((l) => l.protocoloId)).toEqual(['b', 'a'])
    expect(p.semRanking.map((l) => l.protocoloId)).toEqual(['c'])
  })
  it('áudio em paralelo e estudo concentrado ficam em linhas separadas, cada uma com seu delta', () => {
    const p = montarPainel([linha({ protocoloId: 'a', paralelo: true, deltaPp: 4 }), linha({ protocoloId: 'a', paralelo: false, deltaPp: 12 })])
    expect(p.ranking.map((l) => l.paralelo)).toHaveLength(2)
    expect(p.maxPp).toBe(12)
  })
  it('piora tem barra e valor preservados (delta negativo não é truncado)', () => {
    const p = montarPainel([linha({ deltaPp: -8, retornoPpPorHora: -8, comparavel: false })])
    expect(p.semRanking[0].deltaPp).toBe(-8)
    expect(p.maxPp).toBe(8)
  })
})
