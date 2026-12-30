import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import { prioridadesDasMaterias } from '../dominioMateria'
import { linhasDoGiro } from '../giro'
import type { EstadoApp, ItemEdital, LogQuestao, SessaoEstudo } from '../tipos'
import {
  capturaPlausivel,
  capturaSuavizada,
  confiancaDaTentativa,
  deltaPp,
  fracaoDaDistancia,
  ganhoProvavelDe,
  horasDe,
  intervaloDoDeltaPp,
  nivelDeEvidencia,
  retornoEsperadoPorHora,
  retornoObservadoPpPorHora,
  taxa,
  wilson,
} from './eficacia'
import {
  eficaciaPorProtocolo,
  encerrarAgora,
  encerrarIntervencao,
  iniciarIntervencao,
  ligarSessoes,
  recalcularEvidencias,
  trocarProtocolo,
  vincularQuestoes,
} from './intervencoes'

const HOJE = '2027-01-20'

function base() {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), '2026-12-28').get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid: 3 })
  const eq = (t: string, n: number) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
  const log = (topico: string, data: string, resolvidas: number, acertos: number, refeitas: number | undefined = 0, extra: Partial<LogQuestao> = {}): LogQuestao => ({
    id: `${topico}-${data}-${resolvidas}-${acertos}`, data, materiaId: m.id, topico, resolvidas, acertos, obs: '', ...(refeitas === undefined ? {} : { refeitas, acertosRefeitas: 0 }), ...extra,
  })
  const e: EstadoApp = {
    ...e0,
    sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [],
    editalItens: [item(1, 'Assunto Alfa'), item(2, 'Assunto Beta')],
    equivalencias: Object.fromEntries([eq('Assunto Alfa', 1), eq('Assunto Beta', 2)]),
    log: [],
  }
  return { e, id: m.id, log }
}

const sessao = (id: string, materiaId: string, minutos: number, extra: Partial<SessaoEstudo> = {}): SessaoEstudo => ({ id, data: '2027-01-10', materiaId, frente: 'nucleo', minutos, topico: 'Assunto Alfa', obs: '', origem: 'foco', giro: 1, ...extra })

/** Tentativa do assunto 1 (início 10/01, fim 10/01), com 10/20 antes e 15/20 depois. */
function cenario(opts: { pre?: [number, number] | null; pos?: [number, number] | null; refeitas?: number | undefined } = {}) {
  const { e: e0, id, log } = base()
  const pre = opts.pre === undefined ? ([20, 10] as [number, number]) : opts.pre
  const pos = opts.pos === undefined ? ([20, 15] as [number, number]) : opts.pos
  const r = opts.refeitas === undefined ? 0 : opts.refeitas
  let e: EstadoApp = { ...e0, log: [...(pre ? [log('Assunto Alfa', '2027-01-05', pre[0], pre[1], r)] : []), ...(pos ? [log('Assunto Alfa', '2027-01-12', pos[0], pos[1], r)] : [])] }
  e = { ...e, sessoes: [sessao('s1', id, 20)] }
  e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'video+questoes', sinal: 'nao-dominado', inicio: '2027-01-10' })
  e = ligarSessoes(e, 'iv-' + id + '|1-1', ['s1'])
  e = encerrarIntervencao(e, 'iv-' + id + '|1-1', 'concluida', '2027-01-10')
  return { e: recalcularEvidencias(e, HOJE), id, iv: 'iv-' + id + '|1-1', log }
}

describe('A16: 10/20 antes e 15/20 depois', () => {
  it('+25 pp (não +25 pontos de prova), custo em horas e confiança', () => {
    expect(deltaPp({ ineditas: 20, acertos: 10 }, { ineditas: 20, acertos: 15 })).toBe(25)
    const { e, iv } = cenario()
    const r = e.intervencoes![0].resultado!
    expect(r.deltaPp).toBe(25)
    expect(r.minutosAtribuiveis).toBe(20)
    expect(retornoObservadoPpPorHora(r.deltaPp, r.minutosAtribuiveis)).toBe(75)
    expect(r.confianca).toBe('moderada')
    expect(r.valida).toBe(true)
    expect(r.razao).toContain('não em pontos da prova')
    expect(e.intervencoes![0].id).toBe(iv)
    // 60 min: +25 pp/h
    expect(retornoObservadoPpPorHora(25, 60)).toBe(25)
  })
  it('o intervalo de Wilson contém a proporção e encolhe com mais questões', () => {
    const a = wilson(10, 20)!
    const b = wilson(100, 200)!
    expect(a.min).toBeLessThan(0.5)
    expect(a.max).toBeGreaterThan(0.5)
    expect(b.max - b.min).toBeLessThan(a.max - a.min)
    const d = intervaloDoDeltaPp({ ineditas: 20, acertos: 10 }, { ineditas: 20, acertos: 15 })!
    expect(d.min).toBeLessThan(25)
    expect(d.max).toBeGreaterThan(25)
  })
})

describe('A17: piora', () => {
  it('fica registrada com sinal negativo, sem truncar', () => {
    const { e } = cenario({ pre: [20, 14], pos: [20, 8] })
    const r = e.intervencoes![0].resultado!
    expect(r.estado).toBe('piorou')
    expect(r.deltaPp).toBe(-30)
    expect(fracaoDaDistancia({ ineditas: 20, acertos: 14 }, { ineditas: 20, acertos: 8 }, 0.8)).toBeCloseTo(-3, 5) // guardada sem corte
    expect(capturaPlausivel(-1)).toBe(0) // só a PREVISÃO é cortada
  })
})

describe('A14 / A41: ordem intradiária', () => {
  it('questões do mesmo dia da tentativa não contam como pós sem vínculo manual', () => {
    const { e0, id, log } = (() => { const b = base(); return { e0: b.e, id: b.id, log: b.log } })()
    let e: EstadoApp = { ...e0, log: [log('Assunto Alfa', '2027-01-05', 20, 10), log('Assunto Alfa', '2027-01-10', 20, 18)] }
    e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'p', sinal: 'nao-dominado', inicio: '2027-01-10' })
    const iv = e.intervencoes![0].id
    e = encerrarIntervencao(e, iv, 'concluida', '2027-01-10')
    e = recalcularEvidencias(e, HOJE)
    const r = e.intervencoes![0].resultado!
    expect(r.estado).toBe('pendente')
    expect(r.pos).toBeUndefined()
    expect(e.avaliacoes!.find((a) => a.papel === 'pos')?.qualidade).toBe('excluida')
    // A pessoa liga à mão: agora vale.
    e = vincularQuestoes(e, iv, e.log[1].id, 'pos')
    e = recalcularEvidencias(e, HOJE)
    expect(e.intervencoes![0].resultado!.pos).toEqual({ ineditas: 20, acertos: 18 })
    expect(e.intervencoes![0].resultado!.deltaPp).toBe(40)
  })
  it('tentativa ainda em andamento não tem pós', () => {
    const { e0, id, log } = (() => { const b = base(); return { e0: b.e, id: b.id, log: b.log } })()
    let e: EstadoApp = { ...e0, log: [log('Assunto Alfa', '2027-01-05', 20, 10), log('Assunto Alfa', '2027-01-12', 20, 18)] }
    e = recalcularEvidencias(iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'p', sinal: 'nao-dominado', inicio: '2027-01-10' }), HOJE)
    expect(e.intervencoes![0].resultado!.estado).toBe('pendente')
  })
  it('as questões diagnósticas anteriores à atividade são pré, nunca pós', () => {
    const { e } = cenario()
    const pre = e.avaliacoes!.filter((a) => a.papel === 'pre')
    expect(pre).toHaveLength(1)
    expect(pre[0].data < e.intervencoes![0].inicio).toBe(true)
  })
})

describe('A15: refeitas ou inéditas desconhecidas', () => {
  it('sem "refeitas" informado a linha não vira inédita confirmada', () => {
    const { e } = cenario({ pre: [20, 10], pos: [20, 15], refeitas: undefined as never })
    // refeitas === undefined por padrão vira 0 em cenario(); monta direto sem o campo:
    const sem: EstadoApp = { ...e, log: e.log.map((l) => ({ ...l, refeitas: undefined, acertosRefeitas: undefined })) }
    const r = recalcularEvidencias(sem, HOJE).intervencoes![0].resultado!
    expect(r.estado).toBe('pendente')
    expect(r.valida).toBe(false)
    expect(recalcularEvidencias(sem, HOJE).avaliacoes!.every((a) => a.qualidade === 'limitada' && a.ineditas === 0 && a.total === 20)).toBe(true)
  })
  it('refeitas declaradas saem das inéditas', () => {
    const { e0, id } = (() => { const b = base(); return { e0: b.e, id: b.id } })()
    const l: LogQuestao = { id: 'x', data: '2027-01-12', materiaId: id, topico: 'Assunto Alfa', resolvidas: 20, acertos: 16, obs: '', refeitas: 10, acertosRefeitas: 9 }
    const e = { ...e0, log: [l] }
    const ev = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'p', sinal: 'memorizacao', inicio: '2027-01-10' })
    const ok = recalcularEvidencias(encerrarIntervencao(ev, 'iv-' + id + '|1-1', 'concluida', '2027-01-10'), HOJE)
    expect(ok.avaliacoes![0]).toMatchObject({ ineditas: 10, acertos: 7, total: 20, origemIneditas: 'declarada' })
  })
})

describe('A12 / A21: protocolo executado e combinado', () => {
  it('trocar o protocolo guarda o original e a justificativa, e atribui ao executado', () => {
    const { e, iv } = cenario()
    const t = trocarProtocolo(e, iv, 'audio+recordacao', 'Estava sem tela.')
    expect(t.intervencoes![0].protocoloPlanejadoId).toBe('video+questoes')
    expect(t.intervencoes![0].protocoloExecutadoId).toBe('audio+recordacao')
    expect(t.intervencoes![0].original).toEqual({ protocoloId: 'video+questoes', justificativa: 'Estava sem tela.' })
    // trocar de novo não apaga o original
    const t2 = trocarProtocolo(t, iv, 'outro', 'Mudei de novo.')
    expect(t2.intervencoes![0].original?.protocoloId).toBe('video+questoes')
    const linhas = eficaciaPorProtocolo(recalcularEvidencias(t, HOJE))
    expect(linhas.map((l) => l.protocoloId)).toEqual(['audio+recordacao'])
  })
  it('o ganho do protocolo combinado é um só, sem duplicar por componente', () => {
    const { e } = cenario()
    const linhas = eficaciaPorProtocolo(e)
    expect(linhas).toHaveLength(1)
    expect(linhas[0].protocoloId).toBe('video+questoes')
    expect(linhas[0].questoesPos).toBe(20)
    expect(linhas[0].deltaPp).toBe(25)
  })
})

describe('A13 / A32: tempo e idempotência', () => {
  it('duas parciais do timer somam; a mesma sessão repetida não', () => {
    const { e, id, iv } = cenario()
    let x: EstadoApp = { ...e, sessoes: [...e.sessoes, sessao('s2', id, 10)] }
    x = ligarSessoes(x, iv, ['s2'])
    expect(x.intervencoes![0].minutos).toBe(30)
    expect(ligarSessoes(x, iv, ['s1', 's2', 's2'])).toBe(x)
    expect(recalcularEvidencias(x, HOJE).intervencoes![0].minutos).toBe(30)
  })
  it('abrir, fechar e recalcular de novo não duplica nada e devolve o mesmo estado', () => {
    const { e, id, iv } = cenario()
    expect(recalcularEvidencias(e, HOJE)).toBe(e)
    expect(encerrarIntervencao(e, iv, 'concluida', '2027-01-15')).toBe(e)
    const reaberta = iniciarIntervencao({ ...e, intervencoes: e.intervencoes!.map((i) => ({ ...i, status: 'em-andamento' as const, fim: undefined })) }, { materiaId: id, n: 1, protocoloPlanejadoId: 'video+questoes', sinal: 'nao-dominado', inicio: '2027-01-10' })
    expect(reaberta.intervencoes).toHaveLength(1)
    const n1 = recalcularEvidencias(e, HOJE).avaliacoes!.length
    const n2 = recalcularEvidencias(recalcularEvidencias(e, HOJE), HOJE).avaliacoes!.length
    expect(n1).toBe(n2)
  })
  it('as avaliações apontam para as linhas do Log sem criar nem copiar questões', () => {
    const { e } = cenario()
    const antes = e.log.length
    const x = recalcularEvidencias(e, HOJE)
    expect(x.log).toBe(e.log)
    expect(x.log.length).toBe(antes)
    for (const a of x.avaliacoes!) expect(e.log.some((l) => l.id === a.logId)).toBe(true)
  })
})

describe('A42 / A19 / A22 / A23: estados do resultado', () => {
  it('interrompida sem dado é "abortado", não fracasso', () => {
    const { e0, id, log } = (() => { const b = base(); return { e0: b.e, id: b.id, log: b.log } })()
    let e: EstadoApp = { ...e0, log: [log('Assunto Alfa', '2027-01-05', 20, 10)] }
    e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'p', sinal: 'nao-dominado', inicio: '2027-01-10' })
    e = recalcularEvidencias(encerrarIntervencao(e, 'iv-' + id + '|1-1', 'interrompida', '2027-01-10'), HOJE)
    expect(e.intervencoes![0].resultado!.estado).toBe('abortado')
    expect(e.intervencoes![0].resultado!.razao).toContain('Não conta como fracasso')
  })
  it('amostra pequena é inconclusiva, não "sem melhora"', () => {
    const { e } = cenario({ pre: [6, 3], pos: [6, 3] })
    expect(e.intervencoes![0].resultado!.estado).toBe('inconclusivo')
    expect(e.intervencoes![0].resultado!.valida).toBe(false)
  })
  it('uma tentativa sem melhora não declara o método ineficaz e não vira ranking', () => {
    const { e } = cenario({ pre: [20, 10], pos: [20, 10] })
    expect(e.intervencoes![0].resultado!.estado).toBe('sem-melhora')
    expect(e.intervencoes![0].resultado!.razao).toContain('uma tentativa não prova')
    const l = eficaciaPorProtocolo(e)[0]
    expect(l.comparavel).toBe(false)
    expect(l.evidencia).toBe('provisoria')
  })
  it('meta atingida sem retenção medida: pendente de retenção; com retenção alta: meta atingida; com queda: baixa sustentação', () => {
    const { e: e0, id, iv, log } = cenario({ pre: [20, 8], pos: [20, 17] })
    expect(e0.intervencoes![0].resultado!.estado).toBe('pendente-retencao')
    expect(e0.intervencoes![0].resultado!.sustentacao).toBe('pendente')
    expect(e0.intervencoes![0].retencaoEm).toBe('2027-01-17')
    const boa = recalcularEvidencias({ ...e0, log: [...e0.log, log('Assunto Alfa', '2027-01-18', 10, 8, 0)] }, HOJE)
    expect(boa.intervencoes![0].resultado!.estado).toBe('meta-atingida')
    const queda = recalcularEvidencias({ ...e0, log: [...e0.log, log('Assunto Alfa', '2027-01-18', 10, 4, 0)] }, HOJE)
    expect(queda.intervencoes![0].resultado!.estado).toBe('melhorou')
    expect(queda.intervencoes![0].resultado!.sustentacao).toBe('baixa')
    expect(queda.intervencoes![0].resultado!.razao).toContain('retenção caiu')
    expect(iv).toBe('iv-' + id + '|1-1')
  })
})

describe('A24: condições diferentes não são equivalentes', () => {
  it('bancas sem nenhuma em comum tornam o resultado inconclusivo e fora da comparação', () => {
    const { e0, id, log } = (() => { const b = base(); return { e0: b.e, id: b.id, log: b.log } })()
    let e: EstadoApp = { ...e0, log: [log('Assunto Alfa', '2027-01-05', 20, 10, 0, { banca: 'FCC' }), log('Assunto Alfa', '2027-01-12', 20, 18, 0, { banca: 'FGV' })] }
    e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'p', sinal: 'nao-dominado', inicio: '2027-01-10' })
    e = recalcularEvidencias(encerrarIntervencao(e, 'iv-' + id + '|1-1', 'concluida', '2027-01-10'), HOJE)
    expect(e.intervencoes![0].resultado!.estado).toBe('inconclusivo')
    expect(e.intervencoes![0].resultado!.valida).toBe(false)
  })
  it('estudo concentrado e áudio em paralelo ficam em linhas separadas', () => {
    const { e, id } = cenario()
    const par = iniciarIntervencao({ ...e, intervencoes: [] }, { materiaId: id, n: 1, protocoloPlanejadoId: 'video+questoes', sinal: 'nao-dominado', inicio: '2027-01-10', contexto: 'caminhada' })
    expect(par.intervencoes![0].paralelo).toBe(true)
    const junto = { ...e, intervencoes: [...e.intervencoes!, { ...par.intervencoes![0], id: 'iv-p', tentativa: 2 }] }
    const linhas = eficaciaPorProtocolo(junto)
    expect(linhas).toHaveLength(2)
    expect(linhas.map((l) => l.paralelo).sort()).toEqual([false, true])
    expect(eficaciaPorProtocolo(junto, { paralelo: true })).toHaveLength(1)
  })
  it('intervenção concorrente no mesmo assunto deixa a atribuição incerta', () => {
    const { e, id } = cenario()
    const outro = { ...e.intervencoes![0], id: 'iv-2', tentativa: 2, protocoloExecutadoId: 'outro', resultado: undefined }
    const x = recalcularEvidencias({ ...e, intervencoes: [...e.intervencoes!, outro] }, HOJE)
    expect(x.avaliacoes!.filter((a) => a.papel === 'pos').every((a) => a.qualidade === 'limitada')).toBe(true)
    expect(x.intervencoes![0].resultado!.valida).toBe(false)
    expect(id).toBeTruthy()
  })
})

describe('A25 a A28: ganho potencial, provável e retorno', () => {
  it('potencial 4, captura 0,5, custo 1 h → ganho 2 e retorno 2 pontos/h', () => {
    const g = ganhoProvavelDe(4, 0.5)
    expect(g).toBe(2)
    expect(retornoEsperadoPorHora(g, 1)).toBe(2)
  })
  it('potencial 4, captura 0,4, custo 0,5 h → 3,2 pontos/h e B vence A', () => {
    const b = retornoEsperadoPorHora(ganhoProvavelDe(4, 0.4), 0.5)
    expect(b).toBeCloseTo(3.2, 10)
    expect(b).toBeGreaterThan(retornoEsperadoPorHora(ganhoProvavelDe(4, 0.5), 1))
  })
  it('custo zero, meta igual à linha de base, valores ausentes e ganho nulo: sem NaN nem infinito', () => {
    expect(retornoEsperadoPorHora(2, 0)).toBe(0)
    expect(retornoEsperadoPorHora(2, null)).toBe(0)
    expect(retornoEsperadoPorHora(0, 1)).toBe(0)
    expect(retornoEsperadoPorHora(Number.NaN, 1)).toBe(0)
    expect(ganhoProvavelDe(0, 0.5)).toBe(0)
    expect(ganhoProvavelDe(-3, 0.5)).toBe(0)
    expect(ganhoProvavelDe(Number.NaN, 0.5)).toBe(0)
    expect(ganhoProvavelDe(4, 7)).toBe(4) // nunca acima do potencial
    expect(ganhoProvavelDe(4, Number.NaN)).toBe(0)
    expect(fracaoDaDistancia({ ineditas: 10, acertos: 8 }, { ineditas: 10, acertos: 9 }, 0.8)).toBeNull() // antes já na meta
    expect(fracaoDaDistancia(null, { ineditas: 10, acertos: 9 }, 0.8)).toBeNull()
    expect(retornoObservadoPpPorHora(25, 0)).toBeNull()
    expect(retornoObservadoPpPorHora(null, 60)).toBeNull()
    expect(horasDe(0)).toBeNull()
    expect(taxa({ ineditas: 0, acertos: 0 })).toBeNull()
    expect(deltaPp(null, { ineditas: 5, acertos: 3 })).toBeNull()
  })
  it('a fração da distância até a meta: 50% → 75% com meta 80% fecha 5/6', () => {
    expect(fracaoDaDistancia({ ineditas: 20, acertos: 10 }, { ineditas: 20, acertos: 15 }, 0.8)).toBeCloseTo(0.25 / 0.3, 10)
  })
  it('captura global igual para todos não reordena: a razão entre assuntos é a do potencial', () => {
    const a = ganhoProvavelDe(4, 0.5)
    const b = ganhoProvavelDe(2, 0.5)
    expect(a / b).toBe(4 / 2)
  })
  it('shrinkage: poucos dados ficam perto do prior; muitos, perto do observado', () => {
    const prior = 0.5
    expect(capturaSuavizada([], prior)).toBe(0.5)
    const uma = capturaSuavizada([{ captura: 1, peso: 20 }], prior)
    const muitas = capturaSuavizada(Array.from({ length: 12 }, () => ({ captura: 1, peso: 20 })), prior)
    expect(uma).toBeGreaterThan(0.5)
    expect(uma).toBeLessThan(0.8)
    expect(muitas).toBeGreaterThan(uma)
    expect(muitas).toBeLessThan(1)
    expect(capturaSuavizada([{ captura: Number.NaN, peso: 5 }], prior)).toBe(0.5)
  })
})

describe('A18 / A45 / A06: evidência e ranking', () => {
  it('sem tempo ou sem amostra, o retorno por hora é indisponível', () => {
    const { e0, id, log } = (() => { const b = base(); return { e0: b.e, id: b.id, log: b.log } })()
    let e: EstadoApp = { ...e0, log: [log('Assunto Alfa', '2027-01-05', 20, 10), log('Assunto Alfa', '2027-01-12', 20, 15)] }
    e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'p', sinal: 'nao-dominado', inicio: '2027-01-10' })
    e = recalcularEvidencias(encerrarIntervencao(e, 'iv-' + id + '|1-1', 'concluida', '2027-01-10'), HOJE)
    const l = eficaciaPorProtocolo(e)[0]
    expect(l.minutos).toBe(0)
    expect(l.deltaPp).toBe(25)
    expect(l.retornoPpPorHora).toBeNull()
  })
  it('nenhuma observação: lista vazia, sem ranking inventado', () => {
    expect(eficaciaPorProtocolo({})).toEqual([])
    expect(nivelDeEvidencia(0)).toBe('sem-evidencia')
  })
  it('só há comparação com 3 tentativas válidas e a evidência cresce com elas', () => {
    expect(nivelDeEvidencia(1)).toBe('provisoria')
    expect(nivelDeEvidencia(3)).toBe('limitada')
    expect(nivelDeEvidencia(6)).toBe('moderada')
    expect(nivelDeEvidencia(9)).toBe('alta')
    expect(confiancaDaTentativa({ ineditas: 5, acertos: 2 }, { ineditas: 5, acertos: 3 })).toBe('provisoria')
    expect(confiancaDaTentativa(null, { ineditas: 5, acertos: 3 })).toBe('insuficiente')
  })
  it('tentativas sem protocolo conhecido ficam em "método desconhecido" e fora do ranking', () => {
    const { e } = cenario()
    const sem = { ...e, intervencoes: e.intervencoes!.map((i) => ({ ...i, protocoloExecutadoId: null })) }
    const l = eficaciaPorProtocolo(sem)[0]
    expect(l.protocoloId).toBeNull()
    expect(l.comparavel).toBe(false)
    expect(l.evidencia).toBe('sem-evidencia')
  })
})

describe('A33: escopos não se contaminam', () => {
  it('questões de outro assunto não entram como pré ou pós', () => {
    const { e, id, log } = cenario()
    const x = recalcularEvidencias({ ...e, log: [...e.log, log('Assunto Beta', '2027-01-13', 40, 40, 0)] }, HOJE)
    expect(x.intervencoes![0].resultado!.pos).toEqual({ ineditas: 20, acertos: 15 })
    expect(id).toBeTruthy()
  })
  it('outro plano (estado) não vê as evidências deste', () => {
    const { e } = cenario()
    const outro = base().e
    expect(outro.intervencoes).toBeUndefined()
    expect(eficaciaPorProtocolo(outro)).toEqual([])
    expect(eficaciaPorProtocolo(e)).toHaveLength(1)
  })
})

describe('A43: áudio não vira acerto', () => {
  it('registro de áudio sem questões é pendente, e o teste posterior se associa sem duplicar o tempo', () => {
    const { e0, id, log } = (() => { const b = base(); return { e0: b.e, id: b.id, log: b.log } })()
    let e: EstadoApp = { ...e0, log: [log('Assunto Alfa', '2027-01-05', 20, 10)], sessoes: [sessao('a1', id, 25)] }
    e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'audio', sinal: 'nao-dominado', inicio: '2027-01-10', contexto: 'caminhada' })
    e = ligarSessoes(e, 'iv-' + id + '|1-1', ['a1'])
    e = recalcularEvidencias(encerrarIntervencao(e, 'iv-' + id + '|1-1', 'concluida', '2027-01-10'), HOJE)
    expect(e.intervencoes![0].resultado!.estado).toBe('pendente')
    expect(e.intervencoes![0].resultado!.deltaPp).toBeNull()
    expect(e.intervencoes![0].paralelo).toBe(true)
    // o teste vem depois
    e = recalcularEvidencias({ ...e, log: [...e.log, log('Assunto Alfa', '2027-01-12', 20, 14)] }, HOJE)
    expect(e.intervencoes![0].resultado!.deltaPp).toBe(20)
    expect(e.intervencoes![0].minutos).toBe(25)
  })
})

describe('A31 / A44: sem dados, sem invenção; importação não duplica', () => {
  it('estado sem intervenções fica igual e nada é calculado', () => {
    const { e } = base()
    expect(recalcularEvidencias(e, HOJE)).toBe(e)
  })
  it('reimportar a leitura do Tec não cria avaliações a mais', () => {
    const { e } = cenario()
    const x = recalcularEvidencias({ ...e, log: [...e.log] }, HOJE)
    expect(x.avaliacoes).toEqual(e.avaliacoes)
  })
})

describe('A29: prova ou edital novo muda a prioridade sem apagar a eficácia', () => {
  it('a eficácia fica intacta quando a incidência muda e a prioridade é recalculada pelo motor existente', () => {
    const { e, id } = cenario()
    const antes = eficaciaPorProtocolo(e)
    const prioAntes = prioridadesDasMaterias(e, linhasDoGiro(e), '2027-01-20').get(id)
    const novo: EstadoApp = {
      ...e,
      editalItens: e.editalItens.map((i) => (i.n === 1 ? { ...i, incid: 9 } : i)),
      provas: [...e.provas, { id: 'prova-nova', concurso: 'Prova fictícia', orgao: 'Órgão', cargo: 'Cargo', banca: 'Banca', data: '2027-01-15', total: 10, anuladas: 0, fonte: 'teste', contagens: { 1: 10 } } as never],
    }
    const soEdital: EstadoApp = { ...novo, provas: e.provas }
    const prioDepois = prioridadesDasMaterias(soEdital, linhasDoGiro(soEdital), '2027-01-20').get(id)
    expect(prioDepois).toBeDefined()
    expect(prioAntes).toBeDefined()
    const reproc = recalcularEvidencias(novo, '2027-01-20')
    expect(reproc.intervencoes).toEqual(e.intervencoes)
    expect(reproc.avaliacoes).toEqual(e.avaliacoes)
    expect(eficaciaPorProtocolo(reproc)).toEqual(antes)
  })
})

describe('A30: questão anulada conta uma vez na incidência e não vira efeito pedagógico', () => {
  it('prova com anuladas não cria avaliação nem muda o resultado da tentativa', () => {
    const { e, id } = cenario()
    const comAnulada: EstadoApp = {
      ...e,
      provas: [...e.provas, { id: 'p-anul', concurso: 'Prova fictícia', orgao: 'Órgão', cargo: 'Cargo', banca: 'Banca', data: '2027-01-08', total: 10, anuladas: 3, fonte: 'teste', contagens: { 1: 10 } } as never],
    }
    const r = recalcularEvidencias(comAnulada, '2027-01-20')
    expect(r.avaliacoes).toEqual(e.avaliacoes)
    expect(r.intervencoes![0].resultado).toEqual(e.intervencoes![0].resultado)
    expect(r.log).toHaveLength(e.log.length)
    expect(id).toBeTruthy()
  })
  it('na incidência a anulada conta uma vez só (total = classificadas)', async () => {
    const { provaParaDpq } = await import('../dpqProvas')
    const { escalaDaProva } = await import('../provasAnteriores')
    const p = { id: 'p1', concurso: 'C', orgao: 'O', cargo: 'A', banca: 'B', data: '2024-05-05', total: 10, anuladas: 2, fonte: 't', contagens: { 1: 4, 2: 6 } }
    const ed = { editalItens: [{ n: 1, bloco: 'G', materiaId: 'a', item: 'x', edital: '' }, { n: 2, bloco: 'G', materiaId: 'b', item: 'y', edital: '' }], materias: [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }] } as never
    const dpq = provaParaDpq(ed, p, 'todos')
    expect(dpq.classificadas).toBe(10)
    expect(escalaDaProva(p)).toBe(1)
  })
})

describe('encerramento automático e à mão', () => {
  const montar = (planejados: number, minutosSessao: number, pos: [number, number] | null) => {
    const { e: e0, id, log } = base()
    let e: EstadoApp = { ...e0, log: [log('Assunto Alfa', '2027-01-05', 20, 10), ...(pos ? [log('Assunto Alfa', '2027-01-12', pos[0], pos[1])] : [])], sessoes: [sessao('s1', id, minutosSessao)] }
    e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'video+questoes', sinal: 'nao-dominado', inicio: '2027-01-10', minutosPlanejados: planejados })
    return recalcularEvidencias(e, HOJE)
  }
  it('o previsto foi todo feito: fecha sozinha no dia da última sessão', () => {
    const e = montar(20, 20, null)
    expect(e.intervencoes![0].status).toBe('concluida')
    expect(e.intervencoes![0].fim).toBe('2027-01-10')
  })
  it('metade ou mais feito e questões inéditas suficientes depois: fecha sozinha e mede', () => {
    const e = montar(30, 20, [20, 15])
    expect(e.intervencoes![0].status).toBe('concluida')
    expect(e.intervencoes![0].resultado!.estado).toBe('melhorou')
    expect(e.intervencoes![0].resultado!.valida).toBe(true)
  })
  it('pouca execução e questões suficientes: inconclusiva, nunca fracasso, mesmo com o acerto pior', () => {
    const e = montar(120, 20, [20, 6])
    const iv = e.intervencoes![0]
    expect(iv.status).toBe('interrompida')
    expect(iv.resultado!.estado).toBe('inconclusivo')
    expect(iv.resultado!.valida).toBe(false)
    expect(iv.resultado!.razao).toContain('Pouca execução')
    expect(eficaciaPorProtocolo(e)[0].validas).toBe(0)
  })
  it('sem questões inéditas depois, segue em andamento (nada fecha por palpite)', () => {
    const e = montar(120, 20, null)
    expect(e.intervencoes![0].status).toBe('em-andamento')
  })
  it('poucas questões depois (menos que o mínimo) não fecham a tentativa', () => {
    const e = montar(120, 20, [5, 4])
    expect(e.intervencoes![0].status).toBe('em-andamento')
  })
  it('o botão encerra à mão no dia da última sessão e é idempotente', () => {
    const e = montar(120, 20, null)
    const f = encerrarAgora(e, e.intervencoes![0].id, HOJE)
    expect(f.intervencoes![0].status).toBe('concluida')
    expect(f.intervencoes![0].fim).toBe('2027-01-10')
    expect(encerrarAgora(f, f.intervencoes![0].id, HOJE)).toBe(f)
  })
  it('sem sessão ligada fica interrompida, nunca fracasso', () => {
    const { e: e0, id } = base()
    let e = iniciarIntervencao({ ...e0, sessoes: [] }, { materiaId: id, n: 1, protocoloPlanejadoId: 'video+questoes', sinal: 'nao-dominado', inicio: '2027-01-10' })
    e = encerrarAgora(e, e.intervencoes![0].id, HOJE)
    expect(e.intervencoes![0].status).toBe('interrompida')
  })
})
