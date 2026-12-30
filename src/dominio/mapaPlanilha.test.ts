import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { definirEquivalencia } from './equivalencia'
import { aplicarMapa, lerMapa, previaDoMapa } from './mapaPlanilha'
import type { EstadoApp, ItemEdital } from './tipos'

const itens: ItemEdital[] = [
  { n: 7, bloco: '', materiaId: 'banco-dados', item: 'SQL: DML, DDL e DCL', edital: '' },
  { n: 8, bloco: '', materiaId: 'banco-dados', item: 'Normalização de dados', edital: '' },
]
const e0 = (): EstadoApp => {
  const b = estadoInicial()
  const t = b.log.find((l) => l.materiaId === 'banco-dados')!
  return { ...b, editalItens: itens, equivalencias: undefined, log: [{ ...t, topico: 'Linguagem SQL' }, { ...t, topico: 'Normalização' }, { ...t, topico: 'Tuning' }, { ...t, topico: 'Triggers' }] }
}
const mapa = [
  'Banco de Dados\tLinguagem SQL\t156\t156 · SQL: DML, DDL e DCL\tAmbos',
  'Banco de Dados\tNormalização\t8\t\tAmbos',
  'Banco de Dados\tTuning\tGeral\tGeral da matéria (sem item específico)',
  'Banco de Dados\tTriggers\t99\t99 · Outro assunto\tAmbos',
  'Matéria\tTópico\tNº do item',
].join('\n')

describe('Mapa da planilha', () => {
  it('lê o que foi colado, ignorando o cabeçalho', () => {
    expect(lerMapa(mapa)).toHaveLength(4)
  })
  it('separa certas (texto bate), duvidosas e sem item', () => {
    const p = previaDoMapa(e0(), lerMapa(mapa))
    const por = (t: string) => p.ligacoes.find((l) => l.topico === t)!
    expect(por('Linguagem SQL')).toMatchObject({ situacao: 'certa', item: { n: 7 } })
    expect(por('Normalização')).toMatchObject({ situacao: 'duvidosa', item: { n: 8 } })
    expect(por('Tuning')).toMatchObject({ situacao: 'sem-item' })
    expect(por('Triggers')).toMatchObject({ situacao: 'duvidosa', item: null })
  })
  it('não troca o que já foi confirmado e não grava duvidosas sem item', () => {
    const e = definirEquivalencia(e0(), 'banco-dados', 'Linguagem SQL', itens[1])
    const p = previaDoMapa(e, lerMapa(mapa))
    expect(p.ligacoes.find((l) => l.topico === 'Linguagem SQL')!.situacao).toBe('mantida')
    const r = aplicarMapa(e, p.ligacoes.filter((l) => l.situacao !== 'duvidosa'))
    expect(r.equivalencias!['banco-dados|' + 'linguagem sql']?.n).toBe(8)
    expect(Object.keys(r.equivalencias!).length).toBe(2) // SQL (mantida) + Tuning (sem item)
  })
})

describe('Mapa: item em outra matéria', () => {
  it('liga pelo texto quando o item único está em outra matéria', () => {
    const e = e0()
    e.editalItens = [...itens, { n: 40, bloco: '', materiaId: 'redes', item: 'Docker e Kubernetes', edital: '' }]
    const p = previaDoMapa(e, lerMapa('Banco de Dados\tTriggers\t145\t145 · Docker e Kubernetes\tAmbos'))
    expect(p.ligacoes[0]).toMatchObject({ situacao: 'certa', item: { n: 40 } })
  })
})
