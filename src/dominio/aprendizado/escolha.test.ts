import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import { prioridadesDasMaterias } from '../dominioMateria'
import { linhasDoGiro } from '../giro'
import type { EstadoApp, ItemEdital } from '../tipos'
import { sinalDeEstagnacao } from '../aprendizagem'
import { COOLDOWN_DIAS, escolherProtocolo, ganhoEstimadoDaTentativa, replanejar, sinalDaIntervencao, type EntradaDeEscolha } from './escolha'
import { encerrarIntervencao, iniciarIntervencao, recalcularEvidencias, retencaoPrevista } from './intervencoes'
import { definirAdequacao, definirExperimentacao, definirPreferencia, perfilNeutro, type PerfilAprendizagem } from './perfil'
import { PROTOCOLOS_BASE, dimensionar, custoDoProtocoloMin, execucaoDoProtocoloMin, sessaoDoProtocolo } from './protocolos'
import { CATALOGO_BASE } from './metodos'
import type { Intervencao } from './tipos'

const AGORA = '2027-01-01'
const HOJE = '2027-01-20'
const neutro = () => perfilNeutro('2026-01-01')

function base() {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), '2026-12-28').get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid: 3 })
  const eq = (t: string, n: number) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
  const e: EstadoApp = { ...e0, sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], editalItens: [item(1, 'Assunto Alfa'), item(2, 'Assunto Beta')], equivalencias: Object.fromEntries([eq('Assunto Alfa', 1), eq('Assunto Beta', 2)]), log: [] }
  return { e, id: m.id }
}

function entrada(over: Partial<EntradaDeEscolha> & { perfil?: PerfilAprendizagem } = {}): EntradaDeEscolha {
  const { e, id } = base()
  return { perfil: neutro(), estado: e, materiaId: id, n: 1, sinal: 'nao-dominado', causa: 'confirmada', hoje: HOJE, tempo: null, contexto: 'exclusivo', ...over }
}

/** Uma tentativa já concluída, com resultado e protocolo dados. */
function tentativa(e: EntradaDeEscolha, n: number, protocolo: string, estado: NonNullable<Intervencao['resultado']>['estado'], fim = '2027-01-05'): Intervencao {
  return {
    id: `iv-${n}-${protocolo}`, chave: `${e.materiaId}|1`, materiaId: e.materiaId, n: 1, tentativa: n, protocoloPlanejadoId: protocolo, protocoloExecutadoId: protocolo, sinal: 'nao-dominado', causa: null, statusDaCausa: 'desconhecida',
    contexto: 'exclusivo', paralelo: false, inicio: fim, fim, status: 'concluida', minutos: 30, sessaoIds: [], fonte: 'recomendacao', motivo: '',
    resultado: { estado, deltaPp: estado === 'piorou' ? -20 : estado === 'sem-melhora' ? 0 : 20, minutosAtribuiveis: 30, ganhoEstimado: null, confianca: 'limitada', sustentacao: 'pendente', valida: estado !== 'inconclusivo' && estado !== 'abortado' && estado !== 'pendente', razao: '', baseline: { ineditas: 20, acertos: 10, ate: fim }, pos: { ineditas: 20, acertos: estado === 'sem-melhora' ? 10 : estado === 'piorou' ? 6 : 16 } },
  }
}
const comHistorico = (e: EntradaDeEscolha, ivs: Intervencao[]): EntradaDeEscolha => ({ ...e, estado: { ...e.estado, intervencoes: ivs } })

describe('catálogo de protocolos', () => {
  it('só usa métodos que existem, com etapas e custo calculáveis', () => {
    const ids = new Set(CATALOGO_BASE.map((m) => m.id))
    for (const p of PROTOCOLOS_BASE) {
      for (const et of p.etapas) expect(ids.has(et.metodoId), `${p.id}: ${et.metodoId}`).toBe(true)
      expect(custoDoProtocoloMin(dimensionar(p, estadoInicial().parametros, neutro()))).toBeGreaterThan(0)
    }
    expect(new Set(PROTOCOLOS_BASE.map((p) => p.id)).size).toBe(PROTOCOLOS_BASE.length)
  })
  it('todo sinal de problema tem ao menos um protocolo', () => {
    for (const s of ['nao-dominado', 'esquecimento', 'confusao', 'interpretacao', 'desatencao', 'calculo', 'aplicacao', 'chute', 'tempo', 'memorizacao', 'estagnacao', 'desconhecida', 'dominado'] as const) {
      expect(PROTOCOLOS_BASE.some((p) => p.sinais.includes(s)), s).toBe(true)
    }
  })
})

describe('A06 / A46: sem observação e perfil neutro', () => {
  it('recomenda por adequação, marcado como provisório, sem ranking nem retorno inventado', () => {
    const r = escolherProtocolo(entrada({ potencial: 4 }))
    expect(r.escolhido).not.toBeNull()
    expect(r.registro.confianca).toBe('provisoria')
    expect(r.escolhido!.retornoPorHora).toBeNull()
    expect(r.registro.valorPrevisto).toBeUndefined()
    expect(r.registro.dados.join(' ')).toContain('provisória')
    expect(r.descartados).toHaveLength(0) // perfil neutro não bloqueia nada
  })
  it('é determinístico', () => {
    const a = escolherProtocolo(entrada())
    const b = escolherProtocolo(entrada())
    expect(a.escolhido!.protocolo.id).toBe(b.escolhido!.protocolo.id)
    expect(a.registro).toEqual(b.registro)
  })
})

describe('A07 / A08: causa e diagnóstico', () => {
  it('causa confirmada de falta de teoria → intervenção teórica seguida de avaliação', () => {
    const r = escolherProtocolo(entrada({ sinal: sinalDaIntervencao('teoria') }))
    const et = r.escolhido!.protocolo.etapas
    expect(et[0].papel).toBe('estudo')
    expect(et.at(-1)!.papel).toBe('avaliacao')
    expect(r.registro.dados[0]).toContain('causa confirmada')
  })
  it('causa desconhecida → diagnóstico curto, sem supor causa', () => {
    const r = escolherProtocolo(entrada({ sinal: sinalDaIntervencao(null), causa: 'desconhecida' }))
    expect(r.escolhido!.protocolo.id).toBe('p-diagnostico')
    expect(r.registro.dados[0]).toContain('não supõe')
    expect(sinalDaIntervencao('diagnostico')).toBe('desconhecida')
  })
  it('mapeia cada intervenção do caderno de erros para um sinal', () => {
    expect(['teoria', 'esquecimento', 'interpretacao', 'desatencao', 'confusao', 'calculo', 'pratica', 'chute', 'tempo'].map(sinalDaIntervencao)).toEqual(['nao-dominado', 'esquecimento', 'interpretacao', 'desatencao', 'confusao', 'calculo', 'aplicacao', 'chute', 'tempo'])
  })
})

describe('A03 / A04 / A05 na escolha', () => {
  it('flashcards com ótima eficácia hipotética, mas bloqueados, não são recomendados; reativados voltam a ser candidatos', () => {
    // Três tentativas válidas de flashcards com ótimo resultado.
    let e = entrada({ sinal: 'esquecimento', potencial: 4 })
    const otimas = [1, 2, 3].map((n) => ({ ...tentativa(e, n, 'p-flashcards-erros', 'meta-atingida', `2026-12-0${n}`), n: 2, chave: `${e.materiaId}|2` }))
    e = comHistorico(e, otimas)
    const livre = escolherProtocolo(e)
    expect(livre.escolhido!.protocolo.id).toBe('p-flashcards-erros') // a evidência venceu
    const bloqueado = escolherProtocolo({ ...e, perfil: definirPreferencia(neutro(), 'ati-flashcards', 'bloqueado', AGORA) })
    expect(bloqueado.escolhido!.protocolo.id).not.toBe('p-flashcards-erros')
    expect(bloqueado.descartados.some((d) => d.protocolo.id === 'p-flashcards-erros' && d.motivo.includes('bloqueado'))).toBe(true)
    const reativado = escolherProtocolo({ ...e, perfil: definirPreferencia(definirPreferencia(neutro(), 'ati-flashcards', 'bloqueado', AGORA), 'ati-flashcards', 'aceito', AGORA) })
    expect(reativado.escolhido!.protocolo.id).toBe('p-flashcards-erros')
  })
  it('consulta de diagrama preferida e mapa mental bloqueado: consulta elegível, produção fora', () => {
    const perfil = definirPreferencia(definirPreferencia(neutro(), 'vis-diagrama', 'preferencial', AGORA), 'pro-mapa-mental', 'bloqueado', AGORA)
    const r = escolherProtocolo(entrada({ sinal: 'confusao', perfil }))
    expect(r.escolhido!.protocolo.id).toBe('p-diagrama-comentadas')
    const bloqueio = escolherProtocolo(entrada({ sinal: 'confusao', perfil: definirPreferencia(neutro(), 'pro-tabela', 'bloqueado', AGORA) }))
    expect(bloqueio.descartados.map((d) => d.protocolo.id)).toContain('p-montar-tabela')
    expect(bloqueio.escolhido!.protocolo.id).not.toBe('p-montar-tabela')
  })
  it('uma preferência por matéria vale mais que a global', () => {
    const e = entrada({ sinal: 'confusao' })
    const perfil = definirPreferencia(definirPreferencia(neutro(), 'vis-tabela', 'bloqueado', AGORA), 'vis-tabela', 'preferencial', AGORA, { tipo: 'materia', materiaId: e.materiaId })
    expect(escolherProtocolo({ ...e, perfil }).escolhido!.protocolo.id).toBe('p-tabela-comentadas')
  })
  it('a preferência desempata, mas a evidência manda sobre ela quando existe', () => {
    const e = entrada({ sinal: 'confusao' })
    const pref = definirPreferencia(neutro(), 'vis-diagrama', 'preferencial', AGORA)
    expect(escolherProtocolo({ ...e, perfil: pref }).escolhido!.protocolo.id).toBe('p-diagrama-comentadas')
    const ev = [1, 2, 3].map((n) => ({ ...tentativa(e, n, 'p-tabela-comentadas', 'meta-atingida', `2026-12-0${n}`), n: 2, chave: `${e.materiaId}|2` }))
    expect(escolherProtocolo({ ...comHistorico(e, ev), perfil: pref, potencial: 4 }).escolhido!.protocolo.id).toBe('p-tabela-comentadas')
  })
})

describe('A09 / A10 / A11 / A50: janela, contexto, vídeo longo e limite de teoria', () => {
  it('15 minutos: etapa realista, continuidade guardada, e a retomada não recomeça do zero', () => {
    const e = entrada({ tempo: 10 })
    const r = escolherProtocolo(e)
    expect(r.sessao.reduce((s, x) => s + x.hoje, 0)).toBeLessThanOrEqual(10)
    expect(r.sessao[0].continua).toBe(true)
    const et = r.escolhido!.etapas
    const depois = sessaoDoProtocolo(et, e.perfil, 10, r.sessao[0].hoje)
    expect(depois[0].hoje).toBeGreaterThan(0)
    // Já fez toda a primeira etapa: a próxima sessão começa na segunda.
    const segunda = sessaoDoProtocolo(et, e.perfil, 10, et[0].minutos)
    expect(segunda[0].metodoId).toBe(et[1].metodoId)
    expect(sessaoDoProtocolo(et, e.perfil, 10, custoDoProtocoloMin(et))).toEqual([])
  })
  it('caminhada: só áudio, sem tela, contexto em paralelo', () => {
    const r = escolherProtocolo(entrada({ contexto: 'caminhada', sinal: 'esquecimento' }))
    expect(r.escolhido).not.toBeNull()
    // a sessão de agora só tem áudio; as questões da reavaliação ficam para um momento seguro, com tela
    expect(r.sessao.length).toBeGreaterThan(0)
    for (const passo of r.sessao) expect(CATALOGO_BASE.find((m) => m.id === passo.metodoId)!.recursos.every((x) => x === 'audio')).toBe(true)
    expect(r.sessao.some((p) => p.metodoId === 'que-ineditas')).toBe(false)
    expect(r.escolhido!.protocolo.etapas.some((et) => et.metodoId === 'que-ineditas')).toBe(true)
    expect(r.descartados.every((d) => d.motivo.length > 0)).toBe(true)
  })
  it('videoaula longa bloqueada nunca vira sessão longa; a curta serve', () => {
    const perfil = definirPreferencia(neutro(), 'teo-video-longa', 'bloqueado', AGORA)
    const r = escolherProtocolo(entrada({ perfil }))
    const ids = [r.escolhido, ...r.alternativas].flatMap((x) => x!.protocolo.etapas.map((et) => et.metodoId))
    expect(ids).not.toContain('teo-video-longa')
    expect(ids).toContain('teo-video-curta')
  })
  it('teoria contínua respeita o limite da pessoa (60 min) e não os 30 de um preset', () => {
    const big = [{ metodoId: 'teo-pdf-extenso', papel: 'estudo' as const, minutos: 90 }]
    const p60 = { ...neutro(), limiteTeoriaMin: 60 }
    const p30 = { ...neutro(), limiteTeoriaMin: 30 }
    expect(sessaoDoProtocolo(big, p60, 120)[0].hoje).toBe(60)
    expect(sessaoDoProtocolo(big, p30, 120)[0].hoje).toBe(30)
    expect(sessaoDoProtocolo(big, p30, 120)[0].continua).toBe(true)
    expect(sessaoDoProtocolo(big, neutro(), 120)[0].hoje).toBe(90)
  })
  it('questões entram pela quantidade que cabe no tempo, com o minutos-por-questão da pessoa', () => {
    const e = entrada({ sinal: 'tempo', tempo: 15 })
    const r = escolherProtocolo(e)
    const q = r.sessao.find((s) => s.questoes)
    expect(q).toBeDefined()
    expect(q!.questoes!).toBeLessThanOrEqual(10)
  })
})

describe('A35: todos os candidatos indisponíveis', () => {
  it('explica e oferece ajuste, sem erro', () => {
    let perfil = neutro()
    for (const p of PROTOCOLOS_BASE.filter((x) => x.sinais.includes('desconhecida'))) for (const et of p.etapas) perfil = definirPreferencia(perfil, et.metodoId, 'bloqueado', AGORA)
    const r = escolherProtocolo(entrada({ sinal: 'desconhecida', perfil }))
    expect(r.escolhido).toBeNull()
    expect(r.semCandidato).toContain('Ajuste o perfil')
    expect(r.sessao).toEqual([])
  })
})

describe('A34: experimentação', () => {
  const exp = (ativa: boolean) => definirExperimentacao(definirPreferencia(neutro(), 'ati-feynman-oral', 'experimentar', AGORA), ativa, AGORA, 1)
  it('desligada, nenhum método "quero experimentar" é sugerido automaticamente', () => {
    const r = escolherProtocolo(entrada({ sinal: 'memorizacao', perfil: exp(false) }))
    expect(r.escolhido!.protocolo.id).not.toBe('p-memorizacao-oral')
    expect(r.experimento).toBe(false)
  })
  it('ligada, só longe da prova e fora de assunto crítico', () => {
    const base = entrada({ sinal: 'memorizacao', perfil: exp(true) })
    // duas tentativas sem melhora do protocolo padrão: é a hora de provar o diferente
    const hist = [tentativa(base, 1, 'p-memorizacao', 'sem-melhora', '2027-01-05'), tentativa(base, 2, 'p-memorizacao', 'sem-melhora', '2027-01-12')]
    const longe = escolherProtocolo({ ...comHistorico(base, hist), proximaProva: '2027-04-01' })
    expect(longe.escolhido!.protocolo.id).toBe('p-memorizacao-oral')
    expect(longe.experimento).toBe(true)
    expect(escolherProtocolo({ ...comHistorico(base, hist), proximaProva: '2027-01-30' }).experimento).toBe(false) // A37: perto da prova
    expect(escolherProtocolo({ ...comHistorico(base, hist), proximaProva: '2027-04-01', critico: true }).experimento).toBe(false)
  })
})

describe('A20 / A40 / A19: replanejamento sem repetir cegamente', () => {
  it('duas tentativas comparáveis sem melhora trocam de método, e o anterior fica de fora no cooldown', () => {
    let e = entrada({ sinal: 'esquecimento' })
    const primeiro = escolherProtocolo(e).escolhido!.protocolo.id
    const hist = [tentativa(e, 1, primeiro, 'sem-melhora', '2027-01-05'), tentativa(e, 2, primeiro, 'sem-melhora', '2027-01-12')]
    e = comHistorico(e, hist)
    const r = replanejar(e)
    expect(r.acao).toBe('trocar')
    expect(r.escolha!.escolhido!.protocolo.id).not.toBe(primeiro)
    expect(r.escolha!.descartados.find((d) => d.protocolo.id === primeiro)?.motivo).toContain('sem melhora')
    expect(r.preservaRevisao).toBe(true)
    // depois do cooldown ele pode voltar (nova tentativa justificada)
    const depois = escolherProtocolo({ ...e, hoje: '2027-03-30' })
    expect(depois.descartados.some((d) => d.protocolo.id === primeiro)).toBe(false)
    expect(COOLDOWN_DIAS).toBe(30)
  })
  it('uma tentativa sem melhora não bloqueia o método: ele vai para o fim, mas continua disponível', () => {
    let e = entrada({ sinal: 'esquecimento' })
    const primeiro = escolherProtocolo(e).escolhido!.protocolo.id
    e = comHistorico(e, [tentativa(e, 1, primeiro, 'sem-melhora')])
    const r = escolherProtocolo(e)
    expect(r.escolhido!.protocolo.id).not.toBe(primeiro)
    expect(r.alternativas.map((a) => a.protocolo.id)).toContain(primeiro)
    expect(r.descartados.map((d) => d.protocolo.id)).not.toContain(primeiro)
  })
  it('só tem um candidato: mesmo tentado sem melhora, ele não some (nada trava)', () => {
    let perfil = neutro()
    for (const id of ['p-flashcards-erros', 'p-recordacao-erros'].flatMap((p) => PROTOCOLOS_BASE.find((x) => x.id === p)!.etapas.map((et) => et.metodoId))) if (id !== 'que-ineditas' && id !== 'que-refazer-erros') perfil = definirPreferencia(perfil, id, 'bloqueado', AGORA)
    const e0 = entrada({ sinal: 'esquecimento', perfil })
    const r0 = escolherProtocolo(e0)
    expect(r0.escolhido).not.toBeNull()
    const unico = r0.escolhido!.protocolo.id
    expect(r0.alternativas).toHaveLength(0)
    const r1 = escolherProtocolo(comHistorico(e0, [tentativa(e0, 1, unico, 'sem-melhora')]))
    expect(r1.escolhido!.protocolo.id).toBe(unico)
  })
  it('piora: reexaminar, com ação diferente', () => {
    const e = entrada({ sinal: 'confusao' })
    const r = replanejar(comHistorico(e, [tentativa(e, 1, 'p-tabela-comentadas', 'piorou')]))
    expect(r.acao).toBe('reexaminar')
    expect(r.escolha!.escolhido!.protocolo.id).not.toBe('p-tabela-comentadas')
  })
  it('meta atingida consolida; melhora parcial continua; inconclusivo coleta dados', () => {
    const e = entrada({ sinal: 'confusao' })
    expect(replanejar(comHistorico(e, [tentativa(e, 1, 'p-tabela-comentadas', 'meta-atingida')])).acao).toBe('consolidar')
    expect(replanejar(comHistorico(e, [tentativa(e, 1, 'p-tabela-comentadas', 'pendente-retencao')])).acao).toBe('consolidar')
    expect(replanejar(comHistorico(e, [tentativa(e, 1, 'p-tabela-comentadas', 'melhorou')])).acao).toBe('continuar')
    const inc = replanejar(comHistorico(e, [tentativa(e, 1, 'p-tabela-comentadas', 'inconclusivo')]))
    expect(inc.acao).toBe('coletar-dados')
    expect(inc.motivo).toMatch(/execução|dados/)
  })
  it('sem tentativa: inicia (ou diagnostica quando a causa é desconhecida)', () => {
    expect(replanejar(entrada()).acao).toBe('iniciar')
    expect(replanejar(entrada({ sinal: 'desconhecida', causa: 'desconhecida' })).acao).toBe('diagnosticar')
  })
  it('a mesma causa depois de um protocolo insuficiente não repete o protocolo', () => {
    const e = entrada({ sinal: 'nao-dominado' })
    const hist = [tentativa(e, 1, 'p-video-questoes', 'sem-melhora', '2027-01-05'), tentativa(e, 2, 'p-video-questoes', 'sem-melhora', '2027-01-12')]
    const r = escolherProtocolo(comHistorico(e, hist))
    expect(r.escolhido!.protocolo.id).not.toBe('p-video-questoes')
  })
})

describe('A26 / A28 / A45: retorno e comparação', () => {
  it('dois protocolos com evidência: o de maior retorno esperado por hora vence, ganho não contado duas vezes', () => {
    const e0 = entrada({ sinal: 'nao-dominado', potencial: 4 })
    const mk = (proto: string, estado: 'meta-atingida' | 'melhorou', minutos: number, n0: number) => [1, 2, 3].map((n) => ({ ...tentativa(e0, n, proto, estado, `2026-12-0${n0 + n}`), n: 2, chave: `${e0.materiaId}|2`, minutos }))
    // A: mais lento; B: mais curto com captura parecida.
    const hist = [...mk('p-video-questoes', 'meta-atingida', 30, 0), ...mk('p-exemplos-questoes', 'meta-atingida', 30, 3)]
    const r = escolherProtocolo(comHistorico(e0, hist))
    const a = [r.escolhido!, ...r.alternativas].find((x) => x.protocolo.id === 'p-video-questoes')!
    const b = [r.escolhido!, ...r.alternativas].find((x) => x.protocolo.id === 'p-exemplos-questoes')!
    expect(a.retornoPorHora).not.toBeNull()
    expect(b.retornoPorHora).not.toBeNull()
    // custo menor (exemplos 15 min vs vídeo 20 min) com a mesma captura → retorno maior
    expect(b.retornoPorHora!).toBeGreaterThan(a.retornoPorHora!)
    expect(r.escolhido!.protocolo.id).toBe('p-exemplos-questoes')
    expect(r.registro.valorPrevisto).toBeCloseTo(b.retornoPorHora!, 10)
    // nunca acima do potencial: ganho provável por hora × horas ≤ potencial
    expect(b.retornoPorHora! * (b.minutos / 60)).toBeLessThanOrEqual(4 + 1e-9)
  })
  it('sem evidência a taxa global é igual para todos: a ordem entre protocolos vem de adequação, preferência e custo, não da taxa', () => {
    const a = escolherProtocolo(entrada({ potencial: 4 }))
    const b = escolherProtocolo(entrada({ potencial: 40 }))
    expect(a.escolhido!.protocolo.id).toBe(b.escolhido!.protocolo.id)
    expect(a.alternativas.map((x) => x.protocolo.id)).toEqual(b.alternativas.map((x) => x.protocolo.id))
  })
  it('o ganho estimado de uma tentativa usa a fração da distância e nunca passa do potencial', () => {
    const e = entrada()
    const t = tentativa(e, 1, 'p-video-questoes', 'melhorou')
    // 50% → 80% com meta 70%: captura 1,5 → limitada a 1
    const g = ganhoEstimadoDaTentativa(t, 4, 0.7)!
    expect(g).toBeLessThanOrEqual(4)
    expect(g).toBeGreaterThan(0)
    expect(ganhoEstimadoDaTentativa({ ...t, resultado: { ...t.resultado!, baseline: undefined } }, 4, 0.7)).toBeNull()
  })
})

describe('A49 / A47 / A12: recusar ou trocar não mexe no perfil nem na prioridade', () => {
  it('escolher outra alternativa não altera preferências nem o assunto', () => {
    const e = entrada()
    const perfilAntes = JSON.stringify(e.perfil)
    const r = escolherProtocolo(e)
    const alt = r.alternativas[0]
    expect(alt).toBeDefined()
    expect(JSON.stringify(e.perfil)).toBe(perfilAntes)
    // iniciar com a alternativa registra a execução real, planejando o escolhido
    const est = iniciarIntervencao(base().e, { materiaId: e.materiaId, n: 1, protocoloPlanejadoId: r.escolhido!.protocolo.id, protocoloExecutadoId: alt.protocolo.id, sinal: 'nao-dominado', inicio: HOJE })
    expect(est.intervencoes![0].protocoloPlanejadoId).toBe(r.escolhido!.protocolo.id)
    expect(est.intervencoes![0].protocoloExecutadoId).toBe(alt.protocolo.id)
  })
  it('perfis diferentes recebem recomendações diferentes', () => {
    const A = definirPreferencia(definirPreferencia(neutro(), 'ati-flashcards', 'bloqueado', AGORA), 'aud-revisao', 'preferencial', AGORA)
    const B = definirPreferencia(neutro(), 'ati-flashcards', 'preferencial', AGORA)
    const rA = escolherProtocolo(entrada({ sinal: 'esquecimento', perfil: A }))
    const rB = escolherProtocolo(entrada({ sinal: 'esquecimento', perfil: B }))
    expect(rA.escolhido!.protocolo.id).toBe('p-revisao-audio-recordacao')
    expect(rB.escolhido!.protocolo.id).toBe('p-flashcards-erros')
    expect(rA.descartados.map((d) => d.protocolo.id)).toContain('p-flashcards-erros')
    expect(rB.descartados).toHaveLength(0)
  })
})

describe('A37 / A22: prova próxima', () => {
  it('a retenção nunca é agendada na prova nem depois dela', () => {
    expect(retencaoPrevista({ fim: '2027-01-10' }, undefined, '2027-01-30')).toBe('2027-01-17')
    expect(retencaoPrevista({ fim: '2027-01-10' }, undefined, '2027-01-14')).toBe('2027-01-13')
    expect(retencaoPrevista({ fim: '2027-01-10' }, undefined, '2027-01-11')).toBeUndefined()
    expect(retencaoPrevista({ fim: '2027-01-10' }, undefined, '2027-01-17')).toBe('2027-01-16')
  })
  it('o estado respeita a prova ao fechar a tentativa', () => {
    const { e: e0, id } = base()
    let e: EstadoApp = { ...e0, provas: [{ id: 'p', nome: 'Prova', banca: 'X', data: '2027-01-14' }] }
    e = iniciarIntervencao(e, { materiaId: id, n: 1, protocoloPlanejadoId: 'p-video-questoes', sinal: 'nao-dominado', inicio: '2027-01-10' })
    e = recalcularEvidencias(encerrarIntervencao(e, `iv-${id}|1-1`, 'concluida', '2027-01-10'), '2027-01-11')
    expect(e.intervencoes![0].retencaoEm).toBe('2027-01-13')
  })
})

describe('estagnação com critérios explícitos', () => {
  it('mostra janela e qualidade; sem evidência é "inconclusivo", nunca "estagnado"', () => {
    const linhas = [1, 2, 3, 4].map((i) => ({ data: `2027-01-0${i}`, resolvidas: 10, acertos: 5, refeitas: 0, acertosRefeitas: 0 }))
    const s = sinalDeEstagnacao(linhas, 200)
    expect(s.estado).toBe('estagnado')
    expect(s.janela).toEqual({ de: '2027-01-01', ate: '2027-01-04' })
    expect(s.qualidade).toBe('boa')
    const sem = sinalDeEstagnacao(linhas.map((l) => ({ ...l, refeitas: undefined, acertosRefeitas: undefined })), 200)
    expect(sem.qualidade).toBe('limitada')
    expect(sinalDeEstagnacao(linhas.slice(0, 2), 200).estado).toBe('inconclusivo')
    expect(sinalDeEstagnacao(linhas, null).estado).toBe('inconclusivo')
  })
})

describe('A36: sem internet nem IA', () => {
  it('o motor não importa nada de rede, IA ou relógio', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of ['escolha', 'protocolos', 'intervencoes', 'eficacia', 'perfil', 'metodos']) {
      const t = readFileSync(`src/dominio/aprendizado/${f}.ts`, 'utf8')
      expect(t, f).not.toMatch(/fetch\(|XMLHttpRequest|anthropic|openai|api[_-]?key|new Date\(|Date\.now\(|Math\.random\(/i)
    }
  })
})

describe('tempo de execução do protocolo', () => {
  it('a avaliação com questões inéditas não entra no tempo de execução (é a medida do resultado)', () => {
    for (const p of PROTOCOLOS_BASE) {
      const et = dimensionar(p, estadoInicial().parametros, neutro())
      expect(execucaoDoProtocoloMin(et)).toBeLessThanOrEqual(custoDoProtocoloMin(et))
      const aval = et.filter((x) => x.papel === 'avaliacao').reduce((t, x) => t + x.minutos, 0)
      expect(execucaoDoProtocoloMin(et) + aval).toBe(custoDoProtocoloMin(et))
    }
  })
})

describe('adequação por matéria definida pela pessoa', () => {
  const quem = (perfil: PerfilAprendizagem) => escolherProtocolo(entrada({ sinal: 'confusao', perfil })).escolhido!.protocolo.id
  it('o palpite da pessoa para a matéria troca a hipótese de fábrica e muda o desempate', () => {
    const e = entrada()
    const audio = quem(definirAdequacao(neutro(), e.materiaId, ['auditiva'], AGORA))
    const visual = quem(definirAdequacao(neutro(), e.materiaId, ['visual-consulta'], AGORA))
    expect(PROTOCOLOS_BASE.find((p) => p.id === audio)!.etapas[0].metodoId.startsWith('aud-')).toBe(true)
    expect(PROTOCOLOS_BASE.find((p) => p.id === visual)!.etapas[0].metodoId.startsWith('vis-')).toBe(true)
  })
  it('nunca libera um método bloqueado, mesmo que a família combine', () => {
    const e = entrada()
    let perfil = definirAdequacao(neutro(), e.materiaId, ['auditiva'], AGORA)
    for (const m of CATALOGO_BASE.filter((x) => x.familia === 'auditiva')) perfil = definirPreferencia(perfil, m.id, 'bloqueado', AGORA)
    const r = escolherProtocolo(entrada({ sinal: 'confusao', perfil }))
    expect(r.escolhido!.protocolo.etapas.some((et) => et.metodoId.startsWith('aud-'))).toBe(false)
  })
  it('voltar ao padrão remove o palpite e é idempotente; outra matéria não é afetada', () => {
    const e = entrada()
    const com = definirAdequacao(neutro(), e.materiaId, ['pratica'], AGORA)
    expect(com.adequacao).toEqual({ [e.materiaId]: ['pratica'] })
    const sem = definirAdequacao(com, e.materiaId, null, AGORA)
    expect(sem.adequacao).toBeUndefined()
    expect(definirAdequacao(sem, e.materiaId, null, AGORA).adequacao).toBeUndefined()
    expect(definirAdequacao(com, 'outra', ['ativa'], AGORA).adequacao).toEqual({ [e.materiaId]: ['pratica'], outra: ['ativa'] })
  })
  it('lista vazia = sem palpite: nenhuma adequação, sem cair na hipótese de fábrica', () => {
    const e = entrada()
    const r = escolherProtocolo(entrada({ sinal: 'confusao', perfil: definirAdequacao(neutro(), e.materiaId, [], AGORA) }))
    expect(r.escolhido!.adequacao ?? 0).toBe(0)
  })
})

describe('recomendação única para a tela e a auditoria', () => {
  it('monta a entrada do plano e devolve escolha, próximo passo e o "por quê" com a causa e os dados da pessoa', async () => {
    const { recomendacaoDoAlvo, porQueDaEscolha } = await import('./recomendacao')
    const { marcarCausa } = await import('../causasErros')
    const { assuntosDoEstado } = await import('../dominioAssunto')
    const { planosDeRecuperacao } = await import('../recuperacao')
    const { e, id } = base()
    let x: EstadoApp = { ...e, log: [{ id: 'l1', data: '2027-01-10', materiaId: id, topico: 'Assunto Beta', resolvidas: 40, acertos: 14, obs: '', refeitas: 0, acertosRefeitas: 0 }] }
    x = marcarCausa(x, { data: HOJE, materiaId: id, topico: 'Assunto Beta', causa: 'confusao', qtd: 10 })
    const plano = planosDeRecuperacao(x, HOJE, assuntosDoEstado(x, HOJE)).find((p) => p.n === 2)!
    expect(plano).toBeTruthy()
    const r = recomendacaoDoAlvo(x, neutro(), plano, plano, { hoje: HOJE, tempo: null, contexto: 'exclusivo' })
    expect(r.entrada.sinal).toBe('confusao')
    expect(r.statusCausa).toBe('confirmada')
    expect(r.escolha.escolhido).toBeTruthy()
    expect(r.proximo.acao).toBe('iniciar')
    const porque = porQueDaEscolha(neutro(), r.escolha.escolhido!, r.statusCausa, plano)
    expect(porque).toContain('a causa dos seus erros foi confirmada')
    expect(porque).toContain('ainda sem dados seus')
    expect(recomendacaoDoAlvo(x, neutro(), plano, plano, { hoje: HOJE, tempo: null, contexto: 'exclusivo' }).escolha.escolhido!.protocolo.id).toBe(r.escolha.escolhido!.protocolo.id)
  })
})
