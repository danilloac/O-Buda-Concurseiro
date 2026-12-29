import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../dados/inicial'
import type { Cofre } from './planos'
import type { MateriaRascunho, Rascunho } from './importacao'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp, ItemEdital, Materia } from './tipos'
import { confiancaDoBloco, dividirBloco } from './divisaoDoBloco'
import { evidenciaDasProvas, preencherQuadro, type EvidenciaDasProvas } from './sugestaoQuadro'
import { MATERIAS_TRT23, cofreTrt23, rascunhoTrt23 } from './cenarioTrt23.test.helpers'

const SEM_PROVAS: EvidenciaDasProvas = { provas: [] }
const mat = (nome: string, bloco: string, n: number): MateriaRascunho => ({ nome, bloco, itens: Array.from({ length: n }, (_, k) => ({ texto: `${nome} assunto ${k + 1}`, nivel: 1, relev: null, incid: 0 })), questoes: null, peso: 1 })
const rasc = (materias: MateriaRascunho[], extra: Partial<Rascunho> = {}): Rascunho => ({ concurso: 'Concurso fictício', banca: 'FCC', data: '', materias, ...extra })
const soma = (ms: MateriaRascunho[], bloco?: string) => ms.filter((m) => !bloco || m.bloco === bloco).reduce((s, m) => s + (m.questoes ?? 0), 0)
const de = (ms: MateriaRascunho[], nome: string) => ms.find((m) => m.nome === nome)!

describe('divisão do bloco', () => {
  it('soma exatamente a sobra, em inteiros', () => {
    const q = dividirBloco(30, [{ itens: 25, forca: 4 }, { itens: 25, forca: 1 }, { itens: 5, forca: 0 }, { itens: 5, forca: 0 }, { itens: 8, forca: 0 }], 0.4)
    expect(q.reduce((a, b) => a + b, 0)).toBe(30)
    expect(q.every(Number.isInteger)).toBe(true)
  })
  it('matéria sem prova não vira 0, e força minúscula não zera a matéria', () => {
    const q = dividirBloco(20, [{ itens: 25, forca: 9.9 }, { itens: 25, forca: 0.1 }, { itens: 5, forca: 0.001 }, { itens: 5, forca: 0 }], 0.7)
    expect(Math.min(...q)).toBeGreaterThanOrEqual(1)
  })
  it('uma matéria não passa de 40% do bloco com 4 ou mais matérias', () => {
    const q = dividirBloco(40, [{ itens: 10, forca: 100 }, { itens: 10, forca: 1 }, { itens: 10, forca: 1 }, { itens: 10, forca: 1 }, { itens: 10, forca: 1 }], 0.7)
    expect(Math.max(...q)).toBeLessThanOrEqual(16)
    expect(q.reduce((a, b) => a + b, 0)).toBe(40)
  })
  it('provas que tocaram em 1 de 17 matérias não sustentam a proporção', () => {
    const livres = Array.from({ length: 17 }, (_, k) => ({ itens: 10, forca: k === 0 ? 12 : 0 }))
    const q = dividirBloco(40, livres, confiancaDoBloco(12, 40))
    expect(q[0]).toBeLessThanOrEqual(4)
  })
  it('sem provas, divide pelos itens (raiz): edital grande não leva o bloco', () => {
    const q = dividirBloco(30, [{ itens: 25, forca: 0 }, { itens: 25, forca: 0 }, { itens: 5, forca: 0 }, { itens: 5, forca: 0 }, { itens: 8, forca: 0 }], 0)
    expect(q[2]).toBeGreaterThanOrEqual(3)
    expect(q[0]).toBeLessThanOrEqual(12)
  })
})

describe('caso TRT 23 (FCC, Analista Judiciário, TI): prova de outra área ligada em parte, mesma prova em dois planos', () => {
  const { cofre, estado } = cofreTrt23()
  const r = rascunhoTrt23()
  const ev = evidenciaDasProvas(r, estado, cofre)
  const out = preencherQuadro(r.materias, { fonte: '', r, provas: ev })

  it('a mesma prova guardada em dois planos conta uma vez', () => {
    expect(ev.provas).toHaveLength(1)
  })
  it('o total da prova vem da ficha (60) e nunca da fatia do que foi ligado: Gerais ≈ 1/3', () => {
    expect(soma(out)).toBe(60)
    expect(soma(out, 'Conhecimentos Gerais')).toBe(20)
  })
  it('nenhuma matéria do edital fica com 0 e Português não domina o bloco', () => {
    expect(out.every((m) => (m.questoes ?? 0) >= 1)).toBe(true)
    expect(de(out, 'Língua Portuguesa').questoes!).toBeLessThanOrEqual(8) // era 24 no relato
    expect(de(out, 'Matemática e Raciocínio lógico').questoes!).toBeGreaterThanOrEqual(4) // era 3
    expect(de(out, 'Noções de Legislação').questoes!).toBeGreaterThanOrEqual(2) // era 0
  })
  it('uma matéria de outra área tocada por 1 link solto não ganha uma parte grande dos Específicos', () => {
    expect(de(out, 'Direito administrativo').questoes!).toBeLessThanOrEqual(5)
  })
  it('com poucos dados, nada aparece como "previsto pelas provas" sólido', () => {
    expect(out.some((m) => m.origemQuestoes === 'provas')).toBe(false)
    expect(out.every((m) => ['fraca', 'itens', 'plausivel'].includes(m.origemQuestoes!))).toBe(true)
  })
  it('sem nenhuma prova: sugestão plausível, marcada, 60 questões', () => {
    const o = preencherQuadro(r.materias, { fonte: '', r, provas: SEM_PROVAS })
    expect(soma(o)).toBe(60)
    expect(soma(o, 'Conhecimentos Gerais')).toBe(20)
    expect(o.every((m) => m.origemQuestoes === 'plausivel' && (m.questoes ?? 0) >= 1)).toBe(true)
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
    for (const m of o) expect(Math.abs((m.questoes ?? 0) - OFICIAL_RJ[m.nome])).toBeLessThanOrEqual(5)
    expect(o.every((m) => m.origemQuestoes === 'itens')).toBe(true) // total do edital, divisão provisória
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
    const r = rascunhoTrt23()
    const ev = evidenciaDasProvas(r, atual, cofre)
    const o = preencherQuadro(r.materias, { fonte: '', r, provas: ev })
    expect([soma(o, 'Conhecimentos Gerais'), soma(o, 'Conhecimentos Específicos')]).toEqual([30, 30])
    expect(Math.abs(de(o, 'Língua Portuguesa').questoes! - 10)).toBeLessThanOrEqual(1) // oficial: 10 (a divisão ainda mistura 30% de itens)
    expect(de(o, 'Língua Portuguesa').origemQuestoes).toBe('provas')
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
