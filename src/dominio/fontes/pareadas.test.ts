import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import type { EntradaDpq } from '../dpq'
import type { EstadoApp } from '../tipos'
import { calcularDpqAgregado, calcularDpqComFonte, contextoDpq, estratosDoPlano } from './dpqArvores'
import { lerArvore } from './leitor'
import { loteId, matrizParcial, questoesDistintasDosLotes, registrarComplemento, registrarLote, validarPar, lotesAtivos } from './pareamento'
import { composicaoDosGrupos, lerProvas, perfilDoGrupo } from './provas'
import { conferir } from './reconciliar'
import { filtrosVazios, fontesVazias, novaSerie } from './serie'
import { avaliarSuficiencia, decidirPedido, proximoPedido } from './suficiencia'
import type { EstadoFontes, PerfilAlvo } from './tipos'
import { deltaDeErro, validarProvasContraArvores } from './validacaoPreditiva'
import { incidenciaDasFontes } from './incidencia'

const HOJE = '2026-12-30'
const AMOSTRA = readFileSync(new URL('./fixtures/provas-trf-trt-2025.md', import.meta.url), 'utf8')
const PERFIL: PerfilAlvo = { cargos: ['AJ'], orgaos: ['TRT'], especialidades: ['tecnologia da informacao', 'sistemas de informacao'], areas: ['apoio especializado'] }

// ---- fixtures controladas: dois pares com o mesmo total
const T = (c: number, p: number, r: number) => `Língua Portuguesa (${c + p})\n  Crase (${c})\n  Pontuação (${p})\nTI - Redes de Computadores (${r})\n  IPv6 (${r - 2})\n  Roteamento Dinâmico (2)`
const arvoreAssuntos = (_ano: number, c: number, p: number, r: number) => T(c, p, r) + `\n`
const provasTexto = (ano: number, n1: number, n2: number) =>
  [`- [**TRT 1 / AJ TRT1 / ${ano} / Apoio Especializado / Tecnologia da Informação**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${n1} (0.00%)`, '', '  -', `- [**TRF 4 / TJ TRF4 / ${ano} / Administrativa / Agente da Polícia Judicial**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${n2} (0.00%)`, '', '  -'].join('\n')

const ed = estadoInicial().editalItens[0]?.edital ?? ('TRT' as never)
const e0 = estadoInicial()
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
const serie = (extra = {}) => novaSerie('FCC TRT AJ-TI', { ...filtrosVazios(), bancas: ['FCC'], anuladas: 'incluidas', escopo: 'conteudo-completo', amostragem: 'sem-corte', ...extra }, HOJE, 's1')
const base = (extra = {}): EstadoFontes => ({ ...fontesVazias(), series: [serie(extra)] })
const pedido = (ano: number, over: Record<string, unknown> = {}) => ({ serieId: 's1', periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, hoje: HOJE, capturadoEm: HOJE, textoAssuntos: arvoreAssuntos(ano, 30, 20, 50), textoProvas: provasTexto(ano, 60, 40), confirmouMesmoCaderno: true, arvoreCompleta: true, ...over })
const lote = (f: EstadoFontes, ano = 2025, over = {}) => {
  const r = registrarLote(f, pedido(ano, over))
  if (r.resultado.tipo === 'erro') throw new Error(r.resultado.texto)
  return { f: r.fontes, l: r.resultado.lote, tipo: r.resultado.tipo }
}

describe('P01-P02: árvore Concursos e Provas (amostra real)', () => {
  const r = lerProvas(AMOSTRA)
  it('P01: 14 grupos, 430 questões, links genéricos não deduplicam', () => {
    expect(r.grupos).toHaveLength(14)
    expect(r.total).toBe(430)
    expect(new Set(r.grupos.map((g) => g.id)).size).toBe(14)
    expect(r.grupos.every((g) => !g.rotuloRepetido)).toBe(true)
  })
  it('P02: ano 2025, órgão/cargo/área/especialidade preservados, banca não inferida', () => {
    expect(r.anos).toEqual([2025])
    const g = r.grupos[0]
    expect([g.orgao, g.cargo, g.ano, g.area, g.especialidade]).toEqual(['TRF 4', 'AJ TRF4', 2025, 'Apoio Especializado', 'Análise de Sistemas de Informação'])
    expect(r.grupos.find((x) => x.rotuloOriginal.includes('Sem especialidade'))?.especialidade).toBe('Sem especialidade')
    expect(JSON.stringify(r.grupos)).not.toMatch(/banca|FCC/i)
  })
  it('8 grupos de TI somam 324, 6 outros 106; sem completar provas, alta similaridade (AJ/TI/TRT) = 175 em 4 grupos', () => {
    const c = composicaoDosGrupos(r.grupos, PERFIL, { completarProvas: false })
    expect(c.porPerfil.alta).toMatchObject({ grupos: 4, questoes: 175 })
    expect(c.porPerfil.alta.questoes + c.porPerfil.media.questoes).toBe(324)
    expect(c.porPerfil.baixa).toMatchObject({ grupos: 6, questoes: 106 })
    expect(c.complementos.grupos).toBe(0)
    expect(c.avisos.join(' ')).toMatch(/NÃO subtrai/)
    expect(c.avisos.join(' ')).toMatch(/banca não aparece/i)
  })
  it('padrão: os outros cargos do mesmo órgão, cargo e ano completam a prova (20+40, 18+42, 17+43, 17+43, 10+50, 24+26) e não são contaminação', () => {
    const c = composicaoDosGrupos(r.grupos, PERFIL)
    expect(c.complementos).toMatchObject({ conjuntos: 6, grupos: 6, questoes: 106 })
    expect(c.porPerfil.baixa.questoes).toBe(0)
    expect(c.porPerfil.alta.questoes + c.porPerfil.media.questoes).toBe(430)
    expect(c.porPerfil.alta).toMatchObject({ grupos: 8, questoes: 240 })
    expect(c.avisos.join(' ')).toMatch(/completam a mesma prova/)
    expect(c.avisos.join(' ')).not.toMatch(/NÃO subtrai/)
  })
  it('a pessoa corrige: perfil manual "baixa" num complemento vence a inferência', () => {
    const g = r.grupos.map((x) => (x.especialidade === 'Contabilidade' && x.contagem === 20 ? { ...x, perfilManual: 'baixa' as const } : x))
    const c = composicaoDosGrupos(g, PERFIL)
    expect(c.porPerfil.baixa).toMatchObject({ grupos: 1, questoes: 20 })
    expect(c.complementos.grupos).toBe(5)
  })
  it('soma quebrada (não redonda) ou conjunto sem grupo parecido: continua pouco parecido', () => {
    const base = r.grupos.find((x) => x.especialidade === 'Contabilidade' && x.contagem === 20)!
    const quebrado = r.grupos.map((x) => (x.id === base.id ? { ...x, contagem: 21 } : x))
    expect(composicaoDosGrupos(quebrado, PERFIL).porPerfil.baixa).toMatchObject({ grupos: 1, questoes: 21 })
    const sozinho = [{ ...base, orgao: 'Outro', cargo: 'XX' }]
    expect(composicaoDosGrupos(sozinho, PERFIL).porPerfil.baixa.questoes).toBe(20)
  })
  it('"Ana Jur (TRT 21)" vale como AJ (iniciais antes do parêntese)', () => {
    const g = { ...r.grupos[0], id: 'x', orgao: 'TRT 21', cargo: 'Ana Jur (TRT 21)', especialidade: 'Tecnologia da Informação' }
    expect(perfilDoGrupo(g, PERFIL)).toBe('alta')
  })
  it('perfil vazio não inventa similaridade', () => {
    expect(perfilDoGrupo(r.grupos[0], { cargos: [], orgaos: [], especialidades: [], areas: [] })).toBe('desconhecida')
  })
  it('título que não separa em 5 partes fica ambíguo, sem campos inventados', () => {
    const x = lerProvas('- [**Prova qualquer sem barras**](https://www.tecconcursos.com.br/questoes/)\n\n  10 (100.00%)\n')
    expect(x.grupos[0].ano).toBeNull()
    expect(x.avisos.join(' ')).toMatch(/não consegui separar/)
  })
  it('rótulos repetidos são sinalizados e não fundidos', () => {
    const t = AMOSTRA.split('\n').slice(0, 5).join('\n')
    const x = lerProvas(t + '\n' + t)
    expect(x.grupos).toHaveLength(2)
    expect(x.grupos.every((g) => g.rotuloRepetido)).toBe(true)
  })
})

describe('P03-P07, P34-P36: lote pareado', () => {
  it('P03: dois índices de um filtro com N questões = um lote, N questões (não 2N)', () => {
    const { f, l } = lote(base())
    expect(l.status).toBe('pareado')
    expect(l.totalAssuntos).toBe(100)
    expect(l.totalProvas).toBe(100)
    expect(questoesDistintasDosLotes(f)).toBe(100)
    // a incidência só enxerga a árvore de assuntos (uma vez)
    const inc = incidenciaDasFontes({ ...estado(f), fontes: { ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } } }, HOJE, [])
    expect(inc.instantaneos).toHaveLength(1)
  })
  it('P04: assuntos 289 e provas 430 não pareiam nem corrigem', () => {
    const v = validarPar({ totalAssuntos: 289, totalProvas: 430, periodoInicio: '2025-01-01', periodoFim: '2025-12-31', anosDosGrupos: [2025], confirmouMesmoCaderno: true })
    expect(v.status).toBe('incompativel')
    expect(v.motivo).toMatch(/289/)
    expect(v.motivo).toMatch(/430/)
    expect(v.motivo).toMatch(/719/) // diz que 719 NÃO seria um total real
  })
  it('P05: mesmo total em anos diferentes não pareia; sem confirmar fica não confirmado', () => {
    const r = registrarLote(base(), pedido(2024, { textoProvas: provasTexto(2025, 60, 40) }))
    expect(r.resultado.tipo === 'erro' ? '' : r.resultado.lote.status).toBe('incompativel')
    expect(lote(base(), 2025, { confirmouMesmoCaderno: false }).l.status).toBe('nao-confirmado')
  })
  it('P06: só assuntos (modalidade antiga) funciona e o par fica incompleto, sem inventar prova', () => {
    const { f, l } = lote(base(), 2025, { textoProvas: undefined })
    expect(l.status).toBe('incompleto')
    expect(l.grupos).toBeUndefined()
    expect(f.instantaneos).toHaveLength(1)
    expect(incidenciaDasFontes({ ...estado(f), fontes: { ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } } }, HOJE, []).instantaneos).toHaveLength(1)
  })
  it('rascunho concluído depois: a segunda árvore completa o mesmo lote (nova versão)', () => {
    const a = lote(base(), 2025, { textoProvas: undefined })
    const b = registrarLote(a.f, pedido(2025, { textoAssuntos: undefined }))
    const l = b.resultado.tipo === 'erro' ? null : b.resultado.lote
    expect(l?.status).toBe('pareado')
    expect(l?.versao).toBe(2)
    expect(lotesAtivos(b.fontes)).toHaveLength(1)
    expect(b.fontes.lotes).toHaveLength(2) // a versão anterior fica guardada
  })
  it('P07: reimportar o mesmo lote é idempotente; mudar conteúdo gera versão rastreável', () => {
    const a = lote(base())
    const b = registrarLote(a.f, pedido(2025))
    expect(b.resultado.tipo).toBe('identico')
    expect(b.fontes.lotes).toHaveLength(1)
    expect(b.fontes.instantaneos).toHaveLength(1)
    const c = registrarLote(a.f, pedido(2025, { textoAssuntos: arvoreAssuntos(2025, 31, 19, 50) }))
    expect(c.resultado.tipo).toBe('atualizado')
    expect(lotesAtivos(c.fontes)).toHaveLength(1)
    expect(c.fontes.lotes!.find((x) => x.id === a.l.id)?.substituidoPor).toBeTruthy()
  })
  it('períodos que se sobrepõem na mesma série são recusados (sem soma dupla)', () => {
    const a = lote(base())
    const r = registrarLote(a.f, pedido(2025, { periodoInicio: '2025-06-01', periodoFim: '2026-05-31' }))
    expect(r.resultado.tipo).toBe('erro')
  })
  it('P11: cinco anos com os mesmos filtros e períodos disjuntos formam série comparável', () => {
    let f = base()
    for (const ano of [2022, 2023, 2024, 2025, 2026]) f = lote(f, ano).f
    expect(lotesAtivos(f)).toHaveLength(5)
    expect(new Set(f.series.map((s) => s.id)).size).toBe(1)
    expect(questoesDistintasDosLotes(f)).toBe(500)
  })
  it('P34: exportar/restaurar (JSON) preserva IDs, versões e não duplica', () => {
    let f = lote(base()).f
    f = registrarComplemento(f, { loteId: lotesAtivos(f)[0].id, tipo: 'materia', alvo: 'Língua Portuguesa', grupos: [{ rotulo: 'TRT 1 / AJ TRT1 / 2025 / Apoio Especializado / Tecnologia da Informação', contagem: 30 }, { rotulo: 'TRF 4 / TJ TRF4 / 2025 / Administrativa / Agente da Polícia Judicial', contagem: 20 }], total: 50, mesmoFiltroDoPai: true, visaoCompleta: true, capturadoEm: HOJE }).fontes
    const volta = JSON.parse(JSON.stringify(f)) as EstadoFontes
    expect(volta).toEqual(f)
    const again = registrarLote(volta, pedido(2025))
    expect(again.resultado.tipo).toBe('identico')
    expect(again.fontes.lotes).toHaveLength(1)
  })
  it('P35: estado antigo (só árvores simples, sem lotes) continua válido', () => {
    const f = fontesVazias()
    expect(lotesAtivos(f)).toEqual([])
    expect(avaliarSuficiencia(f, { coberturaDoEdital: null, sensibilidade: null, validado: null, perfil: PERFIL, hoje: HOJE }).incidencia).toBe('insuficiente')
  })
  it('P36: anuladas ficam na incidência e nenhum resultado pessoal é criado', () => {
    const e = estado(lote(base()).f)
    expect(e.fontes!.series[0].filtros.anuladas).toBe('incluidas')
    expect(e.log).toEqual(estadoInicial().log)
  })
})

describe('P08, P10: contaminação e estados', () => {
  it('P08: grupo não TI avisa e nenhuma subtração é feita nos assuntos', () => {
    const f = lote(base()).f
    const antes = JSON.stringify(f.instantaneos[0].nos)
    const c = composicaoDosGrupos(lotesAtivos(f)[0].grupos!, PERFIL)
    expect(c.porPerfil.baixa.questoes).toBe(40)
    expect(JSON.stringify(f.instantaneos[0].nos)).toBe(antes)
  })
})

describe('P14-P18: complementos e matriz parcial', () => {
  const GA = 'TRT 1 / AJ TRT1 / 2025 / Apoio Especializado / Tecnologia da Informação'
  const GB = 'TRF 4 / TJ TRF4 / 2025 / Administrativa / Agente da Polícia Judicial'
  const f0 = lote(base()).f
  const id = lotesAtivos(f0)[0].id
  const pedidoC = (over = {}) => ({ loteId: id, tipo: 'materia' as const, alvo: 'Língua Portuguesa', grupos: [{ rotulo: GA, contagem: 30 }, { rotulo: GB, contagem: 20 }], total: 50, mesmoFiltroDoPai: true, visaoCompleta: true, capturadoEm: HOJE, ...over })
  it('P14: sem complemento a matriz não tem nenhuma célula (marginais não identificam o cruzamento)', () => {
    expect(matrizParcial(f0, id)!.linhas).toEqual([])
  })
  it('P15: complemento por matéria no lote pai: contagens observadas, soma validada, sem dupla contagem', () => {
    const r = registrarComplemento(f0, pedidoC())
    expect(r.complemento.status).toBe('aplicado')
    const m = matrizParcial(r.fontes, id)!
    expect(m.linhas[0].celulas).toEqual([{ estado: 'observada', contagem: 30 }, { estado: 'observada', contagem: 20 }])
    expect(questoesDistintasDosLotes(r.fontes)).toBe(100)
    // aplicar de novo não duplica
    expect(registrarComplemento(r.fontes, pedidoC()).fontes.complementos).toHaveLength(1)
  })
  it('P16: filtro incompatível ou soma divergente é bloqueado com justificativa', () => {
    expect(registrarComplemento(f0, pedidoC({ mesmoFiltroDoPai: false })).complemento.status).toBe('bloqueado')
    const b = registrarComplemento(f0, pedidoC({ total: 49, grupos: [{ rotulo: GA, contagem: 30 }, { rotulo: GB, contagem: 19 }] }))
    expect(b.complemento.status).toBe('bloqueado')
    expect(b.complemento.motivo).toMatch(/marginal/)
    expect(matrizParcial(b.fontes, id)!.linhas).toEqual([])
    expect(registrarComplemento(f0, pedidoC({ grupos: [{ rotulo: 'Grupo que não existe', contagem: 50 }] })).complemento.motivo).toMatch(/não existe/)
  })
  it('P17: grupo ausente não vira zero sem confirmação de completude', () => {
    const r = registrarComplemento(f0, pedidoC({ grupos: [{ rotulo: GA, contagem: 50 }], visaoCompleta: false }))
    expect(r.complemento.status).toBe('aplicado')
    expect(matrizParcial(r.fontes, id)!.linhas[0].celulas[1]).toEqual({ estado: 'desconhecida' })
    const c = registrarComplemento(f0, pedidoC({ grupos: [{ rotulo: GA, contagem: 50 }], visaoCompleta: true }))
    expect(matrizParcial(c.fontes, id)!.linhas[0].celulas[1]).toEqual({ estado: 'zero-confirmado' })
  })
  it('P18: recorte por prova específica não é declarado prova completa e respeita o total do grupo', () => {
    const ok = registrarComplemento(f0, { loteId: id, tipo: 'prova', alvo: GA, grupos: [{ rotulo: 'Língua Portuguesa', contagem: 25 }], total: 25, mesmoFiltroDoPai: true, visaoCompleta: false, capturadoEm: HOJE })
    expect(ok.complemento.status).toBe('aplicado')
    expect(ok.complemento.motivo).toMatch(/Não declarado como prova completa/)
    const ruim = registrarComplemento(f0, { loteId: id, tipo: 'prova', alvo: GA, grupos: [], total: 70, mesmoFiltroDoPai: true, visaoCompleta: false, capturadoEm: HOJE })
    expect(ruim.complemento.status).toBe('bloqueado')
  })
  it('só lote pareado serve de pai', () => {
    const inc = lote(base(), 2025, { confirmouMesmoCaderno: false })
    const r = registrarComplemento(inc.f, pedidoC({ loteId: inc.l.id }))
    expect(r.complemento.status).toBe('bloqueado')
  })
  it('id do lote é estável', () => {
    expect(loteId('s1', '2025-01-01', '2025-12-31')).toBe(loteId('s1', '2025-01-01', '2025-12-31'))
  })
})

describe('P19-P26: DPQ pelas árvores', () => {
  const dois = () => lote(lote(base(), 2024).f, 2025).f
  const livres = [{ id: 'port', nome: 'Língua Portuguesa' }, { id: 'redes', nome: 'Redes de Computadores' }]
  const entrada = (f: EstadoFontes | undefined, over: Partial<EntradaDpq> = {}): EntradaDpq => ({
    alvo: { banca: 'FCC', orgao: '', cargo: '' },
    hoje: HOJE,
    total: 40,
    fixas: {},
    livres,
    materias: livres,
    provas: [],
    ...(f ? contextoDpq(estado({ ...f, fonteDpq: 'arvores' }), HOJE) : {}),
    ...over,
  })
  it('P19: árvore integral e total oficial: fracionário e inteiro conservam o bloco', () => {
    const f = dois()
    const s = calcularDpqComFonte(entrada(f))
    expect(s.fonte).toBe('arvores')
    const esp = s.linhas.map((l) => l.esperado!)
    const int = s.linhas.map((l) => l.inteiro!)
    expect(esp.reduce((a, b) => a + b, 0)).toBeCloseTo(40, 6)
    expect(int.reduce((a, b) => a + b, 0)).toBe(40)
    // 50% de português e 50% de redes nas árvores; suavização perto do neutro
    expect(Math.abs(esp[0] - esp[1])).toBeLessThan(0.5)
  })
  it('as árvores ligadas ao edital definem a divisão (70/30 observados)', () => {
    let f = base()
    f = lote(f, 2025, { textoAssuntos: T(40, 30, 30).replace('IPv6 (28)', 'IPv6 (28)') }).f
    const s = calcularDpqComFonte(entrada(f))
    const p = s.linhas.find((l) => l.id === 'port')!
    expect(p.esperado!).toBeGreaterThan(s.linhas.find((l) => l.id === 'redes')!.esperado!)
  })
  it('P20: matéria travada preserva o valor e só a sobra é redistribuída', () => {
    const s = calcularDpqComFonte(entrada(dois(), { fixas: { port: { valor: 10, origem: 'oficial' } }, livres: [livres[1]] }))
    expect(s.linhas.find((l) => l.id === 'port')!.inteiro).toBe(10)
    expect(s.linhas.find((l) => l.id === 'redes')!.inteiro).toBe(30)
  })
  it('P21: lote só de TI/recorte não infere estrutura inteira (inelegível)', () => {
    const f = lote(base({ escopo: 'restrito' })).f
    const est = estratosDoPlano(estado(f), HOJE)
    expect(est[0].elegivel).toBe(false)
    expect(est[0].motivo).toMatch(/conteúdo completo/)
    expect(calcularDpqAgregado(entrada(undefined), est)).toBeNull()
    const s = calcularDpqComFonte(entrada(undefined, { fonteDpq: 'arvores', estratos: est }))
    expect(s.fonte).toBe('provas')
    expect(s.avisoDaFonte).toMatch(/não servem/)
  })
  it('árvore sem confirmação de completa é inelegível', () => {
    const f = lote(base(), 2025, { arvoreCompleta: null }).f
    expect(estratosDoPlano(estado(f), HOJE)[0].motivo).toMatch(/completa/)
  })
  it('P22: provas na DPQ e árvore por tópico, sem somar incidência', () => {
    const f = { ...lote(base()).f, fonteDpq: 'provas' as const, efetiva: { modo: 'arvores' as const, serieIds: [], desde: HOJE } }
    expect(contextoDpq(estado(f), HOJE)).toEqual({})
    expect(incidenciaDasFontes({ ...estado(f) }, HOJE, []).instantaneos).toHaveLength(1)
  })
  it('P23: só árvores, sem provas: estratégia operacional com origem visível e confiança limitada', () => {
    const s = calcularDpqComFonte(entrada(dois()))
    expect(s.fonte).toBe('arvores')
    expect(s.provas).toEqual([]) // P26: nenhuma prova fabricada
    expect(s.provasCompletas).toBe(0)
    expect(['provisoria', 'baixa', 'media']).toContain(s.confianca)
    expect(s.confianca).not.toBe('alta')
    expect(s.linhas[0].porque).toMatch(/árvore/)
    expect(s.estratos!.filter((x) => x.usado)).toHaveLength(2)
    expect(s.sensibilidade).toBeGreaterThanOrEqual(0)
  })
  it('P24: sem fonte elegível não ressuscita foto antiga: recuo coerente para o provisório', () => {
    const s = calcularDpqComFonte(entrada(undefined, { fonteDpq: 'arvores', estratos: [] }))
    expect(s.fonte).toBe('provas')
    expect(s.linhas.every((l) => l.origem === 'provisorio')).toBe(true)
  })
  it('automático: sem provas suficientes usa árvores; comparar mostra as duas lado a lado sem somar', () => {
    const f = dois()
    const ctx = contextoDpq(estado({ ...f, fonteDpq: 'automatico' }), HOJE)
    expect(calcularDpqComFonte(entrada(undefined, { ...ctx })).fonte).toBe('arvores')
    const c = calcularDpqComFonte(entrada(undefined, { ...ctx, fonteDpq: 'comparar' }))
    expect(c.fonte).toBe('provas')
    expect(c.alternativa?.fonte).toBe('arvores')
  })
  it('padrão sem fonteDpq mantém as provas (migração)', () => {
    expect(calcularDpqComFonte(entrada(undefined)).fonte).toBe('provas')
  })
  it('P25: trocar a fonte muda o motor de todas as telas que usam contextoDpq', () => {
    const f = dois()
    const a = contextoDpq(estado({ ...f, fonteDpq: 'arvores' }), HOJE)
    const b = contextoDpq(estado({ ...f, fonteDpq: 'provas' }), HOJE)
    expect(a.fonteDpq).toBe('arvores')
    expect(b.fonteDpq).toBeUndefined()
  })
  it('assuntos fora do edital não entram nas contas e o bruto fica preservado (P09)', () => {
    const f = lote(base(), 2025, { textoAssuntos: T(30, 20, 50) + '\nDireito Penal (40)\n  Crimes (40)' , textoProvas: provasTexto(2025, 80, 60) }).f
    const e = estado({ ...f, decisoes: { 'direito penal': { destino: 'fora' } } })
    const est = estratosDoPlano(e, HOJE)[0]
    expect(est.foraDoEdital).toBe(40)
    expect(est.dentro).toBe(100)
    expect(f.instantaneos[0].nos.some((n) => n.nome === 'Direito Penal')).toBe(true)
  })
  it('matéria desconhecida (pendente) não vira distribuição artificial (P10)', () => {
    const f = lote(base(), 2025, { textoAssuntos: T(30, 20, 50) + '\nMatéria Estranha (40)\n  Tópico (40)', textoProvas: provasTexto(2025, 80, 60) }).f
    const est = estratosDoPlano(estado(f), HOJE)[0]
    expect(est.elegivel).toBe(false)
    expect(est.motivo).toMatch(/ainda não foi ligada/)
  })
})

describe('P27-P33: validação e pedidos', () => {
  it('P28: MAE P=2, A=2,1 = 5% de aumento relativo do erro, não "95% de precisão"', () => {
    const d = deltaDeErro(2, 2.1, 5)
    expect(d.relativo).toBeCloseTo(0.05, 9)
    expect(d.veredito).toBe('dentro-da-tolerancia')
    expect(d.texto).toMatch(/aumento relativo do erro de 5%/)
    expect(d.texto).not.toMatch(/precisão/)
    expect(deltaDeErro(2, 2.6, 5).veredito).toBe('acima-da-tolerancia')
  })
  it('P29: MAE 0 e 0: sem divisão por zero, empate não prova melhora', () => {
    const d = deltaDeErro(0, 0, 5)
    expect(d.relativo).toBeNull()
    expect(d.veredito).toBe('empate')
    const z = deltaDeErro(0, 0.3, 5)
    expect(z.relativo).toBeNull()
    expect(Number.isNaN(z.absoluto!)).toBe(false)
  })
  it('P30: poucos dados = inconclusivo / não calibrado', () => {
    expect(deltaDeErro(2, 2, 2).veredito).toBe('inconclusivo')
    expect(deltaDeErro(null, 2, 10).veredito).toBe('inconclusivo')
  })
  const provas = [2019, 2020, 2021, 2022, 2023, 2024].map((a, i) => ({ id: `p${a}`, data: `${a}-06-01`, porMateria: { port: 20 + i, redes: 20 - i, direito: 20 } }))
  it('backtest cronológico: mesma amostra compara P e A com dados só anteriores ao teste', () => {
    const r = validarProvasContraArvores(provas, ['port', 'redes', 'direito'], 'mesma-amostra')
    expect(r.testes.length).toBe(4)
    expect(r.independente).toBe(true)
    expect(r.aviso).toMatch(/não mede o ganho/i)
    expect(r.delta.veredito).not.toBe('inconclusivo')
  })
  it('P27: lote que alcança a prova de teste é excluído e marcado como vazamento', () => {
    const lotes = [{ id: 'L-2024', periodoInicio: '2024-01-01', periodoFim: '2024-12-31', porMateria: { port: 100, redes: 80, direito: 90 }, contemProvas: ['p2024'] }, { id: 'L-2020', periodoInicio: '2020-01-01', periodoFim: '2020-12-31', porMateria: { port: 60, redes: 40, direito: 60 } }]
    const r = validarProvasContraArvores(provas, ['port', 'redes', 'direito'], 'universo-maior', lotes)
    expect(r.vazamentos).toContain('L-2024 × p2024')
    expect(r.independente).toBe(false)
    expect(r.delta.veredito).toBe('inconclusivo')
    expect(r.delta.texto).toMatch(/não independente/)
    expect(r.aviso).toMatch(/universo maior/i)
  })
  const perfil = PERFIL
  const pareado = () => {
    let f = lote(lote(lote(base(), 2023).f, 2024).f, 2025).f
    return f
  }
  const materias = [{ id: 'port', nome: 'Língua Portuguesa', impacto: 10, divergencia: 0.2 }, { id: 'redes', nome: 'Redes de Computadores', impacto: 5, divergencia: 0.01 }]
  it('P31: ranking instável pede UM complemento direcionado, na matéria de maior impacto', () => {
    const p = proximoPedido(pareado(), { materias, perfil, hoje: HOJE })
    expect(p?.tipo).toBe('materia')
    expect(p?.alvo).toBe('Língua Portuguesa')
    expect(p?.passos.join(' ')).toMatch(/mesmo filtro|exatamente o filtro/i)
    expect(p?.custo).toBe(1)
  })
  it('P32: modelo estável e adequado não gera pedidos extras', () => {
    const est = materias.map((m) => ({ ...m, divergencia: 0.01 }))
    const f = { ...pareado(), instantaneos: pareado().instantaneos }
    // grupos todos parecidos (perfil vazio = desconhecido, sem contaminação) e três períodos
    expect(proximoPedido(f, { materias: est, perfil: { cargos: [], orgaos: [], especialidades: [], areas: [] }, hoje: HOJE })?.tipo ?? null).toBe(null)
  })
  it('esforço básico e limite de filtros nunca pedem', () => {
    expect(proximoPedido({ ...pareado(), esforco: 'basico' }, { materias, perfil, hoje: HOJE })).toBeNull()
    const f = pareado()
    const l = lotesAtivos(f)[0]
    const r = registrarComplemento(f, { loteId: l.id, tipo: 'materia', alvo: 'Língua Portuguesa', grupos: [], total: 50, mesmoFiltroDoPai: true, visaoCompleta: false, capturadoEm: HOJE })
    expect(proximoPedido({ ...r.fontes, limiteDeFiltros: 1 }, { materias, perfil, hoje: HOJE })).toBeNull()
  })
  it('P33: adiar ou ignorar tira o pedido e o estudo continua com aviso', () => {
    const f = pareado()
    const p = proximoPedido(f, { materias, perfil, hoje: HOJE })!
    const f2 = decidirPedido(f, p.chave, 'ignorado', HOJE)
    expect(proximoPedido(f2, { materias, perfil, hoje: HOJE })?.chave).not.toBe(p.chave)
    // os cálculos continuam funcionando sem o complemento
    expect(questoesDistintasDosLotes(f2)).toBe(300)
  })
  it('suficiência é multidimensional, sem prometer precisão', () => {
    const s = avaliarSuficiencia(pareado(), { coberturaDoEdital: 0.9, sensibilidade: 0.02, validado: null, perfil, hoje: HOJE })
    expect(s.dimensoes.length).toBeGreaterThanOrEqual(7)
    expect(s.dimensoes.find((d) => d.chave === 'validacao')?.estado).toBe('nao-medida')
    expect(s.composicao).toBe('parcial-composicao')
    expect(s.resumo).toMatch(/Nenhuma quantidade de questões garante precisão/)
  })
})

describe('leitura isolada ainda funciona', () => {
  it('a árvore de provas é lida pelo leitor de árvore (regressão do formato)', () => {
    const a = lerArvore(AMOSTRA)
    expect(conferir(a).totalReconstruido).toBe(430)
  })
})
