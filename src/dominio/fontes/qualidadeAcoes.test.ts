import { describe, expect, it } from 'vitest'
import { acaoDaDimensao } from './qualidadeAcoes'

describe('Qualidade: ação por eixo', () => {
  it('eixo adequado não pede ação', () => {
    expect(acaoDaDimensao({ chave: 'volume', estado: 'ok' })).toBeNull()
  })
  it('cada um dos oito eixos pendentes explica por que importa e ou aponta uma ação ou diz por que não há', () => {
    for (const chave of ['pareamento', 'cobertura', 'semelhanca', 'volume', 'estabilidade', 'recorte', 'cruzamentos', 'validacao']) {
      const a = acaoDaDimensao({ chave, estado: 'falta' })!
      expect(a.porQueImporta.length).toBeGreaterThan(10)
      expect(a.serveA.length).toBeGreaterThan(0)
      expect(Boolean(a.acao) || Boolean(a.semAcaoPorque)).toBe(true)
    }
  })
  it('cobertura leva às pendências de ligação com o edital', () => {
    expect(acaoDaDimensao({ chave: 'cobertura', estado: 'parcial' })!.acao).toMatchObject({ aba: 'qualidade', ancora: 'pendencias-fontes' })
  })
})
