import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../dados/inicial'
import type { Cofre } from './planos'
import type { MateriaRascunho, Rascunho } from './importacao'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp } from './tipos'
import { forcasDasProvas, preencherQuadro } from './sugestaoQuadro'

const mat = (nome: string, bloco: string, itens: string[], incid = 0): MateriaRascunho => ({
  nome,
  bloco,
  itens: itens.map((texto) => ({ texto, nivel: 1, relev: null, incid: incid ? incid / itens.length : 0 })),
  questoes: null,
  peso: 1,
})
const rasc = (materias: MateriaRascunho[], extra: Partial<Rascunho> = {}): Rascunho => ({ concurso: 'Concurso fictício', banca: 'FCC', data: '', materias, ...extra })
const vazio = { forcas: new Map<string, number>(), totais: [] as number[] }
const q = (ms: MateriaRascunho[]) => Object.fromEntries(ms.map((m) => [m.nome, [m.questoes, m.origemQuestoes]]))
const somaBloco = (ms: MateriaRascunho[], b: string) => ms.filter((m) => m.bloco === b).reduce((s, m) => s + (m.questoes ?? 0), 0)

const BASE = [
  mat('Português', 'Conhecimentos Gerais', ['Crase', 'Concordância']),
  mat('Matemática', 'Conhecimentos Gerais', ['Porcentagem']),
  mat('Direito', 'Conhecimentos Específicos', ['Constitucional', 'Administrativo', 'Trabalho']),
  mat('Informática', 'Conhecimentos Específicos', ['Redes', 'Banco de dados', 'Segurança', 'Java']),
]

describe('quadro de provas já preenchido', () => {
  it('1) total do bloco vindo do edital (IA): divide sozinho, soma exata, origem visível', () => {
    const r = rasc(BASE, { regras: { blocos: { 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null }, 'Conhecimentos Gerais': { questoes: 20, peso: 1, minimo: null } } } })
    const out = preencherQuadro(BASE, { fonte: '', r, provas: vazio })
    expect(somaBloco(out, 'Conhecimentos Específicos')).toBe(40)
    expect(somaBloco(out, 'Conhecimentos Gerais')).toBe(20)
    expect(out.every((m) => Number.isInteger(m.questoes))).toBe(true)
    expect(out.every((m) => m.origemQuestoes === 'itens')).toBe(true) // total do edital, divisão provisória: sem provas
  })

  it('2) sem número do edital, prevê pelas provas (rascunho) e o total sai do total das provas', () => {
    const ms = [mat('Português', 'Conhecimentos Gerais', ['Crase', 'Concordância'], 6), mat('Matemática', 'Conhecimentos Gerais', ['Porcentagem'], 2), mat('Direito', 'Conhecimentos Específicos', ['A', 'B', 'C'], 12), mat('Informática', 'Conhecimentos Específicos', ['R', 'S', 'T', 'U'], 20)]
    const prova = { id: 'p', concurso: 'x', orgao: '', cargo: '', banca: 'FCC', data: '2026-01-01', total: 40, anuladas: 0, fonte: 't', contagens: {} }
    const r = rasc(ms, { provas: [prova] })
    const out = preencherQuadro(ms, { fonte: '', r, provas: forcasDasProvas(r, estadoInicial(), { atual: estadoInicial(), outros: [] }) })
    expect(out.reduce((s, m) => s + (m.questoes ?? 0), 0)).toBe(40)
    expect(out.every((m) => m.origemQuestoes === 'provas')).toBe(true)
    expect(out.find((m) => m.nome === 'Informática')!.questoes!).toBeGreaterThan(out.find((m) => m.nome === 'Direito')!.questoes!)
  })

  it('2b) usa provas de outro plano ainda não ligadas a este edital', () => {
    const base = estadoInicial()
    const m = { ...base.materias[0], id: 'm1', nome: 'Direito' }
    const prova: ProvaAnterior = { id: 'p1', concurso: 'Outro', orgao: 'TRT', cargo: 'Analista', banca: 'FCC', data: '2025-05-01', total: 60, anuladas: 0, fonte: 't', contagens: { 1: 10, 2: 2 } }
    const outro: EstadoApp = { ...base, planoId: 'o', materias: [m], editalItens: [{ n: 1, bloco: '', materiaId: 'm1', item: 'Constitucional', edital: '' }, { n: 2, bloco: '', materiaId: 'm1', item: 'Trabalho', edital: '' }], provasAnteriores: [prova], provas: [{ ...base.provas[0], banca: 'FCC' }] }
    const cofre: Cofre = { atual: { ...base, planoId: 'a' }, outros: [outro] }
    const r = rasc(BASE)
    const f = forcasDasProvas(r, cofre.atual, cofre)
    expect(f.forcas.get('direito')).toBeGreaterThan(0)
    expect(f.totais).toEqual([60])
    const out = preencherQuadro(BASE, { fonte: '', r, provas: f })
    expect(out.reduce((s, x) => s + (x.questoes ?? 0), 0)).toBe(60)
    expect(out.find((x) => x.nome === 'Direito')!.origemQuestoes).toBe('provas')
    expect(out.find((x) => x.nome === 'Matemática')!.origemQuestoes).toBe('itens') // nenhuma prova cobriu
  })

  it('3) sem edital e sem provas: sugestão plausível de 60 questões, marcada', () => {
    const out = preencherQuadro(BASE, { fonte: '', r: rasc(BASE), provas: vazio })
    expect(out.reduce((s, m) => s + (m.questoes ?? 0), 0)).toBe(60)
    expect(out.every((m) => m.origemQuestoes === 'plausivel')).toBe(true)
  })

  it('o que a pessoa digitou fica, o resto do bloco se ajusta, e rodar de novo não muda nada', () => {
    const r = rasc(BASE, { regras: { blocos: { 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } } } })
    const um = preencherQuadro(BASE, { fonte: '', r, provas: vazio })
    const editado = um.map((m) => (m.nome === 'Direito' ? { ...m, questoes: 30, origemQuestoes: 'digitado' as const } : m))
    const dois = preencherQuadro(editado, { fonte: '', r, provas: vazio })
    expect(q(dois).Direito).toEqual([30, 'digitado'])
    expect(q(dois).Informática[0]).toBe(10)
    expect(somaBloco(dois, 'Conhecimentos Específicos')).toBe(40)
    expect(preencherQuadro(dois, { fonte: '', r, provas: vazio })).toEqual(dois)
  })

  it('número do edital em texto vale e não é sobrescrito', () => {
    const fonte = 'Língua\nPortuguês: 10 questões\nConhecimentos Específicos: 40 questões'
    const r = rasc(BASE)
    const out = preencherQuadro(BASE, { fonte, r, provas: vazio })
    expect(q(out).Português).toEqual([10, 'edital'])
    expect(somaBloco(out, 'Conhecimentos Específicos')).toBe(40)
  })
})
