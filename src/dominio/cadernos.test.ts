import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { alterarCadernos, alterarLinkErros, linkDoItem, linkValido, normalizarLink, rotuloDoLink } from './cadernos'
import { contarQuestoes, zerarQuestoes } from './zerar'

describe('links dos cadernos', () => {
  it('aceita link, endereço sem https e número do Tec', () => {
    expect(normalizarLink(' 105448606 ')).toBe('https://www.tecconcursos.com.br/questoes/cadernos/105448606')
    expect(normalizarLink('www.tecconcursos.com.br/questoes/cadernos/1')).toBe('https://www.tecconcursos.com.br/questoes/cadernos/1')
    expect(normalizarLink('https://x.com/a')).toBe('https://x.com/a')
    expect(linkValido('qualquer coisa')).toBeUndefined()
    expect(linkValido('javascript:alert(1)')).toBeUndefined()
  })

  it('o item da fila abre o caderno da parte certa', () => {
    let e = estadoInicial()
    expect(e.materias.every((m) => m.temCauda)).toBe(true) // todas começam com núcleo e cauda
    e = { ...e, materias: e.materias.map((m, i) => (i === 1 ? { ...m, temCauda: false } : m)) } // "Matéria de caderno único"
    const comCauda = e.materias.find((m) => m.temCauda)!
    const semCauda = e.materias.find((m) => !m.temCauda)!
    e = alterarCadernos(e, comCauda.id, { nucleo: '11111', cauda: '22222' })
    e = alterarCadernos(e, semCauda.id, { nucleo: 'https://a.com/c' })
    e = alterarLinkErros(e, '33333')
    expect(linkDoItem(e, { frente: 'nucleo', materiaId: comCauda.id })).toMatch(/11111$/)
    expect(linkDoItem(e, { frente: 'cauda', materiaId: comCauda.id })).toMatch(/22222$/)
    expect(linkDoItem(e, { frente: 'nucleo', materiaId: semCauda.id })).toBe('https://a.com/c')
    expect(linkDoItem(e, { frente: 'erros' })).toMatch(/33333$/)
    expect(linkDoItem(e, { frente: 'revisao', materiaId: comCauda.id })).toBeUndefined()
    expect(rotuloDoLink(e, { frente: 'cauda', materiaId: comCauda.id })).toBe('Abrir caderno dos ramos')
    // Apagar o texto tira o link.
    e = alterarCadernos(e, comCauda.id, { cauda: '' })
    expect(linkDoItem(e, { frente: 'cauda', materiaId: comCauda.id })).toBeUndefined()
    expect(e.materias.find((m) => m.id === comCauda.id)!.cadernos).toEqual({ nucleo: expect.stringMatching(/11111$/) })
    e = alterarLinkErros(e, '')
    expect(e.parametros.linkCadernoErros).toBeUndefined()
  })
})

describe('zerar questões', () => {
  it('zera o Log todo e mantém o resto', () => {
    const e = { ...estadoInicial(), tecBase: { 'x|a': [1, 2] as [number, number] } }
    expect(e.log.length).toBeGreaterThan(0)
    const z = zerarQuestoes(e, { tecBase: false })
    expect(z.log).toEqual([])
    expect(z.tecBase).toEqual(e.tecBase)
    expect(z.sessoes).toEqual(e.sessoes)
    expect(z.errosTec).toEqual(e.errosTec)
    expect(z.historico).toEqual(e.historico)
    expect(zerarQuestoes(e).tecBase).toBeUndefined()
  })

  it('zera só uma matéria', () => {
    const e0 = estadoInicial()
    const id = e0.log[0].materiaId
    const e = { ...e0, tecBase: { [`${id}|a`]: [1, 2] as [number, number], 'outra|b': [3, 4] as [number, number] } }
    const z = zerarQuestoes(e, { materiaId: id, tecBase: true })
    expect(contarQuestoes(z, id).linhas).toBe(0)
    expect(z.log.length).toBe(e.log.length - contarQuestoes(e, id).linhas)
    expect(z.tecBase).toEqual({ 'outra|b': [3, 4] })
  })
})
