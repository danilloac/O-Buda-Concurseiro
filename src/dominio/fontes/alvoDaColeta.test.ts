// Órgão e cargo do alvo: sugestões do cadastro, gravação num lugar só, sem ligar a semelhança nem mexer na previsão (dados sintéticos).
import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../../dados/inicial'
import { alvoSugerido } from '../planejarFontes'
import { criterioPadrao } from '../provasAnteriores'
import type { EstadoApp } from '../tipos'
import { gravarAlvoDaColeta, sugestoesDoAlvo } from './alvoDaColeta'

const HOJE = '2026-12-30'
const base = (nome: string, extra: Partial<EstadoApp> = {}): EstadoApp => ({ ...estadoInicial(), parametros: { ...estadoInicial().parametros, concurso: nome }, provas: [{ id: 'p', nome, banca: 'FCC', data: '2027-03-01' }], ...extra })

describe('sugestões do cadastro', () => {
  it('nome tipo sigla + número sugere o órgão; nome livre não sugere nada', () => {
    expect(sugestoesDoAlvo(base('TRT 8')).orgao.map((o) => o.valor)).toEqual(['TRT 8'])
    expect(sugestoesDoAlvo(base('Concurso Sintético 2027 de Tribunais')).orgao).toEqual([])
    expect(sugestoesDoAlvo(base('TRT 8')).cargo).toEqual([])
  })
})

describe('gravarAlvoDaColeta', () => {
  it('com critério gravado: muda só o alvo, não liga a semelhança e não mexe em mais nada', () => {
    const e = base('TRT 8', { criterioProvas: criterioPadrao('FCC') })
    const r = gravarAlvoDaColeta(e, { orgao: 'TRT 8', cargo: 'Analista' }, HOJE)
    expect(r.criterioProvas!.alvo).toEqual({ banca: 'FCC', orgao: 'TRT 8', cargo: 'Analista' })
    expect(r.criterioProvas!.semelhanca).toBe(false)
    expect({ ...r.criterioProvas!, alvo: e.criterioProvas!.alvo }).toEqual(e.criterioProvas)
    expect(r.editalItens).toBe(e.editalItens)
    expect(r.fontes?.alvoManual).toBeUndefined()
    expect(alvoSugerido(r, HOJE)).toMatchObject({ orgao: 'TRT 8', cargo: 'Analista' })
  })
  it('sem critério gravado: não cria um (mudaria contas); vai para fontes.alvoManual e aparece nas telas', () => {
    const e = base('TRT 8')
    const r = gravarAlvoDaColeta(e, { orgao: 'TRT 8' }, HOJE)
    expect(r.criterioProvas).toBeUndefined()
    expect(r.fontes?.alvoManual).toEqual({ orgao: 'TRT 8' })
    expect(alvoSugerido(r, HOJE).orgao).toBe('TRT 8')
    expect(gravarAlvoDaColeta(r, { cargo: 'Analista' }, HOJE).fontes?.alvoManual).toEqual({ orgao: 'TRT 8', cargo: 'Analista' })
  })
  it('um lugar só: quando o critério passa a existir, o valor de alvoManual sai', () => {
    const e = base('TRT 8')
    const manual = gravarAlvoDaColeta(e, { orgao: 'TRT 8' }, HOJE)
    const r = gravarAlvoDaColeta({ ...manual, criterioProvas: criterioPadrao('FCC') }, { cargo: 'Analista' }, HOJE)
    expect(r.fontes?.alvoManual).toBeUndefined()
    expect(r.criterioProvas!.alvo).toMatchObject({ cargo: 'Analista' })
  })
  it('com a semelhança ligada ela continua ligada (e a tela avisa antes)', () => {
    const e = base('TRT 8', { criterioProvas: { ...criterioPadrao('FCC'), semelhanca: true } })
    const r = gravarAlvoDaColeta(e, { orgao: 'TRT 8' }, HOJE)
    expect(r.criterioProvas!.semelhanca).toBe(true)
    expect(r.criterioProvas!.alvo.orgao).toBe('TRT 8')
  })
})
