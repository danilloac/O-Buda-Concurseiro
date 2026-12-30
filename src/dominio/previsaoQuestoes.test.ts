import { describe, expect, it } from 'vitest'
import { AGORA, HOJE, plano } from './concursos.test.helpers'
import { definirQuestoesDaMateria, definirRegrasDoConcurso, notaDoConcurso, previsaoPorMateria, quadroResolvido, repartirInteiro, trazerDoPlano } from './quadroConcurso'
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

// Prova COMPLETA: as questões que não casaram com o edital estão marcadas como fora do escopo, então classificadas + fora = total.
const completa = (id: string, banca: string, contagens: Record<number, number>): ProvaAnterior => {
  const p = prova(id, banca, contagens)
  const classificadas = Object.values(contagens).reduce((a, b) => a + b, 0)
  return { ...p, semClassificacao: { ignoradas: 0, foraEscopo: p.total! - classificadas, ambiguas: 0 } }
}

const BLOCOS = { 'Conhecimentos Gerais': { questoes: 20, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } }
const soTotais = (e: EstadoApp, c: string) => definirRegrasDoConcurso(e, c, { blocos: BLOCOS }, true, 'totais', AGORA)
const comProvas = (e: EstadoApp): EstadoApp => ({
  ...e,
  provasAnteriores: [completa('f', 'FCC', { 1: 5, 5: 5, 7: 10, 10: 20 }), completa('c', 'Cebraspe', { 1: 5, 5: 5, 7: 20, 10: 5 })],
})

describe('questões por matéria quando o edital só traz o total do bloco', () => {
  it('reparte em inteiros e fecha exatamente no total', () => {
    expect(repartirInteiro(40, [1, 1, 1])).toEqual([14, 13, 13])
    expect(repartirInteiro(7, [3, 3, 1]).reduce((a, b) => a + b, 0)).toBe(7)
    expect(repartirInteiro(10, [0, 0])).toEqual([10, 0])
  })

  it('sem provas: divisão provisória igual (nunca pelos itens), marcada, sem conflito', () => {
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
    const depois = quadroResolvido({ ...e, provasAnteriores: [...e.provasAnteriores!, completa('n', 'FCC', { 7: 40 })] }, 'TRT 4', HOJE).blocos[1].materias.find((m) => m.materia.id === 'dir')!.questoes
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

describe('matéria que nenhuma prova cobriu e edital já importado', () => {
  it('prova que só tocou em uma matéria não sustenta previsão: provisório, sem 0, soma o total', () => {
    const e = soTotais({ ...plano(), provasAnteriores: [prova('f', 'FCC', { 7: 10 })] }, 'TRT 4')
    const esp = quadroResolvido(e, 'TRT 4', HOJE).blocos.find((b) => b.nome.includes('Específicos'))!
    const dir = esp.materias.find((m) => m.materia.id === 'dir')!
    const ti = esp.materias.find((m) => m.materia.id === 'ti')!
    expect(dir.origem).toBe('restante') // poucos dados: nunca "previsto pelas provas"
    expect(dir.questoes).toBeGreaterThanOrEqual(1)
    expect(ti.questoes).toBeGreaterThanOrEqual(1)
    expect(dir.questoes + ti.questoes).toBe(40)
    expect(esp.conflito).toBeNull()
  })

  it('várias provas cobrindo as duas matérias sustentam a previsão', () => {
    const ps = [completa('a', 'FCC', { 7: 10, 10: 20 }), completa('b', 'FCC', { 8: 10, 11: 20 }), completa('c', 'FCC', { 9: 10, 12: 20 })]
    const e = soTotais({ ...plano(), provasAnteriores: ps }, 'TRT 4')
    const esp = quadroResolvido(e, 'TRT 4', HOJE).blocos.find((b) => b.nome.includes('Específicos'))!
    expect(esp.materias.every((m) => m.origem === 'provas')).toBe(true)
    expect(esp.materias.reduce((s, m) => s + m.questoes, 0)).toBe(40)
  })

  it('traz para o concurso as regras do plano sem sobrescrever o que ele já tem', () => {
    const base = plano()
    const e0 = { ...base, notaSimulada: { ...base.notaSimulada!, notaMinima: 6, blocos: BLOCOS } }
    const { estado, trouxe } = trazerDoPlano(e0, 'TRT 4', AGORA)
    expect(trouxe.length).toBeGreaterThan(0)
    expect(estado.quadros!['TRT 4'].regras!.blocos!['Conhecimentos Específicos'].questoes).toBe(40)
    expect(estado.quadros!['TRT 4'].regrasConfirmadas).toBeFalsy()
    // o que o concurso já tem fica; rodar de novo não traz nada
    expect(trazerDoPlano(estado, 'TRT 4', AGORA).trouxe).toEqual([])
    const proprio = definirRegrasDoConcurso(e0, 'TRT 4', { blocos: { 'Conhecimentos Específicos': { questoes: 50, peso: null, minimo: null } } }, true, 'x', AGORA)
    expect(trazerDoPlano(proprio, 'TRT 4', AGORA).estado.quadros!['TRT 4'].regras!.blocos!['Conhecimentos Específicos'].questoes).toBe(50)
  })
})
