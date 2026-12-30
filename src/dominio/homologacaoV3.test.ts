// Auditoria "prioridade-v3" (28/12/2026): retorno por hora do plano de recuperação, homologação da tendência e P1.
// Fixtures isoladas em memória: nada aqui lê ou grava a conta ou o banco reais, e nenhum teste chama IA.
//
// Além das asserções, este arquivo entrega o RELATÓRIO AUTOMATIZADO pedido pela auditoria: cada cenário registra entrada,
// esperado, obtido e se passou, e o conjunto é gravado em docs/homologacao-tendencia-prioridade.md com as versões dos
// algoritmos. O relatório é determinístico (sem data nem hora): se ele mudar, o diff mostra o que mudou no cálculo.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { comTrt4, comTrt8, HOJE as HOJE_C, plano as planoDeConcursos } from './concursos.test.helpers'
import { ativarProva, incorporarProva, previaDaProva, provaDaPrevia } from './centralProvas'
import { aplicarRetificacao, compararEditais } from './centralEdital'
import { impactoDaAtualizacao } from './central'
import { assuntoSugerido, assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { VERSAO_INCIDENCIA } from './incidencia'
import { aplicarCriterioDasProvas, provasDoEstado } from './importacao'
import { fichaVazia, pesoDaProva, criterioPadrao, VERSAO_PROMPT_PROVAS, type ProvaAnterior } from './provasAnteriores'
import { VERSAO_CONTRATO_DETALHADO } from './provaDetalhada'
import { VERSAO_PRIORIDADE } from './prioridade'
import { chaveTec } from './tecPlanilha'
import { analiseDaIncidencia } from './incidencia'
import {
  adiarRecuperacao,
  etapaDoPlano,
  iniciarRecuperacao,
  iniciarRecuperacoesPorRegistro,
  planoVisivelNoHoje,
  planosDeRecuperacao,
  recusarRecuperacao,
} from './recuperacao'
import { backtestTemporal, calcularTendencias, criterioComTendencia, criterioEfetivo, VERSAO_TENDENCIA, type ProvaDaSerie } from './tendencia'
import { tendenciaDoPlano } from './tendenciaPlano'
import { marcarCausaEmLote } from './causasErros'
import { frasesDoPlano } from './tenhoMinutos'
import { tempoAteProva } from './tempoAteProva'
import { retornoPorHora } from './custoIntervencao'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'
const HOJE = '2026-12-28'
const AGORA = '2026-12-28T12:00:00.000Z'

// ============================================================ relatório automatizado

interface Linha {
  id: string
  requisito: string
  entrada: string
  esperado: string
  obtido: string
  ok: boolean
}
const relatorio: Linha[] = []
/** Registra um cenário no relatório e falha o teste se a asserção não vale. `obtido` é o que o cálculo devolveu, em texto. */
function cenario(id: string, requisito: string, entrada: string, esperado: string, obtido: string, ok: boolean) {
  relatorio.push({ id, requisito, entrada, esperado, obtido, ok })
  expect(ok, `${id}: esperado ${esperado}; obtido ${obtido}`).toBe(true)
}
const f = (v: number | null | undefined, c = 3) => (v === null || v === undefined ? 'n/d' : v.toFixed(c).replace('.', ','))

afterAll(() => {
  const ordem = [...relatorio].sort((a, b) => a.id.localeCompare(b.id, 'pt', { numeric: true }))
  const passou = ordem.filter((l) => l.ok).length
  const esc = (t: string) => t.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const linhas = [
    '# Relatório de homologação: tendência, prioridade e recuperação',
    '',
    'Gerado por `src/dominio/homologacaoV3.test.ts` (`npm test`). Não tem data nem hora de propósito: se este arquivo mudar, o cálculo mudou. Todos os dados são fixtures em memória; nenhuma conta nem banco reais foram lidos ou gravados, e nenhuma IA foi chamada.',
    '',
    '## Versões dos algoritmos',
    '',
    '| Algoritmo | Versão |',
    '|---|---|',
    `| Prioridade (ganho por hora, custo da intervenção) | ${VERSAO_PRIORIDADE} |`,
    `| Tendência dos assuntos | ${VERSAO_TENDENCIA} |`,
    `| Incidência pelas provas anteriores | ${VERSAO_INCIDENCIA} |`,
    `| Prompt das provas anteriores | ${VERSAO_PROMPT_PROVAS} |`,
    `| Contrato detalhado da prova | ${VERSAO_CONTRATO_DETALHADO} |`,
    '',
    `## Resultado: ${passou} de ${ordem.length} cenários passaram`,
    '',
    '| # | Requisito | Entrada | Esperado | Obtido | Situação |',
    '|---|---|---|---|---|---|',
    ...ordem.map((l) => `| ${l.id} | ${esc(l.requisito)} | ${esc(l.entrada)} | ${esc(l.esperado)} | ${esc(l.obtido)} | ${l.ok ? 'passou' : '**falhou**'} |`),
    '',
    '## O que este relatório não prova',
    '',
    '- A calibração real do ganho provável e da tendência só existe com a conta do Danillo (3 ou mais planos de recuperação fechados; 3 ou mais provas datadas de anos diferentes). Aqui há só fixtures.',
    '- Três provas são o limiar para começar a avaliar, não garantia estatística: com amostra pequena o resultado é "inconclusivo" e não ajusta nada.',
    '- A tendência age no assunto dentro da matéria; a ordem entre matérias vem do ganho por hora (custo da intervenção), que a tendência só altera pela incidência prevista.',
    '- Persistência na nuvem, login e sincronia entre aparelhos não foram exercitados.',
    '',
  ]
  const alvo = decodeURIComponent(new URL('../../docs/homologacao-tendencia-prioridade.md', import.meta.url).pathname)
  mkdirSync(dirname(alvo), { recursive: true })
  writeFileSync(alvo, linhas.join('\n'))
})

// ============================================================ fixtures de tendência

const prova = (id: string, data: string, total: number, contagens: Record<number, number>, o: Partial<ProvaAnterior> = {}): ProvaAnterior => ({
  ...fichaVazia(),
  semClassificacao: { ignoradas: 0, foraEscopo: Math.max(0, total - Object.values(contagens).reduce((s, v) => s + v, 0)), ambiguas: 0 },
  id,
  concurso: `Concurso ${id}`,
  cargo: 'Analista TI',
  banca: 'FCC',
  data,
  total,
  contagens,
  ...o,
})
const sp = (id: string, data: string, total: number, a: number): ProvaDaSerie => ({ id, rotulo: id, data, datada: true, ano: data.slice(0, 4), banca: 'FCC', total, cobertura: 1, contagens: { 1: a }, semelhanca: 1 })
const opc = { ref: HOJE, meiaVidaAnos: 2, recencia: true, ajuste: false }

// A (Alfa, n=1) cai de 10% para 1%; B (Beta, n=2) sobe de 1% para 10%; mesma incidência histórica (11 em 200).
const PROVAS_AB = () => [
  prova('o1', '2022-06-01', 50, { 1: 5, 2: 0, 3: 10 }),
  prova('o2', '2022-11-01', 50, { 1: 5, 2: 1, 3: 10 }),
  prova('r1', '2026-03-01', 50, { 1: 0, 2: 5, 3: 10 }),
  prova('r2', '2026-09-01', 50, { 1: 1, 2: 5, 3: 10 }),
]
const log = (id: string, topico: string, resolvidas: number, acertos: number, data = '2026-12-20'): LogQuestao => ({ id: `l-${topico}-${data}`, data, materiaId: id, topico, resolvidas, acertos, obs: '' })

function planoDeTendencia(provas: ProvaAnterior[] = PROVAS_AB()): { e: EstadoApp; id: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1 })
  const base: EstadoApp = {
    ...e0,
    materias: e0.materias.map((x) => ({ ...x, entraNoGiro: x.id === m.id })),
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [], agendadas: [], revisao: [], historicoBase: [], edital: {}, equivalencias: {}, criterioProvas: undefined, central: undefined,
    provasAnteriores: provas,
    editalItens: [item(1, 'Alfa'), item(2, 'Beta'), item(3, 'Gama'), item(4, 'Delta')],
    log: [log(m.id, 'Alfa', 20, 10), log(m.id, 'Beta', 20, 10), log(m.id, 'Gama', 60, 58), log(m.id, 'Delta', 60, 58)],
  }
  const e: EstadoApp = { ...base, equivalencias: Object.fromEntries(['Alfa', 'Beta', 'Gama', 'Delta'].map((t, k) => [chaveTec(m.id, t), { n: k + 1, item: t, origem: 'manual' as const }])) }
  return { e: aplicarCriterioDasProvas(e, criterioEfetivo(undefined, e.provasAnteriores!, '', HOJE).criterio, HOJE), id: m.id }
}

const lerAssuntos = (e: EstadoApp, id: string) => {
  const d = assuntosDoEstado(e, HOJE).get(id)!
  const por = (n: number) => d.assuntos.find((a) => a.n === n)!
  return { alfa: por(1), beta: por(2), sugerido: assuntoSugerido(d, undefined)?.n }
}

// ============================================================ tendência: homologação

describe('tendência (tendencia-v1): A cai e B sobe', () => {
  it('T01 mesma incidência histórica, frequência acumulada, lacuna e custo: tendência, previsão e ranking diferem', () => {
    const { e, id } = planoDeTendencia()
    const t = tendenciaDoPlano(e, HOJE)
    const A = t.porItem.get(1)!
    const B = t.porItem.get(2)!
    const { alfa, beta, sugerido } = lerAssuntos(e, id)
    cenario(
      'T01',
      'A 10→1 por 100 × B 1→10 por 100 (mesma frequência acumulada)',
      '4 provas FCC (2 de 2022, 2 de 2026), 50 questões cada; Alfa 5,5,0,1; Beta 0,1,5,5; mesmo acerto (50%) e mesmo custo nos dois',
      'histórica igual; A em queda, B em alta; previsão e ganho de B maiores; B é o assunto sugerido',
      `histórica A ${f(A.historica)} e B ${f(B.historica)}; estado A ${A.estado}, B ${B.estado}; previsão A ${f(A.previsao)} e B ${f(B.previsao)}; ganho A ${f(alfa.ganho)} e B ${f(beta.ganho)}; sugerido n=${sugerido}`,
      Math.abs(A.historica! - B.historica!) < 1e-9 && A.estado === 'queda' && B.estado === 'alta' && B.previsao! > A.previsao! && beta.ganho > alfa.ganho && sugerido === 2,
    )
  })

  it('T02 10/100 e 1/10 são a mesma taxa: nada de queda por número absoluto', () => {
    const serie = [sp('o1', '2022-01-01', 50, 5), sp('o2', '2022-06-01', 50, 5), sp('r1', '2026-03-01', 5, 1), sp('r2', '2026-09-01', 5, 0)]
    const x = calcularTendencias(serie, [1], opc).get(1)!
    cenario('T02', 'Normalizar por exposição (10/100 = 1/10)', 'Antigas 5+5 de 50+50 (10%); recentes 1+0 de 5+5 (10%)', 'recente = anterior = 10%, variação 0, estável', `recente ${f(x.recente)}; anterior ${f(x.anterior)}; delta ${f(x.deltaPP)} pp; ${x.estado}`, Math.abs(x.recente! - 0.1) < 1e-9 && Math.abs(x.anterior! - 0.1) < 1e-9 && x.estado === 'estavel')
  })

  it('T03 ausência de prova recente não é queda; poucas provas e uma só recente não dão confiança', () => {
    const antigas = [sp('o1', '2020-01-01', 50, 5), sp('o2', '2021-06-01', 50, 5), sp('o3', '2022-06-01', 50, 0)]
    const a = calcularTendencias(antigas, [1], opc).get(1)!
    const poucas = calcularTendencias([sp('a', '2022-01-01', 50, 5), sp('b', '2026-06-01', 50, 0)], [1], opc).get(1)!
    const uma = calcularTendencias([sp('o1', '2021-01-01', 50, 5), sp('o2', '2022-01-01', 50, 5), sp('o3', '2022-06-01', 50, 5), sp('r1', '2026-06-01', 50, 0)], [1], opc).get(1)!
    cenario(
      'T03',
      'Ausência de prova recente não é ausência de questão; três provas não são solidez',
      'Só provas antigas (3); 2 provas datadas; 3 antigas + 1 recente',
      'inconclusiva nos três casos de pouca base; confiança baixa com uma recente só',
      `só antigas: ${a.estado} (${a.motivo}); 2 provas: ${poucas.estado}; 1 recente: ${uma.estado}, confiança ${uma.confianca}`,
      a.estado === 'inconclusiva' && a.deltaPP === null && poucas.estado === 'inconclusiva' && uma.confianca === 'baixa',
    )
  })

  it('T04 assunto que não existia no edital antigo não é zero histórico', () => {
    const { e, id } = planoDeTendencia()
    const m = e.materias.find((x) => x.id === id)!
    const nome = m.nome
    const versao = (n: number, rotulo: string, itens: string[]) => ({ id: `v${n}`, numero: n, rotulo, tipo: n === 1 ? ('edital' as const) : ('retificacao' as const), publicadoEm: n === 1 ? '2026-01-01' : '2026-12-01', aplicadoEm: n === 1 ? '2026-01-01T00:00:00Z' : '2026-12-01T00:00:00Z', fonte: 'colado', anteriorId: n === 1 ? null : 'v1', resumo: { adicionados: n === 1 ? 0 : 1, removidos: 0, alterados: 0, materiasNovas: 0, materiasRetiradas: 0 }, itens: itens.map((texto) => ({ materia: nome, texto })) })
    const base: EstadoApp = { ...e, central: { v: 1, eventos: [], ultimoN: 4, versoes: [versao(1, 'Edital', ['Alfa', 'Beta', 'Gama']), versao(2, 'Retificação', ['Alfa', 'Beta', 'Gama', 'Delta'])] } }
    const com = aplicarCriterioDasProvas(base, criterioEfetivo(undefined, base.provasAnteriores!, '', HOJE).criterio, HOJE)
    const a = assuntosDoEstado(com, HOJE).get(id)!.assuntos.find((x) => x.n === 4)!
    cenario('T04', 'Ausência no edital antigo não é zero', 'Quarto assunto (Delta) criado pela retificação de dezembro, sem questão nas 4 provas anteriores', 'marcado como novo e provisório, com parte maior que zero (não herda o zero de provas que não podiam cobrá-lo)', `novo ${a.novo}; provisório ${a.provisorio}; esperado ${f(a.incidencia.esperado)} questões; ${a.fraseTendencia ?? ''}`, !!a.novo && a.provisorio && (a.incidencia.esperado ?? 0) > 0)
  })

  it('T05 provas de totais diferentes pesam por taxa, não por contagem bruta', () => {
    const grande = sp('g', '2026-03-01', 200, 20)
    const pequena = sp('p', '2026-06-01', 10, 1)
    const serie = [sp('o1', '2021-01-01', 50, 5), sp('o2', '2022-01-01', 50, 5), grande, pequena]
    const x = calcularTendencias(serie, [1], { ...opc, recencia: false }).get(1)!
    cenario('T05', 'Normalizar por exposição comparável (total oficial)', 'Quatro provas com 10% de taxa em totais 50, 50, 200 e 10', 'taxa histórica de 10%, não a razão das contagens brutas', `histórica ${f(x.historica)}`, Math.abs(x.historica! - 0.1) < 1e-9)
  })

  it('T06 backtest temporal: treino só no passado, métrica de erro, amostra, janelas e condição de ativação', () => {
    const ano = (a: number) => `${a}-03-01`
    const SERIE = () => [
      prova('p1', ano(2018), 100, { 1: 14, 2: 2, 3: 20 }),
      prova('p2', ano(2019), 100, { 1: 12, 2: 3, 3: 20 }),
      prova('p3', ano(2020), 100, { 1: 10, 2: 5, 3: 20 }),
      prova('p4', ano(2021), 100, { 1: 8, 2: 7, 3: 20 }),
      prova('p5', ano(2022), 100, { 1: 6, 2: 9, 3: 20 }),
      prova('p6', ano(2023), 100, { 1: 4, 2: 11, 3: 20 }),
      prova('p7', ano(2024), 100, { 1: 2, 2: 13, 3: 20 }),
    ]
    const criterio = criterioComTendencia()
    const r1 = backtestTemporal(SERIE(), criterio, [1, 2, 3], HOJE)
    const mexida = SERIE()
    mexida[6] = prova('p7', ano(2024), 100, { 1: 40, 2: 0, 3: 0 })
    const r2 = backtestTemporal(mexida, criterio, [1, 2, 3], HOJE)
    const semUltima = (r: typeof r1) => r.detalhe.filter((d) => !d.rotulo.includes('p7'))
    const poucas = backtestTemporal(SERIE().slice(0, 5), criterio, [1, 2, 3], HOJE)
    cenario(
      'T06',
      'Backtest temporal sem vazamento, com métricas e condição de ativação',
      '7 provas anuais (A cai, B sobe); depois só a última prova é trocada; depois 5 provas',
      'o erro das provas anteriores à última não muda; 4 provas testadas; simples pior que recência; com 5 provas fica não calibrado e sem ajuste',
      `testes ${r1.testes}; calibrado ${r1.calibrado}; erro médio simples ${f(r1.mae.simples!, 4)}, recência ${f(r1.mae.recencia!, 4)}, tendência ${f(r1.mae.tendencia!, 4)}; melhor meia-vida ${r1.melhorMeiaVida} ano(s); validado ${r1.validado}; 5 provas: calibrado ${poucas.calibrado}, validado ${poucas.validado}`,
      JSON.stringify(semUltima(r1)) === JSON.stringify(semUltima(r2)) && r1.testes === 4 && r1.calibrado && r1.mae.simples! > r1.mae.recencia! && !poucas.calibrado && !poucas.validado,
    )
  })

  it('T07 poucas provas: a tendência não ajusta a previsão nem inventa queda', () => {
    const poucas = [prova('a', '2023-01-01', 50, { 1: 5, 2: 1 }), prova('b', '2024-01-01', 50, { 1: 4, 2: 2 }), prova('c', '2025-06-01', 50, { 1: 2, 2: 4 })]
    const { e } = planoDeTendencia(poucas)
    const t = tendenciaDoPlano(e, HOJE)
    cenario('T07', 'Backtest inconclusivo não autoriza o ajuste', '3 provas de anos diferentes (limiar para avaliar, não garantia)', 'ajuste de tendência não aplicado (o backtest não tem provas para validar o ajuste)', `ajuste aplicado ${t.ajusteAplicado}; base suficiente ${t.base.suficiente}`, t.ajusteAplicado === false)
  })
})

describe('cadeia: importação → incidência → previsão → ganho → ranking → Hoje', () => {
  const novas = (e: EstadoApp) => {
    let x = e
    const ids: string[] = []
    for (const [data, texto] of [['2026-11-01', 'Alfa (1)\nBeta (12)\nGama (10)'], ['2026-12-01', 'Alfa (0)\nBeta (13)\nGama (10)']] as const) {
      const previa = previaDaProva(x, { ...fichaVazia(), concurso: `TRT 4 ${data}`, cargo: 'Analista TI', banca: 'FCC', total: 50, data }, texto, 'colada')
      x = incorporarProva(x, provaDaPrevia(x, previa, {}, HOJE)!, { hoje: HOJE, agora: AGORA }).estado
      ids.push(provasDoEstado(x).at(-1)!.id)
    }
    return { e: x, ids }
  }

  it('T08 duas provas novas mudam a incidência, o ganho e o assunto sugerido; desativar volta ao estado de antes', () => {
    const { e: base, id } = planoDeTendencia()
    const antes = lerAssuntos(base, id)
    const { e: com, ids } = novas(base)
    const depois = lerAssuntos(com, id)
    const obs = analiseDaIncidencia(com, HOJE).assuntos.get(2)!.observada
    let off = com
    for (const pid of ids) off = ativarProva(off, pid, false, HOJE).estado
    const volta = lerAssuntos(off, id)
    cenario(
      'T08',
      'Cadeia completa e desativar/reimportar',
      'Base A↓/B↑ + duas provas novas em que Beta explode (12 e 13 de 50); depois as duas desativadas',
      'incidência observada de Beta = 5+5+1+12+13; ganho de Beta sobe e o de Alfa cai; ao desativar, ganho igual ao de antes',
      `observada Beta ${obs}; ganho Beta ${f(antes.beta.ganho)} → ${f(depois.beta.ganho)}; ganho Alfa ${f(antes.alfa.ganho)} → ${f(depois.alfa.ganho)}; desativadas: Beta ${f(volta.beta.ganho)}`,
      obs === 36 && depois.beta.ganho > antes.beta.ganho && depois.alfa.ganho < antes.alfa.ganho && Math.abs(volta.beta.ganho - antes.beta.ganho) < 1e-9 && provasDoEstado(com).length === 6,
    )
  })

  it('T09 importar a mesma prova de novo não duplica a incidência', () => {
    const { e: base } = planoDeTendencia()
    const f1 = { ...fichaVazia(), concurso: 'TRT 4 repetida', cargo: 'Analista TI', banca: 'FCC', total: 50, data: '2026-11-01' }
    const p1 = previaDaProva(base, f1, 'Alfa (1)\nBeta (12)\nGama (10)', 'colada')
    const um = incorporarProva(base, provaDaPrevia(base, p1, {}, HOJE)!, { hoje: HOJE, agora: AGORA }).estado
    const p2 = previaDaProva(um, f1, 'Alfa (1)\nBeta (12)\nGama (10)', 'colada')
    const dois = provaDaPrevia(um, p2, {}, HOJE)
    const depois = dois ? incorporarProva(um, dois, { hoje: HOJE, agora: AGORA }).estado : um
    const n1 = provasDoEstado(um).length
    const n2 = provasDoEstado(depois).length
    const o1 = analiseDaIncidencia(um, HOJE).assuntos.get(2)!.observada
    const o2 = analiseDaIncidencia(depois, HOJE).assuntos.get(2)!.observada
    cenario('T09', 'Importação idempotente', 'A mesma prova (mesma ficha e mesmo texto) incorporada duas vezes', 'a segunda não cria prova nova nem soma a incidência', `provas ${n1} → ${n2}; incidência de Beta ${o1} → ${o2}`, n2 === n1 && o2 === o1)
  })

  it('T10 especialidade diferente no cargo pesa menos que cargo igual', () => {
    const c = { ...criterioPadrao('FCC'), semelhanca: true, alvo: { banca: 'FCC', cargo: 'Analista Judiciário Área TI', orgao: '' } }
    const igual = pesoDaProva(prova('i', '2026-01-01', 50, {}, { cargo: 'Analista Judiciário Área TI' }), c, HOJE)
    const outra = pesoDaProva(prova('o', '2026-01-01', 50, {}, { cargo: 'Analista Judiciário Área Administrativa' }), c, HOJE)
    const nada = pesoDaProva(prova('n', '2026-01-01', 50, {}, { cargo: 'Médico' }), c, HOJE)
    cenario('T10', 'Considerar cargo e especialidade na semelhança', 'Alvo: Analista Judiciário Área TI; provas de mesmo cargo, de outra área e de outro cargo', 'peso igual > outra área > outro cargo', `igual ${f(igual.semelhanca)}; outra área ${f(outra.semelhanca)}; outro cargo ${f(nada.semelhanca)}`, igual.semelhanca > outra.semelhanca && outra.semelhanca > nada.semelhanca)
  })
})

describe('ranking com custo de intervenção e regra de pontuação por concurso', () => {
  it('T11 custo da intervenção igual: mudar a cota semanal não muda o retorno por hora', () => {
    const { e, id } = planoDeTendencia()
    const dobro = { ...e, parametros: { ...e.parametros, horasSemana: e.parametros.horasSemana.map((h) => h * 2) } }
    const a = lerAssuntos(e, id).beta
    const b = lerAssuntos(dobro, id).beta
    const pa = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE).get(id)!
    const pb = prioridadesDasMaterias(dobro, linhasDoGiro(dobro), HOJE).get(id)!
    cenario('T11', 'Alterar cota semanal não modifica o retorno com custo e dados iguais', 'Mesmas provas e registros; horas da semana dobradas', 'retorno do assunto e da matéria idênticos, e maiores que zero no assunto; a cota da matéria mudou de verdade', `assunto ${f(a.porHora, 5)} → ${f(b.porHora, 5)}; matéria ${f(pa.porHora, 5)} → ${f(pb.porHora, 5)}; cota ${f(pa.cotaDoCiclo, 2)} h → ${f(pb.cotaDoCiclo, 2)} h`, a.porHora > 0 && Math.abs(a.porHora - b.porHora) < 1e-12 && Math.abs(pa.porHora - pb.porHora) < 1e-12 && pb.cotaDoCiclo > pa.cotaDoCiclo)
  })

  it('T12 por concurso: o mesmo desempenho vale pontos diferentes sob regras de pontuação diferentes', () => {
    const e = comTrt4(comTrt8(planoDeConcursos()))
    const por = assuntosDoEstado(e, HOJE_C)
    const ganhos = [...por.values()].flatMap((d) => d.assuntos).filter((a) => a.ganho > 0)
    const semQuadro = assuntosDoEstado(planoDeConcursos(), HOJE_C)
    const g0 = [...semQuadro.values()].flatMap((d) => d.assuntos).reduce((s, a) => s + a.ganho, 0)
    const g1 = ganhos.reduce((s, a) => s + a.ganho, 0)
    cenario('T12', 'Regra de pontuação por concurso no ranking', 'TRT 8 (soma, errada anula certa, 90 questões) e TRT 4 (média por blocos, mínimo 6, 60 questões) × plano sem quadro', 'o ganho total muda ao entrar o quadro de cada concurso (as escalas deixam de ser a de um quadro só)', `ganho total sem quadros ${f(g0)}; com os dois quadros ${f(g1)}`, ganhos.length > 0 && Math.abs(g1 - g0) > 1e-6)
  })

  it('T13 retificação só do TRT 8: o TRT 4 fica intacto e a contagem do escopo aparece', () => {
    const e = planoDeConcursos()
    const m = e.materias.find((x) => x.id === 'port')!
    const r = { concurso: '', banca: '', data: '', materias: [{ nome: m.nome, bloco: '', itens: [{ texto: 'Tema fictício', nivel: 1, relev: null, incid: 0 }], questoes: null, peso: m.pesoBloco }] }
    const dif = compararEditais(e, r, { escopo: 'pontual', concursoAlvo: 'TRT 8' })
    const ap = aplicarRetificacao(e, r, { rotulo: 'R', fonte: 'x', escopo: 'pontual', concursoAlvo: 'TRT 8', hoje: HOJE_C, agora: AGORA })
    const imp = impactoDaAtualizacao(e, ap.estado, HOJE_C, 'TRT 8')
    const escopo = imp.linhas.find((l) => l.tipo === 'escopo')
    const trt4 = (x: EstadoApp) => x.editalItens.filter((i) => i.edital === 'Só TRT 4' || i.edital === '').length
    cenario(
      'T13',
      'Retificação pontual não altera o outro concurso; mostra o escopo',
      'Item novo de Português só para o TRT 8, plano com TRT 8 e TRT 4',
      'quadro do TRT 4 igual; itens do TRT 4 iguais; linha do escopo cita TRT 8 e TRT 4',
      `quadro TRT 4 igual ${JSON.stringify(ap.estado.quadros?.['TRT 4']) === JSON.stringify(e.quadros?.['TRT 4'])}; itens comuns+TRT 4 ${trt4(e)} → ${trt4(ap.estado)}; ${escopo?.motivo?.slice(0, 120) ?? 'sem linha'}`,
      dif.concursoAlvo === 'TRT 8' && JSON.stringify(ap.estado.quadros?.['TRT 4']) === JSON.stringify(e.quadros?.['TRT 4']) && /No escopo TRT 8: \d+ → \d+ itens\..*TRT 4: \d+ itens, sem mudança/.test(escopo?.motivo ?? ''),
    )
  })
})

// ============================================================ recuperação: retorno por hora do plano

function planoFraco(over: Partial<EstadoApp['parametros']> = {}) {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const nomes = ['Assunto Alfa', 'Assunto Beta', 'Assunto Gama', 'Assunto Delta']
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], causasErros: undefined, recuperacoes: undefined,
    parametros: { ...e0.parametros, ...over },
    editalItens: nomes.map((t, k) => item(k + 1, t, 6 - k)),
    equivalencias: Object.fromEntries(nomes.map((t, k) => [chaveTec(m.id, t), { n: k + 1, item: t, origem: 'manual' as const }])),
    log: nomes.map((t) => ({ id: t, data: '2026-12-01', materiaId: m.id, topico: t, resolvidas: 20, acertos: 8, obs: '' })),
  }
  return { e, id: m.id }
}

describe('retorno por hora do plano de recuperação (P0)', () => {
  it('R01 o tempo do plano inclui a reavaliação sem contá-la duas vezes, e o retorno usa esse tempo', () => {
    const { e } = planoFraco()
    const planos = planosDeRecuperacao(e, HOJE)
    expect(planos.length).toBeGreaterThan(0)
    const ok = planos.every((p) => {
      const soma = p.atividades.reduce((s, a) => s + a.minutos, 0)
      const reav = p.atividades.filter((a) => /inéditas|cronometrados/i.test(a.titulo))
      return p.minutos === soma && reav.length === 1 && p.minutosReavaliacao === reav[0].minutos && Math.abs(p.porHora - retornoPorHora(p.ganho, p.minutos / 60)) < 1e-12
    })
    const p = planos[0]
    cenario(
      'R01',
      'Tempo total do plano explícito, com reavaliação e análise de erros, sem dupla contagem',
      'Quatro assuntos com 40% de acerto em 20 questões, sem causa marcada (plano começa por diagnóstico)',
      'minutos = soma das atividades; exatamente uma atividade de reavaliação; retorno = ganho ÷ (minutos/60)',
      `${p.atividades.map((a) => `${a.titulo} ${a.minutos} min`).join(' + ')} = ${p.minutos} min (reavaliação ${p.minutosReavaliacao}); ganho ${f(p.ganho, 4)}; retorno do plano ${f(p.porHora, 5)}/h; oportunidade do assunto ${f(p.porHoraOportunidade, 5)}/h`,
      ok,
    )
  })

  it('R02 tempo maior com o mesmo ganho dá retorno menor, em números brutos', () => {
    const a = planoFraco({ minPorInedita: 1 })
    const b = planoFraco({ minPorInedita: 3 })
    const pa = planosDeRecuperacao(a.e, HOJE)[0]
    const pb = planosDeRecuperacao(b.e, HOJE)[0]
    cenario('R02', 'Tempo maior, ganho igual → retorno menor', 'Mesmo assunto com 1 e com 3 minutos por questão inédita', 'ganho igual; minutos maiores; retorno menor', `ganho ${f(pa.ganho, 5)} e ${f(pb.ganho, 5)}; ${pa.minutos} e ${pb.minutos} min; ${f(pa.porHora, 5)} e ${f(pb.porHora, 5)} por hora`, Math.abs(pa.ganho - pb.ganho) < 1e-12 && pb.minutos > pa.minutos && pb.porHora < pa.porHora)
  })

  it('R03 mudar a cota semanal não muda o retorno do plano', () => {
    const { e } = planoFraco()
    const dobro: EstadoApp = { ...e, parametros: { ...e.parametros, horasSemana: e.parametros.horasSemana.map((h) => h * 2) } }
    const a = planosDeRecuperacao(e, HOJE)[0]
    const b = planosDeRecuperacao(dobro, HOJE)[0]
    cenario('R03', 'Cota semanal não altera o retorno com custo e dados iguais', 'Horas da semana dobradas', 'retorno do plano e minutos idênticos', `${f(a.porHora, 6)} → ${f(b.porHora, 6)}; ${a.minutos} → ${b.minutos} min`, a.porHora === b.porHora && a.minutos === b.minutos)
  })

  it('R04 diagnóstico longo × plano curto × assunto sem ganho: nada de NaN, nem retorno de ganho zero', () => {
    const { e, id } = planoFraco()
    const sem = planosDeRecuperacao(e, HOJE)[0]
    const comCausa = marcarCausaEmLote(e, [{ materiaId: id, topico: 'Assunto Alfa' }], 'teoria', HOJE)
    const curto = planosDeRecuperacao(comCausa, HOJE).find((p) => p.n === 1)
    const todos = planosDeRecuperacao(e, HOJE)
    const finito = todos.every((p) => Number.isFinite(p.porHora) && Number.isFinite(p.porHoraOportunidade) && p.porHora >= 0)
    cenario('R04', 'Plano com diagnóstico longo, plano curto, zero', 'Sem causa marcada (diagnóstico) e, no caso 2, os erros do assunto marcados como falta de teoria', 'todos os retornos finitos e não negativos; o plano com causa é diferente (e mais curto) que o diagnóstico', `sem causa: ${sem.atividades.map((a) => a.titulo).join(' + ')} = ${sem.minutos} min; com causa: ${curto ? `${curto.atividades.map((a) => a.titulo).join(' + ')} = ${curto.minutos} min` : 'sem plano'}; finitos ${finito}`, finito && !!curto && curto.minutos < sem.minutos && retornoPorHora(0, 1) === 0 && retornoPorHora(1, 0) === 0)
  })

  it('R05 microjanelas: o plano se divide em sessões de 5, 10 e 15 min e a soma fecha o total', () => {
    const { e } = planoFraco()
    const p = planosDeRecuperacao(e, HOJE)[0]
    const partes: string[] = []
    for (const janela of [5, 10, 15]) {
      let feito = 0
      let n = 0
      while (n < 200) {
        const et = etapaDoPlano(p, janela, feito)
        if (!et) break
        feito += et.hoje
        n++
      }
      partes.push(`${janela} min: ${n} sessões, ${feito} min`)
    }
    const fecha = [5, 10, 15].every((j) => {
      let feito = 0
      for (let n = 0; n < 200; n++) {
        const et = etapaDoPlano(p, j, feito)
        if (!et) break
        feito += et.hoje
      }
      return feito === p.minutos
    })
    cenario('R05', 'Fracionar nos tempos livres de 5, 10 e 15 minutos e contabilizar o tempo restante real', `Plano de ${p.minutos} min`, 'a soma das sessões = minutos do plano, em qualquer janela', partes.join('; '), fecha)
  })

  it('R06 a frase do "Por que esta?" e a Matriz/Hoje usam o mesmo número do plano', () => {
    const { e } = planoFraco()
    const p = planosDeRecuperacao(e, HOJE)[0]
    const frase = frasesDoPlano(p).join(' ')
    cenario('R06', 'Mesmo cálculo em recuperação e recomendações', 'Primeiro plano da lista', 'a frase cita os minutos do plano, "já com a reavaliação" e o retorno por hora do plano', frase.slice(0, 200), frase.includes(`${p.minutos} min de plano`) && /já com a reavaliação/.test(frase))
  })
})

// ============================================================ recuperação sugerida no Hoje: adiar e recusar

describe('plano sugerido no Hoje: seguir, adiar, recusar', () => {
  it('H01 adiar esconde o plano até a data e ele volta sozinho; recusar não volta nem ao registrar questões', () => {
    const { e, id } = planoFraco()
    const plano = planosDeRecuperacao(e, HOJE).find((p) => p.n === 2)!
    const adiado = adiarRecuperacao(e, plano.chave, '2027-01-04')
    const pAd = planosDeRecuperacao(adiado, HOJE).find((p) => p.n === 2)!
    const depoisDaData = planosDeRecuperacao(adiado, '2027-01-04').find((p) => p.n === 2)!
    const recusado = recusarRecuperacao(e, plano.chave)
    const pRec = planosDeRecuperacao(recusado, HOJE).find((p) => p.n === 2)!
    const registro: EstadoApp = { ...recusado, log: [...recusado.log, { id: 'novo', data: HOJE, materiaId: id, topico: 'Assunto Beta', resolvidas: 5, acertos: 2, obs: '' }] }
    const naoRecomeca = iniciarRecuperacoesPorRegistro(recusado, registro, HOJE).recuperacoes === undefined
    const reaberto = planosDeRecuperacao(iniciarRecuperacao(recusado, plano, HOJE), HOJE).find((p) => p.n === 2)!
    cenario(
      'H01',
      'Sugerir no Hoje com adiar e recusar, sem duplicar nem recomeçar sozinho',
      'Plano elegível sem nenhum registro; adiado até 04/01; recusado; registro de questões depois de recusar; "Seguir" depois de recusar',
      'visível; adiado some e volta na data; recusado some e não recomeça ao registrar; Seguir reabre',
      `sugerido ${planoVisivelNoHoje(plano)}; adiado ${planoVisivelNoHoje(pAd)}; no dia 04/01 ${planoVisivelNoHoje(depoisDaData)}; recusado ${planoVisivelNoHoje(pRec)}; recomeça ao registrar ${!naoRecomeca}; após Seguir: seguindo ${!!reaberto.progresso}, recusado ${reaberto.recusado}`,
      planoVisivelNoHoje(plano) && !planoVisivelNoHoje(pAd) && planoVisivelNoHoje(depoisDaData) && !planoVisivelNoHoje(pRec) && naoRecomeca && !!reaberto.progresso && !reaberto.recusado,
    )
  })

  it('H02 seguir duas vezes não duplica; plano recusado não pede tempo na rotina até a prova', () => {
    const { e } = planoFraco()
    const plano = planosDeRecuperacao(e, HOJE).find((p) => p.n === 2)!
    const seguido = iniciarRecuperacao(iniciarRecuperacao(e, plano, HOJE), plano, HOJE)
    const comProva: EstadoApp = { ...e, provas: [{ id: 'p', nome: 'Prova', banca: 'FCC', data: '2027-02-15' }], parametros: { ...e.parametros, concurso: 'Prova' } }
    const tempo = (x: EstadoApp) => tempoAteProva(x, HOJE)?.demandas.filter((d) => d.tipo === 'recuperacao').length ?? 0
    const antes = tempo(comProva)
    const depois = tempo(recusarRecuperacao(comProva, plano.chave))
    cenario('H02', 'Evitar duplicar tarefas', 'Seguir duas vezes; recusar um plano com prova em 15/02', 'uma só entrada em recuperacoes; uma demanda de recuperação a menos depois de recusar', `entradas ${seguido.recuperacoes?.length}; demandas de recuperação ${antes} → ${depois}`, seguido.recuperacoes?.length === 1 && depois === antes - 1)
  })

  it('H03 reavaliação: o acerto bruto aparece separado do acerto em inéditas, e refeitas não contam como evidência nova', () => {
    const { e, id } = planoFraco()
    const plano = planosDeRecuperacao(e, HOJE).find((p) => p.n === 2)!
    const seguido = iniciarRecuperacao(e, plano, '2026-12-22')
    const comLog: EstadoApp = {
      ...seguido,
      log: [
        ...seguido.log,
        // 10 questões, 6 delas refeitas (todas acertadas) e 4 inéditas (nenhuma acertada): o bruto parece bom, o das inéditas não
        { id: 'x1', data: '2026-12-23', materiaId: id, topico: 'Assunto Beta', resolvidas: 10, acertos: 6, refeitas: 6, acertosRefeitas: 6, obs: '' },
      ],
    }
    const g = planosDeRecuperacao(comLog, HOJE).find((p) => p.n === 2)!.progresso!
    cenario('H03', 'Reavaliação por inéditas; distinguir bruto, repetidas e inéditas', '10 questões, 6 refeitas (6 acertos) e 4 inéditas (0 acertos)', 'bruto 6 de 10; refeitas 6; só as 4 inéditas contam para a reavaliação', `bruto ${g.acertosBrutos}/${g.brutas}; refeitas ${g.refeitas}; inéditas ${g.feitas} com acerto ${f(g.acerto, 2)} (vazio = ainda poucas para medir)`, g.brutas === 10 && g.acertosBrutos === 6 && g.refeitas === 6 && g.feitas === 4)
  })
})

// ============================================================ P1 textos

describe('P1: textos coerentes', () => {
  it('P01 Saúde e o tempo até a prova: com esforço desconhecido o texto não afirma que tudo cabe', () => {
    const { e } = planoFraco()
    const comProva: EstadoApp = { ...e, provas: [{ id: 'p', nome: 'Prova', banca: 'FCC', data: '2027-03-01' }], parametros: { ...e.parametros, concurso: 'Prova' } }
    const t = tempoAteProva(comProva, HOJE)
    const frase = t?.frases.join(' ') ?? ''
    const parcial = (t?.cobertura.assuntosDesconhecidos ?? 0) > 0 || (t?.cobertura.semEstimativa ?? 0) > 0
    cenario('P01', 'Saúde: "As pendências com tempo estimado cabem na rotina; o esforço total é desconhecido"', 'Plano com assuntos sem estimativa completa e prova em 01/03', 'se a leitura é parcial e cabe, a frase não diz "cobre o que está pendente"', frase.slice(0, 180), !parcial || !t?.cabe || (/esforço total é desconhecido/.test(frase) && !/cobre o que está pendente/.test(frase)))
  })
})
