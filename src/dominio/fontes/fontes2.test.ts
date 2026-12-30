import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import type { EstadoApp } from '../tipos'
import { avisosDaSerie, pareceDesempenhoPessoal } from './avisos'
import { compararFontes, composicaoDasArvores, validarArvores } from './comparar'
import { incidenciaDasFontes } from './incidencia'
import { lerArvore } from './leitor'
import { dividirEmBlocos, planoDeFiltros, serieDoPlano } from './lote'
import { decidirNos, lerRespostaPendencias, pendenciasDasFontes, promptPendencias, removerDecisao } from './pendencias'
import { conferir } from './reconciliar'
import { filtrosVazios, fontesVazias, importar, novaSerie } from './serie'
import type { EstadoFontes } from './tipos'

const HOJE = '2026-12-30'
const e0 = estadoInicial()
const ed = e0.editalItens[0]?.edital ?? ('TRT' as never)
const estado = (fontes?: EstadoFontes): EstadoApp => ({
  ...e0,
  materias: [{ ...e0.materias[0], id: 'port', nome: 'Língua Portuguesa' }, { ...e0.materias[1], id: 'redes', nome: 'Redes de Computadores' }],
  editalItens: [
    { n: 1, bloco: '', materiaId: 'port', item: 'Crase', edital: ed },
    { n: 2, bloco: '', materiaId: 'port', item: 'Pontuação', edital: ed },
    { n: 3, bloco: '', materiaId: 'redes', item: 'IPv6', edital: ed },
  ],
  equivalencias: {},
  provasAnteriores: [],
  fontes,
})
const T = (c: number, p: number, r: number) => `Língua Portuguesa (${c + p})\n  Crase (${c})\n  Pontuação (${p})\nTI - Redes de Computadores (${r})\n  IPv6 (${r - 2})\n  Roteamento Dinâmico (2)`
const serie = (id: string, extra = {}) => novaSerie(id, { ...filtrosVazios(), anuladas: 'incluidas', escopo: 'conteudo-completo', ...extra }, HOJE, id)
const pedido = (serieId: string, ano: string, t: string, completa: boolean | null = true) => {
  const a = lerArvore(t)
  return { serieId, periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, capturadoEm: HOJE, hoje: HOJE, arvore: a, conferencia: conferir(a), texto: t, arvoreCompleta: completa }
}
const comAnos = (anos: [string, string][], s = serie('s1')) => {
  let f: EstadoFontes = { ...fontesVazias(), series: [s] }
  for (const [a, t] of anos) f = importar(f, pedido(s.id, a, t)).fontes
  return { ...f, efetiva: { modo: 'arvores' as const, serieIds: [s.id], desde: HOJE } }
}

describe('pendências, decisão em lote e prompt de IA', () => {
  const f = comAnos([['2025', T(30, 20, 40)]])
  it('lista o nó sem equivalência com a contagem; decidir e desfazer', () => {
    const e = estado(f)
    const { lista, questoes } = pendenciasDasFontes(e, f, HOJE)
    expect(lista.map((p) => [p.nome, p.contagem])).toEqual([['Roteamento Dinâmico', 2]])
    expect(questoes).toBe(2)
    const f2 = decidirNos(f, [lista[0].noId], { destino: 'item', n: 3, item: 'IPv6' })
    expect(pendenciasDasFontes(estado(f2), f2, HOJE).lista).toHaveLength(0)
    expect(pendenciasDasFontes(estado(removerDecisao(f2, lista[0].noId)), removerDecisao(f2, lista[0].noId), HOJE).lista).toHaveLength(1)
  })
  it('prompt só com os pendentes, sem pedir contagem; resposta validada por id e item', () => {
    const e = estado(f)
    const { lista } = pendenciasDasFontes(e, f, HOJE)
    const { texto, ids } = promptPendencias(e, lista)
    expect(texto).toContain('P1 | TI - Redes de Computadores > Roteamento Dinâmico')
    expect(texto).not.toContain('Crase |')
    const r = lerRespostaPendencias('```json\n[{"id":"P1","destino":3,"justificativa":"mesmo"},{"id":"P9","destino":3},{"id":"P1","destino":"fora"}]\n```', ids, e)
    expect(r[0].destino).toEqual({ destino: 'item', n: 3, item: 'IPv6' })
    expect(r[1].rejeitada).toMatch(/lista/)
    expect(r[2].rejeitada).toMatch(/repetido/)
    expect(lerRespostaPendencias('[{"id":"P1","destino":99}]', ids, e)[0].rejeitada).toMatch(/não existe/)
    expect(lerRespostaPendencias('lixo', ids, e)).toEqual([])
  })
})

describe('lote, filtros e avisos', () => {
  it('divide por cabeçalho com marca e não confunde número solto com ano', () => {
    const b = dividirEmBlocos(`=== 2023 ===\n${T(1, 1, 5)}\n=== 2024 ===\nCrase (2025)\n# 2025\n${T(2, 2, 6)}`)
    expect(b.map((x) => x.rotulo)).toEqual(['2023', '2024', '2025'])
    expect(b[1].texto).toBe('Crase (2025)')
    expect(dividirEmBlocos('Português (10)\n2025\n')).toHaveLength(0)
  })
  it('planejar filtros: nome, checklist sem inventar controle e anos que faltam', () => {
    const p = { concurso: 'TRT', banca: 'FCC', orgaos: ['TRT 4'], cargos: [], area: 'TI', anos: [2024, 2025] }
    let f = fontesVazias()
    expect(planoDeFiltros(p, f).anosFaltando).toEqual([2024, 2025])
    const { fontes, serie: s } = serieDoPlano(f, p, HOJE)
    f = importar(fontes, pedido(s.id, '2024', T(1, 1, 5))).fontes
    const plano = planoDeFiltros(p, f)
    expect(plano.nomeSerie).toBe('FCC · TRT 4 · TI')
    expect(plano.anosFaltando).toEqual([2025])
    expect(plano.checklist.join(' ')).toContain('Não marque "remover questões anuladas"')
    expect(serieDoPlano(f, p, HOJE).fontes.series).toHaveLength(1)
  })
  it('T11 planilha de acertos; T13/T44/T22 limites da série', () => {
    expect(pareceDesempenhoPessoal('Matéria\tTópico\tAcertos\tErros\nPort\tCrase\t10\t2')).toBe(true)
    expect(pareceDesempenhoPessoal('- [Direito](https://x)\n  3 (1.04%)')).toBe(false)
    const a = avisosDaSerie(serie('x', { bancas: ['FCC', 'FGV'], anuladas: 'excluidas', amostragem: 'cortada' }))
    expect(a.join(' ')).toMatch(/2 bancas/)
    expect(a.join(' ')).toMatch(/restrita/)
    expect(a.join(' ')).toMatch(/corte/)
  })
})

describe('comparabilidade, comparar, validação e composição', () => {
  it('T22 séries com filtros diferentes não se misturam', () => {
    const s1 = serie('s1')
    const s2 = serie('s2', { bancas: ['FGV'] })
    let f: EstadoFontes = { ...fontesVazias(), series: [s1, s2] }
    f = importar(f, pedido('s1', '2024', T(10, 10, 20))).fontes
    f = importar(f, pedido('s1', '2025', T(10, 10, 20))).fontes
    f = importar(f, pedido('s2', '2023', T(50, 5, 20))).fontes
    const r = incidenciaDasFontes(estado({ ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } }), HOJE)
    expect(r.instantaneos).toHaveLength(2)
    expect(r.descartados).toHaveLength(1)
    expect(r.descartados[0].motivo).toMatch(/filtros diferentes/)
  })
  it('T20 comparar mostra as duas partes lado a lado sem somar', () => {
    const f = comAnos([['2025', T(30, 20, 40)]])
    const c = compararFontes(estado(f), HOJE)
    const crase = c.linhas.find((l) => l.n === 1)!
    expect(crase.arvores).toBeCloseTo(0.6, 5)
    expect(crase.provas).toBeNull()
    expect(c.periodosArvores).toBe(1)
  })
  it('T32 backtest temporal: sem períodos suficientes ou empate 0/0 não valida', () => {
    const poucos = incidenciaDasFontes(estado(comAnos([['2024', T(10, 10, 20)], ['2025', T(10, 10, 20)]])), HOJE)
    expect(validarArvores(poucos).situacao).toBe('nao-validada')
    const iguais = incidenciaDasFontes(estado(comAnos([['2022', T(10, 10, 20)], ['2023', T(10, 10, 20)], ['2024', T(10, 10, 20)], ['2025', T(10, 10, 20)]])), HOJE)
    const v = validarArvores(iguais)
    expect(v.periodosDeTeste).toBe(3)
    expect(v.situacao).toBe('nao-validada')
    expect(v.motivo).toMatch(/Empate/)
  })
  it('backtest valida quando a recência prevê melhor', () => {
    const anos: [string, string][] = [['2018', T(50, 10, 20)], ['2019', T(50, 10, 20)], ['2020', T(50, 10, 20)], ['2021', T(10, 50, 20)], ['2022', T(10, 50, 20)], ['2023', T(10, 50, 20)], ['2024', T(10, 50, 20)], ['2025', T(10, 50, 20)]]
    const r = incidenciaDasFontes(estado(comAnos(anos)), HOJE)
    const v = validarArvores(r)
    expect(v.periodosDeTeste).toBeGreaterThanOrEqual(3)
    expect(v.erroRecencia!).toBeLessThan(v.erroHistorico!)
    expect(v.situacao).toBe('validada')
  })
  it('T29/T30/T35 composição só com conteúdo completo e matérias resolvidas; árvore só de TI não infere a prova', () => {
    const f = comAnos([['2025', T(30, 20, 50)]])
    const e = estado(f)
    const c = composicaoDasArvores(e, f, HOJE)
    expect(c.aplicavel).toBe(true)
    expect(c.linhas.map((l) => [l.materiaId, l.questoes]).sort()).toEqual([['port', 50], ['redes', 50]])
    expect(c.linhas[0].participacao).toBeCloseTo(0.5, 5)
    const restrita = comAnos([['2025', T(30, 20, 50)]], serie('s1', { escopo: 'restrito' }))
    expect(composicaoDasArvores(e, restrita, HOJE).aplicavel).toBe(false)
    const incompleta = { ...f, instantaneos: f.instantaneos.map((i) => ({ ...i, arvoreCompleta: null })) }
    expect(composicaoDasArvores(e, incompleta, HOJE).aplicavel).toBe(false)
    const comPendente = comAnos([['2025', `${T(30, 20, 50)}\nDireito Penal (9)\n  Dolo (9)`]])
    expect(composicaoDasArvores(e, comPendente, HOJE).motivo).toMatch(/Direito Penal/)
  })
})
