import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { validar } from './log'
import {
  acertoPorPeriodo,
  efetividadeDasRevisoes,
  evolucaoDosErrosRecorrentes,
  evolucaoPorAssunto,
  evolucaoPorBanca,
  indicadoresDeEvolucao,
  ineditasERefeitas,
  janelasDe,
  retencao,
  tempoPorQuestao,
} from './indicadores'
import type { EstadoApp, LogQuestao, RevisaoAgendada, SessaoEstudo } from './tipos'

const HOJE = '2026-12-28'

function limpo(): EstadoApp {
  const e = estadoInicial()
  return { ...e, log: [], sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], editalItens: [], edital: {}, simulados: [], causasErros: undefined, recuperacoes: undefined, giro: { ...e.giro, inicio: HOJE, marcacoes: {}, errosMin: 0 } }
}
let n = 0
const linha = (materiaId: string, data: string, resolvidas: number, acertos: number, extra: Partial<LogQuestao> = {}): LogQuestao => ({ id: `l${n++}`, data, materiaId, topico: 'Tópico A', resolvidas, acertos, obs: '', ...extra })
const sessao = (materiaId: string, data: string, minutos: number, frente: SessaoEstudo['frente'] = 'nucleo'): SessaoEstudo => ({ id: `s${n++}`, data, materiaId, frente, minutos, topico: '', obs: '', origem: 'registro', giro: 0 })

describe('janelas', () => {
  it('período atual e anterior têm o mesmo tamanho e não se sobrepõem', () => {
    const { atual, anterior } = janelasDe(HOJE, 14)
    expect(atual).toEqual({ de: '2026-12-15', ate: '2026-12-28' })
    expect(anterior).toEqual({ de: '2026-12-01', ate: '2026-12-14' })
  })
})

describe('acerto por período', () => {
  const m = estadoInicial().materias[0].id
  it('sem questões não há variação e diz que não há dados', () => {
    const r = acertoPorPeriodo([], HOJE, 14)
    expect(r.comparacao.atual.valor).toBeNull()
    expect(r.comparacao.variacao).toBeNull()
    expect(r.comparacao.aviso).toMatch(/Sem dados/)
  })
  it('compara os dois períodos com o tamanho das amostras', () => {
    const log = [linha(m, '2026-12-05', 40, 20), linha(m, '2026-12-20', 40, 30)]
    const c = acertoPorPeriodo(log, HOJE, 14).comparacao
    expect(c.anterior).toEqual({ valor: 0.5, n: 40 })
    expect(c.atual).toEqual({ valor: 0.75, n: 40 })
    expect(c.variacao).toBeCloseTo(0.25)
    expect(c.aviso).toBeNull()
  })
  it('amostra pequena deixa a variação provisória', () => {
    const log = [linha(m, '2026-12-05', 5, 2), linha(m, '2026-12-20', 6, 6)]
    expect(acertoPorPeriodo(log, HOJE, 14).comparacao.aviso).toMatch(/provisória/)
  })
  it('avisa quando a mistura de refeitas mudou muito', () => {
    const log = [linha(m, '2026-12-05', 40, 30, { refeitas: 0, acertosRefeitas: 0 }), linha(m, '2026-12-20', 40, 36, { refeitas: 30, acertosRefeitas: 28 })]
    expect(acertoPorPeriodo(log, HOJE, 14).comparacao.aviso).toMatch(/refeitas/)
  })
  it('traz oito semanas, da mais antiga para a mais nova', () => {
    const s = acertoPorPeriodo([linha(m, HOJE, 10, 5)], HOJE, 14).semanas
    expect(s).toHaveLength(8)
    expect(s[7].resolvidas).toBe(10)
    expect(s[0].pct).toBeNull()
  })
})

describe('inéditas e refeitas', () => {
  const m = estadoInicial().materias[0].id
  it('registros antigos sem a informação não entram: nada é suposto', () => {
    const log = [linha(m, '2026-12-20', 30, 20)]
    const r = ineditasERefeitas(log, HOJE, 14)
    expect(r.semInformacao).toBe(true)
    expect(r.ineditas.atual.valor).toBeNull()
    expect(r.naoInformadas).toBe(30)
  })
  it('separa o acerto de cada tipo', () => {
    const log = [linha(m, '2026-12-20', 50, 38, { refeitas: 20, acertosRefeitas: 18 }), linha(m, '2026-12-21', 10, 5)]
    const r = ineditasERefeitas(log, HOJE, 14)
    expect(r.ineditas.atual).toEqual({ valor: 20 / 30, n: 30 })
    expect(r.refeitas.atual).toEqual({ valor: 0.9, n: 20 })
    expect(r.informadas).toBe(50)
    expect(r.naoInformadas).toBe(10)
  })
  it('0 refeitas conta como informado: todas inéditas', () => {
    const r = ineditasERefeitas([linha(m, '2026-12-20', 20, 10, { refeitas: 0, acertosRefeitas: 0 })], HOJE, 14)
    expect(r.ineditas.atual).toEqual({ valor: 0.5, n: 20 })
    expect(r.refeitas.atual.valor).toBeNull()
  })
})

describe('validação das refeitas', () => {
  const base = { data: HOJE, materiaId: 'm', topico: '', resolvidas: 20, acertos: 15, obs: '' }
  it('aceita sem informar e rejeita números impossíveis', () => {
    expect(validar(base)).toBeNull()
    expect(validar({ ...base, refeitas: 5, acertosRefeitas: 4 })).toBeNull()
    expect(validar({ ...base, refeitas: 25 })).toMatch(/Refeitas/)
    expect(validar({ ...base, refeitas: 5, acertosRefeitas: 6 })).toMatch(/refeitas/)
    expect(validar({ ...base, refeitas: 18, acertosRefeitas: 3 })).toMatch(/inéditas/) // 12 acertos em 2 inéditas
    expect(validar({ ...base, refeitas: 5.5 })).toMatch(/Refeitas/)
  })
})

describe('tempo por questão', () => {
  const m = estadoInicial().materias[0].id
  it('só usa dias com sessão de questões e questões na mesma matéria', () => {
    const e = { ...limpo(), log: [linha(m, '2026-12-20', 30, 20), linha(m, '2026-12-21', 30, 20)], sessoes: [sessao(m, '2026-12-20', 30), sessao(m, '2026-12-22', 60), sessao(m, '2026-12-21', 40, 'revisao')] }
    const r = tempoPorQuestao(e, HOJE, 14)
    expect(r.comparacao.atual).toEqual({ valor: 60, n: 30 }) // 30 min × 60 / 30 questões
    expect(r.semSessao).toBe(30)
  })
  it('sem sessões não há valor', () => {
    expect(tempoPorQuestao({ log: [linha(m, '2026-12-20', 30, 20)], sessoes: [] }, HOJE, 14).comparacao.atual.valor).toBeNull()
  })
})

describe('retenção', () => {
  it('conta só a volta depois de pausa e ignora o primeiro contato', () => {
    const e = limpo()
    const m = e.materias[0].id
    e.log = [linha(m, '2026-11-01', 20, 10), linha(m, '2026-12-20', 10, 8), linha(m, '2026-12-21', 10, 4)]
    const r = retencao(e, HOJE, 14)
    expect(r.depoisDaPausa.atual).toEqual({ valor: 0.8, n: 10 })
    expect(r.semPausa).toEqual({ valor: 0.4, n: 10 })
  })
})

describe('efetividade das revisões', () => {
  it('compara o acerto antes e depois, só com amostra dos dois lados', () => {
    const e = limpo()
    const m = e.materias[0].id
    const rev = (id: string, topico: string): RevisaoAgendada => ({ id, materiaId: m, topico, estudadoEm: '2026-12-01', data: '2026-12-10', intervalo: 9, status: 'feita', resolvidaEm: '2026-12-15' })
    e.agendadas = [rev('a', 'Tópico A'), rev('b', 'Outro tópico')]
    e.log = [linha(m, '2026-12-05', 10, 5), linha(m, '2026-12-20', 10, 9), linha(m, '2026-12-05', 2, 0, { topico: 'Outro tópico' })]
    const r = efetividadeDasRevisoes(e, HOJE, 14)
    expect(r.feitas).toBe(2)
    expect(r.avaliadas).toBe(1)
    expect(r.ganho).toBeCloseTo(0.4)
    expect(r.provisorio).toBe(true)
  })
})

describe('erros recorrentes e assuntos', () => {
  it('separa persistentes, superados e novos', () => {
    const e = limpo()
    const m = e.materias[0].id
    e.log = [
      linha(m, '2026-12-05', 10, 5, { topico: 'Persiste' }),
      linha(m, '2026-12-20', 10, 5, { topico: 'Persiste' }),
      linha(m, '2026-12-05', 10, 5, { topico: 'Superado' }),
      linha(m, '2026-12-20', 10, 9, { topico: 'Superado' }),
      linha(m, '2026-12-20', 10, 4, { topico: 'Novo' }),
    ]
    const r = evolucaoDosErrosRecorrentes(e, HOJE, 14)
    expect(r.persistem.map((x) => x.nome)).toEqual(['Persiste'])
    expect(r.superados.map((x) => x.nome)).toEqual(['Superado'])
    expect(r.novos.map((x) => x.nome)).toEqual(['Novo'])
  })
  it('evolução por assunto exige amostra mínima nos dois períodos', () => {
    const e = limpo()
    const m = e.materias[0].id
    e.log = [
      linha(m, '2026-12-05', 10, 5, { topico: 'Sobe' }),
      linha(m, '2026-12-20', 10, 8, { topico: 'Sobe' }),
      linha(m, '2026-12-05', 10, 8, { topico: 'Desce' }),
      linha(m, '2026-12-20', 10, 5, { topico: 'Desce' }),
      linha(m, '2026-12-05', 2, 1, { topico: 'Pequeno' }),
      linha(m, '2026-12-20', 10, 9, { topico: 'Pequeno' }),
    ]
    const r = evolucaoPorAssunto(e, HOJE, 14)
    expect(r.melhoraram.map((a) => a.nome)).toEqual(['Sobe'])
    expect(r.pioraram.map((a) => a.nome)).toEqual(['Desce'])
    expect(r.comparaveis).toBe(2)
    expect(r.semAmostra).toBe(1)
  })
})

describe('banca e conjunto', () => {
  it('evolui por banca só com simulados que têm banca', () => {
    const linhas = (certas: number) => [{ materiaId: 'm', peso: 1, questoes: 100, certas }]
    const r = evolucaoPorBanca([
      { id: '1', data: '2026-11-01', nome: 'A', banca: 'FCC', tempoMin: 0, linhas: linhas(60) },
      { id: '2', data: '2026-12-01', nome: 'B', banca: 'FCC', tempoMin: 0, linhas: linhas(70) },
      { id: '3', data: '2026-12-02', nome: 'C', banca: '', tempoMin: 0, linhas: linhas(90) },
    ])
    expect(r).toHaveLength(1)
    expect(r[0].variacao).toBeCloseTo(0.1)
  })
  it('estado vazio não quebra e tudo é "sem dados"', () => {
    const i = indicadoresDeEvolucao(limpo(), HOJE, 30)
    expect(i.acerto.comparacao.atual.valor).toBeNull()
    expect(i.inRef.semInformacao).toBe(true)
    expect(i.pontos.semDados).toBe(true)
    expect(i.cobertura.comQuestoesAgora).toBe(0)
    expect(i.bancas).toEqual([])
  })
  it('estado cheio calcula tudo sem erro', () => {
    const e = estadoInicial()
    expect(() => indicadoresDeEvolucao(e, HOJE, 30)).not.toThrow()
  })
})
