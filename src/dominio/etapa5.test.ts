import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { indiceDoEdital, ligarLinhas } from './centralProvas'
import { mapaDoEstado } from './mapaPontos'
import { estruturaDaProva } from './notaSimulada'

const HOJE = '2026-12-28'

describe('etapa 5: o mesmo total de questões em Pontos da prova e Nota simulada', () => {
  it('matéria com questões na prova e sem itens do edital (Sustentabilidade) também entra em Pontos da prova', () => {
    const e = estadoInicial()
    const est = estruturaDaProva(e, HOJE)
    const mapa = mapaDoEstado(e, HOJE)
    expect(mapa.totalQuestoes).toBeCloseTo(est.questoes, 5)
    const semItens = e.materias.filter((m) => !e.editalItens.some((i) => i.materiaId === m.id) && (est.materias.get(m.id)?.questoes ?? 0) > 0)
    for (const m of semItens) expect(mapa.materias.some((x) => x.nome === m.nome)).toBe(true)
  })
})

describe('etapa 5: classificação de prova sem certeza falsa', () => {
  it('linha de uma palavra que casa só pela raiz com um item longo fica com confiança baixa', () => {
    const e = estadoInicial()
    const { linhas } = ligarLinhas(indiceDoEdital(e), 'Conjunção (3)\nConcordância (Verbal e Nominal) (5)')
    expect(linhas[0].confianca).toBeLessThan(0.55)
    expect(linhas[1].confianca).toBeGreaterThanOrEqual(0.8)
  })
})
