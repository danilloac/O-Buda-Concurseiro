import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { agendarRevisoes, concluirPelaSessao, gruposAgendadas, marcarAgendada, materiasNosSimulados, salvarSimulado, totaisSimulado } from './agendadas'

describe('revisões agendadas', () => {
  it('cria uma por intervalo e separa por situação', () => {
    let e = agendarRevisoes(estadoInicial(), { materiaId: 'bd', topico: 'SQL', estudadoEm: '2026-12-01', intervalos: [7, 1, 30, 1] })
    expect(e.agendadas.map((r) => r.data)).toEqual(['2026-12-02', '2026-12-08', '2026-12-31'])
    const g = gruposAgendadas(e, '2026-12-08')
    expect([g.atrasadas.length, g.hoje.length, g.proximas.length]).toEqual([1, 1, 1])
    e = marcarAgendada(e, g.hoje[0].id, 'ignorada', '2026-12-08')
    expect(gruposAgendadas(e, '2026-12-08').ignoradas).toHaveLength(1)
  })

  it('a sessão de revisão conclui as vencidas do mesmo tópico', () => {
    let e = agendarRevisoes(estadoInicial(), { materiaId: 'bd', topico: 'SQL', estudadoEm: '2026-12-01', intervalos: [1, 7] })
    e = agendarRevisoes(e, { materiaId: 'bd', topico: 'Oracle', estudadoEm: '2026-12-01', intervalos: [1] })
    const n = concluirPelaSessao(e, 'bd', 'sql', '2026-12-03')
    expect(n.agendadas.map((r) => r.status)).toEqual(['feita', 'pendente', 'pendente'])
    // sem tópico: não conclui tudo, só o que cabe no tempo (sem minutos informados, uma)
    expect(concluirPelaSessao(e, 'bd', '', '2026-12-03').agendadas.filter((r) => r.status === 'feita')).toHaveLength(1)
    expect(concluirPelaSessao(e, 'bd', '', '2026-12-03', 120).agendadas.filter((r) => r.status === 'feita')).toHaveLength(2)
    expect(concluirPelaSessao(e, 'outra', '', '2026-12-03')).toBe(e)
  })
})

describe('simulados', () => {
  it('soma pontos com peso e acerto por matéria', () => {
    const linhas = [
      { materiaId: 'a', peso: 1, questoes: 20, certas: 15 },
      { materiaId: 'b', peso: 2, questoes: 10, certas: 12 }, // certas acima do total é cortado
      { materiaId: 'c', peso: 1, questoes: 0, certas: 0 },
    ]
    const t = totaisSimulado({ linhas })
    expect(t).toMatchObject({ questoes: 30, certas: 25, erradas: 5, pontos: 35, pontosMax: 40 })
    const e = salvarSimulado(estadoInicial(), { data: '2026-12-04', nome: 'S1', banca: 'FCC', tempoMin: 240, linhas })
    expect(e.simulados[0].linhas).toHaveLength(2)
    expect(materiasNosSimulados(e)[0].materiaId).toBe('a')
  })
})
