import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { evolucaoDaMatriz, assuntosDoEstado, grupoDoAssunto } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { planosDeDiagnostico } from './recuperacao'
import type { ItemFila } from './sessoes'
import {
  comAlternativa,
  explicarAlternativa,
  lerTempoDigitado,
  motivoSemSessao,
  objetivoDaSessao,
  sessaoNoTempo,
} from './tenhoMinutos'
import { avisoDeTempo, definirTipoDeDia, diaSemDisponibilidade, editarTipoDeDia, minutosDoTipo, tipoDeHoje } from './tiposDeDia'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'

const HOJE = '2026-12-28'

const item = (chave: string, minutos: number, frente: ItemFila['frente'] = 'nucleo', materiaId = chave): ItemFila => ({
  chave,
  frente,
  materiaId: frente === 'erros' ? undefined : materiaId,
  titulo: `Matéria ${chave}`,
  detalhe: '',
  minutos,
})

describe('Outro tempo e janelas curtas', () => {
  it('lê os minutos digitados e recusa o que não é número', () => {
    expect(lerTempoDigitado('25')).toBe(25)
    expect(lerTempoDigitado(' 7,6 ')).toBe(8)
    expect(lerTempoDigitado('9999')).toBe(600)
    expect(lerTempoDigitado('abc')).toBeNull()
    expect(lerTempoDigitado('0')).toBeNull()
    expect(lerTempoDigitado('')).toBeNull()
  })

  it('sessões de 5, 15, 30 e 60 min cabem na janela e nunca passam dela', () => {
    const fila = [item('a', 40), item('b', 30), item('c', 25)]
    for (const t of [5, 15, 30, 60]) {
      const s = sessaoNoTempo(fila, t)
      expect(s.reduce((n, x) => n + x.minutos, 0)).toBeLessThanOrEqual(t)
      expect(s.length).toBeGreaterThan(0)
      expect(s.every((x) => x.minutos >= 5)).toBe(true)
    }
  })

  it('com menos de 5 min ainda há uma atividade (1 a 4 min), só que curta; só 0 min não recomenda nada', () => {
    const fila = [item('a', 40)]
    expect(sessaoNoTempo(fila, 3).map((x) => x.minutos)).toEqual([3])
    expect(sessaoNoTempo(fila, 0)).toEqual([])
    expect(motivoSemSessao(fila, 3)).toBeNull()
    expect(motivoSemSessao(fila, 20)).toBeNull()
    expect(motivoSemSessao(fila, null)).toBeNull()
    expect(motivoSemSessao([], 20)).toMatch(/fila de hoje está vazia/)
  })
})

describe('Outra opção e objetivo da sessão', () => {
  it('troca o item da frente e dá a volta completa na sugerida', () => {
    const fila = [item('a', 30), item('b', 20), item('c', 15)]
    expect(comAlternativa(fila, 0)).toBe(fila)
    expect(comAlternativa(fila, 1).map((x) => x.chave)).toEqual(['b', 'a', 'c'])
    expect(comAlternativa(fila, 2).map((x) => x.chave)).toEqual(['c', 'a', 'b'])
    expect(comAlternativa(fila, 3).map((x) => x.chave)).toEqual(['a', 'b', 'c'])
    expect(comAlternativa([item('a', 30)], 5).map((x) => x.chave)).toEqual(['a'])
  })

  it('explica a diferença com os pontos por hora quando os dois são de questões', () => {
    const a = item('a', 30)
    const b = item('b', 20)
    const txt = explicarAlternativa(a, b, new Map([['a', 0.5], ['b', 0.2]])).join(' ')
    expect(txt).toMatch(/Em vez de Matéria a/)
    expect(txt).toMatch(/menos que os 0,50/)
    expect(explicarAlternativa(a, item('e', 10, 'erros')).join(' ')).toMatch(/Muda o tipo de estudo/)
  })

  it('o objetivo usa o domínio do assunto e o critério usa a meta de acerto', () => {
    const e = comEdital()
    const sem = assuntosDoEstado(e.e, HOJE).get(e.id)!.assuntos[0]
    const o = objetivoDaSessao(item('m', 30), 0.8, sem)
    expect(o.objetivo).toMatch(/Descobrir seu nível em Assunto Alfa/)
    expect(o.criterio).toMatch(/5 questões/)
    const e2 = { ...e.e, log: [reg(e.id, 'Assunto Alfa', 40, 20)] }
    const com = assuntosDoEstado(e2, HOJE).get(e.id)!.assuntos[0]
    const o2 = objetivoDaSessao(item('m', 30), 0.8, com)
    expect(o2.objetivo).toMatch(/Subir o acerto em Assunto Alfa/)
    expect(o2.criterio).toMatch(/80%/)
    expect(objetivoDaSessao(item('erros', 15, 'erros'), 0.8).objetivo).toMatch(/Refazer 15 min/)
    expect(objetivoDaSessao({ ...item('r', 20, 'revisao'), topico: 'Normalização' }, 0.8).objetivo).toMatch(/Normalização/)
    // Sem assunto no edital, o objetivo fala da matéria e nunca inventa quantas questões cabem.
    expect(objetivoDaSessao(item('m', 30), 0.8, null).objetivo).not.toMatch(/\d+ questões/)
  })
})

describe('Tipos de dia', () => {
  it('têm os minutos padrão do prompt e podem ser editados', () => {
    const e = estadoInicial()
    expect([minutosDoTipo(e.parametros, 'cheio'), minutosDoTipo(e.parametros, 'normal'), minutosDoTipo(e.parametros, 'tranquilo'), minutosDoTipo(e.parametros, 'sem')]).toEqual([60, 120, 180, 0])
    const e2 = editarTipoDeDia(e, 'normal', 90)
    expect(minutosDoTipo(e2.parametros, 'normal')).toBe(90)
    expect(minutosDoTipo(e2.parametros, 'cheio')).toBe(60)
  })

  it('o tipo vale só hoje e não muda a rotina da semana', () => {
    const e = estadoInicial()
    const rotina = [...e.parametros.horasSemana]
    const e2 = definirTipoDeDia(e, 'cheio', HOJE)
    expect(e2.horasHoje).toEqual({ data: HOJE, horas: 1, tipo: 'cheio' })
    expect(e2.parametros.horasSemana).toEqual(rotina)
    expect(tipoDeHoje(e2, HOJE)).toBe('cheio')
    expect(tipoDeHoje(e2, '2026-12-29')).toBeNull()
    // Horas mexidas à mão depois tiram o tipo.
    expect(tipoDeHoje({ ...e2, horasHoje: { data: HOJE, horas: 2, tipo: 'cheio' } }, HOJE)).toBeNull()
  })

  it('dia sem disponibilidade zera as horas e não deixa atividade obrigatória', () => {
    const e = definirTipoDeDia(estadoInicial(), 'sem', HOJE)
    expect(e.horasHoje?.horas).toBe(0)
    expect(diaSemDisponibilidade(e, HOJE)).toBe(true)
    expect(diaSemDisponibilidade(e, '2026-12-29')).toBe(false)
    expect(tipoDeHoje(e, HOJE)).toBe('sem')
  })
})

describe('Aviso de meta que não cabe no tempo', () => {
  // Ciclo começou em 24/12 sem nada estudado: a semana de referência vai até 30/12, restam 28, 29 e 30.
  const base = (inicio = '2026-12-24'): EstadoApp => {
    const e = estadoInicial()
    return { ...e, giro: { ...e.giro, inicio, marcacoes: {}, errosMin: 0 }, sessoes: [], log: [], folgas: [], horasHoje: null }
  }
  const comHoras = (e: EstadoApp, h: number, extra: Partial<EstadoApp['parametros']> = {}): EstadoApp => ({
    ...e,
    parametros: { ...e.parametros, giroLivre: false, tempoGiroManual: null, metasErros: null, metasRevisao: null, horasSemana: [h, h, h, h, h, h, h], ...extra },
  })

  it('avisa quando os mínimos que faltam passam do tempo livre e recomenda ajustes com dados reais', () => {
    const a = avisoDeTempo(comHoras(base(), 2), HOJE)
    expect(a).not.toBeNull()
    expect(a!.falta).toBeGreaterThan(a!.disponivel)
    expect(a!.disponivel).toBe(3 * 120)
    expect(a!.diasComTempo).toBe(3)
    expect(a!.ate).toBe('2026-12-30')
    expect(a!.recomendacoes[0]).toMatch(/por dia/)
  })

  it('não avisa quando cabe, nem sem horas fixas na rotina', () => {
    expect(avisoDeTempo(comHoras(base(HOJE), 2), HOJE)).toBeNull()
    expect(avisoDeTempo(comHoras(base(HOJE), 8), HOJE)).toBeNull()
    expect(avisoDeTempo(comHoras(base(), 2, { giroLivre: true }), HOJE)).toBeNull()
  })

  it('pausas, horas ajustadas hoje e o dia sem disponibilidade entram na conta', () => {
    const e = comHoras(base(), 2)
    expect(avisoDeTempo({ ...e, folgas: ['2026-12-30'] }, HOJE)!.disponivel).toBe(2 * 120)
    const sem = avisoDeTempo(definirTipoDeDia(e, 'sem', HOJE), HOJE)!
    expect(sem.disponivel).toBe(2 * 120)
    expect(sem.diasComTempo).toBe(2)
    expect(avisoDeTempo(definirTipoDeDia(e, 'cheio', HOJE), HOJE)!.disponivel).toBe(60 + 2 * 120)
  })

  it('sem horas em nenhum dia, recomenda liberar tempo', () => {
    const a = avisoDeTempo(comHoras(base(), 0, { tempoGiroManual: 600 }), HOJE)!
    expect(a.diasComTempo).toBe(0)
    expect(a.recomendacoes[0]).toMatch(/libere horas/)
  })

  it('se a semana de referência já passou, olha os próximos 7 dias', () => {
    const a = avisoDeTempo(comHoras(base('2026-12-10'), 2, { tempoGiroManual: 3000 }), HOJE)!
    expect(a.ate).toBe('2027-01-03')
    expect(a.disponivel).toBe(7 * 120)
  })
})

// ---------------------------------------------------------------- diagnóstico e evolução na matriz

function comEdital(incid: [number, number, number, number] = [6, 3, 1, 0]): { e: EstadoApp; id: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const mk = (n: number, texto: string, i: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid: i })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    log: [],
    editalItens: [mk(1, 'Assunto Alfa', incid[0]), mk(2, 'Assunto Beta', incid[1]), mk(3, 'Assunto Gama', incid[2]), mk(4, 'Assunto Delta', incid[3])],
  }
  return { e, id: m.id }
}
const reg = (materiaId: string, topico: string, resolvidas: number, acertos: number, data = '2026-12-20'): LogQuestao => ({
  id: `${topico}-${data}-${resolvidas}`,
  data,
  materiaId,
  topico,
  resolvidas,
  acertos,
  obs: '',
})

describe('Plano de diagnóstico', () => {
  it('escolhe um assunto sem diagnóstico por matéria, o de maior retorno, dentro da passada de 15 a 60 min', () => {
    const { e, id } = comEdital()
    const planos = planosDeDiagnostico(e, assuntosDoEstado(e, HOJE))
    const daMateria = planos.filter((p) => p.materiaId === id)
    expect(daMateria).toHaveLength(1)
    expect(daMateria[0].item).toBe('Assunto Alfa')
    expect(daMateria[0].questoes).toBe(10)
    expect(daMateria[0].minutos).toBeGreaterThanOrEqual(15)
    expect(daMateria[0].minutos).toBeLessThanOrEqual(60)
    expect(planos.length).toBeLessThanOrEqual(5)
  })

  it('assunto já diagnosticado, sem incidência ou que não cai fica de fora', () => {
    const { e, id } = comEdital()
    const e2 = { ...e, log: [reg(id, 'Assunto Alfa', 30, 24)] }
    expect(planosDeDiagnostico(e2, assuntosDoEstado(e2, HOJE)).find((p) => p.materiaId === id)!.item).toBe('Assunto Beta')
    const sem = comEdital([0, 0, 0, 0])
    expect(planosDeDiagnostico(sem.e, assuntosDoEstado(sem.e, HOJE)).filter((p) => p.materiaId === sem.id)).toEqual([])
  })

  it('faltam só as questões que restam para o diagnóstico', () => {
    const { e, id } = comEdital()
    const e2 = { ...e, log: [reg(id, 'Assunto Alfa', 3, 2)] }
    const p = planosDeDiagnostico(e2, assuntosDoEstado(e2, HOJE)).find((x) => x.materiaId === id)!
    expect(p.item).toBe('Assunto Alfa')
    expect(p.resolvidas).toBe(3)
    expect(p.questoes).toBe(7)
  })
})

describe('Evolução entre os grupos da matriz', () => {
  it('sem registro no começo do período, avisa e não supõe nada', () => {
    const { e } = comEdital()
    const ev = evolucaoDaMatriz(e, HOJE, 30)
    expect(ev.semHistorico).toBe(true)
    expect(ev.movimentos).toEqual([])
  })

  it('mostra quem mudou de grupo pelo histórico do Log', () => {
    const { e, id } = comEdital([70, 30, 0, 0])
    // Há 40 dias Alfa estava fraco; depois ficou forte. Beta só ganhou questões agora.
    const log = [reg(id, 'Assunto Alfa', 40, 14, '2026-11-10'), reg(id, 'Assunto Alfa', 200, 190, '2026-12-20')]
    const e2 = { ...e, log }
    const ev = evolucaoDaMatriz(e2, HOJE, 30)
    expect(ev.semHistorico).toBe(false)
    const alfa = ev.movimentos.find((m) => m.assunto.n === 1)!
    expect(alfa.de).toBe('desenvolver')
    expect(alfa.para).toBe('manter')
    expect(alfa.sentido).toBe('melhorou')
    expect(ev.antes.get(`${id}-1`)).toBe('desenvolver')
    // Quem não mudou de grupo não aparece.
    expect(ev.movimentos.find((m) => m.assunto.n === 2)).toBeUndefined()
    expect(grupoDoAssunto(assuntosDoEstado(e2, HOJE).get(id)!.assuntos[0])).toBe('manter')
  })

  it('assunto que piorou é marcado como piorou', () => {
    const { e, id } = comEdital([70, 30, 0, 0])
    const log = [reg(id, 'Assunto Alfa', 60, 56, '2026-11-10'), reg(id, 'Assunto Alfa', 60, 12, '2026-12-20')]
    const ev = evolucaoDaMatriz({ ...e, log }, HOJE, 30)
    const alfa = ev.movimentos.find((m) => m.assunto.n === 1)
    expect(alfa?.sentido).toBe('piorou')
  })
})
