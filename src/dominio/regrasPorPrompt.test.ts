import { describe, expect, it } from 'vitest'
import { REGRAS_PADRAO } from './notaSimulada'
import { lerRegrasPorPrompt, promptRegrasDoEdital } from './regrasPorPrompt'

const atual = { ...REGRAS_PADRAO, notaMinima: 5, blocos: { 'Conhecimentos Gerais': { questoes: 20, peso: 1, minimo: 3 } } }

describe('regras por prompt', () => {
  it('prompt pede trecho e não suposição', () => {
    const p = promptRegrasDoEdital({ blocos: ['Conhecimentos Gerais'] })
    expect(p).toMatch(/trechos/)
    expect(p).toMatch(/NÃO disser/)
    expect(p).toMatch(/naoCalculaveis/)
  })
  it('monta prévia e não apaga o que não veio', () => {
    const r = lerRegrasPorPrompt(
      '```json\n{"formula":"pontos","erradaAnulaCerta":null,"notaMinima":6,"cota":null,"blocos":[{"nome":"Gerais","peso":2,"minimo":null}],"trechos":{"notaMinima":"item 10"},"naoCalculaveis":["bônus no item 12"]}\n```',
      atual,
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const l = r.leitura
    expect(l.patch.formula).toBe('pontos')
    expect(l.patch.notaMinima).toBe(6)
    expect('anulaErrada' in l.patch).toBe(false)
    expect('cota' in l.patch).toBe(false)
    expect(l.patch.blocos?.['Conhecimentos Gerais']).toEqual({ questoes: 20, peso: 2, minimo: 3 })
    expect(l.naoInformado).toContain('Uma errada anula uma certa')
    expect(l.naoCalculaveis).toEqual(['bônus no item 12'])
    expect(l.mudancas.find((m) => m.rotulo === 'Nota mínima geral')?.trecho).toBe('item 10')
  })
  it('aceita a forma { regras } e acusa JSON quebrado', () => {
    expect(lerRegrasPorPrompt('{"regras":{"notaMinima":"60%"}}', atual).ok).toBe(true)
    expect(lerRegrasPorPrompt('{ nada', atual).ok).toBe(false)
  })
})
