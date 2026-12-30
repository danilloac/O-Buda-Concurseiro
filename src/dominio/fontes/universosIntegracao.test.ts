// Integração dos universos: edital → duas séries (U2 alvo, U3 banca) → ativa modelo → itens, DPQ invariável e desfazer.
import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../../dados/inicial'
import { aplicarRascunho } from '../importacao'
import { lerRespostaEdital } from '../iaExterna'
import { comIncidenciaVigente } from '../incidencia'
import { estruturaDaProva } from '../notaSimulada'
import type { EstadoApp } from '../tipos'
import { decidirNos, pendenciasDasFontes } from './pendencias'
import { registrarVariosAnos } from './pareamento'
import { ativar, filtrosVazios, fontesVazias, novaSerie } from './serie'
import type { EstadoFontes } from './tipos'
import { configPadrao, previsaoDosUniversos } from './universos'

const HOJE = '2026-12-30'
const RESP = JSON.stringify({
  concurso: 'Concurso Fictício', banca: 'FCC', cargo: 'Analista', dataProva: '2027-06-20',
  materias: [{ nome: 'Língua Portuguesa', bloco: 'Conhecimentos Gerais', questoes: 20, peso: 1, itens: [{ texto: 'Crase', nivel: 1 }, { texto: 'Pontuação', nivel: 1 }, { texto: 'Concordância', nivel: 1 }] }],
  regras: { formula: 'blocos', erradaAnulaCerta: false, notaMinima: null, cota: null, blocos: [{ nome: 'Conhecimentos Gerais', questoes: 20, peso: 1, minimo: null }] },
})
const arv = (ano: number, c: number, p: number, k: number) => `=== ${ano} ===\nMatéria e Assunto\nLíngua Portuguesa (${c + p + k})\n  Crase (${c})\n  Pontuação (${p})\n  Concordância (${k})\nConcursos e Provas\n- [**TRT 1 / AJ TRT1 / ${ano} / Apoio Especializado / Tecnologia da Informação**](https://www.tecconcursos.com.br/questoes/)\n\n  ${c + p + k} (0.00%)\n\n  -\n`
const lido = lerRespostaEdital(RESP)
if (!lido.ok) throw new Error('edital')
const comEdital = aplicarRascunho(estadoInicial(), { ...lido.resposta.rascunho, regras: lido.resposta.regras }, { hoje: HOJE, modo: 'substituir', novasNoGiro: true, tirarForaDoEdital: true })

const serie = (id: string, extra: object) => novaSerie(`Série ${id}`, { ...filtrosVazios(), bancas: ['FCC'], anuladas: 'incluidas', escopo: 'conteudo-completo', amostragem: 'sem-corte', ...extra }, HOJE, id)
const importa = (f: EstadoFontes, id: string, anos: [number, number, number, number][]): EstadoFontes => {
  const r = registrarVariosAnos(f, { serieId: id, texto: anos.map((a) => arv(...a)).join('\n'), hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true, arvoreCompleta: true })
  let g = r.fontes
  const e = { ...comEdital, fontes: g } as EstadoApp
  for (const p of pendenciasDasFontes(e, g, HOJE).lista) {
    const it = comEdital.editalItens.find((i) => i.materiaId === p.materiaPlanoId)!
    g = decidirNos(g, [p.noId], { destino: 'item', n: it.n, item: it.item })
  }
  for (const i of g.instantaneos) g = ativar(g, i.id)
  return g
}
const base = (): EstadoFontes => ({ ...fontesVazias(), series: [serie('s2', { orgaos: ['TRT'] }), serie('s3', { cargos: ['TI'] })] })
// U2 (alvo): estável. U3 (banca): Crase cai e Concordância sobe nos anos recentes.
const u2 = [[2022, 20, 20, 10], [2023, 20, 20, 10], [2024, 20, 18, 12], [2025, 20, 18, 12]] as [number, number, number, number][]
const u3 = [[2022, 60, 30, 10], [2023, 60, 30, 10], [2024, 30, 30, 40], [2025, 30, 30, 40]] as [number, number, number, number][]
const montar = (u3dados = u3): EstadoApp => {
  let f = importa(base(), 's2', u2)
  f = importa(f, 's3', u3dados)
  return { ...comEdital, fontes: { ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE }, universos: { ...configPadrao(HOJE), ativo: true, modelo: 'C', u2SerieIds: ['s2'], u3SerieIds: ['s3'], similaridade: 'mesmo-grupo-igual' } } } as EstadoApp
}
const taxas = (e: EstadoApp, hoje = HOJE) => Object.fromEntries([...(previsaoDosUniversos(e, hoje)?.porItem ?? [])].map(([n, v]) => [e.editalItens.find((i) => i.n === n)!.item, v]))

describe('MU20/MU18/MU02: do edital e dos pares até os itens', () => {
  it('o modelo C ajusta o alvo pela mudança da banca e a soma da matéria é 1', () => {
    const e = montar()
    const t = taxas(e)
    const c = Object.values(t).map((v) => v.C as number)
    expect(c.reduce((s, x) => s + x, 0)).toBeCloseTo(1)
    // A estável: crase do alvo ≈ 0,4; a banca derrubou crase e subiu concordância: C tira de crase e põe em concordância
    expect(t['Crase'].C).toBeLessThan(t['Crase'].A as number)
    expect(t['Concordância'].C).toBeGreaterThan(t['Concordância'].A as number)
    expect(t['Crase'].usado).toBe('C')
  })
  it('os itens recebem a taxa do modelo escolhido (um só serviço)', () => {
    const e = montar()
    const v = comIncidenciaVigente(e, HOJE)
    const p = previsaoDosUniversos(e, HOJE)!
    for (const i of v.editalItens) expect(i.pct).toBeCloseTo(p.porItem.get(i.n)!.taxa as number)
  })
  it('modelo A e C divergem; trocar o modelo não perde as fontes (rollback)', () => {
    const e = montar()
    const a = comIncidenciaVigente({ ...e, fontes: { ...e.fontes!, universos: { ...e.fontes!.universos!, modelo: 'A' } } }, HOJE).editalItens.map((i) => i.pct)
    const c = comIncidenciaVigente(e, HOJE).editalItens.map((i) => i.pct)
    expect(a).not.toEqual(c)
    expect(e.fontes!.instantaneos.length).toBeGreaterThan(0)
  })
})

describe('MU03/MU04: só U3 muda → questões por matéria (U1) invariáveis', () => {
  it('trocar os dados de U3 muda as taxas, mas a estrutura da prova fica igual', () => {
    const a = montar()
    const b = montar([[2022, 20, 40, 10], [2023, 20, 40, 10], [2024, 50, 10, 20], [2025, 50, 10, 20]])
    expect(JSON.stringify([...estruturaDaProva(a, HOJE).materias.values()].map((m) => m.questoes))).toBe(JSON.stringify([...estruturaDaProva(b, HOJE).materias.values()].map((m) => m.questoes)))
    expect(JSON.stringify(taxas(a))).not.toBe(JSON.stringify(taxas(b)))
  })
})

describe('MU06/MU08/MU19: banca errada e amostra pequena', () => {
  it('U3 de outra banca é ignorada e C cai para A com a razão registrada', () => {
    const e = montar()
    const f = { ...e.fontes!, series: e.fontes!.series.map((s) => (s.id === 's3' ? { ...s, filtros: { ...s.filtros, bancas: ['Outra'] } } : s)) }
    const p = previsaoDosUniversos({ ...e, fontes: f }, HOJE)!
    expect(p.elegibilidade.u3.series).toEqual([])
    expect(p.pendencias.join(' ')).toMatch(/Outra banca/)
    const t = Object.values(taxas({ ...e, fontes: f }))[0]
    expect(t.usado).toBe('A'); expect(t.fallback).toBe(true)
  })
  it('sem U2 mas com U3 válida, a taxa é provisória e não vira incidência medida', () => {
    const e = montar()
    const sem = { ...e, fontes: { ...e.fontes!, universos: { ...e.fontes!.universos!, modelo: 'A' as const, u2SerieIds: [] } } }
    const v = taxas(sem)['Crase']
    expect(v.estado).toBe('provisoria')
    expect(JSON.stringify(comIncidenciaVigente(sem, HOJE).editalItens)).toBe(JSON.stringify(sem.editalItens)) // nada de B vira incidência medida
  })
})

describe('MU21/MU17: desligado = como antes; desfazer volta ao anterior', () => {
  it('universos ausente ou inativo não muda os itens', () => {
    const e = montar()
    const off = { ...e, fontes: { ...e.fontes!, universos: undefined } }
    const inativo = { ...e, fontes: { ...e.fontes!, universos: { ...e.fontes!.universos!, ativo: false } } }
    expect(JSON.stringify(comIncidenciaVigente(off, HOJE).editalItens)).toBe(JSON.stringify(comIncidenciaVigente(inativo, HOJE).editalItens))
  })
})

describe('MU22: entradas ruins', () => {
  it('config apontando para série inexistente não quebra', () => {
    const e = montar()
    const r = previsaoDosUniversos({ ...e, fontes: { ...e.fontes!, universos: { ...e.fontes!.universos!, u2SerieIds: ['zzz'], u3SerieIds: ['zzz'] } } }, HOJE)!
    expect(r.elegibilidade.u2.series).toEqual([])
    expect(Object.values(taxas({ ...e, fontes: { ...e.fontes!, universos: { ...e.fontes!.universos!, u2SerieIds: ['zzz'], u3SerieIds: ['zzz'] } } })).every((x) => x.taxa === null)).toBe(true)
  })
})

describe('MU16/MU17: gravar, desfazer e backtest com dados do app', () => {
  it('ligar guarda o estado anterior; desfazer volta ao modo sem universos', async () => {
    const { gravarUniversos, desfazerUniversos } = await import('./universos')
    const f0 = base()
    const f1 = gravarUniversos(f0, { ativo: true, modelo: 'C', u2SerieIds: ['s2'], u3SerieIds: ['s3'], similaridade: 'outros-igual', alfaMax: 0.5, credMax: 0.3, amostraMinima: 30 }, HOJE)
    expect(f1.universos?.ativo).toBe(true); expect(f1.efetiva?.modo).toBe('arvores')
    const f2 = gravarUniversos(f1, { ...f1.universos!, modelo: 'A' }, HOJE)
    expect(desfazerUniversos(f2).universos?.modelo).toBe('C')
    const f3 = desfazerUniversos(f1)
    expect(f3.universos).toBeUndefined(); expect(f3.efetiva).toBeUndefined()
    expect(f3.series).toEqual(f0.series)
  })
  it('o backtest lê as árvores elegíveis, não usa o ano de teste e fica inconclusivo com poucos casos', async () => {
    const { dadosDoEstado, backtestUniversos } = await import('./backtestUniversos')
    const e = montar()
    const dados = dadosDoEstado(e, e.fontes!.universos!, HOJE)
    expect(dados).toHaveLength(1)
    expect(dados[0].u2.map((p) => p.ate)).toEqual([2022, 2023, 2024, 2025])
    const r = backtestUniversos(dados)
    expect(r.veredito).toBe('inconclusivo')
    expect(r.casos.length).toBeGreaterThan(0)
  })
})

describe('MU21/MU22: ligar sem fonte nunca apaga a incidência existente', () => {
  it('universos ligado sem séries elegíveis: itens como estavam (modo anterior)', () => {
    const e = montar()
    const sem = { ...e, fontes: { ...e.fontes!, universos: { ...e.fontes!.universos!, u2SerieIds: [], u3SerieIds: [] } } }
    const comItens = { ...sem, editalItens: sem.editalItens.map((i) => ({ ...i, incid: 7, pct: 0.5 })), provasAnteriores: undefined }
    const r = comIncidenciaVigente(comItens, HOJE)
    expect(r.editalItens.every((i) => i.incid === 7)).toBe(true)
  })
})
