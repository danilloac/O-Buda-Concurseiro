import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { aplicarRetificacao } from './centralEdital'
import { incorporarProva, previaDaProva, provaDaPrevia } from './centralProvas'
import { impactoDaAtualizacao } from './central'
import { AGORA, HOJE, comTrt4, comTrt8, plano as planoDeConcursos } from './concursos.test.helpers'
import type { Rascunho } from './importacao'
import { fichaVazia, VERSAO_PROMPT_PROVAS } from './provasAnteriores'
import { saudeDaPreparacao, type IdIndicador, type Saude } from './saude'
import type { EstadoApp, ItemEdital } from './tipos'

const ind = (s: Saude, id: IdIndicador) => s.indicadores.find((i) => i.id === id)!

// ---------------------------------------------------------------- item 1: prova parcial e anuladas

function planoDeProvas(n = 60): EstadoApp {
  const e0 = estadoInicial()
  const m = e0.materias[0]
  const itens: ItemEdital[] = Array.from({ length: n }, (_, k) => ({ n: k + 1, bloco: '', materiaId: m.id, item: `Assunto ${k + 1}`, edital: '', nivel: 1 }))
  return { ...e0, provasAnteriores: undefined, editalItens: itens, log: [], sessoes: [], agendadas: [], revisao: [], historicoBase: [] }
}
const ficha = (extra: Partial<ReturnType<typeof fichaVazia>> = {}) => ({ ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista', banca: 'FCC', data: '2023-03-12', total: 60, ...extra })

describe('aviso de prova parcial e anuladas', () => {
  it('5 classificadas em 60 com 1 anulada: parcial, sem afirmar que a anulada foi omitida nem mandar somar', () => {
    const e = planoDeProvas()
    const previa = previaDaProva(e, ficha({ anuladas: 1 }), Array.from({ length: 5 }, (_, i) => `Assunto ${i + 1} (1)`).join('\n'), 'x')
    expect(previa.erros).toEqual([])
    const texto = previa.avisos.join(' ')
    expect(texto).toMatch(/Prova parcial: 5 de 60/)
    expect(texto).toMatch(/não se sabe se estão nas contagens/)
    expect(texto).not.toMatch(/deixou|some as linhas|coincidência/)
    // total publicado, anuladas e classificadas independentes
    expect(previa.cobertura).toMatchObject({ total: 60, anuladas: 1, classificadas: 5, semClassificacao: 55 })
  })

  it('só quando a soma é exatamente o total menos as anuladas aparece o pedido de conferência, e dizer a convenção o encerra', () => {
    const e = planoDeProvas()
    const texto = Array.from({ length: 59 }, (_, i) => `Assunto ${i + 1} (1)`).join('\n')
    expect(previaDaProva(e, ficha({ anuladas: 1 }), texto, 'x').avisos.join(' ')).toMatch(/Pode ser coincidência.*O app não soma nada sozinho/)
    expect(previaDaProva(e, ficha({ anuladas: 1, anuladasNasContagens: 'nao' }), texto, 'x').avisos.join(' ')).not.toMatch(/coincidência/)
  })

  it('a prova salva guarda a convenção do prompt e se as contagens incluem as anuladas (declarada ou, no detalhado, lida)', () => {
    const e = planoDeProvas(10)
    const salva = provaDaPrevia(e, previaDaProva(e, ficha({ total: 10, anuladas: 1 }), 'Assunto 1 (5)\nAssunto 2 (4)', 'x'), {}, HOJE)!
    expect(salva.versaoPrompt).toBe(`${VERSAO_PROMPT_PROVAS}/agregado`)
    expect(salva.anuladasNasContagens).toBe('nao-sei')
    const decl = provaDaPrevia(e, previaDaProva(e, ficha({ total: 10, anuladas: 1, anuladasNasContagens: 'sim' }), 'Assunto 1 (5)\nAssunto 2 (4)', 'x'), {}, HOJE)!
    expect(decl.anuladasNasContagens).toBe('sim')
    const detalhado = ['Q1 | classificada | 1.1 | 0.9 | x | f', 'Q2 | anulada | 1.2 | 0.9 | x | f', 'Q3 | classificada | 1.3 | 0.9 | x | f'].join('\n')
    const det = provaDaPrevia(e, previaDaProva(e, ficha({ total: 10, anuladas: 1 }), detalhado, 'x'), {}, HOJE)
    expect(det?.anuladasNasContagens).toBe('sim')
  })

  it('os testes que já passavam continuam: 2 publicadas com 1 anulada e 2 classificadas aceitas; 4 classificadas e 3 anuladas bloqueadas; duplicata detectada', () => {
    const e = planoDeProvas(10)
    const ok = previaDaProva(e, ficha({ total: 2, anuladas: 1 }), 'Assunto 1 (1)\nAssunto 2 (1)', 'x')
    expect(ok.erros).toEqual([])
    const aceita = provaDaPrevia(e, ok, {}, HOJE)!
    const r = incorporarProva(e, aceita, { hoje: HOJE })
    expect(r.erro).toBeUndefined()
    expect(previaDaProva(e, ficha({ total: 2 }), 'Assunto 1 (1)\nAssunto 2 (1)\nAssunto 3 (1)\nAssunto 4 (1)', 'x').erros.length).toBeGreaterThan(0)
    expect(previaDaProva(e, ficha({ total: 2, anuladas: 3 }), 'Assunto 1 (1)', 'x').erros.join(' ')).toMatch(/3 anuladas/)
    // a mesma prova de novo não soma nada
    expect(incorporarProva(r.estado, aceita, { hoje: HOJE }).repetida).toBeDefined()
  })
})

// ---------------------------------------------------------------- item 4: prévia de retificação

function comPortuguesDiagnosticado(): EstadoApp {
  const e0 = comTrt4(comTrt8(planoDeConcursos()))
  const l = (id: string, topico: string) => ({ id, data: '2026-12-20', materiaId: 'port', topico, resolvidas: 20, acertos: 19, obs: '' })
  return { ...e0, log: [...e0.log.filter((x) => x.materiaId !== 'port'), l('p1', 'Sintaxe'), l('p2', 'Ortografia'), l('p3', 'Concordância')] }
}
function retificacaoDeUmTema(e: EstadoApp): Rascunho {
  const m = e.materias.find((x) => x.id === 'port')!
  return { concurso: '', banca: '', data: '', materias: [{ nome: m.nome, bloco: '', itens: [{ texto: 'Tema fictício', nivel: 1, relev: null, incid: 0 }], questoes: null, peso: m.pesoBloco }] }
}

describe('prévia da retificação com a mesma população', () => {
  const e = comPortuguesDiagnosticado()
  const r = aplicarRetificacao(e, retificacaoDeUmTema(e), { rotulo: 'R', fonte: 'x', escopo: 'pontual', concursoAlvo: 'TRT 8', hoje: HOJE, agora: AGORA })
  const linhasDoImpacto = r.impacto.linhas

  it('um tema novo sem provas não vira "aumento de incidência" nem mexe nas outras matérias', () => {
    const texto = JSON.stringify(linhasDoImpacto)
    expect(texto).not.toMatch(/aumento da incidência|queda da incidência/)
    expect(linhasDoImpacto.filter((x) => x.tipo === 'materia' && x.titulo !== 'Português')).toEqual([])
    const entrou = linhasDoImpacto.find((x) => x.tipo === 'entrou')!
    expect(entrou.motivo).toMatch(/Tema fictício/)
    expect(entrou.motivo).toMatch(/previsão provisória, não incidência medida/)
  })

  it('diz a população comparada e que quadro e regras são iguais antes e depois', () => {
    const escopo = linhasDoImpacto.find((x) => x.tipo === 'escopo')!
    const antes = e.editalItens.length
    expect(escopo.antes).toBe(`${antes} assuntos`)
    expect(escopo.depois).toBe(`${antes + 1} assuntos`)
    expect(escopo.motivo).toMatch(new RegExp(`${antes} em comum são comparados; 1 novo e 0 retirados`))
    expect(escopo.motivo).toMatch(/iguais antes e depois/)
  })

  it('separa o ganho dos assuntos que já existiam do ganho do assunto novo, e o novo é rotulado provisório', () => {
    const ganhos = linhasDoImpacto.filter((x) => x.tipo === 'ganho')
    const novos = ganhos.find((x) => x.titulo.includes('novos'))!
    expect(novos.motivo).toMatch(/estimativa provisória/)
    const comuns = ganhos.find((x) => x.titulo.includes('já existiam'))
    // o total antigo (que misturava os dois) não existe mais
    expect(ganhos.some((x) => x.titulo === 'Ganho potencial de pontos')).toBe(false)
    // as duas partes juntas fecham com a diferença do ganho total
    const num = (t: string) => Number(t.replace(' pts', '').replace(',', '.'))
    const total = (st: EstadoApp) => Number(impactoSomaGanho(st).toFixed(1))
    const antes = total(e)
    const depois = total(r.estado)
    const delta = (comuns ? num(comuns.depois) - num(comuns.antes) : 0) + num(novos.depois)
    expect(delta).toBeCloseTo(depois - antes, 0)
  })

  it('mudar o quadro junto é avisado como mudança de quadro', () => {
    const outro = { ...e, notaSimulada: { ...e.notaSimulada!, notaMinima: 7 } }
    const x = impactoDaAtualizacao(e, outro, HOJE)
    expect(x.linhas.find((y) => y.tipo === 'escopo')?.motivo).toMatch(/mudaram, e isso também mexe no ganho/)
  })
})

import { assuntosDoEstado } from './dominioAssunto'
const impactoSomaGanho = (e: EstadoApp) => [...assuntosDoEstado(e, HOJE).values()].reduce((t, d) => t + d.assuntos.reduce((s, a) => s + a.ganho, 0), 0)

// ---------------------------------------------------------------- item 5: alertas e rótulos

describe('Saúde: parcial não é "Em dia"', () => {
  it('a projeção acima do corte mas com só metade da prova medida e regras por conferir é parcial, não "em dia"', () => {
    const e0 = comTrt4(comTrt8(planoDeConcursos()))
    // Português e Direito com acerto alto; Matemática e TI sem questões: 50% da prova medida
    // (29/12) o plano precisa ter o total oficial dos blocos: sem ele as matérias sem número ficam desconhecidas, não "pelos itens do edital"
    const comTotais = { ...e0.notaSimulada!, blocos: { 'Conhecimentos Gerais': { questoes: 30, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 60, peso: 2, minimo: null } } }
    const e = { ...e0, notaSimulada: comTotais, log: e0.log.filter((l) => l.materiaId === 'port' || l.materiaId === 'dir').map((l) => ({ ...l, resolvidas: 100, acertos: 95 })) }
    const s = saudeDaPreparacao(e, HOJE)
    const p = ind(s, 'projecao')
    expect(p.situacao).toBe('parcial')
    expect(p.resumo).toMatch(/Projeção parcial.*só 50% das questões da prova têm desempenho medido/)
    expect(p.detalhes.join(' ')).toMatch(/Completude dos dados.*não uma probabilidade de aprovação/)
    expect(p.acao?.rota).toBe('/nota-simulada')
    // parcial entra na contagem à parte e nunca em "ok"
    expect(s.contagem.parcial).toBeGreaterThanOrEqual(1)
    expect(Object.values(s.contagem).reduce((a, b) => a + b, 0)).toBe(10)
    // regras sem conferir no edital entram nos motivos
    const sem = { ...e, quadros: Object.fromEntries(Object.entries(e.quadros ?? {}).map(([k, q]) => [k, { ...q, regrasConfirmadas: false }])) }
    expect(ind(saudeDaPreparacao(sem, HOJE), 'projecao').detalhes.join(' ')).toMatch(/regras de pontuação deste concurso não foram conferidas/)
  })

  it('sem revisão agendada não é "nenhuma atrasada": é sem agenda', () => {
    const e = { ...comTrt4(comTrt8(planoDeConcursos())), agendadas: [] }
    const r = ind(saudeDaPreparacao(e, HOJE), 'revisoes')
    expect(r.situacao).toBe('sem-dados')
    expect(r.resumo).toMatch(/Sem agenda de revisões/)
    expect(r.acao?.rota).toMatch(/revisao/)
    // com revisão marcada para o futuro e nada atrasado, volta a ser "em dia"
    const comAgenda = { ...e, agendadas: [{ id: 'a', materiaId: 'port', topico: 'Sintaxe', data: '2027-01-05', status: 'pendente' as const }] }
    expect(ind(saudeDaPreparacao(comAgenda as unknown as EstadoApp, HOJE), 'revisoes').situacao).toBe('ok')
  })

  it('o tempo que cabe só para o que foi estimado é parcial, separa estimado de desconhecido e a faixa não inclui os sem diagnóstico', () => {
    const e = comTrt4(comTrt8(planoDeConcursos()))
    const t = ind(saudeDaPreparacao(e, HOJE), 'tempo')
    expect(t.situacao).toBe('parcial')
    expect(t.resumo).toMatch(/Tempo parcial: as pendências já estimadas \(.*\) cabem em .* livres/)
    expect(t.resumo).toMatch(/15 assuntos sem diagnóstico sem estimativa nenhuma, fora de qualquer faixa/)
    expect(t.resumo).toMatch(/Ainda não dá para dizer que tudo cabe/)
    expect(t.detalhes[0]).toMatch(/Pendências estimadas: .*Desconhecidas: 15 assuntos sem diagnóstico/)
    expect(t.detalhes.join(' ')).toMatch(/A faixa não inclui os assuntos sem diagnóstico/)
    expect(t.acao?.rota).toBe('/matriz-assuntos')
  })
})
