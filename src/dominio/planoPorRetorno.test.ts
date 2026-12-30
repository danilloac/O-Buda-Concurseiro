import { describe, expect, it } from 'vitest'
import { assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { comRetornoDoPlano, iniciarRecuperacoesPorRegistro, minutosFeitosDoPlano, planosDeRecuperacao, topicoDoPlano } from './recuperacao'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'

const HOJE = '2026-12-28'
const AMANHA = '2026-12-29'

function base() {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const log = (topico: string, resolvidas: number, acertos: number, data = '2026-12-20', id = `${topico}-${data}`): LogQuestao => ({ id, data, materiaId: m.id, topico, resolvidas, acertos, obs: '' })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], causasErros: undefined, recuperacoes: undefined,
    editalItens: [item(1, 'Assunto Alfa', 6), item(2, 'Assunto Beta', 3)],
    equivalencias: Object.fromEntries(([['Assunto Alfa', 1], ['Assunto Beta', 2]] as [string, number][]).map(([t, n]) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }])),
    log: [log('Assunto Alfa', 40, 14), log('Assunto Beta', 40, 14)],
  }
  return { e, id: m.id, log }
}

describe('plano seguido compete pelo que falta', () => {
  it('sem plano seguido nada muda', () => {
    const { e } = base()
    const mapa = assuntosDoEstado(e, AMANHA)
    expect(comRetornoDoPlano(e, mapa, planosDeRecuperacao(e, AMANHA, mapa))).toBe(mapa)
  })
  it('plano em andamento rende mais por hora quanto menos falta, com piso', () => {
    const { e, id, log } = base()
    const depois = { ...e, log: [...e.log, log('Assunto Beta', 6, 2, HOJE, 'novo')] }
    const x = iniciarRecuperacoesPorRegistro(e, depois, HOJE)
    const mapa = assuntosDoEstado(x, AMANHA)
    const p0 = planosDeRecuperacao(x, AMANHA, mapa).find((p) => p.n === 2)!
    const antes = comRetornoDoPlano(x, mapa, [p0]).get(id)!.assuntos.find((a) => a.n === 2)!
    const original = mapa.get(id)!.assuntos.find((a) => a.n === 2)!
    expect(antes.porHora).toBeGreaterThan(0)
    // 2/3 do plano feito: falta menos, retorno sobe
    const feitoMin = Math.floor(p0.minutos * 0.66)
    const y = { ...x, sessoes: [{ id: 's', data: AMANHA, materiaId: id, frente: 'nucleo' as const, minutos: feitoMin, topico: 'Assunto Beta', obs: '', origem: 'registro' as const, giro: 1 }] }
    const mapaY = assuntosDoEstado(y, AMANHA)
    const p1 = planosDeRecuperacao(y, AMANHA, mapaY).find((p) => p.n === 2)!
    expect(minutosFeitosDoPlano(y, p1)).toBe(feitoMin)
    const depoisY = comRetornoDoPlano(y, mapaY, [p1]).get(id)!.assuntos.find((a) => a.n === 2)!
    expect(depoisY.porHora).toBeGreaterThan(antes.porHora)
    // tudo feito mas plano aberto: usa o piso de 10 min, sem disparar
    const z = { ...x, sessoes: [{ ...y.sessoes[0], minutos: p0.minutos + 50 }] }
    const mapaZ = assuntosDoEstado(z, AMANHA)
    const p2 = planosDeRecuperacao(z, AMANHA, mapaZ).find((p) => p.n === 2)!
    const fim = comRetornoDoPlano(z, mapaZ, [p2]).get(id)!.assuntos.find((a) => a.n === 2)!
    expect(fim.porHora).toBeCloseTo(fim.ganho / (10 / 60), 6)
    expect(original.porHora).toBeLessThan(fim.porHora)
  })
  it('tópico do plano: o do Tec ligado ao assunto, senão o nome do assunto', () => {
    const { e, id } = base()
    expect(topicoDoPlano(e, { materiaId: id, n: 2, item: 'Assunto Beta' })).toBe('Assunto Beta')
    expect(topicoDoPlano(e, { materiaId: id, n: 1, item: 'Outro nome' })).toBe('Assunto Alfa')
  })
})
