import { describe, expect, it } from 'vitest'
import { estadoInicial } from './inicial'
import { carimbar, nuvemMudou, reaplicar, type Mudanca } from './sincronia'
import { registrarSessao } from '../dominio/sessoes'
import { comId, type Cofre } from '../dominio/planos'

const hoje = '2026-12-07'

function cofreBase(): Cofre {
  const e = comId(estadoInicial())
  return carimbar({ atual: { ...e, giro: { ...e.giro, inicio: '2026-11-27' } }, outros: [] }, new Date('2026-12-06T10:00:00Z'))
}

describe('sincronia entre aparelhos', () => {
  it('registro do celular não some quando a aba velha do computador registra depois', () => {
    const base = cofreBase()
    const materia = base.atual.materias[0].id
    // Celular: caderno de erros, vai para a nuvem.
    const erros: Mudanca = (c) => ({ ...c, atual: registrarSessao(c.atual, { data: hoje, materiaId: null, frente: 'erros', minutos: 40 }) })
    const nuvem = carimbar(erros(base), new Date('2026-12-07T11:00:00Z'))
    // Computador (ainda com a versão de ontem): registra uma matéria.
    const estudo: Mudanca = (c) => ({ ...c, atual: registrarSessao(c.atual, { data: hoje, materiaId: materia, frente: 'nucleo', minutos: 25 }) })
    const computador = carimbar(estudo(base), new Date('2026-12-07T12:00:00Z'))
    expect(nuvemMudou(nuvem.atual.atualizadoEm, base.atual.atualizadoEm)).toBe(true)

    const junto = reaplicar(nuvem, [estudo], new Date('2026-12-07T12:00:01Z'))
    expect(junto.atual.sessoes.map((s) => s.frente).sort()).toEqual(['erros', 'nucleo'])
    expect(junto.atual.giro.errosMin).toBe((base.atual.giro.errosMin ?? 0) + 40)
    expect(junto.atual.giro.marcacoes[materia].nucleo).toBe((base.atual.giro.marcacoes[materia]?.nucleo ?? 0) + 25)
    expect(junto.atual.atualizadoEm > computador.atual.atualizadoEm).toBe(true)
  })

  it('sem mudanças pendentes fica a versão da nuvem como veio', () => {
    const nuvem = cofreBase()
    expect(reaplicar(nuvem, [])).toBe(nuvem)
    expect(reaplicar(nuvem, [(c) => c])).toBe(nuvem)
  })

  it('nuvem sem carimbo ou igual à conhecida não conta como mudada', () => {
    expect(nuvemMudou(null, '2026-12-07T10:00:00.000Z')).toBe(false)
    expect(nuvemMudou('2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z')).toBe(false)
    expect(nuvemMudou('2026-12-07T10:00:00.000Z', null)).toBe(true)
  })
})
