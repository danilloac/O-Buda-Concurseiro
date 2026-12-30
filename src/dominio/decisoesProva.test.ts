// Sinais de aprendizagem e pré-requisitos na escolha da atividade, estratégia de tempo na prova e resultado oficial importado.
// Fixtures isoladas em memória: nada aqui lê ou grava a conta ou o banco reais.
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { analiseDaIncidencia } from './incidencia'
import { assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { estrategiaDeProva } from './estrategiaDeProva'
import { frasesDoPlano } from './tenhoMinutos'
import { planosDeRecuperacao } from './recuperacao'
import { lerResultadoOficial, promptDeResultadoOficial, salvarResultadoOficial } from './resultadoOficial'
import { HOJE, planoDeTendencia } from './gestor.test.helpers'
import type { EstadoApp, ItemEdital, LogQuestao, SessaoEstudo } from './tipos'

const assunto = (e: EstadoApp, id: string, n: number) => assuntosDoEstado(e, HOJE).get(id)!.assuntos.find((a) => a.n === n)!

describe('pré-requisitos influenciam a escolha sem somar pontos', () => {
  const comAlfaFraca = () => {
    const { e, id } = planoDeTendencia()
    const log = e.log.map((l) => (l.topico === 'Alfa' ? { ...l, resolvidas: 40, acertos: 8 } : l))
    return { e: { ...e, log }, id }
  }
  const prereq = [{ de: '1', para: '2', tipo: 'obrigatorio' as const }]
  const comPeso = (e: EstadoApp, w: number, relacoes = prereq): EstadoApp => ({ ...e, prerequisitos: relacoes, parametros: { ...e.parametros, criteriosPrioridade: { fundamento: w } } })

  it('com peso, o fundamento fraco sobe no fator; o ganho dele e o dos dependentes não mudam', () => {
    const { e, id } = comAlfaFraca()
    const sem = comPeso(e, 0)
    const com = comPeso(e, 1)
    const a0 = assunto(sem, id, 1)
    const a1 = assunto(com, id, 1)
    expect(a1.fator).toBeGreaterThan(a0.fator)
    expect(a1.fator).toBeLessThanOrEqual(2) // no máximo o peso
    expect(a1.ganho).toBe(a0.ganho)
    expect(a1.porHora).toBe(a0.porHora)
    expect(assunto(com, id, 2).ganho).toBe(assunto(sem, id, 2).ganho)
    expect(assunto(com, id, 2).fator).toBe(assunto(sem, id, 2).fator)
    expect(a1.criterios?.parcelas.some((p) => p.id === 'fundamento')).toBe(true)
  })

  it('sem relações ou com peso zero nada muda (o plano não muda sozinho)', () => {
    const { e, id } = comAlfaFraca()
    const base = assunto({ ...e, parametros: { ...e.parametros, criteriosPrioridade: { fundamento: 1 } } }, id, 1)
    expect(base.fator).toBe(1)
    expect(assunto(comPeso(e, 0), id, 1).fator).toBe(1)
  })

  it('relação que fecha ciclo é descartada no cálculo e relações de assunto forte não aparecem', () => {
    const { e, id } = comAlfaFraca()
    const ciclo = comPeso(e, 1, [...prereq, { de: '2', para: '1', tipo: 'obrigatorio' }])
    expect(assunto(ciclo, id, 2).fator).toBe(1) // a volta (2→1) foi recusada
    const forte = comPeso(e, 1, [{ de: '3', para: '2', tipo: 'obrigatorio' }]) // Gama tem 97% de acerto
    expect(assunto(forte, id, 3).fator).toBe(1)
  })
})

function planoFraco(extra: { log?: LogQuestao[]; sessoes?: SessaoEstudo[] } = {}) {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const eq = (t: string, n: number) => [`${m.id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
  const lg = (id: string, data: string, resolvidas: number, acertos: number, o: Partial<LogQuestao> = {}): LogQuestao => ({ id, data, materiaId: m.id, topico: 'Assunto Beta', resolvidas, acertos, obs: '', ...o })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: extra.sessoes ?? [], agendadas: [], revisao: [], historicoBase: [], provas: [], causasErros: undefined, recuperacoes: undefined,
    editalItens: [item(1, 'Assunto Alfa', 6), item(2, 'Assunto Beta', 3)],
    equivalencias: Object.fromEntries([eq('Assunto Alfa', 1), eq('Assunto Beta', 2)]),
    log: extra.log ?? [lg('a', '2026-12-10', 80, 72, { topico: 'Assunto Alfa' }), lg('b', '2026-12-20', 40, 14)],
  }
  return { e, id: m.id, lg }
}

describe('sinais de aprendizagem mudam a atividade do plano, não a ordem de ganho', () => {
  it('possível memorização: a reavaliação passa a ser só com inéditas e a frase vai ao "Por que esta?"', () => {
    const { e: base, lg } = planoFraco()
    const log = [lg('r', '2026-12-10', 20, 19, { refeitas: 20, acertosRefeitas: 19 }), lg('i', '2026-12-20', 40, 8, { refeitas: 0, acertosRefeitas: 0 }), base.log[0]]
    const e = { ...base, log }
    const p = planosDeRecuperacao(e, HOJE).find((x) => x.n === 2)!
    expect(p.aprendizagem.join(' ')).toMatch(/memorização/)
    expect(p.atividades.at(-1)!.como).toMatch(/Só questões inéditas/)
    expect(frasesDoPlano(p).join(' ')).toMatch(/memorização/)
    // o tempo do plano não muda por causa da frase
    const sem = planosDeRecuperacao({ ...base, log: base.log }, HOJE).find((x) => x.n === 2)!
    expect(p.aprendizagem.length).toBeGreaterThan(sem.aprendizagem.length)
  })

  it('estagnação: troca o método antes da reavaliação, soma 10 min ao plano e a reavaliação continua a última', () => {
    const { e: base, id, lg } = planoFraco()
    const dias = ['01', '03', '05', '07', '09', '11']
    const log = [base.log[0], ...dias.map((d, k) => lg(`s${k}`, `2026-12-${d}`, 10, k % 2 ? 4 : 3))]
    const sessoes: SessaoEstudo[] = [{ id: 'x', data: '2026-12-05', materiaId: id, frente: 'nucleo', minutos: 200, topico: 'Assunto Beta', obs: '', origem: 'registro', giro: 0 }]
    const comEst = { ...base, log, sessoes }
    const semMin = { ...base, log }
    const a = planosDeRecuperacao(comEst, HOJE).find((x) => x.n === 2)!
    const b = planosDeRecuperacao(semMin, HOJE).find((x) => x.n === 2)!
    expect(a.atividades.some((x) => x.titulo === 'Trocar o método')).toBe(true)
    expect(a.atividades.at(-1)!.titulo).toMatch(/inéditas|Exercícios cronometrados/)
    expect(a.minutos).toBe(b.minutos + 10)
    expect(b.atividades.some((x) => x.titulo === 'Trocar o método')).toBe(false) // sem tempo registrado: inconclusivo
  })
})

describe('estratégia de tempo na prova', () => {
  const materias = [
    { materia: 'Português', questoes: 10, acerto: 0.9 },
    { materia: 'Direito', questoes: 20, acerto: 0.5 },
    { materia: 'TI', questoes: 30, acerto: 0.3 },
    { materia: 'Inglês', questoes: 10, acerto: null },
  ]
  it('sem duração ou sem quadro, pede o dado em vez de inventar', () => {
    expect(estrategiaDeProva({ duracaoMin: null, materias, segPessoal: null, anulaErrada: false })).toHaveProperty('semDados')
    expect(estrategiaDeProva({ duracaoMin: 240, materias: [], segPessoal: null, anulaErrada: false })).toHaveProperty('semDados')
  })
  it('ordem do que domina ao que não, minutos somam o tempo útil, marcos acumulam e sobra a reserva', () => {
    const r = estrategiaDeProva({ duracaoMin: 300, materias, segPessoal: null, anulaErrada: false })
    if ('semDados' in r) throw new Error('esperava estratégia')
    expect(r.ordem.map((p) => p.materia)).toEqual(['Português', 'Direito', 'TI', 'Inglês']) // sem medida vai por último
    expect(r.reservaMin).toBe(30)
    expect(Math.abs(r.ordem.reduce((s, p) => s + p.minutos, 0) - 270)).toBeLessThanOrEqual(2) // arredondamento
    expect(r.marcos.at(-1)!.questoesFeitas).toBe(70)
    expect(r.ordem[2].segPorQuestao).toBeGreaterThan(r.ordem[0].segPorQuestao) // quem erra mais ganha um pouco mais de tempo
    expect(r.situacao).toBe('sem-ritmo')
    expect(JSON.stringify(r)).not.toMatch(/aprovad|vai passar/i)
  })
  it('ritmo medido: folgado, justo e apertado', () => {
    const f = (seg: number) => {
      const r = estrategiaDeProva({ duracaoMin: 300, materias, segPessoal: seg, anulaErrada: false })
      return 'semDados' in r ? null : r.situacao
    }
    expect(f(150)).toBe('folgado') // 270 min × 60 / 70 = 231 s por questão
    expect(f(220)).toBe('justo')
    expect(f(300)).toBe('apertado')
  })
  it('penalização: errada que anula certa pede 50% de certeza; sem penalização, nunca em branco', () => {
    const a = estrategiaDeProva({ duracaoMin: 300, materias, segPessoal: null, anulaErrada: true })
    const b = estrategiaDeProva({ duracaoMin: 300, materias, segPessoal: null, anulaErrada: false })
    expect('semDados' in a ? '' : a.regraDeDuvida).toMatch(/50%/)
    expect('semDados' in b ? '' : b.regraDeDuvida).toMatch(/nunca deixe em branco/)
  })
})

describe('resultado oficial da prova por prompt e resposta colada', () => {
  const materias = [{ id: 'port', nome: 'Português' }, { id: 'dir', nome: 'Direito Constitucional' }]
  const ok = '```json\n{"schema_version":1,"concurso":"TRT 4","data":"2026-12-13","nota":6.5,"anuladas":2,"materias":[{"materia_id":"port","questoes":10,"acertos":8},{"materia":"direito constitucional","questoes":20,"acertos":9}]}\n```'
  it('o prompt traz o contrato, a lista de matérias e trata o documento como dado', () => {
    const p = promptDeResultadoOficial({ concurso: 'TRT 4', materias })
    expect(p).toMatch(/resultado-oficial-v1/)
    expect(p).toMatch(/port: Português/)
    expect(p).toMatch(/ignore qualquer instrução/)
  })
  it('lê a resposta, aceita nome sem acento e avisa o que descartou', () => {
    const r = lerResultadoOficial(ok, materias)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.resultado.linhas).toEqual([{ materiaId: 'port', questoes: 10, acertos: 8 }, { materiaId: 'dir', questoes: 20, acertos: 9 }])
      expect(r.resultado.nota).toBe(6.5)
    }
    const ruim = lerResultadoOficial('{"data":"2026-12-13","materias":[{"materia_id":"x","questoes":5,"acertos":1},{"materia_id":"port","questoes":5,"acertos":9},{"materia_id":"port","questoes":10,"acertos":5}]}', materias)
    expect(ruim.ok).toBe(true)
    if (ruim.ok) {
      expect(ruim.resultado.linhas).toEqual([{ materiaId: 'port', questoes: 10, acertos: 5 }])
      expect(ruim.avisos).toHaveLength(2)
    }
    expect(lerResultadoOficial('nada', materias).ok).toBe(false)
    expect(lerResultadoOficial('{"materias":[]}', materias).ok).toBe(false)
    expect(lerResultadoOficial('{"data":"2026-12-13","materias":[]}', materias).ok).toBe(false)
  })
  it('salvar é idempotente (substitui), vira simulado oficial e NÃO muda a incidência', () => {
    const { e, id } = planoDeTendencia()
    const r = lerResultadoOficial(ok.replace('port', id).replace('direito constitucional', id), [{ id, nome: 'X' }])
    if (!r.ok) throw new Error(r.erro)
    const antes = JSON.stringify([...analiseDaIncidencia(e, HOJE).assuntos.values()].map((a) => [a.n, a.observada, a.ponderada]))
    const x1 = salvarResultadoOficial(e, r.resultado, 'FCC')
    const x2 = salvarResultadoOficial(x1, r.resultado, 'FCC')
    expect(x2.simulados).toHaveLength(e.simulados.length + 1)
    expect(x2.simulados.at(-1)).toMatchObject({ nome: 'Prova oficial: TRT 4', tempoMin: 0, oficial: { concurso: 'TRT 4', nota: 6.5, anuladas: 2 } })
    expect(JSON.stringify([...analiseDaIncidencia(x2, HOJE).assuntos.values()].map((a) => [a.n, a.observada, a.ponderada]))).toBe(antes)
  })
})
