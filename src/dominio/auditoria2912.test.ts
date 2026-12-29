import { describe, expect, it } from 'vitest'
import { materiaNova } from './config'
import { estadoInicial } from '../dados/inicial'
import { AGORA, HOJE, plano } from './concursos.test.helpers'
import { backtestDpq, calcularDpq, tendenciaDaSerie, type EntradaDpq, type ProvaDpq } from './dpq'
import { parametrosDoCriterio, provaParaDpq, provasParaReclassificar } from './dpqProvas'
import { prioridadesDasMaterias, rotuloDeGanho } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { mapaDoEstado, repartirInteiros } from './mapaPontos'
import { calcularNota, estruturaDaProva } from './notaSimulada'
import { criterioPadrao, filtroVazio, incidenciaDasProvas, motivoDeFora, type ProvaAnterior } from './provasAnteriores'
import { definirQuestoesDaMateria, definirRegrasDoConcurso, estadoDoConcurso, notaDoConcurso, quadroResolvido } from './quadroConcurso'
import type { EstadoApp, ItemEdital, Materia } from './tipos'

// Regressão da auditoria técnica independente de 29/12/2026. Todos os dados são fictícios: nenhum backup real entra no repositório.

const GERAIS = 'Conhecimentos Gerais'
const ESPEC = 'Conhecimentos Específicos'
const regrasTotais = (e: EstadoApp, g: number, c: number) =>
  definirRegrasDoConcurso(e, 'TRT 4', { blocos: { [GERAIS]: { questoes: g, peso: 1, minimo: null }, [ESPEC]: { questoes: c, peso: 2, minimo: null } } }, true, 'totais', AGORA)
const comFixas = (origem: 'oficial' | 'estimado' | 'manual') => {
  let e = regrasTotais(plano(), 20, 40)
  // Gerais 14 + 10 = 24 (total 20) e Específicos 20 + 25 = 45 (total 40): o caso do TRT 8 da auditoria, com números fictícios
  for (const [id, q] of [['port', 14], ['mat', 10], ['dir', 20], ['ti', 25]] as const) e = definirQuestoesDaMateria(e, 'TRT 4', id, q, origem, AGORA)
  return e
}

describe('achado A: conflito do quadro bloqueia nota, ganho e ranking', () => {
  it('fixas oficiais que passam do total: duas mensagens claras, nota indisponível, retorno indisponível', () => {
    const e = comFixas('oficial')
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    expect(q.conflitos).toHaveLength(2)
    expect(q.conflitos.join(' ')).toMatch(/24/)
    expect(q.conflitos.join(' ')).toMatch(/45/)
    const n = notaDoConcurso(e, 'TRT 4', HOJE)
    expect(n.leitura).toBe('conflito')
    expect(n.res.nota).toBeNull()
    expect(n.res.notaPior).toBeNull()
    expect(n.res.notaTeto).toBeNull()
    expect(n.res.pontos).toBeNull()
    expect(n.res.conflitos.length).toBeGreaterThan(0)
    const pr = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE)
    for (const id of ['port', 'mat', 'dir', 'ti']) {
      expect(pr.get(id)!.retornoIndisponivel).toBe(true)
      expect(pr.get(id)!.ganho).toBe(0)
      expect(pr.get(id)!.porHora).toBe(0)
      expect(rotuloDeGanho(pr.get(id)!)[0]).toMatch(/indisponível/)
    }
  })

  it('o conflito do plano inteiro também não vira nota por redistribuição proporcional', () => {
    const materias: Materia[] = [
      { ...materiaNova('a', 'a', true, 3), questoesProva: 12 },
      { ...materiaNova('b', 'b', true, 3), questoesProva: 23 },
    ]
    const e = { ...estadoInicial(), materias, editalItens: [], log: [], notaSimulada: { formula: 'blocos' as const, anulaErrada: false, notaMinima: 6, cota: null, acertoDe: 'tudo' as const, blocos: { [ESPEC]: { questoes: 20, peso: null, minimo: null } } } }
    const r = calcularNota(e, HOJE)
    expect(r.nota).toBeNull()
    expect(r.conflitos[0]).toMatch(/35/)
  })

  it('estimativas antigas (origem "estimado") são soltas: o motor recalcula, fecha o total e nada é apagado', () => {
    const e = comFixas('estimado')
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    expect(q.conflitos).toHaveLength(0)
    expect(q.blocos.find((b) => b.nome === GERAIS)!.somaTudo).toBe(20)
    expect(q.blocos.find((b) => b.nome === ESPEC)!.somaTudo).toBe(40)
    const soltas = q.blocos.flatMap((b) => b.materias).filter((m) => m.estimativaAnterior !== undefined)
    expect(soltas.map((m) => m.estimativaAnterior).sort()).toEqual([10, 14, 20, 25])
    expect(q.pendencias.map((p) => p.texto).join(' ')).toMatch(/números antigos/)
    // o número antigo continua guardado no quadro (reversível), e a nota deixa de estar em conflito
    expect(e.quadros!['TRT 4'].materias.port).toEqual({ questoes: 14, origem: 'estimado' })
    expect(notaDoConcurso(e, 'TRT 4', HOJE).leitura).not.toBe('conflito')
  })

  it('ajuste manual TRAVADO congela e, se não fecha, aparece como conflito (não é recalculado em silêncio)', () => {
    const q = quadroResolvido(comFixas('manual'), 'TRT 4', HOJE)
    expect(q.conflitos).toHaveLength(2)
  })

  it('corrigido o quadro, o conflito some sem perder o histórico do quadro', () => {
    let e = comFixas('oficial')
    const historicoAntes = e.quadros!['TRT 4'].historico.length
    e = definirQuestoesDaMateria(e, 'TRT 4', 'port', 12, 'oficial', AGORA)
    e = definirQuestoesDaMateria(e, 'TRT 4', 'mat', 8, 'oficial', AGORA)
    e = definirQuestoesDaMateria(e, 'TRT 4', 'dir', 15, 'oficial', AGORA)
    e = definirQuestoesDaMateria(e, 'TRT 4', 'ti', 25, 'oficial', AGORA)
    expect(quadroResolvido(e, 'TRT 4', HOJE).conflitos).toHaveLength(0)
    expect(notaDoConcurso(e, 'TRT 4', HOJE).res.nota).not.toBeNull()
    expect(e.quadros!['TRT 4'].historico.length).toBeGreaterThan(historicoAntes)
  })
})

// ---------------------------------------------------------------- B: cobertura real

const pd = (id: string, data: string, porMateria: Record<string, number>, extra: Partial<ProvaDpq> = {}): ProvaDpq => {
  const classificadas = Object.values(porMateria).reduce((s, v) => s + v, 0)
  return { id, rotulo: id, data, banca: 'FCC', orgao: 'TRT 8', cargo: 'Analista Judiciário TI', total: classificadas, porMateria, classificadas, foraEscopo: 0, ...extra }
}
const materiasDpq = ['dev', 'redes', 'banco', 'seg'].map((id) => ({ id, nome: id }))
const entrada = (provas: ProvaDpq[], extra: Partial<EntradaDpq> = {}): EntradaDpq => ({
  alvo: { banca: 'FCC', orgao: 'TRT 8', cargo: 'Analista Judiciário TI' },
  hoje: HOJE,
  total: 40,
  fixas: {},
  livres: materiasDpq,
  materias: materiasDpq,
  provas,
  parametros: { forcaDoPrior: 0 },
  ...extra,
})

describe('achado B: questão aceita sem item não é cobertura real', () => {
  it('16 de 20 classificadas + 4 aceitas sem item: a prova NÃO entra e o motivo explica', () => {
    const p = pd('parcial', '2025-12-29', { dev: 4, redes: 4, banco: 4, seg: 4 }, { total: 20, aceitasSemItem: 4 })
    const s = calcularDpq(entrada([p]))
    expect(s.provasCompletas).toBe(0)
    expect(s.provas[0].usada).toBe(false)
    expect(s.provas[0].coberturaReal).toBeCloseTo(0.8, 6)
    expect(s.provas[0].desconhecidas).toBe(4)
    expect(s.provas[0].motivo).toMatch(/aceitas sem item.*desconhecidas para a estatística/)
  })

  it('aceitar sem item resolve a pendência na tela (cobertura da validação) mas não muda a estatística', () => {
    const ficha: ProvaAnterior = { id: 'f', concurso: 'TRT 4 2024', orgao: 'TRT 4', cargo: 'Analista', banca: 'FCC', data: '2024-05-05', total: 100, anuladas: 0, fonte: 't', contagens: { 1: 40, 2: 40 } }
    const e = { editalItens: [{ n: 1, bloco: 'G', materiaId: 'a', item: 'x', edital: '' }, { n: 2, bloco: 'G', materiaId: 'b', item: 'y', edital: '' }], materias: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }] } as never
    const d = provaParaDpq(e, { ...ficha, semNomeAceito: true }, 'todos')
    expect(d.aceitasSemItem).toBe(20)
    expect(d.classificadas).toBe(80)
  })

  it('"fora do edital" comprovado conta como cobertura; matéria conhecida sem tópico alimenta a matéria', () => {
    const ficha: ProvaAnterior = { id: 'f', concurso: 'TRT 4 2024', orgao: 'TRT 4', cargo: 'Analista', banca: 'FCC', data: '2024-05-05', total: 100, anuladas: 0, fonte: 't', contagens: { 1: 40, 2: 40 } }
    const e = { editalItens: [{ n: 1, bloco: 'G', materiaId: 'a', item: 'x', edital: '' }, { n: 2, bloco: 'G', materiaId: 'b', item: 'y', edital: '' }], materias: [{ id: 'a', nome: 'Alfa' }, { id: 'b', nome: 'Beta' }] } as never
    const comNome = provaParaDpq(e, { ...ficha, naoMapeadas: [{ materia: 'Alfa', assunto: 'sem tópico', questoes: 20 }] }, 'todos')
    expect(comNome.porMateria.a).toBe(60)
    expect(comNome.classificadas).toBe(100)
    const fora = provaParaDpq(e, { ...ficha, semClassificacao: { ignoradas: 0, foraEscopo: 20, ambiguas: 0 } }, 'todos')
    expect(fora.foraEscopo).toBe(20)
  })

  it('anulada com tópico identificado conta exatamente uma vez', () => {
    const itens: ItemEdital[] = [{ n: 1, bloco: 'G', materiaId: 'a', item: 'x', edital: '' }]
    const ficha: ProvaAnterior = { id: 'f', concurso: 'C', orgao: 'O', cargo: 'Cargo', banca: 'FCC', data: '2024-05-05', total: 20, anuladas: 1, anuladasNasContagens: 'sim', fonte: 't', contagens: { 1: 20 } }
    const d = provaParaDpq({ editalItens: itens, materias: [{ id: 'a', nome: 'Alfa' }] } as never, ficha, 'todos')
    expect(d.classificadas).toBe(20)
    expect(d.porMateria.a).toBe(20)
  })
})

// ---------------------------------------------------------------- C: sem total, nada de questões inventadas

describe('achado C: sem total oficial o fallback não inventa questões', () => {
  const semNada = (): EstadoApp => {
    const e = plano()
    return { ...e, quadros: undefined, notaSimulada: { ...e.notaSimulada!, blocos: {} }, materias: e.materias.map((m) => ({ ...m, questoesProva: null })) }
  }
  it('estrutura, nota e mapa distinguem desconhecido de zero', () => {
    const e = semNada()
    const est = estruturaDaProva(e, HOJE)
    expect(est.questoes).toBe(0)
    for (const m of est.materias.values()) expect(m.indisponivel).toBe('sem-total')
    const nota = calcularNota(e, HOJE)
    expect(nota.nota).toBeNull()
    expect(nota.conclusiva).toBe(false)
    expect(nota.semQuestoes).toHaveLength(4)
    expect(mapaDoEstado(e, HOJE).totalQuestoes).toBe(0)
  })
  it('o ganho em pontos por hora fica indisponível, mas o tempo continua distribuído pela agenda (exploração)', () => {
    const e = semNada()
    const linhas = linhasDoGiro(e)
    expect(linhas.length).toBe(4)
    expect(linhas.every((l) => l.metas.ideal > 0)).toBe(true)
    const pr = prioridadesDasMaterias(e, linhas, HOJE)
    for (const p of pr.values()) {
      expect(p.retornoIndisponivel).toBe(true)
      expect(p.motivoIndisponivel).toBe('sem-total')
    }
  })
  it('número informado em uma matéria continua valendo sem total (nada de apagar o que a pessoa sabe)', () => {
    const e0 = semNada()
    const e = { ...e0, materias: e0.materias.map((m) => (m.id === 'port' ? { ...m, questoesProva: 12 } : m)) }
    const est = estruturaDaProva(e, HOJE)
    expect(est.questoes).toBe(12)
    expect(est.materias.get('port')!.indisponivel).toBeNull()
    expect(est.materias.get('ti')!.questoes).toBe(0)
  })
})

// ---------------------------------------------------------------- D e E: frações

const ficha = (id: string, data: string, contagens: Record<number, number>): ProvaAnterior => ({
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
})
/** Matemática (itens 5-6) quase não cai: a expectativa dela é uma fração pequena. Itens: port 1-4, mat 5-6, dir 7-9, ti 10-15. */
const comProvas = (): EstadoApp => ({
  ...regrasTotais(plano(), 20, 40),
  provasAnteriores: [
    ficha('a', '2026-06-01', { 1: 8, 2: 5, 3: 4, 4: 2, 5: 1, 7: 12, 8: 8, 10: 10, 11: 10 }),
    ficha('b', '2025-06-01', { 1: 9, 2: 5, 3: 4, 4: 2, 7: 12, 8: 8, 10: 10, 11: 10 }),
    ficha('c', '2024-06-01', { 1: 10, 2: 5, 3: 3, 4: 2, 7: 13, 8: 7, 10: 10, 11: 10 }),
  ],
})

describe('achado D: a expectativa fracionária chega à nota e à prioridade', () => {
  it('o estado do concurso carrega a expectativa, não o inteiro arredondado', () => {
    const e = comProvas()
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    const linhas = q.blocos.flatMap((b) => b.materias)
    const mat = linhas.find((m) => m.materia.id === 'mat')!
    expect(mat.esperado).not.toBeNull()
    expect(mat.esperado!).toBeGreaterThan(0)
    expect(Math.abs(mat.esperado! - Math.round(mat.esperado!))).toBeGreaterThan(1e-3) // fracionário de verdade
    const est = estruturaDaProva(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE)
    for (const m of linhas) expect(est.materias.get(m.materia.id)!.questoes).toBeCloseTo(m.esperado!, 9)
    // as somas fracionárias fecham por bloco
    for (const b of est.blocos) expect(b.materias.reduce((s, m) => s + m.questoes, 0)).toBeCloseTo(b.questoes, 9)
    expect(est.blocos.map((b) => b.questoes)).toEqual([20, 40])
  })
  it('matéria com expectativa 0,28 não vira zero na conta do ganho mesmo que a coluna inteira mostre 0', () => {
    const e = comProvas()
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    const alvo = q.blocos.flatMap((b) => b.materias).sort((a, b) => (a.esperado ?? 0) - (b.esperado ?? 0))[0]
    expect(alvo.esperado!).toBeGreaterThan(0)
    const x = estruturaDaProva(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE).materias.get(alvo.materia.id)!
    expect(x.questoes).toBeGreaterThan(0)
    expect(x.questoes).toBeCloseTo(alvo.esperado!, 9)
  })
})

describe('achado E: repartição de tópicos não cria questão', () => {
  it('total fracionário abaixo de 0,5 vira inteiro 0 e a soma fecha', () => {
    expect(repartirInteiros([0.25, 0.75], 0.2786).reduce((s, v) => s + v, 0)).toBe(0)
    expect(repartirInteiros([1, 1], 1.6).reduce((s, v) => s + v, 0)).toBe(2)
    expect(repartirInteiros([3, 1], 4)).toEqual([3, 1])
  })
  it('no mapa, os inteiros das matérias fecham o total do bloco e a massa fracionária é conservada', () => {
    const ms: Materia[] = [
      { ...materiaNova('a', 'a', true, 2), questoesProva: 0.2786 },
      { ...materiaNova('b', 'b', true, 2), questoesProva: 2.5 },
      { ...materiaNova('c', 'c', true, 2), questoesProva: 7.2214 },
    ]
    const itens: ItemEdital[] = ms.flatMap((m, k) => [0, 1].map((j) => ({ n: k * 10 + j + 1, bloco: ESPEC, materiaId: m.id, item: `${m.id}${j}`, edital: '' })))
    const e = { ...estadoInicial(), materias: ms, editalItens: itens, log: [], notaSimulada: undefined } as EstadoApp
    const mapa = mapaDoEstado(e, HOJE)
    const previstasTotal = mapa.materias.reduce((s, m) => s + m.topicos.reduce((t, x) => t + (x.previstas ?? 0), 0), 0)
    expect(previstasTotal).toBe(10)
    for (const m of mapa.materias) {
      expect(m.topicos.reduce((s, t) => s + (t.esperado ?? 0), 0)).toBeCloseTo(m.questoes ?? 0, 9)
    }
    const a = mapa.materias.find((m) => m.nome === 'a')!
    expect(a.topicos.reduce((s, t) => s + (t.previstas ?? 0), 0)).toBeLessThanOrEqual(1)
  })
})

// ---------------------------------------------------------------- F: prova futura

describe('achado F: prova com data futura não é histórico', () => {
  const hist = [pd('2022', '2022-12-29', { dev: 16, redes: 12, banco: 8, seg: 4 }), pd('2024', '2024-12-29', { dev: 15, redes: 10, banco: 10, seg: 15 }), pd('2026', '2026-06-29', { dev: 8, redes: 8, banco: 8, seg: 16 })]
  it('não entra na previsão nem altera as linhas', () => {
    const futura = pd('futura', '2027-06-01', { dev: 1, redes: 1, banco: 1, seg: 37 })
    const sem = calcularDpq(entrada(hist))
    const com = calcularDpq(entrada([...hist, futura]))
    expect(com.provas.find((p) => p.id === 'futura')!.usada).toBe(false)
    expect(com.provas.find((p) => p.id === 'futura')!.motivo).toMatch(/posterior|futura|ainda não aconteceu/)
    expect(com.linhas.map((l) => l.inteiro)).toEqual(sem.linhas.map((l) => l.inteiro))
    expect(com.provasCompletas).toBe(sem.provasCompletas)
  })
  it('não treina o backtest', () => {
    const futura = pd('futura', '2027-06-01', { dev: 1, redes: 1, banco: 1, seg: 37 })
    const base = [...hist, pd('2025', '2025-06-01', { dev: 12, redes: 9, banco: 9, seg: 10 }), pd('2023', '2023-06-01', { dev: 13, redes: 10, banco: 9, seg: 8 })]
    expect(backtestDpq(entrada([...base, futura])).detalhes.map((d) => d.prova)).toEqual(backtestDpq(entrada(base)).detalhes.map((d) => d.prova))
  })
  it('a incidência por prova também deixa a prova futura de fora, com o motivo', () => {
    const p = { ...ficha('futura', '2027-06-01', { 1: 5 }), total: 5 }
    expect(motivoDeFora(p, filtroVazio(), HOJE)).toBe('futura')
    expect(motivoDeFora(p, filtroVazio())).toBeNull() // sem data de referência a regra antiga vale
    const r = incidenciaDasProvas([p], criterioPadrao('FCC'), HOJE)
    expect(r.usadas).toHaveLength(0)
    expect(r.fora[0].motivo).toBe('futura')
  })
  it('a data de hoje e anos/meses ainda não terminados não são tratados como futuros por engano', () => {
    const hojeMesmo = pd('hoje', HOJE, { dev: 10, redes: 10, banco: 10, seg: 10 })
    expect(calcularDpq(entrada([...hist, hojeMesmo])).provas.find((p) => p.id === 'hoje')!.usada).toBe(true)
    const soAno = pd('ano', '2026', { dev: 10, redes: 10, banco: 10, seg: 10 })
    expect(calcularDpq(entrada([...hist, soAno])).provas.find((p) => p.id === 'ano')!.usada).toBe(true)
  })
})

// ---------------------------------------------------------------- G: tendência

describe('achado G: tendência clara é classificada', () => {
  const serie = (f: (ano: number) => number, n = 7) => Array.from({ length: n }, (_, k) => ({ ano: k + 1, share: f(k + 1), peso: 1 }))
  it('reta crescente perfeita é "alta" e decrescente é "queda"', () => {
    expect(tendenciaDaSerie(serie((a) => a / 16)).classe).toBe('alta')
    expect(tendenciaDaSerie(serie((a) => 0.5 - a / 20)).classe).toBe('queda')
  })
  it('constante é estável; ruído sem direção, poucos pontos e pouca amplitude seguem inconclusivos', () => {
    expect(tendenciaDaSerie(serie(() => 0.2)).classe).toBe('estavel')
    expect(tendenciaDaSerie(serie((a) => [0.2, 0.3, 0.15, 0.28, 0.18, 0.27, 0.2][a - 1])).classe).toBe('inconclusiva')
    expect(tendenciaDaSerie(serie((a) => a / 16, 5)).classe).toBe('inconclusiva')
    expect(tendenciaDaSerie(Array.from({ length: 7 }, (_, k) => ({ ano: 2020 + k / 4, share: k / 16, peso: 1 }))).classe).toBe('inconclusiva')
  })
  it('detectar não é aplicar: a tendência só entra na previsão se o backtest fora da amostra a justificar', () => {
    const provas = Array.from({ length: 8 }, (_, k) => pd(`p${k}`, `${2018 + k}-06-01`, { dev: 10 + k, redes: 10, banco: 10, seg: 10 - k }))
    const s = calcularDpq(entrada(provas))
    expect(s.tendenciaAplicada).toBe(!!s.validacao?.tendenciaElegivel)
  })
})

// ---------------------------------------------------------------- H: universo único

describe('achado H: filtro do plano vale também para o motor de questões', () => {
  const filtrado = (bancas: string[]): EstadoApp => ({ ...comProvas(), criterioProvas: { ...criterioPadrao('FCC'), filtro: { ...filtroVazio(), bancas } } })
  it('banca inexistente: zero provas elegíveis, motivo explícito, divisão provisória', () => {
    const q = quadroResolvido(filtrado(['BANCA-INEXISTENTE']), 'TRT 4', HOJE)
    const dpq = q.blocos[0].dpq!
    expect(dpq.provasCompletas).toBe(0)
    expect(dpq.provas.every((p) => !p.usada && /fora do universo escolhido \(banca\)/.test(p.motivo))).toBe(true)
    expect(q.blocos.flatMap((b) => b.materias).every((m) => m.origem === 'restante')).toBe(true)
  })
  it('mudar o filtro muda todas as visões sem reimportar', () => {
    const todas = quadroResolvido(filtrado([]), 'TRT 4', HOJE).blocos[0].dpq!.provasCompletas
    const fcc = quadroResolvido(filtrado(['FCC']), 'TRT 4', HOJE).blocos[0].dpq!.provasCompletas
    const outra = quadroResolvido(filtrado(['Cebraspe']), 'TRT 4', HOJE).blocos[0].dpq!.provasCompletas
    expect(todas).toBe(3)
    expect(fcc).toBe(3)
    expect(outra).toBe(0)
    // a estrutura da nota (plano inteiro) enxerga o mesmo universo
    const est = (bancas: string[]) => estruturaDaProva(filtrado(bancas), HOJE)
    expect(est(['FCC']).blocos.length).toBeGreaterThan(0)
  })
  it('a meia-vida da recência escolhida chega ao motor', () => {
    expect(parametrosDoCriterio({ criterioProvas: { ...criterioPadrao('FCC'), recencia: true, meiaVidaAnos: 4 } })).toEqual({ meiaVidaAnos: 4, usarRecencia: true, usarSemelhanca: false })
    // a segunda auditoria (P1.5) pede que as opções desligadas cheguem ao motor: recência e semelhança desligadas valem peso 1
    expect(parametrosDoCriterio({ criterioProvas: criterioPadrao('FCC') })).toEqual({ usarRecencia: false, usarSemelhanca: false })
    expect(parametrosDoCriterio({})).toBeUndefined()
  })
})

describe('reclassificação: quais provas valem o prompt de reanálise', () => {
  it('lista as provas fora da estatística por cobertura real, das que mais ampliam a amostra por questão reclassificada (segunda auditoria, P1.8)', () => {
    const e = {
      ...comProvas(),
      provasAnteriores: [
        ...comProvas().provasAnteriores!,
        { ...ficha('x', '2025-01-01', { 1: 10 }), total: 30, semNomeAceito: true }, // 20 desconhecidas, aceitas na tela
        { ...ficha('y', '2025-02-01', { 1: 25 }), total: 30 }, // 5 desconhecidas
        { ...ficha('z', '2027-02-01', { 1: 5 }), total: 30 }, // futura: fora da lista
      ],
    }
    const lista = provasParaReclassificar(e, 'TRT 4', HOJE)
    // antes a ordem era só pela quantidade desconhecida (x primeiro); a segunda auditoria pede oportunidade de informação: y volta à previsão
    // classificando só 2 questões (27 de 30 = 90%), x exige 17. Pesos de semelhança e recência parecidos: y rende mais por questão.
    expect(lista.map((x) => x.prova.id)).toEqual(['y', 'x'])
    expect(lista[0].custoParaVoltar).toBe(2)
    expect(lista[1].custoParaVoltar).toBe(17)
    expect(lista[0].valorDaInformacao).toBeGreaterThan(lista[1].valorDaInformacao)
    const x = lista.find((l) => l.prova.id === 'x')!
    expect(x.desconhecidas).toBe(20)
    expect(x.coberturaReal).toBeCloseTo(1 / 3, 6)
  })
})

describe('backtest fiel ao pipeline de produção', () => {
  const provas = [
    pd('p1', '2021-06-01', { dev: 12, redes: 10, banco: 8, seg: 10 }),
    pd('p2', '2022-06-01', { dev: 14, redes: 8, banco: 8, seg: 10 }),
    pd('p3', '2023-06-01', { dev: 13, redes: 9, banco: 9, seg: 9 }),
    pd('p4', '2024-06-01', { dev: 15, redes: 7, banco: 9, seg: 9 }),
    pd('p5', '2025-06-01', { dev: 16, redes: 8, banco: 8, seg: 8 }),
  ]
  const livres = materiasDpq.slice(1)
  const comFixa = entrada(provas, { fixas: { dev: { valor: 12, origem: 'oficial' } }, livres, parametros: {} })
  it('a previsão de cada teste é a do calcularDpq de produção, só com o que se sabia na data (e com a fixa condicionada)', () => {
    const bt = backtestDpq(comFixa)
    expect(bt.provasTestadas).toBe(2)
    const prod = calcularDpq({ ...comFixa, hoje: '2024-06-01', provas: provas.slice(0, 3), tendencia: 'desligada', profundidade: 1 })
    const v = Object.fromEntries(prod.linhas.filter((l) => l.id !== 'dev').map((l) => [l.id, l.esperado!]))
    const s = Object.values(v).reduce((a, b) => a + b, 0)
    for (const id of ['redes', 'banco', 'seg']) expect(bt.detalhes[0].previsto[id]).toBeCloseTo(v[id] / s, 9)
    expect(Object.keys(bt.detalhes[0].previsto)).not.toContain('dev') // fixa oficial não é previsão
  })
  it('separa o campeão retrospectivo do modelo realmente escolhido', () => {
    const bt = backtestDpq(entrada(provas))
    expect(['neutro', 'media', 'ponderado', 'ponderado-tendencia']).toContain(bt.campeaoRetrospectivo)
    expect(bt.escolhido).not.toBe('neutro')
    const menor = [...bt.modelos].sort((a, b) => a.maeQuestoes - b.maeQuestoes)[0].nome
    expect(bt.campeaoRetrospectivo).toBe(menor)
  })
})
