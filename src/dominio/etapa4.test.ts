import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { qualidadeDosDados } from './qualidadeDados'
import { tempoAteProva, tempoConjunto } from './tempoAteProva'
import { PCT_ERROS_MAX_RETA, PCT_ERROS_MIN_RETA, PCT_ERROS_REVISAO_MAX_RETA, PCT_REVISAO_MAX_RETA, PCT_REVISAO_MIN_RETA, percentuaisDaReta } from './retaFinal'
import { planosEmFoco, tempoDosConcursos } from './multiConcurso'
import type { Cofre } from './planos'
import type { EstadoApp, ItemEdital, Simulado } from './tipos'

const HOJE = '2026-12-28'

function base(prova: string | null = '2027-01-17'): EstadoApp {
  const e = estadoInicial()
  return {
    ...e,
    provas: prova ? [{ id: 'p1', nome: e.parametros.concurso, banca: 'X', data: prova }] : [],
    log: [],
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    folgas: [],
    simulados: [],
    giro: { ...e.giro, inicio: HOJE, marcacoes: {}, errosMin: 0 },
    horasHoje: null,
  }
}

describe('tempo até a prova (seção 23)', () => {
  it('sem prova com data não inventa conta', () => {
    expect(tempoAteProva(base(null), HOJE)).toBeNull()
  })

  it('tempo livre usa só a rotina: pausas e horas ajustadas de hoje entram, o dia da prova não', () => {
    const e = { ...base(), parametros: { ...base().parametros, horasSemana: [1, 1, 1, 1, 1, 1, 1] } }
    const t = tempoAteProva(e, HOJE)!
    // 28/12 a 16/01 (véspera) = 20 dias de 60 min.
    expect(t.disponivel).toBe(20 * 60)
    const comPausa = tempoAteProva({ ...e, folgas: ['2026-12-29', '2026-12-30'] }, HOJE)!
    expect(comPausa.disponivel).toBe(18 * 60)
    const hoje30 = tempoAteProva({ ...e, horasHoje: { data: HOJE, horas: 0, tipo: 'sem' } }, HOJE)!
    expect(hoje30.disponivel).toBe(19 * 60)
  })

  it('quando não cabe, diz o que priorizar e o que fica sem tempo, sem passar do tempo livre', () => {
    // Os mínimos do Ciclo seguem as horas da rotina; as pausas é que tiram o tempo livre.
    const dias = Array.from({ length: 18 }, (_, i) => `2026-12-${String(29 + i).padStart(2, '0')}`).map((d) => (d > '2026-12-31' ? `2027-01-${String(Number(d.slice(8)) - 31).padStart(2, '0')}` : d))
    const e = { ...base(), folgas: dias }
    const t = tempoAteProva(e, HOJE)!
    expect(t.cabe).toBe(false)
    expect(t.necessario).toBeGreaterThan(t.disponivel)
    const usado = t.demandas.reduce((s, d) => s + d.cabe, 0)
    expect(usado).toBeLessThanOrEqual(t.disponivel)
    expect(t.frases.join(' ')).toMatch(/Priorize|Ficam sem tempo/)
    expect(t.frases.join(' ')).not.toMatch(/!/)
  })

  it('simulado sem histórico fica sem estimativa; com histórico usa a duração média real', () => {
    const e = base()
    const sem = tempoAteProva(e, HOJE)!.demandas.find((d) => d.tipo === 'simulado')!
    expect(sem.minutos).toBeNull()
    expect(tempoAteProva(e, HOJE)!.incompleto).toBe(true)
    const s: Simulado = { id: 's', data: '2026-12-20', nome: 'S', banca: 'X', tempoMin: 200, linhas: [] }
    const com = tempoAteProva({ ...e, simulados: [s] }, HOJE)!.demandas.find((d) => d.tipo === 'simulado')!
    expect(com.minutos).toBe(200 * 2) // 20 dias → 2 simulados
  })
})

describe('qualidade dos dados (seção 26)', () => {
  it('sem edital, medidas sem base e confiança "sem base", sem números inventados', () => {
    const e = { ...base(), editalItens: [] as ItemEdital[] }
    const q = qualidadeDosDados(e, HOJE)
    expect(q.medidas.find((m) => m.id === 'incidencia')!.valor).toBeNull()
    expect(q.confianca === 'sem base' || q.confianca === 'baixa').toBe(true)
    expect(q.pendencias[0].acao.rota).toMatch(/^\//)
  })

  it('ordena as pendências pelo impacto e cada uma leva a uma tela', () => {
    const e = estadoInicial()
    const q = qualidadeDosDados({ ...e, log: [] }, HOJE)
    const imp = q.pendencias.map((p) => p.impacto)
    expect(imp).toEqual([...imp].sort((a, b) => b - a))
    for (const p of q.pendencias) expect(p.acao.rota).toMatch(/^\//)
  })
})

describe('reta final: percentuais reais dentro dos limites mostrados na Configuração', () => {
  it('erros e revisão ficam nos limites e juntos até o teto', () => {
    const e = base()
    const r = percentuaisDaReta(e, HOJE, 5)
    expect(r.pctErros).toBeGreaterThanOrEqual(PCT_ERROS_MIN_RETA)
    expect(r.pctErros).toBeLessThanOrEqual(PCT_ERROS_MAX_RETA)
    expect(r.pctRevisao).toBeGreaterThanOrEqual(PCT_REVISAO_MIN_RETA)
    expect(r.pctRevisao).toBeLessThanOrEqual(PCT_REVISAO_MAX_RETA)
    expect(r.pctErros + r.pctRevisao).toBeLessThanOrEqual(PCT_ERROS_REVISAO_MAX_RETA + 1e-9)
  })
})

describe('teste 9: vários concursos não duplicam o tempo', () => {
  it('o tempo do Ciclo fica no plano de origem; o outro plano não ganha minutos', () => {
    const a = { ...base(), planoId: 'a', parametros: { ...base().parametros, concurso: 'TRT 8' } }
    const b = { ...base(), planoId: 'b', parametros: { ...base().parametros, concurso: 'TRT 4' } }
    const m = a.materias[0].id
    const a2: EstadoApp = { ...a, giro: { ...a.giro, marcacoes: { [m]: { nucleo: 40, cauda: 0, revisao: 0, aula: 0 } } } }
    const c: Cofre = { atual: b, outros: [a2], concursos: { emFoco: ['a', 'b'], prioridade: {}, ligacoes: [] } }
    const foco = planosEmFoco(c, HOJE)
    expect(foco).toHaveLength(2)
    const t = tempoDosConcursos(foco)
    expect(t.find((x) => x.id === 'a')!.noCiclo).toBe(40)
    expect(t.find((x) => x.id === 'b')!.noCiclo).toBe(0)
  })
})

describe('seção 23 com vários concursos em foco', () => {
  const dois = (provaA: string, provaB: string | null): Cofre => {
    const a = { ...base(provaA), planoId: 'a', parametros: { ...base(provaA).parametros, concurso: 'TRT 8' } }
    const b = { ...base(provaB), planoId: 'b', parametros: { ...base(provaB).parametros, concurso: 'TRT 4' } }
    return { atual: a, outros: [b], concursos: { emFoco: ['a', 'b'], prioridade: {}, ligacoes: [] } }
  }
  it('soma o que as provas pedem e compara com o tempo livre até cada véspera', () => {
    const t = tempoConjunto(dois('2027-01-17', '2027-01-31'), HOJE)!
    expect(t.linhas.map((l) => l.id)).toEqual(['a', 'b'])
    expect(t.linhas[1].acumulado).toBe(t.linhas[0].necessario + t.linhas[1].necessario)
    expect(t.linhas[1].disponivelAte).toBeGreaterThan(t.linhas[0].disponivelAte)
    expect(t.linhas[0].disponivelAte).toBe(tempoAteProva(dois('2027-01-17', '2027-01-31').atual, HOJE)!.disponivel)
  })
  it('sem dois concursos com data não monta a conta conjunta', () => {
    expect(tempoConjunto(dois('2027-01-17', null), HOJE)).toBeNull()
  })
})
