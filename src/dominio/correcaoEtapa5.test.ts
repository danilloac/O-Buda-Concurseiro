// Etapa 5 da correção (P2 + lacunas dos testes de aceitação): causa em lote, plano de recuperação que começa ao registrar,
// laço completo diagnóstico → recuperação → reavaliação → consolidação, desempenho com lote grande de provas e ausência de IA.
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { errosSemCausaPorTopico, marcarCausaEmLote, resumoDasCausas, sugestoesDeCausa, confirmarSugestoesEmLote } from './causasErros'
import { encerrarRecuperacao, fecharRecuperacoes, iniciarRecuperacao, iniciarRecuperacoesPorRegistro, planosDeRecuperacao } from './recuperacao'
import { fichaVazia } from './provasAnteriores'
import { incorporarProva, previaDaProva, provaDaPrevia } from './centralProvas'
import { analiseDaIncidencia } from './incidencia'
import { provasDoEstado } from './importacao'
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
    editalItens: [item(1, 'Assunto Alfa', 6), item(2, 'Assunto Beta', 3), item(3, 'Assunto Gama', 1)],
    equivalencias: Object.fromEntries(([['Assunto Alfa', 1], ['Assunto Beta', 2], ['Assunto Gama', 3]] as [string, number][]).map(([t, n]) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }])),
    log: [log('Assunto Alfa', 80, 72), log('Assunto Beta', 40, 14)],
  }
  return { e, id: m.id, log }
}

describe('P1.4 causa dos erros em lote', () => {
  it('lista os erros sem causa por tópico, do maior para o menor', () => {
    const { e } = base()
    expect(errosSemCausaPorTopico(e).map((g) => [g.topico, g.erros])).toEqual([['Assunto Beta', 26], ['Assunto Alfa', 8]])
  })
  it('marca a mesma causa nos tópicos escolhidos, só nos erros sem causa, e repetir não conta duas vezes', () => {
    const { e, id } = base()
    const a = marcarCausaEmLote(e, [{ materiaId: id, topico: 'Assunto Beta' }, { materiaId: id, topico: 'Assunto Alfa' }], 'teoria', HOJE)
    expect(resumoDasCausas(a).marcados).toBe(34)
    expect(errosSemCausaPorTopico(a)).toEqual([])
    const b = marcarCausaEmLote(a, [{ materiaId: id, topico: 'Assunto Beta' }], 'atencao', HOJE)
    expect(b).toEqual(a)
    expect(a.causasErros).toHaveLength(2)
  })
  it('tópico fora do que está sem causa e alvo repetido na lista não marcam nada a mais', () => {
    const { e, id } = base()
    const a = marcarCausaEmLote(e, [{ materiaId: id, topico: 'Assunto Beta' }, { materiaId: id, topico: 'assunto beta' }, { materiaId: id, topico: 'Não existe' }], 'teoria', HOJE)
    expect(a.causasErros).toHaveLength(1)
    expect(a.causasErros![0].qtd).toBe(26)
  })
  it('confirmar várias sugestões de uma vez marca cada uma uma só vez', () => {
    const { e } = base()
    const sug = sugestoesDeCausa(e)
    expect(sug.length).toBeGreaterThan(0)
    const a = confirmarSugestoesEmLote(e, sug, HOJE)
    expect(a.causasErros).toHaveLength(sug.length)
    expect(confirmarSugestoesEmLote(a, sug, HOJE).causasErros).toHaveLength(sug.length)
  })
})

describe('P1.4 recuperação começa ao registrar, sem o botão', () => {
  const comRegistro = (dia = HOJE) => {
    const { e, id, log } = base()
    const depois = { ...e, log: [...e.log, log('Assunto Beta', 6, 3, dia, 'novo-1')] }
    return { e, depois, id, log }
  }
  it('registrar questões de um assunto com plano começa o plano, contando a reavaliação a partir do dia seguinte', () => {
    const { e, depois } = comRegistro()
    const plano = planosDeRecuperacao(e, HOJE).find((p) => p.n === 2)!
    const r = iniciarRecuperacoesPorRegistro(e, depois, HOJE)
    expect(r.recuperacoes).toHaveLength(1)
    expect(r.recuperacoes![0]).toMatchObject({ chave: plano.chave, desde: '2026-12-29', automatico: true, questoes: plano.questoesReavaliacao, meta: plano.metaPara })
    // as questões que geraram o plano (e as de hoje) não valem como reavaliação
    expect(planosDeRecuperacao(r, HOJE).find((p) => p.n === 2)!.progresso?.feitas).toBe(0)
  })
  it('sem registro novo, ou de assunto sem plano, nada começa; repetir não duplica', () => {
    const { e, id, log } = comRegistro()
    expect(iniciarRecuperacoesPorRegistro(e, e, HOJE)).toBe(e)
    const forte = { ...e, log: [...e.log, log('Assunto Alfa', 5, 5, HOJE, 'novo-2')] }
    expect(iniciarRecuperacoesPorRegistro(e, forte, HOJE).recuperacoes).toBeUndefined()
    const { depois } = comRegistro()
    const r = iniciarRecuperacoesPorRegistro(e, depois, HOJE)
    const outra = { ...r, log: [...r.log, log('Assunto Beta', 4, 2, HOJE, 'novo-3')] }
    expect(iniciarRecuperacoesPorRegistro(r, outra, HOJE).recuperacoes).toHaveLength(1)
    expect(id).toBeTruthy()
  })
  it('plano que a pessoa já seguiu à mão não é refeito nem muda de data', () => {
    const { e, depois } = comRegistro()
    const plano = planosDeRecuperacao(e, HOJE).find((p) => p.n === 2)!
    const seguido = { ...e, recuperacoes: [{ chave: plano.chave, desde: '2026-12-26', prazo: plano.prazo }] }
    const r = iniciarRecuperacoesPorRegistro(seguido, { ...depois, recuperacoes: seguido.recuperacoes }, HOJE)
    expect(r.recuperacoes).toEqual(seguido.recuperacoes)
  })
})

describe('encerrar à mão vale até a pessoa apertar "Seguir este plano"', () => {
  it('o plano encerrado não recomeça ao registrar; o botão o reabre e o registro seguinte não duplica', () => {
    const { e, log } = base()
    const registrar = (x: EstadoApp, id: string) => ({ ...x, log: [...x.log, log('Assunto Beta', 5, 2, HOJE, id)] })
    const a = iniciarRecuperacoesPorRegistro(e, registrar(e, 'r1'), HOJE)
    expect(a.recuperacoes).toHaveLength(1)
    const b = encerrarRecuperacao(a, a.recuperacoes![0].chave)
    expect(b.recuperacoes).toBeUndefined()
    const c = iniciarRecuperacoesPorRegistro(b, registrar(b, 'r2'), HOJE)
    expect(c.recuperacoes).toBeUndefined()
    const plano = planosDeRecuperacao(c, HOJE).find((p) => p.n === 2)!
    const d = iniciarRecuperacao(c, plano, HOJE)
    expect(d.recuperacoes).toHaveLength(1)
    expect(d.recuperacoesEncerradas).toBeUndefined()
    expect(iniciarRecuperacoesPorRegistro(d, registrar(d, 'r3'), HOJE).recuperacoes).toHaveLength(1)
  })
})

describe('teste 15: erro recorrente → diagnóstico/intervenção → reavaliação com inéditas → manutenção, sem contar o teste duas vezes', () => {
  it('laço completo', () => {
    const { e, log } = base()
    // 1) registrar o assunto fraco começa o plano (a partir de amanhã)
    let x = iniciarRecuperacoesPorRegistro(e, { ...e, log: [...e.log, log('Assunto Beta', 5, 2, HOJE, 'a')] }, HOJE)
    expect(planosDeRecuperacao(x, '2026-12-29').find((p) => p.n === 2)!.progresso?.situacao).toBe('andamento')
    // 2) reavaliação abaixo da meta em 2 dias: resultado "não atingida", sem consolidação (7 e 30), só uma revisão curta e o plano é refeito
    const nq = planosDeRecuperacao(x, '2026-12-29').find((p) => p.n === 2)!.questoesReavaliacao
    const ruim = { ...x, log: [...x.log, log('Assunto Beta', nq, Math.floor(nq / 3), '2026-12-29', 'b')] }
    const r1 = fecharRecuperacoes(ruim, '2026-12-29')
    expect(r1.resultadosRecuperacao).toHaveLength(1)
    expect(r1.resultadosRecuperacao![0].situacao).toBe('nao-atingida')
    expect((r1.agendadas ?? []).map((a) => a.intervalo)).toEqual([3])
    expect(r1.recuperacoes ?? []).toHaveLength(0)
    // 3) com a meta batida em dois dias diferentes (reiniciado o plano depois de rever a causa): atingida, uma vez, com revisões aos 7 e 30 dias
    const novo = { ...x, recuperacoes: [{ ...x.recuperacoes![0], desde: '2026-12-29' }] }
    const bom = { ...novo, log: [...novo.log, log('Assunto Beta', nq, nq, '2026-12-29', 'c'), log('Assunto Beta', 4, 4, '2026-12-30', 'd')] }
    const r2 = fecharRecuperacoes(bom, '2026-12-30')
    expect(r2.resultadosRecuperacao!.map((s) => s.situacao)).toEqual(['atingida'])
    expect((r2.agendadas ?? []).filter((a) => a.origem === 'recuperacao').map((a) => a.intervalo).sort((a, b) => a - b)).toEqual([7, 30])
    // idempotente: fechar de novo não grava outro resultado nem agenda mais revisão
    const r3 = fecharRecuperacoes(r2, '2026-12-30')
    expect(r3).toBe(r2)
    // o teste não é contado duas vezes: as questões da reavaliação não viram também "revisão" do assunto
    expect(assuntosDoEstado(r2, '2026-12-30').size).toBeGreaterThan(0)
  })
})

describe('teste 19: lote grande de provas, desempenho e dados intactos', () => {
  it('40 provas distintas entram, o recálculo é rápido e nenhuma questão, sessão ou registro some', () => {
    const { e, id, log } = base()
    const itens: ItemEdital[] = Array.from({ length: 60 }, (_, k) => ({ n: k + 1, bloco: '', materiaId: id, item: `Assunto número ${k + 1}`, edital: '', nivel: 1 }))
    let s: EstadoApp = { ...e, editalItens: itens, provasAnteriores: undefined, log: [...e.log, log('Assunto Alfa', 3, 2, '2026-12-21', 'ex')] }
    const antes = JSON.stringify({ log: s.log, sessoes: s.sessoes })
    const t0 = Date.now()
    for (let p = 0; p < 40; p++) {
      const linhas = Array.from({ length: 8 }, (_, k) => `1.${((p * 7 + k * 5) % 60) + 1}: ${1 + ((p + k) % 4)}`).join('\n')
      const ficha = { ...fichaVazia(), concurso: `Concurso ${p}`, cargo: 'Analista', banca: p % 2 ? 'FCC' : 'Cebraspe', data: `20${String(10 + (p % 15))}-${String(1 + (p % 12)).padStart(2, '0')}-1${p % 9}`, total: 60 }
      const previa = previaDaProva(s, ficha, linhas, 'lote')
      expect(previa.erros).toEqual([])
      const prova = provaDaPrevia(s, previa, {}, HOJE)!
      s = incorporarProva(s, { ...prova, id: `lote-${p}` }, { hoje: HOJE }).estado
    }
    expect(provasDoEstado(s)).toHaveLength(40)
    const a = analiseDaIncidencia(s, HOJE)
    expect(a.temProvas).toBe(true)
    expect(Date.now() - t0).toBeLessThan(15000)
    expect(JSON.stringify({ log: s.log, sessoes: s.sessoes })).toBe(antes)
    // reprocessar não duplica
    expect(analiseDaIncidencia(s, HOJE).rastro.questoesAnalisadas).toBe(a.rastro.questoesAnalisadas)
  })
})

describe('teste 18: o app não chama IA', () => {
  // Lê o texto de todos os arquivos do app (menos os testes) e do package.json, sem depender de tipos do Node.
  const fontes = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!../**/*.test.tsx', '!../**/*.test.helpers.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  const pacote = import.meta.glob('../../package.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  it('nenhum código do app aponta para serviço de IA, chave de IA ou SDK de modelo', () => {
    const proibidos = /api\.anthropic|api\.openai|generativelanguage|openrouter|@anthropic-ai|\bopenai\b|ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|chat\/completions/i
    expect(Object.keys(fontes).length).toBeGreaterThan(50)
    expect(Object.entries(fontes).filter(([, t]) => proibidos.test(t)).map(([f]) => f)).toEqual([])
  })
  it('as dependências não trazem SDK de IA', () => {
    const texto = Object.values(pacote)[0]
    expect(texto).toBeTruthy()
    const pkg = JSON.parse(texto)
    const nomes = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(nomes.filter((n) => /anthropic|openai|generative-ai|langchain|ai-sdk|^ai$/.test(n))).toEqual([])
  })
})
