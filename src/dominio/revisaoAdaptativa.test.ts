import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { agendarRevisoes, concluirPelaSessao, marcarAgendada } from './agendadas'
import { fatorDaRevisao } from './revisaoAdaptativa'
import type { EstadoApp } from './tipos'

const base = (acertos: number, resolvidas: number, extra: Partial<EstadoApp> = {}): EstadoApp => {
  const e = agendarRevisoes(estadoInicial(), { materiaId: 'bd', topico: 'SQL', estudadoEm: '2026-12-01', intervalos: [1, 7, 30, 60] })
  return { ...e, provas: [], ...extra, log: [{ id: 'l1', data: '2026-12-02', materiaId: 'bd', topico: 'SQL', resolvidas, acertos, obs: '' }] } as EstadoApp
}
const datas = (e: EstadoApp) => e.agendadas.map((r) => r.data)
const feita1 = (e: EstadoApp) => marcarAgendada(e, e.agendadas[0].id, 'feita', '2026-12-02')

describe('revisões adaptativas', () => {
  it('bom desempenho estica os próximos prazos', () => {
    const e = feita1(base(18, 20))
    // fator 1,5: 6 dias → 9, 29 → 44, 59 → 89 a partir de 02/12
    expect(datas(e)).toEqual(['2026-12-02', '2026-12-11', '2027-01-15', '2027-03-01'])
    expect(e.agendadas[1].dataOriginal).toBe('2026-12-08')
    expect(e.agendadas[1].motivo).toContain('90% de acerto em 20 questões')
  })

  it('mau desempenho encurta', () => {
    const e = feita1(base(6, 20))
    expect(datas(e).slice(1)).toEqual(['2026-12-05', '2026-12-17', '2027-01-01'])
  })

  it('poucas questões: mantém o padrão e avisa que é provisório', () => {
    const e = feita1(base(2, 2))
    expect(datas(e)).toEqual(['2026-12-02', '2026-12-08', '2026-12-31', '2027-01-30'])
    expect(fatorDaRevisao(e, e.agendadas[0], '2026-12-02').provisorio).toBe(true)
    expect(e.agendadas[1].motivo).toBeUndefined()
  })

  it('erro recorrente e incidência alta aproximam, baixa afasta', () => {
    const topicos = (recorrentes: number, incidencia: 'Alta' | 'Baixa') =>
      ({ errosTec: { leitura: '2026-12-01', materias: [], topicos: [{ materiaId: 'bd', topico: 'SQL', noCaderno: 3, recorrentes, incidencia, refeitasAcertos: 0, refeitasErros: 0 }] } }) as unknown as Partial<EstadoApp>
    const f = (r: number, i: 'Alta' | 'Baixa') => fatorDaRevisao(base(18, 20, topicos(r, i)), base(18, 20).agendadas[0], '2026-12-02').fator
    expect(f(2, 'Alta')).toBeCloseTo(1.5 * 0.8 * 0.9)
    expect(f(0, 'Baixa')).toBeCloseTo(1.5 * 1.15)
  })

  it('a última revisão cabe antes da prova', () => {
    const e0 = base(18, 20)
    const e = feita1({ ...e0, provas: [{ id: 'p', nome: e0.parametros.concurso, banca: 'X', data: '2027-01-10' }] })
    const [, a, b] = datas(e)
    expect(a).toBe('2026-12-11')
    expect(b).toBe('2027-01-08') // 15/01 passaria da prova de 10/01: vai para 2 dias antes
    expect(e.agendadas[2].motivo).toContain('antes da prova')
    // a última não cabe mais: fica ignorada, com o motivo, e dá para desfazer
    expect(e.agendadas[3]).toMatchObject({ status: 'ignorada', dataOriginal: '2027-01-30' })
  })

  it('a sessão de revisão também reajusta, e ignorar não mexe', () => {
    const e = concluirPelaSessao(base(18, 20), 'bd', 'sql', '2026-12-02')
    expect(datas(e)[1]).toBe('2026-12-11')
    const i = marcarAgendada(base(18, 20), base(18, 20).agendadas[0].id, 'ignorada', '2026-12-02')
    expect(datas(i)).toEqual(datas(base(18, 20)))
  })

  it('não mexe nas revisões de outro tópico nem nas já feitas', () => {
    let e = base(18, 20)
    e = agendarRevisoes(e, { materiaId: 'bd', topico: 'Oracle', estudadoEm: '2026-12-01', intervalos: [1, 7] })
    const antes = e.agendadas.filter((r) => r.topico === 'Oracle').map((r) => r.data)
    e = feita1(e)
    expect(e.agendadas.filter((r) => r.topico === 'Oracle').map((r) => r.data)).toEqual(antes)
    expect(e.agendadas[0].status).toBe('feita')
  })
})
