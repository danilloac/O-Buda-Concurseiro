import { describe, expect, it } from 'vitest'
import { dividirParesEmBlocos } from './lote'
import { lotesAtivos, recortesDoLote, registrarComplemento, registrarLote, registrarVariosAnos } from './pareamento'
import { filtrosVazios, fontesVazias, novaSerie } from './serie'
import type { EstadoFontes } from './tipos'

const HOJE = '2026-12-30'
const T = (c: number, p: number, r: number) => `Língua Portuguesa (${c + p})\n  Crase (${c})\n  Pontuação (${p})\nTI - Redes de Computadores (${r})\n  IPv6 (${r - 2})\n  Roteamento Dinâmico (2)`
const GA = 'TRT 1 / AJ TRT1 / 2025 / Apoio Especializado / Tecnologia da Informação'
const GB = 'TRF 4 / TJ TRF4 / 2025 / Administrativa / Agente da Polícia Judicial'
const prov = (a: number, b: number, ano = 2025) => [`- [**TRT 1 / AJ TRT1 / ${ano} / Apoio Especializado / Tecnologia da Informação**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${a} (0.00%)`, '', '  -', `- [**TRF 4 / TJ TRF4 / ${ano} / Administrativa / Agente da Polícia Judicial**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${b} (0.00%)`, '', '  -'].join('\n')
const base = (): EstadoFontes => ({ ...fontesVazias(), series: [novaSerie('S', { ...filtrosVazios(), anuladas: 'incluidas', escopo: 'conteudo-completo' }, HOJE, 's1')] })
const par = (ano: number) => `=== ${ano} ===\nMatéria e Assunto\n${T(30, 20, 50)}\nConcursos e Provas\n${prov(60, 40, ano)}\n`

describe('importação em lote de anos pareados', () => {
  it('divide por ano e por árvore sem misturar anos', () => {
    const b = dividirParesEmBlocos(par(2023) + par(2024))
    expect(b.map((x) => x.rotulo)).toEqual(['2023', '2024'])
    expect(b[0].assuntos).toContain('Língua Portuguesa')
    expect(b[0].provas).toContain('TRT 1 / AJ TRT1 / 2023')
    expect(b[1].provas).toContain('2024')
    expect(b.every((x) => !x.avisos.length)).toBe(true)
  })
  it('salva um lote por ano, pareado; reimportar não duplica', () => {
    const r = registrarVariosAnos(base(), { serieId: 's1', texto: par(2023) + par(2024) + par(2025), hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true, arvoreCompleta: true })
    expect(r.linhas.map((l) => l.status)).toEqual(['pareado', 'pareado', 'pareado'])
    expect(lotesAtivos(r.fontes)).toHaveLength(3)
    const again = registrarVariosAnos(r.fontes, { serieId: 's1', texto: par(2023) + par(2024) + par(2025), hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true, arvoreCompleta: true })
    expect(again.fontes.lotes).toHaveLength(3)
    expect(again.fontes.instantaneos).toHaveLength(3)
  })
  it('ano com árvore de provas de outro ano é incompatível e o resto segue', () => {
    const errado = `=== 2024 ===\nMatéria e Assunto\n${T(30, 20, 50)}\nConcursos e Provas\n${prov(60, 40, 2021)}\n`
    const r = registrarVariosAnos(base(), { serieId: 's1', texto: errado + par(2025), hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true })
    expect(r.linhas.map((l) => l.status)).toEqual(['incompativel', 'pareado'])
  })
  it('sem marcas vale como só assuntos (par incompleto) e avisa', () => {
    const r = registrarVariosAnos(base(), { serieId: 's1', texto: `=== 2025 ===\n${T(30, 20, 50)}`, hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true })
    expect(r.linhas[0].status).toBe('incompleto')
    expect(r.linhas[0].resultado).toMatch(/Sem as marcas/)
  })
  it('texto sem ano diz o que fazer', () => {
    expect(registrarVariosAnos(base(), { serieId: 's1', texto: 'qualquer', hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true }).linhas[0].resultado).toMatch(/Não achei nenhum ano/)
  })
})

describe('complementos por estrato e por prova', () => {
  const r0 = registrarLote(base(), { serieId: 's1', periodoInicio: '2025-01-01', periodoFim: '2025-12-31', hoje: HOJE, capturadoEm: HOJE, textoAssuntos: T(30, 20, 50), textoProvas: prov(60, 40), confirmouMesmoCaderno: true, arvoreCompleta: true })
  const f0 = r0.fontes
  const id = lotesAtivos(f0)[0].id
  const est = (over = {}) => ({ loteId: id, tipo: 'estrato' as const, alvo: 'Só TI de TRT', grupos: [{ rotulo: GA, contagem: 60 }], total: 60, porMateria: { 'Língua Portuguesa': 30, 'TI - Redes de Computadores': 30 }, mesmoFiltroDoPai: true, visaoCompleta: true, capturadoEm: HOJE, ...over })
  it('estrato conferido: grupos existem, total bate, matérias ≤ marginal', () => {
    const r = registrarComplemento(f0, est())
    expect(r.complemento.status).toBe('aplicado')
    expect(r.complemento.porMateria).toEqual({ 'Língua Portuguesa': 30, 'TI - Redes de Computadores': 30 })
  })
  it('estrato bloqueado: soma das matérias diferente, matéria acima da marginal, matéria inexistente', () => {
    expect(registrarComplemento(f0, est({ porMateria: { 'Língua Portuguesa': 30, 'TI - Redes de Computadores': 20 } })).complemento.motivo).toMatch(/somam 50/)
    expect(registrarComplemento(f0, est({ porMateria: { 'Língua Portuguesa': 60 } })).complemento.motivo).toMatch(/mais que as 50/)
    expect(registrarComplemento(f0, est({ porMateria: { 'Direito Penal': 60 } })).complemento.motivo).toMatch(/não existe/)
  })
  it('restante derivado só com estrato verificado: marginal − estrato, e bate com os grupos restantes', () => {
    const f = registrarComplemento(f0, est()).fontes
    const rec = recortesDoLote(f, id)
    const resto = rec.find((x) => x.tipo === 'restante-derivado')!
    expect(resto.derivado).toBe(true)
    expect(resto.total).toBe(40)
    expect(resto.porMateria).toEqual({ 'Língua Portuguesa': 20, 'TI - Redes de Computadores': 20 })
    expect(resto.grupos).toEqual([GB])
  })
  it('estratos repetindo grupos não são disjuntos: nada é derivado', () => {
    let f = registrarComplemento(f0, est()).fontes
    f = registrarComplemento(f, est({ alvo: 'Outro', total: 60 })).fontes
    expect(recortesDoLote(f, id).some((x) => x.derivado)).toBe(false)
  })
  it('sem porMateria não há restante (sem hipótese invisível)', () => {
    const f = registrarComplemento(f0, est({ porMateria: undefined })).fontes
    expect(recortesDoLote(f, id).some((x) => x.derivado)).toBe(false)
  })
  it('prova específica respeita o grupo e fica como recorte, não como prova completa', () => {
    const r = registrarComplemento(f0, { loteId: id, tipo: 'prova', alvo: GA, grupos: [], total: 60, porMateria: { 'Língua Portuguesa': 30, 'TI - Redes de Computadores': 30 }, mesmoFiltroDoPai: true, visaoCompleta: false, capturadoEm: HOJE })
    expect(r.complemento.status).toBe('aplicado')
    expect(r.complemento.motivo).toMatch(/Não declarado como prova completa/)
    const rec = recortesDoLote(r.fontes, id)
    expect(rec[0].tipo).toBe('prova')
    expect(rec.some((x) => x.derivado)).toBe(false)
    expect(registrarComplemento(f0, { loteId: id, tipo: 'prova', alvo: GA, grupos: [], total: 61, mesmoFiltroDoPai: true, visaoCompleta: false, capturadoEm: HOJE }).complemento.status).toBe('bloqueado')
  })
})
