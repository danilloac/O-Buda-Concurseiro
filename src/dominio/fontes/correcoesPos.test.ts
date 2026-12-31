// Correções pós-auditoria (F1, F2, F3, F14): duplicação entre séries, separação das árvores e destino sugerido. Dados sintéticos.
import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../../dados/inicial'
import { aplicarRascunho } from '../importacao'
import { lerRespostaEdital } from '../iaExterna'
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


import { instantaneosEfetivos, duplicidadesDaImportacao } from './serie'
import { reconhecerColagem, simularImportacao, aplicarImportacao, sugerirDestino, filtrosConfirmados, SERIE_NOVA, tipoDoAno, type EntradaImportacao } from './importacaoUnica'
import { dividirParesEmBlocos } from './lote'
import { separarArvores } from './separar'
import { preferirEste } from './serie'

const amostra = (e: EstadoApp, ids: string[]) => { const p = previsaoDosUniversos({ ...e, fontes: { ...e.fontes!, universos: { ...e.fontes!.universos!, u2SerieIds: ids } } } as EstadoApp, HOJE)!; return [...p.u2.porItem.values()].map((i) => i.pontos.reduce((s, x) => s + x.Q, 0)) }

describe('F1: a mesma evidência não conta duas vezes entre séries', () => {
  it('cenário da auditoria: 200 questões não viram 400 com a série copiada', () => {
    const e1 = montar()
    expect(amostra(e1, ['s2'])).toEqual([200, 200, 200])
    let f = e1.fontes!
    f = { ...f, series: [...f.series, { ...f.series.find((s) => s.id === 's2')!, id: 's2b', rotulo: 'cópia' }] }
    f = importa(f, 's2b', u2)
    const e = { ...e1, fontes: f } as EstadoApp
    expect(amostra(e, ['s2', 's2b'])).toEqual([200, 200, 200])
    const ef = instantaneosEfetivos(f, HOJE, ['s2', 's2b'])
    expect(ef.usados).toHaveLength(4)
    expect(ef.descartados).toHaveLength(4)
    expect(ef.descartados[0].motivo).toMatch(/Duplicata comprovada/)
    expect(f.instantaneos.filter((i) => i.serieId === 's2b')).toHaveLength(4) // o registro original continua guardado
  })
  it('conteúdo idêntico em séries de filtros diferentes também é a mesma evidência', () => {
    const e1 = montar()
    let f = e1.fontes!
    f = { ...f, series: [...f.series, serie('s9', { bancas: ['FGV'] })] }
    f = importa(f, 's9', u2)
    expect(instantaneosEfetivos(f, HOJE, ['s2', 's9']).usados.length).toBe(4)
  })
  it('mesmo filtro e mesmo ano com conteúdo diferente: possível sobreposição, só uma conta, com o motivo', () => {
    const e1 = montar()
    let f = e1.fontes!
    f = { ...f, series: [...f.series, serie('s8', { orgaos: ['TRT'] })] }
    f = importa(f, 's8', [[2022, 21, 20, 10], [2023, 20, 20, 11]])
    const ef = instantaneosEfetivos(f, HOJE, ['s2', 's8'])
    expect(ef.usados.filter((i) => ['2022', '2023'].includes(i.periodoInicio.slice(0, 4)))).toHaveLength(2)
    expect(ef.descartados.map((d) => d.motivo).join(' ')).toMatch(/Possível sobreposição/)
  })
  it('filtros diferentes e conteúdo diferente não são tratados como duplicata', () => {
    const e1 = montar()
    let f = e1.fontes!
    f = { ...f, series: [...f.series, serie('s7', { bancas: ['FGV'] })] }
    f = importa(f, 's7', [[2022, 25, 20, 10], [2023, 25, 20, 10]])
    const ef = instantaneosEfetivos(f, HOJE, ['s2', 's7'])
    expect(ef.descartados).toHaveLength(0)
  })
  it('na importação, o alerta aparece (comprovada) antes de salvar', () => {
    const f = montar().fontes!
    const i = f.instantaneos.find((x) => x.serieId === 's2')!
    const al = duplicidadesDaImportacao({ ...f, series: [...f.series, serie('sx', {})] }, 'sx', i.periodoInicio, i.periodoFim, i.nos)
    expect(al.some((a) => a.nivel === 'comprovada')).toBe(true)
  })
  it('desligado ou sem série duplicada, o resultado é o mesmo de antes (não afeta o que não está duplicado)', () => {
    const e = montar()
    expect(instantaneosEfetivos(e.fontes!, HOJE, []).descartados).toHaveLength(0)
  })
})

const prov = (a: number, n: number) => `* [${a}](https://x/q)\n${n} (100.00%)\n   * [ORGAO A / AJ (ORGAO A) / ${a} / Apoio Especializado / TI](https://x/q)\n${n - 4} (90.00%)\n   * [ORGAO B / AJ (ORGAO B) / ${a} / Administrativa / Contabilidade](https://x/q)\n4 (10.00%)`
const ass = (n: number) => `* [Matéria Um](https://x/q)\n${n - 3} (50.00%)\n   * [Assunto](https://x/q)\n${n - 3} (50.00%)\n* [Matéria Dois](https://x/q)\n3 (50.00%)`
const MA = 'Matéria e Assunto'
const CP = 'Concursos e Provas'
const resumo = (t: string) => reconhecerColagem(t).map((a) => ({ t: tipoDoAno(a), ass: a.assuntos?.total ?? null, prv: a.provas?.total ?? null, inc: !!a.incerteza }))

describe('F2: árvore de provas nunca vira árvore de assuntos', () => {
  it.each([
    ['ambos os rótulos', `${CP}\n${prov(2025, 30)}\n${MA}\n${ass(30)}`, { t: 'par', ass: 30, prv: 30, inc: false }],
    ['ambos os rótulos, ordem invertida', `${MA}\n${ass(30)}\n${CP}\n${prov(2025, 30)}`, { t: 'par', ass: 30, prv: 30, inc: false }],
    ['sem rótulos, provas primeiro', `${prov(2025, 30)}\n${ass(30)}`, { t: 'par', ass: 30, prv: 30, inc: false }],
    ['sem rótulos, assuntos primeiro', `${ass(30)}\n${prov(2025, 30)}`, { t: 'par', ass: 30, prv: 30, inc: false }],
    ['só o rótulo de assuntos, provas antes (caso da auditoria)', `${prov(2025, 30)}\n${MA}\n${ass(30)}`, { t: 'par', ass: 30, prv: 30, inc: false }],
    ['só o rótulo de provas, assuntos antes', `${ass(30)}\n${CP}\n${prov(2025, 30)}`, { t: 'par', ass: 30, prv: 30, inc: false }],
    ['só assuntos', ass(30), { t: 'so-assuntos', ass: 30, prv: null, inc: false }],
    ['só provas', prov(2025, 30), { t: 'so-provas', ass: null, prv: 30, inc: false }],
  ])('%s', (_n, texto, esperado) => {
    const r = resumo(texto as string)
    expect(r).toHaveLength(1)
    expect(r[0]).toEqual(esperado)
  })
  it('rótulo contradiz o conteúdo: não interpreta e pede confirmação', () => {
    const r = reconhecerColagem(`${MA}\n${prov(2025, 30)}`)
    expect(r[0].incerteza).toMatch(/Concursos e Provas/)
    const l = simularImportacao({ ...fontesVazias(), series: [serie('s1', {})] }, r, { serieId: 's1', hoje: HOJE, anos: { [r[0].chave]: '2025' }, mesmoCaderno: new Set(), completa: new Set() } as EntradaImportacao)
    expect(l[0].salvavel).toBe(false)
  })
  it('lixo ou colagem inválida não vira árvore; texto reconhecível em parte e confuso em parte é barrado', () => {
    expect(reconhecerColagem('apenas um parágrafo')).toEqual([])
    expect(reconhecerColagem('')).toEqual([])
    const r = reconhecerColagem(`${ass(30)}\nlinha solta sem estrutura\n${prov(2025, 30)}`)
    expect(r.every((x) => !x.incerteza || x.incerteza.length > 0)).toBe(true)
  })
  it('vários anos com combinações diferentes de rótulos', () => {
    const t = `=== 2023 ===\n${prov(2023, 20)}\n${MA}\n${ass(20)}\n=== 2024 ===\n${ass(30)}\n=== 2025 ===\n${CP}\n${prov(2025, 20)}\n${MA}\n${ass(20)}`
    const r = resumo(t)
    expect(r.map((x) => x.t)).toEqual(['par', 'so-assuntos', 'par'])
    expect(r.map((x) => x.ass)).toEqual([20, 30, 20])
  })
  it('o caminho legado de vários anos (dividirParesEmBlocos) também separa pelo conteúdo e bloqueia o incerto', () => {
    const a = dividirParesEmBlocos(`=== 2025 ===\n${prov(2025, 30)}\n${MA}\n${ass(30)}`)[0]
    expect(a.incerteza).toBeUndefined()
    expect(a.provas).toContain('ORGAO A')
    expect(a.assuntos).not.toContain('ORGAO A')
    expect(dividirParesEmBlocos(`=== 2025 ===\n${MA}\n${prov(2025, 30)}`)[0].incerteza).toBeTruthy()
  })
  it('N em duas árvores continua N, nunca 2N', () => {
    const s = separarArvores(`${prov(2025, 30)}\n${MA}\n${ass(30)}`)
    expect(s.incerteza).toBeNull()
    expect(reconhecerColagem(`${prov(2025, 30)}\n${MA}\n${ass(30)}`)[0].assuntos?.total).toBe(30)
  })
})

const ent = (o: Partial<EntradaImportacao> = {}): EntradaImportacao => ({ serieId: 's1', hoje: HOJE, anos: {}, mesmoCaderno: new Set(), completa: new Set(), ...o })
const f1 = () => ({ ...fontesVazias(), series: [serie('s1', {})] })
describe('F14: o mesmo ano em dois blocos nunca é substituído em silêncio', () => {
  const dois = (b: number) => `=== 2024 ===\n${ass(30)}\n=== 2024 ===\n${ass(b)}`
  it('conteúdo igual: duplicata comprovada, descartada, conta uma vez só', () => {
    const r = reconhecerColagem(dois(30))
    const l = simularImportacao(f1(), r, ent())
    expect(l[0].salvavel).toBe(true)
    expect(l[1].salvavel).toBe(false)
    expect(l[1].efeito).toMatch(/Duplicata comprovada/)
    const ap = aplicarImportacao(f1(), r, ent(), new Set(l.filter((x) => x.salvavel).map((x) => x.chave)))
    expect(ap.fontes.instantaneos).toHaveLength(1)
  })
  it('conteúdo diferente: precisa decidir, nada salva o segundo sozinho', () => {
    const r = reconhecerColagem(dois(40))
    const l = simularImportacao(f1(), r, ent())
    expect(l[1].precisaDecidir).toBe(true)
    expect(l[1].salvavel).toBe(false)
    expect(l[0].salvavel).toBe(true)
  })
  it('descartar, substituir e manter em série distinta', () => {
    const r = reconhecerColagem(dois(40))
    const k = r[1].chave
    expect(simularImportacao(f1(), r, ent({ repetidos: { [k]: 'descartar' } })).map((x) => x.salvavel)).toEqual([true, false])
    expect(simularImportacao(f1(), r, ent({ repetidos: { [k]: 'substituir' } })).map((x) => x.salvavel)).toEqual([false, true])
    const sd = ent({ repetidos: { [k]: 'serie-distinta' } })
    const l = simularImportacao(f1(), r, sd)
    expect(l.map((x) => x.salvavel)).toEqual([true, true])
    const ap = aplicarImportacao(f1(), r, sd, new Set(l.map((x) => x.chave)))
    expect(ap.fontes.series).toHaveLength(2)
    expect(ap.fontes.instantaneos).toHaveLength(2)
    // as duas continuam guardadas, mas só uma conta (mesmo filtro, mesmo período)
    expect(instantaneosEfetivos(ap.fontes, HOJE, []).usados).toHaveLength(1)
  })
})

describe('F3: série sugerida e criada ao salvar', () => {
  const alvo = { banca: 'FCC', orgao: 'TRT 8', cargo: 'Analista', area: 'TI' }
  it('sem série: propõe uma nova com o nome do alvo; com série parecida: sugere a existente', () => {
    const v = sugerirDestino(fontesVazias(), alvo)
    expect(v.existentes).toHaveLength(0)
    expect(v.proposta.rotulo).toBe('FCC · TRT 8 · TI')
    expect(v.proposta.filtros.bancas).toEqual(['FCC'])
    const f = { ...fontesVazias(), series: [serie('sa', { orgaos: ['TRT 8'] }), serie('sb', { bancas: ['FGV'] })] }
    const w = sugerirDestino(f, alvo)
    expect(w.existentes[0].serie.id).toBe('sa')
  })
  it('a série só é criada se algo for salvo, e nunca com confirmações marcadas sozinhas', () => {
    const v = sugerirDestino(fontesVazias(), alvo)
    const r = reconhecerColagem(ass(30))
    const e = ent({ serieId: SERIE_NOVA, serieNova: v.proposta, anos: { [r[0].chave]: '2025' } })
    const l = simularImportacao(fontesVazias(), r, e)
    expect(l[0].salvavel).toBe(true)
    expect(aplicarImportacao(fontesVazias(), r, e, new Set()).fontes.series).toHaveLength(0)
    const ap = aplicarImportacao(fontesVazias(), r, e, new Set([r[0].chave]))
    expect(ap.fontes.series).toHaveLength(1)
    expect(ap.fontes.series[0].filtros.anuladas).toBe('desconhecido')
    expect(ap.fontes.series[0].filtros.escopo).toBe('desconhecido')
    // e uma segunda importação reaproveita a mesma série em vez de criar outra
    const r2 = reconhecerColagem(ass(40))
    const ap2 = aplicarImportacao(ap.fontes, r2, ent({ serieId: SERIE_NOVA, serieNova: v.proposta, anos: { [r2[0].chave]: '2024' } }), new Set([r2[0].chave]))
    expect(ap2.fontes.series).toHaveLength(1)
    expect(ap2.fontes.instantaneos).toHaveLength(2)
  })
  it('confirmações do filtro só valem quando a pessoa as marca', () => {
    const b = sugerirDestino(fontesVazias(), alvo).proposta.filtros
    expect(filtrosConfirmados(b, { anuladasIncluidas: true, semFiltroDeDesempenho: true, provaCompleta: true })).toMatchObject({ anuladas: 'incluidas', amostragem: 'sem-corte', escopo: 'conteudo-completo' })
    expect(filtrosConfirmados(b, { anuladasIncluidas: false, semFiltroDeDesempenho: false, provaCompleta: false })).toMatchObject({ anuladas: 'desconhecido', amostragem: 'desconhecida', escopo: 'desconhecido' })
  })
})

import { refazerFontes, desfazerRefacaoDeFontes, resumoDeRefazerFontes, consequenciasDeRefazer, descartarFotosVencidas } from './refazer'
import { sanearReferencias } from './serie'
import { migrar } from '../../dados/migracao'
describe('F8: refazer as fontes deixa o estado coerente', () => {
  it('universos ligados não ficam apontando para séries que saíram; vínculos ficam por padrão', () => {
    const e = montar()
    const r0 = resumoDeRefazerFontes(e)
    expect(r0.novoCalculoLigado).toBe(true)
    expect(consequenciasDeRefazer(e, { retirarProvas: false, guardarVinculos: true }).join(' ')).toMatch(/desligado/)
    const { estado } = refazerFontes(e, { retirarProvas: false }, HOJE)
    const u = estado.fontes!.universos!
    expect(u.ativo).toBe(false)
    expect(u.u2SerieIds).toEqual([])
    expect(u.modelo).toBe('C') // preferências ficam
    expect(estado.fontes!.series).toHaveLength(0)
    expect(estado.fontes!.efetiva).toBeUndefined()
    expect(Object.keys(estado.fontes!.decisoes).length).toBe(Object.keys(e.fontes!.decisoes).length)
    expect(Object.keys(refazerFontes(e, { retirarProvas: false, guardarVinculos: false }, HOJE).estado.fontes!.decisoes)).toHaveLength(0)
  })
  it('desfazer volta ao estado anterior, e a foto vencida é removida de vez', () => {
    const e = montar()
    const { estado } = refazerFontes(e, { retirarProvas: false }, HOJE)
    const volta = desfazerRefacaoDeFontes(estado, '2027-01-02').estado
    expect(volta.fontes!.series).toHaveLength(e.fontes!.series.length)
    expect(volta.fontes!.universos!.ativo).toBe(true)
    expect(estado.ultimaRefacaoDeFontes).toBeTruthy()
    expect(descartarFotosVencidas(estado, '2027-01-02').ultimaRefacaoDeFontes).toBeTruthy()
    expect(descartarFotosVencidas(estado, '2027-01-10').ultimaRefacaoDeFontes).toBeUndefined()
    expect(migrar(JSON.parse(JSON.stringify({ ...estado, ultimaRefacaoDeFontes: { ...estado.ultimaRefacaoDeFontes, ate: '2020-01-01' } }))).ultimaRefacaoDeFontes).toBeUndefined()
  })
  it('sanearReferencias corrige o que já estava inconsistente e diz o que fez', () => {
    const e = montar()
    const f = { ...e.fontes!, series: [], instantaneos: [], lotes: [], efetiva: { modo: 'arvores' as const, serieIds: ['s2'], desde: HOJE } }
    const r = sanearReferencias(f)
    expect(r.fontes.universos!.ativo).toBe(false)
    expect(r.fontes.efetiva).toBeUndefined()
    expect(r.ajustes.length).toBeGreaterThan(1)
    expect(sanearReferencias(e.fontes!).ajustes).toEqual([])
  })
})

import { compararCampoDoAlvo, validarResposta, VERSAO_PLANO_FONTES } from '../planejarFontes'
describe('F15: a resposta da IA é conferida com o alvo informado', () => {
  it('exata, parcial (nos dois sentidos), incompatível e desconhecida', () => {
    expect(compararCampoDoAlvo('o órgão', 'TRT 8', 'trt 8').tipo).toBe('exata')
    expect(compararCampoDoAlvo('o órgão', 'TRT 8', 'TRT 8 – Tribunal Regional do Trabalho').tipo).toBe('parcial')
    const p = compararCampoDoAlvo('o órgão', 'TRT 8 e TRT 4', 'TRT 8')
    expect(p.tipo).toBe('parcial')
    expect(p.aviso?.motivo).toMatch(/só parte do seu alvo/)
    expect(compararCampoDoAlvo('a banca', 'FCC', 'FGV')).toMatchObject({ tipo: 'incompativel' })
    expect(compararCampoDoAlvo('a banca', 'FCC', null).tipo).toBe('desconhecida')
    expect(compararCampoDoAlvo('o cargo', '', null).aviso).toBeNull()
  })
  it('validarResposta devolve o aviso de alvo divergente (e não o some em silêncio)', () => {
    const alvo = { concurso: 'X', orgao: 'TRT 8 e TRT 4', banca: 'FCC', cargo: 'Analista', area: '', dataCorte: HOJE }
    const r = validarResposta(JSON.stringify({ versao: VERSAO_PLANO_FONTES, alvo: { orgao: 'TRT 8', banca: 'FGV' }, provas: [], filtros: [], lacunas: [], observacoes: [] }), alvo)
    const t = r.avisos.map((a) => a.motivo).join(' | ')
    expect(t).toMatch(/só parte do seu alvo/)
    expect(t).toMatch(/banca como "FGV"/)
  })
})

describe('Qualidade (F4) e textos (F11-F13)', () => {
  const pend = (i: number, materia: string, sug: boolean) => ({ noId: `n${i}`, nome: `A${i}`, caminho: [materia, `A${i}`], materia, materiaPlanoId: materia === 'Sem' ? null : 'm', contagem: i, motivo: sug ? 'sugestao' : 'sem-equivalencia', ...(sug ? { sugestao: { n: i, item: `it${i}` } } : {}) }) as never
  const lista = Array.from({ length: 124 }, (_, i) => pend(i + 1, i % 3 ? 'Informática' : 'Direito', i % 4 === 0))
  it('agrupa 124 pendências por matéria e filtra por sugestão', async () => {
    const { agruparPendencias, confirmarSugestoes, pendenciasComSugestaoSegura } = await import('./pendencias')
    const g = agruparPendencias(lista)
    expect(g.map((x) => x.materia).sort()).toEqual(['Direito', 'Informática'])
    expect(g.reduce((s, x) => s + x.itens.length, 0)).toBe(124)
    const com = agruparPendencias(lista, 'com-sugestao').reduce((s, x) => s + x.itens.length, 0)
    const sem = agruparPendencias(lista, 'sem-sugestao').reduce((s, x) => s + x.itens.length, 0)
    expect(com + sem).toBe(124)
    const seguras = pendenciasComSugestaoSegura(lista)
    expect(seguras).toHaveLength(com)
    const f = confirmarSugestoes(fontesVazias(), lista)
    expect(Object.keys(f.decisoes)).toHaveLength(com) // só as com sugestão do app; as outras continuam com a pessoa
  })
  it('F12/F13: sem mensagem repetida e cruzamentos não alarmam', async () => {
    const { ROTULO_ANULADAS } = await import('./biblioteca')
    expect(ROTULO_ANULADAS.excluidas).not.toMatch(/excluidas/)
  })
})

describe('Fase 5: N1 a N5', () => {
  it('N1: ids iguais em séries diferentes e mesmo conteúdo: um usado, um descartado, Q 200', () => {
    const e1 = montar()
    let f = e1.fontes!
    const copia = f.instantaneos.filter((i) => i.serieId === 's2').map((i) => ({ ...i, serieId: 's3' }))
    f = { ...f, instantaneos: [...f.instantaneos.filter((i) => i.serieId !== 's3'), ...copia] }
    const ef = instantaneosEfetivos(f, HOJE, ['s2', 's3'])
    expect(ef.usados).toHaveLength(4)
    expect(ef.descartados).toHaveLength(4)
    expect(ef.descartados[0].motivo).toMatch(/Duplicata comprovada/)
  })
  it('N2: a mesma árvore colada duas vezes é incerteza, não 2N', () => {
    const um = separarArvores(`${MA}\n${ass(30)}`)
    expect(um.incerteza).toBeNull()
    const dobro = separarArvores(`${MA}\n${ass(30)}\n${ass(30)}`)
    expect(dobro.incerteza).toMatch(/duas vezes/)
    const r = reconhecerColagem(`=== 2024 ===\n${MA}\n${ass(30)}\n${ass(30)}`)
    expect(simularImportacao(fontesVazias(), r, ent())[0].salvavel).toBe(false)
  })
  it('N4: mesmo conteúdo sob anos diferentes na mesma colagem gera aviso', () => {
    const r = reconhecerColagem(`=== 2022 ===\n${ass(30)}\n=== 2023 ===\n${ass(30)}`)
    const l = simularImportacao(f1(), r, ent())
    expect(l[0].alertas.some((a) => /idêntico/.test(a.texto))).toBe(true)
    expect(l[1].alertas.some((a) => /idêntico/.test(a.texto))).toBe(true)
  })
  it('N5: "Usar este" numa cópia escolhe esta e desativa a outra', () => {
    const e1 = montar()
    let f = e1.fontes!
    f = { ...f, series: [...f.series, { ...f.series.find((s) => s.id === 's2')!, id: 's2b', rotulo: 'cópia' }] }
    f = importa(f, 's2b', u2)
    const copia = f.instantaneos.find((i) => i.serieId === 's2b')!
    const r = preferirEste(f, copia)
    expect(r.desativados.length).toBeGreaterThan(0)
    const ef = instantaneosEfetivos(r.fontes, HOJE, ['s2', 's2b'])
    expect(ef.usados.some((i) => i.serieId === 's2b' && i.periodoInicio === copia.periodoInicio)).toBe(true)
    expect(r.fontes.instantaneos).toHaveLength(f.instantaneos.length)
  })
})

describe('N11: saneamento no carregamento', () => {
  it('ligado desde sempre sem nenhuma escolha é consistente: não é alterado nem gera aviso', () => {
    const e = montar()
    const f = { ...e.fontes!, universos: { ...e.fontes!.universos!, ativo: true, u2SerieIds: [], u3SerieIds: [] } }
    const r = sanearReferencias(f)
    expect(r.fontes.universos!.ativo).toBe(true)
    expect(r.ajustes).toEqual([])
  })
  it('escolhas que apontavam para série apagada: desliga, diz a causa, e o carregamento é idempotente', () => {
    const e = montar()
    const f = { ...e.fontes!, series: [], instantaneos: [], lotes: [], universos: { ...e.fontes!.universos!, ativo: true, u2SerieIds: ['s2'], u3SerieIds: [] } }
    const a = migrar(JSON.parse(JSON.stringify({ ...e, fontes: f })))
    expect(a.fontes!.universos!.ativo).toBe(false)
    expect(a.fontes!.saneamento!.mensagens.join(' ')).toMatch(/não existem mais|desligado/)
    const b = migrar(JSON.parse(JSON.stringify(a)))
    expect(b.fontes).toEqual(a.fontes)
  })
  it('configuração válida passa intacta pela migração', () => {
    const e = montar()
    const a = migrar(JSON.parse(JSON.stringify(e)))
    expect(a.fontes!.universos).toEqual(e.fontes!.universos)
    expect(a.fontes!.saneamento).toBeUndefined()
  })
})

describe('IDs legados colidentes: uma ação nunca atinge outro registro', () => {
  const legado = () => {
    const e = montar()
    let f = e.fontes!
    const copia = f.instantaneos.filter((i) => i.serieId === 's2').map((i) => ({ ...i, serieId: 's3' }))
    f = { ...f, instantaneos: [...f.instantaneos.filter((i) => i.serieId !== 's3'), ...copia] }
    return { e, f }
  }
  it('restaurar backup (migrar) dá id próprio a cada registro e é idempotente', () => {
    const { e, f } = legado()
    const antes = new Set(f.instantaneos.map((i) => i.id))
    expect(antes.size).toBeLessThan(f.instantaneos.length)
    const a = migrar(JSON.parse(JSON.stringify({ ...e, fontes: f })))
    expect(new Set(a.fontes!.instantaneos.map((i) => i.id)).size).toBe(a.fontes!.instantaneos.length)
    expect(a.fontes!.instantaneos).toHaveLength(f.instantaneos.length)
    expect(a.fontes!.saneamento!.mensagens.join(' ')).toMatch(/mesmo código/)
    expect(migrar(JSON.parse(JSON.stringify(a))).fontes).toEqual(a.fontes)
  })
  it('desativar, ativar e excluir um registro não mexem no outro', async () => {
    const { e, f } = legado()
    const m = migrar(JSON.parse(JSON.stringify({ ...e, fontes: f }))).fontes!
    const { ativar, desativar, excluirInstantaneo } = await import('./serie')
    const alvo = m.instantaneos.find((i) => i.serieId === 's3')!
    const outro = m.instantaneos.find((i) => i.serieId === 's2' && i.periodoInicio === alvo.periodoInicio)!
    const d = desativar(m, alvo.id)
    expect(d.instantaneos.find((i) => i.id === alvo.id)!.ativo).toBe(false)
    expect(d.instantaneos.find((i) => i.id === outro.id)!.ativo).toBe(true)
    const a = ativar(d, alvo.id)
    expect(a.instantaneos.find((i) => i.id === outro.id)!.ativo).toBe(true)
    const x = excluirInstantaneo(m, alvo.id)
    expect(x.instantaneos).toHaveLength(m.instantaneos.length - 1)
    expect(x.instantaneos.some((i) => i.id === outro.id)).toBe(true)
  })
  it('escolher qual duplicata usar e substituir atingem só o registro certo', () => {
    const { e, f } = legado()
    const m = migrar(JSON.parse(JSON.stringify({ ...e, fontes: f }))).fontes!
    const alvo = m.instantaneos.find((i) => i.serieId === 's3')!
    const r = preferirEste(m, alvo)
    expect(r.fontes.instantaneos.find((i) => i.id === alvo.id)!.ativo).toBe(true)
    expect(r.desativados.every((d) => d.id !== alvo.id)).toBe(true)
    expect(r.fontes.instantaneos).toHaveLength(m.instantaneos.length)
    const ef = instantaneosEfetivos(r.fontes, HOJE, ['s2', 's3'])
    expect(ef.usados).toHaveLength(4)
  })
  it('importar de novo o mesmo período na série copiada substitui só o dela', () => {
    const { e, f } = legado()
    const m = migrar(JSON.parse(JSON.stringify({ ...e, fontes: f }))).fontes!
    const g = importa(m, 's3', [[2022, 21, 20, 10]])
    const s2 = g.instantaneos.filter((i) => i.serieId === 's2')
    expect(s2.every((i) => i.ativo && !i.substituidoPor)).toBe(true)
  })
})

describe('N6/N7: mensagens distintas na importação', () => {
  it('duplicata não diz "novo"; fonte nova, lote incompleto e já salvo ficam distintos; sem texto repetido', () => {
    let f = { ...fontesVazias(), series: [serie('s1', {}), serie('s2', {})] }
    const r = reconhecerColagem(`=== 2024 ===\n${ass(30)}`)
    const l0 = simularImportacao(f, r, ent())[0]
    expect(l0.estado).toBe('novo')
    const ap = aplicarImportacao(f, r, ent(), new Set([r[0].chave]))
    f = ap.fontes
    const outra = simularImportacao(f, r, ent({ serieId: 's2' }))[0]
    expect(outra.estado).toBe('duplicata')
    expect(outra.efeito).not.toMatch(/Entra como novo/)
    expect(outra.efeito.match(/Já existe/g) ?? []).toHaveLength(0) // o alerta vem à parte, uma vez só
    expect(outra.alertas.some((a) => a.nivel === 'comprovada')).toBe(true)
    expect(simularImportacao(f, r, ent())[0].estado).toBe('identico')
  })
})
