import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { dominioDaMateria } from './dominioMateria'
import { assuntosDoEstado } from './dominioAssunto'
import { adicionarItemExtra, definirEquivalencia, removerItemExtra, resolvedorDeEquivalencias } from './equivalencia'
import { LIMITES_SINAIS, retencaoDeLinhas } from './sinaisDominio'
import type { EstadoApp, ItemEdital, LogQuestao, SessaoEstudo } from './tipos'

const HOJE = '2026-12-28'
let n = 0
const reg = (materiaId: string, data: string, resolvidas: number, acertos: number, topico = 'Controle externo', extra: Partial<LogQuestao> = {}): LogQuestao => ({ id: `q${n++}`, data, materiaId, topico, resolvidas, acertos, obs: '', ...extra })
const sessao = (materiaId: string, data: string, minutos: number): SessaoEstudo => ({ id: `s${n++}`, data, materiaId, frente: 'nucleo', minutos, topico: '', obs: '', origem: 'registro', giro: 0 })

function estado(log: LogQuestao[]): { e: EstadoApp; mid: string; itens: ItemEdital[] } {
  const b = estadoInicial()
  const mid = b.materias[0].id
  const itens: ItemEdital[] = [
    { n: 1, bloco: '', materiaId: mid, item: 'Controle externo e interno', edital: '', incid: 6 },
    { n: 2, bloco: '', materiaId: mid, item: 'Orçamento público', edital: '', incid: 2 },
    { n: 3, bloco: '', materiaId: mid, item: 'Licitações', edital: '', incid: 2 },
  ]
  const e: EstadoApp = { ...b, giro: { ...b.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 }, sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], editalItens: itens, log }
  return { e, mid, itens }
}
const totalAssuntos = (e: EstadoApp, mid: string) => {
  const a = assuntosDoEstado(e, HOJE).get(mid)!.assuntos
  return { resolvidas: a.reduce((s, x) => s + x.dominio.resolvidas, 0), acertos: a.reduce((s, x) => s + x.dominio.acertos, 0), a }
}

describe('seção 15: tópico abrangente ligado a vários itens', () => {
  it('as questões são divididas entre os itens e a soma é a mesma (sem contar em dobro)', () => {
    const { e, mid, itens } = estado([reg('', HOJE, 30, 21)])
    const e0 = { ...e, log: [reg(mid, '2026-12-20', 30, 21)] }
    const um = definirEquivalencia(e0, mid, 'Controle externo', itens[0])
    const tres = adicionarItemExtra(adicionarItemExtra(um, mid, 'Controle externo', itens[0], itens[1]), mid, 'Controle externo', itens[0], itens[2])
    const a = totalAssuntos(um, mid)
    const b = totalAssuntos(tres, mid)
    expect(a.resolvidas).toBe(30)
    expect(b.resolvidas).toBeCloseTo(30, 5)
    expect(b.acertos).toBeCloseTo(21, 5)
    // parte pela incidência: 6/10, 2/10, 2/10
    expect(b.a.find((x) => x.n === 1)!.dominio.resolvidas).toBeCloseTo(18, 5)
    expect(b.a.find((x) => x.n === 2)!.dominio.resolvidas).toBeCloseTo(6, 5)
  })

  it('ligação de um item só continua igual (sem outros)', () => {
    const { e, mid, itens } = estado([])
    const e0 = { ...e, log: [reg(mid, '2026-12-20', 30, 21)] }
    const um = definirEquivalencia(e0, mid, 'Controle externo', itens[0])
    expect(Object.values(um.equivalencias!)[0].outros).toBeUndefined()
    expect(resolvedorDeEquivalencias(um)(mid, 'Controle externo').extras).toBeUndefined()
    expect(totalAssuntos(um, mid).a.find((x) => x.n === 1)!.dominio.resolvidas).toBe(30)
  })

  it('remover o extra volta ao item único; trocar o principal não perde os extras', () => {
    const { e, mid, itens } = estado([])
    const e0 = { ...e, log: [reg(mid, '2026-12-20', 30, 21)] }
    const x = adicionarItemExtra(definirEquivalencia(e0, mid, 'Controle externo', itens[0]), mid, 'Controle externo', itens[0], itens[1])
    expect(resolvedorDeEquivalencias(x)(mid, 'Controle externo').extras?.map((i) => i.n)).toEqual([2])
    const trocado = definirEquivalencia(x, mid, 'Controle externo', itens[2])
    expect(resolvedorDeEquivalencias(trocado)(mid, 'Controle externo').extras?.map((i) => i.n)).toEqual([2])
    const sem = removerItemExtra(x, mid, 'Controle externo', 2)
    expect(resolvedorDeEquivalencias(sem)(mid, 'Controle externo').extras).toBeUndefined()
    expect(totalAssuntos(sem, mid).a.find((y) => y.n === 1)!.dominio.resolvidas).toBe(30)
  })

  it('item de outra matéria não entra como extra', () => {
    const { e, mid, itens } = estado([])
    const outra = { ...itens[1], materiaId: 'outra' }
    const x = adicionarItemExtra(definirEquivalencia(e, mid, 'Controle externo', itens[0]), mid, 'Controle externo', itens[0], outra)
    expect(resolvedorDeEquivalencias(x)(mid, 'Controle externo').extras).toBeUndefined()
  })
})

describe('seção 14: retenção e velocidade no domínio', () => {
  it('retenção só existe com pausa de 14 dias e 8 questões de cada lado', () => {
    const dias = (d: string) => d
    expect(retencaoDeLinhas([{ data: dias('2026-12-01'), resolvidas: 20, acertos: 16 }]).sinal).toBeNull()
    expect(retencaoDeLinhas([{ data: '2026-11-01', resolvidas: 5, acertos: 4 }, { data: '2026-12-20', resolvidas: 20, acertos: 10 }]).motivo).toMatch(/faltam questões/)
    const r = retencaoDeLinhas([{ data: '2026-11-01', resolvidas: 20, acertos: 16 }, { data: '2026-12-20', resolvidas: 20, acertos: 10 }]).sinal!
    expect(r.razao).toBeCloseTo(0.625, 3)
    expect(r.dias).toBeGreaterThanOrEqual(LIMITES_SINAIS.pausaDias)
  })

  it('por padrão o estimado não muda e a explicação mostra o que foi medido; com peso, o estimado cai', () => {
    const { e, mid } = estado([])
    const m = e.materias[0]
    const ee = { ...e, log: [reg(mid, '2026-11-01', 20, 16), reg(mid, '2026-12-20', 20, 10)] }
    const sem = dominioDaMateria(ee, m, HOJE)
    expect(sem.ajustes.join(' ')).toMatch(/Retenção.*80%.*50%.*Peso 0/)
    const igual = dominioDaMateria({ ...ee, log: ee.log.map((l) => ({ ...l })), parametros: { ...ee.parametros, pesosDiagnostico: { retencao: 0 } } }, m, HOJE)
    expect(igual.estimado).toBe(sem.estimado)
    const com = dominioDaMateria({ ...ee, parametros: { ...ee.parametros, pesosDiagnostico: { retencao: 0.5 } } }, m, HOJE)
    expect(com.estimado).toBeLessThan(sem.estimado)
    expect(com.ajustes.join(' ')).toMatch(/Entrou no estimado com peso 50%/)
  })

  it('sem amostra nada entra e o motivo aparece; registros antigos ficam iguais', () => {
    const { e, mid } = estado([])
    const m = e.materias[0]
    const d = dominioDaMateria({ ...e, log: [reg(mid, '2026-12-20', 20, 10)] }, m, HOJE)
    expect(d.ajustes).toEqual([])
    expect(d.semDado.join(' ')).toMatch(/Retenção/)
    expect(d.semDado.join(' ')).toMatch(/Velocidade/)
  })

  it('velocidade lenta só desconta com peso; precisa de 20 questões com tempo registrado', () => {
    const { e, mid } = estado([])
    const m = e.materias[0]
    const log = [reg(mid, '2026-12-20', 25, 15), reg(mid, '2026-12-21', 25, 15)]
    const lento: EstadoApp = { ...e, log, sessoes: [sessao(mid, '2026-12-20', 50), sessao(mid, '2026-12-21', 50)] }
    const d0 = dominioDaMateria(lento, m, HOJE)
    expect(d0.ajustes.join(' ')).toMatch(/Velocidade: 120 s por questão/)
    expect(d0.ajustes.join(' ')).toMatch(/Peso 0/)
    // com uma só matéria medida a média é a própria matéria: razão 1, nunca lenta
    const d1 = dominioDaMateria({ ...lento, parametros: { ...lento.parametros, pesosDiagnostico: { velocidade: 1 } } }, m, HOJE)
    expect(d1.estimado).toBe(d0.estimado)
    const curta: EstadoApp = { ...e, log: [reg(mid, '2026-12-20', 10, 6)], sessoes: [sessao(mid, '2026-12-20', 30)] }
    expect(dominioDaMateria(curta, m, HOJE).semDado.join(' ')).toMatch(/Velocidade: só 10 questões/)
  })

  it('velocidade por assunto só vale em dia com um assunto só; senão diz que não há dado confiável', () => {
    const { e, mid, itens } = estado([])
    const base = definirEquivalencia(definirEquivalencia(e, mid, 'Controle externo', itens[0]), mid, 'Orçamento', itens[1])
    const mistoLog = [reg(mid, '2026-12-20', 25, 15, 'Controle externo'), reg(mid, '2026-12-20', 5, 3, 'Orçamento')]
    const misto = { ...base, log: mistoLog, sessoes: [sessao(mid, '2026-12-20', 60)] }
    const a1 = assuntosDoEstado(misto, HOJE).get(mid)!.assuntos.find((x) => x.n === 1)!
    expect(a1.dominio.semDado.join(' ')).toMatch(/Velocidade: só 0 questões/)
    const puro = { ...base, log: [reg(mid, '2026-12-20', 25, 15, 'Controle externo')], sessoes: [sessao(mid, '2026-12-20', 50)] }
    const a2 = assuntosDoEstado(puro, HOJE).get(mid)!.assuntos.find((x) => x.n === 1)!
    expect(a2.dominio.ajustes.join(' ')).toMatch(/Velocidade: 120 s por questão/)
  })
})
