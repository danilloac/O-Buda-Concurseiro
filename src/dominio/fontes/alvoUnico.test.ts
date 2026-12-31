// F7/F9/F10: alvo único, precedência, divergência, contexto por concurso. Dados sintéticos.
import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../../dados/inicial'
import type { EstadoApp } from '../tipos'
import { gravarAlvoDaColeta, gravarContextoDaColeta } from './alvoDaColeta'
import { resolverAlvo } from './alvoUnico'
import { fontesVazias } from './serie'
import { alvoSugerido } from '../planejarFontes'

const HOJE = '2026-12-30'
const prova = (id: string, nome: string, banca: string) => ({ id, nome, banca, data: '2027-05-01' }) as never
const base = (extra: Partial<EstadoApp> = {}): EstadoApp => ({ ...estadoInicial(), parametros: { ...estadoInicial().parametros, concurso: 'TRT 8' }, provas: [prova('p1', 'TRT 8', 'FCC')], ...extra })

describe('alvo único (F7)', () => {
  it('sem nada: desconhecido, nunca inventa', () => {
    const r = resolverAlvo({ ...estadoInicial(), provas: [] }, HOJE)
    expect(r.orgao.origem).toBe('desconhecido'); expect(r.cargo.valor).toBe(''); expect(r.banca.origem).toBe('desconhecido')
  })
  it('banca vem do cadastro; sugestão de órgão não vira valor', () => {
    const r = resolverAlvo(base(), HOJE)
    expect(r.banca).toMatchObject({ valor: 'FCC', origem: 'cadastro' })
    expect(r.orgao.valor).toBe('')
    expect(alvoSugerido(base(), HOJE).orgao).toBe('')
  })
  it('legado preservado: alvoManual e criterioProvas.alvo são lidos; criterioProvas vence alvoManual e a divergência aparece', () => {
    const e = base({ fontes: { ...fontesVazias(), alvoManual: { orgao: 'TRT 9' } } as never })
    expect(resolverAlvo(e, HOJE).orgao).toMatchObject({ valor: 'TRT 9', origem: 'confirmado' })
    const c = { ...e, criterioProvas: { filtro: { bancas: [], cargos: [], orgaos: [], areas: [], anos: [] }, recencia: false, meiaVidaAnos: 3, semelhanca: false, alvo: { orgao: 'TRT 8', banca: 'FCC', cargo: 'AJ' } } as never }
    const r = resolverAlvo(c, HOJE)
    expect(r.orgao.valor).toBe('TRT 8'); expect(r.orgao.divergentes[0].valor).toBe('TRT 9'); expect(r.divergente).toBe(true)
    expect(alvoSugerido(c, HOJE)).toMatchObject({ orgao: 'TRT 8', cargo: 'AJ', banca: 'FCC' })
  })
  it('confirmado nunca é sobrescrito por inferido (preencher só o vazio)', () => {
    const e = gravarAlvoDaColeta(base(), { orgao: 'TRT 8' }, HOJE)
    expect(resolverAlvo(e, HOJE).orgao.valor).toBe('TRT 8')
  })
})

describe('contexto da coleta (F9)', () => {
  const dois = () => base({ provas: [prova('p1', 'TRT 8', 'FCC'), prova('p2', 'TJ SP', 'VUNESP')] })
  it('bancas diferentes: agregado sem banca e precisa escolher', () => {
    const r = resolverAlvo(dois(), HOJE)
    expect(r.contexto.precisaEscolher).toBe(true); expect(r.banca.valor).toBe(''); expect(r.banca.divergentes).toHaveLength(2)
  })
  it('mesma banca: agregado aplicável sem escolher', () => {
    const r = resolverAlvo(base({ provas: [prova('p1', 'A', 'FCC'), prova('p2', 'B', 'FCC')] }), HOJE)
    expect(r.contexto.precisaEscolher).toBe(false); expect(r.banca.valor).toBe('FCC')
  })
  it('concurso individual: banca e alvo próprios, sem misturar com o outro', () => {
    let e = gravarContextoDaColeta(dois(), { tipo: 'concurso', provaId: 'p2' })
    e = gravarAlvoDaColeta(e, { orgao: 'TJ SP', cargo: 'Escrevente' }, HOJE)
    const r = resolverAlvo(e, HOJE)
    expect(r.banca.valor).toBe('VUNESP'); expect(r.orgao.valor).toBe('TJ SP'); expect(r.cargo.valor).toBe('Escrevente')
    const agg = resolverAlvo(gravarContextoDaColeta(e, { tipo: 'plano' }), HOJE)
    expect(agg.orgao.valor).toBe(''); expect(e.criterioProvas).toEqual(dois().criterioProvas)
  })
  it('concurso escolhido que deixou de existir volta ao plano', () => {
    const e = gravarContextoDaColeta(dois(), { tipo: 'concurso', provaId: 'xx' })
    expect(resolverAlvo(e, HOJE).contexto.efetivo.tipo).toBe('plano')
  })
  it('N3: com um concurso escolhido, as sugestões são só dele', () => {
    const e = gravarContextoDaColeta(base({ provas: [prova('p1', 'TRT 8', 'FCC'), prova('p2', 'TJPB', 'FGV')] }), { tipo: 'concurso', provaId: 'p2' })
    expect(resolverAlvo(e, HOJE).orgao.sugestoes.map((x) => x.valor)).toEqual(['TJPB'])
  })
})

describe('N3 nas telas: sugestoesDoAlvo respeita o concurso escolhido', () => {
  it('PreencherAlvo e Planejar coleta usam esta função', async () => {
    const { sugestoesDoAlvo } = await import('./alvoDaColeta')
    const e = gravarContextoDaColeta(base({ provas: [prova('p1', 'TRT 8', 'FCC'), prova('p2', 'TJPB', 'FGV')] }), { tipo: 'concurso', provaId: 'p2' })
    expect(sugestoesDoAlvo(e, '').orgao.map((x) => x.valor)).toEqual(['TJPB'])
    expect(sugestoesDoAlvo(gravarContextoDaColeta(e, { tipo: 'plano' }), '').orgao.map((x) => x.valor)).toContain('TRT 8')
  })
})
