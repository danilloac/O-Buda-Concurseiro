import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../dados/inicial'
import { migrar } from '../dados/migracao'
import { linhasDoGiro, planoDoDia } from './giro'
import { retaFinalDe, situacaoDoSimulado } from './retaFinal'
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
