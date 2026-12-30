import { describe, expect, it } from 'vitest'
import { abaDeParametro, pareceConcursoCombinado, visaoGeralFontes } from './visaoGeral'
import { estadoInicial } from '../../dados/inicial'

describe('Central de Fontes: visão geral', () => {
  it('abas: parâmetro desconhecido cai na visão geral e os ids antigos continuam', () => {
    expect(abaDeParametro(null)).toBe('visao')
    expect(abaDeParametro('qualquer')).toBe('visao')
    expect(abaDeParametro('coletar')).toBe('coletar')
  })
  it('detecta nome que junta dois concursos só como sugestão', () => {
    expect(pareceConcursoCombinado('TRT 8 e TRT 4')).toBe(true)
    expect(pareceConcursoCombinado('TRT 4')).toBe(false)
  })
  it('sem fontes: ação recomendada, três universos e nenhum número inventado', () => {
    const v = visaoGeralFontes(estadoInicial(), '2026-12-30')
    expect(v.universos.map((u) => u.id)).toEqual(['U1', 'U2', 'U3'])
    expect(v.acoes.length).toBeGreaterThan(0)
    expect(v.ativo).toMatchObject({ incidencia: 'provas', composicao: 'provas', novoCalculo: false, modelo: null })
    expect(v.inventario).toMatchObject({ series: 0, lotes: 0, pendenciasDeLigacao: 0 })
    for (const u of v.universos) expect(['sem-dados', 'pendente', 'em-coleta']).toContain(u.situacao)
  })
  it('não grava nada: o estado de entrada não muda', () => {
    const e = estadoInicial()
    const antes = JSON.stringify(e)
    visaoGeralFontes(e, '2026-12-30')
    expect(JSON.stringify(e)).toBe(antes)
  })
})
