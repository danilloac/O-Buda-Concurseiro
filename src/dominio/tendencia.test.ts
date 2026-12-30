import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { assuntoSugerido, assuntosDoEstado } from './dominioAssunto'
import { aplicarCriterioDasProvas } from './importacao'
import { incidenciaDesatualizada, tendenciaDoPlano } from './tendenciaPlano'
import { analiseDaIncidencia } from './incidencia'
import { linhasDoGiro } from './giro'
import { prioridadesDasMaterias } from './dominioMateria'
import { mapaDoEstado } from './mapaPontos'
import { backtestTemporal, calcularTendencias, criterioComTendencia, criterioEfetivo, incidenciaPrevista, PARAMETROS_TENDENCIA, type ProvaDaSerie } from './tendencia'
import { criterioPadrao, fichaVazia, incidenciaDasProvas, pesoDaProva, type ProvaAnterior } from './provasAnteriores'
import { incorporarProva, previaDaProva, provaDaPrevia } from './centralProvas'
import { rotuloDoAssunto } from './dominioAssunto'
import type { EstadoApp, ItemEdital } from './tipos'
const HOJE = '2026-12-28'

// O que falta para o total, se a fixture não disser, é "fora do edital" (conta no denominador); só "ignoradas" não conta.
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

function plano(provas: ProvaAnterior[] = []): { e: EstadoApp; id: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1 })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    edital: {},
    log: [],
    equivalencias: {},
    criterioProvas: undefined,
    central: undefined,
    provasAnteriores: provas,
    editalItens: [item(1, 'Alfa'), item(2, 'Beta'), item(3, 'Gama'), item(4, 'Delta')],
  }
  return { e, id: m.id }
}

// A (n=1): antiga 10/100, recente 1/100. B (n=2): antiga 1/100, recente 10/100. Mesma incidência histórica: 11/200 = 5,5%.
const PROVAS_AB = () => [
  prova('o1', '2022-06-01', 50, { 1: 5, 2: 0, 3: 10 }),
  prova('o2', '2022-11-01', 50, { 1: 5, 2: 1, 3: 10 }),
  prova('r1', '2026-03-01', 50, { 1: 0, 2: 5, 3: 10 }),
  prova('r2', '2026-09-01', 50, { 1: 1, 2: 5, 3: 10 }),
]

describe('teste 5: tendências opostas com a mesma incidência histórica', () => {
  const { e } = plano(PROVAS_AB())
  const t = tendenciaDoPlano(e, HOJE)

  it('a histórica é igual (5,5%), A cai e B sobe, e B ganha previsão e peso', () => {
    const A = t.porItem.get(1)!
    const B = t.porItem.get(2)!
    expect(A.historica).toBeCloseTo(0.055, 6)
    expect(B.historica).toBeCloseTo(0.055, 6)
    expect(A.estado).toBe('queda')
    expect(B.estado).toBe('alta')
    expect(A.deltaPP!).toBeLessThan(-3)
    expect(B.deltaPP!).toBeGreaterThan(3)
    expect(B.ponderada!).toBeGreaterThan(A.ponderada!)
    expect(B.previsao!).toBeGreaterThan(A.previsao!)
    expect(A.recente!).toBeLessThan(A.anterior!)
  })

  it('o gráfico (série por ano) e a justificativa mudam de um para o outro', () => {
    const porAno = (n: number) => t.porItem.get(n)!.serie.map((p) => `${p.ano}:${p.questoes}/${p.oportunidades}`)
    expect(porAno(1)).toEqual(['2022:10/100', '2026:1/100'])
    expect(porAno(2)).toEqual(['2022:1/100', '2026:10/100'])
    const a = assuntosDoEstado(e, HOJE)
    const lista = [...a.values()][0].assuntos
    const fA = lista.find((x) => x.n === 1)!.fraseTendencia!
    const fB = lista.find((x) => x.n === 2)!.fraseTendencia!
    expect(fA).toMatch(/em queda/)
    expect(fB).toMatch(/em alta/)
    expect(fA).toMatch(/2 prova\(s\) recentes e 2 anteriores/)
  })

  it('o plano grava a previsão: parte e questões esperadas de B passam as de A, e o Próximo explica', () => {
    const com = aplicarCriterioDasProvas(e, criterioEfetivo(undefined, e.provasAnteriores!, '', HOJE).criterio, HOJE)
    const incid = new Map(com.editalItens.map((i) => [i.n, i.incid ?? 0]))
    expect(incid.get(2)!).toBeGreaterThan(incid.get(1)!)
    const mapa = mapaDoEstado(com, HOJE)
    const topicos = mapa.materias.flatMap((m) => m.topicos)
    const esp = (nome: string) => topicos.find((x) => x.texto === nome)?.esperado ?? 0
    expect(esp('Beta')).toBeGreaterThan(esp('Alfa'))
    // sem a recência (critério antigo) A e B são idênticos: é a tendência que separa os dois
    const antigo = aplicarCriterioDasProvas(e, criterioPadrao(), HOJE)
    const ant = new Map(antigo.editalItens.map((i) => [i.n, i.incid ?? 0]))
    expect(ant.get(1)).toBe(ant.get(2))
  })
})

describe('teste 6: normalização, corpus parcial e uma prova só', () => {
  const sp = (id: string, data: string, total: number, a: number): ProvaDaSerie => ({ id, rotulo: id, data, datada: true, ano: data.slice(0, 4), banca: 'FCC', total, cobertura: 1, contagens: { 1: a }, semelhanca: 1 })
  const opc = { ref: HOJE, meiaVidaAnos: 2, recencia: true, ajuste: false }

  it('10/100 antigamente e 1/10 recentemente são 10% nas duas janelas: nada de queda por contagem', () => {
    const serie = [sp('o1', '2022-01-01', 50, 5), sp('o2', '2022-06-01', 50, 5), sp('r1', '2026-03-01', 5, 1), sp('r2', '2026-09-01', 5, 0)]
    const x = calcularTendencias(serie, [1], opc).get(1)!
    expect(x.recente!).toBeCloseTo(0.1, 6)
    expect(x.anterior!).toBeCloseTo(0.1, 6)
    expect(x.deltaPP!).toBeCloseTo(0, 6)
    expect(x.estado).toBe('estavel')
  })

  it('corpus só com provas antigas não vira queda: tendência inconclusiva, com o motivo', () => {
    const serie = [sp('o1', '2020-01-01', 50, 5), sp('o2', '2021-06-01', 50, 5), sp('o3', '2022-06-01', 50, 0)]
    const x = calcularTendencias(serie, [1], opc).get(1)!
    expect(x.estado).toBe('inconclusiva')
    expect(x.motivo).toMatch(/falta de prova não é queda/)
    expect(x.deltaPP).toBeNull()
  })

  it('poucas provas datadas: inconclusiva; uma única prova recente nunca dá confiança alta', () => {
    expect(calcularTendencias([sp('a', '2022-01-01', 50, 5), sp('b', '2026-06-01', 50, 0)], [1], opc).get(1)!.estado).toBe('inconclusiva')
    const serie = [sp('o1', '2021-01-01', 50, 5), sp('o2', '2022-01-01', 50, 5), sp('o3', '2022-06-01', 50, 5), sp('r1', '2026-06-01', 50, 0)]
    const x = calcularTendencias(serie, [1], opc).get(1)!
    expect(x.confianca).toBe('baixa')
  })

  it('taxa anterior zero não gera crescimento ilimitado: só variação em pontos e ajuste dentro do teto', () => {
    const serie = [sp('o1', '2021-01-01', 50, 0), sp('o2', '2022-01-01', 50, 0), sp('r1', '2026-03-01', 50, 5), sp('r2', '2026-09-01', 50, 5)]
    const x = calcularTendencias(serie, [1], { ...opc, ajuste: true }).get(1)!
    expect(x.estado).toBe('alta')
    expect(Number.isFinite(x.deltaPP!)).toBe(true)
    expect(x.multiplicador).toBeLessThanOrEqual(1 + PARAMETROS_TENDENCIA.tetoDoAjuste)
  })

  it('sem provas datadas não há tendência: provas sem data entram só na incidência, sem série', () => {
    const semData = [prova('s1', '', 50, { 1: 5 }), prova('s2', '', 50, { 1: 3 }), prova('s3', '', 50, { 1: 4 })]
    const { e } = plano(semData)
    const t = tendenciaDoPlano(e, HOJE)
    expect(t.base.suficiente).toBe(false)
    expect(t.efetivo.origem).toBe('padrao')
    expect(t.porItem.get(1)!.estado).toBe('inconclusiva')
    expect(incidenciaPrevista(semData, t.efetivo.criterio, HOJE).porItem.get(1)).toBe(12)
  })
})

describe('critério por padrão: tendência só com base, e o que a pessoa escolheu é respeitado', () => {
  it('com 3+ provas datadas vale a recência de 2 anos; com menos, o critério antigo', () => {
    expect(criterioEfetivo(undefined, PROVAS_AB(), '', HOJE)).toMatchObject({ origem: 'padrao-tendencia', criterio: { recencia: true, meiaVidaAnos: 2 } })
    expect(criterioEfetivo(undefined, PROVAS_AB().slice(0, 2), '', HOJE)).toMatchObject({ origem: 'padrao', criterio: { recencia: false } })
  })

  it('critério salvo em "Usar no plano" (qualquer diferença do padrão ou origem usuário) não é trocado', () => {
    const meu = { ...criterioPadrao(), recencia: true, meiaVidaAnos: 5 }
    expect(criterioEfetivo(meu, PROVAS_AB(), '', HOJE)).toMatchObject({ origem: 'escolhido', criterio: { meiaVidaAnos: 5 } })
    const igualAoPadrao = { ...criterioPadrao(), origem: 'usuario' as const }
    expect(criterioEfetivo(igualAoPadrao, PROVAS_AB(), '', HOJE)).toMatchObject({ origem: 'escolhido', criterio: { recencia: false } })
    // padrão gravado pelo app (sem origem) não conta como escolha
    expect(criterioEfetivo(criterioPadrao(), PROVAS_AB(), '', HOJE).origem).toBe('padrao-tendencia')
    expect(criterioEfetivo(criterioComTendencia(), PROVAS_AB(), '', HOJE).origem).toBe('padrao-tendencia')
  })

  it('estado antigo (incidência somada, sem recência) é refeito ao abrir e o recálculo é idempotente', () => {
    const { e } = plano(PROVAS_AB())
    const antigo = aplicarCriterioDasProvas(e, criterioPadrao(), HOJE)
    expect(incidenciaDesatualizada(antigo, HOJE)).toBe(true)
    const novo = aplicarCriterioDasProvas(antigo, criterioEfetivo(antigo.criterioProvas, antigo.provasAnteriores!, '', HOJE).criterio, HOJE)
    expect(incidenciaDesatualizada(novo, HOJE)).toBe(false)
    // nenhuma prova nem contagem é perdida
    expect(novo.provasAnteriores).toEqual(antigo.provasAnteriores)
    // a pessoa que escolheu o critério antigo não é mexida
    const escolhido = aplicarCriterioDasProvas(e, { ...criterioPadrao(), origem: 'usuario' }, HOJE)
    expect(incidenciaDesatualizada(escolhido, HOJE)).toBe(false)
  })

  it('analiseDaIncidencia (Central) usa o mesmo critério e marca a previsão como ponderada', () => {
    const { e } = plano(PROVAS_AB())
    const com = aplicarCriterioDasProvas(e, criterioEfetivo(undefined, e.provasAnteriores!, '', HOJE).criterio, HOJE)
    const a = analiseDaIncidencia(com, HOJE)
    expect(a.escopo.filtroAplicado).toBe(true)
    const A = a.assuntos.get(1)!
    const B = a.assuntos.get(2)!
    expect(A.observada).toBe(B.observada)
    expect(B.ponderada!).toBeGreaterThan(A.ponderada!)
  })
})

describe('teste 7: assunto novo no edital', () => {
  const comVersoes = (e: EstadoApp, nomeMateria: string): EstadoApp => ({
    ...e,
    central: {
      v: 1,
      eventos: [],
      ultimoN: 4,
      versoes: [
        { id: 'v1', numero: 1, rotulo: 'Edital', tipo: 'edital', publicadoEm: '2026-01-01', aplicadoEm: '2026-01-01T00:00:00Z', fonte: 'colado', anteriorId: null, resumo: { adicionados: 0, removidos: 0, alterados: 0, materiasNovas: 0, materiasRetiradas: 0 }, itens: ['Alfa', 'Beta', 'Gama'].map((texto) => ({ materia: nomeMateria, texto })) },
        { id: 'v2', numero: 2, rotulo: 'Retificação', tipo: 'retificacao', publicadoEm: '2026-12-01', aplicadoEm: '2026-12-01T00:00:00Z', fonte: 'colado', anteriorId: 'v1', resumo: { adicionados: 1, removidos: 0, alterados: 0, materiasNovas: 0, materiasRetiradas: 0 }, itens: ['Alfa', 'Beta', 'Gama', 'Delta'].map((texto) => ({ materia: nomeMateria, texto })) },
      ],
    },
  })

  it('não vale zero por inexistência antiga: parte provisória, marcada, e um diagnóstico reservado', () => {
    const { e, id } = plano(PROVAS_AB())
    const m = e.materias.find((x) => x.id === id)!
    const base = comVersoes(e, m.nome)
    const com = aplicarCriterioDasProvas(base, criterioEfetivo(undefined, base.provasAnteriores!, '', HOJE).criterio, HOJE)
    const delta = com.editalItens.find((i) => i.n === 4)!
    expect(delta.incid).toBeGreaterThan(0)
    const a = assuntosDoEstado(com, HOJE).get(id)!.assuntos.find((x) => x.n === 4)!
    expect(a.novo).toBe(true)
    expect(a.provisorio).toBe(true)
    expect(a.fraseTendencia).toMatch(/Assunto novo no edital/)
    expect(a.incidencia.esperado).toBeGreaterThan(0)
    // diagnóstico reservado: o assunto novo sem questões é o sugerido da matéria
    const sug = assuntoSugerido(assuntosDoEstado(com, HOJE).get(id), 'nucleo') ?? assuntoSugerido(assuntosDoEstado(com, HOJE).get(id))
    expect(sug?.n).toBe(4)
    // depois do primeiro registro de questões nele, volta a competir pelo ganho por hora
    const feito: EstadoApp = { ...com, log: [{ id: 'l1', data: '2026-12-27', materiaId: id, topico: 'Delta', resolvidas: 10, acertos: 8, obs: '' }], equivalencias: { [`${id}|delta`]: { n: 4, item: 'Delta', origem: 'manual' } } }
    const a2 = assuntosDoEstado(feito, HOJE).get(id)!.assuntos.find((x) => x.n === 4)!
    expect(a2.dominio.resolvidas).toBeGreaterThan(0)
  })

  it('sem a retificação registrada não há como saber: nenhum assunto é chamado de novo', () => {
    const { e, id } = plano(PROVAS_AB())
    const com = aplicarCriterioDasProvas(e, criterioEfetivo(undefined, e.provasAnteriores!, '', HOJE).criterio, HOJE)
    expect(assuntosDoEstado(com, HOJE).get(id)!.assuntos.some((x) => x.novo)).toBe(false)
    expect(tendenciaDoPlano(com, HOJE).novos.size).toBe(0)
  })
})

describe('teste 8: backtest temporal sem vazamento', () => {
  // seis provas datadas, A em queda e B em alta, com ruído pequeno
  const ano = (a: number, m: string) => `${a}-${m}-01`
  const SERIE = () => [
    prova('p1', ano(2018, '03'), 100, { 1: 14, 2: 2, 3: 20 }),
    prova('p2', ano(2019, '03'), 100, { 1: 12, 2: 3, 3: 20 }),
    prova('p3', ano(2020, '03'), 100, { 1: 10, 2: 5, 3: 20 }),
    prova('p4', ano(2021, '03'), 100, { 1: 8, 2: 7, 3: 20 }),
    prova('p5', ano(2022, '03'), 100, { 1: 6, 2: 9, 3: 20 }),
    prova('p6', ano(2023, '03'), 100, { 1: 4, 2: 11, 3: 20 }),
    prova('p7', ano(2024, '03'), 100, { 1: 2, 2: 13, 3: 20 }),
  ]
  const criterio = criterioComTendencia()

  it('cada prova de teste só usa provas anteriores: mudar o futuro não muda a nota do passado', () => {
    const r1 = backtestTemporal(SERIE(), criterio, [1, 2, 3], HOJE)
    const alterada = SERIE()
    alterada[6] = prova('p7', ano(2024, '03'), 100, { 1: 40, 2: 0, 3: 0 }) // só a última prova muda
    const r2 = backtestTemporal(alterada, criterio, [1, 2, 3], HOJE)
    // as provas testadas antes da última têm exatamente o mesmo erro nas duas execuções
    const sem = (r: typeof r1) => r.detalhe.filter((d) => d.rotulo !== 'Concurso p7 · Analista TI · FCC · 2024-03-01')
    expect(sem(r1).length).toBeGreaterThan(0)
    expect(sem(r1)).toEqual(sem(r2))
    expect(r1.detalhe[0].treino).toBe(3) // a primeira testada tem exatamente as 3 anteriores
  })

  it('compara simples, recência e tendência nas mesmas provas e mostra métrica, melhor meia-vida e fallback', () => {
    const r = backtestTemporal(SERIE(), criterio, [1, 2, 3], HOJE)
    expect(r.testes).toBe(4)
    expect(r.calibrado).toBe(true)
    expect(r.mae.simples!).toBeGreaterThan(r.mae.recencia!)
    expect(r.melhorMeiaVida).not.toBeNull()
    expect(r.porMeiaVida.map((x) => x.anos)).toEqual([1, 2, 3, 5])
    expect(r.limites.length).toBeGreaterThan(0)
  })

  it('com poucas provas: não calibrado, sem ajuste automático e a previsão cai na taxa ponderada', () => {
    const poucas = SERIE().slice(0, 5)
    const r = backtestTemporal(poucas, criterio, [1, 2, 3], HOJE)
    expect(r.calibrado).toBe(false)
    expect(r.validado).toBe(false)
    expect(r.motivo).toMatch(/prova\(s\) de teste/)
    const { e } = plano(poucas.map((p, i) => ({ ...p, data: `${2023 + (i % 3)}-0${1 + i}-01` })))
    const t = tendenciaDoPlano(e, HOJE)
    expect(t.ajusteAplicado).toBe(false)
  })

  it('sem provas nenhuma tela chama prior de incidência medida', () => {
    const { e, id } = plano([])
    const a = analiseDaIncidencia(e, HOJE)
    expect(a.temProvas).toBe(false)
    expect([...a.assuntos.values()].every((x) => x.observada === null && x.ponderada === null)).toBe(true)
    expect(assuntosDoEstado(e, HOJE).get(id)!.assuntos.every((x) => x.incidencia.desconhecida)).toBe(true)
    expect(backtestTemporal([], criterio, [1], HOJE).calibrado).toBe(false)
  })

  it('o ajuste de tendência só liga com o backtest validando; ligado à mão, é limitado pelo teto', () => {
    const provas = SERIE()
    const auto = incidenciaPrevista(provas, criterio, HOJE)
    const forcado = incidenciaPrevista(provas, { ...criterio, tendencia: 'ligado' }, HOJE)
    const desligado = incidenciaPrevista(provas, { ...criterio, tendencia: 'desligado' }, HOJE)
    expect(desligado.ajusteAplicado).toBe(false)
    expect(forcado.ajusteAplicado).toBe(true)
    expect(forcado.backtest).toBeNull()
    for (const m of forcado.ajustes.values()) expect(Math.abs(m - 1)).toBeLessThanOrEqual(PARAMETROS_TENDENCIA.tetoDoAjuste + 1e-9)
    expect(auto.ajusteAplicado).toBe(auto.backtest!.validado)
  })

  it('a soma prevista dos assuntos de uma matéria respeita o total da matéria no quadro de provas', () => {
    const { e, id } = plano(SERIE())
    const com = aplicarCriterioDasProvas({ ...e, criterioProvas: { ...criterio, tendencia: 'ligado' } }, { ...criterio, tendencia: 'ligado' }, HOJE)
    const m = mapaDoEstado(com, HOJE).materias.find((x) => x.topicos.some((t) => t.texto === 'Alfa'))!
    const soma = m.topicos.reduce((s, t) => s + (t.esperado ?? 0), 0)
    expect(m.questoes).not.toBeNull()
    expect(soma).toBeCloseTo(m.questoes!, 6)
    expect(m.topicos.reduce((s, t) => s + (t.previstas ?? 0), 0)).toBe(m.questoes)
    void id
  })
})

describe('provas sem peso extra de tamanho: mesma incidência de antes quando os totais são iguais', () => {
  it('com a recência desligada é a soma das contagens; ligada, provas de totais iguais só ganham o peso de idade', () => {
    const provas = PROVAS_AB()
    const soma = incidenciaDasProvas(provas, criterioPadrao(), HOJE)
    expect(soma.porItem.get(1)).toBe(11)
    const rec = incidenciaDasProvas(provas, criterioComTendencia(), HOJE)
    expect(rec.porItem.get(2)!).toBeGreaterThan(rec.porItem.get(1)!)
  })

  it('provas de tamanhos diferentes pesam por taxa, não por contagem bruta (recência ligada)', () => {
    const provas = [prova('g', '2026-06-01', 100, { 1: 10 }), prova('p', '2026-06-01', 20, { 1: 2 })]
    const r = incidenciaDasProvas(provas, { ...criterioComTendencia(), meiaVidaAnos: 1000 }, HOJE)
    // as duas têm 10%; a de 20 questões é reescalada para o total médio (60): 6 + 6 = 12, não 12 por acaso de contagem bruta
    expect(r.porItem.get(1)!).toBeCloseTo(12, 1)
    expect(incidenciaDasProvas(provas, criterioPadrao(), HOJE).porItem.get(1)).toBe(12)
  })
})

describe('teste 20: da prova nova à recomendação do Hoje, sem reconectar nada à mão', () => {
  const log = (id: string, topico: string, resolvidas: number, acertos: number, data = '2026-12-20') => ({ id: `l-${topico}-${data}`, data, materiaId: id, topico, resolvidas, acertos, obs: '' })

  it('assunto que sobe passa à frente, a recomendação e a explicação mudam com a prova nova, e o estudo recalcula', () => {
    const { e: base, id } = plano(PROVAS_AB())
    // mesmo domínio em Alfa e Beta (20 questões, 50% de acerto): só a previsão separa os dois; Gama e Delta já estão dominados
    let e: EstadoApp = {
      ...base,
      log: [log(id, 'Alfa', 20, 10), log(id, 'Beta', 20, 10), log(id, 'Gama', 60, 58), log(id, 'Delta', 60, 58)],
      equivalencias: Object.fromEntries(['alfa', 'beta', 'gama', 'delta'].map((t, k) => [`${id}|${t}`, { n: k + 1, item: t, origem: 'manual' as const }])),
    }
    e = aplicarCriterioDasProvas(e, criterioEfetivo(undefined, e.provasAnteriores!, '', HOJE).criterio, HOJE)
    const ordem = (x: EstadoApp) => {
      const d = assuntosDoEstado(x, HOJE).get(id)!
      const por = (n: number) => d.assuntos.find((a) => a.n === n)!
      return { d, alfa: por(1), beta: por(2) }
    }
    const antes = ordem(e)
    expect(antes.beta.ganho).toBeGreaterThan(antes.alfa.ganho)
    expect(antes.beta.porHora).toBeGreaterThan(antes.alfa.porHora)
    expect(rotuloDoAssunto(antes.beta).join(' ')).toMatch(/Tendência em alta/)

    // duas provas novas e recentes em que Alfa volta a subir e Beta cai
    const f = { ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', total: 50 }
    for (const [data, texto] of [['2026-11-01', 'Alfa (12)\nBeta (1)\nGama (10)'], ['2026-12-01', 'Alfa (13)\nBeta (0)\nGama (10)']] as const) {
      const previa = previaDaProva(e, { ...f, data, concurso: `TRT 4 ${data}` }, texto, 'colada')
      e = incorporarProva(e, provaDaPrevia(e, previa, {}, HOJE)!, { hoje: HOJE, agora: '2026-12-28T12:00:00.000Z' }).estado
    }
    const depois = ordem(e)
    expect(depois.alfa.tendencia!.estado).not.toBe(antes.alfa.tendencia!.estado)
    expect(depois.alfa.incidencia.esperado!).toBeGreaterThan(antes.alfa.incidencia.esperado!)
    expect(depois.alfa.porHora).toBeGreaterThan(antes.alfa.porHora)
    expect(depois.alfa.porHora).toBeGreaterThan(depois.beta.porHora)
    expect(assuntoSugerido(depois.d)?.n).toBe(1)
    expect(rotuloDoAssunto(depois.alfa).join(' ')).not.toBe(rotuloDoAssunto(antes.alfa).join(' '))

    // estudou e reavaliou Alfa (inéditas com acerto alto): o domínio sobe e a recomendação passa a outro assunto
    const estudado: EstadoApp = { ...e, log: [...e.log, log(id, 'Alfa', 40, 38, '2026-12-27')] }
    const apos = ordem(estudado)
    expect(apos.alfa.dominio.estimado).toBeGreaterThan(depois.alfa.dominio.estimado)
    expect(apos.alfa.ganho).toBeLessThan(depois.alfa.ganho)
    expect(assuntoSugerido(apos.d)?.n).not.toBe(1)
    // as provas e o histórico de questões continuam todos lá
    expect(estudado.provasAnteriores!.length).toBe(6)
    expect(estudado.log.length).toBe(e.log.length + 1)
  })
})

describe('cobertura parcial não vira queda', () => {
  // antigas completas (60 de 60 classificadas); recentes com 30 de 60 classificadas, mesma proporção entre os assuntos
  const completa = (id: string, data: string) => prova(id, data, 60, { 1: 12, 2: 6, 3: 42 })
  const parcial = (id: string, data: string) => prova(id, data, 60, { 1: 6, 2: 3, 3: 21 }, { semClassificacao: { ignoradas: 30, foraEscopo: 0, ambiguas: 0 } })
  const provas = [completa('o1', '2022-03-01'), completa('o2', '2022-09-01'), parcial('r1', '2026-03-01'), parcial('r2', '2026-09-01')]

  it('nenhum assunto aparece em queda ou alta; a confiança cai pela cobertura', () => {
    const { e } = plano(provas)
    const t = tendenciaDoPlano(e, HOJE)
    for (const n of [1, 2, 3]) expect(t.porItem.get(n)!.estado).toBe('estavel')
    expect(t.porItem.get(1)!.recente!).toBeCloseTo(t.porItem.get(1)!.anterior!, 6)
    expect(t.porItem.get(1)!.confianca).toBe('baixa')
  })

  it('a previsão e o backtest usam o mesmo denominador (sem a prova parcial puxar a taxa para baixo)', () => {
    const { e } = plano(provas)
    const t = tendenciaDoPlano(e, HOJE)
    expect(t.porItem.get(1)!.ponderada!).toBeCloseTo(0.2, 6)
    const com = aplicarCriterioDasProvas(e, criterioComTendencia(), HOJE)
    const inc = new Map(com.editalItens.map((i) => [i.n, i.incid ?? 0]))
    expect(inc.get(1)! / inc.get(3)!).toBeCloseTo(12 / 42, 3)
    expect(incidenciaPrevista(provas, criterioComTendencia(), HOJE).ajustes.size).toBe(0)
  })

  it('questão fora do edital conta no denominador; sem classificação não conta', () => {
    const fora = prova('f', '2026-03-01', 60, { 1: 6, 2: 3, 3: 21 }, { semClassificacao: { ignoradas: 0, foraEscopo: 30, ambiguas: 0 } })
    const { e } = plano([completa('o1', '2022-03-01'), completa('o2', '2022-09-01'), fora, { ...fora, id: 'g', data: '2026-09-01' }])
    expect(tendenciaDoPlano(e, HOJE).porItem.get(1)!.estado).toBe('queda')
  })
})

// ---------------------------------------------------------------- auditoria pós-correções (28/12), etapa 2, item 2
describe('pós-correções etapa 2: peso por banca, cargo e órgão; recência contada uma vez; diversidade', () => {
  const sp = (id: string, data: string, total: number, a: number): ProvaDaSerie => ({ id, rotulo: id, data, datada: true, ano: data.slice(0, 4), banca: 'FCC', total, cobertura: 1, contagens: { 1: a }, semelhanca: 1 })
  const opc = { ref: HOJE, meiaVidaAnos: 2, recencia: true, ajuste: false }
  it('banca, cargo e órgão parecidos pesam mais; sem o dado a semelhança é neutra, não zero', () => {
    const c = { ...criterioPadrao('FCC'), semelhanca: true, alvo: { banca: 'FCC', cargo: 'Analista TI', orgao: 'TRT' } }
    const igual = pesoDaProva(prova('i', '2026-01-01', 50, {}, { banca: 'FCC', cargo: 'Analista TI', orgao: 'TRT' }), c, HOJE)
    const outraBanca = pesoDaProva(prova('b', '2026-01-01', 50, {}, { banca: 'Cebraspe', cargo: 'Analista TI', orgao: 'TRT' }), c, HOJE)
    const nada = pesoDaProva(prova('n', '2026-01-01', 50, {}, { banca: 'Cebraspe', cargo: 'Médico', orgao: 'Outro' }), c, HOJE)
    const semOrgao = pesoDaProva(prova('s', '2026-01-01', 50, {}, { banca: 'FCC', cargo: 'Analista TI', orgao: '' }), c, HOJE)
    expect(igual.semelhanca).toBe(1)
    expect(outraBanca.semelhanca).toBeLessThan(igual.semelhanca)
    // Cargo incompatível (Médico × Analista TI): mesma regra do motor por matéria (peso 0 e a prova fica de fora), em vez do piso 0,25 antigo.
    expect(nada.semelhanca).toBe(0)
    expect(nada.incompativel).toBe(true)
    // Órgão desconhecido: o motor por matéria não presume que seja o mesmo (0,6, conservador) e a incidência por assunto passou a usar a mesma regra.
    expect(semOrgao.semelhanca).toBeCloseTo(0.6, 9)
    expect(semOrgao.semelhanca).toBeGreaterThan(nada.semelhanca)
    expect(outraBanca.semelhanca).toBeGreaterThan(nada.semelhanca)
  })

  it('a banca do alvo puxa a incidência para as provas dela; as outras ainda contam, com menos peso', () => {
    // A: FCC cobra pouco (1/50), Cebraspe cobra muito (10/50), mesmas datas
    const provas = [
      prova('f1', '2026-03-01', 50, { 1: 1 }, { banca: 'FCC' }),
      prova('f2', '2026-06-01', 50, { 1: 1 }, { banca: 'FCC' }),
      prova('c1', '2026-03-02', 50, { 1: 10 }, { banca: 'Cebraspe' }),
      prova('c2', '2026-06-02', 50, { 1: 10 }, { banca: 'Cebraspe' }),
    ]
    const sem = incidenciaPrevista(provas, { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 2 }, HOJE).porItem.get(1)!
    const com = incidenciaPrevista(provas, { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 2, semelhanca: true, alvo: { banca: 'FCC', cargo: '', orgao: '' } }, HOJE).porItem.get(1)!
    expect(com).toBeLessThan(sem)
    expect(com).toBeGreaterThan(2) // as provas da outra banca não foram jogadas fora
  })

  it('a recência entra uma vez só: com o ajuste desligado a previsão é a taxa ponderada; ligado, fica dentro do teto', () => {
    const { e } = plano(PROVAS_AB())
    for (const modo of ['desligado', 'ligado'] as const) {
      const t = tendenciaDoPlano({ ...e, criterioProvas: { ...criterioComTendencia(), tendencia: modo, origem: 'usuario' } }, HOJE)
      for (const x of t.porItem.values()) {
        if (x.previsao === null || x.ponderada === null || x.ponderada === 0) continue
        const razao = x.previsao / x.ponderada
        if (modo === 'desligado') expect(razao).toBeCloseTo(1, 9)
        else expect(razao).toBeLessThanOrEqual(1 + PARAMETROS_TENDENCIA.tetoDoAjuste + 1e-9)
      }
    }
  })

  it('três provas não são garantia: todas do mesmo ano dão tendência inconclusiva; três anos distintos dão confiança maior', () => {
    const mesmoAno = [sp('a', '2026-01-10', 50, 5), sp('b', '2026-02-10', 50, 5), sp('c', '2026-03-10', 50, 0)]
    const x = calcularTendencias(mesmoAno, [1], opc).get(1)!
    expect(x.estado).toBe('inconclusiva')
    const variosAnos = [sp('a', '2021-01-10', 50, 5), sp('b', '2022-02-10', 50, 5), sp('c', '2022-09-10', 50, 5), sp('d', '2026-01-10', 50, 0), sp('e', '2026-05-10', 50, 0), sp('f', '2026-09-10', 50, 0)]
    const y = calcularTendencias(variosAnos, [1], opc).get(1)!
    expect(y.confianca).toBe('alta')
    expect(y.estado).toBe('queda')
  })

  it('a fixture é isolada: nada do estado é lido de fora e o estado de teste não aponta para nenhuma conta', () => {
    const { e } = plano(PROVAS_AB())
    expect(e.provasAnteriores!.every((p) => /^(o|r)\d$/.test(p.id))).toBe(true)
    expect(JSON.stringify(e)).not.toMatch(/supabase\.co/)
  })
})
