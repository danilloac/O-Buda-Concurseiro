import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { linhasDoGiro, oQueFazerAgora, planoDoDia } from './giro'
import { ajustarNoGiro, apagarSemData, datarMinutosSemData, editarSemData, filaDoDia, minutosNoDia, minutosSemData, registrarSessao } from './sessoes'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

const base = () => {
  const e = estadoInicial()
  return { ...e, giro: { ...e.giro, inicio: '2026-12-01', marcacoes: {}, errosMin: 0 } }
}

describe('sessões de estudo', () => {
  it('guarda a sessão com data e soma no ciclo atual', () => {
    const e = base()
    const id = e.giro.ordem[0]
    const n = registrarSessao(e, { data: '2026-12-04', materiaId: id, frente: 'nucleo', minutos: 25, topico: ' Atos ', origem: 'foco' })
    expect(n.sessoes).toHaveLength(1)
    expect(n.sessoes[0]).toMatchObject({ data: '2026-12-04', minutos: 25, topico: 'Atos', origem: 'foco', giro: e.giro.numero })
    expect(n.giro.marcacoes[id].nucleo).toBe(25)
  })

  it('caderno de erros soma nos minutos de erros e fica sem matéria', () => {
    const n = registrarSessao(base(), { data: '2026-12-02', materiaId: 'x', frente: 'erros', minutos: 15 })
    expect(n.giro.errosMin).toBe(15)
    expect(n.sessoes[0].materiaId).toBeNull()
  })

  it('data antes do ciclo atual fica só no histórico', () => {
    const e = base()
    const id = e.giro.ordem[0]
    const n = registrarSessao(e, { data: '2026-11-28', materiaId: id, frente: 'nucleo', minutos: 30 })
    expect(n.sessoes[0].giro).toBe(0)
    expect(n.giro.marcacoes[id]).toBeUndefined()
  })

  it('ignora zero minutos e soma o dia', () => {
    const e = base()
    expect(registrarSessao(e, { data: '2026-12-04', materiaId: null, frente: 'erros', minutos: 0 })).toBe(e)
    let n = registrarSessao(e, { data: '2026-12-04', materiaId: null, frente: 'erros', minutos: 10 })
    n = registrarSessao(n, { data: '2026-12-04', materiaId: e.giro.ordem[1], frente: 'revisao', minutos: 20 })
    n = registrarSessao(n, { data: '2026-12-03', materiaId: null, frente: 'erros', minutos: 5 })
    expect(minutosNoDia(n.sessoes, '2026-12-04')).toBe(30)
  })
})

describe('fila do próximo estudo', () => {
  it('segue o plano do dia e manda os pulados para o fim', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const plano = planoDoDia(e, 4, linhas, undefined, undefined, HOJE_TESTE)
    const fila = filaDoDia(plano, oQueFazerAgora(e, linhas), 'x')
    expect(fila[0].chave).toBe(`m:${plano.materias[0].materia.id}`)
    expect(fila.some((x) => x.chave === 'erros')).toBe(true)
    const pulada = filaDoDia(plano, [], 'x', [fila[0].chave])
    expect(pulada[pulada.length - 1].chave).toBe(fila[0].chave)
    expect(pulada).toHaveLength(fila.length)
  })

  it('mostra os minutos de cada parte (raiz e ramos)', () => {
    const e = base()
    const plano = planoDoDia(e, 4, linhasDoGiro(e), undefined, undefined, HOJE_TESTE)
    const pm = (nucleo: number, cauda: number) => ({ ...plano, materias: [{ ...plano.materias[0], materia: { ...plano.materias[0].materia, temCauda: true }, nucleo, cauda, minutos: nucleo + cauda }] })
    expect(filaDoDia(pm(10, 5), [], 'x')[0].detalhe).toBe('10 min de questões da raiz, depois 5 min de ramos')
    expect(filaDoDia(pm(0, 5), [], 'x')[0].detalhe).toBe('5 min de questões dos ramos')
    expect(filaDoDia(pm(12, 0), [], 'x')[0].detalhe).toBe('12 min de questões da raiz')
  })

  it('sem horas hoje, usa o que falta para o mínimo', () => {
    const e = base()
    const linhas = linhasDoGiro(e)
    const fila = filaDoDia(planoDoDia(e, 0, linhas, undefined, undefined, HOJE_TESTE), oQueFazerAgora(e, linhas), undefined)
    expect(fila.length).toBeGreaterThan(0)
    expect(fila.every((x) => x.frente !== 'revisao')).toBe(true)
  })
})

describe('editar e apagar sessões', () => {
  it('apagar desconta do ciclo; editar troca os minutos', async () => {
    const { editarSessao, removerSessao } = await import('./sessoes')
    const e = base()
    const id = e.giro.ordem[0]
    let n = registrarSessao(e, { data: '2026-12-04', materiaId: id, frente: 'nucleo', minutos: 25 })
    n = registrarSessao(n, { data: '2026-12-04', materiaId: null, frente: 'erros', minutos: 10 })
    const [a, b] = n.sessoes
    const ed = editarSessao(n, a.id, { minutos: 40, obs: 'ok' })
    expect(ed.giro.marcacoes[id].nucleo).toBe(40)
    expect(ed.sessoes[0]).toMatchObject({ id: a.id, minutos: 40, obs: 'ok' })
    const rm = removerSessao(ed, b.id)
    expect(rm.giro.errosMin).toBe(0)
    expect(rm.sessoes).toHaveLength(1)
    const antiga = editarSessao(ed, a.id, { data: '2026-11-20' })
    expect(antiga.giro.marcacoes[id].nucleo).toBe(0)
    expect(antiga.sessoes[0].giro).toBe(0)
  })

  it('corrigir sessão do dia em que o ciclo fechou não a joga no ciclo novo', async () => {
    const { editarSessao } = await import('./sessoes')
    const { fecharGiro } = await import('./giro')
    const e = base()
    const id = e.giro.ordem[0]
    const n = registrarSessao(e, { data: '2026-12-06', materiaId: id, frente: 'nucleo', minutos: 25 })
    const fechado = fecharGiro(n, '2026-12-06')
    const sid = fechado.sessoes[0].id
    const ed = editarSessao(fechado, sid, { topico: 'Crase', minutos: 30 })
    expect(ed.giro.marcacoes[id]?.nucleo ?? 0).toBe(0)
    expect(ed.sessoes[0]).toMatchObject({ id: sid, topico: 'Crase', minutos: 30, giro: n.giro.numero })
  })
})

describe('minutos do ciclo no dia a dia', () => {
  const base = () => estadoInicial() // giro 7 veio da planilha com 30 min de Português sem sessão

  it('acha os minutos da planilha que não têm sessão', () => {
    const fora = minutosSemData(base())
    expect(fora).toContainEqual({ materiaId: 'portugues', frente: 'nucleo', minutos: 30 })
  })

  it('dar uma data cria a sessão sem somar de novo no ciclo', () => {
    const e = base()
    const d = datarMinutosSemData(e, '2026-11-28')
    expect(d.giro).toEqual(e.giro)
    const s = d.sessoes.find((x) => x.materiaId === 'portugues')!
    expect(s).toMatchObject({ data: '2026-11-28', minutos: 30, frente: 'nucleo', giro: 7, origem: 'giro' })
    expect(minutosSemData(d)).toEqual([])
  })

  it('+5 na tela Ciclo vira sessão de hoje e soma no ciclo', () => {
    const e = ajustarNoGiro(base(), 'portugues', 'nucleo', 5, '2026-12-06')
    expect(e.giro.marcacoes.portugues.nucleo).toBe(35)
    expect(e.sessoes.at(-1)).toMatchObject({ data: '2026-12-06', materiaId: 'portugues', minutos: 5, origem: 'giro', giro: 7 })
  })

  it('−5 tira da sessão mais recente e, sem sessão, dos minutos sem data', () => {
    let e = ajustarNoGiro(base(), 'portugues', 'nucleo', 15, '2026-12-06')
    e = ajustarNoGiro(e, 'portugues', 'nucleo', -5, '2026-12-06')
    expect(e.giro.marcacoes.portugues.nucleo).toBe(40)
    expect(e.sessoes.filter((s) => s.materiaId === 'portugues').map((s) => s.minutos)).toEqual([10])
    e = ajustarNoGiro(e, 'portugues', 'nucleo', -15, '2026-12-06')
    expect(e.giro.marcacoes.portugues.nucleo).toBe(25)
    expect(e.sessoes.filter((s) => s.materiaId === 'portugues')).toEqual([])
  })

  it('caderno de erros pelo +5 também vira sessão', () => {
    const e = ajustarNoGiro(base(), null, 'erros', 5, '2026-12-06')
    expect(e.giro.errosMin).toBe(5)
    expect(e.sessoes.at(-1)).toMatchObject({ frente: 'erros', materiaId: null, minutos: 5 })
    expect(ajustarNoGiro(e, null, 'erros', -5, '2026-12-06').sessoes.filter((s) => s.frente === 'erros')).toEqual([])
  })
})

describe('corrigir minutos sem data', () => {
  const base = () => estadoInicial()
  const pt = { materiaId: 'portugues', frente: 'nucleo' } as const

  it('editar vira sessão com os dados novos e acerta o ciclo', () => {
    const e = editarSemData(base(), pt, { ...pt, minutos: 20, data: '2026-11-29', topico: 'Crase', obs: '' })
    expect(e.giro.marcacoes.portugues.nucleo).toBe(20)
    expect(e.sessoes.at(-1)).toMatchObject({ data: '2026-11-29', minutos: 20, topico: 'Crase', giro: 7 })
    expect(minutosSemData(e).some((x) => x.materiaId === 'portugues')).toBe(false)
  })

  it('apagar tira os minutos do ciclo', () => {
    const e = apagarSemData(base(), pt)
    expect(e.giro.marcacoes.portugues.nucleo).toBe(0)
    expect(e.sessoes).toEqual([])
  })
})
