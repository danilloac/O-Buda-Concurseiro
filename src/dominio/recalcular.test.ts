import { describe, expect, it } from 'vitest'
import { AGORA, HOJE, plano } from './concursos.test.helpers'
import { aplicarRecalculo, desfazerRecalculo, evidenciaDoRecalculo, planejarRecalculo, situacaoDoNumero } from './recalcular'
const cofreDe = (e: EstadoApp) => ({ atual: e, outros: [] }) as unknown as Cofre
import type { Cofre } from './planos'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp } from './tipos'

const prova = (id: string, contagens: Record<number, number>): ProvaAnterior => ({ id, concurso: `P${id}`, orgao: 'TRT', cargo: 'Analista', banca: 'FCC', data: '2026-06-01', total: 60, anuladas: 0, fonte: 't', contagens })
const BLOCOS = { Gerais: { questoes: 20, peso: 1, minimo: null }, Específicos: { questoes: 40, peso: 2, minimo: null } }

function base(origens: Record<string, 'edital' | 'digitado' | 'estimado' | undefined>, q: Record<string, number>): EstadoApp {
  const e = plano()
  return {
    ...e,
    notaSimulada: { ...e.notaSimulada!, blocos: BLOCOS },
    provasAnteriores: [prova('a', { 1: 5, 5: 5, 7: 10, 10: 20 })],
    materias: e.materias.map((m) => ({ ...m, questoesProva: q[m.id] ?? null, questoesOrigem: origens[m.id] })),
  }
}

describe('Recalcular tudo', () => {
  it('só refaz o que o app estimou; digitado e edital ficam', () => {
    const e = base({ port: 'estimado', mat: 'estimado', dir: 'digitado', ti: 'edital' }, { port: 15, mat: 5, dir: 10, ti: 30 })
    const p = planejarRecalculo(e, evidenciaDoRecalculo(e, cofreDe(e), HOJE), new Set(), HOJE)
    expect(p.protegidas.map((x) => x.nome).sort()).toEqual(['Direito', 'Tecnologia da Informação'])
    expect(p.questoes.every((x) => x.situacao === 'estimado')).toBe(true)
    const novo = aplicarRecalculo(e, p, new Set(), AGORA)
    expect(novo.materias.find((m) => m.id === 'dir')!.questoesProva).toBe(10)
    expect(novo.materias.find((m) => m.id === 'ti')!.questoesProva).toBe(30)
    const g = novo.materias.filter((m) => m.id === 'port' || m.id === 'mat').reduce((s, m) => s + (m.questoesProva ?? 0), 0)
    expect(g).toBe(20)
    expect(novo.ultimoRecalculo).toBeTruthy()
  })

  it('origem desconhecida não muda sem escolha, e muda com ela', () => {
    const e = base({}, { port: 24, mat: 1 })
    expect(situacaoDoNumero(e.materias[0])).toBe('incerto')
    const ev = evidenciaDoRecalculo(e, cofreDe(e), HOJE)
    const p = planejarRecalculo(e, ev, new Set(), HOJE)
    expect(p.questoes).toEqual([])
    expect(p.duvidosas.length).toBeGreaterThan(0)
    const sem = aplicarRecalculo(e, p, new Set(), AGORA)
    expect(sem.materias.find((m) => m.id === 'port')!.questoesProva).toBe(24)
    const ids = new Set(p.duvidosas.map((x) => x.materiaId))
    const p2 = planejarRecalculo(e, ev, ids, HOJE)
    const com = aplicarRecalculo(e, p2, ids, AGORA)
    expect(com.materias.find((m) => m.id === 'port')!.questoesProva).not.toBe(24)
    expect(com.materias.find((m) => m.id === 'port')!.questoesOrigem).toBe('estimado')
  })

  it('desfazer devolve o que estava', () => {
    const e = base({ port: 'estimado', mat: 'estimado' }, { port: 19, mat: 1 })
    const p = planejarRecalculo(e, evidenciaDoRecalculo(e, cofreDe(e), HOJE), new Set(), HOJE)
    const novo = aplicarRecalculo(e, p, new Set(), AGORA)
    const volta = desfazerRecalculo(novo)
    expect(volta.materias.map((m) => m.questoesProva)).toEqual(e.materias.map((m) => m.questoesProva))
    expect(volta.ultimoRecalculo).toBeUndefined()
  })

  it('sem nada mudado, não há mudança', () => {
    const e = base({ dir: 'digitado' }, { dir: 10 })
    const p = planejarRecalculo(e, evidenciaDoRecalculo(e, cofreDe(e), HOJE), new Set(), HOJE)
    expect(p.questoes).toEqual([])
  })
})
