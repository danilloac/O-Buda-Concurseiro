import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { marcarCausa, resumoDasCausas } from './causasErros'
import { assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { encerrarRecuperacao, iniciarRecuperacao, planosDeRecuperacao } from './recuperacao'
import { remover } from './log'
import { zerarQuestoes } from './zerar'
import { frasesDoPlano } from './tenhoMinutos'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'

const HOJE = '2026-12-28'

function base() {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const eq = (t: string, n: number) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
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
    equivalencias: Object.fromEntries([eq('Assunto Alfa', 1), eq('Assunto Beta', 2), eq('Assunto Gama', 3)]),
    // Alfa bom, Beta fraco (acerto 35%), Gama sem questões.
    log: [log('Assunto Alfa', 80, 72), log('Assunto Beta', 40, 14)],
  }
  return { e, id: m.id, log }
}

describe('causa dos erros', () => {
  it('sem causa marcada, os erros ficam "sem causa informada" e nada é suposto', () => {
    const { e } = base()
    const r = resumoDasCausas(e)
    expect(r.erros).toBe(8 + 26)
    expect(r.marcados).toBe(0)
    expect(r.semCausa).toBe(34)
    expect(r.predominante).toBeNull()
  })

  it('aponta a causa predominante só com dado suficiente e filtra por assunto', () => {
    const { e, id } = base()
    let x = marcarCausa(e, { data: HOJE, materiaId: id, topico: 'Assunto Beta', causa: 'confusao', qtd: 10 })
    x = marcarCausa(x, { data: HOJE, materiaId: id, topico: 'Assunto Beta', causa: 'desatencao', qtd: 4 })
    x = marcarCausa(x, { data: HOJE, materiaId: id, topico: 'Assunto Alfa', causa: 'chute', qtd: 2 })
    const beta = resumoDasCausas(x, { materiaId: id, itemN: 2 })
    expect(beta.marcados).toBe(14)
    expect(beta.predominante).toBe('confusao')
    expect(beta.provisorio).toBe(false)
    expect(resumoDasCausas(x, { materiaId: id, itemN: 1 }).predominante).toBeNull() // só 2 erros marcados
    expect(resumoDasCausas(x).semCausa).toBe(34 - 16)
  })

  it('empate não gera causa predominante e quantidade inválida é ignorada', () => {
    const { e, id } = base()
    let x = marcarCausa(e, { data: HOJE, materiaId: id, topico: 'Assunto Beta', causa: 'teoria', qtd: 3 })
    x = marcarCausa(x, { data: HOJE, materiaId: id, topico: 'Assunto Beta', causa: 'tempo', qtd: 3 })
    expect(resumoDasCausas(x).predominante).toBeNull()
    expect(marcarCausa(x, { data: HOJE, materiaId: id, topico: '', causa: 'tempo', qtd: 0 })).toBe(x)
  })

  it('a causa ligada a uma linha do Log some com ela e ao zerar as questões; os dados antigos não mudam', () => {
    const { e, id } = base()
    const linha = e.log[1]
    let x = marcarCausa(e, { data: HOJE, materiaId: id, topico: linha.topico, causa: 'teoria', qtd: 26, logId: linha.id })
    x = marcarCausa(x, { data: HOJE, materiaId: id, topico: 'Assunto Beta', causa: 'tempo', qtd: 2 })
    expect(remover(x, linha.id).causasErros).toHaveLength(1)
    expect(zerarQuestoes(x).causasErros).toBeUndefined()
    expect(e.causasErros).toBeUndefined() // estado sem o campo continua válido
    expect(zerarQuestoes(e).log).toEqual([])
  })
})

describe('planos de recuperação', () => {
  it('só gera plano para assunto crítico ou fraco que rende pontos, com os campos pedidos', () => {
    const { e, id } = base()
    const planos = planosDeRecuperacao(e, HOJE)
    expect(planos.map((p) => p.item)).toEqual(['Assunto Beta'])
    const p = planos[0]
    expect(p.materiaId).toBe(id)
    expect(p.problema).toMatch(/35%/)
    expect(p.metaPara).toBe(e.parametros.metaAcerto)
    expect(p.minutos).toBe(p.atividades.reduce((s, a) => s + a.minutos, 0))
    expect(p.reavaliacao).toMatch(/\d+ questões inéditas/)
    expect(p.prazo > HOJE).toBe(true)
    expect(p.ganho).toBeGreaterThan(0)
  })

  it('sem causa marcada diz isso e começa por diagnóstico; com causa, usa a intervenção dela', () => {
    const { e, id } = base()
    const sem = planosDeRecuperacao(e, HOJE)[0]
    expect(sem.causa).toBeNull()
    expect(sem.causaTexto).toMatch(/não informada|Causa provável, a confirmar/)
    expect(sem.causa).toBeNull() // a sugestão só vira causa quando a pessoa confirma
    expect(sem.atividades[0].titulo).toBe('Diagnóstico')
    expect(sem.provisorio).toBe(true)
    const com = planosDeRecuperacao(marcarCausa(e, { data: HOJE, materiaId: id, topico: 'Assunto Beta', causa: 'confusao', qtd: 12 }), HOJE)[0]
    expect(com.causa).toBe('confusao')
    expect(com.atividades[0].titulo).toBe('Estudo comparativo')
    expect(frasesDoPlano(com).join(' ')).toMatch(/Estudo comparativo/)
  })

  it('assunto com poucas questões não vira ponto fraco (sem diagnóstico, sem plano)', () => {
    const { e, id, log } = base()
    const x = { ...e, log: [...e.log, log('Assunto Gama', 2, 0)] }
    expect(assuntosDoEstado(x, HOJE).get(id)!.assuntos.find((a) => a.n === 3)!.dominio.estado).not.toBe('Crítico')
    expect(planosDeRecuperacao(x, HOJE).map((p) => p.item)).toEqual(['Assunto Beta'])
  })

  it('o prazo não passa da véspera da prova', () => {
    const { e } = base()
    const x = { ...e, provas: [{ id: 'p', nome: 'P', banca: '', data: '2027-01-03' }] }
    expect(planosDeRecuperacao(x, HOJE)[0].prazo).toBe('2027-01-02')
  })

  it('seguir o plano conta só as questões novas e reavalia com a meta', () => {
    const { e, id, log } = base()
    const p = planosDeRecuperacao(e, HOJE)[0]
    let x = iniciarRecuperacao(e, p, '2026-12-27')
    expect(planosDeRecuperacao(x, HOJE)[0].progresso).toMatchObject({ feitas: 0, situacao: 'andamento' })
    // meta batida num dia só: ainda não termina, fica a confirmar (a melhora precisa se repetir em outro dia)
    const umDia = { ...x, log: [...x.log, log('Assunto Beta', 16, 13, HOJE)] }
    expect(planosDeRecuperacao(umDia, HOJE)[0].progresso).toMatchObject({ feitas: 16, situacao: 'a-confirmar', dias: 1 })
    x = { ...x, log: [...x.log, log('Assunto Beta', 8, 7, '2026-12-27'), log('Assunto Beta', 8, 6, HOJE)] }
    const g = planosDeRecuperacao(x, HOJE)[0].progresso!
    expect(g.feitas).toBe(16) // as 40 antigas não entram
    expect(g.situacao).toBe('atingida')
    const ruim = { ...x, log: [...e.log, log('Assunto Beta', 16, 5, HOJE)] }
    expect(planosDeRecuperacao(ruim, HOJE)[0].progresso!.situacao).toBe('nao-atingida')
    expect(planosDeRecuperacao(x, '2027-02-01')[0].progresso!.situacao).toBe('atingida')
    expect(planosDeRecuperacao(umDia, '2027-02-01')[0].progresso!.situacao).toBe('vencido')
    expect(planosDeRecuperacao(encerrarRecuperacao(x, p.chave), HOJE)[0].progresso).toBeNull()
    expect(id).toBeTruthy()
  })
})
