import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { lerBackup, montarBackup } from './backup'
import { assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias, pontosPorHora } from './dominioMateria'
import { linhasDoEdital } from './editalInteligente'
import { linhasDoGiro } from './giro'
import { evolucaoPorBancaDoLog } from './indicadores'
import { acoesDosAssuntos } from './matrizAcao'
import type { EstadoApp, LogQuestao } from './tipos'

const HOJE = '2026-12-28'
let n = 0
const linha = (materiaId: string, data: string, resolvidas: number, acertos: number, extra: Partial<LogQuestao> = {}): LogQuestao => ({ id: `p${n++}`, data, materiaId, topico: 'Princípios gerais', resolvidas, acertos, obs: '', ...extra })
function base() {
  const e = estadoInicial()
  const m = e.materias.find((x) => prioridadesDasMaterias(e, linhasDoGiro(e), HOJE).get(x.id)?.questoes) ?? e.materias[0]
  const ee: EstadoApp = {
    ...e,
    giro: { ...e.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    provas: [],
    editalItens: [
      { n: 1, bloco: '', materiaId: m.id, item: 'Princípios gerais', edital: '', nivel: 1, incid: 8 },
      { n: 2, bloco: '', materiaId: m.id, item: 'Controle externo', edital: '', nivel: 1, incid: 8 },
    ],
    equivalencias: { [`${m.id}|Princípios gerais`]: { n: 1, item: 'Princípios gerais', origem: 'manual' } },
    edital: {},
    log: [],
  }
  return { e: ee, m }
}

describe('matriz: próxima ação, tempo e trilha (seção 19)', () => {
  it('cada assunto tem ação, tempo com a fonte e marca o que está na trilha; sem incidência não inventa tempo', () => {
    const { e, m } = base()
    const ee = { ...e, log: [linha(m.id, '2026-12-20', 40, 12)] }
    const acoes = acoesDosAssuntos(ee, assuntosDoEstado(ee, HOJE), HOJE)
    const a1 = acoes.get(`${m.id}-1`)!
    expect(a1.grupo).toBe('desenvolver')
    expect(a1.minutos).toBeGreaterThan(0)
    expect(a1.fonteTempo).toMatch(/plano de recuperação/)
    const a2 = acoes.get(`${m.id}-2`)!
    expect(a2.acao.length).toBeGreaterThan(0)
    const sem = { ...ee, editalItens: ee.editalItens.map(({ incid: _i, ...x }) => x) }
    const s = acoesDosAssuntos(sem, assuntosDoEstado(sem, HOJE), HOJE).get(`${m.id}-1`)!
    expect(s.grupo).toBe('sem-incidencia')
    expect(s.minutos).toBeNull()
  })
})

describe('evolução por banca no Log (seção 20)', () => {
  it('compara cada banca com ela mesma e deixa de fora o que não tem banca', () => {
    const { m } = base()
    const log = [
      linha(m.id, '2026-12-20', 30, 24, { banca: 'FCC' }),
      linha(m.id, '2026-11-20', 30, 15, { banca: 'fcc' }),
      linha(m.id, '2026-12-20', 10, 1, { banca: 'Cebraspe' }),
      linha(m.id, '2026-12-21', 50, 10),
    ]
    const r = evolucaoPorBancaDoLog({ log }, HOJE, 30)
    expect(r.semBanca).toBe(50)
    const fcc = r.bancas.find((b) => b.banca === 'FCC')!
    expect(fcc.comparacao.atual.valor).toBeCloseTo(0.8)
    expect(fcc.comparacao.anterior.valor).toBeCloseTo(0.5)
    expect(fcc.comparacao.variacao).toBeCloseTo(0.3)
    const ceb = r.bancas.find((b) => b.banca === 'Cebraspe')!
    expect(ceb.comparacao.variacao).toBeNull() // amostra pequena: sem variação conclusiva
    expect(ceb.comparacao.aviso).toMatch(/provisória|Sem dados/)
  })
})

describe('progresso do edital pelos registros (seção 21)', () => {
  it('sobe sozinho com questões, diagnóstico e revisão, sem marcar à mão', () => {
    const { e, m } = base()
    const etapa = (x: EstadoApp, n = 1) => linhasDoEdital(x, HOJE).get(n)!
    expect(etapa(e).etapa).toBe('nao-estudado')
    const q = { ...e, log: [linha(m.id, '2026-12-20', 3, 2)] }
    expect(etapa(q).etapa).toBe('questoes')
    expect(etapa(q).marcos.questoes).toBe('auto')
    const d = { ...e, log: [linha(m.id, '2026-12-20', 12, 8)] }
    expect(etapa(d).etapa).toBe('diagnostico')
    const r = { ...d, agendadas: [{ id: 'r1', materiaId: m.id, topico: 'Princípios gerais', estudadoEm: '2026-12-10', data: '2026-12-11', intervalo: 1, status: 'feita' as const, resolvidaEm: '2026-12-11' }] }
    expect(etapa(r).etapa).toBe('revisado')
    expect(etapa(r).marcos.revisado).toBe('auto')
    const bom = { ...e, log: [linha(m.id, '2026-12-20', 30, 29)] }
    expect(['aprendido', 'dominado']).toContain(etapa(bom).etapa)
  })

  it('marcação à mão continua valendo e avisa quando os registros a contradizem', () => {
    const { e, m } = base()
    const manual = { ...e, edital: { 1: 'Teoria' as const } }
    const l = linhasDoEdital(manual, HOJE).get(1)!
    expect(l.etapa).toBe('teoria')
    expect(l.soManual).toBe(true)
    const contra = { ...e, edital: { 1: 'Revisado' as const }, log: [linha(m.id, '2026-12-20', 30, 9)] }
    const c = linhasDoEdital(contra, HOJE).get(1)!
    expect(c.aviso).toMatch(/revisado/)
    expect(c.marcos.revisado).toBe('manual')
  })
})

describe('teste 12: preservação com os campos novos', () => {
  it('migração e backup mantêm chutes, banca e critérios, e o plano não muda sem critérios', () => {
    const { e, m } = base()
    const novo: EstadoApp = {
      ...e,
      log: [linha(m.id, '2026-12-20', 20, 12, { chutes: 3, banca: 'FCC' })],
      parametros: { ...e.parametros, criteriosPrioridade: { recorrentes: 0.5 }, pesosDiagnostico: { chute: 0.25 } },
    }
    const volta = migrar(JSON.parse(JSON.stringify(novo)))
    expect(volta.log).toEqual(novo.log)
    expect(volta.parametros.criteriosPrioridade).toEqual({ recorrentes: 0.5 })
    expect(volta.parametros.pesosDiagnostico).toEqual({ chute: 0.25 })
    const lido = lerBackup(JSON.stringify(montarBackup({ atual: novo, outros: [] })), migrar)
    expect(lido.ok && lido.cofre.atual.log[0].banca).toBe('FCC')
    // Sem critérios definidos, a ordem do dia é a de antes (fator 1 em tudo).
    const sem = { ...e, log: novo.log }
    const zeros = { ...sem, parametros: { ...sem.parametros, criteriosPrioridade: { confianca: 0, recorrentes: 0, semEstudar: 0, proximidade: 0, deficit: 0 } } }
    const a = pontosPorHora(prioridadesDasMaterias(sem, linhasDoGiro(sem), HOJE))
    const b = pontosPorHora(prioridadesDasMaterias(zeros, linhasDoGiro(zeros), HOJE))
    expect([...b]).toEqual([...a])
  })
})
