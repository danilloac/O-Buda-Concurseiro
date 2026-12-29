import { describe, expect, it } from 'vitest'
import { AGORA, HOJE, plano } from './concursos.test.helpers'
import { assuntosDoPlano } from './dominioAssunto'
import { analiseDaIncidencia, comIncidenciaVigente, criterioDoPlano } from './incidencia'
import { aplicarCriterioDasProvas, provasBancaDe } from './importacao'
import { mapaDoEstado } from './mapaPontos'
import { estruturaDaProva } from './notaSimulada'
import { criterioPadrao, type ProvaAnterior } from './provasAnteriores'
import { definirQuestoesDaMateria, definirRegrasDoConcurso, estadoDoConcurso } from './quadroConcurso'
import { backtestTemporal } from './tendencia'
import { recalcular } from './centralProvas'
import type { EstadoApp } from './tipos'

// Regressão da TERCEIRA auditoria independente (C1 a C3). Dados fictícios: nenhum backup real entra no repositório.

const GERAIS = 'Conhecimentos Gerais'
const ESPEC = 'Conhecimentos Específicos'
const regrasTotais = (e: EstadoApp, g: number, c: number) =>
  definirRegrasDoConcurso(e, 'TRT 4', { blocos: { [GERAIS]: { questoes: g, peso: 1, minimo: null }, [ESPEC]: { questoes: c, peso: 2, minimo: null } } }, true, 'totais', AGORA)
const ficha = (id: string, data: string, contagens: Record<number, number>, extra: Partial<ProvaAnterior> = {}): ProvaAnterior => ({
  id,
  concurso: `P ${id}`,
  orgao: 'TRT 4',
  cargo: 'Analista Judiciário TI',
  banca: 'FCC',
  data,
  total: Object.values(contagens).reduce((s, v) => s + v, 0),
  anuladas: 0,
  fonte: 't',
  contagens,
  hash: `h-${id}`,
  ...extra,
})
const provas3 = (): ProvaAnterior[] => [
  ficha('a', '2026-06-01', { 1: 8, 2: 5, 3: 4, 4: 2, 5: 1, 7: 12, 8: 8, 10: 10, 11: 10 }),
  ficha('b', '2025-06-01', { 1: 9, 2: 5, 3: 4, 4: 2, 7: 12, 8: 8, 10: 10, 11: 10 }),
  ficha('c', '2024-06-01', { 1: 10, 2: 5, 3: 3, 4: 2, 7: 13, 8: 7, 10: 10, 11: 10 }),
]
const criterio = (e: EstadoApp, filtro: Partial<NonNullable<EstadoApp['criterioProvas']>['filtro']> = {}) => ({ ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 3, filtro: { ...criterioPadrao('FCC').filtro, ...filtro }, alvo: criterioDoPlano(e, 'FCC', HOJE).alvo })
/** Foto de incidência gravada nos itens, como a do backup (derivada das provas elegíveis na data da gravação). */
const comFoto = (): EstadoApp => {
  const e = { ...regrasTotais(plano(), 20, 40), provasAnteriores: provas3() }
  return aplicarCriterioDasProvas(e, criterio(e), HOJE)
}
const somaMapa = (e: EstadoApp, hoje = HOJE) => mapaDoEstado(e, hoje).contadas

describe('C1: sem prova elegível a foto derivada não volta como incidência medida', () => {
  it('a foto de partida existe e vale quando há provas elegíveis (controle)', () => {
    const e = comFoto()
    expect(e.editalItens.some((i) => (i.incid ?? 0) > 0)).toBe(true)
    expect(somaMapa(e)).toBeGreaterThan(0)
  })
  it('filtro que não encontra nenhuma prova: Central, mapa, matriz e prioridades concordam em zero', () => {
    const e = comFoto()
    const c = { ...e, criterioProvas: criterio(e, { bancas: ['BANCA-INEXISTENTE'] }) }
    expect(analiseDaIncidencia(c, HOJE).escopo.provasNaConta).toBe(0)
    expect(somaMapa(c)).toBe(0)
    for (const [, m] of assuntosDoPlano(c, HOJE)) for (const a of m.assuntos) expect(a.incidencia.contadas).toBe(0)
    expect(comIncidenciaVigente(c, HOJE).editalItens.every((i) => i.incid === undefined)).toBe(true)
  })
  it('todas as provas desativadas, lidas direto do estado (backup), sem rotina de limpeza', () => {
    const e = comFoto()
    const c = { ...e, provasAnteriores: e.provasAnteriores!.map((p) => ({ ...p, ativa: false })) }
    expect(c.editalItens.some((i) => (i.incid ?? 0) > 0)).toBe(true) // a foto antiga continua gravada
    expect(analiseDaIncidencia(c, HOJE).escopo.provasNaConta).toBe(0)
    expect(somaMapa(c)).toBe(0)
  })
  it('data de corte anterior ao histórico: as provas "futuras" não alimentam o mapa', () => {
    const e = comFoto()
    expect(analiseDaIncidencia(e, '2020-01-01').escopo.provasNaConta).toBe(0)
    expect(somaMapa(e, '2020-01-01')).toBe(0)
  })
  it('nada some do histórico: reativar o filtro ou a prova devolve o mesmo número, provas e Log intactos', () => {
    const e = comFoto()
    const vazio = { ...e, criterioProvas: criterio(e, { bancas: ['BANCA-INEXISTENTE'] }) }
    expect(vazio.provasAnteriores).toEqual(e.provasAnteriores)
    expect(vazio.log).toEqual(e.log)
    const volta = { ...vazio, criterioProvas: e.criterioProvas }
    expect(somaMapa(volta)).toBeCloseTo(somaMapa(e), 9)
  })
  it('a incidência trazida só pelo edital, sem nenhuma prova registrada, continua valendo', () => {
    const e = { ...regrasTotais(plano(), 20, 40), provasAnteriores: [] as ProvaAnterior[] }
    const doEdital = { ...e, editalItens: e.editalItens.map((i, k) => ({ ...i, incid: k + 1 })) }
    expect(comIncidenciaVigente(doEdital, HOJE).editalItens.map((i) => i.incid)).toEqual(doEdital.editalItens.map((i) => i.incid))
    expect(somaMapa(doEdital)).toBeGreaterThan(0)
  })
  it('o fluxo normal de desativar tudo (recalcular) continua limpando a foto gravada', () => {
    const e = comFoto()
    const c = recalcular(e, e.provasAnteriores!.map((p) => ({ ...p, ativa: false })), HOJE)
    expect(c.editalItens.every((i) => i.incid === undefined)).toBe(true)
    expect(somaMapa(c)).toBe(0)
  })
  it('aplicar um critério sem amostra é recusado (política explícita): o estado fica como estava', () => {
    const e = comFoto()
    const r = aplicarCriterioDasProvas(e, criterio(e, { bancas: ['BANCA-INEXISTENTE'] }), HOJE)
    expect(r).toBe(e)
    expect(provasBancaDe(r)).toBe(provasBancaDe(e))
  })
})

describe('C2: estimativas gravadas no plano sem quadro por concurso não ficam congeladas', () => {
  /** Plano sem quadros por concurso, todas as matérias com número inteiro gravado como estimativa. */
  const comEstimativas = (origem: 'estimado' | 'digitado' = 'estimado'): EstadoApp => {
    const base = { ...regrasTotais(plano(), 20, 40), provasAnteriores: provas3() }
    const q: Record<string, number> = { port: 15, mat: 5, dir: 30, ti: 10 }
    const blocos = { [GERAIS]: { questoes: 20, peso: 1, minimo: null }, [ESPEC]: { questoes: 40, peso: 2, minimo: null } }
    return { ...base, quadros: undefined, notaSimulada: { ...base.notaSimulada!, blocos }, materias: base.materias.map((m) => ({ ...m, questoesProva: q[m.id], questoesOrigem: origem })) }
  }
  const qs = (e: EstadoApp) => [...estruturaDaProva(e, HOJE).materias.values()].map((m) => [m.materia.id, m.questoes] as const)
  const semProvas = (e: EstadoApp): EstadoApp => ({ ...e, criterioProvas: criterio(e, { bancas: ['BANCA-INEXISTENTE'] }) })

  it('mudar o filtro/as provas muda a previsão, e o total do bloco continua fechando', () => {
    const e = comEstimativas()
    const com = qs(e)
    const sem = qs(semProvas(e))
    expect(sem).not.toEqual(com)
    const total = (l: typeof com, ids: string[]) => l.filter(([id]) => ids.includes(id)).reduce((s, [, q]) => s + q, 0)
    for (const x of [com, sem]) {
      expect(total(x, ['port', 'mat'])).toBeCloseTo(20, 9)
      expect(total(x, ['dir', 'ti'])).toBeCloseTo(40, 9)
    }
    // sem nenhuma prova elegível a divisão é neutra e provisória (por igual), não a estimativa antiga
    expect(sem.find(([id]) => id === 'port')![1]).toBeCloseTo(10, 9)
  })
  it('número digitado pela pessoa (ou do edital) continua preservado', () => {
    const e = comEstimativas('digitado')
    expect(qs(semProvas(e))).toEqual([['port', 15], ['mat', 5], ['dir', 30], ['ti', 10]])
  })
  it('estimativa mais número travado: só a estimada é refeita, e o travado não muda', () => {
    const base = comEstimativas()
    const e = { ...base, materias: base.materias.map((m) => (m.id === 'port' ? { ...m, questoesOrigem: 'digitado' as const, questoesProva: 12 } : m)) }
    const r = new Map(qs(semProvas(e)))
    expect(r.get('port')).toBe(12)
    expect(r.get('mat')).toBeCloseTo(8, 9) // o que sobra do total oficial 20
  })
  it('a visão por concurso já resolvida não é refeita uma segunda vez (nem solta número travado)', () => {
    const base = comEstimativas()
    const comQuadro = definirQuestoesDaMateria({ ...regrasTotais(plano(), 20, 40), provasAnteriores: provas3(), materias: base.materias }, 'TRT 4', 'port', 14, 'manual', AGORA)
    const visao = estadoDoConcurso(comQuadro, 'TRT 4', HOJE)
    const estrutura = new Map(qs(visao))
    for (const m of visao.materias) if (m.questoesProva !== null) expect(estrutura.get(m.id)).toBeCloseTo(m.questoesProva as number, 9)
    expect(estrutura.get('port')).toBe(14)
  })
})

describe('C3: a tendência por tópico só é validada com melhora real', () => {
  /** Prova completa de 60 questões: o assunto 1 tem `contagem(k)` e o 2 o resto (a taxa por oportunidade é a do assunto 1). */
  const serie = (contagem: (k: number) => number): ProvaAnterior[] =>
    Array.from({ length: 10 }, (_, k) => ficha(`s${k}`, `${2017 + k}-01-01`, { 1: contagem(k), 2: 60 - contagem(k) }, { total: 60, anuladasNasContagens: 'sim', ativa: true }))
  const c = (e: EstadoApp) => ({ ...criterio(e), recencia: true, semelhanca: false, filtro: { ...criterio(e).filtro, bancas: [], cargos: [], orgaos: [] } })

  it('incidência constante: erro 0 contra 0 não valida', () => {
    const e = plano()
    const b = backtestTemporal(serie(() => 10), c(e), [1, 2], HOJE)
    expect(b.calibrado).toBe(true)
    expect(b.mae.tendencia).toBeLessThan(1e-9)
    expect(b.mae.recencia).toBeLessThan(1e-9)
    expect(b.validado).toBe(false)
  })
  it('um tópico de incidência constante em provas parcialmente classificadas (caso do relatório): erro exato 0 contra 0 não valida', () => {
    const e = plano()
    const ps = Array.from({ length: 10 }, (_, k) => ficha(`k${k}`, `${2017 + k}-01-01`, { 1: 10 }, { total: 60, anuladasNasContagens: 'sim', semClassificacao: { ignoradas: 50, ambiguas: 0, foraEscopo: 0 }, ativa: true }))
    const b = backtestTemporal(ps, c(e), [1], HOJE)
    expect(b.testes).toBe(7)
    expect(b.mae.tendencia).toBe(0)
    expect(b.mae.recencia).toBe(0)
    expect(b.validado).toBe(false)
  })
  it('amostra curta não valida', () => {
    const e = plano()
    expect(backtestTemporal(serie((k) => k + 2).slice(0, 3), c(e), [1, 2], HOJE).validado).toBe(false)
  })
  it('crescimento real com melhora suficiente continua validado', () => {
    const e = plano()
    const b = backtestTemporal(serie((k) => 2 + k * 3), c(e), [1, 2], HOJE)
    expect(b.mae.tendencia!).toBeLessThan(b.mae.recencia!)
    expect(b.validado).toBe(true)
  })
})
