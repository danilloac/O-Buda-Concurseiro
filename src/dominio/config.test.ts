import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import {
  alterarLembrete,
  alterarMateria,
  alterarParametros,
  idDoNome,
  novaMateria,
  novoLembrete,
  removerLembrete,
  removerProva,
  salvarProva,
  novoConcurso,
  validarDivisao,
} from './config'
import { metasDoGiro, resumoDoGiro } from './giro'

describe('Configuração', () => {
  it('mais horas na semana aumentam as metas em minutos', () => {
    const antes = metasDoGiro(estadoInicial()).get('dev-sistemas')!.ideal
    const e = alterarParametros(estadoInicial(), { horasSemana: [3, 3, 3, 3, 3, 3, 0] })
    expect(metasDoGiro(e).get('dev-sistemas')!.ideal).toBeGreaterThan(antes)
    const manual = alterarParametros(estadoInicial(), { tempoGiroManual: 1800 })
    expect(metasDoGiro(manual).get('dev-sistemas')!.ideal).toBe(190)
  })

  it('tirar e pôr matéria no ciclo ajusta a ordem', () => {
    let e = alterarMateria(estadoInicial(), 'rlm', { entraNoGiro: false })
    expect(e.giro.ordem).not.toContain('rlm')
    expect(resumoDoGiro(e).totalMaterias).toBe(15)
    e = alterarMateria(e, 'rlm', { entraNoGiro: true, questoesProva: 8 })
    expect(e.giro.ordem.at(-1)).toBe('rlm')
    expect(e.materias.find((m) => m.id === 'rlm')!.questoesProva).toBe(8)
  })

  it('cria matéria com id único', () => {
    expect(idDoNome('Português', ['portugues'])).toBe('portugues-2')
    const e = novaMateria(estadoInicial(), 'Arquivologia')
    expect(e.materias.at(-1)).toMatchObject({ id: 'arquivologia', entraNoGiro: true })
    expect(e.giro.ordem.at(-1)).toBe('arquivologia')
    expect(novaMateria(e, '  ')).toBe(e)
  })

  it('valida a divisão do tempo', () => {
    expect(validarDivisao({ pctErros: 0.1, pctIneditas: 0.7, pctRevisao: 0.2 })).toBeNull()
    expect(validarDivisao({ pctErros: 0.1, pctIneditas: 0.8, pctRevisao: 0.2 })).toMatch(/110%/)
  })

  it('provas ficam em ordem de data', () => {
    let e = salvarProva(estadoInicial(), { nome: 'TRF 1', banca: 'FGV', data: '2027-01-20' })
    expect(e.provas.map((p) => p.id)).toEqual(['trt8', 'trf-1', 'tjpb', 'trt4'])
    e = salvarProva(e, { id: 'trf-1', nome: 'TRF 1', banca: 'FGV', data: '2027-03-01' })
    expect(e.provas.at(-1)!.id).toBe('trf-1')
    expect(removerProva(e, 'trf-1').provas).toHaveLength(3)
  })

  it('lembretes', () => {
    let e = novoLembrete(estadoInicial(), 'Simulado', 'Domingo')
    const id = e.lembretes.at(-1)!.id
    e = alterarLembrete(e, id, { nota: 'Sábado' })
    expect(e.lembretes.at(-1)).toMatchObject({ nome: 'Simulado', nota: 'Sábado', feito: false })
    expect(removerLembrete(e, id).lembretes).toHaveLength(estadoInicial().lembretes.length)
  })
})

describe('Começar novo concurso', () => {
  const padrao = estadoInicial().parametros
  it('zera tudo e mantém o que foi pedido', () => {
    const e = novoConcurso(estadoInicial(), { nome: 'TRF 1', manterMaterias: true, manterParametros: true, manterProvas: false }, '2026-12-01', padrao)
    expect(e).toMatchObject({ log: [], revisao: [], historico: [], provas: [], edital: {}, editalItens: [], horasHoje: null })
    expect(e.giro).toMatchObject({ numero: 1, inicio: '2026-12-01', marcacoes: {}, errosMin: 0 })
    expect(e.giro.ordem).toHaveLength(16)
    expect(e.parametros.concurso).toBe('TRF 1')
    expect(e.errosTec.materias).toHaveLength(0)
    expect(e.lembretes.every((l) => !l.feito)).toBe(true)
  })

  it('pode começar sem matérias', () => {
    const e = novoConcurso(estadoInicial(), { nome: '', manterMaterias: false, manterParametros: false, manterProvas: true }, '2026-12-01', padrao)
    expect(e.materias).toHaveLength(0)
    expect(e.giro.ordem).toHaveLength(0)
    expect(e.provas).toHaveLength(3)
    expect(e.parametros.concurso).toBe(padrao.concurso)
  })
})
