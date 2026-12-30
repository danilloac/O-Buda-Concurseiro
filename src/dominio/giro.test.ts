import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import {
  arred,
  definirErros,
  definirOrdem,
  faixaDaParte,
  fecharGiro,
  horasDoDia,
  intercalarOrdem,
  intercalarPorNivel,
  linhasDoGiro,
  metaEmDestaque,
  metasComDivisao,
  metasDoGiro,
  oQueFazerAgora,
  ordemIntercalada,
  pesosDoGiro,
  planoDoDia,
  resumoDoGiro,
  somarMinutos,
  statusDaMateria,
  tempoDoGiro,
} from './giro'
import { contagemRegressiva } from './datas'
import type { EstadoApp } from './tipos'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

// Os valores esperados são os que a planilha mostra em 30/11/2026
// (Formulário inicial, Configuração inicial e Diário, já com metas em minutos).

/** Matérias que a planilha usa com caderno único (no app elas começam com núcleo e cauda). */
const CADERNO_UNICO = ['portugues', 'ingles', 'rlm', 'dir-const', 'dir-adm', 'dir-humanos', 'sustentabilidade', 'pcd', 'legislacao-trt', 'pdpj', 'redacao']
function comoNaPlanilha(): EstadoApp {
  const e = estadoInicial()
  return { ...e, materias: e.materias.map((m) => ({ ...m, temCauda: !CADERNO_UNICO.includes(m.id) })) }
}

describe('metas em minutos, como na planilha', () => {
  const estado = comoNaPlanilha()

  it('divide o tempo da semana: 900 min = 630 inéditas + 180 revisão + 90 erros', () => {
    expect(tempoDoGiro(estado.parametros)).toEqual({ semanalAuto: 900, total: 900, ineditas: 630, revisao: 180, erros: 90 })
  })

  it('calcula o peso base de 6 a 24 pelo peso no edital', () => {
    const w = pesosDoGiro(estado)
    expect(w.get('dev-sistemas')).toMatchObject({ bruto: 18, baseMin: 14, baseIdeal: 24, baseMax: 34 })
    expect(w.get('portugues')).toMatchObject({ bruto: 12, baseMin: 10, baseIdeal: 17, baseMax: 24 })
    expect(w.get('governanca')).toMatchObject({ bruto: 6, baseIdeal: 11 })
    expect(w.get('ingles')).toMatchObject({ bruto: 2, baseMin: 4, baseIdeal: 6, baseMax: 8 })
  })

  it('nível automático pelo acerto no Log (≥ 70% = Facilidade; sem questões = Facilidade)', () => {
    const w = pesosDoGiro(estado)
    expect(w.get('portugues')!.nivel).toBe('Dificuldade')
    expect(w.get('governanca')!.nivel).toBe('Facilidade')
    expect(w.get('sistemas-op')!.nivel).toBe('Dificuldade')
    expect(w.get('dir-adm')!.nivel).toBe('Facilidade')
  })

  it('dá o mesmo mínimo · ideal · máximo da Configuração inicial', () => {
    const m = metasDoGiro(estado)
    const trio = (id: string) => {
      const x = m.get(id)!
      return [x.minimo, x.ideal, x.maximo]
    }
    expect(trio('portugues')).toEqual([40, 70, 100])
    expect(trio('eng-software')).toEqual([25, 45, 65])
    expect(trio('dev-sistemas')).toEqual([55, 95, 135])
    expect(trio('governanca')).toEqual([20, 30, 40])
    expect(trio('redes')).toEqual([40, 70, 100])
    expect(trio('ingles')).toEqual([15, 25, 35])
    expect(trio('rlm')).toEqual([15, 25, 35])
    expect(trio('sistemas-op')).toEqual([30, 45, 60])
    expect(trio('seguranca')).toEqual([35, 60, 85])
    expect(trio('dir-const')).toEqual([15, 20, 30])
    expect(trio('dir-adm')).toEqual([25, 45, 65])
    expect(trio('sustentabilidade')).toEqual([10, 15, 20])
  })

  it('com os mesmos níveis da planilha em 07/12/2026, dá exatamente o mesmo mínimo · ideal · máximo', () => {
    // Níveis da coluna C da Configuração inicial em 07/12/2026 (Logs Questões até 04/12).
    // A fórmula é a mesma; o que muda os números é só o nível automático de cada matéria.
    const niveis: Record<string, 'Facilidade' | 'Dificuldade'> = {
      'banco-dados': 'Facilidade', 'ciencia-dados': 'Dificuldade', 'dev-sistemas': 'Dificuldade', 'dir-adm': 'Dificuldade',
      'dir-const': 'Dificuldade', pcd: 'Dificuldade', 'dir-humanos': 'Dificuldade', 'eng-software': 'Facilidade',
      governanca: 'Facilidade', ingles: 'Dificuldade', portugues: 'Facilidade', redes: 'Dificuldade', rlm: 'Facilidade',
      seguranca: 'Dificuldade', 'sistemas-op': 'Dificuldade', sustentabilidade: 'Facilidade',
    }
    const e = { ...estado, materias: estado.materias.map((m) => (niveis[m.id] ? { ...m, nivelAuto: false, nivel: niveis[m.id] } : m)) }
    const m = metasDoGiro(e)
    const planilha: Record<string, [number, number, number]> = {
      'banco-dados': [15, 25, 35], 'ciencia-dados': [20, 30, 40], 'dev-sistemas': [55, 90, 130], 'dir-adm': [40, 65, 90],
      'dir-const': [20, 30, 40], pcd: [15, 25, 35], 'dir-humanos': [20, 35, 50], 'eng-software': [25, 40, 55],
      governanca: [15, 25, 35], ingles: [15, 25, 35], portugues: [25, 40, 55], redes: [40, 65, 90], rlm: [10, 20, 30],
      seguranca: [35, 55, 75], 'sistemas-op': [25, 40, 55], sustentabilidade: [10, 15, 20],
    }
    for (const [id, trio] of Object.entries(planilha)) {
      const x = m.get(id)!
      expect([id, x.minimo, x.ideal, x.maximo]).toEqual([id, ...trio])
    }
  })

  it('divide raiz e ramos (67%) como o texto "Como estudar"', () => {
    const dev = metasDoGiro(estado).get('dev-sistemas')!
    expect([dev.nucleoIdeal, dev.caudaIdeal]).toEqual([65, 30])
    expect([dev.nucleoMin, dev.caudaMin]).toEqual([35, 20])
    expect([dev.nucleoMax, dev.caudaMax]).toEqual([90, 45])
    const port = metasDoGiro(estado).get('portugues')!
    expect(port.caudaMax).toBe(0)
  })
})

describe('Diário do ciclo', () => {
  const estado = comoNaPlanilha()
  const linhas = linhasDoGiro(estado)
  const porId = Object.fromEntries(linhas.map((l) => [l.materia.id, l]))

  it('soma raiz e ramos e dá o status da coluna G', () => {
    expect(porId['portugues'].minutos).toBe(30)
    expect(porId['portugues'].status).toBe('andamento')
    expect(porId['eng-software'].minutos).toBe(35)
    expect(porId['eng-software'].status).toBe('minimo')
    expect(porId['dev-sistemas'].status).toBe('a-fazer')
  })


  it('resume o ciclo como o painel do Diário', () => {
    const r = resumoDoGiro(estado)
    expect(r.numero).toBe(7)
    expect(r.concluidas).toBe(1)
    expect(r.totalMaterias).toBe(16)
    expect(r.proxima?.nome).toBe('Português')
    expect(r.minutos).toBe(65)
    expect(r.meta).toBe(645)
    expect([r.errosMin, r.errosMeta, r.revisaoMin, r.revisaoMeta]).toEqual([0, 90, 0, 180])
    expect(r.podeFechar).toBe(false)
  })

  it('"Maiores pendências do ciclo" em ordem de urgência (erros e revisão até o mínimo: 60% do ideal)', () => {
    const top = oQueFazerAgora(estado).slice(0, 4).map((x) => [x.rotulo, x.faltam])
    expect(top).toEqual([
      ['Revisão', 110],
      ['Caderno de erros', 55],
      ['Dev. Sistemas — raiz', 35],
      ['Redes — raiz', 25],
    ])
  })

  it('programa o dia com 3 horas como o "Plano de hoje"', () => {
    const p = planoDoDia(estado, 3, undefined, undefined, undefined, HOJE_TESTE)
    expect([p.erros, p.revisao, p.ineditas]).toEqual([20, 35, 125])
    expect(p.materias.map((m) => [m.materia.nome, m.nucleo, m.cauda])).toEqual([
      ['Direito Administrativo', 30, 0],
      ['Dev. Sistemas', 35, 20],
      ['Redes', 25, 15],
    ])
    expect(p.topicos).toHaveLength(1)
  })

  it('a raiz já registrado sai da divisão (sobra só os ramos)', () => {
    // Redes: 25 + 15 no plano; registrou os 25 de núcleo e o resto do dia é só cauda.
    const antes = planoDoDia(estado, 3, undefined, undefined, undefined, HOJE_TESTE).materias.find((m) => m.materia.nome === 'Redes')!
    const id = antes.materia.id
    const marc = estado.giro.marcacoes[id] ?? { nucleo: 0, cauda: 0, revisao: 0 }
    const depois: EstadoApp = {
      ...estado,
      giro: { ...estado.giro, marcacoes: { ...estado.giro.marcacoes, [id]: { ...marc, nucleo: marc.nucleo + antes.nucleo } } },
    }
    const redes = planoDoDia(depois, 3, undefined, antes.nucleo, { erros: 0, revisao: 0, porMateria: { [id]: antes.nucleo } }, HOJE_TESTE).materias.find((m) => m.materia.id === id)!
    expect([redes.nucleo, redes.cauda]).toEqual([0, antes.cauda])
  })

  it('os ramos já registrada também sai da divisão (sobra só a raiz)', () => {
    const antes = planoDoDia(estado, 3, undefined, undefined, undefined, HOJE_TESTE).materias.find((m) => m.materia.nome === 'Dev. Sistemas')!
    const id = antes.materia.id
    const marc = estado.giro.marcacoes[id] ?? { nucleo: 0, cauda: 0, revisao: 0 }
    const depois: EstadoApp = {
      ...estado,
      giro: { ...estado.giro, marcacoes: { ...estado.giro.marcacoes, [id]: { ...marc, cauda: marc.cauda + antes.cauda } } },
    }
    const dev = planoDoDia(depois, 3, undefined, antes.cauda, { erros: 0, revisao: 0, porMateria: { [id]: antes.cauda } }, HOJE_TESTE).materias.find((m) => m.materia.id === id)!
    expect([dev.nucleo, dev.cauda]).toEqual([antes.nucleo, 0])
  })

  it('raiz acima do previsto não tira os ramos: a matéria continua até fechar os ramos', () => {
    const antes = planoDoDia(estado, 3, undefined, undefined, undefined, HOJE_TESTE).materias.find((m) => m.materia.nome === 'Redes')!
    const id = antes.materia.id
    const marc = estado.giro.marcacoes[id] ?? { nucleo: 0, cauda: 0, revisao: 0 }
    for (const extra of [0, 10, antes.cauda + 5]) {
      const feito = antes.nucleo + extra
      const depois: EstadoApp = {
        ...estado,
        giro: { ...estado.giro, marcacoes: { ...estado.giro.marcacoes, [id]: { ...marc, nucleo: marc.nucleo + feito } } },
      }
      const plano = planoDoDia(depois, 3, undefined, feito, { erros: 0, revisao: 0, porMateria: { [id]: feito } }, HOJE_TESTE)
      const redes = plano.materias.find((m) => m.materia.id === id)
      expect(redes, `extra ${extra}`).toBeDefined()
      expect(redes!.nucleo).toBe(0)
      expect(redes!.cauda).toBeGreaterThan(0)
    }
  })

  it('aula/áudio conta no tempo da matéria, mas fica fora da raiz e dos ramos', () => {
    const antes = planoDoDia(estado, 3, undefined, undefined, undefined, HOJE_TESTE).materias.find((m) => m.materia.nome === 'Redes')!
    const id = antes.materia.id
    const linhaAntes = linhasDoGiro(estado).find((l) => l.materia.id === id)!
    const depois = somarMinutos(estado, id, 'aula', 20)
    const l = linhasDoGiro(depois).find((x) => x.materia.id === id)!
    expect(l.minutos).toBe(linhaAntes.minutos + 20)
    expect([l.marcacao.nucleo, l.marcacao.cauda]).toEqual([linhaAntes.marcacao.nucleo, linhaAntes.marcacao.cauda])
    expect(faixaDaParte(l, 'nucleo').feito).toBe(linhaAntes.marcacao.nucleo)
    // A matéria pede 20 min a menos hoje, e a divisão núcleo/cauda olha só as questões.
    const redes = planoDoDia(depois, 3, undefined, 0, { erros: 0, revisao: 0, porMateria: { [id]: 20 } }, HOJE_TESTE).materias.find((m) => m.materia.id === id)!
    expect(redes.minutos).toBe(antes.minutos - 20)
    const p = depois.parametros.pctNucleo
    expect(redes.nucleo).toBe(Math.min(redes.minutos, Math.max(0, arred((l.marcacao.nucleo + l.marcacao.cauda + redes.minutos) * p) - l.marcacao.nucleo)))
  })

  it('horas do dia vêm da rotina da semana', () => {
    expect(horasDoDia(estado.parametros, '2026-11-30')).toBe(3) // segunda
    expect(horasDoDia(estado.parametros, '2026-12-05')).toBe(0) // sábado
  })
})

describe('regras isoladas', () => {
  const metas = metasComDivisao(20, 30, 40, true, 0.67)

  it('status por faixa', () => {
    expect(statusDaMateria(0, metas)).toBe('a-fazer')
    expect(statusDaMateria(15, metas)).toBe('andamento')
    expect(statusDaMateria(20, metas)).toBe('minimo')
    expect(statusDaMateria(30, metas)).toBe('ideal')
    expect(statusDaMateria(40, metas)).toBe('maximo')
  })

  it('MROUND de 5 em 5', () => {
    expect(arred(36.85)).toBe(35)
    expect(arred(37.5)).toBe(40)
    expect(arred(13.4)).toBe(15)
  })

  it('soma minutos sem ficar negativo e grava o caderno de erros', () => {
    let e = somarMinutos(estadoInicial(), 'banco-dados', 'nucleo', 15)
    e = somarMinutos(e, 'banco-dados', 'cauda', 5)
    e = somarMinutos(e, 'banco-dados', 'cauda', -10)
    expect(e.giro.marcacoes['banco-dados']).toEqual({ nucleo: 15, cauda: 0, revisao: 0, aula: 0 })
    e = definirErros(e, 45)
    expect(resumoDoGiro(e).errosMin).toBe(45)
  })

  it('fechar o ciclo grava o histórico em minutos e zera tudo', () => {
    const e = fecharGiro(definirErros(estadoInicial(), 30), '2026-12-04')
    expect(e.giro).toMatchObject({ numero: 8, inicio: '2026-12-04', marcacoes: {}, errosMin: 0 })
    expect(e.historico.at(-1)).toMatchObject({ numero: 7, minutos: 65, metaMinutos: 645, errosMin: 30, concluidas: 1, totalMaterias: 16 })
    expect(resumoDoGiro(e).minutos).toBe(0)
  })

  it('contagem regressiva', () => {
    expect(contagemRegressiva('2027-01-17', '2026-11-26')).toMatchObject({ dias: 52, texto: '7 sem + 3 d' })
    expect(contagemRegressiva('2026-11-26', '2026-11-26').texto).toBe('É hoje!')
  })
})

describe('três tempos (mínimo, ideal e máximo)', () => {
  it('destaca o próximo alvo: mínimo, depois ideal, depois máximo', () => {
    const f = { minimo: 60, ideal: 100, maximo: 140 }
    expect(metaEmDestaque(0, f)).toBe('minimo')
    expect(metaEmDestaque(59, f)).toBe('minimo')
    expect(metaEmDestaque(60, f)).toBe('ideal')
    expect(metaEmDestaque(100, f)).toBe('maximo')
    expect(metaEmDestaque(200, f)).toBe('maximo')
  })

  it('cada frente de matéria no "Maiores pendências do ciclo" traz os três tempos', () => {
    const estado = estadoInicial()
    const linhas = linhasDoGiro(estado)
    for (const x of oQueFazerAgora(estado, linhas)) {
      if (!x.materia) continue
      const l = linhas.find((y) => y.materia.id === x.materia!.id)!
      const esperado = x.tipo === 'questoes' ? faixaDaParte(l) : faixaDaParte(l, x.tipo === 'cauda' ? 'cauda' : 'nucleo')
      expect(x.faixa).toEqual(esperado)
      expect(x.faixa!.minimo).toBeLessThanOrEqual(x.faixa!.ideal)
      expect(x.faixa!.ideal).toBeLessThanOrEqual(x.faixa!.maximo)
    }
    const l = linhas.find((y) => y.materia.temCauda)!
    const n = faixaDaParte(l, 'nucleo')
    const c = faixaDaParte(l, 'cauda')
    expect(n.minimo + c.minimo).toBe(l.metas.minimo)
    expect(n.ideal + c.ideal).toBe(l.metas.ideal)
    expect(n.maximo + c.maximo).toBe(l.metas.maximo)
  })
})

describe('ordem intercalando fáceis e difíceis (coluna Ordem do Diário)', () => {
  // Ordem do Diário em 07/12/2026: 6 Facilidade e 10 Dificuldade.
  const diario: [string, 'F' | 'D'][] = [
    ['Português', 'F'], ['Dev', 'D'], ['Constitucional', 'D'], ['EngSw', 'F'], ['Redes', 'D'], ['Administrativo', 'D'],
    ['Governança', 'F'], ['Inglês', 'D'], ['DH', 'D'], ['RLM', 'F'], ['SO', 'D'], ['PcD', 'D'],
    ['BD', 'F'], ['CD&IA', 'D'], ['Segurança', 'D'], ['Sustentabilidade', 'F'],
  ]
  const leve = (id: string) => diario.find(([n]) => n === id)![1] === 'F'

  it('reproduz o padrão da planilha (F D D F D D … F) a partir de qualquer ordem', () => {
    const embaralhada = [...diario.filter(([, n]) => n === 'D'), ...diario.filter(([, n]) => n === 'F')].map(([id]) => id)
    expect(intercalarPorNivel(embaralhada, leve)).toEqual(diario.map(([id]) => id))
  })

  it('nunca junta três difíceis e espalha poucas difíceis entre muitas fáceis', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const r = intercalarPorNivel(ids, (id) => !['a', 'b', 'c'].includes(id))
    expect(r.map((id) => (['a', 'b', 'c'].includes(id) ? 'D' : 'F')).join('')).toBe('DFDFFDFF')
    expect(intercalarPorNivel(['a', 'b', 'c', 'd'], (id) => id < 'c')).toEqual(['a', 'c', 'b', 'd'])
    expect(intercalarPorNivel(['a', 'b'], () => true)).toEqual(['a', 'b'])
  })

  it('é refeita ao fechar o ciclo, e pode ser desligada', () => {
    const e = estadoInicial()
    const linhas = linhasDoGiro(e)
    const leves = linhas.filter((l) => l.nivel === 'Facilidade').map((l) => l.materia.id)
    const pesadas = linhas.filter((l) => l.nivel !== 'Facilidade').map((l) => l.materia.id)
    const bagunca = { ...e, giro: { ...e.giro, ordem: [...pesadas, ...leves] } }
    const novo = fecharGiro(bagunca, '2026-12-07')
    expect(novo.giro.ordem).toEqual(ordemIntercalada(bagunca))
    expect(novo.giro.ordem).not.toEqual(bagunca.giro.ordem)
    const n = linhasDoGiro(novo).map((l) => l.nivel)
    for (let i = 2; i < n.length; i++) expect([n[i - 2], n[i - 1], n[i]].every((x) => x !== 'Facilidade')).toBe(false)
    const manual = { ...bagunca, parametros: { ...bagunca.parametros, intercalarNoGiro: false } }
    expect(fecharGiro(manual, '2026-12-07').giro.ordem).toEqual(bagunca.giro.ordem)
    expect(intercalarOrdem(bagunca).giro.ordem).toEqual(novo.giro.ordem)
  })
})

describe('ordem arrastada', () => {
  it('grava a nova ordem e deixa no fim as matérias fora da lista', () => {
    const e = estadoInicial()
    const [a, b, c, ...resto] = e.giro.ordem
    const novo = definirOrdem({ ...e, giro: { ...e.giro, ordem: [a, b, c, ...resto, 'fora'] } }, [c, a, b, ...resto])
    expect(novo.giro.ordem).toEqual([c, a, b, ...resto, 'fora'])
  })
})
