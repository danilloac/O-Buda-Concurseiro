import { describe, expect, it } from 'vitest'
import { mapaDePontos, repartirInteiros } from './mapaPontos'
import type { MateriaRascunho } from './importacao'

const item = (texto: string, incid = 0, relev: number | null = null) => ({ texto, nivel: 1, incid, relev })

describe('repartirInteiros', () => {
  it('soma o total e dá a sobra aos maiores restos', () => {
    expect(repartirInteiros([0.5, 0.3, 0.2], 7)).toEqual([4, 2, 1])
    expect(repartirInteiros([1, 1, 1], 10).reduce((s, v) => s + v, 0)).toBe(10)
    expect(repartirInteiros([0, 0], 5)).toEqual([0, 0])
  })
})

describe('mapaDePontos', () => {
  const materias: MateriaRascunho[] = [
    { nome: 'Português', bloco: 'Gerais', questoes: 10, peso: 1, itens: [item('Crase', 6), item('Pontuação', 3), item('Ortografia', 1)] },
    { nome: 'Banco de dados', bloco: 'Específicos', questoes: 20, peso: 2, itens: [item('SQL', 10), item('Normalização', 5), item('NoSQL', 5)] },
    { nome: 'Ética', bloco: 'Gerais', questoes: 5, peso: 1, itens: [item('Código de ética'), item('Lei 8.112')] },
  ]
  const m = mapaDePontos(materias)

  it('ordena as matérias pelos pontos e marca a zona do dinheiro', () => {
    expect(m.totalPontos).toBe(10 + 40 + 5)
    expect(m.materias.map((x) => x.nome)).toEqual(['Banco de dados', 'Português', 'Ética'])
    expect(m.materiasDinheiro).toBe(1) // Banco de dados sozinho vale 40/55
    expect(m.materias[0].dinheiro).toBe(true)
    expect(m.quadroCompleto).toBe(true)
  })

  it('prevê questões por tópico somando o total da matéria', () => {
    const bd = m.materias[0]
    expect(bd.topicos.map((t) => [t.texto, t.previstas])).toEqual([
      ['SQL', 10],
      ['Normalização', 5],
      ['NoSQL', 5],
    ])
    const pt = m.materias[1]
    expect(pt.topicos.reduce((s, t) => s + (t.previstas ?? 0), 0)).toBe(10)
  })

  it('sem incidência divide por igual e não entra na zona do dinheiro dos tópicos', () => {
    const etica = m.materias[2]
    expect(etica.fonte).toBe('igual')
    expect(etica.topicos.every((t) => !t.dinheiro)).toBe(true)
    expect(m.semDados).toBe(1)
    expect(m.topicosDinheiro[0].texto).toBe('SQL') // 20 de 55 pontos
    expect(m.parteTopicosDinheiro).toBeGreaterThanOrEqual(0.5)
  })

  it('sem quadro de provas usa os itens como estimativa e não prevê questões', () => {
    const x = mapaDePontos([{ nome: 'A', bloco: '', questoes: null, peso: 1, itens: [item('x', 2), item('y', 1)] }])
    expect(x.quadroCompleto).toBe(false)
    expect(x.materias[0].topicos[0].previstas).toBeNull()
    expect(x.materias[0].topicos[0].parte).toBeCloseTo(2 / 3)
  })
})

describe('quadro incompleto', () => {
  it('matéria sem nº de questões fica fora da conta quando as outras têm', () => {
    const x = mapaDePontos([
      { nome: 'A', bloco: '', questoes: 10, peso: 1, itens: [item('x', 1)] },
      { nome: 'B', bloco: '', questoes: null, peso: 2, itens: [item('y'), item('z'), item('w')] },
    ])
    expect(x.materias.map((m) => [m.nome, m.pontos])).toEqual([['A', 10], ['B', 0]])
    expect(x.materias[1].dinheiro).toBe(false)
  })
})
