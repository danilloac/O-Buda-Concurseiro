// UX-03: com vários planos, o contexto é o do plano ativo e nada é misturado (dados sintéticos).
import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../../dados/inicial'
import type { EstadoApp } from '../tipos'
import { contextoDaColeta } from './contexto'

const plano = (id: string, nome: string, banca: string, extra: Partial<EstadoApp> = {}): EstadoApp => ({ ...estadoInicial(), planoId: id, parametros: { ...estadoInicial().parametros, concurso: nome }, provas: [{ id: 'x', nome: 'P', banca, data: '2027-03-01' } as never], ...extra })
describe('contextoDaColeta', () => {
  it('um plano só: escopo único', () => {
    const c = contextoDaColeta({ atual: plano('a', 'Concurso A', 'FCC'), outros: [] }, '2026-12-30')
    expect(c.escopo).toBe('unico')
  })
  it('vários planos: o ativo é inequívoco e cada plano guarda a sua banca, sem herdar de outro', () => {
    const c = contextoDaColeta({ atual: plano('a', 'Concurso A', 'FCC'), outros: [plano('b', 'Concurso B', 'FGV'), { ...plano('c', 'Concurso C', ''), provas: [], emEspera: true }], concursos: { emFoco: ['a', 'b'], prioridade: {}, ligacoes: [] } }, '2026-12-30')
    expect(c.escopo).toBe('por-plano')
    expect(c.ativo).toMatchObject({ id: 'a', banca: 'FCC', ativo: true })
    expect(c.planos.find((p) => p.id === 'b')).toMatchObject({ banca: 'FGV', emFoco: true, ativo: false })
    expect(c.planos.find((p) => p.id === 'c')).toMatchObject({ banca: null, emEspera: true })
  })
})
