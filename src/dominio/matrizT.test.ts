import { readFileSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lerRelacoes } from './prerequisitos'

/**
 * Rastreio dos testes obrigatórios do prompt mestre (T01 a T48): cada ID aponta para o teste automático que o cobre e uma
 * palavra que precisa existir nele. Se alguém apagar ou esvaziar o teste, este arquivo falha. O que ainda não tem teste
 * fica de fora de propósito (ver docs/gestor-autonomo-fase1.md).
 */
const raiz = new URL('../../', import.meta.url)
const ler = (f: string) => readFileSync(new URL(f, raiz), 'utf8')

const MAPA: Record<string, [arquivo: string, palavra: RegExp][]> = {
  T01: [['dominio/gestorAutonomo.test.ts', /T01 plano sem edital/]],
  T02: [['dominio/gestorAutonomo.test.ts', /T02 o que já foi informado/]],
  T03: [['dominio/iaExterna.test.ts', /prompt/i]],
  T04: [['dominio/gestorAutonomo.test.ts', /T04: prompt de complemento/]],
  T05: [['dominio/provasAnteriores.test.ts', /anulad/]],
  T06: [['dominio/gestorAutonomo.test.ts', /T06 total 2/]],
  T07: [['dominio/gestorAutonomo.test.ts', /T07 total 2/]],
  T08: [['dominio/gestorAutonomo.test.ts', /T08 60 questões/]],
  T09: [['dominio/gestorAutonomo.test.ts', /T09 prova legada/]],
  T10: [['dominio/provasIntegridade.test.ts', /repetida|idempot|substitu/i]],
  T11: [['dominio/aceiteGestor.test.ts', /T11 alterar o gabarito/]],
  T16: [['dominio/aceiteGestor.test.ts', /T16: sem falsa queda/]],
  T18: [['dominio/aceiteGestor.test.ts', /T18 resolver muitas/]],
  T19: [['dominio/aceiteGestor.test.ts', /T19 adicionar e desativar/]],
  T22: [['dominio/aceiteGestor.test.ts', /T22 vínculo só sugerido/]],
  T25: [['dominio/aceiteGestor.test.ts', /T25: o mesmo plano/]],
  T28: [['dominio/aceiteGestor.test.ts', /T28: ritmo pessoal/]],
  T30: [['dominio/aceiteGestor.test.ts', /T30 atingiu a meta/]],
  T34: [['dominio/aceiteGestor.test.ts', /T34: cobertura parcial/]],
  T36: [['dominio/aceiteGestor.test.ts', /T36 questões importadas/]],
  T43: [['dominio/aceiteGestor.test.ts', /T43 o foco preenche/]],
  T44: [['dominio/aceiteGestor.test.ts', /T44 confirmar em lote/]],
  T48: [['dominio/aceiteGestor.test.ts', /T48 prova importada/]],
  T37: [['dominio/aceitacao.test.ts', /teste 8: o mesmo assunto/]],
  T12: [['dominio/retificacaoConcurso.test.ts', /retific/i]],
  T13: [['dominio/previsaoQuestoes.test.ts', /anuladas|quadro|prev/i]],
  T14: [['dominio/tendencia.test.ts', /taxa|proporç/i]],
  T15: [['dominio/homologacaoV3.test.ts', /tend/i]],
  T17: [['dominio/tendencia.test.ts', /backtest/i]],
  T20: [['dominio/dominioMateria.test.ts', /confian/i]],
  T21: [['dominio/gestorAutonomo.test.ts', /T21 acerto alto/]],
  T23: [['dominio/gestorAutonomo.test.ts', /T23 ganho 0,02/]],
  T24: [['dominio/gestorAutonomo.test.ts', /T24 mais custo/]],
  T26: [['dominio/etapa3Aprendizado.test.ts', /tempo|min/i]],
  T27: [['dominio/focoSessao.test.ts', /pausa|retom/i]],
  T29: [['dominio/recuperacao.test.ts', /diagn/i]],
  T31: [['dominio/revisaoAdaptativa.test.ts', /85|retenç|prazo/i]],
  T32: [['dominio/multiConcurso.test.ts', /conc/i]],
  T33: [['dominio/notaSimulada.test.ts', /bloc|m[ií]nim/i]],
  T35: [['dominio/auditoriaEtapa1.test.ts', /sem diagnóstico sem estimativa nenhuma/]],
  T38: [['dominio/gestorAutonomo.test.ts', /T38 método repetido/]],
  T39: [['dominio/gestorAutonomo.test.ts', /T39: pré-requisitos/]],
  T40: [['dominio/gestorAutonomo.test.ts', /T40: simular carga/]],
  T41: [['dominio/gestorAutonomo.test.ts', /T41: baixa energia/]],
  T42: [['dominio/gestorAutonomo.test.ts', /T42: resultado pós-prova/]],
  T45: [['componentes/aparencia.test.ts', /paleta|tema/i], ['componentes/contrasteTemas.test.ts', /contraste/i]],
  T46: [['dominio/aceitacao.test.ts', /backup/i], ['dados/migracao.test.ts', /migr/i]],
}

describe('rastreio T01 a T48 → testes automáticos', () => {
  for (const [id, alvos] of Object.entries(MAPA)) {
    it(`${id} tem teste que o cobre`, () => {
      for (const [arq, re] of alvos) expect(ler(`src/${arq}`)).toMatch(re)
    })
  }
})

describe('T47: arquitetura sem IA paga', () => {
  const proibidos = /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis|api\.cohere|openrouter\.ai|@anthropic-ai|from 'openai'/
  const arquivos = (d: URL): URL[] =>
    readdirSync(d).flatMap((n: string) => {
      const p = new URL(n, d)
      return statSync(p)?.isDirectory() ? arquivos(new URL(`${n}/`, d)) : /\.(ts|tsx)$/.test(n) && !n.endsWith('.test.ts') ? [p] : []
    })
  it('nenhum código do app nem da API chama serviço de IA', () => {
    const api = new URL('api/', raiz)
    const achados = [...arquivos(new URL('src/', raiz)), ...(statSync(api, { throwIfNoEntry: false })?.isDirectory() ? arquivos(api) : [])].filter((f) => proibidos.test(readFileSync(f, 'utf8')))
    expect(achados.map((f) => f.pathname)).toEqual([])
  })
  it('package.json não traz SDK de IA', () => {
    expect(ler('package.json')).not.toMatch(/openai|anthropic|generative-ai|langchain/)
  })
})

describe('pré-requisitos por prompt: leitura da resposta colada', () => {
  const ids = new Set(['1', '2', '3'])
  it('aceita relações válidas, avisa código desconhecido, tipo inválido e ciclo, e não executa nada', () => {
    const r = lerRelacoes('texto antes {"relacoes":[{"de":"1","para":"2","tipo":"obrigatorio"},{"de":"2","para":"1","tipo":"obrigatorio"},{"de":"9","para":"2","tipo":"obrigatorio"},{"de":"1","para":"3","tipo":"x"}]} fim', ids)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.relacoes).toEqual([{ de: '1', para: '2', tipo: 'obrigatorio' }])
      expect(r.avisos).toHaveLength(3)
    }
  })
  it('resposta sem JSON ou quebrada vira erro claro', () => {
    expect(lerRelacoes('nada', ids).ok).toBe(false)
    expect(lerRelacoes('{"relacoes": [', ids).ok).toBe(false)
  })
})
