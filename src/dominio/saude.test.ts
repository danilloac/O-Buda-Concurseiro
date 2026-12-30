import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { saudeDaPreparacao, type IdIndicador, type Saude } from './saude'
import type { EstadoApp, LogQuestao } from './tipos'

const HOJE = '2026-12-28'

function limpo(): EstadoApp {
  const e = estadoInicial()
  return { ...e, log: [], sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], editalItens: [], edital: {}, causasErros: undefined, recuperacoes: undefined, giro: { ...e.giro, inicio: HOJE, marcacoes: {}, errosMin: 0 } }
}
const ind = (s: Saude, id: IdIndicador) => s.indicadores.find((i) => i.id === id)!
const linha = (_e: EstadoApp, id: string, data: string, resolvidas: number, acertos: number, n = 0): LogQuestao => ({ id: `${id}-${data}-${n}`, data, materiaId: id, topico: 'T', resolvidas, acertos, obs: '' })

describe('saúde da preparação', () => {
  it('sem dados nenhum indicador aponta problema de desempenho e os 10 aparecem', () => {
    const s = saudeDaPreparacao(limpo(), HOJE)
    expect(s.indicadores).toHaveLength(10)
    for (const id of ['dominio', 'evolucao', 'erros', 'projecao'] as const) expect(ind(s, id).situacao).toBe('sem-dados')
    expect(ind(s, 'cobertura').situacao).toBe('sem-dados')
    expect(ind(s, 'dados').situacao).toBe('problema') // sem edital
  })

  it('todo indicador fora de "em dia" tem ação com rota, menos o ciclo sem dados', () => {
    const e = limpo()
    const id = e.materias[0].id
    e.log = [linha(e, id, '2026-12-20', 60, 18), linha(e, id, '2026-12-01', 60, 48)]
    const s = saudeDaPreparacao(e, HOJE)
    for (const i of s.indicadores) if (i.situacao !== 'ok' && i.id !== 'ciclo') expect(i.acao?.rota).toMatch(/^\//)
    for (const i of s.indicadores) if (i.situacao === 'ok') expect(i.acao).toBeNull()
  })

  it('ordena do que mais pede ação para o que está em dia e a contagem fecha', () => {
    const s = saudeDaPreparacao(limpo(), HOJE)
    const peso = { problema: 0, atencao: 1, parcial: 2, 'sem-dados': 3, ok: 4 }
    const pesos = s.indicadores.map((i) => peso[i.situacao])
    expect(pesos).toEqual([...pesos].sort((a, b) => a - b))
    expect(Object.values(s.contagem).reduce((a, b) => a + b, 0)).toBe(10)
  })

  it('evolução: amostra pequena é "sem dados"; queda grande com amostra suficiente é problema', () => {
    const e = limpo()
    const id = e.materias[0].id
    e.log = [linha(e, id, '2026-12-27', 10, 3)]
    expect(ind(saudeDaPreparacao(e, HOJE), 'evolucao').situacao).toBe('sem-dados')
    e.log = [linha(e, id, '2026-12-27', 40, 16), linha(e, id, '2026-12-10', 40, 30)]
    const i = ind(saudeDaPreparacao(e, HOJE), 'evolucao')
    expect(i.situacao).toBe('problema')
    expect(i.resumo).toMatch(/caiu 35 pontos/)
    e.log = [linha(e, id, '2026-12-27', 40, 30), linha(e, id, '2026-12-10', 40, 30)]
    expect(ind(saudeDaPreparacao(e, HOJE), 'evolucao').situacao).toBe('ok')
  })

  it('erros: concentração exige 20 erros; com eles aponta a matéria que concentra', () => {
    const e = limpo()
    const [a, b] = e.materias
    e.log = [linha(e, a.id, '2026-12-20', 10, 5)]
    expect(ind(saudeDaPreparacao(e, HOJE), 'erros').situacao).toBe('sem-dados')
    e.log = [linha(e, a.id, '2026-12-20', 60, 20), linha(e, b.id, '2026-12-20', 100, 90)]
    const i = ind(saudeDaPreparacao(e, HOJE), 'erros')
    expect(i.situacao).toBe('problema') // 40 de 50 erros
    expect(i.resumo).toContain(a.nome)
  })

  it('revisões: atrasada vira atenção; muito antiga ou muitas viram problema', () => {
    const e = limpo()
    const id = e.materias[0].id
    const ag = (n: number, data: string) => ({ id: `r${n}`, materiaId: id, topico: 'T', estudadoEm: '2026-12-01', data, intervalo: 7, status: 'pendente' as const })
    expect(ind(saudeDaPreparacao(e, HOJE), 'revisoes').situacao).toBe('ok')
    e.agendadas = [ag(1, '2026-12-26')]
    expect(ind(saudeDaPreparacao(e, HOJE), 'revisoes').situacao).toBe('atencao')
    e.agendadas = [ag(1, '2026-12-15')]
    expect(ind(saudeDaPreparacao(e, HOJE), 'revisoes').situacao).toBe('problema')
    e.agendadas = [1, 2, 3, 4, 5].map((n) => ag(n, '2026-12-27'))
    expect(ind(saudeDaPreparacao(e, HOJE), 'revisoes').situacao).toBe('problema')
    e.agendadas = [{ ...ag(1, '2026-12-15'), status: 'feita' }]
    expect(ind(saudeDaPreparacao(e, HOJE), 'revisoes').situacao).toBe('ok')
  })

  it('cobertura: cobra mais perto da prova e diz quantos dias faltam', () => {
    const e = limpo()
    const id = e.materias[0].id
    e.editalItens = [1, 2, 3, 4].map((n) => ({ n, bloco: '', materiaId: id, item: `I${n}`, edital: '', nivel: 1, incid: 1 }))
    e.edital = {}
    expect(ind(saudeDaPreparacao(e, HOJE), 'cobertura').situacao).toBe('atencao') // 0%, sem prova
    e.edital = { '1': 'Teoria' }
    expect(ind(saudeDaPreparacao(e, HOJE), 'cobertura').situacao).toBe('ok') // 25% sem prova à vista
    e.provas = [{ id: 'p', nome: e.parametros.concurso, banca: 'X', data: '2027-01-20' }]
    const s = saudeDaPreparacao(e, HOJE)
    expect(s.diasProva).toBe(23)
    expect(ind(s, 'cobertura').situacao).toBe('problema') // 25% a 23 dias da prova
    expect(ind(s, 'cobertura').resumo).toMatch(/23 dias/)
    e.edital = { '1': 'Teoria', '2': 'Questões', '3': 'Revisado', '4': 'Revisado' }
    expect(ind(saudeDaPreparacao(e, HOJE), 'cobertura').situacao).toBe('ok')
  })

  it('negligência: matéria parada gera atenção com ação para a lista', () => {
    const e = limpo()
    e.giro = { ...e.giro, inicio: '2026-12-10' }
    const s = saudeDaPreparacao(e, HOJE)
    const i = ind(s, 'negligencia')
    expect(['atencao', 'problema']).toContain(i.situacao)
    expect(i.acao?.rota).toBe('/atencao')
  })

  it('é determinístico: o mesmo estado dá a mesma leitura', () => {
    const e = limpo()
    expect(saudeDaPreparacao(e, HOJE)).toEqual(saudeDaPreparacao(e, HOJE))
  })
})
