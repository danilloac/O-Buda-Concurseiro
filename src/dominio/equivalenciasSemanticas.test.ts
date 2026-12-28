import { describe, expect, it } from 'vitest'
import { assuntosDoEstado } from './dominioAssunto'
import { aplicarRespostaIA, definirEquivalencia, promptEquivalencias, rejeitarSugestao, resolvedorDeEquivalencias, situacaoDaEquivalencia } from './equivalencia'
import { confirmarSugestoes, pendenciasDoTec, sugestoesParaConfirmar } from './pendenciasTec'
import { HOJE, plano } from './concursos.test.helpers'
import type { EstadoApp, LogQuestao } from './tipos'

const linha = (id: string, materiaId: string, topico: string, resolvidas: number, acertos: number): LogQuestao => ({ id, data: '2026-12-20', materiaId, topico, resolvidas, acertos, obs: '' })

function comTopicos(): EstadoApp {
  const e = plano()
  return {
    ...e,
    log: [
      linha('1', 'port', 'Sintaxe', 40, 30), // igual ao item
      linha('2', 'port', 'Ortografia oficial', 20, 10), // parecido: sugestão
      linha('3', 'ti', 'Bancos de dados relacionais', 30, 15),
      linha('4', 'ti', 'Computação quântica', 500, 100), // nenhum item parecido: muito volume, sem equivalência
    ],
    equivalencias: { 'port|sintaxe': { n: 1, item: 'Sintaxe', origem: 'manual' } },
  }
}

describe('teste 9: equivalências', () => {
  it('sem equivalência, o volume de prática não altera a incidência prevista', () => {
    const base = comTopicos()
    const semPratica = { ...base, log: base.log.filter((l) => l.id !== '4') }
    const parte = (e: EstadoApp) => [...assuntosDoEstado(e, HOJE).values()].flatMap((d) => d.assuntos.map((a) => [a.n, a.incidencia.parte, a.incidencia.esperado]))
    expect(parte(base)).toEqual(parte(semPratica))
  })

  it('ligar o tópico atualiza o diagnóstico do assunto sem multiplicar as questões', () => {
    const e = comTopicos()
    const total = (x: EstadoApp) => [...assuntosDoEstado(x, HOJE).values()].flatMap((d) => d.assuntos).reduce((s, a) => s + a.dominio.resolvidas, 0)
    const redes = e.editalItens.find((i) => i.item === 'Banco de dados')!
    const antes = total(e)
    // o tópico estava sem item (não conta por assunto); ao ligar, as 30 questões passam a contar UMA vez
    const depois = definirEquivalencia(e, 'ti', 'Bancos de dados relacionais', redes)
    expect(total(depois)).toBe(antes + 30)
    expect(assuntosDoEstado(depois, HOJE).get('ti')!.assuntos.find((a) => a.n === redes.n)!.dominio.resolvidas).toBe(30)
    // um tópico que cobre dois itens divide as questões, e o total continua o mesmo
    const outro = e.editalItens.find((i) => i.item === 'Redes')!
    const parcial = aplicarRespostaIA(depois, 'ti', [{ topico: 'Bancos de dados relacionais' }], `T1: ${redes.n}, ${outro.n}`)
    expect(parcial.parciais).toBe(1)
    expect(total(parcial.estado)).toBeCloseTo(antes + 30, 9)
    expect(situacaoDaEquivalencia(resolvedorDeEquivalencias(parcial.estado)('ti', 'Bancos de dados relacionais'))).toBe('parcial')
  })

  it('cada ligação tem a sua situação: sugerida, confirmada, parcial, rejeitada, fora do escopo e sem item', () => {
    let e = comTopicos()
    const r = () => resolvedorDeEquivalencias(e)
    expect(situacaoDaEquivalencia(r()('port', 'Sintaxe'))).toBe('confirmada')
    expect(situacaoDaEquivalencia(r()('port', 'Ortografia oficial'))).toBe('sugerida')
    expect(situacaoDaEquivalencia(r()('ti', 'Computação quântica'))).toBe('sem')
    e = rejeitarSugestao(e, 'port', 'Ortografia oficial')
    expect(situacaoDaEquivalencia(r()('port', 'Ortografia oficial'))).toBe('rejeitada')
    // a sugestão recusada não volta sozinha e o tópico vira pendência (não "fora do escopo")
    expect(r()('port', 'Ortografia oficial').item).toBeNull()
    expect(pendenciasDoTec(e, HOJE).pendencias.some((p) => p.topico === 'Ortografia oficial')).toBe(true)
    e = definirEquivalencia(e, 'ti', 'Computação quântica', null)
    expect(situacaoDaEquivalencia(r()('ti', 'Computação quântica'))).toBe('fora')
    expect(pendenciasDoTec(e, HOJE).pendencias.some((p) => p.topico === 'Computação quântica')).toBe(false)
  })

  it('a resposta da IA aceita um item, vários itens ou 0, e ignora número de outra matéria', () => {
    const e = comTopicos()
    const topicos = [{ topico: 'A' }, { topico: 'B' }, { topico: 'C' }, { topico: 'D' }]
    const [s1, s2] = e.editalItens.filter((i) => i.materiaId === 'port')
    const r = aplicarRespostaIA(e, 'port', topicos, `T1: ${s1.n}\nT2: ${s1.n}, ${s2.n}\nT3: 0\nT4: 9999`)
    expect(r).toMatchObject({ ligados: 2, parciais: 1, foraDoEscopo: 1 })
    const eq = resolvedorDeEquivalencias(r.estado)
    expect(eq('port', 'B').extras?.map((x) => x.n)).toEqual([s2.n])
    expect(eq('port', 'C').foraDoEscopo).toBe(true)
    expect(eq('port', 'D').item).toBeNull()
  })

  it('o prompt pede siglas, hierarquia e versões e os formatos de resposta', () => {
    const e = comTopicos()
    const p = promptEquivalencias(e.editalItens.filter((i) => i.materiaId === 'ti'), [{ topico: 'ITIL 4' }], 'TI')
    for (const trecho of ['siglas', 'Hierarquia', 'ITIL 3 não é ITIL 4', 'T2: 42, 57', 'T3: 0']) expect(p).toContain(trecho)
  })
})

describe('confirmação em lote com prévia', () => {
  it('a prévia lista as sugestões ainda não confirmadas; só as escolhidas são ligadas', () => {
    const e = comTopicos()
    const previa = sugestoesParaConfirmar(e, 'media')
    const topicos = previa.map((s) => s.topico)
    expect(topicos).toContain('Ortografia oficial')
    expect(topicos).not.toContain('Sintaxe') // já confirmado
    expect(topicos).not.toContain('Computação quântica') // nada parecido
    const escolhida = previa.filter((s) => s.topico === 'Ortografia oficial')
    const r = confirmarSugestoes(e, escolhida)
    expect(r.ligados).toBe(1)
    expect(situacaoDaEquivalencia(resolvedorDeEquivalencias(r.estado)('port', 'Ortografia oficial'))).toBe('confirmada')
    // o que não foi escolhido continua sugerido
    const outra = previa.find((s) => s.topico !== 'Ortografia oficial')
    if (outra) expect(situacaoDaEquivalencia(resolvedorDeEquivalencias(r.estado)(outra.materiaId, outra.topico))).toBe('sugerida')
  })

  it('o mesmo denominador em toda parte: questões no escopo, confirmadas e sugeridas somam as ligadas', () => {
    let e = comTopicos()
    e = definirEquivalencia(e, 'ti', 'Computação quântica', null) // fora do escopo: não entra no denominador
    const v = pendenciasDoTec(e, HOJE)
    expect(v.totalQuestoes).toBe(40 + 20 + 30 + 500)
    expect(v.foraDoEscopo).toBe(500)
    expect(v.confirmadas + v.sugeridas).toBe(v.vinculadas)
    expect(v.confirmadas).toBe(40)
    expect(v.sugeridas).toBe(v.vinculadas - 40)
    expect(v.pctVinculadas).toBeCloseTo(v.vinculadas / (v.totalQuestoes - v.foraDoEscopo), 9)
    expect(v.topicos.confirmados).toBe(1)
    expect(v.topicos.foraDoEscopo).toBe(1)
  })
})
