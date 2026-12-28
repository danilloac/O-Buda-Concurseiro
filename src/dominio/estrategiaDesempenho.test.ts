import { describe, expect, it } from 'vitest'
import { assuntosDoEstado, grupoDoAssunto } from './dominioAssunto'
import { mapaDePrioridades, QUADRANTES, quadranteDoGrupo } from './mapaPrioridades'
import { acertoDaVisao, dominioDasMaterias, janelaDaVisao } from './visaoDesempenho'
import { comTrt4, comTrt8, HOJE, plano } from './concursos.test.helpers'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp, LogQuestao } from './tipos'

const prova = (id: string, data: string, contagens: Record<number, number>): ProvaAnterior => ({
  id, concurso: '', banca: 'FCC', orgao: '', cargo: '', data, total: Object.values(contagens).reduce((a, b) => a + b, 0),
  anuladas: 0, anuladasNasContagens: 'nao', fonte: 'fixture', contagens, ativa: true, adicionadaEm: '2026-12-01',
})
const reg = (id: string, materiaId: string, data: string, resolvidas: number, acertos: number, topico = ''): LogQuestao => ({ id, data, materiaId, topico, resolvidas, acertos, obs: '' })

const completo = (): EstadoApp => {
  const e0 = comTrt8(comTrt4(plano()))
  const n = (m: string) => e0.editalItens.filter((i) => i.materiaId === m).map((i) => i.n)
  const [p1, p2] = n('port')
  const [d1] = n('dir')
  const [t1, t2] = n('ti')
  const log = [
    ...e0.log,
    reg('l1', 'port', '2026-12-26', 12, 4, 'Sintaxe'),
    reg('l2', 'port', '2026-12-26', 12, 11, 'Ortografia'),
    reg('l3', 'dir', '2026-12-26', 12, 5, 'Constitucional'),
    reg('l4', 'ti', '2026-12-27', 12, 11, 'Redes'),
    reg('l5', 'ti', '2026-12-27', 12, 5, 'Segurança'),
  ]
  const incid: Record<string, number> = { Sintaxe: 8, Ortografia: 3, Constitucional: 6, Administrativo: 1, Redes: 9, Segurança: 2 }
  const editalItens = e0.editalItens.map((i) => (incid[i.item] !== undefined ? { ...i, incid: incid[i.item] } : i))
  return { ...e0, log, editalItens, provasAnteriores: [prova('a', '2025-06-01', { [p1]: 6, [p2]: 1, [d1]: 5, [t1]: 8, [t2]: 3 }), prova('b', '2026-03-01', { [p1]: 5, [d1]: 4, [t1]: 6 })] }
}
const vazio = (): EstadoApp => ({ ...plano(), log: [], provasAnteriores: undefined })

describe('mapa de prioridades', () => {
  it('quadrante vem do grupo do motor e a posição respeita a metade de cada quadrante', () => {
    const e = completo()
    const todos = [...assuntosDoEstado(e, HOJE).values()].flatMap((d) => d.assuntos)
    const mapa = mapaDePrioridades(todos)
    expect(mapa.pontos.length + mapa.semDados.length).toBe(todos.length)
    expect(mapa.pontos.length).toBeGreaterThan(0)
    for (const p of mapa.pontos) {
      expect(p.quadrante).toBe(quadranteDoGrupo(grupoDoAssunto(p.assunto)))
      const q = QUADRANTES.find((x) => x.id === p.quadrante)!
      const direita = q.grupo === 'desenvolver' || q.grupo === 'condicionada'
      const cima = q.grupo === 'desenvolver' || q.grupo === 'manter'
      expect(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).toBe(true)
      expect(p.x >= 0.5).toBe(direita)
      expect(p.y >= 0.5).toBe(cima)
    }
  })
  it('sem dados nenhum assunto ganha posição: tudo vai para a lista à parte', () => {
    const todos = [...assuntosDoEstado(vazio(), HOJE).values()].flatMap((d) => d.assuntos)
    const mapa = mapaDePrioridades(todos)
    expect(mapa.pontos).toEqual([])
    expect(mapa.semDados.length).toBe(todos.length)
    expect(mapaDePrioridades([])).toEqual({ pontos: [], semDados: [] })
  })
  it('assunto sem diagnóstico não entra no mapa mesmo com incidência conhecida', () => {
    const e = { ...completo(), log: [reg('x', 'ti', '2026-12-20', 2, 1, 'Redes')] }
    const todos = [...assuntosDoEstado(e, HOJE).values()].flatMap((d) => d.assuntos)
    const mapa = mapaDePrioridades(todos)
    for (const s of mapa.semDados) expect(['Não diagnosticado'].includes(s.assunto.dominio.estado) || s.assunto.incidencia.desconhecida || s.assunto.incidencia.esperado === null).toBe(true)
    for (const p of mapa.pontos) expect(p.assunto.dominio.estado).not.toBe('Não diagnosticado')
  })
})

describe('visão do desempenho', () => {
  it('janelas de 7 dias, 30 dias e ciclo', () => {
    const e = completo()
    expect(janelaDaVisao(e, HOJE, 7)).toMatchObject({ de: '2026-12-22', ate: HOJE })
    expect(janelaDaVisao(e, HOJE, 30).de).toBe('2026-11-29')
    expect(janelaDaVisao(e, HOJE, 'ciclo')).toMatchObject({ de: e.giro.inicio, ate: HOJE })
    expect(janelaDaVisao({ giro: { ...e.giro, inicio: '' } }, HOJE, 'ciclo').de).toBe(HOJE)
  })
  it('sem questões no período o acerto é nulo, nunca 0%', () => {
    const e = { ...completo(), log: [reg('z', 'port', '2026-10-01', 10, 8)] }
    for (const p of [7, 30, 'ciclo'] as const) {
      const a = acertoDaVisao(e, HOJE, p)
      expect(a.medida.valor).toBeNull()
      expect(a.medida.n).toBe(0)
    }
    expect(acertoDaVisao(vazio(), HOJE, 7).medida.valor).toBeNull()
  })
  it('acerto do ciclo conta só as questões desde o início do ciclo', () => {
    const e = { ...completo(), log: [reg('a', 'port', '2026-11-20', 10, 1), reg('b', 'port', '2026-12-10', 10, 8), reg('c', 'dir', '2026-12-20', 10, 6)] }
    const a = acertoDaVisao(e, HOJE, 'ciclo')
    expect(a.medida).toEqual({ valor: 14 / 20, n: 20 })
    expect(a.comparacao).toBeNull()
  })
  it('domínio das matérias: pouca amostra fica sem diagnóstico, à parte', () => {
    const e = { ...completo(), log: [reg('a', 'port', '2026-12-20', 40, 10), reg('b', 'dir', '2026-12-20', 40, 36), reg('c', 'mat', '2026-12-20', 2, 2)] }
    const d = dominioDasMaterias(e, HOJE)
    expect(d.total).toBe(4)
    expect(d.semDiagnostico.map((l) => l.materia.id).sort()).toEqual(['mat', 'ti'])
    expect(d.diagnosticadas).toBe(2)
    expect(d.atencao.map((l) => l.materia.id)).toEqual(['port'])
    expect(d.naMeta).toBe(1)
    expect(dominioDasMaterias(vazio(), HOJE)).toMatchObject({ diagnosticadas: 0, naMeta: 0, atencao: [] })
  })
})
