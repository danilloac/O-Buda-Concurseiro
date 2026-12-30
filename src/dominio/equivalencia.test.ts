import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { aplicarRespostaIA, definirEquivalencia, promptEquivalencias, resolvedorDeEquivalencias, topicosDoTec } from './equivalencia'
import type { EstadoApp, ItemEdital } from './tipos'

const itens: ItemEdital[] = [
  { n: 1, bloco: '', materiaId: 'banco-dados', item: 'Banco de dados relacional: normalização e formas normais', edital: '' },
  { n: 2, bloco: '', materiaId: 'banco-dados', item: 'Linguagem SQL: DDL, DML, consultas', edital: '' },
  { n: 3, bloco: '', materiaId: 'banco-dados', item: 'SGBD Oracle e PostgreSQL', edital: '' },
  { n: 4, bloco: '', materiaId: 'redes', item: 'Endereçamento IP e máscaras de sub-rede', edital: '' },
]
const base = (): EstadoApp => ({ ...estadoInicial(), editalItens: itens, equivalencias: undefined })

describe('Equivalência Tec × edital', () => {
  it('liga sozinho pelo nome parecido, só na mesma matéria', () => {
    const eq = resolvedorDeEquivalencias(base())
    expect(eq('banco-dados', 'Normalização')).toMatchObject({ origem: 'auto', item: { n: 1 } })
    expect(eq('redes', 'Máscara e Endereçamento IP')).toMatchObject({ origem: 'auto', item: { n: 4 } })
    expect(eq('redes', 'Normalização').item).toBeNull()
    expect(eq('banco-dados', 'Data Lake')).toMatchObject({ origem: 'nenhuma', item: null })
  })

  it('o que foi confirmado vale mais que a sugestão, inclusive "sem item"', () => {
    let e = definirEquivalencia(base(), 'banco-dados', 'Consultas e Comandos em SQL', itens[1])
    e = definirEquivalencia(e, 'banco-dados', 'Normalização', null)
    const eq = resolvedorDeEquivalencias(e)
    expect(eq('banco-dados', 'Consultas e Comandos em SQL')).toMatchObject({ origem: 'manual', item: { n: 2 } })
    expect(eq('banco-dados', 'normalização ')).toMatchObject({ origem: 'manual', item: null })
    // Voltar à sugestão.
    const volta = resolvedorDeEquivalencias(definirEquivalencia(e, 'banco-dados', 'Normalização', undefined))
    expect(volta('banco-dados', 'Normalização').origem).toBe('auto')
  })

  it('continua certo se o edital for reimportado com outros números', () => {
    const e = definirEquivalencia(base(), 'banco-dados', 'Consultas e Comandos em SQL', itens[1])
    const renumerado = { ...e, editalItens: itens.map((i) => ({ ...i, n: i.n + 10 })) }
    expect(resolvedorDeEquivalencias(renumerado)('banco-dados', 'Consultas e Comandos em SQL')).toMatchObject({ origem: 'manual', item: { n: 12 } })
    // Item apagado do edital: volta para a sugestão automática.
    const semItem = { ...e, editalItens: itens.filter((i) => i.n !== 2) }
    expect(resolvedorDeEquivalencias(semItem)('banco-dados', 'Consultas e Comandos em SQL').origem).not.toBe('manual')
  })

  it('lê a resposta da IA e só aceita itens da matéria', () => {
    const topicos = [{ topico: 'Consultas e Comandos em SQL' }, { topico: 'Data Lake' }, { topico: 'Oracle' }]
    expect(promptEquivalencias(itens.slice(0, 3), topicos, 'Banco de Dados')).toContain('T2 Data Lake')
    const r = aplicarRespostaIA(base(), 'banco-dados', topicos, 'T1: 2\nT2: 0\nT3: 4')
    expect(r.ligados).toBe(1)
    const eq = resolvedorDeEquivalencias(r.estado)
    expect(eq('banco-dados', 'Consultas e Comandos em SQL')).toMatchObject({ origem: 'ia', item: { n: 2 } })
    expect(eq('banco-dados', 'Data Lake')).toMatchObject({ origem: 'ia', item: null })
    expect(eq('banco-dados', 'Oracle').origem).toBe('auto') // 4 é de Redes: ignorado
  })

  it('junta os tópicos do Log e do caderno de erros', () => {
    const t = topicosDoTec(base())
    expect(t.length).toBeGreaterThan(50)
    expect(new Set(t.map((x) => `${x.materiaId}|${x.topico}`)).size).toBe(t.length)
  })
})
