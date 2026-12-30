import { describe, expect, it } from 'vitest'

// Terceira rodada da auditoria (P1.4): a data de referência dos cálculos é uma só. O relógio é lido num único lugar
// (`dados/hoje.ts`); os cálculos do domínio recebem `hoje` como argumento obrigatório, sem valor padrão.
const brutos = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const todos = Object.entries(brutos).map(([p, s]) => ({ p: p.replace(/^\.\.\//, ''), s }))

describe('data de referência única', () => {
  it('só dados/hoje.ts lê o relógio para obter "hoje" (hojeISO() sem argumento)', () => {
    const lendo = todos.filter((f) => /hojeISO\(\s*\)/.test(f.s)).map((f) => f.p)
    expect(lendo).toEqual(['dados/hoje.ts'])
  })
  it('nenhum cálculo do domínio tem "hoje" opcional ou com valor padrão', () => {
    const achados = todos
      .filter((f) => f.p.startsWith('dominio/'))
      .flatMap((f) => f.s.split('\n').map((l, i) => ({ f: f.p, l: i + 1, t: l })))
      .filter((x) => /\bhoje\??\s*=\s*['"`\w]|\bhoje\?\s*:|\bhojeDia\s*=\s*hojeISO/.test(x.t) && !/^\s*(\/\/|\*)/.test(x.t) && !/const hoje\b|let hoje\b/.test(x.t))
    expect(achados).toEqual([])
  })
})
