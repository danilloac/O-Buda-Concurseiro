import { describe, expect, it } from 'vitest'
import { AGORA, HOJE, plano } from './concursos.test.helpers'
import { assuntosDoPlano } from './dominioAssunto'
import { backtestDpq, calcularDpq, type EntradaDpq, type ProvaDpq } from './dpq'
import { parametrosDoCriterio } from './dpqProvas'
import { prioridadesDasMaterias, pesosNaProva } from './dominioMateria'
import { analiseDaIncidencia, comIncidenciaVigente } from './incidencia'
import { aplicarCriterioDasProvas } from './importacao'
import { linhasDoGiro } from './giro'
import { mapaDePontos, mapaDoEstado } from './mapaPontos'
import { repartir } from './importacao'
import { calcularNota, estruturaDaProva } from './notaSimulada'
import { criterioPadrao, incidenciaDasProvas, pesoDaProva, type ProvaAnterior } from './provasAnteriores'
import { recenciaDpq, similaridadeDpq } from './dpq'
import { definirQuestoesDaMateria, definirRegrasDoConcurso, estadoDoConcurso, notaDoConcurso, quadroResolvido } from './quadroConcurso'
import type { EstadoApp } from './tipos'

// Regressão da SEGUNDA auditoria independente (29/12/2026). Dados fictícios: nenhum backup real entra no repositório.

const GERAIS = 'Conhecimentos Gerais'
const ESPEC = 'Conhecimentos Específicos'
const regrasTotais = (e: EstadoApp, g: number, c: number) =>
  definirRegrasDoConcurso(e, 'TRT 4', { blocos: { [GERAIS]: { questoes: g, peso: 1, minimo: null }, [ESPEC]: { questoes: c, peso: 2, minimo: null } } }, true, 'totais', AGORA)

const ficha = (id: string, data: string, contagens: Record<number, number>, extra: Partial<ProvaAnterior> = {}): ProvaAnterior => ({
  id,
  concurso: `P ${id}`,
  orgao: 'TRT 4',
  cargo: 'Analista Judiciário TI',
  banca: 'FCC',
  data,
  total: Object.values(contagens).reduce((s, v) => s + v, 0),
  anuladas: 0,
  fonte: 't',
  contagens,
  hash: `h-${id}`,
  ...extra,
})
/** Itens: port 1-4, mat 5-6, dir 7-9, ti 10-15. */
const provas3 = (): ProvaAnterior[] => [
  ficha('a', '2026-06-01', { 1: 8, 2: 5, 3: 4, 4: 2, 5: 1, 7: 12, 8: 8, 10: 10, 11: 10 }),
  ficha('b', '2025-06-01', { 1: 9, 2: 5, 3: 4, 4: 2, 7: 12, 8: 8, 10: 10, 11: 10 }),
  ficha('c', '2024-06-01', { 1: 10, 2: 5, 3: 3, 4: 2, 7: 13, 8: 7, 10: 10, 11: 10 }),
]
const comProvas = (): EstadoApp => ({ ...regrasTotais(plano(), 20, 40), provasAnteriores: provas3() })
/** Gerais 14 + 10 = 24 contra total 20 (conflito); Específicos 20 + 20 = 40 (fecha). Números TRAVADOS pela pessoa. */
const comConflitoSoEmGerais = (): EstadoApp => {
  let e = comProvas()
  for (const [id, q] of [['port', 14], ['mat', 10], ['dir', 20], ['ti', 20]] as const) e = definirQuestoesDaMateria(e, 'TRT 4', id, q, 'manual', AGORA)
  return e
}
/** Sem nenhum total (plano e concurso) e sem número por matéria: tudo desconhecido. */
const semTotais = (): EstadoApp => {
  const e = comProvas()
  return {
    ...e,
    materias: e.materias.map((m) => ({ ...m, questoesProva: null })),
    notaSimulada: { ...e.notaSimulada!, blocos: {} },
    quadros: { 'TRT 4': { ...e.quadros!['TRT 4'], materias: {}, regras: { ...e.quadros!['TRT 4'].regras!, blocos: {} } } },
  }
}

describe('P0.1: o conflito chega ao Mapa de Pontos e a todos os consumidores', () => {
  it('o bloco em conflito não recebe pontos; o bloco que fecha continua válido; nada vira zero medido', () => {
    const st = estadoDoConcurso(comConflitoSoEmGerais(), 'TRT 4', HOJE)
    const mapa = mapaDoEstado(st, HOJE)
    const gerais = mapa.materias.filter((m) => m.bloco.startsWith('Ger'))
    const espec = mapa.materias.filter((m) => m.bloco.startsWith('Esp'))
    expect(gerais.length).toBe(2)
    for (const m of gerais) {
      expect(m.indisponivel).toBe('conflito')
      expect(m.questoes).toBeNull()
      expect(m.pontos).toBe(0)
      expect(m.parte).toBe(0)
      expect(m.dinheiro).toBe(false)
      expect(m.topicos.every((t) => t.previstas === null && t.esperado === null && t.partePontos === 0)).toBe(true)
    }
    expect(espec.every((m) => m.indisponivel === null && m.questoes !== null && m.pontos > 0)).toBe(true)
    expect(mapa.conflitos.length).toBeGreaterThan(0)
    expect(mapa.quadroCompleto).toBe(false)
    // o recorte válido soma 100% entre as matérias válidas e o total de pontos só tem o que é válido
    expect(espec.reduce((s, m) => s + m.parte, 0)).toBeCloseTo(1, 9)
    expect(mapa.totalQuestoes).toBe(40)
  })
  it('a nota, o peso na prova e o ganho por hora concordam com o mapa: tudo indisponível no bloco em conflito', () => {
    const e = comConflitoSoEmGerais()
    const st = estadoDoConcurso(e, 'TRT 4', HOJE)
    expect(notaDoConcurso(e, 'TRT 4', HOJE).leitura).toBe('conflito')
    expect(notaDoConcurso(e, 'TRT 4', HOJE).res.nota).toBeNull()
    const pesos = pesosNaProva(st, HOJE)
    expect(pesos.get('port')!.indisponivel).toBe('conflito')
    expect(pesos.get('ti')!.indisponivel).toBeNull()
    const pr = prioridadesDasMaterias(st, linhasDoGiro(st), HOJE)
    expect(pr.get('port')!.retornoIndisponivel).toBe(true)
    expect(pr.get('mat')!.retornoIndisponivel).toBe(true)
    expect(pr.get('ti')!.retornoIndisponivel).toBeFalsy()
  })
  it('conflito real nos dois blocos: nenhum ponto no mapa, nenhuma nota, e o registro de estudo continua (o log não muda)', () => {
    let e = comProvas()
    for (const [id, q] of [['port', 14], ['mat', 10], ['dir', 30], ['ti', 25]] as const) e = definirQuestoesDaMateria(e, 'TRT 4', id, q, 'manual', AGORA)
    const mapa = mapaDoEstado(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE)
    expect(mapa.totalPontos).toBe(0)
    expect(mapa.materias.every((m) => m.indisponivel === 'conflito' && m.pontos === 0)).toBe(true)
    expect(mapa.materiasDinheiro).toBe(0)
    expect(estadoDoConcurso(e, 'TRT 4', HOJE).log).toEqual(e.log)
  })
})

describe('P0.1 (matriz de assuntos): o assunto de matéria sem número confiável não exibe questões nem pontos por hora', () => {
  const log = [['port', 'Sintaxe'], ['port', 'Ortografia'], ['ti', 'Redes'], ['ti', 'Java']].flatMap(([m, t], k) => [0, 1].map((d) => ({ id: `l${k}${d}`, data: `2026-12-2${d}`, materiaId: m, topico: t, resolvidas: 10, acertos: 4, obs: '' })))
  it('em conflito: esperado null, ganho 0, motivo declarado; o bloco válido segue com pontos por hora', () => {
    const e = { ...comConflitoSoEmGerais(), log }
    const m = assuntosDoPlano(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE)
    const port = m.get('port')!.assuntos
    expect(port.length).toBeGreaterThan(0)
    for (const a of port) {
      expect(a.indisponivel).toBe('conflito')
      expect(a.incidencia.esperado).toBeNull()
      expect(a.ganho).toBe(0)
      expect(a.porHora).toBe(0)
    }
    const ti = m.get('ti')!.assuntos
    expect(ti.every((a) => a.indisponivel === undefined)).toBe(true)
    expect(ti.some((a) => a.ganho > 0 && a.incidencia.esperado !== null)).toBe(true)
  })
  it('sem total: esperado null (nunca "0,0 questões"), ganho 0, motivo sem-total', () => {
    const e = { ...semTotais(), log }
    const port = assuntosDoPlano(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE).get('port')!.assuntos
    expect(port.every((a) => a.indisponivel === 'sem-total' && a.incidencia.esperado === null && a.ganho === 0)).toBe(true)
  })
})

describe('P0.2: desconhecido nunca vira zero; o mapa não declara quadro completo sem total', () => {
  it('sem totais nem números: matéria sem número (null), mapa incompleto, nenhum zero inventado', () => {
    const e = semTotais()
    const mapa = mapaDoEstado(e, HOJE)
    expect(mapa.quadroCompleto).toBe(false)
    expect(mapa.semNumero).toBe(4)
    expect(mapa.materias.every((m) => m.questoes === null && m.indisponivel === 'sem-total' && m.pontos === 0)).toBe(true)
    expect(mapa.totalPontos).toBe(0)
    expect(mapa.materias.flatMap((m) => m.topicos).every((t) => t.previstas === null && t.esperado === null)).toBe(true)
  })
  it('por concurso sem total do bloco: o quadro marca desconhecido e o estado do concurso entrega null, não 0', () => {
    const e = semTotais()
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    expect(q.blocos.every((b) => b.total === null)).toBe(true)
    const st = estadoDoConcurso(e, 'TRT 4', HOJE)
    expect(st.materias.every((m) => m.questoesProva === null)).toBe(true)
    expect(estruturaDaProva(st, HOJE).questoes).toBe(0)
    expect(calcularNota(st, HOJE).conclusiva).toBe(false)
  })
  it('a participação relativa provisória continua disponível para guiar a exploração, sem virar questão', () => {
    const q = quadroResolvido(semTotais(), 'TRT 4', HOJE)
    const linhas = q.blocos.flatMap((b) => b.materias)
    expect(linhas.some((m) => m.participacao != null && m.participacao > 0)).toBe(true)
    expect(linhas.every((m) => m.esperado == null)).toBe(true)
  })
})

describe('P0.3: o assistente de importação não fabrica pontos pelos itens do edital', () => {
  const itens = [
    { texto: 'X', nivel: 1, incid: 0, relev: null },
    { texto: 'Y', nivel: 1, incid: 0, relev: null },
  ]
  it('matéria com dois itens e sem número de questões: pontos indisponíveis, itens só como peso de agenda', () => {
    const m = mapaDePontos([{ nome: 'A', bloco: 'G', questoes: null, peso: 1, itens }])
    expect(m.totalPontos).toBe(0)
    expect(m.quadroCompleto).toBe(false)
    expect(m.materias[0].questoes).toBeNull()
    expect(m.materias[0].indisponivel).toBe('sem-total')
    expect(m.materias[0].itens).toBe(2)
    expect(m.materias[0].dinheiro).toBe(false)
    expect(m.materiasDinheiro).toBe(0)
  })
  it('com o número informado, os pontos são questões × peso (e só isso)', () => {
    const m = mapaDePontos([{ nome: 'A', bloco: 'G', questoes: 5, peso: 2, itens }])
    expect(m.totalPontos).toBe(10)
    expect(m.quadroCompleto).toBe(true)
  })
})

describe('P0.3 (assistente): ao repartir o total oficial de um bloco, o nº de itens do edital não pesa', () => {
  const itensDe = (n: number) => Array.from({ length: n }, (_, k) => ({ texto: `i${k}`, nivel: 1, incid: 0, relev: null }))
  it('sem incidência nem relevância: partes iguais, mesmo com 2 e 20 itens', () => {
    const ms = [
      { nome: 'A', bloco: 'G', questoes: null, peso: 1, itens: itensDe(2) },
      { nome: 'B', bloco: 'G', questoes: null, peso: 1, itens: itensDe(20) },
    ]
    const r = repartir(ms, ['A', 'B'], 10, 1)
    expect(r.map((m) => m.questoes)).toEqual([5, 5])
  })
  it('com incidência medida, ela continua mandando', () => {
    const ms = [
      { nome: 'A', bloco: 'G', questoes: null, peso: 1, itens: [{ texto: 'x', nivel: 1, incid: 6, relev: null }] },
      { nome: 'B', bloco: 'G', questoes: null, peso: 1, itens: [{ texto: 'y', nivel: 1, incid: 2, relev: null }] },
    ]
    expect(repartir(ms, ['A', 'B'], 8, 1).map((m) => m.questoes)).toEqual([6, 2])
  })
})

describe('P1.4: uma data de referência só, em todas as funções', () => {
  const aberto = (): EstadoApp => {
    const e = comProvas()
    return {
      ...e,
      materias: e.materias.map((m) => ({ ...m, questoesProva: null })),
      quadros: undefined,
      notaSimulada: { ...e.notaSimulada!, blocos: { [GERAIS]: { questoes: 20, peso: 1, minimo: null }, [ESPEC]: { questoes: 40, peso: 2, minimo: null } } },
    }
  }
  const questoesDaNota = (e: EstadoApp, data: string) => {
    const n = calcularNota(e, data)
    return Object.fromEntries(n.blocos.flatMap((b) => b.linhas).map((l) => [l.materia.id, l.questoes]))
  }
  it('nota, estrutura e mapa dão as mesmas quantidades na mesma data; nenhuma prova posterior altera a previsão histórica', () => {
    const e = aberto()
    for (const data of ['2022-01-01', '2025-01-01', '2026-12-28']) {
      const est = estruturaDaProva(e, data)
      const nota = questoesDaNota(e, data)
      for (const [id, x] of est.materias) expect(nota[id]).toBeCloseTo(x.questoes, 9)
      const mapa = mapaDoEstado(e, data)
      expect(mapa.totalQuestoes).toBeCloseTo(est.questoes, 9)
    }
    // antes de qualquer prova existir (2022): divisão neutra, igual para as quatro matérias do bloco
    const antes = estruturaDaProva(e, '2022-01-01')
    expect(antes.materias.get('port')!.questoes).toBeCloseTo(10, 9)
    expect(antes.materias.get('mat')!.questoes).toBeCloseTo(10, 9)
    // com as três provas já conhecidas a previsão é outra
    expect(estruturaDaProva(e, '2026-12-28').materias.get('port')!.questoes).not.toBeCloseTo(10, 3)
  })
})

describe('P1.5: recência e semelhança desligadas valem peso 1 no motor, e as opções ligadas mudam o resultado', () => {
  const usadas = (e: EstadoApp) => quadroResolvido(e, 'TRT 4', HOJE).blocos[0].dpq!.provas.filter((p) => p.usada)
  it('recência desligada: todos os pesos de recência são 1; ligada: provas antigas pesam menos', () => {
    const base = comProvas()
    const desligada = usadas({ ...base, criterioProvas: { ...criterioPadrao('FCC'), recencia: false } })
    expect(desligada.length).toBe(3)
    expect(desligada.every((p) => p.recencia === 1)).toBe(true)
    const ligada = usadas({ ...base, criterioProvas: { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 2 } })
    expect(ligada[0].recencia).toBeGreaterThan(ligada[2].recencia)
    expect(ligada.every((p) => p.recencia < 1 && p.recencia > 0)).toBe(true)
  })
  it('a meia-vida escolhida muda o peso (maior meia-vida = prova antiga pesa mais)', () => {
    const base = comProvas()
    const curta = usadas({ ...base, criterioProvas: { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 1 } })
    const longa = usadas({ ...base, criterioProvas: { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 8 } })
    expect(longa[2].recencia).toBeGreaterThan(curta[2].recencia)
  })
  it('semelhança desligada: peso 1 para provas de outra banca, ligada: pesam menos', () => {
    const outra = ficha('o', '2025-01-01', { 1: 9, 2: 5, 3: 4, 4: 2, 7: 12, 8: 8, 10: 10, 11: 10 }, { banca: 'Cebraspe', orgao: 'TJ XX', cargo: 'Analista' })
    const base: EstadoApp = { ...comProvas(), provasAnteriores: [...provas3(), outra] }
    const sem = usadas({ ...base, criterioProvas: { ...criterioPadrao('FCC'), semelhanca: false } }).find((p) => p.id === 'o')!
    const com = usadas({ ...base, criterioProvas: { ...criterioPadrao('FCC'), semelhanca: true } }).find((p) => p.id === 'o')
    expect(sem.similaridade).toBe(1)
    if (com) expect(com.similaridade).toBeLessThan(1)
  })
  it('o critério chega ao motor como parâmetros explícitos; plano sem critério mantém o padrão', () => {
    expect(parametrosDoCriterio({ criterioProvas: { ...criterioPadrao('FCC'), recencia: true, semelhanca: true, meiaVidaAnos: 3 } })).toEqual({ usarRecencia: true, usarSemelhanca: true, meiaVidaAnos: 3 })
    expect(parametrosDoCriterio({})).toBeUndefined()
  })
})

// ---------------------------------------------------------------- backtest

const materiasBt = ['A', 'B', 'C', 'D'].map((id) => ({ id, nome: id }))
const alvoBt = { banca: 'FCC', orgao: 'TRT 8', cargo: 'Analista' }
const mk = (id: string, data: string, qs: number[]): ProvaDpq => ({
  id,
  rotulo: id,
  data,
  ...alvoBt,
  total: qs.reduce((s, x) => s + x, 0),
  classificadas: qs.reduce((s, x) => s + x, 0),
  foraEscopo: 0,
  porMateria: Object.fromEntries(materiasBt.map((m, i) => [m.id, qs[i]])),
})
const entrada = (provas: ProvaDpq[], hoje = '2030-01-01'): EntradaDpq => ({ alvo: alvoBt, hoje, total: 40, fixas: {}, livres: materiasBt, materias: materiasBt, provas, parametros: { forcaDoPrior: 0 } })

describe('P1.6: o modelo informado é o modelo aplicado', () => {
  it('quando a média simples vence retrospectivamente, ela é o campeão, mas o modelo aplicado segue sendo o ponderado e o texto diz isso', () => {
    // alternância: a prova mais recente aponta sempre para o lado oposto da próxima; a média simples erra menos que a ponderada
    const ps = Array.from({ length: 10 }, (_, k) => mk(`p${k}`, `${2020 + k}-06-01`, k % 2 ? [20, 4, 8, 8] : [4, 20, 8, 8]))
    const b = backtestDpq(entrada(ps))
    expect(b.provasTestadas).toBeGreaterThanOrEqual(3)
    expect(b.campeaoRetrospectivo).not.toBe(b.modeloAplicado)
    expect(b.modeloAplicado).toBe('ponderado')
    expect(b.escolhido).toBe(b.modeloAplicado)
    expect(b.tendenciaElegivel).toBe(false)
    expect(b.motivo).toContain('campeão retrospectivo, não o modelo aplicado')
    // a saída de produção usa exatamente esse modelo: sem tendência aplicada
    expect(calcularDpq(entrada(ps)).tendenciaAplicada).toBe(false)
  })
  it('o modelo aplicado pelo motor e o informado pela validação coincidem nas provas da série', () => {
    const ps = Array.from({ length: 10 }, (_, k) => mk(`p${k}`, `${2020 + k}-06-01`, [8 + k, 12 - k / 2, 10, 10 - k / 2].map(Math.round)))
    const s = calcularDpq(entrada(ps))
    expect(s.validacao).toBeDefined()
    expect(s.validacao!.modeloAplicado === 'ponderado-tendencia').toBe(s.tendenciaAplicada)
  })
})

describe('P1.7: tendência só liga quando melhora o erro', () => {
  it('erro zero contra erro zero (distribuição constante) não ativa a tendência', () => {
    const ps = Array.from({ length: 10 }, (_, k) => mk(`c${k}`, `${2017 + k}-01-01`, [10, 10, 10, 10]))
    const b = backtestDpq(entrada(ps))
    expect(b.modelos.every((m) => m.maeQuestoes === 0)).toBe(true)
    expect(b.tendenciaElegivel).toBe(false)
    expect(b.modeloAplicado).toBe('ponderado')
    expect(calcularDpq(entrada(ps)).tendenciaAplicada).toBe(false)
  })
  it('amostra insuficiente não ativa a tendência', () => {
    const ps = Array.from({ length: 4 }, (_, k) => mk(`s${k}`, `${2020 + k}-01-01`, [6 + k * 2, 14 - k * 2, 10, 10]))
    expect(backtestDpq(entrada(ps)).tendenciaElegivel).toBe(false)
  })
  it('crescimento genuíno que reduz o erro fora da amostra passa', () => {
    // A cresce 2 por ano e B cai 2 por ano, com variação suficiente para a reta ser estável
    const ps = Array.from({ length: 12 }, (_, k) => mk(`g${k}`, `${2014 + k}-01-01`, [2 + k * 2, 26 - k * 2, 6, 6]))
    const b = backtestDpq(entrada(ps))
    const pond = b.modelos.find((m) => m.nome === 'ponderado')!.maeQuestoes
    const tend = b.modelos.find((m) => m.nome === 'ponderado-tendencia')!.maeQuestoes
    expect(tend).toBeLessThan(pond)
    expect(b.tendenciaElegivel).toBe(true)
    expect(b.modeloAplicado).toBe('ponderado-tendencia')
  })
})

describe('P1.8: observada, ponderada e prevista: a tela explica por que 15 provas servem à observada e menos à previsão', () => {
  const parcial = ficha('parcial', '2025-12-01', { 1: 5, 2: 3, 10: 2 }, { total: 30 })
  it('prova parcial entra na incidência observada, fica fora da composição e o motivo é a cobertura real', () => {
    const e: EstadoApp = { ...comProvas(), provasAnteriores: [...provas3(), parcial] }
    const a = analiseDaIncidencia(e, HOJE)
    expect(a.escopo.provasNaConta).toBe(4)
    expect(a.escopo.provasNaPrevisao).toBe(3)
    expect(a.escopo.provasForaDaPrevisao).toHaveLength(1)
    expect(a.escopo.provasForaDaPrevisao[0].motivo).toContain('cobertura real')
    expect(a.escopo.explicacao).toContain('4 provas')
    expect(a.escopo.explicacao).toContain('3')
    // a parcial continua contando na observada (nada é descartado)
    expect(a.assuntos.get(1)!.observada).toBeGreaterThan(provas3().reduce((s, p) => s + (p.contagens[1] ?? 0), 0) - 1e-9)
    // e a composição por matéria do DPQ não a usa
    expect(quadroResolvido(e, 'TRT 4', HOJE).blocos[0].dpq!.provasCompletas).toBe(3)
  })
  it('a expectativa dos tópicos soma a da matéria (massa conservada) mesmo com prova parcial na incidência observada', () => {
    const e: EstadoApp = { ...comProvas(), provasAnteriores: [...provas3(), parcial] }
    const mapa = mapaDoEstado(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE)
    for (const m of mapa.materias) {
      if (m.questoes === null) continue
      const soma = m.topicos.reduce((s, t) => s + (t.esperado ?? 0), 0)
      expect(soma).toBeCloseTo(m.questoes, 6)
    }
  })
  it('sem prova de fora, a explicação diz que todas servem às duas leituras', () => {
    const a = analiseDaIncidencia(comProvas(), HOJE)
    expect(a.escopo.provasNaConta).toBe(a.escopo.provasNaPrevisao)
    expect(a.escopo.explicacao).toContain('servem')
  })
})

describe('consistência entre telas: a mesma estrutura alimenta nota, mapa, prioridade e quadro', () => {
  it('sem conflito: total de questões igual no quadro por concurso, na estrutura, na nota e no mapa', () => {
    const e = comProvas()
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    const st = estadoDoConcurso(e, 'TRT 4', HOJE)
    const total = q.blocos.reduce((s, b) => s + b.somaTudo, 0)
    expect(estruturaDaProva(st, HOJE).questoes).toBeCloseTo(total, 9)
    expect(calcularNota(st, HOJE).questoes).toBeCloseTo(total, 9)
    expect(mapaDoEstado(st, HOJE).totalQuestoes).toBeCloseTo(total, 6)
  })
})

describe('P1.8 (conciliação): matéria e assunto usam o mesmo peso de prova', () => {
  const alvo = { banca: 'FCC', orgao: 'TRT 4', cargo: 'Analista Judiciário TI' }
  const casos: [string, Partial<ProvaAnterior>][] = [
    ['igual', {}],
    ['outra banca', { banca: 'Cebraspe' }],
    ['outro órgão da mesma família', { orgao: 'TRT 15' }],
    ['outra instituição', { orgao: 'Prefeitura X' }],
    ['órgão desconhecido', { orgao: '' }],
    ['cargo parecido', { cargo: 'Analista Judiciário Área Administrativa' }],
    ['cargo incompatível', { cargo: 'Médico' }],
    ['sem data', { data: '' }],
    ['antiga', { data: '2016-01-01' }],
  ]
  for (const [nome, extra] of casos) {
    it(`${nome}: recência e semelhança da incidência por assunto = as do motor por matéria`, () => {
      const p = ficha('x', '2025-06-01', { 1: 5 }, extra)
      const c = { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 3, semelhanca: true, alvo }
      const peso = pesoDaProva(p, c, HOJE)
      expect(peso.recencia).toBeCloseTo(recenciaDpq(p.data, HOJE, 3).valor, 12)
      expect(peso.semelhanca).toBeCloseTo(similaridadeDpq(alvo, p).valor, 12)
      // cargo incompatível sai da conta nos dois lados, com o motivo dito
      const r = incidenciaDasProvas([p], c, HOJE)
      expect(r.fora.map((f) => f.motivo)).toEqual(nome === 'cargo incompatível' ? ['cargo incompatível'] : [])
    })
  }
  it('prova sem ficha (contagens antigas somadas) segue neutra nos dois critérios', () => {
    const p: ProvaAnterior = { ...ficha('legado', '', { 1: 5 }), semDados: true, concurso: '', orgao: '', cargo: '', banca: '' }
    const c = { ...criterioPadrao('FCC'), recencia: true, semelhanca: true, alvo }
    expect(pesoDaProva(p, c, HOJE).peso).toBe(1)
  })
})

describe('fonte canônica: a incidência vigente vem das provas, não de uma foto gravada', () => {
  const comRecencia = (e: EstadoApp): EstadoApp => ({ ...e, criterioProvas: { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 1, alvo: { banca: 'FCC', cargo: '', orgao: '' } } })
  /** A foto gravada nos itens, tirada numa data antiga (como acontece quando o tempo passa e ninguém pede o recálculo). */
  const comFotoAntiga = (): EstadoApp => aplicarCriterioDasProvas(comRecencia(comProvas()), comRecencia(comProvas()).criterioProvas!, '2024-07-01')
  const DEPOIS = '2026-12-29'
  const contadasDoMapa = (e: EstadoApp) => new Map(mapaDoEstado(e, DEPOIS).materias.flatMap((m) => m.topicos.map((t) => [`${m.nome}|${t.texto}`, t.contadas] as const)))

  it('passar o tempo muda a incidência de todas as telas sem ninguém pedir o recálculo, e as telas concordam', () => {
    const e = comFotoAntiga()
    const gravadaAntes = e.editalItens.map((i) => i.incid)
    // a foto está velha de verdade: a recência de 1 ano de meia-vida mudou muito desde 2024
    const viva = analiseDaIncidencia(e, DEPOIS)
    const peloMapa = contadasDoMapa(e)
    const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
    let comparados = 0
    for (const a of viva.assuntos.values()) {
      if (a.ponderada === null) continue
      expect(peloMapa.get(`${nomes.get(a.materiaId)}|${a.item}`)).toBeCloseTo(a.ponderada, 9)
      comparados++
    }
    expect(comparados).toBeGreaterThan(5)
    // e a assuntosDoPlano (matriz) lê o mesmo número
    for (const [, m] of assuntosDoPlano(e, DEPOIS)) for (const a of m.assuntos) {
      const v = viva.assuntos.get(a.n)!
      if (v.ponderada !== null) expect(a.incidencia.contadas).toBeCloseTo(v.ponderada, 9)
    }
    // sem nada gravado de novo: o estado persistido continua com a foto antiga (nada foi reescrito às escondidas)
    expect(e.editalItens.map((i) => i.incid)).toEqual(gravadaAntes)
    // e a foto realmente diverge da conta viva (sem isto o teste não provaria nada)
    const algumaDiverge = e.editalItens.some((i) => viva.assuntos.get(i.n)!.ponderada !== null && Math.abs((i.incid ?? 0) - (viva.assuntos.get(i.n)!.ponderada ?? 0)) > 0.05)
    expect(algumaDiverge).toBe(true)
  })

  it('aplicar o critério hoje não muda nenhum resultado: a foto nova e a conta viva dão o mesmo (idempotente)', () => {
    const e = comFotoAntiga()
    const regravado = aplicarCriterioDasProvas(e, e.criterioProvas!, DEPOIS)
    expect(contadasDoMapa(regravado)).toEqual(contadasDoMapa(e))
    expect(comIncidenciaVigente(regravado, DEPOIS).editalItens.map((i) => [i.n, i.incid])).toEqual(comIncidenciaVigente(e, DEPOIS).editalItens.map((i) => [i.n, i.incid]))
  })

  it('sem provas no plano, a incidência trazida pelo edital continua valendo (nenhum dado histórico se perde)', () => {
    const e = { ...comProvas(), provasAnteriores: [] as ProvaAnterior[] }
    const comEdital = { ...e, editalItens: e.editalItens.map((i, k) => ({ ...i, incid: k + 1 })) }
    expect(comIncidenciaVigente(comEdital, DEPOIS).editalItens.map((i) => i.incid)).toEqual(comEdital.editalItens.map((i) => i.incid))
  })

  it('desativar uma prova muda mapa, matriz e análise juntos', () => {
    const e = comProvas()
    const menos = { ...e, provasAnteriores: e.provasAnteriores!.map((p) => (p.id === 'a' ? { ...p, ativa: false } : p)) }
    const viva = analiseDaIncidencia(menos, DEPOIS)
    const nomes = new Map(menos.materias.map((m) => [m.id, m.nome]))
    for (const a of viva.assuntos.values()) if (a.ponderada !== null) expect(contadasDoMapa(menos).get(`${nomes.get(a.materiaId)}|${a.item}`)).toBeCloseTo(a.ponderada, 9)
    expect(contadasDoMapa(menos)).not.toEqual(contadasDoMapa(e))
  })
})
