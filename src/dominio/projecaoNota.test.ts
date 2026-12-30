import { describe, expect, it } from 'vitest'
import { materiaNova } from './config'
import { confiancaDaProjecao, projetarNota } from './projecaoNota'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import type { EstadoApp, LogQuestao, Materia } from './tipos'

const mat = (id: string, pesoBloco: number, questoesProva: number): Materia => ({ ...materiaNova(id, id, true, 1), pesoBloco, questoesProva })
const log = (materiaId: string, resolvidas: number, acertos: number): LogQuestao => ({ id: `${materiaId}-1`, data: '2026-12-20', materiaId, topico: '', resolvidas, acertos, obs: '' })

function estado(materias: Materia[], linhas: LogQuestao[], extra: Partial<EstadoApp> = {}): EstadoApp {
  const base = estadoInicial()
  return {
    ...base,
    materias,
    log: linhas,
    editalItens: [],
    notaSimulada: { formula: 'blocos', anulaErrada: false, notaMinima: 6, cota: null, blocos: {}, acertoDe: 'tudo' },
    ...extra,
  }
}

describe('projeção da nota em três cenários', () => {
  it('ordena conservador ≤ intermediário ≤ otimista, com faixa maior quando há poucas questões', () => {
    const poucos = projetarNota(estado([mat('a', 1, 10), mat('b', 2, 20)], [log('a', 10, 8), log('b', 20, 14)]), '2026-12-28')!
    const muitos = projetarNota(estado([mat('a', 1, 10), mat('b', 2, 20)], [log('a', 400, 320), log('b', 800, 560)]), '2026-12-28')!
    const [c, i, o] = poucos.cenarios.map((x) => x.nota!)
    expect(c).toBeLessThan(i)
    expect(i).toBeLessThan(o)
    const largura = (p: typeof poucos) => p.cenarios[2].nota! - p.cenarios[0].nota!
    expect(largura(poucos)).toBeGreaterThan(largura(muitos) * 2)
    expect(poucos.provisoria).toBe(true)
    expect(muitos.provisoria).toBe(false)
  })

  it('100% em duas questões não vira nota alta no cenário intermediário', () => {
    const p = projetarNota(estado([mat('a', 1, 10)], [log('a', 2, 2)]), '2026-12-28')!
    expect(p.cenarios[1].nota!).toBeLessThan(7)
    expect(p.confianca).toBe('baixa')
  })

  it('aplica a nota mínima por bloco em cada cenário', () => {
    const e = estado([mat('a', 1, 10), mat('b', 2, 20)], [log('a', 100, 40), log('b', 100, 90)], {
      notaSimulada: { formula: 'blocos', anulaErrada: false, notaMinima: 6, cota: null, acertoDe: 'tudo', blocos: { 'Conhecimentos Gerais': { questoes: 10, peso: null, minimo: 5 } } },
    })
    const p = projetarNota(e, '2026-12-28')!
    expect(p.cenarios[0].blocosAbaixo).toEqual(['Conhecimentos Gerais'])
    expect(p.cenarios[0].res.situacao).toBe('eliminado-bloco')
    expect(p.cenarios[2].blocosAbaixo).toEqual(['Conhecimentos Gerais'])
  })

  it('usa a regra de errada anula certa', () => {
    const sem = projetarNota(estado([mat('a', 1, 10)], [log('a', 100, 70)]), '2026-12-28')!
    const com = projetarNota(estado([mat('a', 1, 10)], [log('a', 100, 70)], { notaSimulada: { formula: 'blocos', anulaErrada: true, notaMinima: 6, cota: null, blocos: {}, acertoDe: 'tudo' } }), '2026-12-28')!
    expect(com.cenarios[1].nota!).toBeLessThan(sem.cenarios[1].nota!)
  })

  it('deixa matérias sem dados fora e avisa; sem nada, cenários sem nota', () => {
    const p = projetarNota(estado([mat('a', 1, 10), mat('b', 2, 20)], [log('a', 50, 40)]), '2026-12-28')!
    expect(p.semDados).toEqual(['b'])
    expect(p.cobertura).toBeCloseTo(10 / 30, 2)
    const vazio = projetarNota(estado([mat('a', 1, 10)], []), '2026-12-28')!
    expect(vazio.cenarios.every((c) => c.nota === null)).toBe(true)
    expect(vazio.confianca).toBe('sem dados')
    expect(projetarNota(estado([], []), '2026-12-28')).toBeNull()
  })

  it('classifica a confiança pelos dados e pela cobertura', () => {
    expect(confiancaDaProjecao(0, 0)).toBe('sem dados')
    expect(confiancaDaProjecao(30, 1)).toBe('baixa')
    expect(confiancaDaProjecao(500, 0.4)).toBe('baixa')
    expect(confiancaDaProjecao(100, 0.9)).toBe('média')
    expect(confiancaDaProjecao(300, 0.9)).toBe('alta')
  })
})
