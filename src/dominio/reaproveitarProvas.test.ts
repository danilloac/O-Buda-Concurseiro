import { describe, expect, it } from 'vitest'
import { aproveitarProvas, fontesDeProvas, lerLigacoes, promptDeLigacao, religarProva } from './reaproveitarProvas'
import { estadoInicial } from '../dados/inicial'
import type { EstadoApp } from './tipos'
import type { ProvaAnterior } from './provasAnteriores'
import type { Cofre } from './planos'

function plano(id: string, concurso: string, itens: string[], provas: ProvaAnterior[] = []): EstadoApp {
  const base = estadoInicial()
  const m = { ...base.materias[0], id: 'mat-x', nome: 'Português' }
  return {
    ...base,
    planoId: id,
    parametros: { ...base.parametros, concurso },
    materias: [m],
    provas: [{ ...base.provas[0], nome: concurso, banca: 'FCC' }],
    editalItens: itens.map((t, i) => ({ n: i + 1, bloco: '', materiaId: m.id, item: t, edital: '' })),
    provasAnteriores: provas,
  }
}
const prova = (id: string, contagens: Record<number, number>, extra: Partial<ProvaAnterior> = {}): ProvaAnterior => ({
  id, concurso: 'TRT 8 2022', orgao: 'TRT 8', cargo: 'Analista', banca: 'FCC', data: '2022-05-01', total: 10, anuladas: 0, fonte: 'colada', contagens, ...extra,
})

describe('reaproveitar provas entre planos', () => {
  const origem = plano('a', 'TRT 8', ['Crase e acentuação gráfica', 'Concordância verbal e nominal', 'Assunto raro exclusivo de leitura'], [prova('p1', { 1: 4, 2: 3, 3: 1 })])
  const destino = plano('b', 'TRT 23', ['Acentuação gráfica e crase', 'Concordância nominal e verbal'])

  it('religa pelo texto e deixa o resto para conferir', () => {
    const r = religarProva(destino, origem, origem.provasAnteriores![0])
    expect(r.linhas.find((l) => l.nOrigem === 1)?.n).toBe(1)
    expect(r.linhas.find((l) => l.nOrigem === 2)?.n).toBe(2)
    expect(r.linhas.find((l) => l.nOrigem === 3)?.n).toBeNull()
  })
  it('traz a prova, mostra as questões sem lugar e não mexe na origem', () => {
    const antes = JSON.stringify(origem)
    const r = aproveitarProvas(destino, origem, [{ id: 'p1' }])
    expect(r.entraram).toBe(1)
    expect(r.questoesSemLugar).toBe(1)
    const p = r.estado.provasAnteriores![0]
    expect(p.contagens).toEqual({ 1: 4, 2: 3 })
    expect(p.semClassificacao?.ignoradas).toBe(1)
    expect(JSON.stringify(origem)).toBe(antes)
  })
  it('a mesma prova não conta duas vezes', () => {
    const um = aproveitarProvas(destino, origem, [{ id: 'p1' }])
    const dois = aproveitarProvas(um.estado, origem, [{ id: 'p1' }])
    expect(dois.entraram).toBe(0)
    expect(dois.estado.provasAnteriores).toHaveLength(1)
  })
  it('escolha manual resolve a linha sem lugar', () => {
    const r = aproveitarProvas(destino, origem, [{ id: 'p1', escolhas: { 2: 1 } }])
    expect(r.estado.provasAnteriores![0].contagens[1]).toBe(5)
  })
  it('sugere primeiro o plano da mesma banca e lê a resposta da IA', () => {
    const c: Cofre = { atual: destino, outros: [origem] }
    expect(fontesDeProvas(c)[0].mesmaBanca).toBe(true)
    expect(promptDeLigacao(destino, [{ id: 2, materia: 'Português', texto: 'x' }])).toContain('L2 | Português | x')
    expect(lerLigacoes(destino, 'L2: 1.2\nL3: -\nL4: 9.9').escolhas).toEqual({ 2: 2, 3: null })
  })
})
