import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estadoSemente } from '../../teste/semente/inicial'
import { bibliotecaDeFontes, filtrarBiblioteca } from './biblioteca'
import { lerArvore } from './leitor'
import { conferir } from './reconciliar'
import { filtrosVazios, fontesVazias, importar, novaSerie } from './serie'
import type { ProvaAnterior } from '../provasAnteriores'

const texto = readFileSync(new URL('./fixtures/Markdown colado(1).md', import.meta.url), 'utf8')
const prova = (id: string, o: Partial<ProvaAnterior> = {}): ProvaAnterior => ({ id, concurso: `Concurso ${id}`, orgao: 'Órgão', cargo: 'Analista', banca: 'FCC', data: '2024-05-05', total: 60, anuladas: 0, fonte: 't', contagens: { 1: 10 }, ...o })

describe('Biblioteca de fontes (inventário só de leitura)', () => {
  it('lista provas e árvores com a unidade da quantidade, sem somar tipos diferentes', () => {
    const e = estadoSemente()
    let f = { ...fontesVazias(), series: [novaSerie('FCC Tribunais', { ...filtrosVazios(), bancas: ['FCC'] }, '2026-12-30', 's1')] }
    const a = lerArvore(texto)
    f = importar(f, { serieId: 's1', periodoInicio: '2025-01-01', periodoFim: '2025-12-31', capturadoEm: '2026-12-30', hoje: '2026-12-30', arvore: a, conferencia: conferir(a), texto: texto.slice(0, 500), arvoreCompleta: true }).fontes
    const ls = bibliotecaDeFontes({ provasAnteriores: [prova('a'), prova('b', { total: null }), prova('c', { ativa: false })], fontes: f }, '2026-12-30')
    expect(ls.filter((l) => l.tipo === 'prova')).toHaveLength(3)
    expect(ls.filter((l) => l.tipo === 'arvore')).toHaveLength(1)
    expect(ls.find((l) => l.id === 'prova:a')!.quantidade).toBe('60 questão(ões)')
    expect(ls.find((l) => l.id === 'prova:b')!.quantidade).toBeNull()
    expect(ls.find((l) => l.id === 'prova:c')!.ativa).toBe(false)
    expect(ls.find((l) => l.tipo === 'arvore')!.ativa).toBe(true)
    void e
  })
  it('filtros e busca sem acento', () => {
    const ls = bibliotecaDeFontes({ provasAnteriores: [prova('a', { orgao: 'Órgão Único' }), prova('b', { total: null })], fontes: undefined }, '2026-12-30')
    expect(filtrarBiblioteca(ls, 'incompletas', '').map((l) => l.id)).toEqual(['prova:b'])
    expect(filtrarBiblioteca(ls, 'todas', 'orgao unico').map((l) => l.id)).toEqual(['prova:a'])
    expect(filtrarBiblioteca(ls, 'lotes', '')).toHaveLength(0)
    expect(filtrarBiblioteca(ls, 'ativas', '')).toHaveLength(2)
  })
  it('sem nada guardado: lista vazia', () => {
    expect(bibliotecaDeFontes({ provasAnteriores: [], fontes: undefined }, '2026-12-30')).toEqual([])
  })
})
