import { describe, expect, it } from 'vitest'
import { estadoSemente } from '../teste/semente/inicial'
import {
  alvoSugerido, consolidarColeta, etapaInicial, gerarPromptPlanejamento, inventarioDoEstado, opcoesPadrao, receitaDoFiltro, resumoPorUniverso,
  urlHttpSegura, validarResposta, VERSAO_PLANO_FONTES, type AlvoDoPlanejamento, type Inventario,
} from './planejarFontes'

const alvo: AlvoDoPlanejamento = { concurso: 'Concurso Sintético 2027', orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', area: 'Sistemas', dataCorte: '2026-12-30' }
const vazio: Inventario = { provas: [], series: [], materiasDoEdital: ['Matéria X'], anosSemFonte: [2022, 2023] }
const prova = (o: object = {}) => ({ id: 'p01', concurso: 'Prova A', orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', dataAplicacao: '2024-05-10', universos: ['U1', 'U2'], prioridade: 'essencial', similaridade: 'alta', justificativa: 'j', status: 'verificada', urlFonte: 'https://exemplo.org/p', urlProva: null, urlGabarito: null, ...o })
const filtro = (o: object = {}) => ({ id: 'f01', serie: 'Tendência da banca', universos: ['U3'], prioridade: 'essencial', anoInicio: 2025, anoFim: 2025, bancas: ['Banca Beta'], orgaosIncluir: [], orgaosExcluir: ['Órgão Alfa'], cargosAreas: ['Analista'], escopo: 'completo', incluirAnuladas: true, semFiltroDesempenho: true, exportacoes: ['materia-assunto', 'concurso-provas'], sobreposicao: 'a-verificar', justificativa: 'j', status: 'proposto', ...o })
const resp = (provas: object[] = [], filtros: object[] = [], extra: object = {}) => JSON.stringify({ versao: VERSAO_PLANO_FONTES, alvo: { orgao: 'Órgão Alfa', banca: 'Banca Beta' }, provas, filtros, lacunas: [], observacoes: [], ...extra })

describe('MU23/MU31/MU32: prompt', () => {
  it('traz o alvo, as opções e as instruções obrigatórias, sem órgãos fixos', () => {
    const p = gerarPromptPlanejamento(alvo, { ...opcoesPadrao(), modo: 'filtros', limiteProvas: 8, esforco: 'ampliada' }, vazio)
    for (const t of ['Órgão Alfa', 'Banca Beta', 'somente filtros anuais', 'Limite de provas: 8', 'ampliada', 'U1 — Composição', 'U3 — Tendência', 'buda-plano-fontes-v1', 'Não invente concursos']) expect(p).toContain(t)
    expect(p).not.toMatch(/TRT|FCC|PRF|TRF|TJ\b/)
  })
  it('banca desconhecida: U3 pendente e nada inventado', () => {
    const p = gerarPromptPlanejamento({ ...alvo, banca: null, cargo: '' }, opcoesPadrao(), vazio)
    expect(p).toContain('Banca desconhecida')
    expect(p).toContain('DESCONHECIDO')
  })
  it('só metadados públicos: nada de log, erros ou conta do estado semente', () => {
    const e = estadoSemente()
    const a = alvoSugerido(e, '2026-12-30')
    const p = gerarPromptPlanejamento(a, opcoesPadrao(), inventarioDoEstado(e, a, opcoesPadrao()))
    const parteDoApp = p.slice(p.indexOf('CONCURSO-ALVO'), p.indexOf('UNIVERSOS\n'))
    expect(parteDoApp).not.toMatch(/acertos|resolvidas|@|senha|token|sessao|sessão/i)
  })
  it('antes do edital: pede planejamento provisório', () => {
    expect(gerarPromptPlanejamento(alvo, opcoesPadrao(), { ...vazio, materiasDoEdital: [] })).toContain('edital ainda não importado')
  })
})

describe('MU25/MU26: validação da resposta', () => {
  it('aceita JSON puro e bloco ```json com texto em volta', () => {
    const j = resp([prova()])
    expect(validarResposta(j, alvo).plano?.provas).toHaveLength(1)
    expect(validarResposta(`Resumo...\n\`\`\`json\n${j}\n\`\`\`\nfim`, alvo).plano?.provas).toHaveLength(1)
  })
  it('JSON inválido, versão errada e tamanho: nada é aproveitado', () => {
    expect(validarResposta('isso não é json', alvo).ok).toBe(false)
    expect(validarResposta(resp([], [], { versao: 'outra' }), alvo).ok).toBe(false)
    expect(validarResposta('x'.repeat(300_000), alvo).ok).toBe(false)
  })
  it('URL que não é http(s), id repetido e prova futura bloqueiam a entrada', () => {
    const r = validarResposta(resp([prova({ urlFonte: 'javascript:alert(1)' }), prova({ id: 'p02' }), prova({ id: 'p02' }), prova({ id: 'p03', dataAplicacao: '2027-03-01' })]), alvo)
    expect(r.plano!.provas.map((p) => p.id)).toEqual(['p02'])
    expect(r.bloqueios.map((b) => b.motivo).join('|')).toMatch(/http\(s\)/)
    expect(r.bloqueios.map((b) => b.motivo).join('|')).toMatch(/repetido/)
    expect(r.bloqueios.map((b) => b.motivo).join('|')).toMatch(/corte/)
    expect(urlHttpSegura('data:text/html,<script>')).toBeNull()
  })
  it('verificada sem URL de evidência é recusada; a verificar sem link vira lacuna de pesquisa, não prova', () => {
    const r = validarResposta(resp([prova({ urlFonte: null }), prova({ id: 'p02', status: 'a-verificar', urlFonte: null })]), alvo)
    expect(r.bloqueios).toHaveLength(1)
    expect(r.plano!.provas[0].status).toBe('a-verificar')
  })
  it('HTML dentro dos textos é só texto (nunca interpretado) e universos duplicados são recusados', () => {
    const r = validarResposta(resp([prova({ concurso: '<img src=x onerror=alert(1)>' }), prova({ id: 'p02', universos: ['U1', 'U1'] })]), alvo)
    expect(r.plano!.provas[0].concurso).toContain('<img')
    expect(r.bloqueios).toHaveLength(1)
  })
})

describe('MU27/MU28: elegibilidade dos filtros', () => {
  it('U1 com receita restrita é bloqueado', () => {
    expect(validarResposta(resp([], [filtro({ universos: ['U1'], escopo: 'restrito' })]), alvo).bloqueios[0].motivo).toMatch(/U1/)
  })
  it('filtro de desempenho pessoal e exclusão de anuladas são bloqueados', () => {
    const r = validarResposta(resp([], [filtro({ semFiltroDesempenho: false }), filtro({ id: 'f02', incluirAnuladas: false })]), alvo)
    expect(r.plano!.filtros).toHaveLength(0)
    expect(r.bloqueios).toHaveLength(2)
  })
  it('U3 de outra banca é bloqueado; filtro sem as duas árvores também', () => {
    const r = validarResposta(resp([], [filtro({ bancas: ['Outra'] }), filtro({ id: 'f02', exportacoes: ['materia-assunto'] })]), alvo)
    expect(r.plano!.filtros).toHaveLength(0)
  })
  it('sobreposição declarada bloqueia; a verificar avisa e nunca afirma soma segura', () => {
    const r = validarResposta(resp([], [filtro({ sobreposicao: 'sobreposta' }), filtro({ id: 'f02' })]), alvo)
    expect(r.plano!.filtros.map((f) => f.id)).toEqual(['f02'])
    expect(r.avisos.some((a) => /não some/.test(a.motivo))).toBe(true)
  })
  it('prova de outra banca sai de U3 mas segue em U1/U2; só U3 é recusada', () => {
    const r = validarResposta(resp([prova({ banca: 'Outra', universos: ['U2', 'U3'] }), prova({ id: 'p02', banca: 'Outra', universos: ['U3'] })]), alvo)
    expect(r.plano!.provas).toHaveLength(1)
    expect(r.plano!.provas[0].universos).toEqual(['U2'])
    expect(r.bloqueios).toHaveLength(1)
  })
})

describe('MU31: banca desconhecida', () => {
  it('U3 fica pendente, com lacuna, e nenhum filtro U3 é dado como pronto', () => {
    const r = validarResposta(resp([], [filtro()]), { ...alvo, banca: null })
    expect(r.plano!.lacunas.some((l) => l.universo === 'U3')).toBe(true)
    expect(r.avisos.some((a) => /Banca desconhecida/.test(a.motivo))).toBe(true)
  })
})

describe('MU24/MU30: lista única e inventário', () => {
  it('a mesma prova citada para U1 e U2 vira um item com dois selos; multi-ano vira um par por ano', () => {
    const plano = validarResposta(resp([prova(), prova({ id: 'p02', universos: ['U2'], prioridade: 'ampliada' })], [filtro({ anoInicio: 2024, anoFim: 2025 })]), alvo).plano!
    const itens = consolidarColeta(plano, vazio)
    const provas = itens.filter((i) => i.tipo === 'prova')
    expect(provas).toHaveLength(1)
    expect(provas[0].universos).toEqual(['U1', 'U2'])
    expect(provas[0].prioridade).toBe('essencial')
    expect(itens.filter((i) => i.tipo === 'filtro').map((i) => i.ano)).toEqual([2025, 2024])
  })
  it('prova já importada vem como importada; mesma banca/órgão/ano com outro nome é possível duplicidade', () => {
    const inv: Inventario = { ...vazio, provas: [{ concurso: 'Prova A', orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', data: '2024-05-10' }, { concurso: 'Nome diferente', orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', data: '2023-01-01' }] }
    const plano = validarResposta(resp([prova(), prova({ id: 'p02', concurso: 'Prova B', dataAplicacao: '2023' })]), alvo).plano!
    const [a, b] = consolidarColeta(plano, inv)
    const m = Object.fromEntries([a, b].map((i) => [i.prova!.id, i]))
    expect(m.p01.situacao).toBe('ja-importada')
    expect(etapaInicial(m.p01)).toBe('importado')
    expect(m.p02.situacao).toBe('possivel-duplicidade')
    expect(etapaInicial(m.p02)).toBe('a-verificar')
  })
  it('o resumo por universo ignora importados e descartados', () => {
    const plano = validarResposta(resp([prova(), prova({ id: 'p02', concurso: 'B', universos: ['U2'] })]), alvo).plano!
    const itens = consolidarColeta(plano, vazio)
    const r = resumoPorUniverso(itens, { [itens[0].chave]: 'descartado' })
    expect(r.U2.total).toBe(2)
    expect(r.U2.faltam).toBe(1)
  })
  it('a receita do filtro traz anuladas, sem desempenho e as duas árvores', () => {
    const f = validarResposta(resp([], [filtro()]), alvo).plano!.filtros[0]
    const t = receitaDoFiltro(f)
    expect(t).toMatch(/anuladas/); expect(t).toMatch(/Matéria e assunto/); expect(t).toMatch(/Concurso e provas/); expect(t).toMatch(/desempenho/)
  })
})

describe('MU29: planejar não mexe em estatística', () => {
  it('validar e consolidar não alteram o estado', () => {
    const e = estadoSemente()
    const antes = JSON.stringify(e)
    const a = alvoSugerido(e, '2026-12-30')
    const inv = inventarioDoEstado(e, a, opcoesPadrao())
    consolidarColeta(validarResposta(resp([prova()], [filtro()]), a).plano!, inv)
    expect(JSON.stringify(e)).toBe(antes)
  })
})

describe('MU17/MU29: plano de coleta guardado não mexe na estatística', () => {
  it('guardar a coleta em fontes não altera a incidência vigente e sobrevive a JSON (backup)', async () => {
    const { comIncidenciaVigente } = await import('./incidencia')
    const { fontesVazias } = await import('./fontes/serie')
    const e = estadoSemente()
    const antes = JSON.stringify(comIncidenciaVigente(e, '2026-12-30').editalItens)
    const a = alvoSugerido(e, '2026-12-30')
    const coleta = { versao: VERSAO_PLANO_FONTES as 'buda-plano-fontes-v1', salvoEm: '2026-12-30', alvo: a, opcoes: opcoesPadrao(), resposta: resp([prova()]), etapas: {} }
    const e2 = { ...e, fontes: { ...(e.fontes ?? fontesVazias()), coleta } }
    expect(JSON.stringify(comIncidenciaVigente(e2, '2026-12-30').editalItens)).toBe(antes)
    const volta = JSON.parse(JSON.stringify(e2))
    expect(validarResposta(volta.fontes.coleta.resposta, volta.fontes.coleta.alvo).plano!.provas).toHaveLength(1)
  })
})
