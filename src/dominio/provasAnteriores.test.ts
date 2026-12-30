import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import {
  aplicarCriterioDasProvas,
  aplicarRascunho,
  editarProvaDoRascunho,
  provasDoEstado,
  rascunhoDoEstado,
  somarProvaNoRascunho,
  tirarProvaDoRascunho,
  type MateriaRascunho,
  type Rascunho,
} from './importacao'
import { conferirContagens } from './iaExterna'
import {
  criterioPadrao,
  criteriosIguais,
  dividirProvas,
  escalaDaProva,
  fichaVazia,
  pesoDaProva,
  incidenciaDasProvas,
  normalizarData,
  origemDoItem,
  provaRepetida,
  type ProvaAnterior,
} from './provasAnteriores'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

const prova = (id: string, o: Partial<ProvaAnterior>, contagens: Record<number, number>): ProvaAnterior => ({ ...fichaVazia(), id, contagens, ...o })

const materias = (): MateriaRascunho[] => [
  {
    nome: 'Banco de Dados',
    bloco: 'Específicos',
    questoes: 10,
    peso: 1,
    itens: [
      { texto: 'Modelagem de dados', nivel: 1, relev: null, incid: 0 },
      { texto: 'SQL', nivel: 1, relev: null, incid: 0 },
    ],
  },
]

describe('datas e identificação', () => {
  it('entende data completa, brasileira, mês e ano; recusa o resto', () => {
    expect(normalizarData('2026-03-14')).toBe('2026-03-14')
    expect(normalizarData('14/03/2026')).toBe('2026-03-14')
    expect(normalizarData('03/2026')).toBe('2026-03')
    expect(normalizarData('2026')).toBe('2026')
    expect(normalizarData('ontem')).toBe('')
    expect(normalizarData('2026-13-01')).toBe('')
  })

  it('divide a resposta em provas pelas linhas PROVA e deixa em branco o que a IA não achou', () => {
    const b = dividirProvas('PROVA: TRT 4 | TRT da 4ª Região | Analista – TI | FCC | 2022-05-08 | 60 | 1\n1.1: 3\n1.2: 2\nPROVA: CNJ | | | CESPE | 2024 | |\n1.1: 4')
    expect(b).toHaveLength(2)
    expect(b[0].ficha).toMatchObject({ concurso: 'TRT 4', orgao: 'TRT da 4ª Região', banca: 'FCC', data: '2022-05-08', total: 60, anuladas: 1 })
    expect(b[1].ficha).toMatchObject({ concurso: 'CNJ', cargo: '', banca: 'CESPE', data: '2024', total: null, anuladas: 0 })
    expect(b[1].texto.trim()).toBe('1.1: 4')
  })

  it('sem cabeçalho é uma prova só, sem ficha', () => {
    const b = dividirProvas('1.1: 3\n1.2: 2')
    expect(b).toHaveLength(1)
    expect(b[0].ficha).toBeNull()
  })

  it('a conferência não reclama da linha PROVA depois de dividida', () => {
    const [b] = dividirProvas('PROVA: X | | | FCC | 2020 | 10 | 0\n1.1: 3')
    expect(conferirContagens(b.texto, materias()).avisos).toEqual([])
  })

  it('reconhece prova repetida só quando está bem identificada', () => {
    const a = prova('a', { concurso: 'TRT 4', banca: 'FCC', data: '2022-05-08', total: 60 }, { 1: 3 })
    expect(provaRepetida({ ...fichaVazia(), concurso: 'trt 4', banca: 'fcc', data: '2022-05-08', total: 60 }, [a])).toBe(a)
    expect(provaRepetida({ ...fichaVazia(), concurso: 'TRT 4', banca: 'FCC', data: '2023-05-08', total: 60 }, [a])).toBeUndefined()
    expect(provaRepetida({ ...fichaVazia(), banca: 'FCC' }, [prova('b', { banca: 'FCC' }, {})])).toBeUndefined()
  })
})

describe('anuladas e questão em dois assuntos', () => {
  it('reduz as contagens só quando passam do total; anulada conta e não reduz nada', () => {
    expect(escalaDaProva({ total: 60, anuladas: 2, contagens: { 1: 40, 2: 30 } })).toBeCloseTo(60 / 70)
    expect(escalaDaProva({ total: 60, anuladas: 2, contagens: { 1: 40, 2: 20 } })).toBe(1)
    expect(escalaDaProva({ total: 60, anuladas: 0, contagens: { 1: 40, 2: 20 } })).toBe(1)
    expect(escalaDaProva({ total: null, anuladas: 0, contagens: { 1: 999 } })).toBe(1)
  })
})

describe('incidência pelas provas e pelo critério', () => {
  const lista = [
    prova('antiga', { concurso: 'A', banca: 'FCC', cargo: 'Analista de TI', data: '2018-06-01' }, { 1: 10, 2: 0 }),
    prova('nova', { concurso: 'B', banca: 'FCC', cargo: 'Analista de TI', data: '2025-06-01' }, { 1: 4, 2: 6 }),
    prova('outra', { concurso: 'C', banca: 'Cebraspe', cargo: 'Delegado', data: '2025-01-01' }, { 2: 8 }),
    prova('legado', { semDados: true }, { 1: 2 }),
  ]
  const hoje = '2026-06-01'

  it('sem filtro nem peso é a soma de sempre, e rastreia a origem', () => {
    const r = incidenciaDasProvas(lista, criterioPadrao(), hoje)
    expect(r.porItem.get(1)).toBe(16)
    expect(r.porItem.get(2)).toBe(14)
    expect(r.amostra).toEqual({ provas: 4, questoes: 30, semDados: 1 })
    expect(origemDoItem(r, 1).map((o) => [o.prova.id, o.questoes])).toEqual([
      ['antiga', 10],
      ['nova', 4],
      ['legado', 2],
    ])
  })

  it('filtra por banca, cargo e período, e conta o tamanho da amostra', () => {
    const c = criterioPadrao()
    c.filtro.bancas = ['fcc']
    let r = incidenciaDasProvas(lista, c, hoje)
    expect(r.usadas.map((u) => u.prova.id)).toEqual(['antiga', 'nova', 'legado'])
    expect(r.fora.map((f) => [f.prova.id, f.motivo])).toEqual([['outra', 'banca']])
    c.filtro.semDados = false
    c.filtro.de = '2020'
    r = incidenciaDasProvas(lista, c, hoje)
    expect(r.usadas.map((u) => u.prova.id)).toEqual(['nova'])
    expect(r.fora.map((f) => f.motivo)).toEqual(['período', 'banca', 'sem dados'])
    c.filtro = { ...c.filtro, bancas: [], de: '', ate: '2018' }
    expect(incidenciaDasProvas(lista, c, hoje).usadas.map((u) => u.prova.id)).toEqual(['antiga'])
    c.filtro.cargos = ['analista de ti']
    expect(incidenciaDasProvas(lista, c, hoje).usadas.map((u) => u.prova.id)).toEqual(['antiga'])
  })

  it('a recência dá mais peso à prova nova; sem data, peso neutro', () => {
    const c = { ...criterioPadrao(), recencia: true, meiaVidaAnos: 3 }
    const r = incidenciaDasProvas(lista, c, hoje)
    const peso = (id: string) => r.usadas.find((u) => u.prova.id === id)!.peso.peso
    expect(peso('nova')).toBeGreaterThan(peso('antiga'))
    expect(peso('antiga')).toBeCloseTo(Math.pow(0.5, 8 / 3), 1)
    expect(peso('legado')).toBe(1)
  })

  it('a semelhança usa a mesma tabela do motor por matéria: cargo incompatível sai, outra banca pesa 0,3, sem ficha é neutro', () => {
    // Antes (rodada 3 da auditoria) a incidência por assunto tinha a sua própria conta (banca 50%, cargo 30%, órgão 20%, piso 0,25)
    // e a previsão por matéria outra (tabela do DPQ). Agora as duas usam similaridadeDpq: uma só explicação para o usuário.
    const c = { ...criterioPadrao('FCC'), semelhanca: true }
    c.alvo.cargo = 'Analista de TI'
    const r = incidenciaDasProvas(lista, c, hoje)
    const peso = (id: string) => r.usadas.find((u) => u.prova.id === id)!.peso.peso
    expect(peso('nova')).toBe(1)
    expect(peso('legado')).toBe(1)
    expect(r.usadas.some((u) => u.prova.id === 'outra')).toBe(false)
    expect(r.fora.find((f) => f.prova.id === 'outra')!.motivo).toBe('cargo incompatível') // Delegado × Analista de TI
    const outraBanca = pesoDaProva(prova('ob', { banca: 'Cebraspe', cargo: 'Analista de TI', data: '2025-01-01' }, { 1: 1 }), c, hoje)
    expect(outraBanca.semelhanca).toBeCloseTo(0.3, 9)
  })

  it('a prova que passa do total vale no máximo o total', () => {
    const r = incidenciaDasProvas([prova('x', { total: 10, anuladas: 0, banca: 'FCC' }, { 1: 10, 2: 10 })], criterioPadrao(), hoje)
    expect(r.porItem.get(1)).toBe(5)
    expect(r.amostra.questoes).toBe(10)
  })

  it('compara critérios ignorando o que não vale', () => {
    const a = criterioPadrao('FCC')
    expect(criteriosIguais(a, { ...criterioPadrao('Outra'), alvo: { banca: 'Outra', cargo: '', orgao: '' } })).toBe(true)
    expect(criteriosIguais(a, { ...a, recencia: true })).toBe(false)
  })
})

describe('no plano', () => {
  const base = () => {
    const r: Rascunho = { concurso: 'TRT 4', banca: 'FCC', data: '', materias: materias() }
    return r
  }
  const ficha = (o: Partial<ReturnType<typeof fichaVazia>>) => ({ ...fichaVazia(), ...o })

  it('guarda a ficha de cada prova e a incidência é a soma', () => {
    let r = base()
    r = somarProvaNoRascunho(r, ficha({ concurso: 'A', banca: 'FCC', data: '2020' }), '1.1: 3\n1.2: 1', []).rascunho
    r = somarProvaNoRascunho(r, ficha({ concurso: 'B', banca: 'FCC', data: '2024' }), '1.1: 1', []).rascunho
    expect(r.provas).toHaveLength(2)
    expect(r.materias[0].itens.map((i) => i.incid)).toEqual([4, 1])
    const e = aplicarRascunho(estadoInicial(), r, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    expect(e.provasAnteriores).toHaveLength(2)
    expect(e.provasAnteriores![0]).toMatchObject({ concurso: 'A', banca: 'FCC', data: '2020' })
    expect(e.editalItens.map((i) => i.incid)).toEqual([4, 1])
    expect(e.editalItens[0].pct).toBeCloseTo(0.8)
  })

  it('não soma de novo a mesma prova (no rascunho nem no plano)', () => {
    const f = ficha({ concurso: 'A', banca: 'FCC', data: '2020', total: 60 })
    let r = somarProvaNoRascunho(base(), f, '1.1: 3', []).rascunho
    const outra = somarProvaNoRascunho(r, f, '1.1: 3', [])
    expect(outra.repetida).toBeTruthy()
    expect(outra.rascunho.materias[0].itens[0].incid).toBe(3)
    const e = aplicarRascunho(estadoInicial(), r, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    const noPlano = somarProvaNoRascunho({ ...base(), materias: rascunhoDoEstado(e).materias }, f, '1.1: 3', provasDoEstado(e))
    expect(noPlano.repetida).toBeTruthy()
    r = tirarProvaDoRascunho(r, r.provas![0].id)
    expect(r.materias[0].itens[0].incid).toBe(0)
    expect(r.provas).toEqual([])
  })

  it('contagem sem prova (total por item) vira "sem dados da prova" e nada se perde', () => {
    const r = base()
    r.materias[0].itens[0].incid = 7
    const e = aplicarRascunho(estadoInicial(), r, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    expect(e.provasAnteriores).toHaveLength(1)
    expect(e.provasAnteriores![0].semDados).toBe(true)
    expect(e.editalItens[0].incid).toBe(7)
  })

  it('estado antigo, sem provas guardadas, tem as contagens como "sem dados da prova"', () => {
    const r = base()
    r.materias[0].itens[1].incid = 5
    const e = { ...aplicarRascunho(estadoInicial(), r, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true }), provasAnteriores: undefined }
    const l = provasDoEstado(e)
    expect(l).toHaveLength(1)
    expect(l[0].semDados).toBe(true)
    expect(Object.values(l[0].contagens)).toEqual([5])
  })

  it('refazer pelo assistente mantém as provas e dá o mesmo resultado, sem dobrar nada', () => {
    let r = somarProvaNoRascunho(base(), ficha({ concurso: 'A', banca: 'FCC', data: '2020' }), '1.1: 3\n1.2: 1', []).rascunho
    const e = aplicarRascunho(estadoInicial(), r, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    r = rascunhoDoEstado(e, { bruta: true })
    expect(r.provas).toHaveLength(1)
    const e2 = aplicarRascunho(e, r, { hoje: HOJE_TESTE, modo: 'atualizar', novasNoGiro: true })
    expect(e2.provasAnteriores).toHaveLength(1)
    expect(e2.editalItens.map((i) => i.incid)).toEqual([3, 1])
    r = editarProvaDoRascunho(r, r.provas![0].id, { banca: 'Cebraspe' })
    expect(aplicarRascunho(e2, r, { hoje: HOJE_TESTE, modo: 'atualizar', novasNoGiro: true }).provasAnteriores![0].banca).toBe('Cebraspe')
  })

  it('o critério só entra no plano quando é aplicado; a ponderação muda a incidência dos itens', () => {
    let r = somarProvaNoRascunho(base(), ficha({ concurso: 'A', banca: 'FCC', data: '2012' }), '1.1: 10', []).rascunho
    r = somarProvaNoRascunho(r, ficha({ concurso: 'B', banca: 'Cebraspe', data: '2025' }), '1.2: 10', []).rascunho
    const e = aplicarRascunho(estadoInicial(), r, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    expect(e.editalItens.map((i) => i.incid)).toEqual([10, 10])
    const c = { ...criterioPadrao('FCC'), recencia: true }
    const e2 = aplicarCriterioDasProvas(e, c, HOJE_TESTE)
    expect(e2.criterioProvas).toEqual(c)
    expect(e2.editalItens[1].incid!).toBeGreaterThan(e2.editalItens[0].incid!)
    expect(e2.editalItens[1].pct!).toBeGreaterThan(0.9)
    // importar outra prova depois respeita o critério salvo
    const rr = somarProvaNoRascunho(base(), ficha({ concurso: 'C', banca: 'FCC', data: '2026' }), '1.1: 1', provasDoEstado(e2)).rascunho
    const e3 = aplicarRascunho(e2, rr, { hoje: HOJE_TESTE, modo: 'acrescentar', novasNoGiro: true })
    expect(e3.provasAnteriores).toHaveLength(3)
    expect(e3.editalItens).toHaveLength(2)
    expect(e3.criterioProvas).toEqual(c)
  })

  it('critério que deixaria o plano sem nenhuma contagem não é aplicado', () => {
    const r = somarProvaNoRascunho(base(), ficha({ concurso: 'A', banca: 'FCC', data: '2020' }), '1.1: 3', []).rascunho
    const e = aplicarRascunho(estadoInicial(), r, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    const c = criterioPadrao()
    c.filtro.bancas = ['Cebraspe']
    expect(aplicarCriterioDasProvas(e, c, HOJE_TESTE)).toBe(e)
  })
})
