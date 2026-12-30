import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { carimbar, desfazer, ficaALocal, idsRegistros, nuvemMudou, reaplicar, recuperarCopia, faltandoDaCopia, soDesteAparelho, type Mudanca } from './sincronia'
import { zerarQuestoes } from '../dominio/zerar'
import { registrarSessao } from '../dominio/sessoes'
import { comId, type Cofre } from '../dominio/planos'

const hoje = '2026-12-07'

function cofreBase(): Cofre {
  const e = comId(estadoInicial())
  return carimbar({ atual: { ...e, giro: { ...e.giro, inicio: '2026-11-27' } }, outros: [] }, new Date('2026-12-06T10:00:00Z'))
}

describe('sincronia entre aparelhos', () => {
  it('registro do celular não some quando a aba velha do computador registra depois', () => {
    const base = cofreBase()
    const materia = base.atual.materias[0].id
    // Celular: caderno de erros, vai para a nuvem.
    const erros: Mudanca = (c) => ({ ...c, atual: registrarSessao(c.atual, { data: hoje, materiaId: null, frente: 'erros', minutos: 40 }) })
    const nuvem = carimbar(erros(base), new Date('2026-12-07T11:00:00Z'))
    // Computador (ainda com a versão de ontem): registra uma matéria.
    const estudo: Mudanca = (c) => ({ ...c, atual: registrarSessao(c.atual, { data: hoje, materiaId: materia, frente: 'nucleo', minutos: 25 }) })
    const computador = carimbar(estudo(base), new Date('2026-12-07T12:00:00Z'))
    expect(nuvemMudou(nuvem.atual.atualizadoEm, base.atual.atualizadoEm)).toBe(true)

    const junto = reaplicar(nuvem, [estudo], new Date('2026-12-07T12:00:01Z'))
    expect(junto.atual.sessoes.map((s) => s.frente).sort()).toEqual(['erros', 'nucleo'])
    expect(junto.atual.giro.errosMin).toBe((base.atual.giro.errosMin ?? 0) + 40)
    expect(junto.atual.giro.marcacoes[materia].nucleo).toBe((base.atual.giro.marcacoes[materia]?.nucleo ?? 0) + 25)
    expect(junto.atual.atualizadoEm > computador.atual.atualizadoEm).toBe(true)
  })

  it('sem mudanças pendentes fica a versão da nuvem como veio', () => {
    const nuvem = cofreBase()
    expect(reaplicar(nuvem, [])).toBe(nuvem)
    expect(reaplicar(nuvem, [(c) => c])).toBe(nuvem)
  })

  it('nuvem sem carimbo ou igual à conhecida não conta como mudada', () => {
    expect(nuvemMudou(null, '2026-12-07T10:00:00.000Z')).toBe(false)
    expect(nuvemMudou('2026-12-07T10:00:00.000Z', '2026-12-07T10:00:00.000Z')).toBe(false)
    expect(nuvemMudou('2026-12-07T10:00:00.000Z', null)).toBe(true)
  })

  it('ao entrar, a cópia velha do aparelho não vai mais por cima da nuvem', () => {
    // Aparelho com carimbo "mais novo" por ter mexido ao abrir, mas sem nada pendente de envio.
    expect(ficaALocal(false, '2026-12-07T10:00:00.000Z', '2026-12-07T15:00:00.000Z')).toBe(false)
    // Mudou sem internet, mas a nuvem mudou depois disso: fica a nuvem.
    expect(ficaALocal(true, '2026-12-07T10:00:00.000Z', '2026-12-07T15:00:00.000Z')).toBe(false)
    // Primeira abertura com esta versão (sem base guardada): fica a nuvem.
    expect(ficaALocal(true, null, '2026-12-07T15:00:00.000Z')).toBe(false)
    // Mudou sem internet e a nuvem é a mesma de onde veio: manda a daqui.
    expect(ficaALocal(true, '2026-12-07T15:00:00.000Z', '2026-12-07T15:00:00.000Z')).toBe(true)
  })

  it('recupera sessões e Log que só existiam no aparelho, somando no ciclo', () => {
    const base = cofreBase().atual
    const materia = base.materias[0].id
    const comSessoes = registrarSessao(registrarSessao(base, { data: hoje, materiaId: null, frente: 'erros', minutos: 40 }), { data: hoje, materiaId: materia, frente: 'nucleo', minutos: 25 })
    const linha = { id: 'l-x', data: hoje, materiaId: materia, topico: 'Crase', resolvidas: 10, acertos: 7, obs: '' }
    const copia = { em: hoje, planoId: base.planoId, sessoes: comSessoes.sessoes, log: [linha] }
    const volta = recuperarCopia(base, copia)
    expect(volta.sessoes.map((s) => s.id).sort()).toEqual(comSessoes.sessoes.map((s) => s.id).sort())
    expect(volta.giro.errosMin).toBe(comSessoes.giro.errosMin)
    expect(volta.giro.marcacoes[materia].nucleo).toBe(comSessoes.giro.marcacoes[materia].nucleo)
    expect(volta.log.some((l) => l.id === 'l-x')).toBe(true)
    // Depois de recuperar não falta mais nada; recuperar de novo não soma em dobro.
    expect(faltandoDaCopia(volta, copia)).toBeNull()
    expect(recuperarCopia(volta, copia)).toBe(volta)
    // Cópia de outro plano não entra.
    expect(faltandoDaCopia(base, { ...copia, planoId: 'outro' })).toBeNull()
  })

  it('carimbo diferente conta como mudança mesmo se o relógio do outro aparelho estiver atrás', () => {
    expect(nuvemMudou('2026-12-07T09:59:00.000Z', '2026-12-07T10:00:00.000Z')).toBe(true)
  })

  it('questões zeradas num aparelho ficam zeradas no outro (não viram "Recuperar")', () => {
    const base = cofreBase()
    const materia = base.atual.materias[0].id
    const linha = { id: 'l-1', data: hoje, materiaId: materia, topico: 'Crase', resolvidas: 10, acertos: 7, obs: '' }
    const comLog: Cofre = { ...base, atual: { ...base.atual, log: [...base.atual.log, linha] } }
    const conhecidos = new Set(idsRegistros(comLog))
    // Celular zera; computador ainda tem o Log antigo e uma mudança não enviada.
    const nuvem = carimbar({ ...comLog, atual: zerarQuestoes(comLog.atual) }, new Date('2026-12-07T11:00:00Z'))
    const nova = { ...linha, id: 'l-2' }
    const computador: Cofre = { ...comLog, atual: { ...comLog.atual, log: [...comLog.atual.log, nova] } }
    const so = soDesteAparelho(computador, nuvem, true, conhecidos)
    expect(so.log.map((l) => l.id)).toEqual(['l-2'])
    // Sem mudanças não enviadas, ou sem saber o que a nuvem tinha, nada é só daqui.
    expect(soDesteAparelho(computador, nuvem, false, conhecidos).log).toEqual([])
    expect(soDesteAparelho(computador, nuvem, true, null).log).toEqual([])
    // Mudança pendente do computador refeita sobre a nuvem zerada não traz o Log de volta.
    const junto = reaplicar(nuvem, [(c) => ({ ...c, atual: { ...c.atual, log: [...c.atual.log, nova] } })])
    expect(junto.atual.log.map((l) => l.id)).toEqual(['l-2'])
  })

  it('Desfazer tira só o registro, sem apagar o que chegou de outro aparelho', () => {
    const base = cofreBase().atual
    const materia = base.materias[0].id
    const depois = registrarSessao(base, { data: hoje, materiaId: materia, frente: 'nucleo', minutos: 25 })
    expect(desfazer(base, depois)(depois)).toBe(base)
    // Outro aparelho registrou caderno de erros no meio tempo.
    const comOutro = registrarSessao(depois, { data: hoje, materiaId: null, frente: 'erros', minutos: 40 })
    const volta = desfazer(base, depois)(comOutro)
    expect(volta.sessoes.map((s) => s.frente)).toEqual(['erros'])
    expect(volta.giro.marcacoes[materia]?.nucleo ?? 0).toBe(base.giro.marcacoes[materia]?.nucleo ?? 0)
    expect(volta.giro.errosMin).toBe((base.giro.errosMin ?? 0) + 40)
  })
})
