import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { linhasDoEdital, ordenarItens, passaNoFiltro, prioridadeDoGrupo, resumoDoEdital } from './editalInteligente'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import type { EstadoApp, ItemEdital } from './tipos'

const HOJE = '2026-12-28'

function comEdital(): { e: EstadoApp; id: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    log: [],
    edital: {},
    editalItens: [item(1, 'Alfa', 6), item(2, 'Beta', 3), item(3, 'Gama', 1)],
  }
  return { e, id: m.id }
}
const log = (materiaId: string, topico: string, resolvidas: number, acertos: number) => ({ id: `${topico}${resolvidas}`, data: '2026-12-20', materiaId, topico, resolvidas, acertos, obs: '' })

describe('edital inteligente', () => {
  it('sem registros, tudo é não visto e sem tempo nem revisão', () => {
    const { e } = comEdital()
    const l = linhasDoEdital(e, HOJE)
    expect(l.size).toBe(3)
    for (const x of l.values()) {
      expect(x.aprendizado).toBe('nao-visto')
      expect(x.minutos).toBe(0)
      expect(x.revisoes).toBe(0)
    }
  })

  it('estudado é o status marcado; aprendido exige domínio confiável na meta', () => {
    const { e, id } = comEdital()
    const e2: EstadoApp = { ...e, edital: { '2': 'Teoria' }, log: [log(id, 'Alfa', 60, 58), log(id, 'Gama', 3, 3)] }
    const l = linhasDoEdital(e2, HOJE)
    expect(l.get(1)!.aprendizado).toBe('aprendido')
    expect(l.get(2)!.aprendizado).toBe('estudado')
    // 3 questões certas ainda é provisório: nunca vira aprendido
    expect(l.get(3)!.aprendizado).toBe('estudado')
    expect(l.get(3)!.assunto.provisorio).toBe(true)
  })

  it('soma o tempo das sessões e as revisões pendentes do item, com as atrasadas', () => {
    const { e, id } = comEdital()
    const e2: EstadoApp = {
      ...e,
      sessoes: [
        { id: 's1', data: '2026-12-20', materiaId: id, frente: 'nucleo', minutos: 30, topico: 'Alfa', obs: '', origem: 'registro', giro: 1 },
        { id: 's2', data: '2026-12-21', materiaId: id, frente: 'nucleo', minutos: 15, topico: 'Alfa', obs: '', origem: 'registro', giro: 1 },
        { id: 's3', data: '2026-12-21', materiaId: id, frente: 'nucleo', minutos: 99, topico: '', obs: '', origem: 'registro', giro: 1 },
      ],
      agendadas: [
        { id: 'a1', materiaId: id, topico: 'Alfa', estudadoEm: '2026-12-20', data: '2026-12-21', intervalo: 1, status: 'pendente' },
        { id: 'a2', materiaId: id, topico: 'Alfa', estudadoEm: '2026-12-20', data: '2026-12-30', intervalo: 7, status: 'pendente' },
        { id: 'a3', materiaId: id, topico: 'Alfa', estudadoEm: '2026-12-20', data: '2026-12-22', intervalo: 2, status: 'feita' },
      ],
    }
    const x = linhasDoEdital(e2, HOJE).get(1)!
    expect(x.minutos).toBe(45)
    expect(x.revisoes).toBe(2)
    expect(x.revisoesAtrasadas).toBe(1)
    expect(x.diasSemEstudar).toBe(7)
    expect(x.aprendizado).toBe('estudado')
  })

  it('ordena por pontos possíveis e filtra por prioridade e revisão sem perder itens', () => {
    const { e, id } = comEdital()
    const e2: EstadoApp = { ...e, log: [log(id, 'Alfa', 40, 38)] }
    const linhas = linhasDoEdital(e2, HOJE)
    const itens = e2.editalItens
    const porPontos = ordenarItens(itens, 'pontos', linhas).map((i) => i.n)
    expect(porPontos).toHaveLength(3)
    const g = (n: number) => linhas.get(n)!.assunto.ganho
    expect(g(porPontos[0])).toBeGreaterThanOrEqual(g(porPontos[1]))
    expect(ordenarItens(itens, 'edital', linhas)).toBe(itens)
    expect(passaNoFiltro(linhas.get(1), 'todos')).toBe(true)
    expect(passaNoFiltro(undefined, 'aprendidos')).toBe(false)
    expect(passaNoFiltro(linhas.get(1), 'revisao')).toBe(false)
  })

  it('resume o edital e mapeia o grupo da matriz em prioridade', () => {
    const { e, id } = comEdital()
    const e2: EstadoApp = { ...e, log: [log(id, 'Alfa', 60, 58)], edital: { '2': 'Questões' } }
    const l = linhasDoEdital(e2, HOJE)
    const r = resumoDoEdital(e2.editalItens, l)
    expect(r.total).toBe(3)
    expect(r.aprendidos + r.soEstudados + r.naoVistos).toBe(3)
    expect(r.aprendidos).toBe(1)
    expect(prioridadeDoGrupo('desenvolver')).toBe('alta')
    expect(prioridadeDoGrupo('manter')).toBe('manutencao')
    expect(prioridadeDoGrupo('sem-incidencia')).toBe('sem-dados')
  })
})
