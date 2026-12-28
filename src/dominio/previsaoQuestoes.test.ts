import { describe, expect, it } from 'vitest'
import { AGORA, HOJE, plano } from './concursos.test.helpers'
import { definirQuestoesDaMateria, definirRegrasDoConcurso, notaDoConcurso, previsaoPorMateria, quadroResolvido, repartirInteiro } from './quadroConcurso'
import { regrasDe } from './notaSimulada'
import { lerRegrasPorPrompt, promptRegrasDoEdital } from './regrasPorPrompt'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp } from './tipos'

// Itens do plano de teste: Português 1-4, Matemática 5-6, Direito 7-9, TI 10-15.
const prova = (id: string, banca: string, contagens: Record<number, number>): ProvaAnterior => ({
  id,
  concurso: `Prova ${id}`,
  orgao: 'Tribunal fictício',
  cargo: 'Analista Judiciário TI',
  banca,
  data: '2026-06-01',
  total: 60,
  anuladas: 0,
  fonte: 'teste',
  contagens,
})

const BLOCOS = { 'Conhecimentos Gerais': { questoes: 20, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } }
const soTotais = (e: EstadoApp, c: string) => definirRegrasDoConcurso(e, c, { blocos: BLOCOS }, true, 'totais', AGORA)
const comProvas = (e: EstadoApp): EstadoApp => ({
  ...e,
  provasAnteriores: [prova('f', 'FCC', { 1: 5, 5: 5, 7: 10, 10: 20 }), prova('c', 'Cebraspe', { 1: 5, 5: 5, 7: 20, 10: 5 })],
})

describe('questões por matéria quando o edital só traz o total do bloco', () => {
  it('reparte em inteiros e fecha exatamente no total', () => {
    expect(repartirInteiro(40, [1, 1, 1])).toEqual([14, 13, 13])
    expect(repartirInteiro(7, [3, 3, 1]).reduce((a, b) => a + b, 0)).toBe(7)
    expect(repartirInteiro(10, [0, 0])).toEqual([10, 0])
  })

  it('sem provas: divisão provisória pelos itens, marcada, sem conflito', () => {
    const q = quadroResolvido(soTotais(plano(), 'TRT 4'), 'TRT 4', HOJE)
    const todas = q.blocos.flatMap((b) => b.materias)
    expect(todas.every((m) => m.origem === 'restante')).toBe(true)
    for (const b of q.blocos) {
      expect(b.somaTudo).toBe(b.total)
      expect(b.materias.every((m) => Number.isInteger(m.questoes))).toBe(true)
    }
    expect(q.conflitos).toEqual([])
  })

  it('com provas: previsão marcada, mais peso à prova da mesma banca, total oficial intacto', () => {
    const e = comProvas(plano())
    const t4 = quadroResolvido(soTotais(e, 'TRT 4'), 'TRT 4', HOJE) // banca FCC
    const t8 = quadroResolvido(soTotais(e, 'TRT 8'), 'TRT 8', HOJE) // banca Cebraspe
    const dir = (q: typeof t4) => q.blocos.find((b) => b.nome.includes('Específicos'))!.materias.find((m) => m.materia.id === 'dir')!
    expect(dir(t4).origem).toBe('provas')
    expect(dir(t8).origem).toBe('provas')
    expect(dir(t8).questoes).toBeGreaterThan(dir(t4).questoes)
    for (const q of [t4, t8]) {
      expect(q.conflitos).toEqual([])
      for (const b of q.blocos) expect(b.somaTudo).toBe(b.total)
    }
    expect(previsaoPorMateria(e, 'TRT 4', HOJE)?.has('dir')).toBe(true)
  })

  it('prova nova importada atualiza a previsão sozinha', () => {
    const e = soTotais(comProvas(plano()), 'TRT 4')
    const antes = quadroResolvido(e, 'TRT 4', HOJE).blocos[1].materias.find((m) => m.materia.id === 'dir')!.questoes
    const depois = quadroResolvido({ ...e, provasAnteriores: [...e.provasAnteriores!, prova('n', 'FCC', { 7: 40 })] }, 'TRT 4', HOJE).blocos[1].materias.find((m) => m.materia.id === 'dir')!.questoes
    expect(depois).toBeGreaterThan(antes)
  })

  it('o número digitado vale e o resto do bloco se ajusta; apagar volta à previsão', () => {
    let e = soTotais(comProvas(plano()), 'TRT 4')
    e = definirQuestoesDaMateria(e, 'TRT 4', 'dir', 25, 'oficial', AGORA)
    const b = quadroResolvido(e, 'TRT 4', HOJE).blocos[1]
    expect(b.materias.find((m) => m.materia.id === 'dir')).toMatchObject({ questoes: 25, origem: 'oficial' })
    expect(b.materias.find((m) => m.materia.id === 'ti')).toMatchObject({ questoes: 15, origem: 'provas' })
    expect(b.conflito).toBeNull()
    e = definirQuestoesDaMateria(e, 'TRT 4', 'dir', null, 'oficial', AGORA)
    expect(quadroResolvido(e, 'TRT 4', HOJE).blocos[1].materias.every((m) => m.origem === 'provas')).toBe(true)
  })

  it('a nota usa totais oficiais e divisão estimada, sem esconder que é estimativa', () => {
    const n = notaDoConcurso(soTotais(comProvas(plano()), 'TRT 4'), 'TRT 4', HOJE)
    expect(n.res.questoes).toBe(60)
    expect(n.quadro.pendencias.map((p) => p.texto).join(' ')).toContain('divisão estimada')
    expect(n.motivoParcial.join(' ')).not.toContain('total de questões de algum bloco')
  })
})

describe('prompt das regras: questões por matéria são opcionais', () => {
  it('diz que a IA não deve inventar e lista as matérias só quando pedidas', () => {
    const p = promptRegrasDoEdital({ blocos: ['Conhecimentos Gerais'], materias: ['Português', 'Direito'] })
    expect(p).toContain('opcional')
    expect(p).toContain('não invente')
    expect(p).toContain('Português; Direito')
  })

  it('lê as questões por matéria só com o trecho do edital; sem trecho, ignora', () => {
    const base = regrasDe(plano())
    const r = lerRegrasPorPrompt(
      JSON.stringify({ blocos: [{ nome: 'Conhecimentos Gerais', questoes: 20 }], materias: [{ nome: 'Português', questoes: 10 }, { nome: 'Direito', questoes: 8 }], trechos: { materias: { Português: 'item 9.1: 10 questões' } } }),
      base,
    )
    expect(r.ok && r.leitura.materias).toEqual([{ nome: 'Português', questoes: 10, trecho: 'item 9.1: 10 questões' }])
    expect(r.ok && r.leitura.avisos.join(' ')).toContain('Direito')
  })
})
