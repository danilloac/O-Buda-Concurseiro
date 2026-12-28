import { describe, expect, it } from 'vitest'
import { aplicarRetificacao } from './centralEdital'
import { AGORA, HOJE, comTrt4, comTrt8, plano as planoDeConcursos } from './concursos.test.helpers'
import { concursoDoItem } from './edital'
import { concursosVivos, definirQuestoesDaMateria, quadroPreenchido, salvarQuadro } from './quadroConcurso'
import { assuntosDoEstado } from './dominioAssunto'
import { pontosPorHora, prioridadesDasMaterias, rotuloDeGanho } from './dominioMateria'
import { linhasDoGiro, planoDoDia } from './giro'
import type { Rascunho } from './importacao'
import type { EstadoApp, ItemEdital, LogQuestao, Materia } from './tipos'

// ============================================================ P0 1: prévia e recálculo da retificação

const ganhoTotal = (e: EstadoApp) => [...assuntosDoEstado(e, HOJE).values()].reduce((t, d) => t + d.assuntos.reduce((s, a) => s + a.ganho, 0), 0)
const rascunho = (e: EstadoApp, itens: string[], extra: Partial<Rascunho['materias'][number]> = {}): Rascunho => {
  const m = e.materias.find((x) => x.id === 'port')!
  return { concurso: '', banca: '', data: '', materias: [{ nome: m.nome, bloco: '', itens: itens.map((texto) => ({ texto, nivel: 1, relev: null, incid: 0 })), questoes: null, peso: m.pesoBloco, ...extra }] }
}
const ret = (e: EstadoApp, r: Rascunho, o: { concursoAlvo?: string; remover?: number[] } = {}) =>
  aplicarRetificacao(e, r, { rotulo: 'R', fonte: 'x', escopo: 'pontual', hoje: HOJE, agora: AGORA, ...o })

describe('retificação só de um concurso, em plano com dois concursos e SEM quadro preenchido (o caminho do auditor)', () => {
  const e = planoDeConcursos() // dois concursos, nenhum quadro
  const nova = rascunho(e, ['Tema fictício'])

  it('não cria quadro vazio: o cálculo por concurso não liga sozinho e o ganho não salta (antes 3,0 → 8,0)', () => {
    expect(e.quadros).toBeUndefined()
    const isolado = ret(e, nova, { concursoAlvo: 'TRT 8' })
    // o estado que seria gravado ao aplicar não ganhou quadro nenhum
    expect(isolado.estado.quadros ?? {}).toEqual({})
    expect(ganhoTotal(isolado.estado)).toBeCloseTo(ganhoTotal(e), 1)
    const ganhos = isolado.impacto.linhas.filter((x) => x.tipo === 'ganho')
    const num = (t: string) => Number(t.replace(' pts', '').replace(',', '.'))
    const dosExistentes = ganhos.find((x) => x.titulo.includes('já existiam'))
    expect(dosExistentes ? Math.abs(num(dosExistentes.depois) - num(dosExistentes.antes)) : 0).toBeLessThan(0.3)
    const escopo = isolado.impacto.linhas.find((x) => x.tipo === 'escopo')!
    expect(escopo.motivo).toMatch(/iguais antes e depois/)
    expect(escopo.motivo).not.toMatch(/por concurso/)
  })

  it('o escopo exclusivo do TRT 8 e o plano inteiro dão o mesmo ganho e o mesmo estado de quadros', () => {
    const isolado = ret(e, nova, { concursoAlvo: 'TRT 8' })
    const inteiro = ret(e, nova)
    expect(ganhoTotal(isolado.estado)).toBeCloseTo(ganhoTotal(inteiro.estado), 6)
    expect(isolado.estado.quadros).toEqual(inteiro.estado.quadros)
    expect(isolado.impacto.linhas.filter((x) => x.tipo === 'ganho').map((x) => [x.antes, x.depois])).toEqual(inteiro.impacto.linhas.filter((x) => x.tipo === 'ganho').map((x) => [x.antes, x.depois]))
  })

  it('as matérias que o texto não citou não "mudam de prioridade" sem explicação', () => {
    const r = ret(e, nova, { concursoAlvo: 'TRT 8' })
    for (const l of r.impacto.linhas.filter((x) => x.tipo === 'materia' && x.titulo !== 'Português')) {
      expect(l.motivo).toMatch(/o texto não alterou esta matéria.*estimado pelo nº de itens.*não de incidência/)
    }
  })

  it('rollback: aplicar não mexe no estado de antes', () => {
    const antes = JSON.stringify(e)
    ret(e, nova, { concursoAlvo: 'TRT 8' })
    expect(JSON.stringify(e)).toBe(antes)
  })

  it('quando o texto TRAZ o quadro, o plano passa a calcular por concurso e a prévia diz que os pontos não são comparáveis', () => {
    const comQuestoes = rascunho(e, ['Tema fictício'], { questoes: 20 })
    const r = ret(e, comQuestoes, { concursoAlvo: 'TRT 8' })
    expect(Object.keys(r.estado.quadros ?? {})).toEqual(['TRT 8'])
    const escopo = r.impacto.linhas.find((x) => x.tipo === 'escopo')!
    expect(escopo.motivo).toMatch(/passa a calcular o ganho por concurso.*escalas diferentes.*não são comparáveis/)
    const comuns = r.impacto.linhas.find((x) => x.titulo.includes('já existiam'))
    if (comuns) expect(comuns.motivo).toMatch(/de escala, não de prioridade/)
  })
})

describe('retificação com quadros já preenchidos (os dois concursos)', () => {
  const e = comTrt4(comTrt8(planoDeConcursos()))
  const quadro = (x: EstadoApp, c: string) => JSON.stringify([x.quadros?.[c]?.materias, x.quadros?.[c]?.regras, x.quadros?.[c]?.regrasConfirmadas, x.quadros?.[c]?.prioridade])

  it('entrada idêntica (itens que já existem): nada de ganho, nada de quadro, nada de população', () => {
    const r = ret(e, rascunho(e, ['Sintaxe', 'Ortografia']), { concursoAlvo: 'TRT 8' })
    expect(r.diferenca.adicionados).toHaveLength(0)
    expect(r.impacto.linhas.filter((x) => x.tipo === 'ganho' || x.tipo === 'entrou' || x.tipo === 'saiu')).toEqual([])
    expect(ganhoTotal(r.estado)).toBeCloseTo(ganhoTotal(e), 6)
  })

  it('novo tópico só no TRT 8: quadro, regras e prioridade do TRT 8 ficam como estavam e o TRT 4 fica intacto', () => {
    const r = ret(e, rascunho(e, ['Tema fictício']), { concursoAlvo: 'TRT 8' })
    expect(quadro(r.estado, 'TRT 8')).toBe(quadro(e, 'TRT 8'))
    expect(quadro(r.estado, 'TRT 4')).toBe(quadro(e, 'TRT 4'))
    expect(r.estado.quadros?.['TRT 8']?.versaoEdital).toBe('R')
    const novo = r.estado.editalItens.find((i) => i.item === 'Tema fictício')!
    expect(concursoDoItem(novo)).toBe('TRT 8')
    const doTrt4 = (x: EstadoApp) => x.editalItens.filter((i) => ['TRT 4', null].includes(concursoDoItem(i))).map((i) => i.item)
    expect(doTrt4(r.estado)).toEqual(doTrt4(e))
    // a regra da nota do plano (e a de cada concurso) não foi tocada
    expect(r.estado.notaSimulada).toEqual(e.notaSimulada)
    expect(r.impacto.linhas.find((x) => x.tipo === 'escopo')!.motivo).toMatch(/iguais antes e depois/)
  })

  it('remoção explícita: o assunto marcado sai, o ganho dele aparece à parte e o quadro não muda', () => {
    const n = e.editalItens.find((i) => i.item === 'Ortografia')!.n
    const r = ret(e, rascunho(e, ['Sintaxe']), { concursoAlvo: 'TRT 8', remover: [n] })
    // item comum a dois concursos: sai só do TRT 8 e continua no TRT 4 ("Só TRT 4"), com o mesmo número
    const item = r.estado.editalItens.find((i) => i.n === n)!
    expect(concursoDoItem(item)).toBe('TRT 4')
    expect(concursoDoItem(r.estado.editalItens.find((i) => i.item === 'Sintaxe')!)).toBeNull()
    expect(r.estado.editalItens).toHaveLength(e.editalItens.length)
    expect(quadro(r.estado, 'TRT 8')).toBe(quadro(e, 'TRT 8'))
  })

  it('alteração de peso explícita: só o número que o texto traz muda, no quadro do concurso certo, e a prévia diz que o quadro mudou', () => {
    const r = ret(e, rascunho(e, ['Sintaxe'], { questoes: 25 }), { concursoAlvo: 'TRT 8' })
    expect(r.estado.quadros?.['TRT 8']?.materias['port']?.questoes).toBe(25)
    expect(r.estado.quadros?.['TRT 4']?.materias['port']?.questoes).toBe(12)
    expect(r.estado.quadros?.['TRT 8']?.materias['dir']?.questoes).toBe(20)
    expect(r.impacto.linhas.find((x) => x.tipo === 'escopo')!.motivo).toMatch(/mudaram, e isso também mexe no ganho/)
  })
})

// ============================================================ P0 2: retorno por hora com custo de intervenção

function planoDeSete(extra: Partial<EstadoApp> = {}, minPorInedita?: number): EstadoApp {
  const e0 = planoDeConcursos({ provas: [], editalItens: [], log: [] })
  const mk = (id: string): Materia => ({ id, nome: id.toUpperCase(), entraNoGiro: true, nivel: 'Dificuldade', nivelAuto: false, temCauda: true, itensEdital: 1, pesoBloco: 1, questoesProva: 10 })
  const defs: [string, number, number][] = [['m1', 2, 40], ['m2', 12, 40], ['m3', 3, 50], ['m4', 14, 50], ['m5', 4, 60], ['m6', 1, 60], ['m7', 10, 40]]
  let n = 0
  const itens: ItemEdital[] = defs.flatMap(([id, k]) => Array.from({ length: k }, (_, i) => ({ n: ++n, bloco: 'Gerais', materiaId: id, item: `${id} item ${i + 1}`, edital: '', nivel: 1 })))
  const log: LogQuestao[] = defs.map(([id, , ac]) => ({ id: `l${id}`, data: '2026-12-20', materiaId: id, topico: '', resolvidas: 20, acertos: Math.round((ac / 100) * 20), obs: '' }))
  const materias = defs.map(([id]) => ({ ...mk(id), itensEdital: itens.filter((i) => i.materiaId === id).length }))
  return {
    ...e0,
    parametros: { ...e0.parametros, ...(minPorInedita ? { minPorInedita } : {}) },
    materias,
    editalItens: itens,
    log,
    giro: { ...e0.giro, ordem: materias.map((m) => m.id) },
    ...extra,
  }
}
const prio = (e: EstadoApp) => prioridadesDasMaterias(e, linhasDoGiro(e), HOJE)

describe('retorno por hora: o divisor é o custo da intervenção, não a cota do ciclo', () => {
  it('dobrar as horas da semana (cota do ciclo) não mexe no retorno da matéria nem do assunto', () => {
    const e = planoDeSete()
    const dobro = { ...e, parametros: { ...e.parametros, horasSemana: e.parametros.horasSemana.map((h) => h * 2) } }
    const a = prio(e).get('m2')!
    const b = prio(dobro).get('m2')!
    expect(b.cotaDoCiclo).toBeGreaterThan(a.cotaDoCiclo * 1.5) // a cota mudou de verdade
    expect(b.horas).toBeCloseTo(a.horas, 9)
    expect(b.porHora).toBeCloseTo(a.porHora, 9)
    const x = assuntosDoEstado(e, HOJE).get('m1')!.assuntos[0]
    const y = assuntosDoEstado(dobro, HOJE).get('m1')!.assuntos[0]
    expect(y.horas).toBeGreaterThan(x.horas)
    expect(y.porHora).toBeCloseTo(x.porHora, 9)
  })

  it('matéria e assunto usam o mesmo custo: o retorno da matéria é a razão das somas e fica entre os assuntos', () => {
    const e = planoDeSete()
    const m = prio(e).get('m1')!
    const assuntos = assuntosDoEstado(e, HOJE).get('m1')!.assuntos
    expect(m.horas).toBeCloseTo(assuntos.reduce((s, a) => s + a.horasAteReavaliar, 0), 9)
    expect(m.assuntosNoCusto).toBe(assuntos.length)
    const porHora = assuntos.map((a) => a.porHora)
    expect(m.porHora).toBeGreaterThanOrEqual(Math.min(...porHora) * 0.5)
    expect(m.porHora).toBeLessThanOrEqual(Math.max(...porHora) * 2)
  })

  it('mais tempo real de intervenção (minutos por inédita) reduz o retorno com o mesmo ganho', () => {
    const lento = prio(planoDeSete({}, 4)).get('m3')!
    const rapido = prio(planoDeSete({}, 2)).get('m3')!
    expect(lento.ganho).toBeCloseTo(rapido.ganho, 9)
    expect(lento.horas).toBeGreaterThan(rapido.horas)
    expect(lento.porHora).toBeLessThan(rapido.porHora)
  })

  it('mais incidência na prova (questões da matéria) aumenta o ganho e a prioridade, o resto igual', () => {
    const e = planoDeSete()
    const mais = { ...e, materias: e.materias.map((m) => (m.id === 'm3' ? { ...m, questoesProva: 20 } : m)) }
    const a = prio(e).get('m3')!
    const b = prio(mais).get('m3')!
    expect(b.ganho).toBeGreaterThan(a.ganho)
    expect(b.horas).toBeCloseTo(a.horas, 9)
    expect(b.porHora).toBeGreaterThan(a.porHora)
  })

  it('ganho zero (já na meta) não divide por zero: retorno 0, sem NaN', () => {
    const e = planoDeSete()
    const certo = { ...e, log: e.log.map((l) => (l.materiaId === 'm6' ? { ...l, resolvidas: 200, acertos: 200 } : l)) }
    const p = prio(certo).get('m6')!
    expect(p.ganho).toBe(0)
    expect(p.porHora).toBe(0)
    expect(Number.isFinite(p.horas) && p.horas > 0).toBe(true)
    for (const a of assuntosDoEstado(certo, HOJE).get('m6')!.assuntos) expect(Number.isFinite(a.porHora)).toBe(true)
  })

  it('sem dados: a recomendação é provisória e o retorno é finito', () => {
    const e = planoDeSete()
    const sem = { ...e, log: e.log.filter((l) => l.materiaId !== 'm5') }
    const p = prio(sem).get('m5')!
    expect(p.dominio.provisorio).toBe(true)
    expect(Number.isFinite(p.porHora)).toBe(true)
    expect(rotuloDeGanho(p).join(' ')).toMatch(/Estimativa provisória/)
  })

  it('matéria sem edital: custo de um assunto só, não zero e não a cota', () => {
    const e = planoDeSete()
    const semEdital = { ...e, editalItens: e.editalItens.filter((i) => i.materiaId !== 'm6'), materias: e.materias.map((m) => (m.id === 'm6' ? { ...m, itensEdital: 0 } : m)) }
    const p = prio(semEdital).get('m6')!
    expect(p.assuntosNoCusto).toBe(0)
    expect(p.horas).toBeGreaterThan(0)
    expect(Number.isFinite(p.porHora)).toBe(true)
  })
})

describe('Hoje: antes e depois com dados de teste (7 matérias, 5 vagas, 8 h)', () => {
  const e = planoDeSete()
  const linhas = linhasDoGiro(e)
  const pr = prio(e)
  // "antes" = a conta de PR #89 a #123: ganho ÷ tempo ideal da matéria no ciclo
  const antes = new Map([...pr].map(([id, p]) => [id, (p.ganho / p.cotaDoCiclo) * (p.fator ?? 1)]))
  const depois = pontosPorHora(pr)
  const ordem = (m: Map<string, number>) => planoDoDia(e, 8, linhas, 0, { erros: 0, revisao: 0 }, HOJE, m).materias.map((x) => x.materia.id)

  it('antes: a cota igual para todas empata o ranking e o ganho bruto decide; depois: entram as que rendem por hora de intervenção', () => {
    expect(ordem(antes)).toEqual(['m1', 'm2', 'm7', 'm3', 'm4'])
    expect(ordem(depois)).toEqual(['m6', 'm1', 'm3', 'm7', 'm2'])
  })

  it('o tamanho do edital pesa só até 5 intervenções: m2 (12 assuntos) custa 5 unidades, m1 (2 assuntos) custa 2, com o mesmo ganho', () => {
    const p = prio(e)
    expect(p.get('m2')!.ganho).toBeCloseTo(p.get('m1')!.ganho, 9)
    expect(p.get('m2')!.horas / p.get('m1')!.horas).toBeCloseTo(5 / 2, 6)
  })

  it('a ordem do Hoje continua sendo a do plano do dia (a matéria com plano de recuperação não passa na frente por isso)', () => {
    expect(ordem(depois).length).toBe(5)
    expect(new Set(ordem(depois)).size).toBe(5)
  })
})

describe('o mesmo conteúdo fatiado em 5 ou em 14 itens rende o mesmo por hora', () => {
  const com = (k: number) => {
    const e = planoDeSete()
    const itens = e.editalItens.filter((i) => i.materiaId !== 'm3')
    const novos: ItemEdital[] = Array.from({ length: k }, (_, i) => ({ n: 1000 + i, bloco: 'Gerais', materiaId: 'm3', item: `fatia ${i + 1}`, edital: '', nivel: 1 }))
    return { ...e, editalItens: [...itens, ...novos], materias: e.materias.map((m) => (m.id === 'm3' ? { ...m, itensEdital: k } : m)) }
  }
  it('mesma matéria, mesmas questões e mesmo domínio: o retorno e a ordem não mudam com o nº de itens (a partir de 5)', () => {
    const a = prio(com(5)).get('m3')!
    const b = prio(com(14)).get('m3')!
    expect(a.ganho).toBeCloseTo(b.ganho, 9)
    expect(b.horas).toBeCloseTo(a.horas, 6)
    expect(b.porHora).toBeCloseTo(a.porHora, 6)
    // as outras matérias não se mexem, e m3 continua exatamente no mesmo lugar da escala
    const x = pontosPorHora(prio(com(5)))
    const y = pontosPorHora(prio(com(14)))
    for (const [id, v] of x) expect(y.get(id)!).toBeCloseTo(v, 6)
  })
})

describe('quadro vazio já gravado por retificação antiga', () => {
  it('um quadro só com a versão do edital não liga o cálculo por concurso nem muda o Hoje, e nada é apagado', () => {
    const e = planoDeConcursos()
    const gravado: EstadoApp = { ...e, quadros: { 'TRT 8': { v: 1, versao: 1, versaoEdital: 'Retificação 1', materias: {}, historico: [{ versao: 1, em: AGORA, resumo: 'Edital: Retificação 1' }] } } }
    expect(quadroPreenchido(gravado.quadros!['TRT 8'])).toBe(false)
    expect(concursosVivos(gravado, HOJE)).toBeNull()
    expect(ganhoTotal(gravado)).toBeCloseTo(ganhoTotal(e), 9)
    const p1 = prio(gravado)
    const p0 = prio(e)
    for (const [id, p] of p0) expect(p1.get(id)!.porHora).toBeCloseTo(p.porHora, 9)
    expect(gravado.quadros!['TRT 8']).toBeDefined()
    // com qualquer informação de verdade (questões, regras, importância ou conclusão) volta a valer
    const comQuestoes = definirQuestoesDaMateria(gravado, 'TRT 8', 'port', 20, 'oficial', AGORA)
    expect(concursosVivos(comQuestoes, HOJE)).not.toBeNull()
    const comPrioridade = salvarQuadro(gravado, 'TRT 8', { prioridade: 'alta' }, 'x', AGORA)
    expect(concursosVivos(comPrioridade, HOJE)).not.toBeNull()
  })
})
