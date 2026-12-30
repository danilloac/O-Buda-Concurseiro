import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { fecharGiro, resumoDoGiro } from './giro'
import { totais } from './log'
import { duracaoMedia, linhasDoHistorico } from './historico'

describe('Histórico dos ciclos', () => {
  const e = estadoInicial()
  const r = resumoDoGiro(e)
  const linhas = linhasDoHistorico(e, '2026-11-30', r.concluidas, r.totalMaterias)

  it('traz os 6 ciclos da planilha e o ciclo 7 em andamento', () => {
    expect(linhas.map((l) => l.numero)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(linhas[2]).toMatchObject({ dias: 12, concluidas: 11, erros: '9 dias', revisao: '11 dias' })
    expect(linhas[0].dias).toBeNull()
    expect(linhas[6]).toMatchObject({ emAndamento: true, concluidas: 1, totalMaterias: 16, erros: '0 min', revisao: '0 min' })
  })

  it('cada questão do Log cai em um só ciclo', () => {
    expect(linhas.reduce((s, l) => s + l.questoes, 0)).toBe(totais(e.log).resolvidas)
  })

  it('duração média dos ciclos fechados com início conhecido', () => {
    expect(duracaoMedia(linhas)).toBeCloseTo((7 + 12 + 6 + 8 + 6) / 5)
  })

  it('fechar o ciclo guarda as matérias concluídas e os minutos', () => {
    const f = fecharGiro(e, '2026-12-04')
    expect(f.historico.at(-1)).toMatchObject({ numero: 7, concluidas: 1, totalMaterias: 16, minutos: 65 })
    expect(f.giro.numero).toBe(8)
    const l = linhasDoHistorico(f, '2026-12-04', 0, 16)
    expect(l.at(-2)).toMatchObject({ erros: '0 min', revisao: '0 min' })
  })
})
