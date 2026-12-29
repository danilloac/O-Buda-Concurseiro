import { describe, expect, it } from 'vitest'
import { backtestDeTopicos, backtestDoRetorno, spearman } from './validacaoEstatistica'
import type { ProvaAnterior } from './provasAnteriores'
import type { LogQuestao } from './tipos'

const itens = [1, 2, 3, 4].map((n) => ({ n, materiaId: 'm' }))
const prova = (ano: number, c: number[]): ProvaAnterior => ({ id: `p${ano}`, concurso: `C ${ano}`, orgao: 'O', cargo: 'A', banca: 'FCC', data: `${ano}-06-01`, total: 60, anuladas: 0, fonte: 't', contagens: Object.fromEntries(c.map((v, i) => [i + 1, v])) })

describe('backtest da previsão por tópico', () => {
  it('poucas provas: estimativa não validada, com o motivo', () => {
    const r = backtestDeTopicos([prova(2020, [5, 5, 5, 5]), prova(2021, [5, 5, 5, 5])], itens)
    expect(r.situacao).toBe('nao-validada')
    expect(r.motivo).toContain('não validada')
  })
  it('tópicos estáveis ao longo dos anos: os tópicos das provas anteriores vencem a divisão igual', () => {
    const provas = Array.from({ length: 10 }, (_, k) => prova(2014 + k, [12, 4, 3, 1]))
    const r = backtestDeTopicos(provas, itens)
    expect(r.situacao).toBe('validada')
    const m = (n: string) => r.modelos.find((x) => x.nome === n)!.maePontos
    expect(m('ponderado')).toBeLessThan(m('neutro'))
  })
  it('tópicos que mudam sem padrão: não valida (não promete acurácia)', () => {
    const sorteio = [[10, 1, 8, 1], [1, 9, 1, 9], [8, 8, 2, 2], [2, 2, 8, 8], [9, 1, 1, 9], [1, 8, 9, 2], [7, 7, 3, 3], [3, 3, 7, 7], [9, 2, 2, 7], [2, 9, 7, 2]]
    expect(backtestDeTopicos(sorteio.map((c, k) => prova(2014 + k, c)), itens).situacao).toBe('nao-validada')
  })
  it('cadernos repetidos e provas posteriores não vazam para o treino', () => {
    const base = Array.from({ length: 6 }, (_, k) => prova(2018 + k, [12, 4, 3, 1]))
    const dup = [...base, { ...base[2], id: 'dup' }]
    expect(backtestDeTopicos(dup, itens).amostra).toBe(backtestDeTopicos(base, itens).amostra)
  })
})

const lg = (id: string, data: string, materiaId: string, resolvidas: number, acertos: number): LogQuestao => ({ id, data, materiaId, topico: '', resolvidas, acertos, obs: '' })
const par = { metaAcerto: 0.8 } as never

describe('backtest do retorno em pontos por hora', () => {
  it('spearman: ordem igual = 1, inversa = −1', () => {
    expect(spearman([1, 2, 3], [10, 20, 30])).toBeCloseTo(1)
    expect(spearman([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1)
  })
  it('sem histórico suficiente: estimativa não validada', () => {
    const r = backtestDoRetorno({ log: [lg('a', '2026-12-01', 'x', 20, 10)], parametros: par }, new Map([['x', 10]]))
    expect(r.situacao).toBe('nao-validada')
    expect(r.motivo).toContain('não validada')
  })
  it('com histórico longo: compara com baselines e informa observações e cortes', () => {
    const mats = ['a', 'b', 'c', 'd', 'e']
    const antes = [0.3, 0.45, 0.6, 0.72, 0.78]
    const depois = [0.55, 0.62, 0.7, 0.75, 0.79]
    const log: LogQuestao[] = []
    mats.forEach((m, k) => {
      for (let d = 1; d <= 28; d += 3) log.push(lg(`${m}${d}`, `2026-11-${String(d).padStart(2, '0')}`, m, 12, Math.round(12 * (d <= 15 ? antes[k] : depois[k]))))
    })
    const q = new Map(mats.map((m, k) => [m, 6 + k]))
    const r = backtestDoRetorno({ log, parametros: par }, q)
    expect(r.cortes).toBeGreaterThan(0)
    expect(r.observacoes).toBeGreaterThan(0)
    expect(r.modelos.map((m) => m.nome)).toEqual(['ganho-marginal', 'incidencia-x-dificuldade', 'dificuldade', 'incidencia'])
    // com poucas observações o resultado nunca se declara validado
    if (r.observacoes < 15) expect(r.situacao).toBe('nao-validada')
  })
})
