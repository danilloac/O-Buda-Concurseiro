import { describe, expect, it } from 'vitest'
import { backtestDpq, calcularDpq, distribuirNosTopicos, maioresRestos, PARAMETROS_DPQ, quantilPonderado, similaridadeDpq, tendenciaDaSerie, VERSAO_DPQ, type EntradaDpq, type ProvaDpq } from './dpq'
import { provaParaDpq, provasParaDpq } from './dpqProvas'
import { escalaDaProva, type ProvaAnterior } from './provasAnteriores'
import { quadroResolvido } from './quadroConcurso'
import { HOJE, plano } from './concursos.test.helpers'
import { definirRegrasDoConcurso } from './quadroConcurso'
import { promptEditalExterno } from './iaExterna'
import { promptDeProvas } from './centralProvas'
const ALVO = { banca: 'FCC', orgao: 'TRT 4', cargo: 'Analista Judiciário TI' }
const M4 = [
  { id: 'dev', nome: 'Desenvolvimento' },
  { id: 'redes', nome: 'Redes' },
  { id: 'banco', nome: 'Banco de dados' },
  { id: 'seg', nome: 'Segurança' },
]

/** Prova completa: total = soma das contagens + fora do escopo. */
function pd(id: string, data: string, porMateria: Record<string, number>, extra: Partial<ProvaDpq> = {}): ProvaDpq {
  const classificadas = Object.values(porMateria).reduce((a, b) => a + b, 0)
  const foraEscopo = extra.foraEscopo ?? 0
  return { id, rotulo: id, data, banca: 'FCC', orgao: 'TRT 4', cargo: 'Analista Judiciário TI', total: classificadas + foraEscopo, porMateria, classificadas, foraEscopo, ...extra }
}
const entrada = (e: Partial<EntradaDpq>): EntradaDpq => ({ alvo: ALVO, hoje: '2026-06-15', total: 40, fixas: {}, livres: M4, materias: M4, provas: [], ...e })
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

describe('DPQ 1: edital com 20 gerais + 40 específicos', () => {
  it('cada bloco fecha exatamente e o número oficial de Português (10) não muda', () => {
    const gerais = [
      { id: 'port', nome: 'Português' },
      { id: 'mat', nome: 'Matemática' },
      { id: 'info', nome: 'Informática' },
    ]
    const g = calcularDpq(entrada({ total: 20, materias: gerais, livres: gerais.slice(1), fixas: { port: { valor: 10, origem: 'oficial' } } }))
    expect(g.linhas.find((l) => l.id === 'port')).toMatchObject({ inteiro: 10, origem: 'oficial' })
    expect(soma(g.linhas.map((l) => l.inteiro ?? 0))).toBe(20)
    const e = calcularDpq(entrada({ total: 40 }))
    expect(soma(e.linhas.map((l) => l.inteiro ?? 0))).toBe(40)
    expect(Math.abs(soma(e.linhas.map((l) => l.esperado ?? 0)) - 40)).toBeLessThan(1e-9)
  })
})

describe('DPQ 2: cenário numérico da seção 4.3', () => {
  const provas = [
    pd('2022', '2022-06-15', { dev: 40, redes: 30, banco: 20, seg: 10 }),
    pd('2024', '2024-06-15', { dev: 30, redes: 20, banco: 20, seg: 30 }),
    pd('2026', '2026-06-15', { dev: 20, redes: 20, banco: 20, seg: 40 }),
  ]
  const s = calcularDpq(entrada({ provas, parametros: { forcaDoPrior: 0 } }))
  it('expectativa ≈ (10,286; 8,571; 8; 13,143) e inteiros (10, 9, 8, 13), sem suavização', () => {
    const esp = s.linhas.map((l) => l.esperado!)
    ;[10.286, 8.571, 8, 13.143].forEach((v, i) => {
      expect(esp[i]).toBeGreaterThan(v - 0.06)
      expect(esp[i]).toBeLessThan(v + 0.06)
    })
    expect(s.linhas.map((l) => l.inteiro)).toEqual([10, 9, 8, 13])
  })
  it('é determinístico e idempotente', () => {
    expect(calcularDpq(entrada({ provas, parametros: { forcaDoPrior: 0 } }))).toEqual(s)
    expect(s.versao).toBe(VERSAO_DPQ)
  })
  it('maiores restos: soma exata, desempate pela ordem, fixas intactas', () => {
    expect(maioresRestos(7, [1, 1, 1])).toEqual([3, 2, 2])
    expect(maioresRestos(40, [1, 1, 1])).toEqual([14, 13, 13])
  })
})

describe('DPQ 3: granularidade do edital não mede incidência', () => {
  it('a expectativa da matéria não depende do nº de itens; o tópico dividido em 10 subtópicos reparte sem mudar a soma', () => {
    const base = distribuirNosTopicos(8, [{ n: 1, incid: 6 }, { n: 2, incid: 2 }])
    const dividido = distribuirNosTopicos(8, [{ n: 1, incid: 0.6 }, ...Array.from({ length: 9 }, (_, k) => ({ n: 100 + k, incid: 0.6 })), { n: 2, incid: 2 }].slice(0, 0).concat([{ n: 2, incid: 2 }, ...Array.from({ length: 10 }, (_, k) => ({ n: 10 + k, incid: 0.6 }))]))
    expect(soma(base.map((t) => t.esperado))).toBeCloseTo(8, 9)
    expect(soma(dividido.map((t) => t.esperado))).toBeCloseTo(8, 9)
    // o motor da matéria nem enxerga os itens: mesma entrada, mesma expectativa
    const a = calcularDpq(entrada({ provas: [pd('a', '2026-01-10', { dev: 10, redes: 10, banco: 10, seg: 10 })] }))
    expect(a.linhas[0].esperado).toBeCloseTo(10, 9)
  })
  it('tópico sem observação recebe parte neutra (marcada), nunca zero', () => {
    const r = distribuirNosTopicos(6, [{ n: 1, incid: 5 }, { n: 2, incid: 0 }])
    expect(r[1].origem).toBe('neutra')
    expect(r[1].esperado).toBeGreaterThan(0)
    expect(soma(r.map((t) => t.esperado))).toBeCloseTo(6, 9)
    expect(distribuirNosTopicos(6, [{ n: 1, incid: 0 }, { n: 2, incid: 0 }]).every((t) => t.origem === 'neutra')).toBe(true)
  })
})

describe('DPQ 4: sem provas e sem total', () => {
  it('sem total oficial: nenhum número inventado, "dados insuficientes" e o que falta', () => {
    const s = calcularDpq(entrada({ total: null }))
    expect(s.estado).toBe('sem-total')
    expect(s.total).toBeNull()
    expect(s.linhas.every((l) => l.inteiro === null && l.esperado === null && l.origem === 'desconhecido' && l.confianca === 'nenhuma')).toBe(true)
    expect(s.faltas.join(' ')).toContain('Total oficial')
  })
  it('sem total mas com provas completas: só participação percentual, sem quantidades', () => {
    const s = calcularDpq(entrada({ total: null, provas: [pd('a', '2026-01-10', { dev: 20, redes: 10, banco: 5, seg: 5 })] }))
    expect(s.linhas.every((l) => l.inteiro === null && l.participacao !== null)).toBe(true)
    expect(soma(s.linhas.map((l) => l.participacao!))).toBeCloseTo(1, 9)
  })
  it('com total oficial e sem provas: divisão neutra explicitamente provisória, baixa confiança', () => {
    const s = calcularDpq(entrada({ total: 41 }))
    expect(s.linhas.every((l) => l.origem === 'provisorio' && l.confianca === 'provisoria')).toBe(true)
    expect(soma(s.linhas.map((l) => l.inteiro!))).toBe(41)
    expect(s.provasCompletas).toBe(0)
  })
  it('não impõe mínimo de 1 questão: bloco menor que o nº de matérias fecha no total, com expectativa fracionária positiva', () => {
    const s = calcularDpq(entrada({ total: 2 }))
    expect(soma(s.linhas.map((l) => l.inteiro!))).toBe(2)
    expect(s.linhas.some((l) => l.inteiro === 0)).toBe(true)
    expect(s.linhas.every((l) => l.esperado! > 0)).toBe(true)
  })
})

describe('DPQ 5: ajuste manual e conflitos', () => {
  const provas = [pd('a', '2026-01-10', { dev: 10, redes: 10, banco: 10, seg: 10 }), pd('b', '2025-01-10', { dev: 10, redes: 10, banco: 10, seg: 10 })]
  it('valor manual preservado; só as livres se redistribuem; não passa do total', () => {
    const s = calcularDpq(entrada({ provas, fixas: { dev: { valor: 25, origem: 'manual' } }, livres: M4.slice(1) }))
    expect(s.linhas.find((l) => l.id === 'dev')).toMatchObject({ inteiro: 25, origem: 'manual' })
    expect(soma(s.linhas.map((l) => l.inteiro!))).toBe(40)
    // nova prova não muda o valor fixo
    const mais = calcularDpq(entrada({ provas: [...provas, pd('c', '2026-03-10', { dev: 40 })], fixas: { dev: { valor: 25, origem: 'manual' } }, livres: M4.slice(1) }))
    expect(mais.linhas.find((l) => l.id === 'dev')!.inteiro).toBe(25)
  })
  it('fixas acima do total: conflito apontado, nenhuma estimativa feita', () => {
    const s = calcularDpq(entrada({ fixas: { dev: { valor: 30, origem: 'oficial' }, redes: { valor: 20, origem: 'manual' } }, livres: M4.slice(2) }))
    expect(s.estado).toBe('conflito')
    expect(s.conflitos.join(' ')).toContain('passam do total')
    expect(s.linhas.filter((l) => l.id === 'banco' || l.id === 'seg').every((l) => l.inteiro === null)).toBe(true)
  })
  it('valor fixo inválido é sinalizado', () => {
    expect(calcularDpq(entrada({ fixas: { dev: { valor: -1, origem: 'manual' } }, livres: M4.slice(1) })).conflitos.join(' ')).toContain('inválido')
  })
  it('número legado de origem desconhecida fica como está e NUNCA vira oficial', () => {
    const s = calcularDpq(entrada({ fixas: { dev: { valor: 12, origem: 'legado' } }, livres: M4.slice(1) }))
    expect(s.linhas[0]).toMatchObject({ inteiro: 12, origem: 'legado' })
  })
})

describe('DPQ 6: anuladas, repetidas e matéria sem tópico', () => {
  const base: ProvaAnterior = { id: 'p1', concurso: 'TRT 4 2024', orgao: 'TRT 4', cargo: 'Analista', banca: 'FCC', data: '2024-05-05', total: 10, anuladas: 2, fonte: 't', contagens: { 1: 4, 2: 6 } }
  const e = { editalItens: [{ n: 1, bloco: 'G', materiaId: 'a', item: 'x', edital: '' }, { n: 2, bloco: 'G', materiaId: 'b', item: 'y', edital: '' }], materias: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }] } as never
  it('anulada conta uma vez só: classificadas = total, sem somar as anuladas de novo', () => {
    const p = provaParaDpq(e, base, 'todos')
    expect(p.classificadas).toBe(10)
    expect(p.total).toBe(10)
    expect(escalaDaProva(base)).toBe(1)
    const s = calcularDpq(entrada({ provas: [p], livres: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }], materias: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }], total: 10, parametros: { forcaDoPrior: 0 } }))
    expect(s.linhas.map((l) => l.esperado)).toEqual([4, 6])
  })
  it('caderno equivalente do mesmo exame não vira amostra independente', () => {
    const b = { ...base, id: 'p1-b', caderno: 'B' }
    const ps = provasParaDpq(e, 'todos', HOJE).length ? [] : []
    void ps
    const lista = [provaParaDpq(e, base, 'todos'), provaParaDpq(e, b, 'todos')]
    expect(lista[0].exame).toBe(lista[1].exame)
    const s = calcularDpq(entrada({ provas: lista, livres: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }], materias: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }], total: 10 }))
    expect(s.provasCompletas).toBe(1)
    expect(s.provas.filter((u) => u.usada)).toHaveLength(1)
    expect(s.provas.find((u) => !u.usada)!.motivo).toContain('caderno equivalente')
  })
  it('questão com matéria conhecida e sem tópico conta na matéria, sem inventar tópico', () => {
    const p = provaParaDpq(e, { ...base, total: 12, contagens: { 1: 4, 2: 6 }, naoMapeadas: [{ materia: 'Alfa', assunto: 'tema novo', questoes: 2 }] }, 'todos')
    expect(p.porMateria.a).toBe(6)
    expect(p.classificadas).toBe(12)
  })
  it('prova desativada fica guardada e não entra', () => {
    const s = calcularDpq(entrada({ provas: [pd('a', '2026-01-10', { dev: 40 }, { ativa: false })] }))
    expect(s.provasCompletas).toBe(0)
    expect(s.provas[0].usada).toBe(false)
    expect(s.linhas.every((l) => l.origem === 'provisorio')).toBe(true)
  })
})

describe('DPQ 7: incompleta, sem histórico, fora do edital', () => {
  it('prova incompleta não entra na composição e não vira proporção', () => {
    const incompleta = pd('inc', '2026-01-10', { dev: 20, redes: 0, banco: 0, seg: 0 }, { total: 60 })
    const s = calcularDpq(entrada({ provas: [incompleta] }))
    expect(s.provasCompletas).toBe(0)
    expect(s.provas[0].motivo).toContain('incompleta')
    expect(s.linhas.every((l) => l.origem === 'provisorio')).toBe(true)
    expect(s.linhas.every((l) => (l.esperado ?? 0) > 0)).toBe(true)
  })
  it('prova sem total nunca é completa', () => {
    expect(calcularDpq(entrada({ provas: [pd('x', '2026-01-10', { dev: 40 }, { total: null })] })).provas[0].usada).toBe(false)
  })
  it('matéria sem registro nas provas completas (poucos exames) não vira zero e é sinalizada', () => {
    const provas = [pd('a', '2026-01-10', { dev: 20, redes: 10, banco: 10 }), pd('b', '2025-01-10', { dev: 20, redes: 10, banco: 10 })]
    const s = calcularDpq(entrada({ provas }))
    const seg = s.linhas.find((l) => l.id === 'seg')!
    expect(seg.semHistorico).toBe(true)
    expect(seg.esperado!).toBeGreaterThan(5)
    expect(soma(s.linhas.map((l) => l.inteiro!))).toBe(40)
  })
  it('questões fora do escopo atual ficam fora do denominador (item que saiu do edital não entra)', () => {
    const a = calcularDpq(entrada({ provas: [pd('a', '2026-01-10', { dev: 10, redes: 10, banco: 10, seg: 10 }, { foraEscopo: 20 })], parametros: { forcaDoPrior: 0 } }))
    expect(a.linhas.map((l) => l.esperado)).toEqual([10, 10, 10, 10])
  })
  it('provas de tamanhos diferentes são comparáveis (participação, não contagem bruta)', () => {
    const pequena = pd('p', '2026-06-15', { dev: 5, redes: 5, banco: 5, seg: 5 })
    const grande = pd('g', '2026-06-15', { dev: 20, redes: 20, banco: 20, seg: 20 })
    const s = calcularDpq(entrada({ provas: [pequena, grande], parametros: { forcaDoPrior: 0 } }))
    expect(s.linhas.map((l) => l.esperado)).toEqual([10, 10, 10, 10])
  })
})

describe('DPQ 8: tendências opostas, recência e vazamento temporal', () => {
  it('recência normalizada: a prova nova pesa mais e a soma continua o total', () => {
    const provas = [pd('velha', '2018-06-15', { dev: 40, redes: 10, banco: 5, seg: 5 }), pd('nova', '2026-06-15', { dev: 5, redes: 5, banco: 10, seg: 40 })]
    const s = calcularDpq(entrada({ provas, parametros: { forcaDoPrior: 0 } }))
    expect(s.linhas.find((l) => l.id === 'seg')!.esperado!).toBeGreaterThan(s.linhas.find((l) => l.id === 'dev')!.esperado!)
    expect(soma(s.linhas.map((l) => l.inteiro!))).toBe(40)
  })
  it('poucas provas: tendência inconclusiva (nem alta nem queda) e sem ajuste adicional', () => {
    const s = calcularDpq(entrada({ provas: [pd('a', '2024-06-15', { dev: 30, redes: 10 }), pd('b', '2026-06-15', { dev: 10, redes: 30 })] }))
    expect(s.tendenciaAplicada).toBe(false)
    expect(s.linhas.every((l) => l.tendencia === 'inconclusiva')).toBe(true)
  })
  it('tendenciaDaSerie: série curta é inconclusiva; série longa e nítida é detectada', () => {
    expect(tendenciaDaSerie([{ ano: 2020, share: 0.1, peso: 1 }, { ano: 2024, share: 0.3, peso: 1 }]).classe).toBe('inconclusiva')
    const longa = Array.from({ length: 8 }, (_, k) => ({ ano: 2018 + k, share: 0.1 + 0.03 * k + (k % 2 ? 0.002 : -0.002), peso: 1 }))
    expect(tendenciaDaSerie(longa).classe).toBe('alta')
  })
  it('backtest cronológico: só usa exames anteriores e não conta o mesmo exame duas vezes', () => {
    const provas = ['2019', '2020', '2021', '2022', '2023', '2024'].map((a, k) => pd(`p${a}`, `${a}-06-15`, { dev: 10 + k, redes: 10, banco: 10, seg: 10 - k }, { exame: `ex${a}` }))
    const dup = { ...provas[3], id: 'p2022-b' } // outro caderno do mesmo exame de 2022
    const bt = backtestDpq(entrada({ provas: [...provas, dup] }))
    expect(bt.provasTestadas).toBe(3) // alvos 2022, 2023 e 2024 (cada um com 3+ exames anteriores); o caderno repetido não conta
    expect(bt.modelos).toHaveLength(4)
    expect(bt.detalhes.every((d) => d.data >= '2022')).toBe(true)
  })
})

describe('DPQ 12: backtest sem falsa confiança', () => {
  it('poucas provas: não calibrado, não declara tendência, mostra a amostra', () => {
    const bt = backtestDpq(entrada({ provas: [pd('a', '2024-06-15', { dev: 10, redes: 10, banco: 10, seg: 10 }), pd('b', '2025-06-15', { dev: 12, redes: 8, banco: 10, seg: 10 })] }))
    expect(bt.provasTestadas).toBe(0)
    expect(bt.calibrado).toBe(false)
    expect(bt.tendenciaElegivel).toBe(false)
    expect(bt.motivo).toContain('não calibrado')
  })
  it('com base suficiente: compara previsão passada com prova posterior e reporta MAE e nº de testes', () => {
    const provas = Array.from({ length: 8 }, (_, k) => pd(`p${k}`, `${2018 + k}-06-15`, { dev: 12, redes: 10, banco: 10, seg: 8 }))
    const bt = backtestDpq(entrada({ provas }))
    expect(bt.provasTestadas).toBeGreaterThanOrEqual(4)
    for (const m of bt.modelos) expect(m.maeQuestoes).toBeGreaterThanOrEqual(0)
    expect(bt.tendenciaElegivel).toBe(false) // série estável: tendência não melhora
    expect(bt.escolhido).not.toBe('ponderado-tendencia')
  })
  it('faixa entre provas só aparece com pelo menos 5 provas completas independentes e respeita o método (quantis ponderados)', () => {
    const poucas = calcularDpq(entrada({ provas: [pd('a', '2026-01-10', { dev: 10, redes: 10, banco: 10, seg: 10 })] }))
    expect(poucas.linhas.every((l) => l.faixa === null)).toBe(true)
    const muitas = calcularDpq(entrada({ provas: Array.from({ length: 6 }, (_, k) => pd(`p${k}`, `${2020 + (k % 6)}-0${1 + k}-10`, { dev: 8 + k, redes: 10, banco: 10, seg: 12 - k })) }))
    const f = muitas.linhas[0].faixa!
    expect(f.unidade).toBe('questoes')
    expect(f.min).toBeLessThanOrEqual(muitas.linhas[0].esperado! + 1e-9)
    expect(f.max).toBeGreaterThanOrEqual(muitas.linhas[0].esperado! - 1e-9)
    expect(quantilPonderado([1, 2, 3, 4], [1, 1, 1, 1], 0.5)).toBe(2)
  })
})

describe('DPQ: similaridade e recência (parâmetros versionados)', () => {
  const p = { banca: 'FCC', orgao: 'TRT 4', cargo: 'Analista Judiciário TI' }
  it('tabela inicial: igual 1; órgão semelhante 0,8; outra instituição 0,6; outra banca 0,3; cargo incompatível 0', () => {
    expect(similaridadeDpq(ALVO, p).valor).toBe(1)
    expect(similaridadeDpq(ALVO, { ...p, orgao: 'TRT 8' }).valor).toBe(0.8)
    expect(similaridadeDpq(ALVO, { ...p, orgao: 'TJ-SP' }).valor).toBe(0.6)
    expect(similaridadeDpq(ALVO, { ...p, banca: 'Cebraspe' }).valor).toBe(0.3)
    expect(similaridadeDpq(ALVO, { ...p, cargo: 'Médico Veterinário' }).valor).toBe(0)
  })
  it('o parâmetro é exposto e versionado', () => {
    expect(PARAMETROS_DPQ.meiaVidaAnos).toBe(2)
    expect(VERSAO_DPQ).toMatch(/^dpq-v/)
  })
})

describe('DPQ 9 e 10: concursos independentes e recálculo no estado real', () => {
  it('o quadro de cada concurso usa o motor e guarda inteiro e expectativa fracionária separados', () => {
    const e = definirRegrasDoConcurso(plano(), 'TRT 4', { blocos: { 'Conhecimentos Gerais': { questoes: 7, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 5, peso: 2, minimo: null } } }, true, 'totais', '2026-12-28T12:00:00.000Z')
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    for (const b of q.blocos) {
      expect(b.somaTudo).toBe(b.total)
      expect(b.dpq?.versao).toBe(VERSAO_DPQ)
      expect(b.materias.every((m) => typeof m.esperado === 'number')).toBe(true)
    }
    // o outro concurso do plano continua sem total oficial: nada inventado
    const t8 = quadroResolvido(e, 'TRT 8', HOJE)
    expect(t8.blocos.flatMap((b) => b.materias).every((m) => m.origem === 'desconhecido')).toBe(true)
    // recalcular de novo dá o mesmo resultado (idempotente) e não duplica nada
    expect(quadroResolvido(e, 'TRT 4', HOJE)).toEqual(q)
  })
  it('prova nova completa muda a previsão sozinha; o valor fixo não muda', () => {
    const e = definirRegrasDoConcurso(plano(), 'TRT 4', { blocos: { 'Conhecimentos Específicos': { questoes: 20, peso: 2, minimo: null } } }, true, 'x', '2026-12-28T12:00:00.000Z')
    const antes = quadroResolvido(e, 'TRT 4', HOJE).blocos.find((b) => b.nome === 'Conhecimentos Específicos')!.materias.map((m) => m.questoes)
    const nova: ProvaAnterior = { id: 'n', concurso: 'TRT 4 2026', orgao: 'TRT 4', cargo: 'Analista Judiciário TI', banca: 'FCC', data: '2026-06-01', total: 60, anuladas: 0, fonte: 't', contagens: { 8: 5, 12: 15 }, semClassificacao: { ignoradas: 0, foraEscopo: 40, ambiguas: 0 } }
    const depois = quadroResolvido({ ...e, provasAnteriores: [nova] }, 'TRT 4', HOJE).blocos.find((b) => b.nome === 'Conhecimentos Específicos')!.materias.map((m) => m.questoes)
    expect(depois).not.toEqual(antes)
    expect(soma(depois)).toBe(20)
  })
})

describe('DPQ 14: prompts sem API de IA e sem inventar', () => {
  it('prompt do edital manda null para o que não consta e nunca presumir total ou estimar por itens', () => {
    const p = promptEditalExterno({ concurso: 'X', banca: 'FCC', cargo: 'Analista' })
    expect(p).toContain('null')
    expect(p).toMatch(/nunca é 0/i)
    expect(p).toMatch(/total de prova/i)
    expect(p).not.toMatch(/60 questões.{0,40}terço/i)
  })
  it('prompt de provas pede classificação única por questão, anuladas incluídas, e registrar o que ficou sem classificação', () => {
    const p = promptDeProvas(plano())
    expect(p).toMatch(/anulad/i)
    expect(p).toMatch(/SEM ITEM/)
  })
})

describe('DPQ: questões sem item do edital (lista do Danillo)', () => {
  const ficha: ProvaAnterior = { id: 'f', concurso: 'TRT 4 2024', orgao: 'TRT 4', cargo: 'Analista', banca: 'FCC', data: '2024-05-05', total: 100, anuladas: 0, fonte: 't', contagens: { 1: 40, 2: 40 } }
  const e = { editalItens: [{ n: 1, bloco: 'G', materiaId: 'a', item: 'x', edital: '' }, { n: 2, bloco: 'G', materiaId: 'b', item: 'y', edital: '' }], materias: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }] } as never
  const completa = (p: ProvaAnterior) => {
    const d = provaParaDpq(e, p, 'todos')
    return calcularDpq(entrada({ provas: [d], livres: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }], materias: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }], total: 10 })).provas[0].usada
  }
  it('20 sem item pendentes e sem nome: prova fica incompleta (não entra)', () => {
    expect(completa(ficha)).toBe(false)
  })
  it('marcadas "Não está no meu edital": prova completa e entra', () => {
    expect(completa({ ...ficha, semClassificacao: { ignoradas: 0, foraEscopo: 20, ambiguas: 0 } })).toBe(true)
  })
  it('aceitas como não identificadas: resolvidas na tela, mas a prova NÃO entra na estatística (auditoria 29/12, achado B)', () => {
    // Antes (PR 168) a aceitação contava como cobertura. Agora a pendência some da tela, mas a questão segue desconhecida para o motor.
    expect(completa({ ...ficha, semNomeAceito: true })).toBe(false)
  })
  it('pendentes COM nome de matéria conhecida contam na matéria e a prova entra', () => {
    expect(completa({ ...ficha, naoMapeadas: [{ materia: 'Alfa', assunto: 'x', questoes: 20 }] })).toBe(true)
  })
})
