import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import {
  adicionarNaRevisao,
  desempenhoNoLog,
  estaNaRevisao,
  fecharRevisoesNaMeta,
  mudarStatus,
  removerDaRevisao,
  sugestoesDeRevisao,
} from './revisao'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

describe('fila de revisão', () => {
  it('calcula o % acumulado do tópico a partir do Log', () => {
    const e = estadoInicial()
    const d = desempenhoNoLog(e.log, 'sistemas-op', 'Unix e Linux')
    expect(d.resolvidas).toBe(10)
    expect(d.pct).toBeCloseTo(0.4) // semente fictícia: 40%
    expect(d.ultimo).toBe('2026-11-20') // último registro da semente fictícia
  })

  it('compreendido sai da fila e guarda a data e o ciclo', () => {
    let e = estadoInicial()
    const id = e.revisao[0].id
    e = mudarStatus(e, id, 'Compreendido', '2026-11-27')
    const t = e.revisao.find((x) => x.id === id)!
    expect(t).toMatchObject({ status: 'Compreendido', concluidoEm: '2026-11-27', concluidoNoGiro: 7 })
    expect(estaNaRevisao(e.revisao, t.materia, t.topico)).toBe(false)
  })

  it('não duplica e reabre um tópico compreendido', () => {
    let e = estadoInicial()
    const n = e.revisao.length
    e = adicionarNaRevisao(e, { materia: 'Redes', topico: 'Máscara e Endereçamento IP' }, HOJE_TESTE)
    expect(e.revisao).toHaveLength(n)
    const id = e.revisao[0].id
    e = mudarStatus(e, id, 'Compreendido', '2026-11-27')
    e = adicionarNaRevisao(e, { materia: e.revisao[0].materia, topico: e.revisao[0].topico }, '2026-12-10')
    expect(e.revisao).toHaveLength(n)
    expect(e.revisao[0]).toMatchObject({ status: 'Não compreendido', entrouEm: '2026-12-10' })
    e = removerDaRevisao(e, id)
    expect(e.revisao).toHaveLength(n - 1)
  })

  it('sugere tópicos que batem os critérios e não estão na fila', () => {
    const e = estadoInicial()
    const s = sugestoesDeRevisao(e)
    expect(s.length).toBeGreaterThan(0)
    for (const x of s) {
      expect(x.resolvidas >= 10 ? x.pct < 0.7 : x.pct < 0.4).toBe(true)
      expect(estaNaRevisao(e.revisao, x.materia, x.topico)).toBe(false)
    }
  })

  it('compreendido só volta a ser sugerido depois de 2 ciclos', () => {
    let e = estadoInicial()
    // Unix e Linux: 40% com 10 questões, bate o critério
    const id = e.revisao.find((t) => t.topico === 'Unix e Linux')!.id
    e = mudarStatus(e, id, 'Compreendido', '2026-11-27')
    expect(sugestoesDeRevisao(e).some((x) => x.topico === 'Unix e Linux')).toBe(false)
    e = { ...e, giro: { ...e.giro, numero: e.giro.numero + 2 } }
    expect(sugestoesDeRevisao(e).some((x) => x.topico === 'Unix e Linux')).toBe(true)
  })

  describe('sai sozinho ao chegar a 70%', () => {
    const comTopico = (resolvidas: number, acertos: number) => {
      let e = estadoInicial()
      e = { ...e, revisao: [], log: [] }
      e = adicionarNaRevisao(e, { materia: e.materias[0].nome, topico: 'JPA' }, '2026-11-24')
      return {
        ...e,
        log: [{ id: 'l1', data: '2026-12-05', materiaId: e.materias[0].id, topico: 'JPA', resolvidas, acertos, obs: 'Tec (planilha)' }],
      }
    }

    it('fecha o tópico com 72% e guarda o acerto, mesmo marcado recorrente', () => {
      let e = comTopico(25, 18)
      e = { ...e, revisao: e.revisao.map((t) => ({ ...t, recorrente: true })) }
      const f = fecharRevisoesNaMeta(e, '2026-12-05')
      expect(f.revisao[0]).toMatchObject({ status: 'Compreendido', concluidoEm: '2026-12-05', concluidoNoGiro: e.giro.numero })
      expect(f.revisao[0].saiuComAcerto).toBeCloseTo(0.72)
    })

    it('mantém abaixo de 70% ou com menos de 5 questões', () => {
      const abaixo = comTopico(10, 6)
      expect(fecharRevisoesNaMeta(abaixo, '2026-12-05')).toBe(abaixo)
      const poucas = comTopico(4, 4)
      expect(fecharRevisoesNaMeta(poucas, '2026-12-05')).toBe(poucas)
    })

    it('devolvido à mão para a fila não sai sozinho', () => {
      let e = fecharRevisoesNaMeta(comTopico(25, 18), '2026-12-05')
      e = mudarStatus(e, e.revisao[0].id, 'Parcialmente compreendido', '2026-12-05')
      expect(e.revisao[0].fixoNaFila).toBe(true)
      expect(fecharRevisoesNaMeta(e, '2026-12-05')).toBe(e)
    })

    it('posto à mão já com 70%+ fica na fila', () => {
      let e = estadoInicial()
      e = { ...e, revisao: [], log: [{ id: 'l1', data: '2026-12-05', materiaId: e.materias[0].id, topico: 'JPA', resolvidas: 20, acertos: 18, obs: '' }] }
      e = adicionarNaRevisao(e, { materia: e.materias[0].nome, topico: 'JPA' }, '2026-12-05')
      expect(e.revisao[0].fixoNaFila).toBe(true)
      expect(fecharRevisoesNaMeta(e, '2026-12-05')).toBe(e)
    })
  })
})
