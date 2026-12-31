import { describe, expect, it } from 'vitest'
import { rotuloDoAssunto } from './equivalencia'

describe('rotuloDoAssunto', () => {
  it('nome do Tec em destaque e, entre parênteses, número e nome do edital', () => {
    expect(rotuloDoAssunto(['VLAN e trunk'], 7, 'IEEE 802.1Q')).toEqual({ principal: 'VLAN e trunk', entreParenteses: '7 · IEEE 802.1Q', semTec: false })
  })
  it('vários tópicos do Tec: o principal e quantos mais', () => {
    expect(rotuloDoAssunto(['A', 'B', 'C'], 1, 'X').principal).toBe('A e mais 2')
  })
  it('sem nome do Tec, mostra só o edital sem fingir que é do Tec', () => {
    expect(rotuloDoAssunto([], 7, 'IEEE 802.1Q')).toEqual({ principal: 'IEEE 802.1Q', entreParenteses: null, semTec: true })
  })
})
