import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { alternarFolga, diaDaSemanaSeg, diasEntre, ultimoDiaDoMes, folgasNaSemana, podeMarcarFolga, recadoDeConstancia, diasDoGiro, minutosPorDia, faixaConstancia, fmtMin, giroAGiro, resumoTopo, sequencias, somarDias, tempoNoPeriodo } from './evolucao'
import { registrarSessao } from './sessoes'
import type { EstadoApp } from './tipos'

const base = (): EstadoApp => {
  const e = estadoInicial()
  return { ...e, log: [], sessoes: [], giro: { ...e.giro, inicio: '2026-11-30', marcacoes: {}, errosMin: 0 } }
}
const estudar = (e: EstadoApp, data: string, minutos: number, frente: 'nucleo' | 'erros' = 'nucleo') =>
  registrarSessao(e, { data, materiaId: frente === 'erros' ? null : e.giro.ordem[0], frente, minutos })

describe('evolução', () => {
  it('soma dias', () => {
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02')
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('constância: o dia conta a partir do mínimo e questões do Log não contam tempo', () => {
    let e = estudar(base(), '2026-12-04', 15)
    e = estudar(e, '2026-12-03', 30)
    e = { ...e, log: [{ id: 'q', data: '2026-12-02', materiaId: 'x', topico: '', resolvidas: 50, acertos: 40, obs: '' }] }
    const f = faixaConstancia(e, '2026-12-04', 5)
    expect(f.map((d) => d.conta)).toEqual([false, false, false, true, false])
    expect(f[2]).toMatchObject({ minutos: 0 })
    const s = sequencias(e, '2026-12-04')
    expect(s).toEqual({ atual: 1, recorde: 1, hojeConta: false })
    const s2 = sequencias(estudar(e, '2026-12-04', 10), '2026-12-04')
    expect(s2.atual).toBe(2)
  })

  it('resumo do topo e semana do ciclo', () => {
    let e = estudar(base(), '2026-12-04', 50)
    e = estudar(e, '2026-12-01', 70, 'erros')
    e = estudar(e, '2026-11-29', 30)
    const r = resumoTopo(e, '2026-12-04')
    expect(r.hoje).toBe(50)
    expect(r.mes).toBe(120)
    expect(r.editalTotal).toBeGreaterThan(0)
    const dias = diasDoGiro(e, '2026-12-04')
    expect(dias).toHaveLength(7)
    expect(dias[0]).toMatchObject({ data: '2026-11-30', rotulo: 'SEG', minutos: 0 })
    expect(dias[1].minutos).toBe(70)
    expect(dias[6].futuro).toBe(true)
    expect(fmtMin(125)).toBe('2h05')
    const longo = { ...e, giro: { ...e.giro, inicio: '2026-11-27' } }
    const ultimos = diasDoGiro(longo, '2026-12-08')
    expect(ultimos.map((d) => d.data)).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'])
    expect(new Set(ultimos.map((d) => d.rotulo)).size).toBe(7)
  })

  it('ciclo a ciclo e período', () => {
    const e = estudar(estudar(base(), '2026-12-04', 40), '2026-12-02', 20, 'erros')
    const g = giroAGiro(e)
    expect(g.at(-1)).toMatchObject({ batida: null })
    expect(g.length).toBeLessThanOrEqual(6)
    const p = tempoNoPeriodo(e, '2026-12-04', 7)
    expect(p.minutos).toBe(60)
    expect(p.porFrente.map((x) => x.frente)).toEqual(['nucleo', 'erros'])
    expect(p.porMateria[0].minutos).toBe(40)
    expect(p.dias).toBe(7)
    expect(p.diasEstudados).toBe(2)
  })
})

describe('Tempo só pelos registros', () => {
  it('soma só as sessões do dia', () => {
    const m = minutosPorDia({
      sessoes: [
        { id: '1', data: '2026-12-05', materiaId: 'redes', frente: 'nucleo', minutos: 25 },
        { id: '2', data: '2026-12-05', materiaId: null, frente: 'erros', minutos: 15 },
      ] as never,
    })
    expect(m.get('2026-12-05')).toBe(40)
  })

  it('pausa segura a sequência sem somar dias', () => {
    // 01 e 03 estudados, 02 é folga: a sequência vai de 01 a 03 com 2 dias contados.
    let e = estudar(estudar(base(), '2026-12-01', 30), '2026-12-03', 30)
    expect(sequencias(e, '2026-12-03').atual).toBe(1)
    e = { ...e, folgas: ['2026-12-02'] }
    expect(sequencias(e, '2026-12-03')).toMatchObject({ atual: 2, recorde: 2 })
    // hoje é folga e ainda sem estudo: a sequência de ontem segue
    e = { ...e, folgas: ['2026-12-02', '2026-12-04'] }
    expect(sequencias(e, '2026-12-04').atual).toBe(2)
    expect(faixaConstancia(e, '2026-12-04', 3).map((d) => d.folga)).toEqual([true, false, true])
  })

  it('pausas: limite por semana (segunda a domingo) e só de hoje em diante', () => {
    let e = base() // limite padrão 1
    expect(podeMarcarFolga(e, '2026-12-04', '2026-12-04')).toBe(true)
    expect(podeMarcarFolga(e, '2026-12-03', '2026-12-04')).toBe(false)
    e = alternarFolga(e, '2026-12-04', '2026-12-04')
    expect(e.folgas).toEqual(['2026-12-04'])
    expect(folgasNaSemana(e, '2026-12-06')).toBe(1)
    expect(podeMarcarFolga(e, '2026-12-05', '2026-12-04')).toBe(false) // mesma semana, limite 1
    expect(podeMarcarFolga(e, '2026-12-07', '2026-12-04')).toBe(true) // segunda: outra semana
    expect(alternarFolga(e, '2026-12-05', '2026-12-04').folgas).toEqual(['2026-12-04'])
    expect(alternarFolga(e, '2026-12-04', '2026-12-04').folgas).toEqual([])
  })

  it('recado neutro quando a sequência caiu', () => {
    let e = estudar(estudar(base(), '2026-12-01', 30), '2026-12-02', 30)
    expect(recadoDeConstancia(e, '2026-12-03')).toBeNull() // ontem contou
    expect(recadoDeConstancia(e, '2026-12-05')).toMatch(/novo dia/) // ontem ficou de fora, sequência zerada
    e = { ...e, folgas: ['2026-12-04'] }
    expect(recadoDeConstancia(e, '2026-12-05')).toBeNull() // ontem foi folga
    expect(recadoDeConstancia(e, '2026-12-04')).toMatch(/pausa/)
  })
})

describe('diasEntre', () => {
  it('lista todos os dias do intervalo e marca os que contaram', () => {
    const e = { sessoes: [{ id: 'a', data: '2026-02-02', materiaId: 'x', frente: 'nucleo', minutos: 30, topico: '', obs: '', origem: 'registro', giro: 1 }], log: [], parametros: { minConstancia: 20 }, folgas: [] } as never
    const dias = diasEntre(e, '2026-02-01', '2026-02-28')
    expect(dias).toHaveLength(28)
    expect(dias.filter((d) => d.conta).map((d) => d.data)).toEqual(['2026-02-02'])
  })
  it('dia da semana começa na segunda e o último dia do mês acerta fevereiro', () => {
    expect(diaDaSemanaSeg('2026-12-21')).toBe(0)
    expect(ultimoDiaDoMes(2028, 2)).toBe('2028-02-29')
  })
})
