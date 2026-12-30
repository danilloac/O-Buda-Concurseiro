import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { blocosDaFila, intercalarRevisoes, revisoesDeHoje, textoDoCaderno } from './blocosDoDia'
import { linhasDoGiro, oQueFazerAgora, planoDoDia } from './giro'
import { filaDoDia, registrarSessao } from './sessoes'
import type { EstadoApp } from './tipos'
const HOJE = '2026-12-05'

const base = (): EstadoApp => {
  const e = estadoInicial()
  const [a, b, c] = e.giro.ordem
  return {
    ...e,
    parametros: { ...e.parametros, minPorErro: 1.5, minPorRevisao: 30 },
    giro: { ...e.giro, inicio: '2026-12-01', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    errosTec: {
      leitura: '2026-12-01',
      materias: [
        { materiaId: a, noCaderno: 50, pctProva: 0.1, recorrentes: 0, acertoRefazer: null },
        { materiaId: b, noCaderno: 10, pctProva: 0.1, recorrentes: 0, acertoRefazer: null },
        { materiaId: c, noCaderno: 8, pctProva: 0.1, recorrentes: 0, acertoRefazer: null },
      ],
      topicos: [],
    },
  }
}

describe('caderno de erros', () => {
  it('é um bloco só, de todas as matérias em ordem aleatória, com o total do caderno', () => {
    expect(textoDoCaderno(base())).toBe('Todas as matérias juntas, em ordem aleatória · 68 erros no caderno')
    expect(textoDoCaderno({ ...base(), errosTec: { leitura: '', materias: [], topicos: [] } })).toBe('Todas as matérias juntas, em ordem aleatória')
  })
})

describe('revisões do dia', () => {
  it('agendadas vencidas primeiro e só as que cabem no tempo', () => {
    const e = base()
    const [a, b] = e.giro.ordem
    const nome = (id: string) => e.materias.find((m) => m.id === id)!.nome
    e.agendadas = [
      { id: 'r1', materiaId: a, topico: 'Crase', estudadoEm: '2026-11-28', data: '2026-12-05', intervalo: 7, status: 'pendente' },
      { id: 'r2', materiaId: b, topico: '', estudadoEm: '2026-12-03', data: '2026-12-04', intervalo: 1, status: 'pendente' },
      { id: 'r3', materiaId: b, topico: 'Futuro', estudadoEm: '2026-12-05', data: '2026-12-06', intervalo: 1, status: 'pendente' },
    ]
    e.revisao = [
      { id: 't1', materia: nome(a), topico: 'Regência', observacao: '', incidencia: '', acumulado: null, status: 'Não compreendido', recorrente: false },
      { id: 't2', materia: nome(b), topico: 'Pronto', observacao: '', incidencia: '', acumulado: null, status: 'Compreendido', recorrente: false },
    ]
    const r = revisoesDeHoje(e, 60, HOJE)
    expect(r.pendentes).toBe(3)
    expect(r.itens.map((x) => x.chave)).toEqual(['rev:a:r2', 'rev:a:r1'])
    expect(r.itens[0].atrasada).toBe(true)
    expect(r.itens.every((x) => x.minutos === 30)).toBe(true)
  })

  it('fila de teoria gira: o revisado há mais tempo vem antes e o de hoje sai', () => {
    let e = base()
    const [a] = e.giro.ordem
    const nome = e.materias.find((m) => m.id === a)!.nome
    const t = (id: string, topico: string) => ({ id, materia: nome, topico, observacao: '', incidencia: '' as const, acumulado: null, status: 'Não compreendido' as const, recorrente: false })
    e.revisao = [t('t1', 'Um'), t('t2', 'Dois'), t('t3', 'Três')]
    e = registrarSessao(e, { data: '2026-12-03', materiaId: a, frente: 'revisao', minutos: 30, topico: 'Um' })
    e = registrarSessao(e, { data: HOJE, materiaId: a, frente: 'revisao', minutos: 30, topico: 'Dois' })
    expect(revisoesDeHoje(e, 90, HOJE).itens.map((x) => x.topico)).toEqual(['Três', 'Um'])
  })
})

describe('fila do dia com erros e revisão', () => {
  it('intercala o caderno de erros e a revisão entre as matérias e desconta o que já foi feito', () => {
    let e = base()
    const [a] = e.giro.ordem
    e.agendadas = [{ id: 'r1', materiaId: a, topico: 'Crase', estudadoEm: '2026-11-28', data: HOJE, intervalo: 7, status: 'pendente' }]
    const linhas = linhasDoGiro(e)
    const plano = planoDoDia(e, 5, linhas, undefined, undefined, HOJE)
    const fila = filaDoDia(plano, oQueFazerAgora(e, linhas), undefined, [], blocosDaFila(e, plano, HOJE))
    expect(fila[1].chave).toBe('erros')
    expect(fila[1].detalhe).toMatch(/^Todas as matérias juntas, em ordem aleatória/)
    expect(fila[3]).toMatchObject({ chave: 'rev:a:r1', frente: 'revisao', topico: 'Crase' })
    expect(fila[1].minutos).toBe(plano.erros)

    e = registrarSessao(e, { data: HOJE, materiaId: null, frente: 'erros', minutos: plano.erros })
    const depois = blocosDaFila(e, plano, HOJE)
    expect(depois.erros).toBeNull()
  })

  it('inéditas já feitas hoje saem do tempo que falta distribuir', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const cheio = planoDoDia(e, 5, linhas, undefined, undefined, HOJE)
    const resto = planoDoDia(e, 5, linhas, 60, undefined, HOJE)
    expect(resto.ineditas).toBe(cheio.ineditas - 60)
  })
})

describe('sequência da revisão intercalada', () => {
  it('depois de uma difícil vem uma fácil, e a mesma matéria não se repete em seguida', () => {
    const e = base()
    const [d1, d2, f1] = e.materias.slice(0, 3)
    e.materias = e.materias.map((m) =>
      m.id === f1.id ? { ...m, nivel: 'Facilidade' as const, nivelAuto: false } : [d1.id, d2.id].includes(m.id) ? { ...m, nivel: 'Dificuldade' as const, nivelAuto: false } : m,
    )
    const it = (k: string, materiaId: string) => ({ k, materiaId, materia: '' })
    const r = intercalarRevisoes(e, [it('1', d1.id), it('2', d1.id), it('3', d2.id), it('4', f1.id), it('5', d2.id), it('6', f1.id)])
    expect(r.map((x) => x.k)).toEqual(['1', '4', '2', '6', '3', '5'])
  })
})
