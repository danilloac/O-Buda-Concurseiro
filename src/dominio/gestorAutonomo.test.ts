import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../dados/inicial'
import { errosDasContagens, situacaoDaClassificacao } from './validacaoProva'
import { retornoPorHora } from './custoIntervencao'
import { sinalDeEstagnacao, sinalDeMemorizacao } from './aprendizagem'
import { beneficiosIndiretos, validarRelacoes, type Relacao } from './prerequisitos'
import { simularCargas } from './simulacaoCarga'
import { filaDeBaixaEnergia } from './baixaEnergia'
import type { ItemFila } from './sessoes'
import type { EstadoApp } from './tipos'

const HOJE = '2026-12-28'

describe('T06 a T09: contagens e anuladas', () => {
  it('T06 total 2, 1 anulada, 2 classificadas: aceita', () => {
    expect(errosDasContagens({ 1: 1, 2: 1 }, 2)).toEqual([])
  })
  it('T07 total 2 com 4 classificadas: bloqueia, sem reduzir', () => {
    const c = { 1: 2, 2: 2 }
    expect(errosDasContagens(c, 2).join(' ')).toMatch(/não reduz isso sozinho/)
    expect(c).toEqual({ 1: 2, 2: 2 })
  })
  it('T08 60 questões, 1 anulada, 5 classificadas: o resto fica sem classificação, sem presumir a anulada', () => {
    const s = situacaoDaClassificacao({ total: 60, anuladas: 1, contagens: { 1: 5 }, semClassificacao: undefined, anuladasNasContagens: 'sim', semDados: false })
    expect(s.estado).toBe('incompleta')
    expect(s.motivos.join(' ')).toMatch(/55 de 60/)
  })
  it('T09 prova legada com anuladas sem convenção pede reanálise, sem imputar tema', () => {
    const s = situacaoDaClassificacao({ total: 60, anuladas: 2, contagens: { 1: 60 }, semClassificacao: undefined, anuladasNasContagens: undefined, semDados: false })
    expect(s.estado).toBe('legado')
    expect(s.reanalisar).toBe(true)
  })
})

describe('T20, T21, T38: domínio, memorização e estagnação', () => {
  it('T21 acerto alto nas refeitas e baixo nas inéditas: possível memorização, sem afirmar causa', () => {
    const s = sinalDeMemorizacao([{ data: '2026-12-01', resolvidas: 40, acertos: 32, refeitas: 20, acertosRefeitas: 19 }])
    expect(s.estado).toBe('possivel')
    expect(s.frase).toMatch(/não dá para afirmar a causa/)
  })
  it('T21 sem separação informada: sem dado, nada suposto', () => {
    expect(sinalDeMemorizacao([{ data: '2026-12-01', resolvidas: 50, acertos: 40 }]).estado).toBe('sem-dado')
  })
  it('T38 método repetido sem evolução: estagnado; sem tempo ou amostra: inconclusivo', () => {
    const l = (d: number, a: number) => ({ data: `2026-12-${String(d).padStart(2, '0')}`, resolvidas: 10, acertos: a })
    const sem = [l(1, 5), l(3, 6), l(5, 5), l(7, 6), l(9, 5), l(11, 6)]
    expect(sinalDeEstagnacao(sem, 180).estado).toBe('estagnado')
    expect(sinalDeEstagnacao(sem, null).estado).toBe('inconclusivo')
    expect(sinalDeEstagnacao(sem.slice(0, 2), 180).estado).toBe('inconclusivo')
    expect(sinalDeEstagnacao([l(1, 4), l(3, 5), l(5, 7), l(7, 8)], 180).estado).toBe('progredindo')
  })
})

describe('T23 e T24: retorno por hora', () => {
  it('T23 ganho 0,02 ponto em 181 min dá cerca de 0,00663 ponto/h', () => {
    expect(retornoPorHora(0.02, 181 / 60)).toBeCloseTo(0.00663, 5)
  })
  it('T24 mais custo com o mesmo ganho reduz o retorno; a cota do ciclo não entra na conta', () => {
    expect(retornoPorHora(0.02, 4)).toBeLessThan(retornoPorHora(0.02, 3))
    expect(retornoPorHora(0.02, 3)).toBe(retornoPorHora(0.02, 3))
  })
})

describe('T39: pré-requisitos', () => {
  const rel = (de: string, para: string, tipo: Relacao['tipo'] = 'obrigatorio'): Relacao => ({ de, para, tipo })
  it('recusa auto-referência, repetida e ciclo', () => {
    const v = validarRelacoes([rel('a', 'b'), rel('b', 'c'), rel('c', 'a'), rel('a', 'a'), rel('a', 'b')])
    expect(v.validas.length).toBe(2)
    expect(v.recusadas.map((r) => r.motivo)).toEqual(['fecharia um ciclo', 'um assunto não pode ser pré-requisito dele mesmo', 'relação repetida'])
  })
  it('fundamento fraco de assunto valioso é destacado sem somar os pontos ao dele', () => {
    const r = beneficiosIndiretos(
      [rel('sql', 'otimizacao'), rel('sql', 'index', 'recomendado')],
      [{ id: 'sql', ganho: 0.1, dominio: 0.3 }, { id: 'otimizacao', ganho: 0.5, dominio: null }, { id: 'index', ganho: 0.9, dominio: null }],
    )
    expect(r).toHaveLength(1)
    expect(r[0].ganhoProprio).toBe(0.1)
    expect(r[0].ganhoDestravado).toBe(0.5)
    expect(r[0].dependentes).toEqual(['otimizacao'])
  })
  it('fundamento forte não aparece', () => {
    expect(beneficiosIndiretos([rel('a', 'b')], [{ id: 'a', ganho: 0, dominio: 0.8 }, { id: 'b', ganho: 1, dominio: 0.2 }])).toEqual([])
  })
})

function base(): EstadoApp {
  const e = estadoInicial()
  return {
    ...e,
    provas: [{ id: 'p1', nome: e.parametros.concurso, banca: 'X', data: '2027-01-17' }],
    log: [], sessoes: [], agendadas: [], revisao: [], historicoBase: [], folgas: [], simulados: [],
    giro: { ...e.giro, inicio: HOJE, marcacoes: {}, errosMin: 0 },
    horasHoje: null,
    parametros: { ...e.parametros, horasSemana: [1, 1, 1, 1, 1, 0, 0] },
  }
}

describe('T40: simular carga 60, 120 e 180 min por dia', () => {
  it('o tempo livre muda com a hipótese e o estado real não é tocado', () => {
    const e = base()
    const antes = JSON.stringify(e)
    const r = simularCargas(e, HOJE)!
    expect(r.map((x) => x.minutosPorDia)).toEqual([60, 120, 180])
    expect(r[1].disponivel).toBe(r[0].disponivel * 2)
    expect(r[2].disponivel).toBe(r[0].disponivel * 3)
    expect(r[2].falta).toBeLessThanOrEqual(r[0].falta)
    expect(JSON.stringify(e)).toBe(antes)
  })
  it('sem prova com data não há simulação', () => {
    expect(simularCargas({ ...base(), provas: [] }, HOJE)).toBeNull()
  })
  it('dias de pausa continuam sem estudo', () => {
    const r = simularCargas(base(), HOJE)!
    expect(r[0].disponivel % 60).toBe(0)
  })
})

describe('T41: baixa energia e dia de pausa', () => {
  const it_ = (chave: string, frente: ItemFila['frente'], minutos: number): ItemFila => ({ chave, frente, titulo: chave, detalhe: `${minutos} min`, minutos })
  it('só atividades leves, matéria prioritária encurtada e nunca além do tempo', () => {
    const p = filaDeBaixaEnergia([it_('Direito', 'nucleo', 60), it_('rev', 'revisao', 20), it_('err', 'erros', 20)], 40)
    expect(p.itens.reduce((s, x) => s + x.minutos, 0)).toBeLessThanOrEqual(40)
    expect(p.itens.map((x) => x.frente)).toEqual(['revisao', 'erros'])
    expect(p.frases.join(' ')).toMatch(/não esquecida|sem perder a vez/)
  })
  it('com folga o prioritário entra curto', () => {
    const p = filaDeBaixaEnergia([it_('Direito', 'nucleo', 60), it_('rev', 'revisao', 10)], 40)
    expect(p.itens.find((x) => x.frente === 'nucleo')!.minutos).toBe(15)
  })
  it('dia sem tempo é pausa, sem cobrança', () => {
    expect(filaDeBaixaEnergia([it_('x', 'nucleo', 30)], 0).itens).toEqual([])
  })
})
