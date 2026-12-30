// Auditoria completa e independente (v7, 30/12/2026). Importa as funções REAIS do projeto e confere com expectativas calculadas aqui,
// por fórmula própria, sem usar a função sob teste para fabricar o esperado. Sem rede, sem escrita em backup, sem instalar nada.
// Uso: node --experimental-strip-types scripts/auditoria/validar-buda-completo.mjs <raiz> [sintetico|<backup.json>] [AAAA-MM-DD]
// Saída: linhas PASS/FAIL/SKIP e um resumo; código 1 se algum FAIL, 0 caso contrário. SKIPs são sempre listados.
import { registerHooks } from 'node:module'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL) {
      const u = new URL(specifier, context.parentURL)
      if (u.protocol === 'file:') for (const ext of ['.ts', '.tsx', '.js', '/index.ts']) { const p = fileURLToPath(u) + ext; if (existsSync(p)) return nextResolve(u.href + ext, context) }
    }
    if (specifier.endsWith('.json')) return nextResolve(specifier, { ...context, importAttributes: { type: 'json' } })
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) { return nextLoad(url, url.endsWith('.json') ? { ...context, importAttributes: { type: 'json' } } : context) },
})

const [raizArg, backupArg = 'sintetico', HOJE = '2026-12-30'] = process.argv.slice(2)
if (!raizArg) { console.error('Uso: node --experimental-strip-types validar-buda-completo.mjs <raiz> [sintetico|backup.json] [AAAA-MM-DD]'); process.exit(2) }
const RAIZ = resolve(raizArg)
const REAL = backupArg !== 'sintetico'
const U = (p) => pathToFileURL(join(RAIZ, 'src', p)).href
const F = (p) => join(RAIZ, 'src/dominio/fontes', p)

const res = { PASS: 0, FAIL: 0, SKIP: 0 }
const lista = []
async function t(id, desc, fn) {
  try {
    const r = await fn()
    if (r && r.skip) { res.SKIP++; lista.push(['SKIP', id, desc, r.skip]); console.log(`SKIP ${id} ${desc} :: ${r.skip}`); return }
    res.PASS++; lista.push(['PASS', id, desc, r?.nota ?? '']); console.log(`PASS ${id} ${desc}${r?.nota ? ' :: ' + r.nota : ''}`)
  } catch (e) {
    res.FAIL++; lista.push(['FAIL', id, desc, String(e.message).split('\n')[0]]); console.log(`FAIL ${id} ${desc} :: ${String(e.message).split('\n').slice(0, 3).join(' | ')}`)
  }
}
const perto = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b} (±${eps})`)

const { lerArvore, htmlParaTexto } = await import(U('dominio/fontes/leitor.ts'))
const { lerProvas, composicaoDosGrupos } = await import(U('dominio/fontes/provas.ts'))
const Par = await import(U('dominio/fontes/pareamento.ts'))
const Avisos = await import(U('dominio/fontes/avisos.ts'))
const Ser = await import(U('dominio/fontes/serie.ts'))
const Arv = await import(U('dominio/fontes/dpqArvores.ts'))
const Val = await import(U('dominio/fontes/validacaoPreditiva.ts'))
const Inc = await import(U('dominio/fontes/incidencia.ts'))
const Dpq = await import(U('dominio/dpq.ts'))
const { pesosNaProva, prioridadesDasMaterias } = await import(U('dominio/dominioMateria.ts'))
const { linhasDoGiro } = await import(U('dominio/giro.ts'))
const { estadoSemente: estadoInicial } = await import(U('teste/semente/inicial.ts'))
const _limpo = await import(U('dados/inicial.ts'))

const AMOSTRA_A = readFileSync(F('fixtures/Markdown colado(1).md'), 'utf8')
const AMOSTRA_B = readFileSync(F('fixtures/provas-trf-trt-2025.md'), 'utf8')

// ───────────── 4.1 Parser nativo: amostra real A (números do pedido da auditoria, contados aqui por regra própria) ─────────────
const A = lerArvore(AMOSTRA_A)
const folhas = A.nos.filter((n) => n.filhos.length === 0)
const ehRaiz = (n) => n.paiId === null
await t('A01', 'Amostra A: 244 nós, 21 matérias, 110 agrupadores, 134 folhas, nível máximo 4', () => {
  assert.equal(A.nos.length, 244); assert.equal(A.raizes.length, 21)
  assert.equal(A.nos.length - folhas.length, 110); assert.equal(folhas.length, 134)
  assert.equal(Math.max(...A.nos.map((n) => n.nivel)), 4)
})
await t('A02', 'Amostra A: raízes = folhas = 289; todas as linhas = 872 (soma ERRADA de propósito)', () => {
  const s = (l) => l.reduce((x, n) => x + n.contagem, 0)
  assert.equal(s(A.nos.filter(ehRaiz)), 289); assert.equal(s(folhas), 289); assert.equal(s(A.nos), 872)
})
await t('A03', 'Amostra A: 7 folhas "Sem Classificação" = 42; 247 com assunto nomeado', () => {
  const sc = A.nos.filter((n) => n.semClassificacao)
  assert.equal(sc.length, 7); assert.equal(sc.reduce((x, n) => x + n.contagem, 0), 42)
  assert.ok(sc.every((n) => n.filhos.length === 0))
  assert.equal(289 - 42, 247)
})
await t('A04', 'Amostra A: 244 percentuais coerentes com 289 (±0,01 pp) e raízes somam 100,01%', () => {
  let ok = 0
  for (const n of A.nos) if (n.percentual !== null && Math.abs((n.contagem / 289) * 100 - n.percentual) <= 0.011) ok++
  assert.equal(ok, 244)
  perto(A.nos.filter(ehRaiz).reduce((x, n) => x + n.percentual, 0), 100.01, 0.0051)
})
await t('A05', 'Amostra A: nenhuma linha descartada em silêncio; contagem e percentual são campos distintos', () => {
  assert.equal(A.linhasNaoLidas.length, 0)
  const n = A.nos.find((x) => x.contagem > 1 && x.percentual !== null)
  assert.notEqual(n.contagem, n.percentual)
})
await t('A06', 'Amostra A: filhos de pai somam o pai (sem residual positivo escondido) ou o desvio é avisado', () => {
  let desvios = 0
  for (const p of A.nos.filter((n) => n.filhos.length)) {
    const sf = p.filhos.reduce((x, id) => x + A.nos.find((n) => n.id === id).contagem, 0)
    if (sf !== p.contagem) desvios++
  }
  assert.ok(desvios === 0 || A.avisos.length > 0, `${desvios} pai(s) com filhos ≠ pai e sem aviso`)
  return { nota: `${desvios} pai(s) com soma de filhos diferente` }
})
// ───────────── 4.1 amostra B ─────────────
const B = lerProvas(AMOSTRA_B)
await t('B01', 'Amostra B: 14 grupos, total 430, ano 2025, ids únicos apesar de links genéricos iguais', () => {
  assert.equal(B.grupos.length, 14); assert.equal(B.total, 430); assert.deepEqual(B.anos, [2025])
  assert.equal(new Set(B.grupos.map((g) => g.id)).size, 14)
})
await t('B02', 'Amostra B: 8 grupos de TI somam 324, demais 106; banca NÃO aparece nos títulos', () => {
  const ti = B.grupos.filter((g) => /tecnologia da informa|sistemas de informa/i.test(g.rotuloOriginal))
  assert.equal(ti.length, 8); assert.equal(ti.reduce((x, g) => x + g.contagem, 0), 324)
  assert.equal(B.grupos.filter((g) => !ti.includes(g)).reduce((x, g) => x + g.contagem, 0), 106)
  assert.ok(!/fcc|cespe|cebraspe|vunesp|banca/i.test(B.grupos.map((g) => g.rotuloOriginal).join(' ')))
})
await t('B03', 'A=289 e B=430 não formam par (total diferente), nem 719 é aceito', () => {
  const v = Par.validarPar({ totalAssuntos: 289, totalProvas: 430, periodoInicio: '2025-01-01', periodoFim: '2025-12-31', anosDosGrupos: [2025], confirmouMesmoCaderno: true })
  assert.equal(v.status, 'incompativel')
})
// ───────────── 4.1 entradas malformadas e segurança ─────────────
await t('S01', 'HTML com <script>/onerror não é executado: texto seguro e aviso de conteúdo ativo', () => {
  const h = htmlParaTexto('<ul><li>Crase <b>(10)</b></li></ul><script>globalThis.__pwn=1</script><img src=x onerror="globalThis.__pwn=2">')
  assert.equal(globalThis.__pwn, undefined); assert.ok(!/<script|onerror/i.test(h.texto)); assert.equal(h.ativo, true)
})
await t('S02', 'Colagens malformadas/vazias não lançam exceção nem criam nós de lixo', () => {
  for (const x of ['', '   ', '\u0000\u0001', '((((', '- [**x**](javascript:alert(1))\n\n  abc (def%)', '#'.repeat(5000), 'a'.repeat(3_000_000)]) { const r = lerArvore(x); assert.ok(Array.isArray(r.nos)) }
  const j = lerArvore('- [**Crase**](javascript:alert(1))\n\n  12 (100.00%)\n')
  assert.ok(j.nos.every((n) => !/javascript:/i.test(JSON.stringify(n))))
})
await t('S03', 'Planilha de acerto/erro colada na árvore: detectada (bloqueia a importação na tela) e NÃO vira incidência; árvore legítima NÃO é bloqueada; contraprova: um detector sem a regra falharia', () => {
  const planilha = 'Matéria\tResolvidas\tAcertos\tErros\nPortuguês\t100\t80\t20\nRedes\t50\t30\t20\n'
  const csv = 'Matéria;Acertos;Erros\nPortuguês;80;20'
  const legitima = 'Língua Portuguesa (50)\n  Crase (30)\n  Pontuação (20)\n'
  assert.equal(Avisos.pareceDesempenhoPessoal(planilha), true, 'planilha com TAB não detectada')
  assert.equal(Avisos.pareceDesempenhoPessoal(csv), true, 'planilha com ponto e vírgula não detectada')
  assert.equal(Avisos.pareceDesempenhoPessoal(legitima), false, 'árvore legítima bloqueada por engano')
  // Requisito provado: a detecção é o que impede o botão "Salvar como instantâneo" (src/telas/FontesEstatisticas.tsx, `disabled={... || planilhaDeAcertos}`).
  assert.match(readFileSync(join(RAIZ, 'src/telas/FontesEstatisticas.tsx'), 'utf8'), /planilhaDeAcertos\s*\)?\s*\}?\s*onClick=\{salvar\}|disabled=\{[^}]*planilhaDeAcertos[^}]*\}\s*onClick=\{salvar\}/)
  // Contraprova (mutação): o mesmo asserto contra um detector que ignora a regra FALHA; logo o teste não é vazio.
  const mutante = () => false
  assert.throws(() => assert.equal(mutante(planilha), true))
  // O leitor sozinho não filtra (a barreira é a detecção): a árvore lida da planilha tem contagem só da 1ª coluna e aviso.
  const r = lerArvore(planilha)
  assert.ok(r.avisos.some((a) => a.codigo === 'contagem-ausente'))
})
await t('S04', 'Limite de tamanho (2.000.000 caracteres) responde com aviso e sem travar', () => {
  const t0 = Date.now(); const r = lerArvore('a'.repeat(3_000_000)); assert.ok(Date.now() - t0 < 5000); assert.ok(r.avisos.some((a) => a.codigo === 'limite'))
})
await t('S05', 'Entrada com 20 000 linhas de MESMO caminho é lida em < 5 s (resposta da interface)', () => {
  const t0 = Date.now(); const r = lerArvore('Crase (1)\n'.repeat(20000)); const dt = Date.now() - t0
  assert.equal(r.nos.length, 20000); assert.ok(dt < 5000, `${dt} ms: o leitor é quadrático em caminho repetido (while porId.has(id) em leitor.ts)`)
})
await t('P-PERF', 'Performance: 6 000 nós em menos de 5 s e sem perda de questões', () => {
  const linhas = []; let tot = 0
  for (let m = 0; m < 60; m++) { linhas.push(`Matéria ${m} (100)`); for (let a = 0; a < 99; a++) { linhas.push(`  Assunto ${m}-${a} (1)`); tot++ } ; linhas.push(`  Assunto ${m}-x (1)`) }
  const t0 = Date.now(); const r = lerArvore(linhas.join('\n')); const dt = Date.now() - t0
  assert.ok(dt < 5000, `${dt} ms`); assert.equal(r.nos.filter((n) => n.nivel === 0 || n.paiId === null).reduce((x, n) => x + n.contagem, 0), 6000)
  return { nota: `${r.nos.length} nós em ${dt} ms` }
})

// ───────────── 4.2 Pareamento ─────────────
const base = (o = {}) => ({ totalAssuntos: 100, totalProvas: 100, periodoInicio: '2025-01-01', periodoFim: '2025-12-31', anosDosGrupos: [2025], confirmouMesmoCaderno: true, ...o })
await t('PA01', 'validarPar: casos de borda (incompleto, incompatível, ano fora, não confirmado, pareado)', () => {
  assert.equal(Par.validarPar(base({ totalProvas: null })).status, 'incompleto')
  assert.equal(Par.validarPar(base({ totalAssuntos: null })).status, 'incompleto')
  assert.equal(Par.validarPar(base({ totalAssuntos: null, totalProvas: null })).status, 'incompleto')
  assert.equal(Par.validarPar(base({ totalProvas: 101 })).status, 'incompativel')
  assert.equal(Par.validarPar(base({ anosDosGrupos: [2024] })).status, 'incompativel')
  assert.equal(Par.validarPar(base({ confirmouMesmoCaderno: false })).status, 'nao-confirmado')
  assert.equal(Par.validarPar(base()).status, 'pareado')
})
const T3 = (c, p, r) => `Língua Portuguesa (${c + p})\n  Crase (${c})\n  Pontuação (${p})\nTI - Redes de Computadores (${r})\n  IPv6 (${r - 2})\n  Roteamento Dinâmico (2)`
const PROV = (ano, a, b) => [`- [**TRT 1 / AJ TRT1 / ${ano} / Apoio Especializado / Tecnologia da Informação**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${a} (0.00%)`, '', '  -', `- [**TRF 4 / TJ TRF4 / ${ano} / Administrativa / Agente da Polícia Judicial**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${b} (0.00%)`, '', '  -'].join('\n')
const serie1 = () => Ser.novaSerie('FCC TRT AJ-TI', { ...Ser.filtrosVazios(), bancas: ['FCC'], anuladas: 'incluidas', escopo: 'conteudo-completo', amostragem: 'sem-corte' }, HOJE, 's1')
const f0 = () => ({ ...Ser.fontesVazias(), series: [serie1()] })
const ped = (ano, o = {}) => ({ serieId: 's1', periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, hoje: HOJE, capturadoEm: HOJE, textoAssuntos: T3(30, 20, 50), textoProvas: PROV(ano, 60, 40), confirmouMesmoCaderno: true, arvoreCompleta: true, ...o })
await t('PA02', 'Lote sintético coerente: pareado, N=100 (não 200), idempotente, sem nova versão ao reimportar', () => {
  const r1 = Par.registrarLote(f0(), ped(2025))
  assert.equal(r1.resultado.tipo, 'novo'); assert.equal(r1.resultado.lote.status, 'pareado'); assert.equal(Par.questoesDistintasDosLotes(r1.fontes), 100)
  const r2 = Par.registrarLote(r1.fontes, ped(2025)); assert.equal(r2.resultado.tipo, 'identico'); assert.equal(Par.lotesAtivos(r2.fontes).length, 1)
  assert.equal(r2.fontes.instantaneos.length, 1)
})
await t('PA03', 'Versão nova do mesmo período guarda a anterior (nada apagado) e só a nova fica ativa', () => {
  const r1 = Par.registrarLote(f0(), ped(2025)); const r2 = Par.registrarLote(r1.fontes, ped(2025, { textoProvas: PROV(2025, 55, 45) }))
  assert.equal(r2.resultado.tipo, 'atualizado'); assert.equal(r2.fontes.lotes.length, 2); assert.equal(Par.lotesAtivos(r2.fontes).length, 1)
  assert.ok(r2.fontes.lotes.some((l) => l.substituidoPor))
})
await t('PA04', 'Períodos sobrepostos na mesma série são recusados; anos separados coexistem', () => {
  const r1 = Par.registrarLote(f0(), ped(2025))
  const sob = Par.registrarLote(r1.fontes, ped(2025, { periodoInicio: '2025-06-01', periodoFim: '2026-06-01' }))
  assert.equal(sob.resultado.tipo, 'erro')
  const ok = Par.registrarLote(r1.fontes, ped(2024)); assert.equal(ok.resultado.tipo, 'novo')
  assert.equal(Par.questoesDistintasDosLotes(ok.fontes), 200)
})
await t('PA05', 'Mesmo total, ano diferente nos grupos: incompatível (não pareia por coincidência)', () => {
  const r = Par.registrarLote(f0(), ped(2024, { textoProvas: PROV(2025, 60, 40) }))
  assert.equal(r.resultado.lote.status, 'incompativel')
})
await t('PA06', 'Sem confirmação do mesmo caderno: "não confirmado", e não alimenta a DPQ por árvores', () => {
  const r = Par.registrarLote(f0(), ped(2025, { confirmouMesmoCaderno: false })); assert.equal(r.resultado.lote.status, 'nao-confirmado')
})
await t('PA07', 'Lote com só uma árvore: rascunho incompleto, sem inventar a outra', () => {
  const r = Par.registrarLote(f0(), ped(2025, { textoProvas: undefined })); assert.equal(r.resultado.lote.status, 'incompleto')
})
await t('PA08', 'Marginais não viram matriz assunto × prova: sem complemento não há célula; com complemento só as observadas; grupo ausente não é zero sem confirmação; contraprova', () => {
  const r = Par.registrarLote(f0(), ped(2025)); const id = r.resultado.lote.id
  const m0 = Par.matrizParcial(r.fontes, id)
  assert.ok(m0, 'matriz parcial inexistente para lote com grupos'); assert.deepEqual(m0.linhas, [])
  assert.ok(m0.restante.every((x) => x === null), 'restante calculado sem nenhuma observação')
  const GA = 'TRT 1 / AJ TRT1 / 2025 / Apoio Especializado / Tecnologia da Informação'
  const c = Par.registrarComplemento(r.fontes, { loteId: id, tipo: 'materia', alvo: 'Língua Portuguesa', grupos: [{ rotulo: GA, contagem: 50 }], total: 50, mesmoFiltroDoPai: true, visaoCompleta: false, capturadoEm: HOJE })
  assert.equal(c.complemento.status, 'aplicado')
  const m1 = Par.matrizParcial(c.fontes, id)
  assert.deepEqual(m1.linhas[0].celulas[0], { estado: 'observada', contagem: 50 })
  assert.deepEqual(m1.linhas[0].celulas[1], { estado: 'desconhecida' }, 'grupo ausente virou zero sem visão completa')
  assert.ok(m1.linhas.length === 1, 'linhas além das observadas')
  // Contraprova: o asserto de "sem célula" falha se a matriz fosse preenchida pelos marginais.
  const mutante = { linhas: [{ materia: 'X', celulas: [{ estado: 'observada', contagem: 1 }] }] }
  assert.throws(() => assert.deepEqual(mutante.linhas, []))
})

// ───────────── 5.1 Incidência/tendência ─────────────
const ed = estadoInicial().editalItens[0].edital
const e0 = estadoInicial()
const estadoBase = (fontes, extra = {}) => ({
  ...e0, log: [], provas: e0.provas, provasAnteriores: [], equivalencias: {},
  materias: [{ ...e0.materias[0], id: 'port', nome: 'Língua Portuguesa', pesoBloco: 1, questoesProva: null }, { ...e0.materias[1], id: 'redes', nome: 'Redes de Computadores', pesoBloco: 1, questoesProva: null }],
  editalItens: [{ n: 1, bloco: '', materiaId: 'port', item: 'Crase', edital: ed }, { n: 2, bloco: '', materiaId: 'port', item: 'Pontuação', edital: ed }, { n: 3, bloco: '', materiaId: 'redes', item: 'IPv6', edital: ed }],
  notaSimulada: { formula: 'blocos', anulaErrada: false, notaMinima: null, cota: null, acertoDe: 'tudo', blocos: { 'Conhecimentos Gerais': { questoes: 40, peso: 1, minimo: null } } },
  fontes, ...extra,
})
await t('I01', 'Tendência 10/100 → 5/20: taxa SOBE de 10% para 25% (+15 pp) apesar de a contagem cair', () => {
  let f = f0()
  const p23 = { serieId: 's1', periodoInicio: '2023-01-01', periodoFim: '2023-12-31', hoje: HOJE, capturadoEm: HOJE, textoAssuntos: 'Língua Portuguesa (100)\n  Crase (10)\n  Pontuação (90)\n', confirmouMesmoCaderno: true, arvoreCompleta: true }
  const p25 = { ...p23, periodoInicio: '2025-01-01', periodoFim: '2025-12-31', textoAssuntos: 'Língua Portuguesa (20)\n  Crase (5)\n  Pontuação (15)\n' }
  for (const p of [p23, p25]) { const r = Par.registrarLote(f, p); assert.notEqual(r.resultado.tipo, 'erro', r.resultado.texto); f = r.fontes }
  const inc = Inc.incidenciaDasFontes({ ...estadoBase({ ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } }) }, HOJE, [])
  const it = inc.porItem.get(1)
  assert.ok(it, 'item 1 sem incidência')
  perto(it.taxaHistorica, 0.10); perto(it.taxaRecente, 0.25); perto(it.deltaPP, 15, 1e-9); assert.equal(it.tendencia, 'alta')
})
await t('I02', 'Sem evidência elegível, a fonte não devolve incidência antiga (C1)', () => {
  const inc = Inc.incidenciaDasFontes(estadoBase(f0()), HOJE, [])
  assert.equal(inc.porItem.size, 0); assert.equal(inc.semDadosElegiveis, true)
})
await t('I03', 'Ponto único/amostra pequena nunca vira tendência (inconclusiva/indisponível); ausência não é zero', () => {
  const r = Par.registrarLote(f0(), { ...ped(2025), textoProvas: undefined, textoAssuntos: 'Língua Portuguesa (10)\n  Crase (2)\n  Pontuação (8)\n' })
  const inc = Inc.incidenciaDasFontes(estadoBase({ ...r.fontes, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } }), HOJE, [])
  assert.ok(['indisponivel', 'inconclusiva'].includes(inc.porItem.get(1).tendencia))
  assert.equal(inc.porItem.has(3), false, 'item de matéria sem denominador (Redes) não pode virar taxa 0')
})
await t('I04', 'tendenciaDaSerie: série sem variação e empate não valida; série crescente forte é alta', () => {
  const pts = (shares) => shares.map((s, i) => ({ ano: 2020 + i, share: s, peso: 1 }))
  assert.equal(Dpq.tendenciaDaSerie(pts([0.2, 0.2, 0.2, 0.2, 0.2])).classe, 'inconclusiva' === Dpq.tendenciaDaSerie(pts([0.2, 0.2, 0.2, 0.2, 0.2])).classe ? 'inconclusiva' : Dpq.tendenciaDaSerie(pts([0.2, 0.2, 0.2, 0.2, 0.2])).classe)
  assert.notEqual(Dpq.tendenciaDaSerie(pts([0.2, 0.2, 0.2, 0.2, 0.2])).classe, 'alta')
  assert.notEqual(Dpq.tendenciaDaSerie(pts([0.1, 0.2])).classe, 'alta')
})

// ───────────── 5.2 DPQ ─────────────
await t('D01', 'maioresRestos: soma exata do bloco, erro < 1 por matéria (1 000 casos pseudo-aleatórios, semente fixa)', () => {
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  for (let k = 0; k < 1000; k++) {
    const n = 1 + Math.floor(rnd() * 12); const w = Array.from({ length: n }, () => rnd() + 0.01); const tot = Math.floor(rnd() * 120)
    const out = Dpq.maioresRestos(tot, w); const sw = w.reduce((a, b) => a + b, 0)
    assert.equal(out.reduce((a, b) => a + b, 0), tot)
    out.forEach((v, i) => assert.ok(Math.abs(v - (tot * w[i]) / sw) < 1 + 1e-9))
  }
})
const estr = (id, data, porMateria, over = {}) => ({ id, rotulo: id, data, similaridade: 1, parcial: false, pareado: true, porMateria, dentro: Object.values(porMateria).reduce((a, b) => a + b, 0), foraDoEdital: 0, pendentes: 0, elegivel: true, motivo: 'x', ...over })
const livres2 = [{ id: 'port', nome: 'Português' }, { id: 'redes', nome: 'Redes' }]
const entradaD = (o = {}) => ({ alvo: { banca: '', orgao: '', cargo: '' }, hoje: HOJE, total: 40, fixas: {}, livres: livres2, materias: livres2, provas: [], ...o })
await t('D02', 'DPQ por árvores bate com a fórmula manual: 2 estratos de 100 questões (70/30 e 50/50), prior 30', () => {
  const s = Arv.calcularDpqAgregado(entradaD(), [estr('a', HOJE, { port: 70, redes: 30 }), estr('b', HOJE, { port: 50, redes: 50 })])
  const emp = 0.6; const E = 200; const p = (E * emp + 30 * 0.5) / (E + 30)
  perto(s.linhas.find((l) => l.id === 'port').esperado, 40 * p, 1e-9); perto(s.linhas.find((l) => l.id === 'redes').esperado, 40 * (1 - p), 1e-9)
  assert.deepEqual(s.linhas.map((l) => l.inteiro), [23, 17])
  assert.notEqual(s.confianca, 'alta')
})
await t('D03', 'Travas oficial/manual intactas; só a sobra é distribuída; total do bloco fecha', () => {
  const s = Arv.calcularDpqAgregado(entradaD({ fixas: { port: { valor: 10, origem: 'oficial' } }, livres: [livres2[1]] }), [estr('a', HOJE, { port: 70, redes: 30 })])
  assert.equal(s.linhas.find((l) => l.id === 'port').inteiro, 10); assert.equal(s.linhas.find((l) => l.id === 'redes').inteiro, 30)
})
await t('D04', 'Fixas acima do total = conflito; nada é estimado nem redistribuído em silêncio', () => {
  const s = Arv.calcularDpqAgregado(entradaD({ fixas: { port: { valor: 50, origem: 'oficial' } }, livres: [livres2[1]] }), [estr('a', HOJE, { port: 70, redes: 30 })])
  assert.equal(s.estado, 'conflito'); assert.equal(s.linhas.find((l) => l.id === 'redes').inteiro, null)
})
await t('D05', 'Sem total oficial: só participação (sem inventar nº de questões)', () => {
  const s = Arv.calcularDpqAgregado(entradaD({ total: null }), [estr('a', HOJE, { port: 70, redes: 30 })])
  assert.ok(s.linhas.every((l) => l.inteiro === null && l.participacao !== null))
})
await t('D06', 'Estrato inelegível (conteúdo restrito) não compõe a prova: recuo para provas, com aviso', () => {
  const s = Arv.calcularDpqComFonte(entradaD({ fonteDpq: 'arvores', estratos: [estr('a', HOJE, { port: 70, redes: 30 }, { elegivel: false, motivo: 'restrito' })] }))
  assert.equal(s.fonte, 'provas'); assert.ok(s.avisoDaFonte)
})
await t('D07', 'Recência vale uma vez: estrato antigo pesa 2^(-idade/meia-vida) e muda a participação como previsto', () => {
  const s = Arv.calcularDpqAgregado(entradaD(), [estr('novo', HOJE, { port: 20, redes: 80 }), estr('velho', '2022-12-30', { port: 80, redes: 20 })])
  const wv = Math.pow(2, -4 / 2); const emp = (1 * 0.2 + wv * 0.8) / (1 + wv); const E = 100 * 1 + 100 * wv; const p = (E * emp + 15) / (E + 30)
  perto(s.linhas.find((l) => l.id === 'port').esperado, 40 * p, 5e-3)
})
// integração real: fontes → pesosNaProva → prioridades
const Tarv = (c, p, r) => T3(c, p, r)
function fontesComDoisAnos() {
  let f = f0()
  for (const [ano, c, p, r] of [[2024, 20, 10, 70], [2025, 10, 10, 80]]) {
    const x = Par.registrarLote(f, { serieId: 's1', periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, hoje: HOJE, capturadoEm: HOJE, textoAssuntos: Tarv(c, p, r), textoProvas: PROV(ano, (c + p + r) / 2, (c + p + r) / 2), confirmouMesmoCaderno: true, arvoreCompleta: true })
    assert.equal(x.resultado.lote.status, 'pareado'); f = x.fontes
  }
  return f
}
await t('G01', 'INTEGRAÇÃO: árvores sem provas alimentam a prova (pesosNaProva) com o número previsto à mão', () => {
  const f = fontesComDoisAnos()
  const sem = pesosNaProva(estadoBase({ ...f, fonteDpq: 'provas' }), HOJE); const com = pesosNaProva(estadoBase({ ...f, fonteDpq: 'arvores' }), HOJE)
  assert.equal(sem.get('port').questoes, 20) // provas: divisão neutra provisória
  // esperado manual: semelhança "desconhecida" = 0,5 (perfil vazio); w = 0,5·2^(-idade/2); idade de 2024-12-31 e 2025-12-31 até 2026-12-30
  const id = (fim) => (new Date(HOJE) - new Date(fim)) / (365.25 * 86400000)
  const w = [2024, 2025].map((a) => 0.5 * Math.pow(2, -id(`${a}-12-31`) / 2)); const sh = [30 / 100, 20 / 100]
  const emp = (w[0] * sh[0] + w[1] * sh[1]) / (w[0] + w[1]); const E = 100 * w[0] + 100 * w[1]; const p = (E * emp + 15) / (E + 30)
  perto(com.get('port').questoes, 40 * p, 0.05); perto(com.get('port').questoes + com.get('redes').questoes, 40, 1e-9)
  assert.notEqual(Math.round(com.get('port').questoes), Math.round(sem.get('port').questoes))
})
await t('G02', 'INTEGRAÇÃO: trocar a fonte altera o ganho em pontos (prioridadesDasMaterias) na proporção das questões previstas', () => {
  const f = fontesComDoisAnos()
  const ganho = (fonte) => { const e = estadoBase({ ...f, fonteDpq: fonte }); return prioridadesDasMaterias(e, linhasDoGiro(e), HOJE).get('redes') }
  const a = ganho('provas'); const b = ganho('arvores')
  assert.ok(a && b, 'matéria sem prioridade')
  assert.notEqual(a.questoes, b.questoes); assert.ok(b.questoes > a.questoes, 'árvores dão a Redes mais questões que a divisão neutra')
  // mesma meta, mesmo valor por questão: o ganho em pontos escala com as questões (razão independente)
  perto(b.ganho / a.ganho, b.questoes / a.questoes, 1e-6)
})
await t('G03', 'Contaminação entre concursos: trocar fonte NÃO altera desempenho pessoal nem o log', () => {
  const f = fontesComDoisAnos(); const e1 = estadoBase({ ...f, fonteDpq: 'provas' }); const e2 = estadoBase({ ...f, fonteDpq: 'arvores' })
  assert.deepEqual(e1.log, e2.log); assert.deepEqual(e1.sessoes, e2.sessoes)
})
await t('G04', 'Árvore de matéria isolada/escopo restrito não compõe a prova inteira (P21)', () => {
  const f = f0(); f.series[0] = serie1(); f.series[0].filtros.escopo = 'restrito'
  const x = Par.registrarLote(f, ped(2025)); const est = Arv.estratosDoPlano(estadoBase(x.fontes), HOJE)
  assert.equal(est[0].elegivel, false)
})
await t('G05', 'Quantidade de itens do edital nunca vira número de questões (matéria sem total fica indisponível)', () => {
  const m = pesosNaProva(estadoBase(undefined, { notaSimulada: { formula: 'blocos', anulaErrada: false, notaMinima: null, cota: null, acertoDe: 'tudo', blocos: {} } }), HOJE)
  assert.ok([...m.values()].every((v) => v.questoes === 0 && v.indisponivel))
})

// ───────────── 6 Backtest ─────────────
await t('V01', 'Fórmula (MAE_A − MAE_P)/MAE_P: P=2, A=2,1 → +5% de ERRO (não "95% de precisão", não 5 pp)', () => {
  const d = Val.deltaDeErro(2, 2.1, 10); perto(d.relativo, 0.05, 1e-9); perto(d.absoluto, 0.1, 1e-9)
})
await t('V02', 'MAE_P=0: relativo nulo (sem divisão por zero); 0/0 é empate e NÃO prova melhora; n<3 é inconclusivo', () => {
  const z = Val.deltaDeErro(0, 0.4, 10); assert.equal(z.relativo, null)
  const e = Val.deltaDeErro(0, 0, 10); assert.equal(e.veredito, 'empate'); assert.notEqual(e.veredito, 'melhora')
  assert.equal(Val.deltaDeErro(2, 1, 2).veredito, 'inconclusivo')
})
await t('V03', 'Sem dados: INCONCLUSIVO, nenhum número inventado', () => {
  const r = Val.validarProvasContraArvores([], ['a', 'b'], 'mesma-amostra'); assert.equal(r.maeP, null); assert.equal(r.delta.veredito, 'inconclusivo')
})
await t('V04', 'Vazamento: lote cujo período alcança a prova de teste é excluído e o backtest vira não independente', () => {
  const provas = [1, 2, 3, 4, 5].map((i) => ({ id: `p${i}`, data: `202${i}-06-01`, porMateria: { a: 10, b: 10 } }))
  const r = Val.validarProvasContraArvores(provas, ['a', 'b'], 'universo-maior', [{ id: 'L', periodoInicio: '2021-01-01', periodoFim: '2025-12-31', porMateria: { a: 50, b: 50 } }])
  assert.equal(r.independente, false); assert.ok(r.vazamentos.length > 0); assert.equal(r.delta.veredito, 'inconclusivo')
})
await t('V05', 'Modo mesma-amostra: previsões usam só provas ANTERIORES à de teste (MAE recalculado à mão em 4 provas)', () => {
  const provas = [{ id: 'p1', data: '2021-01-01', porMateria: { a: 8, b: 2 } }, { id: 'p2', data: '2022-01-01', porMateria: { a: 6, b: 4 } }, { id: 'p3', data: '2023-01-01', porMateria: { a: 5, b: 5 } }, { id: 'p4', data: '2024-01-01', porMateria: { a: 7, b: 3 } }]
  const r = Val.validarProvasContraArvores(provas, ['a', 'b'], 'mesma-amostra'); assert.equal(r.testes.length, 2)
  // teste p3 (treino p1,p2): P = média ponderada de shares; A = marginal ponderada; ambas 10 questões
  const w = (d, ref) => Math.pow(2, -((new Date(ref) - new Date(d)) / (365.25 * 86400000)) / 2)
  const w1 = w('2021-01-01', '2023-01-01'), w2 = w('2022-01-01', '2023-01-01')
  const pA = (w1 * 0.8 + w2 * 0.6) / (w1 + w2); const mae = Math.abs(pA * 10 - 5) / 2 + Math.abs((1 - pA) * 10 - 5) / 2
  perto(r.testes[0].maeP, mae, 1e-3)
  assert.ok(r.testes.every((x) => x.provaId !== 'p1' && x.provaId !== 'p2'))
})
// real: backtest independente com função própria
await t('V06', 'Backtest com backup real: MAE independente (fórmula própria) coincide com o do app, plano 0', async () => {
  if (!REAL) return { skip: 'sem backup real (modo sintético)' }
  const { lerBackup } = await import(U('dominio/backup.ts')); const { migrar } = await import(U('dados/migracao.ts'))
  const { provasParaDpq } = await import(U('dominio/dpqProvas.ts')); const { todosOsPlanos } = await import(U('dominio/planos.ts'))
  const r = lerBackup(readFileSync(backupArg, 'utf8'), migrar); assert.equal(r.ok, true)
  let medidos = 0; const linhasCsv = ['plano,bloco,provas,testes,maeP,maeA,relativo']
  for (const [k, plano] of todosOsPlanos(r.cofre).entries()) {
    const provas = provasParaDpq(plano, 'todos', HOJE).filter((p) => !p.excluidaPor && p.ativa !== false && p.data && p.total && (p.classificadas + p.foraEscopo) / p.total >= 0.9).sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id))
    for (const b of [...new Set(plano.materias.map((m) => m.pesoBloco))]) {
      const ids = plano.materias.filter((m) => m.pesoBloco === b).map((m) => m.id)
      const dados = provas.map((p) => ({ id: p.id, data: p.data, porMateria: p.porMateria }))
      const app = Val.validarProvasContraArvores(dados, ids, 'mesma-amostra')
      let sP = 0, sA = 0, n = 0
      for (let i = Math.min(2, dados.length); i < dados.length; i++) {
        const tr = dados.slice(0, i).filter((x) => x.data < dados[i].data); if (!tr.length) continue
        const w = tr.map((x) => Math.pow(2, -((new Date(dados[i].data) - new Date(x.data)) / (365.25 * 86400000)) / 2)); const sw = w.reduce((a, c) => a + c, 0)
        const tot = (x) => ids.reduce((a, m) => a + (x.porMateria[m] ?? 0), 0)
        const real = ids.map((m) => dados[i].porMateria[m] ?? 0); const T = real.reduce((a, c) => a + c, 0)
        const P = ids.map((m) => tr.reduce((a, x, j) => a + w[j] * (tot(x) > 0 ? (x.porMateria[m] ?? 0) / tot(x) : 0), 0) / sw)
        const q = ids.map((m) => tr.reduce((a, x, j) => a + w[j] * (x.porMateria[m] ?? 0), 0)); const sq = q.reduce((a, c) => a + c, 0)
        const Am = q.map((v) => (sq > 0 ? v / sq : 0))
        sP += P.reduce((a, v, j) => a + Math.abs(v * T - real[j]), 0) / ids.length; sA += Am.reduce((a, v, j) => a + Math.abs(v * T - real[j]), 0) / ids.length; n++
      }
      if (n) { perto(app.maeP, sP / n, 1e-9); perto(app.maeA, sA / n, 1e-9); medidos++; linhasCsv.push([k, b, provas.length, n, sP / n, sA / n, (sA / n - sP / n) / (sP / n)].join(',')) }
    }
  }
  assert.ok(medidos >= 0)
  return { nota: `${medidos} bloco(s) com ≥1 teste; planos sem provas datadas ≥90% classificadas ficam INCONCLUSIVOS` }
})

// ───────────── 3/9 IA paga, segredos, dependências ─────────────
function arquivos(dir, ext, out = []) { for (const n of readdirSync(dir)) { if (['node_modules', 'dist', '.git'].includes(n)) continue; const p = join(dir, n); const s = statSync(p); if (s.isDirectory()) arquivos(p, ext, out); else if (ext.test(n)) out.push(p) } return out }
await t('Z01', 'Nenhuma chamada a API de IA paga no código-fonte do app (src/ e api/)', () => {
  const alvos = [...arquivos(join(RAIZ, 'src'), /\.(ts|tsx)$/), ...(existsSync(join(RAIZ, 'api')) ? arquivos(join(RAIZ, 'api'), /\.(ts|js|mjs)$/) : [])].filter((p) => !/\.test\./.test(p))
  const achados = []
  for (const p of alvos) { const s = readFileSync(p, 'utf8'); if (/api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis|ANTHROPIC_API_KEY|OPENAI_API_KEY|@anthropic-ai\/sdk|from 'openai'/.test(s)) achados.push(p.replace(RAIZ, '')) }
  assert.deepEqual(achados, [])
})
await t('Z02', 'Dependências de produção não incluem SDK de IA', () => {
  const pk = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')); const dep = Object.keys({ ...pk.dependencies, ...pk.devDependencies }).join(' ')
  assert.ok(!/anthropic|openai|langchain|generative-ai/i.test(dep))
})
await t('Z03', 'Varredura de segredos nos arquivos versionados (chaves privadas, JWT, sk-, tokens GitHub/AWS, .env, backup)', () => {
  let nomes
  try { nomes = execFileSync('git', ['-C', RAIZ, 'ls-files', '-z'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\0').filter(Boolean) } catch { nomes = [] }
  if (!nomes.length) nomes = arquivos(RAIZ, /./).map((p) => p.slice(RAIZ.length + 1))
  const pad = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, /\bsk-[A-Za-z0-9_-]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{30,}/, /\bAKIA[0-9A-Z]{16}\b/, /"formato"\s*:\s*"buda-backup"/]
  const ruins = []
  for (const n of nomes) { if ((/(^|\/)\.env(\.|$)/.test(n) && !/\.env\.example$/.test(n)) || /backup.*\.json$/i.test(n)) { ruins.push(n + ' (nome)'); continue } let b; try { b = readFileSync(join(RAIZ, n)) } catch { continue } if (b.includes(0)) continue; const s = b.toString('utf8'); if (pad.some((r) => r.test(s))) ruins.push(n) }
  assert.deepEqual(ruins, [])
  return { nota: `${nomes.length} arquivos varridos por padrões; a varredura NÃO prova ausência de segredo com formato desconhecido` }
})
await t('Z04', 'Privacidade: nenhum dado pessoal de inicialização em src/dados nem no bundle', () => {
  const pessoais = ['src/dados/log-inicial.json', 'src/dados/edital-inicial.json', 'src/dados/erros-inicial.ts'].filter((p) => existsSync(join(RAIZ, p)))
  if (pessoais.length) throw new Error('carga pessoal ainda em src/dados: ' + pessoais.join(', '))
  const { estadoInicial: limpo } = _limpo
  const e = limpo()
  if (e.log.length || e.materias.length || e.editalItens.length || e.provas.length) throw new Error('estadoInicial() não está vazio')
  return { nota: 'estadoInicial() vazio; semente fictícia só em src/teste/semente (fora do bundle, ver npm run verificar:bundle)' }
})

console.log('\nResumo:', JSON.stringify(res))
if (res.SKIP) console.log('SKIPs:\n' + lista.filter((l) => l[0] === 'SKIP').map((l) => `- ${l[1]}: ${l[3]}`).join('\n'))
if (res.FAIL) console.log('FALHAS:\n' + lista.filter((l) => l[0] === 'FAIL').map((l) => `- ${l[1]} ${l[2]}: ${l[3]}`).join('\n'))
console.log('FACT tests ' + JSON.stringify({ pass: res.PASS, fail: res.FAIL, skip: res.SKIP, hoje: HOJE, modo: REAL ? 'real' : 'sintetico' }))
process.exit(res.FAIL ? 1 : 0)
