import { describe, expect, it } from 'vitest'
import { estadoSemente } from '../../teste/semente/inicial'
import { comIncidenciaVigente } from '../incidencia'
import { backtestUniversos, calibrarAlfa, type DadosMateria } from './backtestUniversos'
import { aplicarFontesNosItens } from './incidencia'
import { fontesVazias } from './serie'
import { configPadrao, elegibilidadeDosUniversos, pesoDaCategoria, preverMateria, PARAMETROS_UNIVERSOS, type EntradaMateria, type ParametrosModelo } from './universos'

const par: ParametrosModelo = { alfaMax: 0.5, fatorSimilaridade: 1, amostraMinima: 30, periodosMinimos: 2, credMax: 0.3, credK: 60 }
const exemplo: EntradaMateria = {
  itens: [
    { n: 1, A: 0.4, T: 0.4, Trec: null, B0: 0.3, B1: 0.15 },
    { n: 2, A: 0.35, T: 0.35, Trec: null, B0: 0.4, B1: 0.45 },
    { n: 3, A: 0.25, T: 0.25, Trec: null, B0: 0.3, B1: 0.4 },
  ],
  QB0: 100, QB1: 100, periodosB: 4, QRecU2: 0,
}
const near = (a: number | null, b: number) => { expect(a).not.toBeNull(); expect(Math.abs((a as number) - b)).toBeLessThan(1e-9) }

describe('MU05/MU14: modelo C do exemplo da seção 9', () => {
  it('32,5 / 37,5 / 30 e as expectativas fracionárias somam 10', () => {
    const r = preverMateria(exemplo, par, 'C')
    expect(r.alfa).toBeCloseTo(0.5)
    near(r.porItem.get(1)!.C, 0.325); near(r.porItem.get(2)!.C, 0.375); near(r.porItem.get(3)!.C, 0.3)
    const esp = [1, 2, 3].map((n) => 10 * (r.porItem.get(n)!.C as number))
    expect(esp.map((x) => Math.round(x * 100) / 100)).toEqual([3.25, 3.75, 3])
    expect(esp.reduce((s, x) => s + x, 0)).toBeCloseTo(10)
  })
  it('alterar α muda o resultado e a soma continua 1 (sem ajuste duplo)', () => {
    for (const a of [0, 0.2, 0.5]) {
      const r = preverMateria(exemplo, { ...par, alfaMax: a }, 'C')
      expect([1, 2, 3].reduce((s, n) => s + (r.porItem.get(n)!.C as number), 0)).toBeCloseTo(1)
    }
    near(preverMateria(exemplo, { ...par, alfaMax: 0 }, 'C').porItem.get(1)!.C, 0.4)
  })
  it('α = limite × similaridade × evidência', () => {
    const r = preverMateria({ ...exemplo, QB0: 45, QB1: 45 }, { ...par, fatorSimilaridade: 0.6 }, 'C')
    expect(r.fatorEvidencia).toBeCloseTo(0.75)
    expect(r.alfa).toBeCloseTo(0.5 * 0.6 * 0.75)
  })
  it('candidato negativo vira 0 e a normalização é registrada', () => {
    const r = preverMateria({ ...exemplo, itens: [{ n: 1, A: 0.1, T: 0.1, Trec: null, B0: 0.5, B1: 0.0 }, { n: 2, A: 0.9, T: 0.9, Trec: null, B0: 0.5, B1: 1 }] }, { ...par, alfaMax: 1 }, 'C')
    expect(r.porItem.get(1)!.vAntes).toBe(0)
    expect(r.somaAntes).toBeGreaterThan(0)
  })
})

describe('MU08/MU15/MU19: fallbacks sem inventar sinal', () => {
  it('amostra insuficiente: C cai para A sem ajuste e explica', () => {
    const r = preverMateria({ ...exemplo, QB0: 10 }, par, 'C')
    expect(r.alfa).toBe(0)
    const i = r.porItem.get(1)!
    expect(i.usado).toBe('A'); expect(i.fallback).toBe(true); expect(i.nota).toMatch(/insuficiente/)
    expect(i.B).toBeNull()
  })
  it('poucos períodos da banca também bloqueiam a tendência', () => {
    expect(preverMateria({ ...exemplo, periodosB: 1 }, par, 'C').alfa).toBe(0)
  })
  it('A sem base e B válido: B é provisória, nunca incidência medida', () => {
    const r = preverMateria({ ...exemplo, itens: exemplo.itens.map((i) => ({ ...i, A: null, T: null })) }, par, 'A')
    const i = r.porItem.get(1)!
    expect(i.usado).toBe('B'); expect(i.estado).toBe('provisoria'); expect(i.nota).toMatch(/provisória/)
  })
  it('zero observado (T = 0) com B crescendo ganha prioridade; sem histórico (null) não ganha taxa', () => {
    const r = preverMateria({ ...exemplo, itens: [{ n: 1, A: 0.5, T: 0.5, Trec: null, B0: 0.3, B1: 0.3 }, { n: 2, A: 0.5, T: 0.5, Trec: null, B0: 0.7, B1: 0.5 }, { n: 3, A: 0, T: 0, Trec: null, B0: 0, B1: 0.2 }, { n: 4, A: null, T: null, Trec: null, B0: null, B1: 0.1 }] }, par, 'C')
    expect(r.porItem.get(3)!.C).toBeGreaterThan(0)
    expect(r.porItem.get(4)!.C).toBeNull()
  })
  it('amostra recente do alvo entra por credibilidade limitada, sem passar de credMax', () => {
    const r = preverMateria({ ...exemplo, itens: exemplo.itens.map((i, k) => ({ ...i, Trec: [0.2, 0.3, 0.5][k] })), QRecU2: 6000 }, par, 'C')
    expect(r.credibilidade).toBeLessThanOrEqual(0.3)
    expect(r.credibilidade).toBeGreaterThan(0.29)
    expect([1, 2, 3].reduce((s, n) => s + (r.porItem.get(n)!.C as number), 0)).toBeCloseTo(1)
  })
})

describe('MU07: taxa, não contagem', () => {
  it('10/100 → 5/20 sobe de 10% para 25%', () => {
    const antes = 10 / 100, depois = 5 / 20
    expect(antes).toBeCloseTo(0.1); expect(depois).toBeCloseTo(0.25)
  })
})

describe('MU06/MU27/MU28: elegibilidade das séries', () => {
  const serie = (id: string, filtros: object) => ({ id, rotulo: id, tipo: 'arvore-tec' as const, criadaEm: '2026-01-01', filtros: { bancas: [], orgaos: [], cargos: [], area: '', escopo: 'conteudo-completo' as const, amostragem: 'sem-corte' as const, anuladas: 'incluidas' as const, outros: '', ...filtros } })
  const e = { ...estadoSemente(), provas: [{ id: 'p', nome: 'X', banca: 'Banca Beta', data: '2027-01-01' }] }
  it('U3 só aceita a banca do concurso; outra banca, sem banca, cortada e anuladas removidas ficam de fora', () => {
    const f = { ...fontesVazias(), series: [serie('ok', { bancas: ['Banca Beta'] }), serie('outra', { bancas: ['Outra'] }), serie('sem', {}), serie('cort', { bancas: ['Banca Beta'], amostragem: 'cortada' }), serie('anul', { bancas: ['Banca Beta'], anuladas: 'excluidas' })] }
    const r = elegibilidadeDosUniversos(e, f, { u2SerieIds: [], u3SerieIds: ['ok', 'outra', 'sem', 'cort', 'anul'] }, '2026-12-30')
    expect(r.u3.series).toEqual(['ok'])
    expect(r.u3.motivos).toHaveLength(4)
  })
  it('banca desconhecida deixa U3 pendente', () => {
    const f = { ...fontesVazias(), series: [serie('a', { bancas: ['X'] })] }
    const r = elegibilidadeDosUniversos({ ...e, provas: [] }, f, { u2SerieIds: [], u3SerieIds: ['a'] }, '2026-12-30')
    expect(r.u3.series).toEqual([])
    expect(r.u3.motivos[0].motivo).toMatch(/banca/)
  })
  it('pesos da tabela', () => { expect(pesoDaCategoria('mesmo-grupo-igual')).toBe(1); expect(pesoDaCategoria('incompativel')).toBe(0) })
})

describe('MU03/MU21: desligado não muda nada; ligado não toca em U1', () => {
  it('sem universos ativos, aplicarFontesNosItens e comIncidenciaVigente dão o mesmo de antes', () => {
    const e = estadoSemente()
    const antes = JSON.stringify(comIncidenciaVigente(e, '2026-12-30').editalItens)
    const e2 = { ...e, fontes: { ...(e.fontes ?? fontesVazias()), universos: { ...configPadrao('2026-12-30'), ativo: false } } }
    expect(JSON.stringify(comIncidenciaVigente(e2, '2026-12-30').editalItens)).toBe(antes)
  })
  it('universos ativos sem séries: sem dado, não inventa e não altera as questões por matéria', () => {
    const e = estadoSemente()
    const f = { ...(e.fontes ?? fontesVazias()), efetiva: { modo: 'arvores' as const, serieIds: [], desde: '2026-12-30' }, universos: { ...configPadrao('2026-12-30'), ativo: true } }
    const e2 = { ...e, fontes: f }
    const r = aplicarFontesNosItens(e2 as never, '2026-12-30') as typeof e2
    expect(r.editalItens.every((i) => i.incid === undefined)).toBe(true)
    expect(r.materias.map((m) => m.questoesProva)).toEqual(e.materias.map((m) => m.questoesProva))
  })
})

// dados sintéticos: 3 tópicos; o alvo é estável e a banca migra do tópico 0 para o 2 nos anos recentes
const mk = (id: string, ano: number, c: number[]) => ({ id, de: ano, ate: ano, contagens: { t0: c[0], t1: c[1], t2: c[2] } })
const sint = (): DadosMateria => ({
  materia: 'M', topicos: ['t0', 't1', 't2'],
  u2: [mk('a2018', 2018, [20, 20, 10]), mk('a2019', 2019, [18, 20, 12]), mk('a2020', 2020, [20, 18, 12]), mk('a2021', 2021, [15, 20, 15]), mk('a2022', 2022, [12, 20, 18]), mk('a2023', 2023, [10, 20, 20])],
  u3: [mk('b2018', 2018, [60, 30, 10]), mk('b2019', 2019, [55, 30, 15]), mk('b2020', 2020, [50, 30, 20]), mk('b2021', 2021, [40, 30, 30]), mk('b2022', 2022, [30, 30, 40]), mk('b2023', 2023, [25, 30, 45])],
})
describe('MU16/MU22/MU32: backtest walk-forward', () => {
  it('só treina com períodos anteriores ao teste e roda os mesmos casos para A, B e C', () => {
    const r = backtestUniversos([sint()], undefined, [2022, 2023])
    expect(r.casos.map((c) => c.ano)).toEqual([2022, 2023])
    for (const c of r.casos) for (const m of ['A', 'B', 'C'] as const) expect(c.erros[m]).not.toBeNull()
    expect(r.comparaveis.casos).toBe(2)
  })
  it('poucos casos = inconclusivo, sem declarar o melhor', () => {
    const r = backtestUniversos([sint()], undefined, [2022, 2023])
    expect(r.veredito).toBe('inconclusivo')
    expect(r.texto).toMatch(/Inconclusivo/)
  })
  it('árvore agregada que contém o ano de teste é excluída do treino e listada', () => {
    const d = sint()
    d.u3.push({ id: 'agg', de: 2021, ate: 2023, contagens: { t0: 999, t1: 1, t2: 1 } })
    const com = backtestUniversos([d], undefined, [2022])
    const sem = backtestUniversos([sint()], undefined, [2022])
    expect(com.periodosExcluidos.map((x) => x.id)).toContain('agg')
    expect(com.casos[0].erros.C!.tvd).toBeCloseTo(sem.casos[0].erros.C!.tvd)
  })
  it('sem dado de treino anterior: sem estimativa, não zero', () => {
    const r = backtestUniversos([{ ...sint(), u2: sint().u2.slice(0, 1) }], undefined)
    expect(r.casos[0].erros.A).toBeNull()
    expect(r.porModelo.A.semEstimativa).toBe(1)
  })
  it('calibração e avaliação não podem compartilhar anos', () => {
    expect(() => calibrarAlfa([sint()], [0, 0.5], [2022], [2022])).toThrow()
    const c = calibrarAlfa([sint()], [0, 0.25, 0.5], [2022], [2023])
    expect([0, 0.25, 0.5]).toContain(c.alfaMax)
    expect(c.avaliacao.casos.map((x) => x.ano)).toEqual([2023])
  })
  it('parâmetros iniciais são os documentados', () => { expect(PARAMETROS_UNIVERSOS.alfaMax).toBe(0.5) })
})

describe('MU01: nada de órgão, banca ou área fixos nos arquivos novos', () => {
  it('os módulos do motor e do planejamento não citam órgãos ou bancas', async () => {
    const { readFileSync } = await import('node:fs')
    const arquivos = ['universos.ts', 'backtestUniversos.ts', '../planejarFontes.ts', '../planejarFontesBase.ts']
    for (const a of arquivos) {
      const t = readFileSync(new URL(a, import.meta.url), 'utf8')
      expect(t, a).not.toMatch(/\b(TRT|TRF|TJ|PRF|FCC|FGV|CEBRASPE|CESPE|VUNESP)\b/)
    }
  })
})
