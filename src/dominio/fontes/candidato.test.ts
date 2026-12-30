// Prévia do cálculo candidato (dados sintéticos): mesma conta da ativação, nada gravado, sem evidência = indisponível.
import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../../dados/inicial'
import { aplicarRascunho } from '../importacao'
import { lerRespostaEdital } from '../iaExterna'
import type { EstadoApp } from '../tipos'
import { decidirNos, pendenciasDasFontes, removerDecisao } from './pendencias'
import { registrarVariosAnos } from './pareamento'
import { ativar, filtrosVazios, fontesVazias, novaSerie } from './serie'
import type { EstadoFontes } from './tipos'
import { configPadrao } from './universos'
import { aplicarAtivacao, estadoComCandidato, impactoDaAtivacao, resumoEmUso } from './candidato'
import { assuntosDoPlano } from '../dominioAssunto'
import { mapaDoEstado } from '../mapaPontos'
import { excluirInstantaneo, instantaneosEfetivos } from './serie'
import { comIncidenciaVigente } from '../incidencia'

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
  return { ...comEdital, fontes: { ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE }, universos: { ...configPadrao(HOJE), ativo: false, modelo: 'C', u2SerieIds: ['s2'], u3SerieIds: ['s3'], similaridade: 'mesmo-grupo-igual' } } } as EstadoApp
}

const cfgDe = (e: EstadoApp) => { const { anterior: _a, alteradoEm: _b, versao: _c, ...cfg } = e.fontes!.universos!; void _a; void _b; void _c; return cfg }
describe('prévia do cálculo candidato', () => {
  it('calcula o impacto sem gravar nada no estado de hoje', () => {
    const e = montar()
    const antes = JSON.stringify(e)
    const r = impactoDaAtivacao(e, cfgDe(e), HOJE)
    expect(JSON.stringify(e)).toBe(antes)
    expect(r.calculavel).toBe(true)
    expect(resumoEmUso(e).ligado).toBe(false)
  })
  it('usa a mesma conta da ativação: o estado candidato é o que gravarUniversos produz', () => {
    const e = montar()
    const cand = estadoComCandidato(e, cfgDe(e), HOJE)
    expect(cand.fontes!.universos!.ativo).toBe(true)
    expect(cand.fontes!.universos!.anterior).not.toBeNull()
    expect(resumoEmUso(cand).ligado).toBe(true)
    // a conta do plano com o candidato existe e responde para todas as matérias
    expect(assuntosDoPlano(cand, HOJE).size).toBeGreaterThan(0)
  })
  it('sem séries escolhidas não há evidência: indisponível, com motivo', () => {
    const e = montar()
    const r = impactoDaAtivacao(e, { ...cfgDe(e), u2SerieIds: [], u3SerieIds: [] }, HOJE)
    expect(r.calculavel).toBe(false)
    if (!r.calculavel) expect(r.motivo).toMatch(/Nenhuma taxa medida/)
  })
  it('falha interna mantém o estado e devolve motivo, sem lançar', () => {
    const e = montar()
    const quebrado = { ...e, materias: null } as unknown as EstadoApp
    const r = impactoDaAtivacao(quebrado, cfgDe(e), HOJE)
    expect(r.calculavel).toBe(false)
  })
})

describe('ACT-04: Pontos da Prova e Central de Inteligência leem o modelo ativo', () => {
  it('ligar o modelo muda os tópicos esperados, nunca as questões por matéria', () => {
    const e = montar()
    const cfg = cfgDe(e)
    const a = estadoComCandidato(e, { ...cfg, modelo: 'A' }, HOJE)
    const c = estadoComCandidato(e, { ...cfg, modelo: 'C' }, HOJE)
    const ma = mapaDoEstado(a, HOJE)
    const mc = mapaDoEstado(c, HOJE)
    expect(mc.materias.map((m) => m.questoes)).toEqual(ma.materias.map((m) => m.questoes))
    expect(mc.totalPontos).toBe(ma.totalPontos)
    const esp = (m: typeof ma) => m.materias.flatMap((x) => x.topicos.map((t) => t.esperado))
    expect(esp(mc)).not.toEqual(esp(ma))
  })
})

describe('REG-07: excluir fonte referenciada recalcula só o necessário', () => {
  it('sem a última fonte a incidência deixa de vir dela; as outras fontes e séries seguem intactas', () => {
    const e = montar()
    const f = e.fontes!
    const ids = f.instantaneos.filter((i) => i.serieId === 's2').map((i) => i.id)
    const tirar = (g: typeof f) => ids.reduce(excluirInstantaneo, g)
    const f2 = tirar(f)
    expect(f2.instantaneos.length).toBe(f.instantaneos.length - ids.length)
    expect(f2.series).toEqual(f.series)
    expect(f2.instantaneos.filter((i) => i.serieId === 's3').length).toBe(f.instantaneos.filter((i) => i.serieId === 's3').length)
    const cand = estadoComCandidato(e, cfgDe(e), HOJE)
    const depois = comIncidenciaVigente({ ...cand, fontes: tirar(cand.fontes!) }, HOJE)
    const antes = comIncidenciaVigente(cand, HOJE)
    expect(JSON.stringify(depois.editalItens.map((i) => i.pct))).not.toBe(JSON.stringify(antes.editalItens.map((i) => i.pct)))
  })
})

describe('ACT-03: falha ao ativar mantém o cálculo anterior', () => {
  it('sem evidência: não devolve nada para gravar e explica', () => {
    const e = montar()
    const r = aplicarAtivacao(e, { ...cfgDe(e), u2SerieIds: [], u3SerieIds: [] }, true, HOJE)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/cálculo anterior foi mantido/)
  })
  it('erro interno na conta: capturado, sem gravação parcial, estado original intacto', () => {
    const e = montar()
    const antes = JSON.stringify(e)
    const quebrado = { ...e, editalItens: null } as unknown as EstadoApp
    const r = aplicarAtivacao(quebrado, cfgDe(e), true, HOJE)
    expect(r.ok).toBe(false)
    expect(JSON.stringify(e)).toBe(antes)
  })
  it('caso válido: devolve as fontes com o anterior guardado para desfazer', () => {
    const e = montar()
    const r = aplicarAtivacao(e, cfgDe(e), true, HOJE)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.fontes.universos).toMatchObject({ ativo: true, anterior: expect.anything() })
  })
})

describe('REG-07: substituir fonte e editar vínculo', () => {
  it('reimportar um ano com conteúdo diferente substitui sem duplicar e recalcula a incidência', () => {
    const e = montar()
    const cand = estadoComCandidato(e, cfgDe(e), HOJE)
    const antes = comIncidenciaVigente(cand, HOJE).editalItens.map((i) => i.pct)
    const r = registrarVariosAnos(cand.fontes!, { serieId: 's2', texto: arv(2025, 5, 5, 30), hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true, arvoreCompleta: true })
    const f = r.fontes
    const efetivos = instantaneosEfetivos(f, HOJE, ['s2']).usados
    expect(efetivos.filter((i) => i.periodoInicio.startsWith('2025'))).toHaveLength(1) // um só vale para 2025
    expect(f.instantaneos.some((i) => i.substituidoPor)).toBe(true) // o antigo fica rastreável
    const depois = comIncidenciaVigente({ ...cand, fontes: f }, HOJE).editalItens.map((i) => i.pct)
    expect(depois).not.toEqual(antes)
  })
  it('editar o vínculo de um nó recalcula e é reversível, sem mexer nas fontes', () => {
    const e = montar()
    const cand = estadoComCandidato(e, cfgDe(e), HOJE)
    const base = JSON.stringify(comIncidenciaVigente(cand, HOJE).editalItens.map((i) => i.pct))
    const no = cand.fontes!.instantaneos.find((i) => i.serieId === 's2')!.nos.find((n) => /Crase/.test(n.nome))!
    const fora = decidirNos(cand.fontes!, [no.id], { destino: 'fora' })
    expect(fora.series).toEqual(cand.fontes!.series)
    expect(fora.instantaneos).toEqual(cand.fontes!.instantaneos)
    expect(JSON.stringify(comIncidenciaVigente({ ...cand, fontes: fora }, HOJE).editalItens.map((i) => i.pct))).not.toBe(base)
    const volta = removerDecisao(fora, no.id)
    expect(JSON.stringify(comIncidenciaVigente({ ...cand, fontes: volta }, HOJE).editalItens.map((i) => i.pct))).toBe(base)
  })
})

describe('ACT-02/UX-08: ativar mexe só nas fontes', () => {
  it('Log, sessões, edital e provas ficam idênticos; muda apenas `fontes`', () => {
    const e = montar()
    const r = aplicarAtivacao(e, cfgDe(e), true, HOJE)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const depois = { ...e, fontes: r.fontes }
    const { fontes: _a, ...resto } = e as EstadoApp & { fontes?: unknown }
    const { fontes: _b, ...resto2 } = depois as EstadoApp & { fontes?: unknown }
    void _a; void _b
    expect(JSON.stringify(resto2)).toBe(JSON.stringify(resto))
  })
})

describe('REG-03: parâmetros personalizados não são redefinidos', () => {
  it('força máxima, amostra mínima, similaridade e modelo escolhidos chegam intactos à configuração gravada', () => {
    const e = montar()
    const cfg = { ...cfgDe(e), alfaMax: 0.2, amostraMinima: 45, similaridade: 'mesmo-grupo-igual' as const, modelo: 'B' as const }
    const r = aplicarAtivacao(e, cfg, true, HOJE)
    expect(r.ok && r.fontes.universos).toMatchObject({ alfaMax: 0.2, amostraMinima: 45, similaridade: 'mesmo-grupo-igual', modelo: 'B' })
  })
})
