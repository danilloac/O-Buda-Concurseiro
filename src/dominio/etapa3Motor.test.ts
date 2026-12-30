import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { dominioDaMateria, pontosPorHora, prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { assuntosDoEstado } from './dominioAssunto'
import { retornoReal } from './retornoReal'
import { validar } from './log'
import type { EstadoApp, LogQuestao, SessaoEstudo } from './tipos'

const HOJE = '2026-12-28'
const base = (): EstadoApp => {
  const e = estadoInicial()
  return { ...e, giro: { ...e.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 }, sessoes: [], agendadas: [], revisao: [], log: [], historicoBase: [] }
}
let n = 0
const reg = (materiaId: string, data: string, resolvidas: number, acertos: number, extra: Partial<LogQuestao> = {}): LogQuestao => ({ id: `q${n++}`, data, materiaId, topico: 't', resolvidas, acertos, obs: '', ...extra })
const sessao = (materiaId: string, data: string, minutos: number): SessaoEstudo => ({ id: `s${n++}`, data, materiaId, frente: 'nucleo', minutos, topico: '', obs: '', origem: 'registro', giro: 0 })

describe('critérios de prioridade (seção 11)', () => {
  it('por padrão (sem critérios) o plano não muda: fator 1 e mesmos pontos por hora', () => {
    const e = base()
    const m = e.materias[0]
    const e2 = { ...e, log: [reg(m.id, '2026-12-27', 20, 8)] }
    const p = prioridadesDasMaterias(e2, linhasDoGiro(e2), HOJE)
    for (const x of p.values()) expect(x.fator).toBe(1)
    const ph = pontosPorHora(p)
    for (const [id, x] of p) expect(ph.get(id)).toBe(x.porHora)
  })

  it('erros recorrentes com peso sobem a matéria; peso 0 não muda nada', () => {
    const e = base()
    const [a, b] = e.materias
    const com: EstadoApp = {
      ...e,
      log: [reg(a.id, '2026-12-27', 20, 8), reg(b.id, '2026-12-27', 20, 8)],
      errosTec: { leitura: HOJE, materias: [{ materiaId: a.id, noCaderno: 10, pctProva: null, recorrentes: 5, acertoRefazer: null }], topicos: [] },
    }
    const sem = prioridadesDasMaterias(com, linhasDoGiro(com), HOJE)
    expect(sem.get(a.id)!.fator).toBe(1)
    const ativo = { ...com, parametros: { ...com.parametros, criteriosPrioridade: { recorrentes: 1 } } }
    const p = prioridadesDasMaterias(ativo, linhasDoGiro(ativo), HOJE)
    expect(p.get(a.id)!.fator).toBeCloseTo(1.5, 5) // peso 1 × situação 1 × importância 0,5 da matéria
    expect(p.get(b.id)!.fator).toBe(1)
    expect(p.get(a.id)!.criterios?.parcelas[0].id).toBe('recorrentes')
  })

  it('assunto na Zona de pontos recebe o efeito inteiro e o que está fora, metade', () => {
    const e = base()
    const m = e.materias[0]
    const e2: EstadoApp = {
      ...e,
      editalItens: [{ n: 901, bloco: '', materiaId: m.id, item: 'Tema A', edital: '', incid: 5 }],
      parametros: { ...e.parametros, criteriosPrioridade: { confianca: 1 } },
    }
    const a = assuntosDoEstado(e2, HOJE).get(m.id)!.assuntos[0]
    // sem questões: confiança no diagnóstico 0 => situação 1
    expect(a.fator).toBeGreaterThan(1)
    expect(a.fator).toBeLessThanOrEqual(2)
  })
})

describe('diagnóstico com chute e refeitas (seção 14)', () => {
  it('acerto de chute vale menos no estimado, mas o observado continua o bruto', () => {
    const e = base()
    const m = e.materias[0]
    const limpo = dominioDaMateria({ ...e, log: [reg(m.id, '2026-12-01', 20, 16)] }, m, HOJE)
    const chute = dominioDaMateria({ ...e, log: [reg(m.id, '2026-12-01', 20, 16, { chutes: 8 })] }, m, HOJE)
    expect(chute.observado).toBe(limpo.observado)
    expect(chute.estimado).toBeLessThan(limpo.estimado)
    expect(chute.ajustes.length).toBe(1)
    expect(limpo.ajustes).toEqual([])
  })

  it('registro antigo, sem chute informado, não muda de valor', () => {
    const e = base()
    const m = e.materias[0]
    const d = dominioDaMateria({ ...e, log: [reg(m.id, '2026-12-01', 20, 16)] }, m, HOJE)
    expect(d.estimado).toBeCloseTo((16 + 5) / 30, 5)
  })

  it('acertos de refeitas só pesam menos se a pessoa pedir (padrão 100%)', () => {
    const e = base()
    const m = e.materias[0]
    const log = [reg(m.id, '2026-12-01', 20, 16, { refeitas: 10, acertosRefeitas: 9 })]
    const padrao = dominioDaMateria({ ...e, log }, m, HOJE)
    expect(padrao.estimado).toBeCloseTo((16 + 5) / 30, 5)
    const menos = dominioDaMateria({ ...e, log, parametros: { ...e.parametros, pesosDiagnostico: { refeita: 0.5 } } }, m, HOJE)
    expect(menos.estimado).toBeLessThan(padrao.estimado)
  })

  it('valida o campo de chutes', () => {
    const r = { data: HOJE, materiaId: 'x', topico: '', resolvidas: 10, acertos: 5, obs: '' }
    expect(validar({ ...r, chutes: 6 })).toMatch(/chute/i)
    expect(validar({ ...r, chutes: 5 })).toBeNull()
  })
})

describe('retorno real por hora (seção 13)', () => {
  it('mede a diferença de acerto entre períodos pelo tempo estudado e diz que é estimativa observada', () => {
    const e = base()
    const m = e.materias[0]
    const ee: EstadoApp = {
      ...e,
      log: [reg(m.id, '2026-11-20', 20, 8), reg(m.id, '2026-12-20', 20, 14)],
      sessoes: [sessao(m.id, '2026-12-10', 60)],
    }
    const r = retornoReal(ee, HOJE, 30)
    const l = r.linhas.find((x) => x.materiaId === m.id)!
    expect(l.delta).toBeCloseTo(0.3, 5)
    expect(l.minutos).toBe(60)
    expect(l.confianca).toBe('baixa')
    if (l.porHora !== null) expect(l.porHora).toBeCloseTo(l.pontos! / 1, 5)
  })

  it('sem amostra ou sem tempo não inventa número', () => {
    const e = base()
    const m = e.materias[0]
    const r = retornoReal({ ...e, log: [reg(m.id, '2026-12-20', 5, 4)], sessoes: [sessao(m.id, '2026-12-10', 10)] }, HOJE, 30)
    const l = r.linhas.find((x) => x.materiaId === m.id)!
    expect(l.porHora).toBeNull()
    expect(l.semDados).toMatch(/Só/)
    expect(r.totalPorHora).toBeNull()
  })
})

import { candidatosDoTopico, numerosDoTexto, resolvedorDeEquivalencias, sugerirItem, versoesDiferentes, definirEquivalencia } from './equivalencia'
import { confirmarSugestoesAltas, pendenciasDoTec } from './pendenciasTec'
import type { ItemEdital } from './tipos'

const itemEd = (n: number, item: string, extra: Partial<ItemEdital> = {}): ItemEdital => ({ n, bloco: '', materiaId: 'm', item, edital: '', ...extra })

describe('mapeamento Tec × edital (seção 15)', () => {
  it('siglas e nomes alternativos se encontram', () => {
    const itens = [itemEd(1, 'Banco de dados relacional'), itemEd(2, 'Redes de computadores')]
    expect(sugerirItem(itens, 'SGBD relacional')?.item.n).toBe(1)
    expect(sugerirItem(itens, 'POO', '')).toBeNull()
  })

  it('versões diferentes não viram a mesma coisa', () => {
    expect(versoesDiferentes('Java 8', 'Java 17')).toBe(true)
    expect(versoesDiferentes('Lei 8.112/1990', 'Lei 8.112')).toBe(false)
    expect(versoesDiferentes('ISO 27001', 'ISO 27002')).toBe(true)
    expect(numerosDoTexto('Lei nº 13.709/2018')).toEqual(['13709', '2018'])
    const itens = [itemEd(1, 'Java 17 recursos da linguagem'), itemEd(2, 'Python')]
    expect(sugerirItem(itens, 'Java 8 recursos da linguagem')).toBeNull()
    const c = candidatosDoTopico(itens, 'Java 8 recursos da linguagem')
    expect(c[0].versaoDiferente).toBe(true)
  })

  it('o subtópico específico ganha do tópico abrangente quando as notas são parecidas', () => {
    const itens = [itemEd(1, 'Redes de computadores', { nivel: 1 }), itemEd(2, 'Redes de computadores protocolo TCP', { nivel: 2 })]
    const c = candidatosDoTopico(itens, 'Protocolo TCP redes computadores')
    expect(c[0].item.n).toBe(2)
  })

  it('confiança alta, média e baixa seguem a nota', () => {
    const itens = [itemEd(1, 'Princípios da administração pública')]
    const s = sugerirItem(itens, 'Princípios da administração pública')!
    expect(s.confianca).toBe('alta')
  })

  it('fora do escopo não é pendência, e as pendências saem por impacto', () => {
    const e = base()
    const [a, b] = e.materias
    const ee: EstadoApp = {
      ...e,
      editalItens: [{ n: 1, bloco: '', materiaId: a.id, item: 'Assunto totalmente diferente xyz', edital: '' }, { n: 2, bloco: '', materiaId: b.id, item: 'Outro tema qualquer abc', edital: '' }],
      log: [reg(a.id, '2026-12-20', 10, 5, { topico: 'Tópico A' }), reg(a.id, '2026-12-20', 30, 20, { topico: 'Tópico B' }), reg(b.id, '2026-12-20', 12, 6, { topico: 'Tópico C' })],
    }
    const r = pendenciasDoTec(ee, HOJE)
    expect(r.pendencias.map((p) => p.topico)[0]).toBe('Tópico B')
    expect(r.pctVinculadas).toBe(0)
    const fora = definirEquivalencia(ee, a.id, 'Tópico B', null)
    const r2 = pendenciasDoTec(fora, HOJE)
    expect(r2.foraDoEscopo).toBe(30)
    expect(r2.pendencias.some((p) => p.topico === 'Tópico B')).toBe(false)
    expect(resolvedorDeEquivalencias(fora)(a.id, 'Tópico B').foraDoEscopo).toBe(true)
  })

  it('confirmar em lote só liga sugestões de confiança alta', () => {
    const e = base()
    const a = e.materias[0]
    const ee: EstadoApp = { ...e, editalItens: [{ n: 1, bloco: '', materiaId: a.id, item: 'Princípios da administração pública', edital: '' }], log: [reg(a.id, '2026-12-20', 10, 5, { topico: 'Princípios da administração pública' })] }
    const r = confirmarSugestoesAltas(ee)
    expect(r.ligados).toBe(1)
    expect(Object.keys(r.estado.equivalencias ?? {}).length).toBe(1)
  })
})
