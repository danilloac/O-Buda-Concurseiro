import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { linhasDoGiro, planoDoDia } from './giro'
import {
  retaFinalDe,
  situacaoDoSimulado,
  percentuaisDaReta,
  PCT_ERROS_MIN_RETA,
  PCT_ERROS_MAX_RETA,
  PCT_REVISAO_MIN_RETA,
  PCT_REVISAO_MAX_RETA,
  PCT_ERROS_REVISAO_MAX_RETA,
} from './retaFinal'
import { frasesDaReta } from './tenhoMinutos'
import { prioridadesDasMaterias, pontosPorHora } from './dominioMateria'
import { lerBackup, montarBackup } from './backup'
import { definirPareiEm, pareiEmDe } from './pareiEm'
import { msAteProximoEvento, novoRelogio, iniciar } from './foco'
import type { EstadoApp } from './tipos'

const base = (): EstadoApp => {
  const e = estadoInicial()
  return {
    ...e,
    parametros: { ...e.parametros, concurso: 'TRT 8' },
    giro: { ...e.giro, inicio: '2026-12-14', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
  }
}

describe('reta final', () => {
  it('liga só nas últimas semanas antes da prova do plano', () => {
    const e = base() // prova em 17/01/2027
    expect(retaFinalDe(e, '2026-12-21')).toBeNull() // 27 dias
    expect(retaFinalDe(e, '2026-12-27')?.dias).toBe(21)
    expect(retaFinalDe(e, '2027-01-10')?.dias).toBe(7)
    expect(retaFinalDe(e, '2027-01-16')).toBeNull() // véspera tem mensagem própria
    expect(retaFinalDe(e, '2027-01-18')).toBeNull() // passou
  })

  it('pode ser desligada e ter outro número de dias', () => {
    const e = base()
    expect(retaFinalDe({ ...e, parametros: { ...e.parametros, retaFinal: false } }, '2027-01-05')).toBeNull()
    expect(retaFinalDe({ ...e, parametros: { ...e.parametros, diasRetaFinal: 10 } }, '2027-01-01')).toBeNull()
    expect(retaFinalDe({ ...e, parametros: { ...e.parametros, diasRetaFinal: 10 } }, '2027-01-08')?.dias).toBe(9)
  })

  it('o plano do dia dá mais tempo a erros e revisão, mantendo o balanceamento', () => {
    const e = base()
    const longe = planoDoDia(e, 4, linhasDoGiro(e), 0, undefined, '2026-12-21')
    const reta = planoDoDia(e, 4, linhasDoGiro(e), 0, undefined, '2027-01-05')
    expect(reta.erros).toBeGreaterThan(longe.erros)
    expect(reta.revisao).toBeGreaterThanOrEqual(longe.revisao)
    expect(reta.materias.length).toBeLessThanOrEqual(5)
    for (const m of reta.materias) {
      expect(m.minutos).toBeLessThanOrEqual(60)
      expect(m.minutos).toBeGreaterThanOrEqual(15)
    }
    expect(reta.ineditas).toBeLessThan(longe.ineditas)
  })

  it('as matérias novas vêm pela Zona de pontos', () => {
    const e = base()
    const reta = planoDoDia(e, 2, linhasDoGiro(e), 0, undefined, '2027-01-05')
    expect(reta.materias.length).toBeGreaterThan(0)
    // As de maior peso entram antes das de menor peso.
    const peso = (id: string) => {
      const m = e.materias.find((x) => x.id === id)!
      return (m.questoesProva ?? m.itensEdital) * m.pesoBloco
    }
    const primeira = peso(reta.materias[0].materia.id)
    const maior = Math.max(...linhasDoGiro(e).map((l) => peso(l.materia.id)))
    expect(primeira).toBeGreaterThan(0)
    expect(maior).toBeGreaterThanOrEqual(primeira)
  })

  it('erros e revisão variam com o que está pendente, dentro dos limites', () => {
    const e = base()
    const vazio = percentuaisDaReta({ ...e, errosTec: undefined as never, agendadas: [] }, '2027-01-01', 16)
    expect(vazio.pctErros).toBeCloseTo(PCT_ERROS_MIN_RETA)
    expect(vazio.pctRevisao).toBeCloseTo(PCT_REVISAO_MIN_RETA)
    const agendadas = Array.from({ length: 20 }, (_, i) => ({
      id: `a${i}`, materiaId: e.materias[0].id, topico: 't', estudadoEm: '2026-12-01', data: '2026-12-20', intervalo: 7, status: 'pendente' as const,
    }))
    const errosTec = { leitura: '2026-12-27', materias: [{ materiaId: e.materias[0].id, noCaderno: 90, pctProva: 0.1, recorrentes: 50, acertoRefazer: null }], topicos: [] }
    const cheio = percentuaisDaReta({ ...e, agendadas, errosTec }, '2027-01-01', 3)
    expect(cheio.pctRevisao).toBeLessThanOrEqual(PCT_REVISAO_MAX_RETA + 1e-9)
    expect(cheio.pctErros).toBeLessThanOrEqual(PCT_ERROS_MAX_RETA + 1e-9)
    expect(cheio.pctErros).toBeGreaterThanOrEqual(PCT_ERROS_MIN_RETA)
    expect(cheio.pctErros + cheio.pctRevisao).toBeLessThanOrEqual(PCT_ERROS_REVISAO_MAX_RETA + 1e-9)
    expect(cheio.pctRevisao).toBeGreaterThan(vazio.pctRevisao)
    const ultima = percentuaisDaReta({ ...e, errosTec: undefined as never, agendadas: [] }, '2027-01-12', 5)
    expect(ultima.pctRevisao).toBeCloseTo(PCT_REVISAO_MIN_RETA + 0.05)
  })

  it('a matéria de maior retorno por hora entra primeiro, sem regra fixa para conteúdo novo', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const alvo = linhas[linhas.length - 1].materia.id
    const mapa = new Map(linhas.map((l) => [l.materia.id, l.materia.id === alvo ? 100 : 1]))
    const reta = planoDoDia(e, 1, linhas, 0, undefined, '2027-01-05', mapa)
    expect(reta.materias[0].materia.id).toBe(alvo)
  })

  it('explica no Por que esta se conteúdo novo vale a pena', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const pr = prioridadesDasMaterias(e, linhas, '2027-01-05')
    const reta = retaFinalDe(e, '2027-01-05')!
    const id = linhas[0].materia.id
    const frases = frasesDaReta(reta, id, pr)
    expect(frases[0]).toContain('Reta final')
    expect(pontosPorHora(pr).size).toBe(linhas.length)
  })

  it('pede simulado depois de uma semana sem fazer', () => {
    const e = base()
    expect(situacaoDoSimulado(e, '2027-01-05')).toEqual({ desde: null, precisa: true })
    const com = { ...e, simulados: [{ id: 's', data: '2027-01-01', nome: 'x', banca: '', tempoMin: 0, linhas: [] }] }
    expect(situacaoDoSimulado(com, '2027-01-05')).toEqual({ desde: 4, precisa: false })
    expect(situacaoDoSimulado(com, '2027-01-10').precisa).toBe(true)
  })
})

describe('backup', () => {
  it('baixa e restaura o mesmo cofre', () => {
    const e = base()
    const arq = montarBackup({ atual: e, outros: [] })
    const r = lerBackup(JSON.stringify(arq), migrar)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.cofre.atual.materias.length).toBe(e.materias.length)
      expect(r.resumo.planos[0].materias).toBe(e.materias.length)
    }
  })
  it('recusa arquivo que não é backup', () => {
    expect(lerBackup('não é json', migrar).ok).toBe(false)
    expect(lerBackup('{"a":1}', migrar).ok).toBe(false)
    expect(lerBackup('[1,2]', migrar).ok).toBe(false)
  })
})

describe('parei em', () => {
  it('grava, troca e apaga por matéria', () => {
    const e = base()
    const id = e.materias[0].id
    const a = definirPareiEm(e, id, '  cap. 3,   art. 54 ', '2026-12-21')
    expect(pareiEmDe(a, id)).toEqual({ texto: 'cap. 3, art. 54', em: '2026-12-21' })
    expect(pareiEmDe(a, e.materias[1].id)).toBeNull()
    const b = definirPareiEm(a, id, '', '2026-12-22')
    expect(pareiEmDe(b, id)).toBeNull()
    expect(b.pareiEm).toBeUndefined()
  })
})

describe('relógio', () => {
  it('diz quanto falta para o aviso', () => {
    const r = iniciar(novoRelogio(30), 0)
    expect(msAteProximoEvento(r)).toBe(30 * 60000)
    expect(msAteProximoEvento(novoRelogio(30))).toBeNull()
  })
})
