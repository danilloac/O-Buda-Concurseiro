import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { definirErros, faixaDeErros, faixaDeRevisao, faseDoGiro, linhasDoGiro, oQueFazerAgora, planoDoDia, resumoDoGiro } from './giro'
import { filaDoDia } from './sessoes'
import type { EstadoApp } from './tipos'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

// Faixas da semana (10/12/2026): até todos os mínimos, o de sempre; batidos os mínimos
// (matérias + caderno de erros + revisão), as matérias mais difíceis rumo ao ideal,
// alternando com erros e revisão; depois rumo ao máximo; tudo no máximo, descanso.

/** Põe cada matéria, o caderno de erros e a revisão exatamente na meta pedida. */
function naMeta(e: EstadoApp, q: 'minimo' | 'ideal' | 'maximo', exceto: string[] = []): EstadoApp {
  const linhas = linhasDoGiro(e)
  const marcacoes: EstadoApp['giro']['marcacoes'] = {}
  const revisao = faixaDeRevisao(e.parametros)[q]
  linhas.forEach((l, i) => {
    const alvo = exceto.includes(l.materia.id) ? 0 : l.metas[q]
    marcacoes[l.materia.id] = { nucleo: alvo, cauda: 0, revisao: i === 0 ? revisao : 0, aula: 0 }
  })
  const com = { ...e, giro: { ...e.giro, marcacoes } }
  return definirErros(com, faixaDeErros(e.parametros)[q])
}

const comNivel = (e: EstadoApp, dificeis: string[]): EstadoApp => ({
  ...e,
  materias: e.materias.map((m) => (dificeis.includes(m.id) ? { ...m, nivel: 'Dificuldade', nivelAuto: false } : { ...m, nivel: 'Facilidade', nivelAuto: false })),
})

describe('metas de caderno de erros e revisão', () => {
  it('automáticas: ideal pelo % do ciclo, mínimo 60% e máximo 140%', () => {
    const e = estadoInicial()
    expect(faixaDeErros(e.parametros)).toEqual({ minimo: 55, ideal: 90, maximo: 125 })
    expect(faixaDeRevisao(e.parametros)).toEqual({ minimo: 110, ideal: 180, maximo: 250 })
  })

  it('à mão valem no lugar das automáticas, sempre com mínimo ≤ ideal ≤ máximo', () => {
    const e = estadoInicial()
    e.parametros = { ...e.parametros, metasErros: { minimo: 60, ideal: 120, maximo: 180 }, metasRevisao: { minimo: 200, ideal: 100, maximo: 50 } }
    expect(faixaDeErros(e.parametros)).toEqual({ minimo: 60, ideal: 120, maximo: 180 })
    expect(faixaDeRevisao(e.parametros)).toEqual({ minimo: 200, ideal: 200, maximo: 200 })
    const r = resumoDoGiro(e)
    expect([r.errosMeta, r.revisaoMeta]).toEqual([120, 200])
  })
})

describe('fase da semana', () => {
  it('começa no mínimo', () => {
    expect(faseDoGiro(estadoInicial())).toBe('minimo')
  })

  it('matérias no mínimo mas caderno de erros abaixo: continua no mínimo (sugere erros e revisão)', () => {
    const e = definirErros(naMeta(estadoInicial(), 'minimo'), 0)
    expect(faseDoGiro(e)).toBe('minimo')
    const p = planoDoDia(e, 3, undefined, undefined, undefined, HOJE_TESTE)
    expect(p.materias).toEqual([])
    expect(p.erros).toBeGreaterThan(0)
  })

  it('todos os mínimos batidos: ideal; todos os ideais: máximo; tudo no máximo: descanso', () => {
    const e = estadoInicial()
    expect(faseDoGiro(naMeta(e, 'minimo'))).toBe('ideal')
    expect(faseDoGiro(naMeta(e, 'ideal'))).toBe('maximo')
    expect(faseDoGiro(naMeta(e, 'maximo'))).toBe('descanso')
  })

  it('sem nada para revisar, a revisão não segura a fase', () => {
    const e = { ...naMeta(estadoInicial(), 'minimo'), revisao: [], agendadas: [] }
    e.giro = { ...e.giro, marcacoes: Object.fromEntries(Object.entries(e.giro.marcacoes).map(([k, v]) => [k, { ...v, revisao: 0 }])) }
    expect(faseDoGiro(e)).toBe('ideal')
  })
})

describe('plano e fila depois dos mínimos', () => {
  it('rumo ao ideal: as matérias mais longe da meta, alternando fáceis e difíceis, e com erros e revisão', () => {
    const base = comNivel(estadoInicial(), ['redes', 'governanca'])
    const e = naMeta(base, 'minimo')
    const p = planoDoDia(e, 3, undefined, undefined, undefined, HOJE_TESTE)
    expect(p.fase).toBe('ideal')
    const nomes = p.materias.map((m) => m.materia.id)
    expect(nomes.slice(0, 2).sort()).toEqual(['dev-sistemas', 'redes'])
    // Erros e revisão só até o ideal da semana (cabem no % do dia).
    expect(p.erros).toBe(20)
    expect(p.revisao).toBe(35)
    const fila = filaDoDia(p, oQueFazerAgora(e, undefined, undefined, 'ideal'), 'redes', [], {
      erros: { chave: 'erros', frente: 'erros', titulo: 'Caderno de erros', detalhe: '', minutos: p.erros },
      revisoes: [{ chave: 'rev', frente: 'revisao', titulo: 'Revisão', detalhe: '', minutos: p.revisao }],
    })
    expect(fila.slice(0, 4).map((x) => x.frente === 'erros' || x.frente === 'revisao' ? x.frente : x.materiaId)).toEqual([nomes[0], 'erros', nomes[1], 'revisao'])
  })

  it('caderno de erros já no ideal: o tempo dele vai para as matérias', () => {
    const e0 = naMeta(comNivel(estadoInicial(), ['redes']), 'minimo')
    const e = definirErros(e0, faixaDeErros(e0.parametros).ideal)
    const p = planoDoDia(e, 3, undefined, undefined, undefined, HOJE_TESTE)
    expect(p.fase).toBe('ideal')
    expect(p.erros).toBe(0)
    expect(p.ineditas).toBe(180 - p.revisao)
  })

  it('erros feitos hoje não somem duas vezes do dia', () => {
    const e0 = naMeta(estadoInicial(), 'minimo')
    const f = faixaDeErros(e0.parametros)
    // Faltavam 10 min para o ideal no começo do dia e já foram feitos 5 hoje.
    const e = definirErros(e0, f.ideal - 5)
    const p = planoDoDia(e, 3, undefined, 0, { erros: 5, revisao: 0 }, HOJE_TESTE)
    expect(p.erros).toBe(Math.min(20, f.ideal - (f.ideal - 10)))
  })

  it('tudo no máximo: descanso, sem nada na fila', () => {
    const e = naMeta(estadoInicial(), 'maximo')
    const p = planoDoDia(e, 3, undefined, undefined, undefined, HOJE_TESTE)
    expect(p.fase).toBe('descanso')
    expect([p.erros, p.revisao, p.materias.length]).toEqual([0, 0, 0])
    expect(filaDoDia(p, [], undefined)).toEqual([])
  })

  it('"Maiores pendências do ciclo" rumo ao ideal: difíceis primeiro, alternando com erros e revisão', () => {
    const e = naMeta(comNivel(estadoInicial(), ['redes']), 'minimo')
    const itens = oQueFazerAgora(e, undefined, undefined, 'ideal')
    expect(itens[0].materia?.id).toBe('redes')
    expect(itens[1].tipo).toBe('erros')
    expect(itens.every((x) => x.alvo === 'ideal')).toBe(true)
  })
})
