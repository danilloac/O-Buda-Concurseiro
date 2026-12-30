import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import type { Cofre } from './planos'
import type { MateriaRascunho, Rascunho } from './importacao'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp, ItemEdital, Materia } from './tipos'
import { evidenciaDasProvas, preencherQuadro, resolverQuadro, type EvidenciaDasProvas } from './sugestaoQuadro'
import { MATERIAS_TRT23, cofreTrt23, rascunhoTrt23 } from './cenarioTrt23.test.helpers'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

const SEM_PROVAS: EvidenciaDasProvas = { provas: [], hoje: HOJE_TESTE }
const mat = (nome: string, bloco: string, n: number): MateriaRascunho => ({ nome, bloco, itens: Array.from({ length: n }, (_, k) => ({ texto: `${nome} assunto ${k + 1}`, nivel: 1, relev: null, incid: 0 })), questoes: null, peso: 1 })
const rasc = (materias: MateriaRascunho[], extra: Partial<Rascunho> = {}): Rascunho => ({ concurso: 'Concurso fictício', banca: 'FCC', data: '', materias, ...extra })
const soma = (ms: MateriaRascunho[], bloco?: string) => ms.filter((m) => !bloco || m.bloco === bloco).reduce((s, m) => s + (m.questoes ?? 0), 0)
const de = (ms: MateriaRascunho[], nome: string) => ms.find((m) => m.nome === nome)!

describe('caso TRT 23 (FCC, Analista Judiciário, TI): prova de outra área ligada em parte, mesma prova em dois planos', () => {
  const { cofre, estado } = cofreTrt23()
  const r = rascunhoTrt23()
  const ev = evidenciaDasProvas(r, estado, cofre, HOJE_TESTE)
  const comTotais = rasc(r.materias, { regras: { blocos: { 'Conhecimentos Gerais': { questoes: 20, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } } } })

  it('a mesma prova guardada em dois planos conta uma vez', () => {
    expect(ev.provas).toHaveLength(1)
  })
  it('sem o total do bloco no edital, NENHUM número é inventado (nem prova de 60, nem um terço de gerais)', () => {
    const out = preencherQuadro(r.materias, { fonte: '', r, provas: ev })
    expect(out.every((m) => m.questoes === null && m.origemQuestoes === 'desconhecido')).toBe(true)
    expect(soma(out)).toBe(0)
  })
  it('com o total do edital e prova só em parte ligada: divisão igual provisória, sem zero e fechando no total', () => {
    const out = preencherQuadro(r.materias, { fonte: '', r: comTotais, provas: ev })
    expect(soma(out, 'Conhecimentos Gerais')).toBe(20)
    expect(soma(out, 'Conhecimentos Específicos')).toBe(40)
    // prova incompleta não vira proporção: nada aparece como "previsto pelas provas"
    expect(out.some((m) => m.origemQuestoes === 'provas')).toBe(false)
    expect(out.every((m) => m.origemQuestoes === 'neutro')).toBe(true)
    // expectativa fracionária guardada à parte do inteiro; nenhuma matéria vira zero por falta de dados
    expect(out.every((m) => (m.esperado ?? 0) > 0)).toBe(true)
    expect(Math.abs((out.reduce((s, m) => s + (m.esperado ?? 0), 0)) - 60)).toBeLessThan(1e-6)
  })
  it('sem nenhuma prova e sem total: dados insuficientes, nada inventado', () => {
    const o = preencherQuadro(r.materias, { fonte: '', r, provas: SEM_PROVAS })
    expect(o.every((m) => m.questoes === null && m.origemQuestoes === 'desconhecido')).toBe(true)
  })
  it('o app oferece o tamanho do bloco da prova completa como CENÁRIO, sem aplicar sozinho', () => {
    const ms = [mat('A', 'Específicos', 3), mat('B', 'Específicos', 3)]
    const rr = rasc(ms)
    const base = estadoInicial()
    const ficha = { id: 'p1', concurso: 'X', orgao: '', cargo: '', banca: 'FCC', data: '2025-01-10' }
    const prova = (id: string, a: number, b: number) => ({ peso: 1, total: 20, porMateria: new Map([['a', a], ['b', b]]), bruta: new Map([['a', a], ['b', b]]), ligadas: a + b, ficha: { ...ficha, id, rotulo: id, especialidade: undefined, exame: id, foraEscopo: 20 - a - b } })
    const ev2: EvidenciaDasProvas = { provas: [prova('p1', 8, 2), prova('p2', 6, 4)], alvo: { banca: 'FCC', orgao: '', cargo: '' }, hoje: '2026-06-01' }
    void base
    const res = resolverQuadro(ms, { fonte: '', r: rr, provas: ev2 })
    expect(res.materias.every((m) => m.questoes === null)).toBe(true)
    expect(res.blocos[0].cenario).toMatchObject({ total: 10 })
  })
})

describe('quadros publicados de TRT da FCC', () => {
  // Fontes (públicas, conferir no edital antes de depender):
  //  - TRT RJ 2025 (FCC), Analista Judiciário: 60 questões; Conhecimentos Gerais = Língua Portuguesa 10, Matemática e Raciocínio Lógico 5,
  //    Noções de Legislação 5, Noções de Direitos Humanos 5, Noções de Informática 5; Conhecimentos Específicos = 30.
  //    https://www.estrategiaconcursos.com.br/blog/concurso-trt-rj/
  //  - TRT SP 2025 (FCC): 60 questões, 20 de Conhecimentos Gerais e 40 de Específicos (sem divisão por disciplina no texto lido).
  //    https://folha.qconcursos.com/n/concurso-trt-sp-fcc-perfil
  const gerais = MATERIAS_TRT23.filter((m) => m.bloco === 'Conhecimentos Gerais')
  const OFICIAL_RJ: Record<string, number> = { 'Língua Portuguesa': 10, 'Matemática e Raciocínio lógico': 5, 'Noções de Legislação': 5, 'Noções de Direitos Humanos': 5, 'Noções de Informática': 5 }

  it('TRT RJ: com só o total do bloco (30), a sugestão fica perto do quadro oficial e soma 30', () => {
    const ms = gerais.map((m) => mat(m.nome, m.bloco, m.itens.length))
    const r = rasc(ms, { regras: { blocos: { 'Conhecimentos Gerais': { questoes: 30, peso: 1, minimo: null } } } })
    const o = preencherQuadro(ms, { fonte: '', r, provas: SEM_PROVAS })
    expect(soma(o)).toBe(30)
    for (const m of o) expect(m.questoes).toBe(6) // 30 ÷ 5 matérias: divisão igual, não pela quantidade de itens
    expect(o.every((m) => m.origemQuestoes === 'neutro')).toBe(true) // total do edital, divisão igual provisória (itens não entram)
  })

  it('TRT SP: total do bloco 20 e 40 do edital vira soma 60', () => {
    const ms = MATERIAS_TRT23.map((m) => mat(m.nome, m.bloco, m.itens.length))
    const r = rasc(ms, { regras: { blocos: { 'Conhecimentos Gerais': { questoes: 20, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } } } })
    const o = preencherQuadro(ms, { fonte: '', r, provas: SEM_PROVAS })
    expect([soma(o, 'Conhecimentos Gerais'), soma(o, 'Conhecimentos Específicos')]).toEqual([20, 40])
  })

  it('prova COMPLETA já ligada, da mesma banca: recupera a estrutura (30/30) e o quadro por matéria, marcado como previsto', () => {
    // outro plano guarda a prova do TRT RJ com os mesmos assuntos do edital novo, todas as 60 questões ligáveis
    const base = estadoInicial()
    const nomes = MATERIAS_TRT23
    const mats: Materia[] = nomes.map((m, k) => ({ ...base.materias[0], id: `m${k}`, nome: m.nome }))
    const itens: ItemEdital[] = []
    const contagens: Record<number, number> = {}
    let n = 0
    const oficial: Record<string, number> = { ...OFICIAL_RJ }
    nomes.forEach((m, k) => {
      for (const t of m.itens) itens.push({ n: ++n, bloco: m.bloco, materiaId: `m${k}`, item: t, edital: '' })
    })
    // distribui as questões da prova entre os itens de cada matéria (Específicos: 30 questões espalhadas nas 17 matérias)
    const espec = nomes.filter((m) => m.bloco !== 'Conhecimentos Gerais')
    const porEspec = repartir(30, espec.length)
    let ne = 0
    nomes.forEach((m, k) => {
      const q = m.bloco === 'Conhecimentos Gerais' ? oficial[m.nome] : porEspec[ne++]
      const primeiro = itens.find((i) => i.materiaId === `m${k}`)!.n
      for (let j = 0; j < q; j++) contagens[primeiro + (j % m.itens.length)] = (contagens[primeiro + (j % m.itens.length)] ?? 0) + 1
    })
    const prova: ProvaAnterior = { id: 'rj', concurso: 'TRT RJ', orgao: 'TRT 1', cargo: 'Analista Judiciário – TI', banca: 'FCC', data: '2025-08-03', total: 60, anuladas: 0, fonte: 'colada', contagens, hash: 'h-rj' }
    const outro: EstadoApp = { ...base, planoId: 'rj', materias: mats, editalItens: itens, provasAnteriores: [prova], provas: [{ ...base.provas[0], banca: 'FCC' }] }
    const atual: EstadoApp = { ...base, planoId: 'novo', provasAnteriores: [] }
    const cofre: Cofre = { atual, outros: [outro] }
    const r0 = rascunhoTrt23()
    const r = rasc(r0.materias, { regras: { blocos: { 'Conhecimentos Gerais': { questoes: 30, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 30, peso: 2, minimo: null } } } })
    const ev = evidenciaDasProvas(r, atual, cofre, HOJE_TESTE)
    const o = preencherQuadro(r.materias, { fonte: '', r, provas: ev })
    expect([soma(o, 'Conhecimentos Gerais'), soma(o, 'Conhecimentos Específicos')]).toEqual([30, 30])
    // uma única prova completa: previsão marcada com confiança baixa e suavizada com o neutro (6); fica entre o neutro e a prova (10)
    const lp = de(o, 'Língua Portuguesa')
    expect(lp.questoes!).toBeGreaterThan(6)
    expect(lp.questoes!).toBeLessThanOrEqual(10)
    expect(lp.origemQuestoes).toBe('fraca')
  })
})

function repartir(total: number, n: number): number[] {
  const base = Math.floor(total / n)
  return Array.from({ length: n }, (_, k) => base + (k < total - base * n ? 1 : 0))
}

describe('o que a pessoa fixou nunca muda', () => {
  it('digitado e do edital ficam; o resto se ajusta; rodar de novo não muda nada', () => {
    const ms = [mat('A', 'Conhecimentos Específicos', 10), mat('B', 'Conhecimentos Específicos', 10), mat('C', 'Conhecimentos Específicos', 10), mat('D', 'Conhecimentos Específicos', 10)]
    const r = rasc(ms, { regras: { blocos: { 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } } } })
    const um = preencherQuadro(ms, { fonte: '', r, provas: SEM_PROVAS })
    const editado = um.map((m) => (m.nome === 'A' ? { ...m, questoes: 25, origemQuestoes: 'digitado' as const } : m))
    const dois = preencherQuadro(editado, { fonte: '', r, provas: SEM_PROVAS })
    expect(de(dois, 'A')).toMatchObject({ questoes: 25, origemQuestoes: 'digitado' })
    expect(soma(dois)).toBe(40)
    expect(preencherQuadro(dois, { fonte: '', r, provas: SEM_PROVAS })).toEqual(dois)
  })
  it('número do edital em texto vale e não é sobrescrito', () => {
    const ms = [mat('Português', 'Conhecimentos Gerais', 5), mat('Matemática', 'Conhecimentos Gerais', 5)]
    const o = preencherQuadro(ms, { fonte: 'Português: 10 questões\nConhecimentos Gerais: 20 questões', r: rasc(ms), provas: SEM_PROVAS })
    expect(de(o, 'Português')).toMatchObject({ questoes: 10, origemQuestoes: 'edital' })
    expect(soma(o)).toBe(20)
  })
})
