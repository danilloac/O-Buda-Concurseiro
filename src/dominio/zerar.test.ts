import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { comId } from './planos'
import { registrarSessao } from './sessoes'
import { contarRegistros, zerarRegistros } from './zerar'

const base = () => {
  const e = comId(estadoInicial())
  const m = e.materias.find((x) => x.entraNoGiro)!
  return registrarSessao(e, { data: '2026-12-04', materiaId: m.id, frente: 'nucleo', minutos: 30, topico: 'Teste', obs: '', origem: 'registro' })
}

describe('zerar registros', () => {
  it('zera só as partes escolhidas e mantém a estrutura', () => {
    const e = base()
    expect(e.sessoes.length).toBeGreaterThan(0)
    expect(e.log.length).toBeGreaterThan(0)
    const z = zerarRegistros(e, ['estudos'], '2026-12-04')
    expect(z.sessoes).toEqual([])
    expect(z.agendadas).toEqual([])
    expect(z.giro.marcacoes).toEqual({})
    expect(z.giro.errosMin).toBe(0)
    expect(z.log).toEqual(e.log)
    expect(z.materias).toEqual(e.materias)
    expect(z.editalItens).toEqual(e.editalItens)
    expect(z.planoId).toBe(e.planoId)
    expect(z.giro.numero).toBe(e.giro.numero)
  })

  it('zera tudo o que vem marcado por padrão', () => {
    const e = base()
    const z = zerarRegistros(e, ['estudos', 'questoes', 'simulados', 'giros'], '2026-12-04')
    expect(contarRegistros(z)).toMatchObject({ estudos: 0, questoes: 0, simulados: 0, giros: 0 })
    expect(z.giro).toMatchObject({ numero: 1, inicio: '2026-12-04' })
    expect(z.errosTec.materias).toEqual([])
    expect(z.importacoes).toEqual([])
    expect(z.parametros).toEqual(e.parametros)
    expect(z.provas).toEqual(e.provas)
  })

  it('ao zerar só os ciclos, as sessões do ciclo atual vão para o ciclo 1', () => {
    const e = base()
    const z = zerarRegistros(e, ['giros'], '2026-12-04')
    expect(z.sessoes.length).toBe(e.sessoes.length)
    expect(z.sessoes.every((s) => s.giro === 1 || s.giro === 0)).toBe(true)
    expect(z.historico).toEqual([])
  })

  it('sem partes, não muda nada', () => {
    const e = base()
    expect(zerarRegistros(e, [], '2026-12-04')).toBe(e)
  })
})
