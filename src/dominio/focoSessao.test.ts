import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { iniciar, novoRelogio, pausar } from './foco'
import { concluirFoco, feitoNaFrente, fechamentoDoFoco, frenteDoFoco, mudouParaAsOutras, presetDoTipo, recuperarFoco, tipoDoPreset, tiposPossiveis, validarQuestoes, type Conclusao } from './focoSessao'
import { registrarSessao } from './sessoes'
import type { EstadoApp } from './tipos'

const MIN = 60000
const base = () => {
  const e = estadoInicial()
  return { ...e, giro: { ...e.giro, inicio: '2026-12-01', marcacoes: {} as EstadoApp['giro']['marcacoes'], errosMin: 0 } }
}
const conclusao = (e: ReturnType<typeof base>, extra: Partial<Conclusao> = {}): Conclusao => ({
  focoId: 'f1',
  data: '2026-12-28',
  hoje: '2026-12-28',
  materiaId: e.giro.ordem[0],
  frente: 'nucleo',
  minutos: 25,
  topico: '',
  obs: '',
  agendar: true,
  ...extra,
})

describe('concluir o foco sem perder nem duplicar', () => {
  it('grava o tempo de estudo uma vez, mesmo concluindo duas vezes', () => {
    const e = base()
    const uma = concluirFoco(e, conclusao(e))
    const duas = concluirFoco(uma, conclusao(e))
    expect(uma.sessoes).toHaveLength(1)
    expect(uma.sessoes[0]).toMatchObject({ origem: 'foco', focoId: 'f1', minutos: 25 })
    expect(duas).toBe(uma)
    expect(duas.log).toHaveLength(uma.log.length)
    expect(duas.giro.marcacoes[e.giro.ordem[0]].nucleo).toBe(25)
  })

  it('questões opcionais entram pelo Log, uma vez, com erros, chutes e refeitas', () => {
    const e = base()
    const antes = e.log.length
    const n = concluirFoco(e, conclusao(e, { questoes: { resolvidas: 20, acertos: 14, chutes: 2, refeitas: 5, acertosRefeitas: 4 } }))
    expect(n.log).toHaveLength(antes + 1)
    expect(n.log[n.log.length - 1]).toMatchObject({ resolvidas: 20, acertos: 14, chutes: 2, refeitas: 5, acertosRefeitas: 4 })
    expect(concluirFoco(n, conclusao(e, { questoes: { resolvidas: 20, acertos: 14 } })).log).toHaveLength(antes + 1)
  })

  it('sem informar chute ou refeitas, o app não supõe nada', () => {
    const e = base()
    const n = concluirFoco(e, conclusao(e, { questoes: { resolvidas: 10, acertos: 7 } }))
    const l = n.log[n.log.length - 1]
    expect(l.chutes).toBeUndefined()
    expect(l.refeitas).toBeUndefined()
  })

  it('valida as questões com a regra do Log', () => {
    const c = { data: '2026-12-28', materiaId: 'x' }
    expect(validarQuestoes({ resolvidas: 10, acertos: 12 }, c)).toMatch(/Acertos/)
    expect(validarQuestoes({ resolvidas: 10, acertos: 5, chutes: 6 }, c)).toMatch(/chute/)
    expect(validarQuestoes({ resolvidas: 10, acertos: 5 }, c)).toBeNull()
  })

  it('várias microjanelas somam no mesmo objetivo, cada uma com o seu id', () => {
    let e = base()
    const m = e.giro.ordem[0]
    e = concluirFoco(e, conclusao(e, { focoId: 'a', minutos: 5 }))
    expect(feitoNaFrente(e.sessoes, '2026-12-28', m, 'nucleo')).toBe(5)
    e = concluirFoco(e, conclusao(e, { focoId: 'b', minutos: 10 }))
    e = concluirFoco(e, conclusao(e, { focoId: 'c', minutos: 5 }))
    expect(feitoNaFrente(e.sessoes, '2026-12-28', m, 'nucleo')).toBe(20)
    expect(e.giro.marcacoes[m].nucleo).toBe(20)
    expect(feitoNaFrente(e.sessoes, '2026-12-28', m, 'revisao')).toBe(0)
    expect(feitoNaFrente(e.sessoes, '2026-12-27', m, 'nucleo')).toBe(0)
  })

  it('o registro manual continua sem id e não é bloqueado', () => {
    const e = base()
    const m = e.giro.ordem[0]
    const n = registrarSessao(registrarSessao(e, { data: '2026-12-28', materiaId: m, frente: 'nucleo', minutos: 10 }), { data: '2026-12-28', materiaId: m, frente: 'nucleo', minutos: 10 })
    expect(n.sessoes).toHaveLength(2)
  })

  it('caderno de erros fica sem matéria e não lança questões', () => {
    const e = base()
    const n = concluirFoco(e, conclusao(e, { materiaId: null, frente: 'erros', minutos: 15, questoes: { resolvidas: 5, acertos: 5 } }))
    expect(n.sessoes[0].materiaId).toBeNull()
    expect(n.giro.errosMin).toBe(15)
    expect(n.log).toHaveLength(e.log.length)
  })

  it('"Parei em" só muda quando a pessoa mexeu', () => {
    const e = base()
    const m = e.giro.ordem[0]
    expect(concluirFoco(e, conclusao(e)).pareiEm).toBeUndefined()
    expect(concluirFoco(e, conclusao(e, { parei: 'art. 54' })).pareiEm?.[m]?.texto).toBe('art. 54')
  })
})

describe('objetivo atingido ou parcial', () => {
  it('compara a meta da sessão com o que será salvo e soma as janelas do dia', () => {
    expect(fechamentoDoFoco(25, 25, 0)).toEqual({ resultado: 'atingido', faltam: 0, somaHoje: 25 })
    expect(fechamentoDoFoco(25, 10, 15)).toEqual({ resultado: 'parcial', faltam: 15, somaHoje: 25 })
    expect(fechamentoDoFoco(25, 40, 0).resultado).toBe('atingido')
    expect(fechamentoDoFoco(25, 0, 0).resultado).toBe('sem-tempo')
  })

  it('a frente do histórico segue o tipo escolhido', () => {
    expect(frenteDoFoco('erros', undefined)).toBe('erros')
    expect(frenteDoFoco('m1', 'revisao')).toBe('revisao')
    expect(frenteDoFoco('m1', 'aula')).toBe('aula')
    expect(frenteDoFoco('m1', 'cauda')).toBe('cauda')
    expect(frenteDoFoco('m1', undefined)).toBe('nucleo')
  })
})

describe('guardar e recuperar a sessão', () => {
  it('sessão do formato antigo continua com tempo mantido e ganha id', () => {
    const antigo = {
      preset: { alvo: 'm1', minutos: 30 },
      relogio: { modo: 'timer', rodando: false, ultimoTick: 5, estudoMs: 11 * MIN, fase: 'foco', faseMs: 0, ciclos: 0, alvoMin: 30, focoMin: 25, pausaMin: 5, avisouFim: false },
      minimizado: false,
      salvando: true,
    }
    const r = recuperarFoco<{ alvo?: string }>(antigo, () => 'novo-id')!
    expect(r.id).toBe('novo-id')
    expect(r.preset.alvo).toBe('m1')
    expect(r.relogio.estudoMs).toBe(11 * MIN)
    expect(r.feitoAntes).toBe(0)
    expect(JSON.stringify(r)).not.toContain('salvando')
  })

  it('lixo no armazenamento não derruba o app', () => {
    expect(recuperarFoco(null)).toBeNull()
    expect(recuperarFoco('texto')).toBeNull()
    expect(recuperarFoco({ preset: {} })).toBeNull()
  })

  it('só mudanças de verdade viram aviso para as outras abas; o tique do relógio não', () => {
    const a = { id: 'x', preset: {}, feitoAntes: 0, relogio: iniciar(novoRelogio(30), 0) }
    const tique = { ...a, relogio: { ...a.relogio, estudoMs: 5000, ultimoTick: 5000 } }
    expect(mudouParaAsOutras(a, tique)).toBe(false)
    expect(mudouParaAsOutras(a, { ...a, relogio: pausar(a.relogio, 9000) })).toBe(true)
    expect(mudouParaAsOutras(a, { ...a, id: 'y' })).toBe(true)
    expect(mudouParaAsOutras(a, null)).toBe(true)
    expect(mudouParaAsOutras(null, null)).toBe(false)
    expect(mudouParaAsOutras(tique, { ...a, relogio: { ...a.relogio, estudoMs: 0 } })).toBe(true) // zerou
  })
})

describe('trocar o tipo de estudo no foco', () => {
  const origem = { alvo: 'm1', parte: 'nucleo' as const, topico: 'x' }
  it('só troca quando nasceu de uma matéria', () => {
    expect(tiposPossiveis({ alvo: 'erros' }, true)).toEqual([])
    expect(tiposPossiveis({ alvo: 'revisao' }, true)).toEqual([])
    expect(tiposPossiveis(origem, false)).toEqual(['nucleo', 'revisao', 'aula', 'erros'])
    expect(tiposPossiveis(origem, true)).toContain('cauda')
  })
  it('cada tipo grava na frente certa e volta à matéria de origem', () => {
    const f = (t: Parameters<typeof presetDoTipo>[1]) => { const p = presetDoTipo(origem, t); return frenteDoFoco(p.alvo, p.parte) }
    expect(f('cauda')).toBe('cauda')
    expect(f('revisao')).toBe('revisao')
    expect(f('aula')).toBe('aula')
    expect(f('erros')).toBe('erros')
    expect(f('nucleo')).toBe('nucleo')
    expect(presetDoTipo(origem, 'erros').alvo).toBe('erros')
    expect(presetDoTipo(origem, 'nucleo').alvo).toBe('m1')
    expect(tipoDoPreset(presetDoTipo(origem, 'cauda'))).toBe('cauda')
  })
  it('um objetivo digitado que ficou guardado antes é ignorado sem quebrar', () => {
    const r = recuperarFoco({ id: 'a', preset: { alvo: 'm1' }, relogio: novoRelogio(30), feitoAntes: 0, objetivo: 'texto antigo' })
    expect(r).not.toBeNull()
    expect((r as unknown as Record<string, unknown>).objetivo).toBeUndefined()
  })
  it('mudar o tipo avisa as outras abas', () => {
    const a = recuperarFoco<typeof origem>({ id: 'a', preset: origem, relogio: novoRelogio(30), feitoAntes: 0 })!
    expect(mudouParaAsOutras(a, { ...a, preset: presetDoTipo(origem, 'aula') })).toBe(true)
    expect(mudouParaAsOutras(a, { ...a })).toBe(false)
  })
})

import { mesmoItemDeFoco as _mesmoItem } from './focoSessao'
describe('mesmoItemDeFoco', () => {
  it('compara matéria e tipo', () => {
    expect(_mesmoItem({ alvo: 'a' }, { alvo: 'a', parte: 'nucleo' })).toBe(true)
    expect(_mesmoItem({ alvo: 'a' }, { alvo: 'b' })).toBe(false)
    expect(_mesmoItem({ alvo: 'a' }, { alvo: 'a', parte: 'revisao' })).toBe(false)
    expect(_mesmoItem({ alvo: 'erros' }, { alvo: 'erros' })).toBe(true)
  })
})
