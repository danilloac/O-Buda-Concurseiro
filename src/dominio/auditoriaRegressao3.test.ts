import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { agendarAutomatico } from './agendadas'
import { HOJE, comTrt4, comTrt8, plano as planoDeConcursos } from './concursos.test.helpers'
import { assuntosDoEstado, ehAprendido, rotuloDoAssunto } from './dominioAssunto'
import { resolvedorDeEquivalencias } from './equivalencia'
import { pontosPorHora, prioridadesDasMaterias, rotuloDeGanho } from './dominioMateria'
import { CAPTURA_PROVISORIA, capturaDaIntervencao, capturasObservadas, fraseDoGanhoProvavel, ganhoProvavel, MIN_RESULTADOS } from './ganhoProvavel'
import { linhasDoGiro } from './giro'
import { chaveTec } from './tecPlanilha'
import { notaDoConcurso } from './quadroConcurso'
import { fecharRecuperacoes, iniciarRecuperacoesPorRegistro, planosDeRecuperacao } from './recuperacao'
import { dataDaProvaDoTopico, intervalosAutomaticos } from './revisaoAdaptativa'
import { ritmoDasMaterias } from './ritmoMaterias'
import { porQueDoItem } from './tenhoMinutos'
import type { EstadoApp, ItemEdital, LogQuestao, ResultadoRecuperacao } from './tipos'

// ============================================================ fixture de um assunto por item, com ligações manuais

function base(extra: Partial<EstadoApp> = {}) {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const log = (topico: string, resolvidas: number, acertos: number, data = '2026-12-01', id = `${topico}-${data}`): LogQuestao => ({ id, data, materiaId: m.id, topico, resolvidas, acertos, obs: '' })
  const nomes = ['Assunto Alfa', 'Assunto Beta', 'Assunto Gama', 'Assunto Delta']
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
    editalItens: nomes.map((t, k) => item(k + 1, t, 6 - k)),
    equivalencias: Object.fromEntries(nomes.map((t, k) => [chaveTec(m.id, t), { n: k + 1, item: t, origem: 'manual' as const }])),
    log: nomes.map((t) => log(t, 20, 8)), // 40% em cada um
    ...extra,
  }
  return { e, id: m.id, log, nomes }
}

const resultado = (id: string, n: number, acerto: number | null, over: Partial<ResultadoRecuperacao> = {}): ResultadoRecuperacao => ({
  chave: `${id}|${n}`,
  item: `Assunto ${n}`,
  materiaId: id,
  desde: '2026-12-10',
  fechadoEm: '2026-12-20',
  situacao: acerto !== null && acerto >= 0.8 ? 'atingida' : 'nao-atingida',
  acerto,
  feitas: 10,
  meta: 0.8,
  ...over,
})

// ============================================================ P0 retorno por hora: potencial × provável × horas × prioridade

describe('ganho potencial, provável, horas até reavaliar e prioridade por hora', () => {
  it('sem planos fechados a taxa é uma faixa provisória declarada, e o ganho provável é potencial × taxa', () => {
    const { e } = base()
    const c = capturaDaIntervencao(e)
    expect(c).toMatchObject({ origem: 'provisoria', amostra: 0, central: CAPTURA_PROVISORIA.central, min: CAPTURA_PROVISORIA.min, max: CAPTURA_PROVISORIA.max })
    const g = ganhoProvavel(2, c)
    expect(g.valor).toBeCloseTo(1, 6)
    expect(g.min).toBeCloseTo(0.5, 6)
    expect(g.max).toBeCloseTo(1.5, 6)
    expect(g.valor).toBeLessThan(2) // provável é menor que o potencial
  })

  it('ganho zero ou negativo não gera ganho provável', () => {
    const c = capturaDaIntervencao(base().e)
    expect(ganhoProvavel(0, c)).toEqual({ valor: 0, min: 0, max: 0 })
    expect(ganhoProvavel(-1, c).valor).toBe(0)
  })

  it('o assunto expõe os quatro números separados e a frase diz que a taxa é provisória', () => {
    const { e, id } = base()
    const a = assuntosDoEstado(e, HOJE).get(id)!.assuntos.find((x) => x.ganho > 0)!
    expect(a.ganho).toBeGreaterThan(0)
    expect(a.horasAteReavaliar).toBeGreaterThan(0)
    expect(a.porHora).toBeCloseTo(a.ganho / a.horasAteReavaliar, 8)
    expect(a.captura.origem).toBe('provisoria')
    expect(rotuloDoAssunto(a).join(' ')).toMatch(/Ganho provável ao reavaliar/)
    expect(fraseDoGanhoProvavel(a.ganho, a.captura)).toMatch(/Ganho provável.*Taxa provisória de 25% a 75%.*sem calibração.*Não reordena/)
  })

  it('a taxa não reordena: calibrar com planos fechados muda o provável, não a prioridade por hora nem a ordem do dia', () => {
    const { e, id } = base()
    const antes = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE)
    const calibrado: EstadoApp = { ...e, resultadosRecuperacao: [resultado(id, 1, 0.48), resultado(id, 2, 0.56), resultado(id, 3, 0.72)] }
    const depois = prioridadesDasMaterias(calibrado, linhasDoGiro(calibrado), HOJE)
    expect(depois.get(id)!.captura.origem).toBe('observada')
    expect(depois.get(id)!.captura.central).not.toBe(antes.get(id)!.captura.central)
    expect(depois.get(id)!.porHora).toBeCloseTo(antes.get(id)!.porHora, 10)
    expect([...pontosPorHora(depois)]).toEqual([...pontosPorHora(antes)])
    const aa = assuntosDoEstado(e, HOJE).get(id)!.assuntos.map((x) => [x.n, x.porHora])
    const bb = assuntosDoEstado(calibrado, HOJE).get(id)!.assuntos.map((x) => [x.n, x.porHora])
    expect(bb).toEqual(aa)
  })

  it('a frase da matéria separa potencial, provável, horas e prioridade por hora', () => {
    const { e, id } = base()
    const p = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE).get(id)!
    const t = rotuloDeGanho(p).join(' | ')
    expect(t).toMatch(/Ganho potencial de/)
    expect(t).toMatch(/h até reavaliar/)
    expect(t).toMatch(/ponto por hora/)
    expect(t).toMatch(/Ganho provável ao reavaliar/)
  })
})

describe('calibração do ganho provável com planos de recuperação fechados', () => {
  it('três medidas válidas viram taxa observada: mediana e quartis da fração da distância até a meta', () => {
    const { e, id } = base()
    // antes 40%, meta 80%: acerto .48 → 0,2; .56 → 0,4; .72 → 0,8
    const x: EstadoApp = { ...e, resultadosRecuperacao: [resultado(id, 1, 0.48), resultado(id, 2, 0.56), resultado(id, 3, 0.72)] }
    expect(capturasObservadas(x).map((v) => Math.round(v * 100) / 100).sort()).toEqual([0.2, 0.4, 0.8])
    const c = capturaDaIntervencao(x)
    expect(c.origem).toBe('observada')
    expect(c.amostra).toBe(3)
    expect(c.central).toBeCloseTo(0.4, 6)
    expect(c.min).toBeCloseTo(0.3, 6)
    expect(c.max).toBeCloseTo(0.6, 6)
    expect(fraseDoGanhoProvavel(1, c)).toMatch(/taxa de 40%.*3 planos de recuperação fechados.*associação, não garantia/)
  })

  it(`menos de ${MIN_RESULTADOS} medidas mantém a taxa provisória (nada é calibrado com um ou dois casos)`, () => {
    const { e, id } = base()
    const x: EstadoApp = { ...e, resultadosRecuperacao: [resultado(id, 1, 0.48), resultado(id, 2, 0.56)] }
    expect(capturaDaIntervencao(x).origem).toBe('provisoria')
  })

  it('resultado sem reavaliação, com poucas questões, sem Log antes ou já na meta antes não entra', () => {
    const { e, id, log } = base()
    const x: EstadoApp = {
      ...e,
      log: [...e.log, log('Assunto Epsilon', 20, 19)],
      editalItens: [...e.editalItens, { n: 5, bloco: '', materiaId: id, item: 'Assunto Epsilon', edital: '', nivel: 1, incid: 1 }],
      equivalencias: { ...e.equivalencias, [chaveTec(id, 'Assunto Epsilon')]: { n: 5, item: 'Assunto Epsilon', origem: 'manual' } },
      resultadosRecuperacao: [
        resultado(id, 1, null),
        resultado(id, 2, 0.6, { feitas: 3 }),
        resultado(id, 9, 0.6), // item sem Log antes
        resultado(id, 5, 0.9), // já tinha 95% antes
      ],
    }
    expect(capturasObservadas(x)).toEqual([])
  })

  it('plano que fecha de verdade (fecharRecuperacoes) gera a medida: o laço fecha sem inventar dado', () => {
    const { e, log } = base()
    const com = iniciarRecuperacoesPorRegistro(e, { ...e, log: [...e.log, log('Assunto Beta', 6, 2, HOJE, 'novo')] }, HOJE)
    const p = planosDeRecuperacao(com, '2026-12-29').find((q) => q.n === 2)!
    const feito = { ...com, log: [...com.log, log('Assunto Beta', p.questoesReavaliacao, Math.round(p.questoesReavaliacao * 0.6), '2026-12-29', 'r1'), log('Assunto Beta', 4, 3, '2026-12-30', 'r2')] }
    const f = fecharRecuperacoes(feito, '2026-12-30')
    const r = f.resultadosRecuperacao![0]
    expect(r.situacao).toBe('nao-atingida')
    // antes do plano: 20 questões a 40% + 6 a 33% (o registro que gerou o plano é de hoje, mas o plano conta de amanhã)
    const antes = 10 / 26
    const esperado = (r.acerto! - antes) / (r.meta - antes)
    expect(capturasObservadas(f)).toHaveLength(1)
    expect(capturasObservadas(f)[0]).toBeCloseTo(esperado, 6)
    expect(esperado).toBeGreaterThan(0)
  })
})

describe('frase contraditória do Próximo', () => {
  const frasesDe = (e: EstadoApp, id: string) => {
    const linhas = linhasDoGiro(e)
    const item = { chave: 'x', titulo: 't', detalhe: '30 min de questões inéditas', minutos: 30, frente: 'nucleo' as const, materiaId: id, topico: '' }
    return porQueDoItem(item as never, linhas, 'minimo', ritmoDasMaterias(e, linhas, HOJE), prioridadesDasMaterias(e, linhas, HOJE), assuntosDoEstado(e, HOJE)).join(' | ')
  }
  it('sem nenhum estudo registrado diz primeiro contato/diagnóstico, nunca "evita esquecer"', () => {
    const { e, id } = base({ log: [], sessoes: [], giro: { ...estadoInicial().giro, inicio: '2026-12-01', marcacoes: {}, errosMin: 0 } as EstadoApp['giro'] })
    const t = frasesDe(e, id)
    expect(t).not.toMatch(/evita esquecer/)
    expect(t).not.toMatch(/Está sem estudo registrado/)
    expect(t).toMatch(/primeiro contato é o diagnóstico/)
  })
  it('com estudo antigo a frase de esquecimento vale e diz há quantos dias', () => {
    const { e, id } = base({ log: [{ id: 'l', data: '2026-12-10', materiaId: estadoInicial().materias[0].id, topico: '', resolvidas: 10, acertos: 5, obs: '' }] })
    const t = frasesDe({ ...e, log: e.log.map((l) => ({ ...l, materiaId: id })) }, id)
    expect(t).toMatch(/parada há 18 dias: voltar a ela evita esquecer o que já estudou/)
    expect(t).not.toMatch(/sem estudo registrado/)
  })
})

// ============================================================ P1 projeções: cenários e teto teórico

describe('prova completa em cenários, não em intervalo', () => {
  const com59 = () => comTrt4(comTrt8(planoDeConcursos({ log: [{ id: 'a', data: '2026-12-20', materiaId: 'port', topico: '', resolvidas: 20, acertos: 16, obs: '' }, { id: 'b', data: '2026-12-20', materiaId: 'dir', topico: '', resolvidas: 20, acertos: 16, obs: '' }] })))
  it('o teto teórico (tudo o que falta certo) é calculado à parte e fica acima da nota medida', () => {
    const r = notaDoConcurso(com59(), 'TRT 4', HOJE).res
    expect(r.semDados.length).toBeGreaterThan(0)
    expect(r.notaPior!).toBeLessThan(r.nota!)
    expect(r.nota!).toBeLessThan(r.notaTeto!)
    expect(r.notaTeto!).toBeLessThanOrEqual(10)
    // fórmula por blocos: média dos blocos pelo peso, cada bloco (acertos + questões sem dados) ÷ total
    const soma = r.blocos.reduce((s, b) => s + b.notaTeto * b.peso, 0) / r.blocos.reduce((s, b) => s + b.peso, 0)
    expect(r.notaTeto!).toBeCloseTo(soma, 6)
  })
  it('prova toda medida: pior, medida e teto coincidem (nada falta)', () => {
    const e = comTrt4(comTrt8(planoDeConcursos()))
    const todas = ['port', 'mat', 'dir', 'ti']
    const x = { ...e, log: todas.map((m, k) => ({ id: `l${k}`, data: '2026-12-20', materiaId: m, topico: '', resolvidas: 40, acertos: 30, obs: '' })) }
    const r = notaDoConcurso(x, 'TRT 4', HOJE).res // (29/12) o total vem do quadro do concurso; o plano sem totais não inventa questões pelos itens
    expect(r.cobertura).toBeGreaterThan(0.99)
    expect(r.notaTeto!).toBeCloseTo(r.nota!, 6)
    expect(r.notaPior!).toBeCloseTo(r.nota!, 6)
  })
  it('a tela diz "cenários, não um intervalo" e separa o teto teórico', () => {
    const fontes = import.meta.glob('../componentes/PorConcurso.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const t = Object.values(fontes)[0]
    expect(t).toMatch(/cenários, não um intervalo/)
    expect(t).toMatch(/teto teórico/)
    expect(t).not.toMatch(/Prova completa entre/)
  })
})

// ============================================================ P1 equivalências: baixa confiança não vira domínio confirmado

describe('ligação só sugerida pelo app não vira domínio confirmado', () => {
  const comAuto = (confirmar: boolean) => {
    const { e, id, log } = base()
    // tópico do Tec com nome quase igual ao do item: o app sugere sozinho (origem 'auto')
    const x: EstadoApp = {
      ...e,
      equivalencias: confirmar ? e.equivalencias : {},
      log: [log('Assunto Alfa', 40, 39, '2026-12-05', 'tec')],
    }
    return { x, id }
  }
  it('assunto cujas questões vêm só de sugestão leva a contagem de sugeridas e diz para confirmar', () => {
    const { x, id } = comAuto(false)
    const a = assuntosDoEstado(x, HOJE).get(id)!.assuntos.find((y) => y.n === 1)!
    expect(a.ligacao.total).toBe(40)
    expect(a.ligacao.sugeridas).toBe(40)
    expect(rotuloDoAssunto(a).join(' ')).toMatch(/40 de 40 questões deste assunto chegaram por ligações que o app só sugeriu/)
  })
  it('confirmada à mão, a mesma questão não é sugerida', () => {
    const { x, id } = comAuto(true)
    const a = assuntosDoEstado(x, HOJE).get(id)!.assuntos.find((y) => y.n === 1)!
    expect(a.ligacao.sugeridas).toBe(0)
  })
  it('sugestão de confiança baixa predominante deixa o assunto provisório, mesmo com muitas questões e acerto alto', () => {
    const { e, id, log } = base()
    const itens = e.editalItens.map((i) => (i.n === 1 ? { ...i, item: 'Princípios gerais da administração pública e controle externo' } : i))
    const sem = { ...e, equivalencias: {}, editalItens: itens }
    // acha um tópico do Tec que o app só consegue sugerir com confiança baixa
    const candidatos = ['Administração pública licitações contratos', 'Princípios licitação', 'Controle social e externo da gestão']
    const resolver = resolvedorDeEquivalencias(sem)
    const topico = candidatos.find((t) => resolver(id, t).confianca === 'baixa' && resolver(id, t).item?.n === 1)
    expect(topico, 'nenhum candidato caiu na faixa de confiança baixa').toBeTruthy()
    const x: EstadoApp = { ...sem, log: [log(topico!, 40, 39, '2026-12-05', 'baixa')] }
    const a = assuntosDoEstado(x, HOJE).get(id)!.assuntos.find((y) => y.n === 1)!
    expect(a.ligacao.baixa).toBe(40)
    expect(a.provisorio).toBe(true)
    expect(rotuloDoAssunto(a).join(' ')).toMatch(/40 de confiança baixa.*provisório e não conta como aprendido/)
    expect(ehAprendido(a, 0.8)).toBe(false)
  })
})

// ============================================================ P1 revisão: a prova que limita é a do concurso do tópico

describe('revisão adaptativa por proximidade do concurso do tópico', () => {
  const dois = () => {
    const e = planoDeConcursos() // TRT 8 em 2027-01-17, TRT 4 em 2027-01-31; itens comuns, 1 só do TRT 8 e 2 só do TRT 4
    const eq = (materiaId: string, t: string, n: number) => [chaveTec(materiaId, t), { n, item: t, origem: 'manual' as const }] as const
    const itemDe = (texto: string) => e.editalItens.find((i) => i.item === texto)!
    return {
      e: {
        ...e,
        equivalencias: Object.fromEntries([
          eq('port', 'Sintaxe', itemDe('Sintaxe').n),
          eq('port', 'Redação oficial do TRT 8', itemDe('Redação oficial do TRT 8').n),
          eq('ti', 'Governança do TRT 4', itemDe('Governança do TRT 4').n),
        ]),
        parametros: { ...e.parametros, intervalosRevisao: [1, 7, 30, 60] },
      } as EstadoApp,
    }
  }
  it('tópico só do TRT 4 usa a prova do TRT 4, não a do TRT 8 (que é mais cedo)', () => {
    const { e } = dois()
    expect(dataDaProvaDoTopico(e, { materiaId: 'ti', topico: 'Governança do TRT 4' }, HOJE)).toBe('2027-01-31')
  })
  it('tópico só do TRT 8 usa a prova do TRT 8', () => {
    const { e } = dois()
    expect(dataDaProvaDoTopico(e, { materiaId: 'port', topico: 'Redação oficial do TRT 8' }, HOJE)).toBe('2027-01-17')
  })
  it('tópico comum aos dois usa a prova mais distante que ainda vai acontecer', () => {
    const { e } = dois()
    expect(dataDaProvaDoTopico(e, { materiaId: 'port', topico: 'Sintaxe' }, HOJE)).toBe('2027-01-31')
  })
  it('tópico sem item no edital volta à regra de sempre (prova mais próxima do plano), nunca sem limite', () => {
    const { e } = dois()
    const d = dataDaProvaDoTopico(e, { materiaId: 'port', topico: 'Tema solto' }, HOJE)
    expect(d === null || d >= HOJE).toBe(true)
    expect(dataDaProvaDoTopico({ ...e, provas: [] }, { materiaId: 'port', topico: 'Sintaxe' }, HOJE)).toBeNull()
  })
  it('as revisões do tópico do TRT 4 vão mais longe que as do tópico do TRT 8, e as do TRT 8 cabem até 2 dias antes da prova dele', () => {
    const { e } = dois()
    const trt4 = intervalosAutomaticos(e, { materiaId: 'ti', topico: 'Governança do TRT 4', estudadoEm: HOJE }, [1, 7, 30, 60], HOJE)
    const trt8 = intervalosAutomaticos(e, { materiaId: 'port', topico: 'Redação oficial do TRT 8', estudadoEm: HOJE }, [1, 7, 30, 60], HOJE)
    expect(Math.max(...trt8.intervalos)).toBeLessThanOrEqual(20 - 2) // 28/12 → 17/01 = 20 dias
    expect(Math.max(...trt4.intervalos)).toBeLessThanOrEqual(34 - 2)
    expect(Math.max(...trt4.intervalos)).toBeGreaterThan(Math.max(...trt8.intervalos))
  })
  it('agendar grava as datas sem passar da prova do concurso do tópico', () => {
    const { e } = dois()
    const x = agendarAutomatico(e, { materiaId: 'ti', topico: 'Governança do TRT 4', estudadoEm: HOJE }, HOJE)
    expect(x.agendadas!.length).toBeGreaterThan(1)
    expect(x.agendadas!.every((r) => r.data <= '2027-01-29')).toBe(true)
    expect(x.agendadas!.some((r) => r.data > '2027-01-15')).toBe(true)
  })
  it('plano com um concurso só não muda: a prova mais próxima do plano', () => {
    const { e, id } = base({ parametros: { ...estadoInicial().parametros, concurso: 'Prova', intervalosRevisao: [1, 7, 30, 60] }, provas: [{ id: 'p', nome: 'Prova', banca: '', data: '2027-01-12' }] })
    expect(dataDaProvaDoTopico(e, { materiaId: id, topico: 'Assunto Alfa' }, HOJE)).toBe('2027-01-12')
  })
})

// ============================================================ P1 recuperação: execução, resultado, causa e próximo passo

describe('resultado do plano de recuperação guarda execução, causa e próximo passo', () => {
  it('meta não atingida: guarda minutos, causa predominante e o próximo passo (plano refeito)', () => {
    const { e, id, log } = base()
    const com = iniciarRecuperacoesPorRegistro(e, { ...e, log: [...e.log, log('Assunto Beta', 6, 2, HOJE, 'novo')] }, HOJE)
    const p = planosDeRecuperacao(com, '2026-12-29').find((q) => q.n === 2)!
    const comSessao = { ...com, sessoes: [{ id: 's', data: '2026-12-29', materiaId: id, frente: 'nucleo' as const, minutos: 25, topico: 'Assunto Beta', obs: '', origem: 'registro' as const, giro: 1 }] }
    const ruim = { ...comSessao, log: [...comSessao.log, log('Assunto Beta', p.questoesReavaliacao, 2, '2026-12-29', 'r1'), log('Assunto Beta', 3, 1, '2026-12-30', 'r2')] }
    const f = fecharRecuperacoes(ruim, '2026-12-30')
    const r = f.resultadosRecuperacao![0]
    expect(r.situacao).toBe('nao-atingida')
    expect(r.minutos).toBe(25)
    expect(r.proximoPasso).toMatch(/Plano refeito.*revisão em 3 dias/)
    expect(f.agendadas!.map((x) => x.intervalo)).toEqual([3])
  })
  it('meta atingida: o próximo passo é a consolidação aos 7 e 30 dias', () => {
    const { e, log } = base()
    const com = iniciarRecuperacoesPorRegistro(e, { ...e, log: [...e.log, log('Assunto Beta', 6, 2, HOJE, 'novo')] }, HOJE)
    const p = planosDeRecuperacao(com, '2026-12-29').find((q) => q.n === 2)!
    const bom = { ...com, log: [...com.log, log('Assunto Beta', p.questoesReavaliacao, p.questoesReavaliacao, '2026-12-29', 'b1'), log('Assunto Beta', 4, 4, '2026-12-30', 'b2')] }
    const f = fecharRecuperacoes(bom, '2026-12-30')
    const r = f.resultadosRecuperacao![0]
    expect(r.situacao).toBe('atingida')
    expect(r.minutos).toBe(0)
    expect(r.proximoPasso).toMatch(/7 e 30 dias/)
  })
  it('resultados antigos, sem os campos novos, continuam válidos', () => {
    const { e, id } = base()
    const x: EstadoApp = { ...e, resultadosRecuperacao: [resultado(id, 2, 0.5)] }
    expect(x.resultadosRecuperacao![0].minutos).toBeUndefined()
    expect(capturaDaIntervencao(x).origem).toBe('provisoria')
  })
})
