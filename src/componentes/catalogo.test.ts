import { describe, expect, it } from 'vitest'
import { BLOCOS_DO_HOJE, CATALOGO } from './catalogo'

// Ids dos blocos da tela Hoje antes do redesign (etapa 2): a ordem salva em "Organizar tela" usa estes nomes.
const IDS_ANTIGOS = ['provas', 'reta-final', 'numeros', 'proximo', 'aviso-edital', 'trilha', 'semana', 'sequencia', 'edital-visto', 'lembretes']

describe('blocos da tela Hoje', () => {
  it('todos existem no catálogo e nenhum id antigo sumiu', () => {
    for (const id of BLOCOS_DO_HOJE) expect(CATALOGO[id], id).toBeDefined()
    for (const id of IDS_ANTIGOS) expect(BLOCOS_DO_HOJE, id).toContain(id)
  })
  it('a ação principal vem primeiro e os ids não se repetem', () => {
    expect(BLOCOS_DO_HOJE[0]).toBe('proximo')
    expect(new Set(BLOCOS_DO_HOJE).size).toBe(BLOCOS_DO_HOJE.length)
  })
  it('Próximo estudo e Trilha ficam na faixa principal; meta, pendências e o resto na lateral', () => {
    expect(CATALOGO.proximo.largura).toBe('cheia')
    expect(CATALOGO.trilha.largura).toBe('cheia')
    for (const id of ['numeros', 'pendencias', 'semana', 'sequencia', 'edital-visto', 'lembretes']) expect(CATALOGO[id].largura, id).toBe('meia')
  })
})
