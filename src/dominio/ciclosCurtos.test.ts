import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../dados/inicial'
import { feitoHoje } from './blocosDoDia'
import { linhasDoGiro, metasDoGiro, passadaDaMateria, planoDoDia } from './giro'
import { filaDoDia, registrarSessao } from './sessoes'
import type { EstadoApp } from './tipos'

const HOJE = '2026-12-15'

const base = (passadaCurta: number | null = null): EstadoApp => {
  const e = estadoInicial()
  return {
    ...e,
    parametros: { ...e.parametros, passadaCurta },
    giro: { ...e.giro, inicio: '2026-12-14', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
  }
}

describe('passadas da matéria', () => {
  it('30 min com passadas de 10 = 3 passadas; 35 min = 3 (a sobra vai para a última)', () => {
    const f = { minimo: 30, ideal: 30, maximo: 30 }
    expect(passadaDaMateria(0, f, 10)).toMatchObject({ atual: 1, total: 3, feitas: 0 })
    expect(passadaDaMateria(10, f, 10)).toMatchObject({ atual: 2, total: 3, feitas: 1 })
    expect(passadaDaMateria(30, f, 10, 'minimo')).toMatchObject({ atual: 3, total: 3, feitas: 3 })
    expect(passadaDaMateria(0, { minimo: 35, ideal: 60, maximo: 80 }, 10)).toMatchObject({ total: 3, alvo: 'minimo' })
    // 7 min feitos: faltam 28 (10 e 18), então a próxima é a 2ª de 3
    expect(passadaDaMateria(7, { minimo: 35, ideal: 60, maximo: 80 }, 10)).toMatchObject({ atual: 2, total: 3 })
    // batido o mínimo, a contagem segue rumo ao ideal
    expect(passadaDaMateria(35, { minimo: 35, ideal: 60, maximo: 80 }, 10)).toMatchObject({ atual: 5, total: 6, alvo: 'ideal' })
  })
})

describe('Prefiro ciclos curtos', () => {
  it('não muda as metas das matérias', () => {
    const a = metasDoGiro(base())
    const b = metasDoGiro(base(10))
    expect([...b.entries()]).toEqual([...a.entries()])
  })

  it('o dia vem em passadas do tamanho escolhido, passando por mais matérias', () => {
    const e = base(10)
    const linhas = linhasDoGiro(e)
    const plano = planoDoDia(e, 2, linhas)
    const normal = planoDoDia(base(), 2, linhas)
    expect(plano.passada).toBe(10)
    expect(plano.passadas.length).toBeGreaterThan(0)
    expect(plano.passadas.every((x) => x.minutos < 20 && x.minutos > 0)).toBe(true)
    // mesmo total de inéditas, espalhado em mais matérias
    expect(plano.passadas.reduce((s, x) => s + x.minutos, 0)).toBe(normal.materias.reduce((s, x) => s + x.minutos, 0))
    expect(plano.materias.length).toBeGreaterThanOrEqual(normal.materias.length)
    // a primeira volta passa por matérias diferentes antes de repetir
    const ids = plano.passadas.slice(0, Math.min(plano.passadas.length, linhas.length)).map((x) => x.materia.id)
    expect(new Set(ids).size).toBe(ids.length)
    // núcleo + cauda fecham a passada
    for (const x of plano.passadas) expect(x.nucleo + x.cauda).toBe(x.minutos)
  })

  it('no máximo 5 matérias no dia e nenhuma passada curta demais sobrando', () => {
    const e = base(10)
    const linhas = linhasDoGiro(e)
    const plano = planoDoDia(e, 8, linhas)
    expect(new Set(plano.passadas.map((x) => x.materia.id)).size).toBeLessThanOrEqual(5)
    expect(plano.materias.length).toBeLessThanOrEqual(5)
    // só a última passada de cada matéria pode passar do tamanho (sobra junta), e nenhuma fica abaixo dele
    for (const m of plano.materias) {
      const doMat = plano.passadas.filter((x) => x.materia.id === m.materia.id)
      const ultima = doMat[doMat.length - 1]
      for (const x of doMat) if (x !== ultima) expect(x.minutos).toBeLessThanOrEqual(10)
    }
  })

  it('sem ciclos curtos: no máximo 5 matérias e passadas de até 60 min', () => {
    const e = base()
    const plano = planoDoDia(e, 10, linhasDoGiro(e))
    expect(new Set(plano.materias.map((m) => m.materia.id)).size).toBeLessThanOrEqual(5)
    for (const x of plano.passadas) expect(x.minutos).toBeLessThanOrEqual(60)
  })

  it('a fila mostra "Passada k de n" e, depois de registrar, vai para outra matéria', () => {
    let e = base(10)
    const fila = () => {
      const linhas = linhasDoGiro(e)
      const f = feitoHoje(e.sessoes, HOJE)
      return filaDoDia(planoDoDia(e, 2, linhas, f.ineditas, f), [], undefined)
    }
    const [x] = fila()
    expect(x.minutos).toBe(10)
    expect(x.passada).toMatchObject({ atual: 1 })
    expect(x.detalhe).toMatch(/^Passada 1 de \d+ rumo ao mínimo/)
    e = registrarSessao(e, { data: HOJE, materiaId: x.materiaId!, frente: x.frente, minutos: 10 })
    const [y] = fila()
    expect(y.materiaId).not.toBe(x.materiaId)
    // a matéria registrada volta mais tarde, na passada 2
    const volta = fila().find((z) => z.materiaId === x.materiaId)
    if (volta) expect(volta.passada).toMatchObject({ atual: 2 })
  })

  it('desligado, o plano fica como antes', () => {
    const e = base()
    const plano = planoDoDia(e, 2, linhasDoGiro(e))
    expect(plano.passada).toBeNull()
    expect(plano.passadas).toEqual([])
  })
})
