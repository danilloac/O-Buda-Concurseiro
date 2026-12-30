import { describe, expect, it } from 'vitest'
import { materiaNova } from './config'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { mapaDoEstado } from './mapaPontos'
import { calcularNota, COBERTURA_CONCLUSIVA, estruturaDaProva } from './notaSimulada'
import { projetarNota } from './projecaoNota'
import { dominioDeContagens } from './dominioMateria'
import { dividirSessao, objetivoDaSessao, sessaoNoTempo } from './tenhoMinutos'
import { cortarItem, detalheDaMateria, type ItemFila } from './sessoes'
import type { EstadoApp, ItemEdital, LogQuestao, Materia } from './tipos'

const HOJE = '2026-12-28'
const mat = (id: string, pesoBloco: number, questoesProva: number | null, itens: number): Materia => ({ ...materiaNova(id, id, true, itens), pesoBloco, questoesProva })
const itens = (m: Materia): ItemEdital[] =>
  Array.from({ length: m.itensEdital }, (_, k) => ({ n: Number(m.id.charCodeAt(0)) * 100 + k, bloco: '', materiaId: m.id, item: `${m.id} ${k + 1}`, edital: 'TRT' as ItemEdital['edital'] }))
const lg = (materiaId: string, resolvidas: number, acertos: number): LogQuestao => ({ id: materiaId, data: '2026-12-20', materiaId, topico: '', resolvidas, acertos, obs: '' })

/**
 * 3 matérias com questões informadas (69 no total) e 2 sem número, como no caso do Danillo. Auditoria de 29/12 (achado C): as sem número
 * NÃO viram questões pelos itens do edital (a granularidade do edital não mede incidência): ficam desconhecidas e fora da conta.
 */
function comQuadroParcial(): EstadoApp {
  const ms = [mat('a', 1, 20, 4), mat('b', 1, 19, 4), mat('c', 2, 30, 6), mat('d', 2, null, 12), mat('e', 1, null, 13)]
  const e = estadoInicial()
  return { ...e, materias: ms, editalItens: ms.flatMap(itens), log: [], notaSimulada: undefined }
}

describe('estrutura única da prova (seção 9)', () => {
  it('Pontos da prova e Nota simulada usam o mesmo total de questões', () => {
    const e = comQuadroParcial()
    const est = estruturaDaProva(e, HOJE)
    const nota = calcularNota(e, HOJE)
    const mapa = mapaDoEstado(e, HOJE)
    expect(est.informadas).toBe(69)
    expect(est.questoes).toBe(69)
    expect(nota.questoes).toBe(69)
    expect(mapa.totalQuestoes).toBeCloseTo(69, 5)
    expect(mapa.informadas).toBe(69)
    expect(nota.semQuestoes.map((m) => m.id).sort()).toEqual(['d', 'e'])
    // Cada matéria tem as mesmas questões nas duas telas.
    for (const m of mapa.materias) expect(m.questoes).toBeCloseTo(est.materias.get(m.nome)!.questoes, 5)
  })

  it('a parte de pontos de cada matéria é a mesma da Nota simulada (questões × valor da questão)', () => {
    const e = comQuadroParcial()
    const est = estruturaDaProva(e, HOJE)
    const mapa = mapaDoEstado(e, HOJE)
    const total = [...est.materias.values()].reduce((s, x) => s + x.questoes * x.valorQuestao, 0)
    for (const m of mapa.materias) {
      const x = est.materias.get(m.nome)!
      expect(m.parte).toBeCloseTo((x.questoes * x.valorQuestao) / total, 6)
    }
  })

  it('o total do bloco nas regras vale nas duas telas', () => {
    const e = { ...comQuadroParcial(), notaSimulada: { formula: 'blocos' as const, anulaErrada: false, notaMinima: 6, cota: null, acertoDe: 'tudo' as const, blocos: { 'Conhecimentos Gerais': { questoes: 40, peso: null, minimo: null } } } }
    expect(estruturaDaProva(e, HOJE).blocos[0].questoes).toBe(40)
    expect(mapaDoEstado(e, HOJE).totalQuestoes).toBeCloseTo(calcularNota(e, HOJE).questoes, 5)
  })

  it('discursiva fica fora do total nas duas telas', () => {
    const e = comQuadroParcial()
    const disc = mat('z', 1, 10, 2)
    const e2 = { ...e, materias: [...e.materias, disc], editalItens: [...e.editalItens, ...itens(disc).map((i) => ({ ...i, bloco: 'Discursiva' }))] }
    expect(estruturaDaProva(e2, HOJE).questoes).toBe(69)
    expect(mapaDoEstado(e2, HOJE).totalQuestoes).toBeCloseTo(69, 5)
  })
})

describe('projeção parcial (seção 12)', () => {
  it('com 59% de cobertura a situação não é conclusiva e a nota com zero fica explícita', () => {
    // total oficial de 94 nos blocos: as 2 matérias sem número recebem a previsão do motor, e só 69 de 94 estão medidas (73%)
    const e = comQuadroParcial()
    e.log = [lg('a', 100, 90), lg('b', 100, 90), lg('c', 100, 90)]
    const r = calcularNota({ ...e, notaSimulada: { formula: 'blocos', anulaErrada: false, notaMinima: 6, cota: null, acertoDe: 'tudo', blocos: { 'Conhecimentos Gerais': { questoes: 40, peso: null, minimo: null }, 'Conhecimentos Específicos': { questoes: 54, peso: null, minimo: null } } } }, HOJE)
    expect(r.cobertura).toBeLessThan(COBERTURA_CONCLUSIVA)
    expect(r.conclusiva).toBe(false)
    expect(r.situacao).toBe('habilitado') // só nos conteúdos medidos
    expect(r.notaPior).toBeLessThan(r.nota!)
    const p = projetarNota({ ...e, notaSimulada: undefined }, HOJE)!
    expect(p.cenarios.every((c) => c.res.conclusiva === false)).toBe(true)
  })

  it('com a prova toda medida a situação é conclusiva', () => {
    const e = comQuadroParcial()
    e.materias = e.materias.map((m) => (m.questoesProva === null ? { ...m, questoesProva: 12 } : m)) // todas com número de questões
    e.log = e.materias.map((m) => lg(m.id, 100, 90))
    const r = calcularNota(e, HOJE)
    expect(r.cobertura).toBeCloseTo(1, 5)
    expect(r.conclusiva).toBe(true)
  })

  it('bloco com nota mínima e pouca cobertura também impede conclusão', () => {
    const e = comQuadroParcial()
    e.materias = e.materias.map((m) => (m.id === 'd' ? { ...m, questoesProva: 26 } : m.id === 'e' ? { ...m, questoesProva: 13 } : m)) // todas com número
    e.log = [lg('a', 100, 90), lg('b', 100, 90), lg('c', 100, 90), lg('d', 100, 90)] // só 'e' (Gerais) sem dados
    e.notaSimulada = { formula: 'blocos', anulaErrada: false, notaMinima: 6, cota: null, acertoDe: 'tudo', blocos: { 'Conhecimentos Gerais': { questoes: null, peso: null, minimo: 5 } } }
    const r = calcularNota(e, HOJE)
    expect(r.cobertura).toBeGreaterThanOrEqual(COBERTURA_CONCLUSIVA)
    expect(r.conclusiva).toBe(false)
  })
})

describe('diagnóstico insuficiente (teste 5)', () => {
  it('duas questões certas não dominam o assunto e a confiança fica baixa', () => {
    const d = dominioDeContagens({ resolvidas: 2, acertos: 2, rec: 2, acRec: 2, ultimo: HOJE }, 0.8, HOJE)
    expect(d.estado).toBe('Não diagnosticado')
    expect(d.confianca).not.toBe('alta')
    expect(d.provisorio).toBe(true)
  })
})

describe('microjanelas (seção 10)', () => {
  const item = (minutos: number, nucleo: number, cauda: number): ItemFila => ({
    chave: 'm:x',
    frente: 'nucleo',
    materiaId: 'x',
    titulo: 'X',
    detalhe: detalheDaMateria(true, 'nucleo', minutos, { nucleo, cauda }),
    partes: { nucleo, cauda },
    minutos,
  })

  it('com 5 min a instrução não fala em 15 de raiz e 5 de ramos', () => {
    const [s] = sessaoNoTempo([item(20, 15, 5)], 5)
    expect(s.minutos).toBe(5)
    expect(s.detalhe).toBe('5 min de questões da raiz')
    expect(s.detalhe).not.toMatch(/15|ramos/)
  })

  it('o corte divide raiz e ramos pela ordem e a soma é o tempo', () => {
    const c = cortarItem(item(20, 15, 5), 17)
    expect(c.partes).toEqual({ nucleo: 15, cauda: 2 })
    expect(c.detalhe).toBe('15 min de questões da raiz, depois 2 min de ramos')
    expect(cortarItem(item(20, 15, 5), 20).detalhe).toContain('15 min')
  })

  it('nenhuma atividade passa do tempo, de 1 a 120 min', () => {
    for (const t of [1, 3, 5, 12, 45, 120]) {
      const s = sessaoNoTempo([item(60, 40, 20), item(30, 30, 0)], t)
      expect(s.reduce((n, x) => n + x.minutos, 0)).toBeLessThanOrEqual(t)
      expect(s.length).toBeGreaterThan(0)
    }
  })

  it('teoria só em assunto fraco com 10 min ou mais, e quantas questões cabem só com tempo por questão real', () => {
    expect(dividirSessao(5, 'Fraco', null)).toEqual({ teoria: 0, resolucao: 4, analise: 1, questoes: null })
    expect(dividirSessao(30, 'Fraco', null).teoria).toBe(8)
    expect(dividirSessao(30, 'Bom', null).teoria).toBe(0)
    const d = dividirSessao(20, 'Bom', 90)
    expect(d.resolucao).toBe(15)
    expect(d.questoes).toBe(10) // 15 min × 60 ÷ 90 s
    expect(dividirSessao(1, 'Bom', 60).resolucao).toBe(1)
  })

  it('o objetivo de 5 min não promete meta de acerto com poucas questões e não inventa nº de questões', () => {
    const o = objetivoDaSessao(item(5, 5, 0), 0.8, null)
    expect(o.divisao?.questoes).toBeNull()
    expect(o.objetivo).not.toMatch(/cerca de \d+/)
    expect(o.criterio).toMatch(/poucas questões/)
    const o2 = objetivoDaSessao(item(30, 30, 0), 0.8, null, 60)
    expect(o2.objetivo).toMatch(/cerca de/)
  })
})
