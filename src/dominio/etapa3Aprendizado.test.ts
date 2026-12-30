import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { agendarRevisoes, marcarAgendada } from './agendadas'
import { confirmarSugestaoDeCausa, resumoDasCausas, sugestoesDeCausa } from './causasErros'
import { dominioDaMateria, prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { etapaDoPlano, planosDeRecuperacao } from './recuperacao'
import { eficaciaDaRevisao, revisoesDoDia, tipoDaRevisao } from './revisaoAdaptativa'
import { assuntosDoEstado } from './dominioAssunto'
import type { EstadoApp, LogQuestao } from './tipos'

const HOJE = '2026-12-28'
let n = 0
const linha = (materiaId: string, data: string, resolvidas: number, acertos: number, extra: Partial<LogQuestao> = {}): LogQuestao => ({ id: `l${n++}`, data, materiaId, topico: 'Tema X', resolvidas, acertos, obs: '', ...extra })
function base(log: LogQuestao[] = []): EstadoApp {
  const e = estadoInicial()
  return { ...e, giro: { ...e.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 }, sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], log }
}

describe('aceitação 5: diagnóstico insuficiente', () => {
  it('duas questões corretas num assunto sem histórico não dominam e a confiança fica baixa', () => {
    const e = base()
    const m = e.materias[0]
    const d = dominioDaMateria({ ...e, log: [linha(m.id, HOJE, 2, 2)] }, m, HOJE)
    expect(d.estado).toBe('Não diagnosticado')
    expect(d.confianca).toBe('baixa')
    expect(d.provisorio).toBe(true)
    expect(['Dominado', 'Bom', 'Em manutenção']).not.toContain(d.estado)
  })
})

describe('causa provável (seção 16)', () => {
  it('sem evidência não sugere nada (poucas questões)', () => {
    const e = base()
    expect(sugestoesDeCausa({ ...e, log: [linha(e.materias[0].id, HOJE, 4, 1)] })).toEqual([])
  })

  it('chute informado em boa parte dos acertos sugere chute, e só vira causa depois de confirmar', () => {
    const e = base()
    const m = e.materias[0]
    const ee = { ...e, log: [linha(m.id, '2026-12-20', 20, 12, { chutes: 6 })] }
    const s = sugestoesDeCausa(ee)
    expect(s).toHaveLength(1)
    expect(s[0].causa).toBe('chute')
    expect(s[0].erros).toBe(8)
    expect(resumoDasCausas(ee).marcados).toBe(0) // sugerida ≠ confirmada
    const conf = confirmarSugestaoDeCausa(ee, s[0], HOJE)
    expect(resumoDasCausas(conf).marcados).toBe(8)
    expect(sugestoesDeCausa(conf)).toEqual([])
  })

  it('acerto bom que despenca depois de uma pausa sugere esquecimento', () => {
    const e = base()
    const m = e.materias[0]
    const ee = { ...e, log: [linha(m.id, '2026-11-01', 20, 17), linha(m.id, '2026-12-20', 20, 6)] }
    const s = sugestoesDeCausa(ee)
    expect(s[0].causa).toBe('esquecimento')
    expect(s[0].evidencia).toMatch(/85%/)
  })

  it('filtra o padrão por período e por banca', () => {
    const e = base()
    const m = e.materias[0]
    const ee: EstadoApp = {
      ...e,
      log: [linha(m.id, '2026-10-01', 10, 5, { banca: 'FCC', id: 'a' }), linha(m.id, '2026-12-20', 10, 5, { banca: 'Cebraspe', id: 'b' })],
      causasErros: [
        { id: 'c1', data: '2026-10-01', materiaId: m.id, topico: 'Tema X', causa: 'teoria', qtd: 5, logId: 'a' },
        { id: 'c2', data: '2026-12-20', materiaId: m.id, topico: 'Tema X', causa: 'chute', qtd: 5, logId: 'b' },
      ],
    }
    expect(resumoDasCausas(ee, { banca: 'fcc' }).porCausa.map((x) => x.causa)).toEqual(['teoria'])
    expect(resumoDasCausas(ee, { desde: '2026-12-01' }).porCausa.map((x) => x.causa)).toEqual(['chute'])
    expect(resumoDasCausas(ee).marcados).toBe(10)
  })
})

describe('aceitação 6: planos de recuperação', () => {
  function comErros() {
    const e = base()
    const m = e.materias.find((x) => prioridadesDasMaterias(e, linhasDoGiro(e), HOJE).get(x.id)?.questoes) ?? e.materias[0]
    const ee: EstadoApp = {
      ...e,
      editalItens: [
        { n: 1, bloco: '', materiaId: m.id, item: 'Princípios gerais', edital: '', nivel: 1, incid: 8 },
        { n: 2, bloco: '', materiaId: m.id, item: 'Controle externo', edital: '', nivel: 1, incid: 8 },
      ],
      equivalencias: { [`${m.id}|Princípios gerais`]: { n: 1, item: 'Princípios gerais', origem: 'manual' }, [`${m.id}|Controle externo`]: { n: 2, item: 'Controle externo', origem: 'manual' } },
      log: [linha(m.id, '2026-12-20', 40, 12, { topico: 'Princípios gerais' }), linha(m.id, '2026-12-20', 40, 22, { topico: 'Controle externo' })],
    }
    return { ee, m }
  }
  it('assuntos com dificuldades diferentes recebem planos diferentes', () => {
    const { ee } = comErros()
    const planos = planosDeRecuperacao(ee, HOJE, assuntosDoEstado(ee, HOJE))
    const x = planos.find((p) => p.item === 'Princípios gerais')!
    const y = planos.find((p) => p.item === 'Controle externo')!
    expect(x.questoesReavaliacao).toBeGreaterThan(y.questoesReavaliacao) // crítico reavalia com mais questões
    expect(x.minutos).not.toBe(y.minutos)
    expect(x.atividades.length).toBeGreaterThan(0)
  })
  it('atividade maior que a microjanela é dividida e continua na próxima sessão', () => {
    const { ee } = comErros()
    const p = planosDeRecuperacao(ee, HOJE, assuntosDoEstado(ee, HOJE))[0]
    const et = etapaDoPlano(p, 5)!
    expect(et.hoje).toBeLessThanOrEqual(5)
    expect(et.hoje + (p.atividades[0].minutos - et.hoje)).toBe(p.atividades[0].minutos)
    const seg = etapaDoPlano(p, 5, 5)!
    expect(seg.titulo).toBe(et.titulo)
    // com todo o plano feito, não há mais etapa
    expect(etapaDoPlano(p, 5, p.minutos)).toBeNull()
  })
  it('a reavaliação conta só as inéditas quando a pessoa informou as refeitas', () => {
    const { ee, m } = comErros()
    const p0 = planosDeRecuperacao(ee, HOJE, assuntosDoEstado(ee, HOJE)).find((p) => p.item === 'Princípios gerais')!
    const ini = { ...ee, recuperacoes: [{ chave: p0.chave, desde: HOJE, prazo: '2027-01-10' }], log: [...ee.log, linha(m.id, HOJE, 20, 16, { topico: 'Princípios gerais', refeitas: 8, acertosRefeitas: 7 })] }
    const p = planosDeRecuperacao(ini, HOJE, assuntosDoEstado(ini, HOJE)).find((x) => x.item === 'Princípios gerais')!
    expect(p.progresso!.feitas).toBe(12)
  })
})

describe('aceitação 7: revisão adaptativa', () => {
  it('desempenho baixo depois da revisão encurta o intervalo e a revisão seguinte volta para teoria', () => {
    const e0 = agendarRevisoes(base(), { materiaId: 'bd', topico: 'SQL', estudadoEm: '2026-12-01', intervalos: [1, 7, 30] })
    const e: EstadoApp = { ...e0, log: [linha('bd', '2026-12-02', 20, 6, { topico: 'SQL' })] }
    const feita = marcarAgendada(e, e.agendadas[0].id, 'feita', '2026-12-02')
    const datasSeguintes = feita.agendadas.slice(1).map((r) => r.data)
    expect(datasSeguintes[0] < '2026-12-08').toBe(true) // antes dos 7 dias padrão
    const t = tipoDaRevisao(feita, feita.agendadas[1], '2026-12-03')
    expect(t.tipo).toBe('teoria')
  })
  it('revisão concluída não é eficaz só por ter sido feita', () => {
    const e0 = agendarRevisoes(base(), { materiaId: 'bd', topico: 'SQL', estudadoEm: '2026-12-01', intervalos: [1] })
    const feita = marcarAgendada({ ...e0, log: [] }, e0.agendadas[0].id, 'feita', '2026-12-02')
    expect(eficaciaDaRevisao(feita, feita.agendadas[0], '2026-12-10')!.situacao).toBe('sem-dados')
    const ruim = { ...feita, log: [linha('bd', '2026-12-05', 20, 6, { topico: 'SQL' })] }
    expect(eficaciaDaRevisao(ruim, ruim.agendadas[0], '2026-12-10')!.situacao).toBe('ineficaz')
    const boa = { ...feita, log: [linha('bd', '2026-12-05', 20, 18, { topico: 'SQL' })] }
    expect(eficaciaDaRevisao(boa, boa.agendadas[0], '2026-12-10')!.situacao).toBe('eficaz')
  })
  it('as revisões do dia cabem no tempo reservado e as outras ficam para depois', () => {
    const e0 = base()
    const muitas = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, materiaId: 'bd', topico: `T${i}`, estudadoEm: '2026-12-01', data: '2026-12-27', intervalo: 7, status: 'pendente' as const }))
    const e = { ...e0, agendadas: muitas }
    const d = revisoesDoDia(e, HOJE)
    expect(d.cabem.length).toBeGreaterThan(0)
    expect(d.cabem.length + d.ficam.length).toBe(12)
    expect(d.usado).toBeLessThanOrEqual(Math.max(d.limite, e.parametros.minPorRevisao || 30))
  })
})
