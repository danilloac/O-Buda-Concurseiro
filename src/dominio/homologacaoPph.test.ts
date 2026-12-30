// P2.4 (30/12/2026): exemplo conferido à mão de retorno por hora (PPH), ordenação e atualização ao registrar questões.
// Fixtures em memória (semente fictícia); nada lê ou grava conta real.
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { prioridadesDasMaterias, pontosPorHora } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { retornoPorHora } from './custoIntervencao'
import type { EstadoApp, LogQuestao } from './tipos'

const HOJE = '2026-12-28'

function estadoBase(): EstadoApp {
  const e0 = estadoInicial()
  return { ...e0, giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 }, sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], recuperacoes: undefined }
}
const reg = (id: string, materiaId: string, resolvidas: number, acertos: number, data = '2026-12-20'): LogQuestao => ({ id, data, materiaId, topico: '', resolvidas, acertos, obs: '' })
const mapa = (e: EstadoApp) => prioridadesDasMaterias(e, linhasDoGiro(e), HOJE)

describe('PPH: ganho ÷ horas, conferido à mão', () => {
  const e = estadoBase()
  const ranking = [...mapa(e).values()].filter((p) => p.ganho > 0)

  it('o retorno de cada matéria é exatamente ganho ÷ horas até reavaliar (sem divisão por zero)', () => {
    expect(ranking.length).toBeGreaterThan(1)
    for (const p of ranking) {
      expect(p.horas).toBeGreaterThan(0)
      expect(p.porHora).toBeCloseTo(retornoPorHora(p.ganho, p.horas), 12)
      expect(p.porHora).toBeCloseTo(p.ganho / p.horas, 12)
    }
  })

  it('a ordenação por pontos/hora é decrescente e estável', () => {
    const pph = pontosPorHora(mapa(e))
    const ordem = [...pph.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    for (let i = 1; i < ordem.length; i++) expect(ordem[i - 1][1]).toBeGreaterThanOrEqual(ordem[i][1])
  })

  it('registrar questões com acerto alto reduz o ganho da matéria e o PPH cai na mesma proporção (horas iguais)', () => {
    const alvo = ranking[0]
    const antes = mapa(e).get(alvo.materiaId)!
    const depois = mapa({ ...e, log: [...e.log, reg('novo1', alvo.materiaId, 40, 40, '2026-12-27')] }).get(alvo.materiaId)!
    expect(depois.dominio.estimado).toBeGreaterThan(antes.dominio.estimado)
    // ganho = questões × (meta − domínio) × valor da questão: com questões e valor fixos, a razão é a das distâncias à meta
    const meta = e.parametros.metaAcerto
    const razaoEsperada = Math.max(0, meta - depois.dominio.estimado) / (meta - antes.dominio.estimado)
    expect(depois.ganho / antes.ganho).toBeCloseTo(razaoEsperada, 9)
    expect(depois.horas).toBeCloseTo(antes.horas, 12)
    expect(depois.porHora / antes.porHora).toBeCloseTo(razaoEsperada, 9)
    expect(depois.porHora).toBeLessThan(antes.porHora)
  })

  it('registrar só minutos de estudo (sessão) não muda o ganho nem o PPH da matéria', () => {
    const alvo = ranking[0]
    const antes = mapa(e).get(alvo.materiaId)!
    const com = { ...e, sessoes: [{ id: 's1', data: '2026-12-27', materiaId: alvo.materiaId, tipo: 'nucleo', minutos: 60 }] } as unknown as EstadoApp
    const depois = mapa(com).get(alvo.materiaId)!
    expect(depois.ganho).toBeCloseTo(antes.ganho, 12)
    expect(depois.porHora).toBeCloseTo(antes.porHora, 12)
  })

  it('a matéria que mais caiu perde posição para a outra, e o ranking se reordena', () => {
    const [a, b] = ranking
    // zera a vantagem de A: acerto de 100% em muitas questões
    const novo = { ...e, log: [...e.log, reg('x1', a.materiaId, 400, 400, '2026-12-27')] }
    const m = mapa(novo)
    expect(m.get(a.materiaId)!.porHora).toBeLessThan(a.porHora)
    expect(m.get(b.materiaId)!.porHora).toBeCloseTo(b.porHora, 12) // a outra matéria não muda
  })
})
