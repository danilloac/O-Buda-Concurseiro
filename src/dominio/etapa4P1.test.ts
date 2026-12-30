import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { agendarRevisoes, concluirPelaSessao } from './agendadas'
import { assuntosDoEstado, rotuloDoAssunto } from './dominioAssunto'
import { VERSAO_PRIORIDADE } from './prioridade'
import { fecharRecuperacoes, iniciarRecuperacao, planosDeRecuperacao } from './recuperacao'
import { tempoAteProva } from './tempoAteProva'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'

const HOJE = '2026-12-28'

function base() {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const log = (topico: string, resolvidas: number, acertos: number, data = '2026-12-20'): LogQuestao => ({ id: `${topico}-${data}`, data, materiaId: m.id, topico, resolvidas, acertos, obs: '' })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    provas: [],
    causasErros: undefined,
    recuperacoes: undefined,
    editalItens: [item(1, 'Assunto Alfa', 6), item(2, 'Assunto Beta', 3), item(3, 'Assunto Gama', 1)],
    equivalencias: Object.fromEntries(([['Assunto Alfa', 1], ['Assunto Beta', 2], ['Assunto Gama', 3]] as [string, number][]).map(([t, n]) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }])),
    log: [log('Assunto Alfa', 80, 72), log('Assunto Beta', 40, 14)],
  }
  return { e, id: m.id, log }
}

describe('P1.1 motor: custo de reavaliação, faixa e versão do cálculo', () => {
  it('o ganho por hora divide pelas horas até reavaliar (teoria + reavaliação, sem a cota do ciclo) e traz faixa e versão', () => {
    const { e, id } = base()
    const beta = assuntosDoEstado(e, HOJE).get(id)!.assuntos.find((a) => a.n === 2)!
    expect(beta.custoReavaliacao).toBeGreaterThan(0)
    expect(beta.porHora).toBeCloseTo(beta.ganho / beta.horasAteReavaliar, 9)
    expect(beta.horasAteReavaliar).toBeGreaterThan(beta.custoReavaliacao)
    expect(beta.porHoraFaixa.min).toBeLessThanOrEqual(beta.porHora)
    expect(beta.porHoraFaixa.max).toBeGreaterThanOrEqual(beta.porHora)
    expect(beta.versaoCalculo).toBe(VERSAO_PRIORIDADE)
    expect(rotuloDoAssunto(beta).join(' ')).toContain(VERSAO_PRIORIDADE)
  })
  it('menos confiança, faixa mais larga', () => {
    const { e, id } = base()
    const a = assuntosDoEstado(e, HOJE).get(id)!.assuntos
    const largura = (x: (typeof a)[number]) => (x.porHoraFaixa.max - x.porHoraFaixa.min) / Math.max(1e-9, x.porHora)
    const beta = a.find((x) => x.n === 2)! // 40 questões, confiança média
    const gama = a.find((x) => x.n === 3)! // sem questões
    expect(gama.dominio.confianca).toBe('sem dados')
    expect(largura(gama)).toBeGreaterThanOrEqual(largura(beta))
  })
})

describe('P1.4 recuperação: resultado, consolidação e meta do plano', () => {
  const comPlano = () => {
    const { e, id, log } = base()
    const p = planosDeRecuperacao(e, HOJE)[0]
    return { x: iniciarRecuperacao(e, p, '2026-12-26'), p, id, log }
  }
  it('guarda a meta e as questões do plano ao começar', () => {
    const { x, p } = comPlano()
    expect(x.recuperacoes![0]).toMatchObject({ questoes: p.questoesReavaliacao, meta: p.metaPara })
  })
  it('meta batida em um dia só não fecha o plano', () => {
    const { x, log } = comPlano()
    const y = { ...x, log: [...x.log, log('Assunto Beta', 16, 14, HOJE)] }
    expect(fecharRecuperacoes(y, HOJE)).toBe(y)
  })
  it('meta confirmada em dois dias grava o resultado e agenda a consolidação, uma vez só', () => {
    const { x, log, p } = comPlano()
    const y = { ...x, log: [...x.log, log('Assunto Beta', 8, 7, '2026-12-27'), log('Assunto Beta', 8, 7, HOJE)] }
    const f = fecharRecuperacoes(y, HOJE)
    expect(f.resultadosRecuperacao).toHaveLength(1)
    expect(f.resultadosRecuperacao![0]).toMatchObject({ chave: p.chave, situacao: 'atingida', feitas: 16 })
    const rev = f.agendadas.filter((r) => r.origem === 'recuperacao')
    expect(rev.map((r) => r.intervalo)).toEqual([7, 30])
    expect(rev.every((r) => r.recuperacao === p.chave && r.topico === 'Assunto Beta')).toBe(true)
    // idempotente: rodar de novo não duplica nada
    expect(fecharRecuperacoes(f, HOJE)).toBe(f)
    expect(fecharRecuperacoes({ ...f }, '2026-12-30').resultadosRecuperacao).toHaveLength(1)
  })
  it('meta não atingida registra o resultado, refaz o plano e agenda só uma revisão curta (3 dias)', () => {
    const { x, log } = comPlano()
    const y = { ...x, log: [...x.log, log('Assunto Beta', 16, 5, HOJE)] }
    const f = fecharRecuperacoes(y, HOJE)
    expect(f.resultadosRecuperacao![0].situacao).toBe('nao-atingida')
    expect(f.agendadas!.map((r) => r.intervalo)).toEqual([3])
    expect(f.resultadosRecuperacao![0].replanejado).toBe(true)
    expect(f.recuperacoes ?? []).toHaveLength(0)
  })
  it('usa a meta guardada no plano, não um 80% universal', () => {
    const { x, log } = comPlano()
    const rigido = { ...x, recuperacoes: x.recuperacoes!.map((r) => ({ ...r, meta: 0.95 })) }
    const y = { ...rigido, log: [...rigido.log, log('Assunto Beta', 8, 7, '2026-12-27'), log('Assunto Beta', 8, 7, HOJE)] }
    expect(fecharRecuperacoes(y, HOJE).resultadosRecuperacao![0].situacao).toBe('nao-atingida')
  })
})

describe('P1.5 revisões: sessão genérica não conclui tudo', () => {
  it('sessão sem tópico conclui só as mais antigas que cabem no tempo', () => {
    let e = base().e
    const id = base().id
    e = agendarRevisoes(e, { materiaId: id, topico: 'A', estudadoEm: '2026-12-01', intervalos: [1] })
    e = agendarRevisoes(e, { materiaId: id, topico: 'B', estudadoEm: '2026-12-02', intervalos: [1] })
    e = agendarRevisoes(e, { materiaId: id, topico: 'C', estudadoEm: '2026-12-03', intervalos: [1] })
    const n = concluirPelaSessao(e, id, '', '2026-12-10', 20)
    expect(n.agendadas.filter((r) => r.status === 'feita').map((r) => r.topico)).toEqual(['A'])
    expect(n.agendadas.find((r) => r.topico === 'A')!.motivo).toMatch(/sem tópico/)
    // com tópico, só o tópico
    expect(concluirPelaSessao(e, id, 'c', '2026-12-10', 20).agendadas.filter((r) => r.status === 'feita').map((r) => r.topico)).toEqual(['C'])
  })
})

describe('P1.7 prazo: cobertura parcial das estimativas', () => {
  it('assunto sem diagnóstico entra no tempo pedido e a cobertura é dita', () => {
    const { e } = base()
    const x = { ...e, provas: [{ id: 'p', nome: e.parametros.concurso, banca: 'X', data: '2027-02-15' }] }
    const t = tempoAteProva(x, HOJE)!
    expect(t.cobertura.estimadas).toBe(t.demandas.length - t.cobertura.semEstimativa)
    expect(t.faixaNecessario.max).toBeGreaterThanOrEqual(t.faixaNecessario.min)
    expect(t.demandas.some((d) => d.tipo === 'diagnostico')).toBe(true)
  })
})
