import { describe, expect, it } from 'vitest'
import { ligacoesFracasDaProva, tirarLigacoesFracas, aplicarEmprestimos, desfazerEmprestimo, sugerirEmprestimos, aproveitarProvas, fontesDeProvas, lerLigacoes, promptDeLigacao, religarProva } from './reaproveitarProvas'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import type { EstadoApp } from './tipos'
import type { ProvaAnterior } from './provasAnteriores'
import type { Cofre } from './planos'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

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
    const r = religarProva(destino, origem, origem.provasAnteriores![0], HOJE_TESTE)
    expect(r.linhas.find((l) => l.nOrigem === 1)?.n).toBe(1)
    expect(r.linhas.find((l) => l.nOrigem === 2)?.n).toBe(2)
    expect(r.linhas.find((l) => l.nOrigem === 3)?.n).toBeNull()
  })
  it('traz a prova, mostra as questões sem lugar e não mexe na origem', () => {
    const antes = JSON.stringify(origem)
    const r = aproveitarProvas(destino, origem, [{ id: 'p1' }], { hoje: HOJE_TESTE })
    expect(r.entraram).toBe(1)
    expect(r.questoesSemLugar).toBe(1)
    const p = r.estado.provasAnteriores![0]
    expect(p.contagens).toEqual({ 1: 4, 2: 3 })
    expect(p.semClassificacao?.ignoradas).toBe(1)
    expect(JSON.stringify(origem)).toBe(antes)
  })
  it('a mesma prova não conta duas vezes', () => {
    const um = aproveitarProvas(destino, origem, [{ id: 'p1' }], { hoje: HOJE_TESTE })
    const dois = aproveitarProvas(um.estado, origem, [{ id: 'p1' }], { hoje: HOJE_TESTE })
    expect(dois.entraram).toBe(0)
    expect(dois.estado.provasAnteriores).toHaveLength(1)
  })
  it('escolha manual resolve a linha sem lugar', () => {
    const r = aproveitarProvas(destino, origem, [{ id: 'p1', escolhas: { 2: 1 } }], { hoje: HOJE_TESTE })
    expect(r.estado.provasAnteriores![0].contagens[1]).toBe(5)
  })
  it('sugere primeiro o plano da mesma banca e lê a resposta da IA', () => {
    const c: Cofre = { atual: destino, outros: [origem] }
    expect(fontesDeProvas(c)[0].mesmaBanca).toBe(true)
    expect(promptDeLigacao(destino, [{ id: 2, materia: 'Português', texto: 'x' }])).toContain('L2 | Português | x')
    expect(lerLigacoes(destino, 'L2: 1.2\nL3: -\nL4: 9.9').escolhas).toEqual({ 2: 2, 3: null })
  })
})

describe('mesmo plano, vários concursos', () => {
  const base = plano('c', 'TRT 8', ['Crase e acentuação gráfica', 'Concordância verbal e nominal'], [prova('p1', { 1: 6, 2: 4 })])
  const e: typeof base = {
    ...base,
    editalItens: [
      { ...base.editalItens[0], edital: 'Só TRT 8' },
      { ...base.editalItens[1], edital: 'Só TRT 8' },
      { n: 3, bloco: '', materiaId: 'mat-x', item: 'Acentuação gráfica e uso da crase', edital: 'Só TRT 23' },
      { n: 4, bloco: '', materiaId: 'mat-x', item: 'Tema inédito sem parecido nenhum', edital: 'Só TRT 23' },
    ],
  }
  it('sugere o item parecido de outro concurso e deixa o inédito sem lugar', () => {
    const l = sugerirEmprestimos(e)
    expect(l.find((x) => x.n === 3)?.de).toBe(1)
    expect(l.find((x) => x.n === 4)?.de).toBeNull()
  })
  it('o item novo herda a incidência sem somar prova nenhuma e dá para desfazer', () => {
    const r = aplicarEmprestimos(e, sugerirEmprestimos(e), undefined, { hoje: HOJE_TESTE })
    expect(r.ligados).toBe(1)
    expect(r.estado.provasAnteriores).toHaveLength(1)
    expect(r.estado.editalItens.find((i) => i.n === 3)?.incid).toBe(6)
    expect(r.estado.editalItens.find((i) => i.n === 1)?.incid).toBe(6)
    expect(sugerirEmprestimos(r.estado)).toHaveLength(1)
    const d = desfazerEmprestimo(r.estado, 3, HOJE_TESTE)
    expect(d.editalItens.find((i) => i.n === 3)?.incid ?? 0).toBe(0)
  })
  it('escolha manual vale mais que a sugestão', () => {
    const r = aplicarEmprestimos(e, sugerirEmprestimos(e), { 4: 2 }, { hoje: HOJE_TESTE })
    expect(r.estado.editalItens.find((i) => i.n === 4)?.incid).toBe(4)
  })
})



describe('ligação baixa em matéria diferente só sugere', () => {
  const mat = (id: string, nome: string) => ({ ...estadoInicial().materias[0], id, nome })
  const origem = (() => {
    const b = estadoInicial()
    const ms = [mat('dc', 'Direito Constitucional'), mat('da', 'Direito Administrativo')]
    return {
      ...b, planoId: 'o', parametros: { ...b.parametros, concurso: 'TRT 5' }, materias: ms, provas: [],
      editalItens: [
        { n: 1, bloco: '', materiaId: 'dc', item: 'Controle de constitucionalidade: sistemas difuso e concentrado', edital: '' },
        { n: 2, bloco: '', materiaId: 'dc', item: 'Competências da União, dos Estados e dos Municípios', edital: '' },
        { n: 3, bloco: '', materiaId: 'da', item: 'Ato administrativo: elementos e requisitos de validade; classificação; formação e efeitos', edital: '' },
      ],
      provasAnteriores: [prova('p1', { 1: 1, 2: 1, 3: 1 }, { total: 28 })],
    } as EstadoApp
  })()
  const destino = (() => {
    const b = estadoInicial()
    const ms = [mat('dh', 'Noções de Direitos Humanos'), mat('gp', 'Noções de Gestão de Pessoas'), mat('rl', 'Matemática e Raciocínio lógico')]
    return {
      ...b, planoId: 'd', parametros: { ...b.parametros, concurso: 'TRT 23' }, materias: ms, provas: [],
      editalItens: [
        { n: 1, bloco: '', materiaId: 'dh', item: 'Controle de convencionalidade', edital: '' },
        { n: 2, bloco: '', materiaId: 'gp', item: 'Gestão por competências', edital: '' },
        { n: 3, bloco: '', materiaId: 'rl', item: 'Formação de conceitos', edital: '' },
      ],
      provasAnteriores: [],
    } as EstadoApp
  })()
  it('começa em “deixar de fora”, com o candidato só como sugestão', () => {
    const r = religarProva(destino, origem, origem.provasAnteriores![0], HOJE_TESTE)
    for (const l of r.linhas) {
      expect(l.outraMateria).toBe(true)
      expect(l.automatica).toBe(false)
    }
    expect(r.linhas.some((l) => l.n !== null)).toBe(true)
    const res = aproveitarProvas(destino, origem, [{ id: 'p1' }], { hoje: HOJE_TESTE })
    expect(res.entraram).toBe(0) // nada casou de verdade: nenhuma ligação vira contagem sozinha
    expect(res.ignoradas[0].motivo).toContain('nenhum assunto')
  })
  it('a escolha da pessoa vale', () => {
    const res = aproveitarProvas(destino, origem, [{ id: 'p1', escolhas: { 0: 1 } }], { hoje: HOJE_TESTE })
    expect(res.estado.provasAnteriores![0].contagens).toEqual({ 1: 1 })
    expect(res.estado.provasAnteriores![0].confianca?.[1]).toBe(1)
  })
  it('prova já trazida com ligação fraca é achada e corrigida', () => {
    const fraca = { ...destino, provasAnteriores: [{ ...prova('x1', { 1: 1, 2: 2 }), versaoPrompt: 'reaproveitada-v1/x', confianca: { 1: 0.4, 2: 1 } }] } as EstadoApp
    expect(ligacoesFracasDaProva(fraca.provasAnteriores![0])).toEqual([1])
    const r = tirarLigacoesFracas(fraca, 'x1', HOJE_TESTE)
    expect(r.provasAnteriores![0].contagens).toEqual({ 2: 2 })
    expect(r.provasAnteriores![0].semClassificacao?.ignoradas).toBe(1)
  })
})
