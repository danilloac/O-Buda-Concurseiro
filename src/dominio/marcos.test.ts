import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { alterarCadernos } from './cadernos'
import { alterarProgresso, cadernosTerminados, etapaSemTotal, etapasDoCaderno, idDoCaderno, marcoPendente, registrarMarcosVistos } from './marcos'
import { aplicarLeituraTec } from './tec'
import type { EstadoApp, LogQuestao } from './tipos'

const MAT = 'redes'
const linha = (n: number, acertos: number, data = '2026-12-01', extra: Partial<LogQuestao> = {}): LogQuestao => ({
  id: `t${Math.random()}`,
  data,
  materiaId: MAT,
  topico: 'x',
  resolvidas: n,
  acertos,
  obs: '',
  ...extra,
})
const limpo = (): EstadoApp => ({ ...estadoInicial(), log: [] })
const comTotal = (total = 300): EstadoApp => alterarProgresso(limpo(), MAT, 'nucleo', { total })
const mat = (e: EstadoApp) => e.materias.find((m) => m.id === MAT)!

describe('Etapas e marcos dos cadernos', () => {
  it('sem total não há etapas', () => {
    expect(etapasDoCaderno(mat(estadoInicial()), 'nucleo', [])).toBeNull()
  })

  it('sem total mostra só etapas de 30 sobre o que foi registrado', () => {
    const e = limpo()
    expect(etapaSemTotal(mat(e), 'nucleo', [linha(70, 40)])).toMatchObject({ etapaAtual: 3, feitasNaEtapa: 10, faltamNaEtapa: 20, tamanho: 30 })
    expect(etapaSemTotal(mat(comTotal()), 'nucleo', [])).toBeNull()
  })

  it('divide 300 questões em 10 etapas de 30 e mostra quanto falta', () => {
    const e = comTotal()
    const c = etapasDoCaderno(mat(e), 'nucleo', [linha(66, 40)])!
    expect(c).toMatchObject({ nEtapas: 10, etapaAtual: 3, feitasNaEtapa: 6, faltamNaEtapa: 24, feitas: 66 })
    expect(c.marcos.map((m) => m.questoes)).toEqual([75, 150, 225, 300])
    expect(c.proximo?.pct).toBe(25)
  })

  it('a sobra de uma etapa conta para a próxima e o último trecho pode ser menor', () => {
    const e = alterarProgresso(estadoInicial(), MAT, 'nucleo', { total: 70 })
    const c = etapasDoCaderno(mat(e), 'nucleo', [linha(65, 50)])!
    expect(c).toMatchObject({ nEtapas: 3, etapaAtual: 3, tamanhoDaEtapaAtual: 10, faltamNaEtapa: 5 })
    expect(etapasDoCaderno(mat(e), 'nucleo', [linha(90, 50)])!).toMatchObject({ concluido: true, feitas: 70, pct: 1 })
  })

  it('o número lido do Tec acerta a conta e só soma o lançado depois', () => {
    let e = comTotal()
    const r = aplicarLeituraTec(e, { lote: 'a', leitura: '2026-12-10', cadernos: [{ id: 111111, materia: 'Redes', parte: 'nucleo', total: 300, resolvidas: 100, acertos: 70 }] })
    expect(r.resumo).toMatchObject({ ok: true, cadernos: 1, cadernosSemParte: [] })
    e = r.estado
    const log = [linha(40, 20, '2026-12-05'), linha(8, 6, '2026-12-10'), linha(10, 5, '2026-12-11'), linha(7, 7, '2026-12-12', { obs: 'Tec' })]
    expect(etapasDoCaderno(mat(e), 'nucleo', log)).toMatchObject({ feitas: 110, acertos: 75 })
  })

  it('sem leitura, soma os registros; ramos só contam os registros dos ramos', () => {
    let e = estadoInicial()
    e = { ...e, materias: e.materias.map((m) => (m.id === MAT ? { ...m, temCauda: true } : m)) }
    e = alterarProgresso(alterarProgresso(e, MAT, 'nucleo', { total: 100 }), MAT, 'cauda', { total: 50 })
    const log = [linha(30, 20), linha(10, 5, '2026-12-02', { parte: 'cauda' })]
    expect(etapasDoCaderno(mat(e), 'nucleo', log)!.feitas).toBe(30)
    expect(etapasDoCaderno(mat(e), 'cauda', log)!.feitas).toBe(10)
  })

  it('a leitura do Tec encontra a parte pelo número do caderno no link', () => {
    let e = estadoInicial()
    e = { ...e, materias: e.materias.map((m) => (m.id === MAT ? { ...m, temCauda: true } : m)) }
    e = alterarCadernos(e, MAT, { nucleo: '111111', cauda: 'https://www.tecconcursos.com.br/questoes/cadernos/222222' })
    const r = aplicarLeituraTec(e, {
      lote: 'b',
      leitura: '2026-12-10',
      cadernos: [
        { id: '222222', materia: 'Redes', total: 80, resolvidas: 10, acertos: 5 },
        { id: '999999', materia: 'Redes', total: 80, resolvidas: 10, acertos: 5 },
      ],
    })
    expect(mat(r.estado).progresso?.cauda).toMatchObject({ total: 80, tecId: '222222', tecResolvidas: 10 })
    expect(mat(r.estado).progresso?.nucleo).toBeUndefined()
    expect(r.resumo.cadernosSemParte).toEqual([{ id: '999999', materia: 'Redes' }])
  })

  it('valida os cadernos da leitura', () => {
    const r = aplicarLeituraTec(estadoInicial(), { lote: 'c', leitura: '2026-12-10', cadernos: [{ id: 1, materia: 'Redes', total: 10, resolvidas: 20, acertos: 1 }] })
    expect(r.resumo.ok).toBe(false)
  })

  it('marco batido aparece uma vez, compara o trecho e conta o caderno terminado', () => {
    let e = comTotal()
    e = { ...e, log: [...e.log, linha(80, 50)] }
    const p = marcoPendente(e)!
    expect(p).toMatchObject({ pcts: [25], acertoTrecho: 50 / 80, acertoAnterior: null })
    e = registrarMarcosVistos(e, p, true, '2026-12-02')
    expect(marcoPendente(e)).toBeNull()
    e = { ...e, log: [...e.log, linha(80, 60, '2026-12-03')] }
    const q = marcoPendente(e)!
    expect(q.pcts).toEqual([50])
    expect(q.acertoTrecho).toBeCloseTo(60 / 80)
    e = registrarMarcosVistos(e, q, false, '2026-12-03')
    expect(mat(e).progresso?.nucleo?.marcos?.map((m) => [m.pct, m.resgatado])).toEqual([[25, true], [50, false]])
    expect(cadernosTerminados(e)).toBe(0)
    e = { ...e, log: [...e.log, linha(200, 100, '2026-12-04')] }
    expect(cadernosTerminados(e)).toBe(1)
    expect(marcoPendente(e)!.pcts).toEqual([75, 100])
  })

  it('reconhece o número do caderno no link', () => {
    expect(idDoCaderno('https://www.tecconcursos.com.br/questoes/cadernos/123456')).toBe('123456')
    expect(idDoCaderno('123456')).toBe('123456')
    expect(idDoCaderno('https://exemplo.com')).toBeUndefined()
  })
})
