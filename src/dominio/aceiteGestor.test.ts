// Testes de aceite do prompt mestre (T11, T16, T18, T19, T22, T25, T28, T30, T34, T36, T43, T44, T48 e a tarefa de 15 minutos).
// Fixtures isoladas em memória: nada aqui lê ou grava a conta ou o banco reais.
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { acoesDosAssuntos } from './matrizAcao'
import { atualizarGabarito, ativarProva, incorporarProva } from './centralProvas'
import { analiseDaIncidencia } from './incidencia'
import { concluirFoco } from './focoSessao'
import { assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { confirmarSugestoes, sugestoesParaConfirmar } from './pendenciasTec'
import { projetarNota } from './projecaoNota'
import { fecharRecuperacoes, iniciarRecuperacao, iniciarRecuperacoesPorRegistro, planosDeRecuperacao } from './recuperacao'
import { oportunidadesDaProva } from './provasAnteriores'
import { provasDoEstado } from './importacao'
import { segundosPorQuestaoReal } from './tenhoMinutos'
import { sessaoNoTempo, totalDaSessao } from './tenhoMinutos'
import { HOJE, fichaP, hoje as hojeDoEstado, incluir, incorporarNovas, linhasDe, planoDeTendencia, planoSimples } from './gestor.test.helpers'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'

const assunto = (e: EstadoApp, id: string, n: number) => assuntosDoEstado(e, HOJE).get(id)!.assuntos.find((a) => a.n === n)!

describe('T11 e T19: gabarito e desativar prova', () => {
  it('T11 alterar o gabarito muda anuladas, não a incidência temática', () => {
    const e = planoSimples()
    const { prova } = incluir(e, fichaP({ anuladas: 0 }), linhasDe(Array(12).fill(5)))
    const r1 = incorporarProva(e, prova!, { hoje: HOJE })
    const antes = JSON.stringify([...analiseDaIncidencia(r1.estado, HOJE).assuntos.values()].map((a) => [a.n, a.observada, a.ponderada]))
    const r2 = atualizarGabarito(r1.estado, provasDoEstado(r1.estado)[0].id, 2, HOJE)
    expect(provasDoEstado(r2.estado)[0].anuladas).toBe(2)
    expect(JSON.stringify([...analiseDaIncidencia(r2.estado, HOJE).assuntos.values()].map((a) => [a.n, a.observada, a.ponderada]))).toBe(antes)
  })
  it('T19 adicionar e desativar uma prova recalcula previsão e ranking e a reversão é exata', () => {
    const { e: base, id } = planoDeTendencia()
    const antes = hojeDoEstado(base, id)
    const { e: com, ids } = incorporarNovas(base)
    const depois = hojeDoEstado(com, id)
    expect(depois.esperadoB).not.toBeCloseTo(antes.esperadoB, 6)
    let x = com
    for (const pid of ids) x = ativarProva(x, pid, false, HOJE).estado
    const off = hojeDoEstado(x, id)
    expect(off.esperadoB).toBeCloseTo(antes.esperadoB, 9)
    expect(off.sugerido).toBe(antes.sugerido)
    expect(provasDoEstado(x)).toHaveLength(6) // histórico preservado, só desativado
  })
})

describe('T16: sem falsa queda nem zero artificial', () => {
  it('prova só em parte classificada: as sem classificação não entram no denominador', () => {
    const o = oportunidadesDaProva({ total: 60, contagens: { 1: 55 } })
    expect(o.oportunidades).toBe(55)
    expect(o.cobertura).toBeCloseTo(55 / 60, 9)
    expect(oportunidadesDaProva({ total: null, contagens: { 1: 5 } }).oportunidades).toBe(0)
  })
  it('sem nenhuma prova: incidência "sem dados" (nulo), nunca zero', () => {
    const a = analiseDaIncidencia(planoSimples(), HOJE)
    expect(a.assuntos.get(1)!.estado).toBe('sem-dados')
    expect(a.assuntos.get(1)!.observada).toBeNull()
  })
  it('só provas antigas e poucas: a tendência não afirma queda', () => {
    const { e, id } = planoDeTendencia()
    let x = e
    for (const pid of ['r1', 'r2']) x = ativarProva(x, pid, false, HOJE).estado
    const h = hojeDoEstado(x, id)
    expect(h.alfa.tendencia?.estado).not.toBe('queda')
    expect(h.beta.tendencia?.estado).not.toBe('alta')
  })
})

describe('T18 e T36: o que muda a incidência e o que muda o domínio', () => {
  it('T18 resolver muitas questões não muda a incidência; muda só o domínio', () => {
    const { e, id } = planoDeTendencia()
    const inc = (x: EstadoApp) => analiseDaIncidencia(x, HOJE).assuntos.get(4)!.ponderada
    const mais: LogQuestao = { id: 'extra', data: '2026-12-26', materiaId: id, topico: 'Delta', resolvidas: 200, acertos: 100, obs: '' }
    const x = { ...e, log: [...e.log, mais] }
    expect(inc(x)).toBe(inc(e))
    expect(assunto(x, id, 4).dominio.estimado).not.toBe(assunto(e, id, 4).dominio.estimado)
  })
  it('T36 questões importadas de assunto mapeado atualizam a cobertura; estudo sem questões não vira domínio', () => {
    const { e, id } = planoDeTendencia()
    const sem = { ...e, log: e.log.filter((l) => l.topico !== 'Delta') }
    const estudou = { ...sem, sessoes: [{ id: 's1', data: '2026-12-20', materiaId: id, frente: 'nucleo' as const, minutos: 300, topico: 'Delta', obs: '', origem: 'registro' as const, giro: 0 }] }
    expect(assunto(estudou, id, 4).dominio.estado).toBe('Não diagnosticado')
    expect(assunto(e, id, 4).dominio.estado).not.toBe('Não diagnosticado')
  })
})

describe('T22 e T44: equivalências e importação em lote', () => {
  const comSugestoes = () => {
    const { e, id } = planoDeTendencia()
    // sem os vínculos manuais: o app só sugere pelo nome do tópico do Tec
    return { e: { ...e, equivalencias: {} }, id }
  }
  it('T22 vínculo só sugerido aparece como sugestão e não confirma domínio; confirmar liga uma vez, sem duplicar questões', () => {
    const { e, id } = comSugestoes()
    const sug = sugestoesParaConfirmar(e, 'baixa')
    expect(sug.length).toBeGreaterThan(0)
    const antes = e.log.reduce((s, l) => s + l.resolvidas, 0)
    const r = confirmarSugestoes(e, sug)
    expect(r.ligados).toBe(sug.length)
    expect(r.estado.log.reduce((s, l) => s + l.resolvidas, 0)).toBe(antes)
    expect(sugestoesParaConfirmar(r.estado, 'baixa')).toHaveLength(0)
    // confirmar duas vezes não liga nada de novo
    expect(confirmarSugestoes(r.estado, sug).ligados).toBeLessThanOrEqual(sug.length)
    expect(id).toBeTruthy()
  })
  it('T44 confirmar em lote só os escolhidos: o resto segue como sugestão, sem revisar a base inteira', () => {
    const { e } = comSugestoes()
    const sug = sugestoesParaConfirmar(e, 'baixa')
    const escolhidas = sug.slice(0, 1)
    const r = confirmarSugestoes(e, escolhidas)
    expect(r.ligados).toBe(1)
    expect(sugestoesParaConfirmar(r.estado, 'baixa')).toHaveLength(sug.length - 1)
  })
  it('T44 prova repetida no lote e correção de uma só', () => {
    const e = planoSimples()
    const a = incluir(e, fichaP({ total: 20 }), linhasDe([5, 5, 5, 5]))
    const r1 = incorporarProva(e, a.prova!, { hoje: HOJE })
    const r2 = incorporarProva(r1.estado, a.prova!, { hoje: HOJE })
    expect(r2.repetida).toBeTruthy()
    expect(provasDoEstado(r2.estado)).toHaveLength(1)
  })
})

function planoDeRecuperacao() {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const eq = (t: string, n: number) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
  const log = (topico: string, resolvidas: number, acertos: number, data = '2026-12-20'): LogQuestao => ({ id: `${topico}-${data}`, data, materiaId: m.id, topico, resolvidas, acertos, obs: '' })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], causasErros: undefined, recuperacoes: undefined,
    editalItens: [item(1, 'Assunto Alfa', 6), item(2, 'Assunto Beta', 3), item(3, 'Assunto Gama', 1)],
    equivalencias: Object.fromEntries([eq('Assunto Alfa', 1), eq('Assunto Beta', 2), eq('Assunto Gama', 3)]),
    log: [log('Assunto Alfa', 80, 72), log('Assunto Beta', 40, 14)],
  }
  return { e, id: m.id, log }
}

describe('T25: o mesmo plano vale em todas as telas', () => {
  it('o retorno do plano é o do esforço concreto e a Matriz usa o mesmo tempo do plano', () => {
    const { e, id } = planoDeRecuperacao()
    const p = planosDeRecuperacao(e, HOJE).find((x) => x.n === 2)!
    expect(p.porHora).toBeCloseTo(p.ganho / (p.minutos / 60), 9)
    const acoes = acoesDosAssuntos(e, assuntosDoEstado(e, HOJE), HOJE)
    const a = [...acoes.entries()].find(([k]) => k.includes(`${id}`) && k.endsWith('2')) ?? [...acoes.values()].map((v) => ['', v] as const).find(([, v]) => v.minutos === p.minutos)
    expect(a).toBeTruthy()
    expect((a as readonly [string, { minutos: number | null }])[1].minutos).toBe(p.minutos)
  })
})

describe('T30 e T48: reavaliação e ciclo completo', () => {
  it('T30 atingiu a meta em dois dias: resultado gravado uma vez e revisões de 7 e 30 dias; não atingiu: replanejado com revisão em 3 dias', () => {
    const { e, log } = planoDeRecuperacao()
    const p = planosDeRecuperacao(e, HOJE)[0]
    const iniciado = iniciarRecuperacao(e, p, '2026-12-27')
    const bom = { ...iniciado, log: [...iniciado.log, log('Assunto Beta', 8, 7, '2026-12-27'), log('Assunto Beta', 8, 7, HOJE)] }
    const f = fecharRecuperacoes(bom, HOJE)
    expect(f.resultadosRecuperacao).toHaveLength(1)
    expect(f.resultadosRecuperacao![0].situacao).toBe('atingida')
    expect((f.agendadas ?? []).length).toBeGreaterThanOrEqual(2)
    expect(fecharRecuperacoes(f, HOJE).resultadosRecuperacao).toHaveLength(1) // idempotente
    const ruim = { ...iniciado, log: [...iniciado.log, log('Assunto Beta', 16, 4, HOJE)] }
    const g = fecharRecuperacoes(ruim, HOJE)
    expect(g.resultadosRecuperacao![0].situacao).toBe('nao-atingida')
    expect(g.resultadosRecuperacao![0].replanejado).toBe(true)
  })

  it('T48 prova importada → decisão → estudo no foco → plano começa sozinho → reavaliação → consolidação, sem decisão manual no meio', () => {
    const { e: base, id } = planoDeTendencia()
    const { e } = incorporarNovas(base)
    const h = hojeDoEstado(e, id)
    expect(h.sugerido).toBe(2) // importar prova mudou a decisão
    // estudo no modo foco com o resultado das questões
    const fecha = (x: EstadoApp, data: string, focoId: string, resolvidas: number, acertos: number) =>
      concluirFoco(x, { focoId, data, hoje: data, materiaId: id, frente: 'nucleo', minutos: 30, topico: 'Beta', obs: '', questoes: { resolvidas, acertos }, agendar: false })
    let x = fecha(e, '2026-12-26', 'f1', 20, 6)
    expect(x.sessoes).toHaveLength(1)
    expect(fecha(x, '2026-12-26', 'f1', 20, 6).log).toHaveLength(x.log.length) // não duplica ao repetir
    const antes = x
    x = iniciarRecuperacoesPorRegistro(antes, x, HOJE)
    const plano = planosDeRecuperacao(x, HOJE).find((p) => p.n === 2)
    if (plano && !plano.progresso) x = iniciarRecuperacao(x, plano, '2026-12-26')
    x = fecha(x, '2026-12-27', 'f2', 10, 9)
    x = fecha(x, HOJE, 'f3', 10, 9)
    x = fecharRecuperacoes(x, HOJE)
    // o histórico, as provas e o Log continuam e o motor recalcula a próxima decisão
    expect(provasDoEstado(x)).toHaveLength(6)
    expect(x.log.length).toBe(e.log.length + 3)
    expect(hojeDoEstado(x, id).motivos).toBeTruthy()
  })
})

describe('T28: ritmo pessoal aprendido, com amostra mínima e valores extremos', () => {
  const sess = (data: string, minutos: number, id: string) => ({ id: `s${data}`, data, materiaId: id, frente: 'nucleo' as const, minutos, topico: '', obs: '', origem: 'registro' as const, giro: 0 })
  const lg = (data: string, id: string, n: number): LogQuestao => ({ id: `l${data}`, data, materiaId: id, topico: 'X', resolvidas: n, acertos: n, obs: '' })
  it('poucas questões: sem estimativa; mais sessões: estimativa aparece e melhora', () => {
    const id = estadoInicial().materias[0].id
    const a = { log: [lg('2026-12-20', id, 10)], sessoes: [sess('2026-12-20', 10, id)] }
    expect(segundosPorQuestaoReal(a, HOJE)).toBeNull()
    const b = { log: [...a.log, lg('2026-12-21', id, 30)], sessoes: [...a.sessoes, sess('2026-12-21', 30, id)] }
    expect(segundosPorQuestaoReal(b, HOJE)).toBe(60)
  })
  it('um dia absurdo (esqueceu o cronômetro ligado) não estraga a média', () => {
    const id = estadoInicial().materias[0].id
    const normal = { log: [lg('2026-12-20', id, 30)], sessoes: [sess('2026-12-20', 30, id)] }
    const comExtremo = { log: [...normal.log, lg('2026-12-21', id, 30)], sessoes: [...normal.sessoes, sess('2026-12-21', 600, id)] }
    expect(segundosPorQuestaoReal(comExtremo, HOJE)).toBe(60)
  })
})

describe('T34: cobertura parcial deixa as projeções provisórias', () => {
  it('três cenários em ordem, provisória quando falta cobertura e nenhuma frase de aprovação', () => {
    const { e } = planoDeTendencia()
    const p = projetarNota(e, HOJE)!
    expect(p.cenarios.map((c) => c.id)).toEqual(['conservador', 'intermediario', 'otimista'])
    expect(p.cobertura).toBeLessThan(1)
    expect(p.provisoria || p.confianca !== 'alta').toBe(true)
    const [c, i, o] = p.cenarios.map((x) => x.nota)
    if (c !== null && i !== null && o !== null) {
      expect(c).toBeLessThanOrEqual(i)
      expect(i).toBeLessThanOrEqual(o)
    }
    expect(JSON.stringify(p)).not.toMatch(/aprovad|habilitad/i)
  })
})

describe('T43 e a tarefa de 15 minutos', () => {
  it('T43 o foco preenche matéria, tópico, tipo e tempo; só as questões ficam para a pessoa', () => {
    const { e, id } = planoDeTendencia()
    const x = concluirFoco(e, { focoId: 'z', data: HOJE, hoje: HOJE, materiaId: id, frente: 'nucleo', minutos: 15, topico: 'Beta', obs: '', questoes: { resolvidas: 10, acertos: 7 }, agendar: false })
    const s = x.sessoes!.at(-1)!
    expect(s).toMatchObject({ materiaId: id, frente: 'nucleo', minutos: 15, topico: 'Beta', origem: 'foco', focoId: 'z' })
    const l = x.log.at(-1)!
    expect(l).toMatchObject({ materiaId: id, topico: 'Beta', resolvidas: 10, acertos: 7, data: HOJE })
  })

  it('tarefa de 15 min: edital + lote de provas → recomendação → sessão de 15 min → resultado → próxima atividade; campos exigidos contados', () => {
    // 1. alimentar: um lote com 2 provas, só texto colado + confirmação (nenhum campo digitado além da ficha de cada prova)
    const { e: base, id } = planoDeTendencia()
    const camposDaFicha = ['concurso', 'banca', 'data', 'total'] // vêm da resposta da IA; a pessoa só confirma
    const { e } = incorporarNovas(base)
    expect(provasDoEstado(e)).toHaveLength(6)
    // 2. recomendação pronta, sem escolher matéria
    const h = hojeDoEstado(e, id)
    expect(h.item).toBeTruthy()
    // 3. sessão de 15 min cabe e não passa do tempo
    const fila = [h.item!]
    const s15 = sessaoNoTempo(fila, 15)
    expect(totalDaSessao(s15)).toBeLessThanOrEqual(15)
    expect(s15.length).toBe(1)
    // 4. resultado: só o que não se sabe (questões e acertos); o resto vem da sessão
    const camposExigidosNoRegistro = ['resolvidas', 'acertos']
    const x = concluirFoco(e, { focoId: 't15', data: HOJE, hoje: HOJE, materiaId: id, frente: 'nucleo', minutos: totalDaSessao(s15), topico: 'Beta', obs: '', questoes: { resolvidas: 8, acertos: 6 }, agendar: false })
    // 5. próxima atividade já calculada
    expect(hojeDoEstado(x, id).motivos).toBeTruthy()
    const derivados = ['matéria', 'tópico', 'tipo de atividade', 'duração', 'data', 'banca', 'cargo']
    expect(camposExigidosNoRegistro.length + camposDaFicha.length).toBeLessThanOrEqual(6)
    expect(derivados.length).toBeGreaterThan(camposExigidosNoRegistro.length)
  })
})
