import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import { comIncidenciaVigente } from '../incidencia'
import { criterioPadrao } from '../provasAnteriores'
import type { EstadoApp } from '../tipos'
import { classificar, classificarInstantaneo, marcarMateriasSemCorrespondenciaComoFora } from './escopo'
import { incidenciaDasFontes } from './incidencia'
import { htmlParaTexto, inteiroBR, lerArvore } from './leitor'
import { conferir } from './reconciliar'
import { ativar, filtrosVazios, fontesVazias, importar, instantaneosEfetivos, novaSerie, type PedidoDeImportacao } from './serie'
import type { EstadoFontes } from './tipos'

const FIXTURE = new URL('./fixtures/Markdown colado(1).md', import.meta.url)
const link = (n: string) => `[${n}](https://www.tecconcursos.com.br/questoes/)`

/** Monta a colagem no formato real do Tec (nome em link, contagem e percentual na linha seguinte). */
function md(no: { n: string; q: number; f?: ReturnType<typeof Object>[] }, nivel = 0, total = 100): string {
  const ind = '  '.repeat(nivel)
  const nome = nivel === 0 ? `**${no.n}**` : no.n
  const filhos = ((no.f ?? []) as { n: string; q: number; f?: never[] }[]).map((x) => md(x, nivel + 1, total)).join('')
  return `${ind}- ${link(nome)}\n\n${ind}  ${no.q} (${((no.q / total) * 100).toFixed(2)}%)\n${filhos || `\n${ind}  -\n`}`
}

describe('T01/T46-T49: amostra real do Tec', () => {
  const tem = existsSync(FIXTURE)
  it.runIf(tem)('T01 arquivo integral sem editar: 244 nós, 21 matérias, 289 questões', () => {
    const r = lerArvore(readFileSync(FIXTURE, 'utf8'))
    const c = conferir(r)
    const m = c.metricas
    expect(r.formato).toBe('markdown-tec')
    expect(m.nos).toBe(244) // T46
    expect(m.materias).toBe(21)
    expect(m.intermediarios).toBe(110)
    expect(m.folhas).toBe(134)
    expect(m.profundidadeMax).toBe(4)
    expect(m.somaRaizes).toBe(289) // T48
    expect(m.somaFolhas).toBe(289)
    expect(m.somaDeTodasAsLinhas).toBe(872)
    expect(c.totalReconstruido).toBe(289)
    expect(m.paisDivergentes).toBe(0)
    expect(m.percentuaisCoerentes).toBe(244)
    expect(m.somaPercentuaisRaizes).toBeCloseTo(100.01, 2)
    expect(r.linhasNaoLidas).toHaveLength(0) // T47: traços soltos ignorados, nenhum nó vazio
    expect(r.nos.every((n) => n.nome.trim().length > 0)).toBe(true)
    expect(m.folhasSemClassificacao).toBe(7) // T49
    expect(m.questoesSemClassificacao).toBe(42)
    expect(m.questoesEmFolhasNomeadas).toBe(247)
    const mat = (nome: string) => c.nos.find((n) => !n.paiId && n.nome === nome)?.contagem
    expect(mat('Língua Portuguesa (Português)')).toBe(43)
    expect(mat('TI - Banco de Dados')).toBe(53)
    expect(mat('TI - Redes de Computadores')).toBe(18)
    expect(c.parcelas.reduce((s, p) => s + p.contagem, 0)).toBe(289)
    // T47: todos os links são iguais e nenhum nó some por isso
    expect(new Set(r.nos.map((n) => n.id)).size).toBe(244)
  })
  it.skipIf(tem)('T01 NÃO HOMOLOGADO: falta a fixture real', () => {})
})

describe('leitor: formato do Tec reconstruído (sintético, mesmo layout)', () => {
  const texto = md({ n: 'Português', q: 60, f: [{ n: 'Crase', q: 35 }, { n: 'Pontuação (arts. 1 a 5 da Lei nº 8.112/1990)', q: 20 }] as never }, 0, 200) + md({ n: 'TI - Redes', q: 140, f: [{ n: 'IPv6', q: 100 }, { n: 'Sem Classificação', q: 40 }] as never }, 0, 200)
  it('associa nome e contagem da linha seguinte, ignora traços soltos e preserva números do nome', () => {
    const r = lerArvore(texto)
    expect(r.nos.map((n) => [n.nome, n.contagem, n.nivel])).toEqual([
      ['Português', 60, 0],
      ['Crase', 35, 1],
      ['Pontuação (arts. 1 a 5 da Lei nº 8.112/1990)', 20, 1],
      ['TI - Redes', 140, 0],
      ['IPv6', 100, 1],
      ['Sem Classificação', 40, 1],
    ])
    expect(r.nos[0].percentual).toBe(30)
    expect(r.linhasNaoLidas).toHaveLength(0)
    expect(r.nos[5].semClassificacao).toBe(true)
  })
})

describe('T02/T03/T07/T08: texto simples e hierarquia', () => {
  it('T02 formatos já aceitos', () => {
    const r = lerArvore('# Língua Portuguesa\nCrase (35)\nPontuação\t28\nConcordância – 12 questões\nRegência 9 questões')
    expect(r.nos.map((n) => [n.nome, n.contagem, n.nivel])).toEqual([
      ['Língua Portuguesa', 84, 0],
      ['Crase', 35, 1],
      ['Pontuação', 28, 1],
      ['Concordância', 12, 1],
      ['Regência', 9, 1],
    ])
    expect(r.nos[0].contagemDerivada).toBe(true)
  })
  const sintetico = `Total: 100 questões
Português (40)
    01 Ortografia (10)
    02 Sintaxe (30)
        02.01 Concordância (18)
        02.02 Regência (12)
Tecnologia da Informação (60)
    01 Redes de Computadores (30)
        01.01 IPv4 (20)
        01.02 IPv6 (10)
    02 Segurança da Informação (30)
        02.01 Criptografia (12)
        02.02 Controle de acesso (18)`
  it('T03/T08 total 100 (não a soma das linhas) e códigos repetidos com IDs distintos pelo caminho', () => {
    const r = lerArvore(sintetico)
    const c = conferir(r)
    expect(r.totalDeclarado).toBe(100)
    expect(c.totalReconstruido).toBe(100)
    expect(c.metricas.somaDeTodasAsLinhas).toBeGreaterThan(100)
    expect(c.parcelas.reduce((s, p) => s + p.contagem, 0)).toBe(100)
    const ids = r.nos.filter((n) => n.codigo === '02.01').map((n) => n.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    expect(r.nos.find((n) => n.nome === 'Concordância')!.caminho).toEqual(['Português', 'Sintaxe', 'Concordância'])
  })
  it('T07 milhares, percentuais e nomes com número', () => {
    expect(inteiroBR('1.234')).toBe(1234)
    const r = lerArvore('# TI\nAssunto (1.234)\nOutro\t1234\t12,5%\nITIL 4\t7\nISO 27001 (3)\nLei 8.112/1990\t2\nPMBOK 7 – 5 questões\nIPv6 (9)')
    const por = Object.fromEntries(r.nos.map((n) => [n.nome, n]))
    expect(por['Assunto'].contagem).toBe(1234)
    expect(por['Outro']).toMatchObject({ contagem: 1234, percentual: 12.5 })
    expect(por['ITIL 4'].contagem).toBe(7)
    expect(por['ISO 27001'].contagem).toBe(3)
    expect(por['Lei 8.112/1990'].contagem).toBe(2)
    expect(por['PMBOK 7'].contagem).toBe(5)
    expect(por['IPv6'].contagem).toBe(9)
  })
  it('T42 percentual sem contagem não vira número absoluto', () => {
    const r = lerArvore('Matéria X\n  12,5%\n')
    expect(r.nos[0]).toMatchObject({ contagem: null, percentual: 12.5 })
  })
  it('T06 texto sem nível: avisa e não infere subtotal nem zero', () => {
    const r = lerArvore('A (1)\nB (2)\nC (3)\nD (4)\nE (5)')
    expect(r.temHierarquia).toBe(false)
    expect(r.avisos.some((a) => a.codigo === 'sem-hierarquia')).toBe(true)
    expect(lerArvore('- ▸ Matéria (10)\n').avisos.some((a) => a.codigo === 'ramo-recolhido')).toBe(true)
  })
  it('T09 HTML com script: conteúdo ativo ignorado, texto lido', () => {
    const h = htmlParaTexto('<ul><li><a onclick="x()">Direito (5)</a><ul><li>Crase (5)</li></ul></li></ul><script>alert(1)</script>')
    expect(h.ativo).toBe(true)
    expect(h.texto).not.toContain('alert')
    const r = lerArvore('', { html: '<ul><li>Direito (5)<ul><li>Crase (5)</li></ul></li></ul><script>alert(1)</script>' })
    expect(r.nos.map((n) => [n.nome, n.contagem, n.nivel])).toEqual([['Direito', 5, 0], ['Crase', 5, 1]])
    expect(r.formato).toBe('html')
  })
})

describe('T04/T05: residual e inconsistência', () => {
  it('T04 pai 100, filhos 40 e 35: residual 25 explícito, não repartido', () => {
    const c = conferir(lerArvore('Pai (100)\n  A (40)\n  B (35)'))
    expect(c.nos[0]).toMatchObject({ estado: 'residual', exclusiva: 25 })
    expect(c.parcelas.map((p) => [p.nome, p.contagem, p.tipo])).toEqual([['Pai', 25, 'residual'], ['A', 40, 'folha'], ['B', 35, 'folha']])
    expect(c.parcelas.reduce((s, p) => s + p.contagem, 0)).toBe(100)
  })
  it('T05 pai 100, filhos somam 130: aviso e só o total do pai', () => {
    const c = conferir(lerArvore('Pai (100)\n  A (70)\n  B (60)'))
    expect(c.nos[0].estado).toBe('excede')
    expect(c.alertas.some((a) => a.codigo === 'excede')).toBe(true)
    expect(c.parcelas).toEqual([expect.objectContaining({ nome: 'Pai', contagem: 100, tipo: 'agregado' })])
    expect(c.totalReconstruido).toBe(100)
  })
})

// ---------------------------------------------------------------- estado, séries e edital

function estadoCom(fontes?: EstadoFontes): EstadoApp {
  const e = estadoInicial()
  const materias = [
    { ...e.materias[0], id: 'port', nome: 'Língua Portuguesa' },
    { ...e.materias[1], id: 'redes', nome: 'Redes de Computadores' },
  ]
  return {
    ...e,
    materias,
    editalItens: [
      { n: 1, bloco: '', materiaId: 'port', item: 'Crase', edital: e.editalItens[0]?.edital ?? ('TRT' as never) },
      { n: 2, bloco: '', materiaId: 'port', item: 'Pontuação', edital: e.editalItens[0]?.edital ?? ('TRT' as never) },
      { n: 3, bloco: '', materiaId: 'redes', item: 'IPv6', edital: e.editalItens[0]?.edital ?? ('TRT' as never) },
    ],
    equivalencias: {},
    provasAnteriores: [],
    fontes,
  }
}
const HOJE = '2026-12-30'
const arvore = (t: string) => {
  const a = lerArvore(t)
  return { a, c: conferir(a) }
}
function pedido(serieId: string, ini: string, fim: string, t: string): PedidoDeImportacao {
  const { a, c } = arvore(t)
  return { serieId, periodoInicio: ini, periodoFim: fim, capturadoEm: HOJE, hoje: HOJE, arvore: a, conferencia: c, texto: t }
}
const SERIE = novaSerie('FCC TI', { ...filtrosVazios(), bancas: ['FCC'], anuladas: 'incluidas' }, HOJE, 's1')
const base = (): EstadoFontes => ({ ...fontesVazias(), series: [SERIE] })
const T25 = 'Língua Portuguesa (60)\n  Crase (30)\n  Pontuação (20)\n  Topico Alheio (10)\nTI - Redes de Computadores (40)\n  IPv6 (40)\nDireito Penal (50)\n  Dolo (50)'

describe('T18/T19/T20/T21: importação, revisão e sobreposição', () => {
  it('T18 mesmo ano duas vezes: idempotente; conteúdo novo no mesmo período revisa (não soma)', () => {
    const a = importar(base(), pedido('s1', '2025-01-01', '2025-12-31', T25))
    expect(a.resultado.tipo).toBe('novo')
    const b = importar(a.fontes, pedido('s1', '2025-01-01', '2025-12-31', T25))
    expect(b.resultado.tipo).toBe('identico')
    expect(b.fontes.instantaneos).toHaveLength(1)
    const c = importar(a.fontes, pedido('s1', '2025-01-01', '2025-12-31', T25.replace('Crase (30)', 'Crase (31)').replace('Língua Portuguesa (60)', 'Língua Portuguesa (61)')))
    expect(c.resultado.tipo).toBe('revisao')
    expect(c.fontes.instantaneos.filter((i) => i.ativo)).toHaveLength(1)
    expect(c.fontes.instantaneos).toHaveLength(2) // histórico mantido
  })
  it('T19 2022–2026 + 2025: não soma sobrepostos', () => {
    const a = importar(base(), pedido('s1', '2022-01-01', '2026-12-31', T25))
    const b = importar(a.fontes, pedido('s1', '2025-01-01', '2025-12-31', T25.replace('Crase (30)', 'Crase (28)').replace('Pontuação (20)', 'Pontuação (22)')))
    expect(b.resultado.tipo).toBe('sobreposto')
    expect(instantaneosEfetivos(b.fontes, HOJE).usados).toHaveLength(1)
    const c = ativar(b.fontes, b.resultado.tipo === 'sobreposto' ? b.resultado.instantaneo.id : '')
    expect(instantaneosEfetivos(c, HOJE).usados.map((i) => i.periodoInicio)).toEqual(['2025-01-01'])
  })
  it('T21/T27 anos disjuntos compõem a série; data de referência anterior não usa o futuro', () => {
    let f = importar(base(), pedido('s1', '2022-01-01', '2022-12-31', T25)).fontes
    f = importar(f, pedido('s1', '2023-01-01', '2023-12-31', T25)).fontes
    expect(instantaneosEfetivos(f, HOJE).usados).toHaveLength(2)
    expect(instantaneosEfetivos(f, '2022-06-01').usados.map((i) => i.periodoInicio)).toEqual(['2022-01-01'])
    expect(instantaneosEfetivos(f, '2021-01-01').usados).toHaveLength(0)
  })
})

describe('T41/T50-T55: filtro do edital', () => {
  const e = estadoCom()
  const { a, c } = arvore(T25)
  const nos = c.nos
  it('T41/T52 totais fecham o bruto e distinguem fora, pendente e mapeado', () => {
    const f = { ...fontesVazias(), decisoes: { [a.raizes[2]]: { destino: 'fora' as const } } }
    const k = classificar(e, f, nos, c.parcelas)
    expect(k.totais).toEqual({ bruto: 150, mapeado: 90, fora: 50, pendente: 10, semClassificacao: 0, agrupado: 0 })
    const t = k.totais
    expect(t.mapeado + t.fora + t.pendente + t.semClassificacao + t.agrupado).toBe(t.bruto)
    expect(k.coberturaElegivel).toBeCloseTo(0.9, 5)
  })
  it('T14 nó sem equivalência fica pendente com contagem; T50 matéria fora não duplica descendentes', () => {
    const k = classificar(e, fontesVazias(), nos, c.parcelas)
    expect(k.parcelas.find((p) => p.nome === 'Topico Alheio')).toMatchObject({ estado: 'pendente', contagem: 10 })
    expect(k.parcelas.find((p) => p.nome === 'Dolo')).toMatchObject({ estado: 'pendente' }) // sem correspondência NÃO é fora
    const f2 = marcarMateriasSemCorrespondenciaComoFora(fontesVazias(), k)
    const k2 = classificar(e, f2, nos, c.parcelas)
    expect(k2.totais.fora).toBe(50)
    expect(k2.totais.bruto).toBe(150)
  })
  it('T51 subassunto fora dentro de matéria presente; só itens elegíveis entram', () => {
    const f = { ...fontesVazias(), decisoes: { [nos.find((n) => n.nome === 'Topico Alheio')!.id]: { destino: 'fora' as const } } }
    const k = classificar(e, f, nos, c.parcelas)
    expect(k.parcelas.filter((p) => p.estado === 'mapeado' && p.materiaPlanoId === 'port').map((p) => [p.nome, p.itemN])).toEqual([['Crase', 1], ['Pontuação', 2]])
    expect(k.totais.fora).toBe(10)
  })
  it('T54 equivalência confirmada mantém no edital mesmo com nome diferente; T15 agrupado não duplica', () => {
    const e2 = { ...e, equivalencias: { 'port|topico alheio': { n: 2, item: 'Pontuação', origem: 'manual' as const } } }
    const k = classificar(e2, fontesVazias(), nos, c.parcelas)
    expect(k.parcelas.find((p) => p.nome === 'Topico Alheio')).toMatchObject({ estado: 'mapeado', itemN: 2, origem: 'equivalencia' })
    const f = { ...fontesVazias(), decisoes: { [nos.find((n) => n.nome === 'Topico Alheio')!.id]: { destino: 'itens' as const, ns: [1, 2] } } }
    const k2 = classificar(e, f, nos, c.parcelas)
    expect(k2.totais.agrupado).toBe(10)
    expect(k2.parcelas.filter((p) => p.estado === 'mapeado').reduce((s, p) => s + p.contagem, 0)).toBe(90) // o agrupado não é repartido nem duplicado
  })
  it('T49 sem classificação: não vira fora nem é distribuída', () => {
    const k = classificar(e, fontesVazias(), lerArvore('TI - Redes de Computadores (50)\n  IPv6 (40)\n  Sem Classificação (10)').nos, conferir(lerArvore('TI - Redes de Computadores (50)\n  IPv6 (40)\n  Sem Classificação (10)')).parcelas)
    expect(k.totais).toMatchObject({ mapeado: 40, semClassificacao: 10, fora: 0 })
  })
  it('T55 nada do edital: sem dados elegíveis, não vira evidência', () => {
    const t = 'Direito Penal (10)\n  Dolo (10)'
    const { a: aa, c: cc } = arvore(t)
    const f = importar(base(), { ...pedido('s1', '2025-01-01', '2025-12-31', t), arvore: aa, conferencia: cc }).fontes
    const r = incidenciaDasFontes({ ...e, fontes: { ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } } }, HOJE)
    expect(r.temEvidencia).toBe(false)
    expect(classificarInstantaneo(e, f, f.instantaneos[0]).semDadosElegiveis).toBe(true)
  })
  it('T53 a mesma árvore dá duas visões de elegibilidade sem mudar o bruto', () => {
    const outro = { ...e, materias: [{ ...e.materias[0], id: 'penal', nome: 'Direito Penal' }], editalItens: [{ ...e.editalItens[0], n: 1, materiaId: 'penal', item: 'Dolo' }] }
    const k1 = classificar(e, fontesVazias(), nos, c.parcelas)
    const k2 = classificar(outro, fontesVazias(), nos, c.parcelas)
    expect(k1.totais.bruto).toBe(k2.totais.bruto)
    expect(k1.totais.mapeado).not.toBe(k2.totais.mapeado)
  })
})

describe('T23/T24/T26/T10/T33: incidência e tendência', () => {
  const T = (p: number, c: number, r: number) => `Língua Portuguesa (${p})\n  Crase (${c})\n  Pontuação (${p - c})\nTI - Redes de Computadores (${r})\n  IPv6 (${r})`
  const comAnos = (...anos: [string, string][]) => {
    let f = base()
    for (const [ano, t] of anos) f = importar(f, pedido('s1', `${ano}-01-01`, `${ano}-12-31`, t)).fontes
    return { ...f, efetiva: { modo: 'arvores' as const, serieIds: ['s1'], desde: HOJE } }
  }
  it('T23 10/100 em 2022 e 5/20 em 2026: a taxa sobe mesmo com a contagem caindo', () => {
    const f = comAnos(['2022', T(100, 10, 10)], ['2026', T(20, 5, 10)])
    const r = incidenciaDasFontes({ ...estadoCom(), fontes: f }, HOJE)
    const crase = r.porItem.get(1)!
    expect(crase.taxaHistorica).toBeCloseTo(0.1, 5)
    expect(crase.taxaRecente).toBeCloseTo(0.25, 5)
    expect(crase.observadas).toBe(15)
    expect(crase.deltaPP).toBeCloseTo(15, 5)
    expect(crase.tendencia).toBe('alta') // a taxa sobe, não "cai por contagem bruta"
    // T28 amostra pequena: não afirma
    const f2 = comAnos(['2022', T(100, 10, 10)], ['2026', T(8, 4, 10)])
    expect(incidenciaDasFontes({ ...estadoCom(), fontes: f2 }, HOJE).porItem.get(1)!.tendencia).toBe('inconclusiva')
  })
  it('T24 um período amplo único: incidência geral, tendência indisponível', () => {
    const r = incidenciaDasFontes({ ...estadoCom(), fontes: comAnos(['2025', T(60, 30, 10)]) }, HOJE)
    expect(r.porItem.get(1)).toMatchObject({ tendencia: 'indisponivel', observadas: 30 })
  })
  it('T26 recência desligada: pesos iguais; ligada, o ano antigo pesa menos', () => {
    const f = comAnos(['2016', T(100, 90, 10)], ['2026', T(100, 10, 10)])
    const ligada = incidenciaDasFontes({ ...estadoCom(), criterioProvas: { ...criterioPadrao(''), recencia: true, meiaVidaAnos: 2 }, fontes: f }, HOJE).porItem.get(1)!.taxa!
    const desligada = incidenciaDasFontes({ ...estadoCom(), criterioProvas: { ...criterioPadrao(''), recencia: false, meiaVidaAnos: 2 }, fontes: f }, HOJE).porItem.get(1)!.taxa!
    expect(desligada).toBeCloseTo(0.5, 5)
    expect(ligada).toBeLessThan(0.2)
  })
  it('T33/C1 sem evidência elegível: a incidência fica desconhecida, a foto antiga não volta', () => {
    const e = estadoCom({ ...base(), efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } })
    const comFoto = { ...e, editalItens: e.editalItens.map((i) => ({ ...i, incid: 9, pct: 0.5 })) }
    const v = comIncidenciaVigente(comFoto, HOJE)
    expect(v.editalItens.every((i) => i.incid === undefined)).toBe(true)
  })
  it('modo provas (padrão) não é alterado pelas fontes', () => {
    const e = estadoCom(comAnos(['2025', T(60, 30, 10)]))
    const sem = { ...e, fontes: { ...e.fontes!, efetiva: undefined } }
    expect(comIncidenciaVigente(sem, HOJE).editalItens).toEqual(sem.editalItens)
  })
  it('aplica nos itens: incid = taxa condicional ×100 e partes que fecham a matéria', () => {
    const e = estadoCom(comAnos(['2025', T(60, 30, 10)]))
    const v = comIncidenciaVigente(e, HOJE)
    const port = v.editalItens.filter((i) => i.materiaId === 'port')
    expect(port.map((i) => i.incid)).toEqual([50, 50])
    expect(port.reduce((s, i) => s + (i.pct ?? 0), 0)).toBeCloseTo(1, 5)
  })
  it('T10 importar árvore não toca Log, sessões nem caderno de erros', () => {
    const e = estadoCom()
    const depois = { ...e, fontes: importar(base(), pedido('s1', '2025-01-01', '2025-12-31', T25)).fontes }
    expect(depois.log).toBe(e.log)
    expect(depois.sessoes).toBe(e.sessoes)
    expect(depois.errosTec).toBe(e.errosTec)
  })
})

describe('T37/T38: backup, migração e reimportação', () => {
  it('estado antigo sem fontes continua válido e o novo sobrevive ao JSON (ids, versões, decisões, escolha)', () => {
    const antigo = estadoCom()
    expect('fontes' in { ...antigo, fontes: undefined } && antigo.fontes === undefined).toBe(true)
    let f = importar(base(), pedido('s1', '2025-01-01', '2025-12-31', T25)).fontes
    f = { ...f, decisoes: { x: { destino: 'fora' } }, efetiva: { modo: 'arvores', serieIds: ['s1'], desde: HOJE } }
    const volta = JSON.parse(JSON.stringify({ ...antigo, fontes: f })) as EstadoApp
    expect(volta.fontes).toEqual(f)
    expect(volta.fontes!.instantaneos[0].textoOrigem).toBe(T25)
    // reimportar o mesmo texto depois da restauração continua idempotente
    expect(importar(volta.fontes!, pedido('s1', '2025-01-01', '2025-12-31', T25)).resultado.tipo).toBe('identico')
  })
  it('T17 novo ano reaproveita as decisões de caminho já confirmadas', () => {
    const a = arvore(T25)
    const alvo = a.c.nos.find((n) => n.nome === 'Topico Alheio')!.id
    const f = { ...fontesVazias(), decisoes: { [alvo]: { destino: 'item' as const, n: 2, item: 'Pontuação' } } }
    const b = arvore(T25.replace('Crase (30)', 'Crase (31)').replace('Língua Portuguesa (60)', 'Língua Portuguesa (61)'))
    const k = classificar(estadoCom(), f, b.c.nos, b.c.parcelas)
    expect(k.parcelas.find((p) => p.nome === 'Topico Alheio')).toMatchObject({ estado: 'mapeado', itemN: 2, origem: 'decisao' })
  })
})
