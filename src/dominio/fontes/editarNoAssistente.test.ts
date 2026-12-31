import { describe, expect, it } from 'vitest'
import type { Rascunho } from '../importacao'
import { adicionarItem, adicionarMateria, editarItem, excluirItem, excluirMateria, renomearMateria } from './editarNoAssistente'

const item = (texto: string) => ({ texto, nivel: 1, relev: null, incid: 0 })
const base = (): Rascunho => ({
  concurso: 'X', banca: 'FCC', data: '',
  materias: [
    { nome: 'Redes', bloco: 'Específicos', itens: [item('DHCP'), item('Cabeamento')], questoes: 10, peso: 2 },
    { nome: 'Português', bloco: 'Gerais', itens: [item('Crase')], questoes: 10, peso: 1 },
  ],
  arvoresTec: { anos: 5, completa: true, colagens: [{ chave: 'materia:redes', materia: 'Redes', raizes: ['TI - Redes'], total: 3, texto: '…' }] },
  equivalenciasTec: { a: { materia: 'Redes', item: 'Cabeamento' }, b: { materia: 'Português', item: 'Crase' } },
})

describe('editar o edital na página de equivalências', () => {
  it('cria matéria e item, sem repetir nome', () => {
    const r = adicionarMateria(base(), 'Banco de Dados')!
    expect(r.materias.map((m) => m.nome)).toEqual(['Redes', 'Português', 'Banco de Dados'])
    expect(adicionarMateria(r, 'redes')).toBeNull()
    const r2 = adicionarItem(r, 'Banco de Dados', 'SQL')!
    expect(r2.materias[2].itens.map((i) => i.texto)).toEqual(['SQL'])
    expect(adicionarItem(r2, 'Banco de Dados', 'sql')).toBeNull()
  })

  it('renomear leva junto a árvore do Tec e as escolhas', () => {
    const r = renomearMateria(base(), 'Redes', 'Redes de Computadores')!
    expect(r.arvoresTec!.colagens[0].materia).toBe('Redes de Computadores')
    expect(r.equivalenciasTec!.a.materia).toBe('Redes de Computadores')
    expect(renomearMateria(base(), 'Redes', 'Português')).toBeNull()
  })

  it('excluir matéria tira a árvore e as escolhas dela', () => {
    const r = excluirMateria(base(), 'Redes')
    expect(r.materias.map((m) => m.nome)).toEqual(['Português'])
    expect(r.arvoresTec).toBeUndefined()
    expect(Object.keys(r.equivalenciasTec!)).toEqual(['b'])
  })

  it('editar item leva a escolha junto; excluir item devolve o assunto ao ajuste à mão', () => {
    const r = editarItem(base(), 'Redes', 1, 'Cabeamento e meios de transmissão')!
    expect(r.equivalenciasTec!.a.item).toBe('Cabeamento e meios de transmissão')
    expect(editarItem(base(), 'Redes', 1, 'dhcp')).toBeNull()
    const r2 = excluirItem(base(), 'Redes', 1)
    expect(r2.materias[0].itens.map((i) => i.texto)).toEqual(['DHCP'])
    expect(r2.equivalenciasTec!.a).toBeUndefined()
  })
})
