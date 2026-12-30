import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { linhasDoGiro } from './giro'
import { calcularNota } from './notaSimulada'
import { ondeGanhoMaisPontos, topicosSemLigacao } from './pontos'
import { chaveTec } from './tecPlanilha'
import { diasParada, fracaoDoGiro, materiasEmAtencao, ritmoDasMaterias } from './ritmoMaterias'
import { registrarSessao, type ItemFila } from './sessoes'
import { porQueDoItem, sessaoNoTempo, totalDaSessao } from './tenhoMinutos'
import type { EstadoApp, LogQuestao } from './tipos'

const HOJE = '2026-12-05'

const base = (): EstadoApp => {
  const e = estadoInicial()
  return {
    ...e,
    giro: { ...e.giro, inicio: '2026-12-01', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    log: [],
    revisao: [],
    agendadas: [],
    equivalencias: {},
  }
}

const item = (chave: string, minutos: number, extra: Partial<ItemFila> = {}): ItemFila => ({ chave, frente: 'nucleo', titulo: chave, detalhe: '', minutos, ...extra })

describe('Tenho X min', () => {
  it('segue a fila e corta o último item no tempo que sobra', () => {
    const fila = [item('a', 30), item('b', 20), item('c', 40)]
    const s = sessaoNoTempo(fila, 45)
    expect(s.map((x) => [x.chave, x.minutos])).toEqual([
      ['a', 30],
      ['b', 15],
    ])
    expect(totalDaSessao(s)).toBe(45)
  })

  it('um bloco maior que o tempo vira um bloco do tamanho do tempo', () => {
    expect(sessaoNoTempo([item('a', 60)], 15).map((x) => x.minutos)).toEqual([15])
  })

  it('não monta pedaços menores que 5 min e para quando a fila acaba', () => {
    expect(sessaoNoTempo([item('a', 28), item('b', 30)], 30).map((x) => x.minutos)).toEqual([28])
    expect(totalDaSessao(sessaoNoTempo([item('a', 10)], 60))).toBe(10)
  })
})

describe('Por que esta', () => {
  it('explica a matéria pelo que falta para a meta e pela ordem do ciclo', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const l = linhas[0]
    const motivos = porQueDoItem(item('m', 30, { materiaId: l.materia.id, frente: 'nucleo' }), linhas, 'minimo')
    expect(motivos[0]).toMatch(/^Faltam \d+ min para .* chegar ao mínimo da semana, e é a próxima na ordem do ciclo\.$/)
  })

  it('no ideal, avisa que as difíceis vêm primeiro', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const motivos = porQueDoItem(item('m', 30, { materiaId: linhas[0].materia.id }), linhas, 'ideal')
    expect(motivos[0]).toMatch(/rumo ao ideal, e as mais difíceis vêm primeiro/)
  })

  it('caderno de erros e revisão marcada têm motivos próprios', () => {
    const linhas = linhasDoGiro(base())
    expect(porQueDoItem(item('erros', 20, { frente: 'erros' }), linhas, 'minimo')[0]).toMatch(/caderno de erros/)
    expect(porQueDoItem(item('r', 20, { frente: 'revisao', detalhe: 'Tópico · revisão de 7 dias' }), linhas, 'minimo')[0]).toMatch(/revisão marcada para hoje/)
    expect(porQueDoItem(item('r', 20, { frente: 'revisao', detalhe: 'Tópico · fila de teoria' }), linhas, 'minimo')[0]).toMatch(/abaixo de 70%/)
  })
})

describe('ritmo das matérias', () => {
  it('a semana do ciclo anda um sétimo por dia', () => {
    expect(fracaoDoGiro('2026-12-01', '2026-12-01')).toBeCloseTo(1 / 7)
    expect(fracaoDoGiro('2026-12-01', '2026-12-04')).toBeCloseTo(4 / 7)
    expect(fracaoDoGiro('2026-12-01', '2026-12-20')).toBe(1)
  })

  it('déficit = ideal proporcional aos dias menos o feito; parada pelo último estudo', () => {
    let e = base()
    const linhas0 = linhasDoGiro(e)
    const [a, b] = linhas0.map((l) => l.materia.id)
    // a: estudada hoje bem acima do ritmo; b: estudada há 10 dias, no Log.
    e = registrarSessao(e, { data: HOJE, materiaId: a, frente: 'nucleo', minutos: 600, origem: 'registro' })
    const antigo: LogQuestao = { id: 'l1', data: '2026-11-25', materiaId: b, topico: 'x', resolvidas: 10, acertos: 7, obs: '' }
    e = { ...e, log: [antigo] }
    const ritmos = ritmoDasMaterias(e, linhasDoGiro(e), HOJE)
    const ra = ritmos.find((r) => r.materiaId === a)!
    const rb = ritmos.find((r) => r.materiaId === b)!
    expect(ra.atrasada).toBe(false)
    expect(ra.dias).toBe(0)
    expect(ra.parada).toBe(false)
    expect(rb.dias).toBe(10)
    expect(rb.parada).toBe(true)
    expect(rb.atraso).toBeGreaterThan(0)
    // Paradas vêm antes das só atrasadas.
    expect(materiasEmAtencao(ritmos)[0].materiaId).toBe(b)
  })

  it('nunca estudada só conta como parada quando o ciclo já tem a idade do limite', () => {
    const e = base()
    const novo = ritmoDasMaterias({ ...e, giro: { ...e.giro, inicio: '2026-12-03' } }, linhasDoGiro(e), HOJE)
    expect(novo.every((r) => r.dias === null && !r.parada)).toBe(true)
    const velho = ritmoDasMaterias({ ...e, giro: { ...e.giro, inicio: '2026-11-20' } }, linhasDoGiro(e), HOJE)
    expect(velho.every((r) => r.parada)).toBe(true)
  })

  it('o limite de dias vem da Configuração (padrão 7)', () => {
    expect(diasParada({})).toBe(7)
    expect(diasParada({ diasMateriaParada: 3 })).toBe(3)
    expect(diasParada({ diasMateriaParada: 0 })).toBe(7)
  })
})

describe('onde ganho mais pontos', () => {
  it('tópico sem item do edital não entra: o volume praticado não vira peso (teste 9)', () => {
    const e = base()
    const grande = calcularNota(e, HOJE).blocos.flatMap((b) => b.linhas).sort((x, y) => y.questoes - x.questoes)[0].materia.id
    const log: LogQuestao[] = [
      { id: '1', data: '2026-12-02', materiaId: grande, topico: 'Fraco', resolvidas: 500, acertos: 150, obs: '' },
      { id: '2', data: '2026-12-02', materiaId: grande, topico: 'Quase', resolvidas: 20, acertos: 15, obs: '' },
    ]
    const e2 = { ...e, log, editalItens: [], parametros: { ...e.parametros, metaAcerto: 0.8 } }
    expect(ondeGanhoMaisPontos(e2, calcularNota(e2, HOJE))).toEqual([])
    expect(topicosSemLigacao(e2).map((t) => t.topico)).toEqual(['Fraco', 'Quase'])
    // 25× mais questões no mesmo tópico não muda nada no ranking dos tópicos ligados
    const itens = [
      { n: 1, bloco: '', materiaId: grande, item: 'Item A', edital: '', pct: 0.5 },
      { n: 2, bloco: '', materiaId: grande, item: 'Item B', edital: '', pct: 0.5 },
    ]
    const ligar = (qtd: number) => {
      const ee = {
        ...e2,
        editalItens: itens,
        log: [
          { id: '1', data: '2026-12-02', materiaId: grande, topico: 'Fraco', resolvidas: qtd, acertos: Math.round(qtd * 0.3), obs: '' },
          { id: '2', data: '2026-12-02', materiaId: grande, topico: 'Quase', resolvidas: 20, acertos: 15, obs: '' },
        ],
        equivalencias: {
          [chaveTec(grande, 'Fraco')]: { n: 1, item: 'Item A', origem: 'manual' as const },
          [chaveTec(grande, 'Quase')]: { n: 2, item: 'Item B', origem: 'manual' as const },
        },
      }
      return ondeGanhoMaisPontos(ee, calcularNota(ee, HOJE))
    }
    const poucas = ligar(20)
    const muitas = ligar(500)
    expect(muitas[0].parte).toBeCloseTo(poucas[0].parte)
    expect(muitas[0].parte).toBeCloseTo(0.5)
  })

  it('dois tópicos do Tec no mesmo item dividem o peso dele por igual, não pelas questões feitas', () => {
    const e = base()
    const m = calcularNota(e, HOJE).blocos[0].linhas[0].materia.id
    const editalItens = [{ n: 1, bloco: '', materiaId: m, item: 'Item', edital: '', pct: 0.6 }]
    const log: LogQuestao[] = [
      { id: '1', data: '2026-12-02', materiaId: m, topico: 'T1', resolvidas: 90, acertos: 30, obs: '' },
      { id: '2', data: '2026-12-02', materiaId: m, topico: 'T2', resolvidas: 10, acertos: 3, obs: '' },
    ]
    const equivalencias = {
      [chaveTec(m, 'T1')]: { n: 1, item: 'Item', origem: 'manual' as const },
      [chaveTec(m, 'T2')]: { n: 1, item: 'Item', origem: 'manual' as const },
    }
    const e2 = { ...e, log, editalItens, equivalencias, parametros: { ...e.parametros, metaAcerto: 0.8 } }
    const r = ondeGanhoMaisPontos(e2, calcularNota(e2, HOJE))
    expect(r.find((x) => x.topico === 'T1')?.parte).toBeCloseTo(0.3)
    expect(r.find((x) => x.topico === 'T2')?.parte).toBeCloseTo(0.3)
  })

  it('com o item do edital ligado, o peso vem da parte do item na matéria', () => {
    const e = base()
    const m = calcularNota(e, HOJE).blocos[0].linhas[0].materia.id
    const editalItens = [
      { n: 1, bloco: '', materiaId: m, item: 'Item grande', edital: '', pct: 0.6 },
      { n: 2, bloco: '', materiaId: m, item: 'Item pequeno', edital: '', pct: 0.1 },
    ]
    const log: LogQuestao[] = [
      { id: '1', data: '2026-12-02', materiaId: m, topico: 'Tópico A', resolvidas: 10, acertos: 5, obs: '' },
      { id: '2', data: '2026-12-02', materiaId: m, topico: 'Tópico B', resolvidas: 10, acertos: 5, obs: '' },
    ]
    const equivalencias = {
      [chaveTec(m, 'Tópico A')]: { n: 1, item: 'Item grande', origem: 'manual' as const },
      [chaveTec(m, 'Tópico B')]: { n: 2, item: 'Item pequeno', origem: 'manual' as const },
    }
    const e2 = { ...e, log, editalItens, equivalencias, parametros: { ...e.parametros, metaAcerto: 0.8 } }
    const r = ondeGanhoMaisPontos(e2, calcularNota(e2, HOJE))
    const a = r.find((x) => x.topico === 'Tópico A')
    const b = r.find((x) => x.topico === 'Tópico B')
    expect(a?.fonte).toBe('edital')
    expect(a?.parte).toBeCloseTo(0.6)
    expect(b?.parte).toBeCloseTo(0.1)
    expect(a!.ganho).toBeCloseTo(b!.ganho * 6)
  })
})

describe('atalhos do Tenho X min', () => {
  it('vão de 5 a 90 min, e 5 min monta um bloco de 5', async () => {
    const { TEMPOS_AGORA } = await import('./tenhoMinutos')
    expect([...TEMPOS_AGORA]).toEqual([5, 10, 15, 20, 30, 45, 60])
    expect(sessaoNoTempo([item('a', 30)], 5).map((x) => x.minutos)).toEqual([5])
  })
})

describe('resumo do Por que estudar isso agora?', () => {
  it('erros e revisão têm frases curtas, no máximo 2', async () => {
    const { resumoDoPorQue } = await import('./tenhoMinutos')
    const item = (frente: string, detalhe = ''): ItemFila => ({ frente, detalhe, minutos: 10 }) as unknown as ItemFila
    expect(resumoDoPorQue(item('erros'), [], 'minimo').length).toBeLessThanOrEqual(2)
    expect(resumoDoPorQue(item('revisao', 'revisão de 7 dias atrasada'), [], 'minimo')[0]).toMatch(/ficou para trás/)
  })
})
