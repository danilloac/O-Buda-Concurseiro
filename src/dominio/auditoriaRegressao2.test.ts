// Auditoria de regressão (28/12/2026), etapa 2: anuladas/importação idempotente e tendência de ponta a ponta.
// Fixtures isoladas em memória: nada aqui lê ou grava a conta ou o banco reais.
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { aplicarRetificacao } from './centralEdital'
import {
  atualizarGabarito,
  ativarProva,
  corrigirClassificacao,
  corrigirFicha,
  excluirProva,
  incorporarProva,
  marcarRepetidasNoLote,
  previaDaProva,
  promptDeReanalise,
  provaDaPrevia,
  substituirProva,
} from './centralProvas'
import { analiseDaIncidencia } from './incidencia'
import { ESQUEMA_DA_PROVA, fichaVazia, type ProvaAnterior } from './provasAnteriores'
import { aplicarCriterioDasProvas, provasDoEstado, type Rascunho } from './importacao'
import { coberturaDaProva, situacaoDaClassificacao } from './validacaoProva'
import { assuntoSugerido, assuntosDoEstado, rotuloDoAssunto } from './dominioAssunto'
import { pontosPorHora, prioridadesDasMaterias } from './dominioMateria'
import { feitoHoje, } from './blocosDoDia'
import { linhasDoGiro, planoDoDia } from './giro'
import { filaDoDia } from './sessoes'
import { porQueDoItem } from './tenhoMinutos'
import { ritmoDasMaterias } from './ritmoMaterias'
import { mapaDoEstado } from './mapaPontos'
import { criterioEfetivo } from './tendencia'
import type { EstadoApp, ItemEdital } from './tipos'
const HOJE = '2026-12-28'

// ============================================================ anuladas e importação idempotente

function planoSimples(nItens = 70): EstadoApp {
  const e0 = estadoInicial()
  const m = e0.materias[0]
  const itens: ItemEdital[] = Array.from({ length: nItens }, (_, k) => ({ n: k + 1, bloco: '', materiaId: m.id, item: `Assunto número ${k + 1}`, edital: '', nivel: 1 }))
  return { ...e0, provasAnteriores: undefined, editalItens: itens, log: [], equivalencias: {} }
}
const cod = (k: number) => `${1}.${k}`
const fichaP = (o: Partial<ReturnType<typeof fichaVazia>> = {}) => ({ ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', data: '2023-03-12', total: 60, ...o })
const linhasDe = (qtds: number[]) => qtds.map((q, k) => `${cod(k + 1)}: ${q}`).join('\n')
const incluir = (e: EstadoApp, f: ReturnType<typeof fichaP>, texto: string) => {
  const previa = previaDaProva(e, f, texto, 'IA')
  return { previa, prova: previa.erros.length ? null : provaDaPrevia(e, previa, {}, HOJE) }
}

describe('anuladas: aviso coerente com o que a pessoa declarou', () => {
  const e = planoSimples()
  const texto = linhasDe([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]) // 55 classificadas de 60, 1 anulada

  it('"Não, ficaram de fora": aviso específico (classificação incompleta), nunca "nada diz que ficaram de fora"', () => {
    const { previa } = incluir(e, fichaP({ anuladas: 1, anuladasNasContagens: 'nao' }), texto)
    const todos = previa.avisos.join(' ')
    expect(todos).not.toMatch(/nada diz que ficaram de fora/)
    expect(todos).toMatch(/declarou que as 1 anulada\(s\) ficaram de fora/)
    expect(todos).toMatch(/classificação incompleta/)
    expect(previa.erros).toEqual([])
    // nada é imputado: continuam 55 classificadas e 5 sem classificação
    expect(previa.cobertura.classificadas).toBe(55)
    expect(previa.cobertura.semClassificacao).toBe(5)
  })

  it('"Não sei": o aviso não afirma nem inclusão nem exclusão e pede a declaração', () => {
    const { previa } = incluir(e, fichaP({ anuladas: 1, anuladasNasContagens: 'nao-sei' }), texto)
    const t = previa.avisos.join(' ')
    expect(t).toMatch(/não se sabe se estão nas contagens/)
    expect(t).not.toMatch(/ficaram de fora das contagens/)
    expect(t).not.toMatch(/estão nas contagens, então/)
  })

  it('"Sim, incluídas": o aviso diz que a diferença não é das anuladas e nada é somado de novo', () => {
    const { previa } = incluir(e, fichaP({ anuladas: 1, anuladasNasContagens: 'sim' }), texto)
    expect(previa.avisos.join(' ')).toMatch(/estão nas contagens, então a diferença não é delas/)
    expect(previa.cobertura.classificadas).toBe(55)
  })

  it('declarou "ficaram de fora" mas as contagens passam do total menos as anuladas: contradição vira erro', () => {
    const { previa } = incluir(e, fichaP({ total: 60, anuladas: 5, anuladasNasContagens: 'nao' }), linhasDe([6, 6, 6, 6, 6, 6, 6, 6, 6, 6])) // 60 > 55
    expect(previa.erros.join(' ')).toMatch(/uma das duas informações está errada/)
  })

  it('tabela de validação do auditor: 60/1/60 válido (incluída), 2/1/2 válido, 60/1/5 → 55 sem classificação, 2/3/2 e 2/1/4 inválidos', () => {
    const ok1 = incluir(e, fichaP({ total: 60, anuladas: 1, anuladasNasContagens: 'sim' }), linhasDe(Array(12).fill(5)))
    expect(ok1.previa.erros).toEqual([])
    expect(ok1.previa.cobertura.semClassificacao).toBe(0)
    const ok2 = incluir(e, fichaP({ total: 2, anuladas: 1, anuladasNasContagens: 'sim' }), linhasDe([1, 1]))
    expect(ok2.previa.erros).toEqual([])
    expect(ok2.previa.cobertura.classificadas).toBe(2)
    const parcial = incluir(e, fichaP({ total: 60, anuladas: 1 }), linhasDe([5]))
    expect(parcial.previa.erros).toEqual([])
    expect(parcial.previa.cobertura.semClassificacao).toBe(55)
    const ruim1 = incluir(e, fichaP({ total: 2, anuladas: 3 }), linhasDe([1, 1]))
    expect(ruim1.previa.erros.join(' ')).toMatch(/3 anuladas e só 2/)
    const ruim2 = incluir(e, fichaP({ total: 2, anuladas: 1 }), linhasDe([2, 2]))
    expect(ruim2.previa.erros.join(' ')).toMatch(/somam 4 questões e a prova tem 2/)
    expect(ruim2.prova).toBeNull()
  })
})

describe('anuladas: o que fica guardado e a situação da classificação', () => {
  const e = planoSimples()

  it('guarda total original, anuladas, classificadas, sem classificação, convenção e versão do esquema', () => {
    const { prova } = incluir(e, fichaP({ anuladas: 1, anuladasNasContagens: 'nao' }), linhasDe([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]))
    expect(prova!.registroDeImportacao).toEqual({ esquema: ESQUEMA_DA_PROVA, em: HOJE, totalOriginal: 60, anuladas: 1, classificadas: 55, semClassificacao: 5, convencao: 'nao' })
  })

  it('classificação incompleta, legado e completa; "não sei" nunca é tratado como inclusão nem exclusão', () => {
    const base = { ...fichaVazia(), total: 60 as number | null, contagens: { 1: 55 }, semClassificacao: undefined }
    expect(situacaoDaClassificacao({ ...base, anuladas: 0 }).estado).toBe('incompleta')
    expect(situacaoDaClassificacao({ ...base, contagens: { 1: 60 }, anuladas: 1, anuladasNasContagens: 'sim' }).estado).toBe('completa')
    expect(situacaoDaClassificacao({ ...base, contagens: { 1: 60 }, anuladas: 1, anuladasNasContagens: 'nao' }).estado).toBe('incompleta')
    const legado = situacaoDaClassificacao({ ...base, contagens: { 1: 60 }, anuladas: 1 })
    expect(legado.estado).toBe('legado')
    expect(legado.reanalisar).toBe(true)
    expect(situacaoDaClassificacao({ ...base, contagens: { 1: 60 }, anuladas: 0 }).estado).toBe('completa')
  })

  it('contrato detalhado: anulada com assunto fica registrada como subconjunto por item, com número da questão', () => {
    const f = fichaP({ total: 3, anuladas: 1 })
    const texto = ['Q1 | classificada | 1.1 | 0.9 | ok | p.1', 'Q2 | anulada | 1.1 | 0.8 | anulada, mesmo assunto | p.2', 'Q3 | classificada | 1.2 | 0.9 | ok | p.3'].join('\n')
    const { prova, previa } = incluir(e, f, texto)
    expect(previa.erros).toEqual([])
    expect(prova!.contagens).toEqual({ 1: 2, 2: 1 })
    expect(prova!.anuladasPorItem).toEqual({ 1: 1 })
    expect(prova!.anuladasNasContagens).toBe('sim')
    expect(prova!.questoes?.find((q) => q.num === 2)?.status).toBe('anulada')
  })

  it('prova parcial: as sem classificação não viram zero de assunto nenhum na incidência', () => {
    const { prova } = incluir(e, fichaP({ anuladas: 1 }), linhasDe([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]))
    const r = incorporarProva(e, prova!, { hoje: HOJE })
    const a = analiseDaIncidencia(r.estado, HOJE)
    expect([...a.assuntos.values()].reduce((s, x) => s + (x.observada ?? 0), 0)).toBe(55)
    expect(a.assuntos.get(60)?.observada ?? 0).toBe(0)
    const cob = coberturaDaProva(prova!)
    expect(cob.semClassificacao).toBe(5)
  })

  it('alterar o gabarito (anuladas) não muda a incidência', () => {
    const { prova } = incluir(e, fichaP({ anuladas: 0 }), linhasDe(Array(12).fill(5)))
    const r1 = incorporarProva(e, prova!, { hoje: HOJE })
    const antes = JSON.stringify(r1.estado.editalItens.map((i) => [i.n, i.incid, i.pct]))
    const r2 = atualizarGabarito(r1.estado, provasDoEstado(r1.estado)[0].id, 2, HOJE)
    expect(r2.erro).toBeUndefined()
    expect(provasDoEstado(r2.estado)[0].anuladas).toBe(2)
    expect(JSON.stringify(r2.estado.editalItens.map((i) => [i.n, i.incid, i.pct]))).toBe(antes)
  })

  it('o prompt de reanálise leva a prova, o motivo, a regra "anulada conta" e o contrato; não chama nada', () => {
    const { prova } = incluir(e, fichaP({ anuladas: 1, anuladasNasContagens: 'nao' }), linhasDe([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]))
    const p = promptDeReanalise(e, prova!)
    expect(p).toMatch(/REANÁLISE/)
    expect(p).toMatch(/TRT 4/)
    expect(p).toMatch(/5 sem classificação/)
    expect(p).toMatch(/ficaram de fora das contagens/)
    expect(p).toMatch(/anulada CONTA/i)
  })
})

describe('importação idempotente: repetir, reimportar corrigida, lote', () => {
  const e0 = planoSimples()
  const f = fichaP({ total: 20, anuladas: 1, anuladasNasContagens: 'nao' })
  const antiga = () => incluir(e0, f, linhasDe([5, 5, 5, 4])).prova! // 19 = 20 − 1: anulada de fora, declarado
  const corrigida = () => incluir(e0, { ...f, anuladasNasContagens: 'sim' }, linhasDe([6, 5, 5, 4])).prova!

  it('repetir o mesmo lote não duplica nem muda a incidência', () => {
    const r1 = incorporarProva(e0, antiga(), { hoje: HOJE })
    const r2 = incorporarProva(r1.estado, antiga(), { hoje: HOJE })
    expect(r2.repetida).toBeTruthy()
    expect(provasDoEstado(r2.estado)).toHaveLength(1)
    expect(JSON.stringify(r2.estado.editalItens)).toBe(JSON.stringify(r1.estado.editalItens))
  })

  it('o mesmo documento duas vezes no mesmo lote: a segunda é marcada como repetida', () => {
    const a = previaDaProva(e0, f, linhasDe([5, 5, 5, 4]), 'IA')
    const b = previaDaProva(e0, f, linhasDe([5, 5, 5, 4]), 'IA')
    const [x, y] = marcarRepetidasNoLote([a, b])
    expect(x.repetida).toBeUndefined()
    expect(y.repetida?.motivo).toBe('lote')
  })

  it('reimportar a MESMA prova corrigida substitui as contagens sem criar segunda prova, e a versão antiga fica guardada', () => {
    const r1 = incorporarProva(e0, antiga(), { hoje: HOJE })
    const id = provasDoEstado(r1.estado)[0].id
    const previa = previaDaProva(r1.estado, { ...f, anuladasNasContagens: 'sim' }, linhasDe([6, 5, 5, 4]), 'IA')
    expect(previa.repetida?.motivo).toBe('identificacao') // a prévia reconhece a prova
    const r2 = substituirProva(r1.estado, id, provaDaPrevia(r1.estado, previa, {}, HOJE)!, HOJE)
    expect(r2.erro).toBeUndefined()
    const lista = provasDoEstado(r2.estado)
    expect(lista).toHaveLength(1)
    expect(lista[0].id).toBe(id)
    expect(lista[0].contagens).toEqual({ 1: 6, 2: 5, 3: 5, 4: 4 })
    expect(lista[0].anuladasNasContagens).toBe('sim')
    expect(lista[0].versoesAnteriores).toHaveLength(1)
    expect(lista[0].versoesAnteriores![0].contagens).toEqual({ 1: 5, 2: 5, 3: 5, 4: 4 })
    expect(r2.estado.editalItens.find((i) => i.n === 1)!.incid).toBe(6)
    // repetir a mesma substituição não muda nada (idempotente)
    const r3 = substituirProva(r2.estado, id, corrigida(), HOJE)
    expect(r3.impacto.semMudanca).toBe(true)
    expect(provasDoEstado(r3.estado)[0].versoesAnteriores).toHaveLength(1)
  })

  it('substituição inválida é recusada e o estado volta igual', () => {
    const r1 = incorporarProva(e0, antiga(), { hoje: HOJE })
    const id = provasDoEstado(r1.estado)[0].id
    const ruim = { ...corrigida(), contagens: { 1: 30 } as Record<number, number> }
    const r = substituirProva(r1.estado, id, ruim, HOJE)
    expect(r.erro).toMatch(/não substituída/)
    expect(r.estado).toBe(r1.estado)
  })
})

// ============================================================ tendência de ponta a ponta

const prova = (id: string, data: string, total: number, contagens: Record<number, number>, o: Partial<ProvaAnterior> = {}): ProvaAnterior => ({
  ...fichaVazia(),
  semClassificacao: { ignoradas: 0, foraEscopo: Math.max(0, total - Object.values(contagens).reduce((s, v) => s + v, 0)), ambiguas: 0 },
  id,
  concurso: `Concurso ${id}`,
  cargo: 'Analista TI',
  banca: 'FCC',
  data,
  total,
  contagens,
  ...o,
})

// A (Alfa, n=1): antiga alta, recente baixa. B (Beta, n=2): antiga baixa, recente alta. Mesma incidência histórica.
const PROVAS_AB = () => [
  prova('o1', '2022-06-01', 50, { 1: 5, 2: 0, 3: 10 }),
  prova('o2', '2022-11-01', 50, { 1: 5, 2: 1, 3: 10 }),
  prova('r1', '2026-03-01', 50, { 1: 0, 2: 5, 3: 10 }),
  prova('r2', '2026-09-01', 50, { 1: 1, 2: 5, 3: 10 }),
]
const log = (id: string, topico: string, resolvidas: number, acertos: number, data = '2026-12-20') => ({ id: `l-${topico}-${data}`, data, materiaId: id, topico, resolvidas, acertos, obs: '' })

function planoDeTendencia(): { e: EstadoApp; id: string; nome: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1 })
  const base: EstadoApp = {
    ...e0,
    materias: e0.materias.map((x) => ({ ...x, entraNoGiro: x.id === m.id })),
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [], agendadas: [], revisao: [], historicoBase: [], edital: {}, equivalencias: {}, criterioProvas: undefined, central: undefined,
    provasAnteriores: PROVAS_AB(),
    editalItens: [item(1, 'Alfa'), item(2, 'Beta'), item(3, 'Gama'), item(4, 'Delta')],
    log: [log(m.id, 'Alfa', 20, 10), log(m.id, 'Beta', 20, 10), log(m.id, 'Gama', 60, 58), log(m.id, 'Delta', 60, 58)],
  }
  const e: EstadoApp = { ...base, equivalencias: Object.fromEntries(['alfa', 'beta', 'gama', 'delta'].map((t, k) => [`${m.id}|${t}`, { n: k + 1, item: t, origem: 'manual' as const }])) }
  return { e: aplicarCriterioDasProvas(e, criterioEfetivo(undefined, e.provasAnteriores!, '', HOJE).criterio, HOJE), id: m.id, nome: m.nome }
}

/** A mesma cadeia que a tela Hoje percorre: prioridades → plano do dia → fila → motivos do item → assunto sugerido. */
function hoje(e: EstadoApp, id: string) {
  const linhas = linhasDoGiro(e)
  const prior = prioridadesDasMaterias(e, linhas, HOJE)
  const assuntos = assuntosDoEstado(e, HOJE)
  const feito = feitoHoje(e.sessoes, HOJE)
  const plano = planoDoDia(e, 8, linhas, feito.ineditas, feito, HOJE, pontosPorHora(prior))
  const fila = filaDoDia(plano, [], undefined, [])
  const item = fila.find((x) => x.materiaId === id)
  const motivos = item ? porQueDoItem(item, linhas, plano.fase, ritmoDasMaterias(e, linhas, HOJE), prior, assuntos).join(' | ') : ''
  const d = assuntos.get(id)!
  const parte = linhas.find((l) => l.materia.id === id)!.materia.temCauda ? 'nucleo' : undefined
  const por = (n: number) => d.assuntos.find((a) => a.n === n)!
  const mapa = (texto: string) => mapaDoEstado(e, HOJE).materias.flatMap((m) => m.topicos).find((t) => t.texto === texto)?.esperado ?? 0
  const esperado = (n: number) => por(n).incidencia.esperado ?? 0
  expect(item).toBeTruthy() // a matéria está mesmo na fila de hoje: o teste não é vazio
  return { item, motivos, sugerido: assuntoSugerido(d, parte)?.n, alfa: por(1), beta: por(2), esperadoA: esperado(1), esperadoB: esperado(2), mapaA: mapa('Alfa'), mapaB: mapa('Beta') }
}

const incorporarNovas = (e: EstadoApp, so: 'ambas' | 'primeira' = 'ambas') => {
  const f = { ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', total: 50 }
  let x = e
  const ids: string[] = []
  const novas = [['2026-11-01', 'Alfa (1)\nBeta (12)\nGama (10)'], ['2026-12-01', 'Alfa (0)\nBeta (13)\nGama (10)']] as const
  for (const [data, texto] of so === 'ambas' ? novas : novas.slice(0, 1)) {
    const previa = previaDaProva(x, { ...f, data, concurso: `TRT 4 ${data}` }, texto, 'colada')
    const r = incorporarProva(x, provaDaPrevia(x, previa, {}, HOJE)!, { hoje: HOJE, agora: '2026-12-28T12:00:00.000Z' })
    x = r.estado
    ids.push(provasDoEstado(x).at(-1)!.id)
  }
  return { e: x, ids }
}

describe('tendência de ponta a ponta: importar → incidência → previsão → ganho → Hoje', () => {
  it('ponto de partida: A cai e B sobe com a mesma incidência histórica, e o Hoje já sugere o que sobe', () => {
    const { e, id } = planoDeTendencia()
    const h = hoje(e, id)
    expect(h.esperadoB).toBeGreaterThan(h.esperadoA)
    expect(h.beta.ganho).toBeGreaterThan(h.alfa.ganho)
    expect(h.sugerido).toBe(2)
    expect(h.motivos).toMatch(/Tendência em alta/)
  })

  it('duas provas novas em que A volta a subir e B cai... e o contrário: uma prova nova muda tudo a jusante', () => {
    const { e: base, id } = planoDeTendencia()
    const antes = hoje(base, id)
    // provas novas e recentes: Beta explode (12 e 13 de 50), Alfa some
    const { e } = incorporarNovas(base)
    const depois = hoje(e, id)
    // incidência observada e ponderada subiram para Beta
    const inc = analiseDaIncidencia(e, HOJE)
    expect(inc.assuntos.get(2)!.observada).toBe(5 + 5 + 1 + 12 + 13)
    // previsão → ganho → recomendação
    expect(depois.esperadoB).toBeGreaterThan(antes.esperadoB)
    expect(depois.esperadoA).toBeLessThan(antes.esperadoA)
    expect(depois.beta.ganho).toBeGreaterThan(antes.beta.ganho)
    expect(depois.alfa.ganho).toBeLessThan(antes.alfa.ganho)
    expect(depois.sugerido).toBe(2)
    expect(depois.motivos).not.toBe(antes.motivos)
    // as provas antigas e o histórico de questões seguem intactos
    expect(provasDoEstado(e)).toHaveLength(6)
    expect(e.log).toHaveLength(base.log.length)
  })

  it('desativar as provas novas devolve exatamente o estado de antes; reativar devolve o de depois (idempotente)', () => {
    const { e: base, id } = planoDeTendencia()
    const antes = hoje(base, id)
    const { e: com, ids } = incorporarNovas(base)
    const depois = hoje(com, id)
    let x = com
    for (const pid of ids) x = ativarProva(x, pid, false, HOJE).estado
    const off = hoje(x, id)
    expect(off.esperadoA).toBeCloseTo(antes.esperadoA, 9)
    expect(off.esperadoB).toBeCloseTo(antes.esperadoB, 9)
    expect(off.beta.ganho).toBeCloseTo(antes.beta.ganho, 9)
    expect(off.beta.porHora).toBeCloseTo(antes.beta.porHora, 9)
    expect(off.motivos).toBe(antes.motivos)
    for (const pid of ids) x = ativarProva(x, pid, true, HOJE).estado
    const on = hoje(x, id)
    expect(on.esperadoB).toBeCloseTo(depois.esperadoB, 9)
    expect(on.beta.ganho).toBeCloseTo(depois.beta.ganho, 9)
    expect(on.motivos).toBe(depois.motivos)
    // desativar duas vezes é o mesmo que uma
    const dup = ativarProva(ativarProva(com, ids[0], false, HOJE).estado, ids[0], false, HOJE).estado
    expect(JSON.stringify(dup.editalItens)).toBe(JSON.stringify(ativarProva(com, ids[0], false, HOJE).estado.editalItens))
  })

  it('excluir as provas novas também devolve o estado de antes, sem tocar nas outras provas nem no Log', () => {
    const { e: base, id } = planoDeTendencia()
    const antes = hoje(base, id)
    const { e: com, ids } = incorporarNovas(base)
    let x = com
    for (const pid of ids) x = excluirProva(x, pid, HOJE).estado
    const r = hoje(x, id)
    expect(provasDoEstado(x)).toHaveLength(4)
    expect(r.esperadoB).toBeCloseTo(antes.esperadoB, 9)
    expect(r.beta.ganho).toBeCloseTo(antes.beta.ganho, 9)
    expect(r.motivos).toBe(antes.motivos)
    expect(x.log).toHaveLength(base.log.length)
  })

  it('corrigir a classificação de uma prova nova (a IA errou o assunto) recalcula previsão, ganho e Hoje', () => {
    const { e: base, id } = planoDeTendencia()
    const { e: com, ids } = incorporarNovas(base)
    const errada = hoje(com, id)
    // a pessoa confere o caderno: na prova de 2026-12 eram 13 em Alfa e 0 em Beta (a IA trocou); e na de 2026-11 também
    let x = com
    for (const pid of ids) {
      const p = provasDoEstado(x).find((y) => y.id === pid)!
      const trocadas = { ...p.contagens, 1: p.contagens[2] ?? 0, 2: p.contagens[1] ?? 0 }
      const r = corrigirClassificacao(x, pid, trocadas, HOJE)
      expect(r.erro).toBeUndefined()
      x = r.estado
    }
    const certa = hoje(x, id)
    expect(certa.esperadoA).toBeGreaterThan(errada.esperadoA)
    expect(certa.esperadoB).toBeLessThan(errada.esperadoB)
    expect(certa.alfa.ganho).toBeGreaterThan(errada.alfa.ganho)
    expect(certa.beta.ganho).toBeLessThan(errada.beta.ganho)
    // mudou a ordem do assunto sugerido? os dois estados concordam com a conta de cada um
    expect(errada.sugerido).toBe(2)
    expect(certa.alfa.porHora).toBeGreaterThan(errada.alfa.porHora)
  })

  it('corrigir a ficha (data errada que escondia a prova da janela recente) muda a tendência; só anuladas não muda nada', () => {
    const { e: base, id } = planoDeTendencia()
    const { e: com, ids } = incorporarNovas(base)
    const sem = hoje(com, id)
    const gab = atualizarGabarito(com, ids[0], 2, HOJE).estado
    const g = hoje(gab, id)
    expect(g.esperadoB).toBeCloseTo(sem.esperadoB, 9)
    expect(g.beta.ganho).toBeCloseTo(sem.beta.ganho, 9)
    const velha = corrigirFicha(com, ids[1], { data: '2020-12-01' }, HOJE)
    expect(velha.erro).toBeUndefined()
    const h = hoje(velha.estado, id)
    // a prova passou a ser antiga: pesa menos e a previsão de Beta cai
    expect(h.esperadoB).toBeLessThan(sem.esperadoB)
  })

  it('retificação (assunto novo no edital) preserva as provas e a tendência dos que já existiam; o novo entra provisório', () => {
    const { e: base, id, nome } = planoDeTendencia()
    const { e: com } = incorporarNovas(base)
    const antes = hoje(com, id)
    const rasc: Rascunho = { concurso: '', banca: '', data: '', materias: [{ nome, bloco: '', itens: [{ texto: 'Épsilon novo', nivel: 1, relev: null, incid: 0 }], questoes: null, peso: 1 }] }
    const r = aplicarRetificacao(com, rasc, { rotulo: 'R1', fonte: 'x', escopo: 'pontual', hoje: HOJE, agora: '2026-12-28T13:00:00.000Z' })
    const depois = hoje(r.estado, id)
    expect(provasDoEstado(r.estado)).toHaveLength(6)
    expect(depois.alfa.tendencia?.estado).toBe(antes.alfa.tendencia?.estado)
    expect(depois.beta.tendencia?.estado).toBe(antes.beta.tendencia?.estado)
    expect(depois.sugerido).toBe(2)
    const novo = assuntosDoEstado(r.estado, HOJE).get(id)!.assuntos.find((a) => a.item === 'Épsilon novo')!
    expect(novo.dominio.provisorio).toBeTruthy()
    expect(rotuloDoAssunto(novo).join(' ')).toMatch(/novo|provisór/i)
  })

  it('desativar provas até sobrar pouca evidência: a tendência volta a inconclusiva e a previsão não inventa queda; sem nenhuma prova, sem dado (não zero)', () => {
    const { e: base, id } = planoDeTendencia()
    let x = base
    for (const pid of ['o1', 'o2']) x = ativarProva(x, pid, false, HOJE).estado // sobram 2 provas recentes
    const dois = hoje(x, id)
    expect(['inconclusiva', 'sem-dados']).toContain(dois.beta.tendencia?.estado)
    expect(dois.alfa.tendencia?.estado).not.toBe('queda')
    for (const pid of ['r1', 'r2']) x = ativarProva(x, pid, false, HOJE).estado // nenhuma ativa
    const nenhuma = hoje(x, id)
    expect(x.editalItens.every((i) => i.incid === undefined)).toBe(true)
    expect(nenhuma.alfa.incidencia.desconhecida).toBe(true)
    expect(Number.isFinite(nenhuma.alfa.porHora)).toBe(true)
    // religar devolve o ponto de partida
    for (const pid of ['o1', 'o2', 'r1', 'r2']) x = ativarProva(x, pid, true, HOJE).estado
    const volta = hoje(x, id)
    const inicio = hoje(base, id)
    expect(volta.esperadoB).toBeCloseTo(inicio.esperadoB, 9)
    expect(volta.beta.tendencia?.estado).toBe(inicio.beta.tendencia?.estado)
  })
})
