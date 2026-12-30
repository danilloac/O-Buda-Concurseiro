import { describe, expect, it } from 'vitest'
import { agendarAutomatico, agendarRevisoes, marcarAgendada } from './agendadas'
import { assuntosDoEstado, rotuloDoAssunto } from './dominioAssunto'
import { rotuloDeGanho, prioridadesDasMaterias } from './dominioMateria'
import { linhasDoEdital, resumoDoEdital } from './editalInteligente'
import { definirEquivalencia, resolvedorDeEquivalencias } from './equivalencia'
import { linhasDoGiro } from './giro'
import { confirmarSugestoes, sugestoesParaConfirmar } from './pendenciasTec'
import { encerrarRecuperacao, fecharRecuperacoes, iniciarRecuperacoesPorRegistro, minutosFeitosDoPlano, planosDeRecuperacao, etapaDoPlano } from './recuperacao'
import { intervalosAutomaticos } from './revisaoAdaptativa'
import { diasEntre } from './datas'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'

const HOJE = '2026-12-28'

function base() {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const log = (topico: string, resolvidas: number, acertos: number, data = '2026-12-20', id = `${topico}-${data}`): LogQuestao => ({ id, data, materiaId: m.id, topico, resolvidas, acertos, obs: '' })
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
    parametros: { ...e0.parametros, intervalosRevisao: [1, 7, 30, 60] },
    editalItens: [item(1, 'Assunto Alfa', 6), item(2, 'Assunto Beta', 3), item(3, 'Assunto Gama', 1)],
    equivalencias: Object.fromEntries(([['Assunto Alfa', 1], ['Assunto Beta', 2], ['Assunto Gama', 3]] as [string, number][]).map(([t, n]) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }])),
    log: [log('Assunto Alfa', 80, 72), log('Assunto Beta', 40, 14)],
  }
  return { e, id: m.id, log }
}

describe('item 6: revisão com datas automáticas e ajuste manual', () => {
  it('desempenho fraco antes do estudo encurta, forte estica, sem tópico fica no padrão', () => {
    const { e, id } = base()
    const fraco = intervalosAutomaticos(e, { materiaId: id, topico: 'Assunto Beta', estudadoEm: HOJE }, [1, 7, 30, 60], HOJE) // 35% em 40
    const forte = intervalosAutomaticos(e, { materiaId: id, topico: 'Assunto Alfa', estudadoEm: HOJE }, [1, 7, 30, 60], HOJE) // 90% em 80
    const geral = intervalosAutomaticos(e, { materiaId: id, topico: '', estudadoEm: HOJE }, [1, 7, 30, 60], HOJE)
    expect(fraco.intervalos[2]).toBeLessThan(30)
    expect(forte.intervalos[2]).toBeGreaterThan(30)
    expect(geral.intervalos).toEqual([1, 7, 30, 60])
    expect(geral.provisorio).toBe(true)
    expect(fraco.motivos.join(' ')).toMatch(/35%/)
  })
  it('poucas questões antes do estudo: dias padrão e aviso de provisório', () => {
    const { e, id, log } = base()
    const x = { ...e, log: [...e.log, log('Assunto Gama', 3, 0)] }
    const r = intervalosAutomaticos(x, { materiaId: id, topico: 'Assunto Gama', estudadoEm: HOJE }, [1, 7, 30, 60], HOJE)
    expect(r.intervalos).toEqual([1, 7, 30, 60])
    expect(r.provisorio).toBe(true)
  })
  it('a prova limita a última revisão (2 dias de folga)', () => {
    const { e, id } = base()
    const x = { ...e, parametros: { ...e.parametros, concurso: 'Prova' }, provas: [{ id: 'p', nome: 'Prova', banca: '', data: '2027-01-12' }] } // 15 dias
    const r = intervalosAutomaticos(x, { materiaId: id, topico: 'Assunto Alfa', estudadoEm: HOJE }, [1, 7, 30, 60], HOJE)
    expect(Math.max(...r.intervalos)).toBeLessThanOrEqual(13)
    expect(r.intervalos.length).toBeGreaterThan(0)
  })
  it('agendarAutomatico grava modo e motivo e não duplica a cadeia do mesmo estudo', () => {
    const { e, id } = base()
    const a = agendarAutomatico(e, { materiaId: id, topico: 'Assunto Beta', estudadoEm: HOJE }, HOJE)
    expect(a.agendadas!.length).toBe(4)
    expect(a.agendadas!.every((r) => r.modo === 'automatico' && !!r.motivo)).toBe(true)
    expect(agendarAutomatico(a, { materiaId: id, topico: 'Assunto Beta', estudadoEm: HOJE }, HOJE)).toBe(a)
  })
  it('dias escolhidos à mão ficam como "manual" e a revisão feita ainda reajusta as seguintes', () => {
    const { e, id, log } = base()
    const a = agendarRevisoes(e, { materiaId: id, topico: 'Assunto Gama', estudadoEm: '2026-12-10', intervalos: [1, 7, 30], modo: 'manual' })
    expect(a.agendadas!.every((r) => r.modo === 'manual')).toBe(true)
    // depois do estudo: 12 questões com 25% de acerto → as seguintes ficam mais perto
    const x = { ...a, log: [...a.log, log('Assunto Gama', 12, 3, '2026-12-15')] }
    const um = x.agendadas!.find((r) => r.intervalo === 1)!
    const y = marcarAgendada(x, um.id, 'feita', '2026-12-16')
    const mudadas = y.agendadas!.filter((r) => r.dataOriginal)
    expect(mudadas.length).toBeGreaterThan(0)
    expect(mudadas.every((r) => diasEntre('2026-12-16', r.data) < diasEntre('2026-12-10', r.dataOriginal!) - 1)).toBe(true) // espaço menor que o marcado
    expect(mudadas[0].motivo).toMatch(/25%/)
  })
})

describe('item 7: recuperação na trilha, microjanelas e resultado fraco', () => {
  const comPlano = () => {
    const { e, id, log } = base()
    const antes = e
    const depois = { ...e, log: [...e.log, log('Assunto Beta', 6, 2, HOJE, 'novo')] }
    const x = iniciarRecuperacoesPorRegistro(antes, depois, HOJE)
    return { x, id, log }
  }
  it('registrar o assunto fraco começa o plano; a sessão feita adianta a etapa de amanhã (microjanela)', () => {
    const { x, id } = comPlano()
    const amanha = '2026-12-29'
    const p0 = planosDeRecuperacao(x, amanha).find((p) => p.n === 2)!
    expect(p0.progresso?.situacao).toBe('andamento')
    const primeira = etapaDoPlano(p0, 5, minutosFeitosDoPlano(x, p0))!
    expect(primeira.titulo).toBe(p0.atividades[0].titulo)
    // 5 min feitos do assunto, em sessão com o tópico
    const feito = { ...x, sessoes: [{ id: 's', data: amanha, materiaId: id, frente: 'nucleo' as const, minutos: p0.atividades[0].minutos, topico: 'Assunto Beta', obs: '', origem: 'registro' as const, giro: 1 }] }
    const p1 = planosDeRecuperacao(feito, amanha).find((p) => p.n === 2)!
    expect(minutosFeitosDoPlano(feito, p1)).toBe(p0.atividades[0].minutos)
    const proxima = etapaDoPlano(p1, 5, minutosFeitosDoPlano(feito, p1))
    expect(proxima?.titulo).not.toBe(p0.atividades[0].titulo)
  })
  it('resultado fraco: registra, agenda revisão curta e refaz o plano (não recomeça com o resultado velho)', () => {
    const { x, log } = comPlano()
    const p = planosDeRecuperacao(x, '2026-12-29').find((q) => q.n === 2)!
    const ruim = { ...x, log: [...x.log, log('Assunto Beta', p.questoesReavaliacao, 2, '2026-12-29', 'r1'), log('Assunto Beta', 3, 1, '2026-12-30', 'r2')] }
    const f = fecharRecuperacoes(ruim, '2026-12-30')
    expect(f.resultadosRecuperacao![0].situacao).toBe('nao-atingida')
    expect(f.resultadosRecuperacao![0].replanejado).toBe(true)
    expect(f.agendadas!.map((r) => r.intervalo)).toEqual([3])
    expect(f.recuperacoes ?? []).toHaveLength(0)
    expect(planosDeRecuperacao(f, '2026-12-30').find((q) => q.n === 2)!.progresso).toBeNull()
    expect(fecharRecuperacoes(f, '2026-12-30')).toBe(f)
  })
  it('recuperação bem-sucedida: meta em 2 dias agenda 7 e 30 dias e não replaneja', () => {
    const { x, log } = comPlano()
    const p = planosDeRecuperacao(x, '2026-12-29').find((q) => q.n === 2)!
    const bom = { ...x, log: [...x.log, log('Assunto Beta', p.questoesReavaliacao, p.questoesReavaliacao, '2026-12-29', 'b1'), log('Assunto Beta', 4, 4, '2026-12-30', 'b2')] }
    const f = fecharRecuperacoes(bom, '2026-12-30')
    expect(f.resultadosRecuperacao![0].situacao).toBe('atingida')
    expect(f.resultadosRecuperacao![0].replanejado).toBeUndefined()
    expect(f.agendadas!.map((r) => r.intervalo).sort((a, b) => a - b)).toEqual([7, 30])
  })
  it('plano encerrado à mão continua sem recomeçar sozinho', () => {
    const { e, id, log } = base()
    const x = encerrarRecuperacao(e, `${id}|2`)
    const y = iniciarRecuperacoesPorRegistro(x, { ...x, log: [...x.log, log('Assunto Beta', 6, 2, HOJE, 'novo')] }, HOJE)
    expect(y.recuperacoes ?? []).toHaveLength(0)
  })
})

describe('item 8: progresso do edital separa marcado, praticado e aprendido', () => {
  it('59 itens com prática aparecem como com questões mesmo sem marcação manual; uma questão não é "aprendido"', () => {
    const { e, id } = base()
    const itens: ItemEdital[] = Array.from({ length: 60 }, (_, k) => ({ n: k + 1, bloco: '', materiaId: id, item: `Tema ${k + 1}`, edital: '', nivel: 1 }))
    const log: LogQuestao[] = itens.slice(0, 59).map((i) => ({ id: `l${i.n}`, data: '2026-12-20', materiaId: id, topico: `Tema ${i.n}`, resolvidas: 1, acertos: 1, obs: '' }))
    const eq = Object.fromEntries(itens.map((i) => [`${id}|tema ${i.n}`, { n: i.n, item: i.item, origem: 'manual' as const }]))
    const s: EstadoApp = { ...e, editalItens: itens, log, equivalencias: eq, edital: {}, sessoes: [] }
    const linhas = linhasDoEdital(s, HOJE)
    const r = resumoDoEdital(itens, linhas)
    expect(r.marcadosAMao).toBe(0)
    expect(r.comQuestoes).toBe(59)
    expect(r.comEvidencia).toBe(59)
    expect(r.aprendidos).toBe(0) // 1 questão certa não prova domínio
    expect(r.soEstudados).toBe(59)
  })
  it('marcar à mão conta como marcado, sem virar prática', () => {
    const { e, id } = base()
    const s: EstadoApp = { ...e, log: [], sessoes: [], edital: { '1': 'Teoria' } as EstadoApp['edital'] }
    const r = resumoDoEdital(s.editalItens, linhasDoEdital(s, HOJE))
    expect(r.marcadosAMao).toBe(1)
    expect(r.comEvidencia).toBe(0)
    void id
  })
})

describe('item 9: retorno esperado da matéria e do assunto dizem o horizonte e o custo', () => {
  it('a frase da matéria e a do assunto citam as horas até reavaliar; o tempo ideal só aparece como cota da agenda', () => {
    const { e, id } = base()
    const pr = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE).get(id)!
    const m = rotuloDeGanho(pr).join(' ')
    expect(m).toMatch(/matéria inteira/)
    expect(m).toMatch(/h até reavaliar/)
    expect(m).toMatch(/cota da agenda e não entra na conta/)
    const beta = assuntosDoEstado(e, HOJE).get(id)!.assuntos.find((a) => a.n === 2)!
    const a = rotuloDoAssunto(beta).join(' ')
    expect(a).toMatch(/por hora do assunto/)
    expect(a).toMatch(/h até reavaliar/)
    expect(a).toMatch(/cota da agenda e não entra/)
    expect(a).toMatch(/reavaliação|inéditas/)
  })
})

describe('item 10: equivalências não duplicam questões', () => {
  it('religar o tópico a outro item move a questão (um item só) e confirmar o lote duas vezes não muda nada', () => {
    const { e, id } = base()
    const itens = e.editalItens
    const resolver = (s: EstadoApp) => resolvedorDeEquivalencias(s)(id, 'Assunto Beta').item?.n
    expect(resolver(e)).toBe(2)
    const x = definirEquivalencia(e, id, 'Assunto Beta', itens[2])
    expect(resolver(x)).toBe(3)
    const soma = (s: EstadoApp) => [...assuntosDoEstado(s, HOJE).get(id)!.assuntos].reduce((t, a) => t + a.dominio.resolvidas, 0)
    expect(soma(x)).toBe(soma(e))
    const sem = { ...e, equivalencias: {} }
    const lote = sugestoesParaConfirmar(sem, 'baixa')
    const um = confirmarSugestoes(sem, lote).estado
    const dois = confirmarSugestoes(um, sugestoesParaConfirmar(um, 'baixa')).estado
    expect(soma(dois)).toBe(soma(um))
    expect(soma(um)).toBe(soma(e))
  })
})
