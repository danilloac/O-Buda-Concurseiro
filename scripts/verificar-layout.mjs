#!/usr/bin/env node
// Varredura automática de layout: falha quando
//   1. o texto passa do próprio botão, chip ou etiqueta (ou é cortado por reticências num elemento clicável);
//   2. dois elementos clicáveis se sobrepõem;
//   3. algo cobre um elemento clicável (relógio flutuante, botão Registrar, barras do topo e de baixo, folhas);
//   4. a página rola para os lados ou um clicável sai da janela;
//   5. as barras fixas do celular ficam translúcidas (o texto que passa atrás aparece misturado).
//
// Uso (veja docs/verificar-layout.md):
//   npm run verificar:layout                  # varredura rápida
//   npm run verificar:layout -- --completa    # todas as larguras, fontes e estados
//   npm run verificar:layout -- --rotas=/giro,/ --larguras=320,412 --fontes=100,200 --estados=foco-rodando
//   npm run verificar:layout -- --sem-cliques # não abre folhas e menus
//
// Sobe o Vite sozinho (porta 5199) quando ele ainda não está rodando. Usa o Chromium do Playwright.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
let chromium
try {
  ;({ chromium } = require('playwright'))
} catch {
  ;({ chromium } = require('@playwright/test'))
}

// ---------- opções ----------
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const sem = a.replace(/^--/, '')
    const i = sem.indexOf('=')
    return i < 0 ? [sem, true] : [sem.slice(0, i), sem.slice(i + 1)]
  }),
)
const completa = !!args.completa
const lista = (v, f) => (typeof v === 'string' ? v.split(',').map(f) : null)
const PORTA = Number(args.porta ?? 5199)
const BASE = `http://127.0.0.1:${PORTA}`

const ROTAS_TODAS = [
  '/', '/atencao', '/giro', '/materias', '/registrar', '/revisao', '/erros', '/recuperacao', '/painel', '/saude', '/evolucao',
  '/raio-x', '/simulados', '/nota-simulada', '/historico', '/central', '/central?aproveitar=1', '/edital', '/pontos-da-prova', '/matriz-assuntos',
  '/importar', '/fontes', '/concursos', '/planos', '/equivalencias', '/tec-planilha', '/configuracao', '/conta',
]
const LARGURAS_COMPLETAS = [320, 360, 390, 412, 768, 1024, 1280, 1440]
const ROTAS = lista(args.rotas, String) ?? ROTAS_TODAS
const LARGURAS = args['so-deitado'] ? [] : lista(args.larguras, Number) ?? (completa ? LARGURAS_COMPLETAS : [320, 412, 768, 1280])
const FONTES = lista(args.fontes, Number) ?? (completa ? [100, 130, 200] : [100, 200])
const ESTADOS_TODOS = [
  'padrao', 'foco-rodando', 'foco-pausado', 'foco-mesma-materia', 'recuperacao', 'dois-concursos', 'plano-em-espera', 'dia-sem-tempo',
  'vazio', 'nomes-longos', 'cartoes-novos', 'cartoes-novos-longos', 'ligacoes-longas', 'fontes-importadas', 'roteiro-coleta', 'roteiro-passo-2', 'roteiro-passo-3', 'roteiro-passo-4', 'colagem-anos',
]
const ESTADOS = lista(args.estados, String) ?? (completa ? ESTADOS_TODOS : ['padrao', 'foco-rodando', 'nomes-longos', 'vazio'])
const CHAVE_TEMA = 'buda:tema'
const COM_CLIQUES = !args['sem-cliques']
// Celular deitado: 800 x 360 (e 740 x 360 no Android mais comum).
const DEITADOS = completa || args.deitado || args['so-deitado'] ? [{ w: 844, h: 360 }] : []

// ---------- servidor ----------
async function subirServidor() {
  try {
    const r = await fetch(BASE)
    if (r.ok) return null
  } catch {
    /* sobe abaixo */
  }
  const p = spawn('npx', ['vite', '--port', String(PORTA), '--host', '127.0.0.1', '--strictPort'], { stdio: 'ignore' })
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500))
    try {
      if ((await fetch(BASE)).ok) return p
    } catch {
      /* espera */
    }
  }
  p.kill()
  throw new Error('O Vite não subiu')
}

// ---------- estados de teste (montados dentro da página, com o código do app) ----------
async function montarSementes(page) {
  await page.goto(BASE + '/')
  return page.evaluate(async (estados) => {
    const { estadoSemente: estadoInicial, MATERIAS } = await import('/src/teste/semente/inicial.ts')
    const { comId, serializar } = await import('/src/dominio/planos.ts')
    const { novoRelogio, iniciar } = await import('/src/dominio/foco.ts')
    const hoje = new Date().toISOString().slice(0, 10)
    const base = () => structuredClone(comId(estadoInicial()))
    const cofre = (atual, outros = [], extra = {}) => JSON.stringify(serializar({ atual, outros, ...extra }))
    const longo = 'Legislação Específica e Jurisprudência Consolidada sobre Responsabilidade Civil do Estado e Improbidade Administrativa'
    const out = {}
    for (const nome of estados) {
      const e = base()
      let cof = null
      let foco = null
      const relogio = (rodando, extra = {}) => {
        const r = { ...novoRelogio(25, 25, 5, 'cronometro'), estudoMs: 1487000, ultimoTick: Date.now(), rodando, ...extra }
        return r
      }
      const preset = (alvo) => ({ alvo, parte: 'nucleo', minutos: 20 })
      if (nome === 'foco-rodando') foco = { id: 'f1', preset: preset(MATERIAS[3].id), relogio: relogio(true), feitoAntes: 0 }
      if (nome === 'foco-pausado') foco = { id: 'f1', preset: preset(MATERIAS[3].id), relogio: relogio(false, { pausadoEm: Date.now() - 60000 }), feitoAntes: 0 }
      if (nome === 'foco-mesma-materia') foco = { id: 'f1', preset: preset(MATERIAS[0].id), relogio: relogio(true), feitoAntes: 0 }
      if (nome === 'nomes-longos') {
        e.materias = e.materias.map((m, i) => (i % 2 === 0 ? { ...m, nome: `${m.nome} — ${longo}` } : m))
        e.parametros.concurso = `Concurso ${longo}`
        e.provas = e.provas.map((p) => ({ ...p, nome: `${p.nome} ${longo}` }))
        foco = { id: 'f1', preset: preset(MATERIAS[0].id), relogio: relogio(true), feitoAntes: 0 }
      }
      if (nome === 'ligacoes-longas') {
        // Central > Aproveitar provas: assuntos de dois concursos com nomes enormes, para a lista de ligações com escolhas (select) de opções longas.
        const modelo = e.editalItens[0]
        const mat = e.materias[0].id
        const mk = (n, edital, item, incid) => ({ ...modelo, n: 9000 + n, edital, materiaId: mat, item, incid })
        e.provasAnteriores = undefined
        e.editalItens = [
          ...e.editalItens.map((i) => ({ ...i, incid: 0 })),
          ...[1, 2, 3].map((n) => mk(n, 'TRT 5', `Noções de Direitos Humanos e ${longo} ${n}`, 4 + n)),
          ...[1, 2, 3, 4].map((n) => mk(10 + n, 'TRT 8', `Assunto novo ${n}: ${longo}`, 0)),
        ]
        e.parametros.concurso = `TRT 5 · Analista Judiciário ${longo}`
      }
      if (nome === 'dia-sem-tempo') e.horasHoje = { data: hoje, horas: 0, tipo: 'sem' }
      if (nome === 'recuperacao') {
        const log = e.log
        e.recuperacoes = [{ chave: `${MATERIAS[0].id}|1`, desde: hoje, prazo: hoje, automatico: false }]
        e.log = log
      }
      if (nome === 'plano-em-espera') {
        const outro = comId({ ...base(), planoId: 'pespera', emEspera: true, parametros: { ...base().parametros, concurso: `Plano guardado ${longo}` } })
        cof = cofre(e, [outro])
      }
      if (nome === 'dois-concursos') {
        const outro = comId({ ...base(), planoId: 'poutro', parametros: { ...base().parametros, concurso: `Outro concurso ${longo}` }, provas: [{ id: 'x', nome: 'TJ XX', banca: 'VUNESP', data: '2027-03-01' }] })
        cof = cofre(e, [outro], { concursos: { emFoco: [e.planoId, 'poutro'], prioridade: {}, ligacoes: [] } })
      }
      if (nome === 'vazio') {
        Object.assign(e, { log: [], historico: [], revisao: [], lembretes: [], sessoes: [], editalItens: [], edital: {}, provas: [], provasAnteriores: [] })
        e.materias = []
        e.giro = { ...e.giro, marcacoes: {}, sessoes: [] }
      }
      if (nome === 'fontes-importadas') {
        // Fontes de estatísticas: série com nome longo, dois anos da amostra real, pendências, modo Comparar e avisos de limites.
        const { lerArvore } = await import('/src/dominio/fontes/leitor.ts')
        const { conferir } = await import('/src/dominio/fontes/reconciliar.ts')
        const { filtrosVazios, fontesVazias, importar, novaSerie } = await import('/src/dominio/fontes/serie.ts')
        const texto = (await import('/src/dominio/fontes/fixtures/Markdown colado(1).md?raw')).default
        let f = { ...fontesVazias(), series: [novaSerie(`FCC · Tribunais · ${longo}`, { ...filtrosVazios(), bancas: ['FCC', 'FGV'], anuladas: 'excluidas' }, hoje, 's1')] }
        for (const ano of ['2024', '2025']) {
          const a = lerArvore(texto)
          f = importar(f, { serieId: 's1', periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, capturadoEm: hoje, hoje, arvore: a, conferencia: conferir(a), texto: texto.slice(0, 3000), arvoreCompleta: true }).fontes
        }
        e.fontes = { ...f, efetiva: { modo: 'comparar', serieIds: ['s1'], desde: hoje } }
      }
      if (nome.startsWith('roteiro-')) {
        // Roteiro de coleta fictício (aba Tarefas): provas e filtros, nomes longos e um item em cada andamento.
        const pf = await import('/src/dominio/planejarFontes.ts')
        const { fontesVazias } = await import('/src/dominio/fontes/serie.ts')
        const prova = (i, o = {}) => ({ id: `p${i}`, concurso: `Prova sintética ${i} — ${longo}`, orgao: `Órgão ${longo}`, banca: 'Banca Beta', cargo: `Analista ${longo}`, dataAplicacao: `${2018 + i}-05-10`, universos: i % 2 ? ['U1', 'U2'] : ['U2', 'U3'], prioridade: i < 3 ? 'essencial' : 'ampliada', similaridade: 'alta', justificativa: `Justificativa longa ${longo} ${longo}`, status: i % 3 ? 'verificada' : 'a-verificar', urlFonte: 'https://exemplo.org/' + 'p'.repeat(60), urlProva: null, urlGabarito: null, ...o })
        const filtro = (i, o = {}) => ({ id: `f${i}`, serie: `Série ${longo}`, universos: ['U3'], prioridade: 'essencial', anoInicio: 2022 + i, anoFim: 2022 + i, bancas: ['Banca Beta'], orgaosIncluir: [], orgaosExcluir: [`Órgão ${longo}`], cargosAreas: ['Analista'], escopo: 'completo', incluirAnuladas: true, semFiltroDesempenho: true, exportacoes: ['materia-assunto', 'concurso-provas'], sobreposicao: 'a-verificar', justificativa: `Justificativa ${longo}`, status: 'proposto', ...o })
        const alvo = { concurso: `Concurso ${longo}`, orgao: `Órgão ${longo}`, banca: 'Banca Beta', cargo: 'Analista', area: '', dataCorte: hoje }
        const resposta = JSON.stringify({ versao: pf.VERSAO_PLANO_FONTES, alvo: { orgao: alvo.orgao, banca: 'Banca Beta' }, provas: [1, 2, 3, 4, 5, 6].map((i) => prova(i)), filtros: [filtro(1), filtro(2), filtro(3)], lacunas: [], observacoes: [] })
        const opcoes = pf.opcoesPadrao()
        const itens = pf.consolidarColeta(pf.validarResposta(resposta, alvo).plano, pf.inventarioDoEstado(e, alvo, opcoes))
        const ciclo = ['a-verificar', 'a-baixar', 'baixado', 'importado', 'descartado']
        const etapas = Object.fromEntries(itens.map((it, k) => [it.chave, ciclo[k % ciclo.length]]))
        e.fontes = { ...fontesVazias(), coleta: { versao: pf.VERSAO_PLANO_FONTES, salvoEm: hoje, alvo, opcoes, resposta, etapas } }
      }
      let extraColagem = nome.startsWith('roteiro-passo-') ? { [`buda:tela:${e.planoId}:fontes.planejar.passo`]: JSON.stringify(Number(nome.slice(-1))) } : null
      if (nome === 'colagem-anos') {
        // Importação única: série de nome longo e uma colagem com três anos (par válido, só assuntos e ano sem cabeçalho legível).
        const { filtrosVazios, fontesVazias, novaSerie } = await import('/src/dominio/fontes/serie.ts')
        e.fontes = { ...fontesVazias(), series: [novaSerie(`FCC · Tribunais · ${longo}`, { ...filtrosVazios(), bancas: ['FCC'], anuladas: 'incluidas' }, hoje, 's1')] }
        const prov = (a, n) => `* [${a}](https://exemplo.org/q)\n${n} (100.00%)\n   * [ORGAO A / AJ (ORGAO A) / ${a} / Apoio Especializado / ${longo}](https://exemplo.org/q)\n${n - 4} (90.00%)\n   * [ORGAO B / AJ (ORGAO B) / ${a} / Administrativa / Contabilidade](https://exemplo.org/q)\n4 (10.00%)`
        const ass = (n) => `* [Matéria ${longo}](https://exemplo.org/q)\n${n - 3} (50.00%)\n   * [Assunto ${longo}](https://exemplo.org/q)\n${n - 3} (50.00%)\n* [Matéria Dois](https://exemplo.org/q)\n3 (50.00%)`
        const colagem = `=== 2023 ===\nConcursos e Provas\n${prov(2023, 20)}\nMatéria e Assunto\n${ass(20)}\n=== 2024 ===\n${ass(30)}\n=== 2025 ===\n${prov(2025, 20)}\nMatéria e Assunto\n${ass(30)}`
        extraColagem = { [`buda:tela:${e.planoId}:fontes:importar:texto`]: JSON.stringify(colagem) }
      }
      let extra = null
      if (nome.startsWith('cartoes-novos')) {
        // "Baixa energia hoje" ligada, duração da prova preenchida e simulados com resultado oficial (Previsto × resultado).
        extra = { 'buda:baixa-energia': hoje }
        if (nome.endsWith('longos')) e.materias = e.materias.map((m, i) => (i % 2 === 0 ? { ...m, nome: `${m.nome} — ${longo}` } : m))
        const { alterarRegras } = await import('/src/dominio/notaSimulada.ts')
        Object.assign(e, alterarRegras(e, { duracaoMin: 270 }))
        e.materias = e.materias.map((m) => ({ ...m, questoesProva: m.questoesProva ?? 10 })) // a projeção só compara matérias com questões na prova
        // Log de hoje: a projeção usa só o período recente.
        e.log = [...e.log, ...e.materias.map((m, i) => ({ ...(e.log[0] ?? {}), id: `vl${i}`, data: hoje, materiaId: m.id, resolvidas: 20, acertos: 12 }))]
        const linhas = e.materias.map((m) => ({ materiaId: m.id, peso: 1, questoes: 5, certas: 3 }))
        e.simulados = [
          { id: 's1', data: hoje, nome: `Simulado ${nome.endsWith('longos') ? longo : 'de teste'}`, banca: 'FCC', tempoMin: 200, linhas },
          { id: 's2', data: hoje, nome: 'Prova real', banca: 'FCC', tempoMin: 270, linhas, oficial: { concurso: e.provas[0]?.nome ?? 'TRT 8', nota: 62.5, anuladas: 2 } },
        ]
      }
      out[nome] = { estado: cof ?? cofre(e), foco: foco ? JSON.stringify(foco) : null, extra: extra ?? extraColagem }
    }
    return out
  }, ESTADOS)
}

// ---------- verificações (rodam dentro da página) ----------
function verificarNaPagina(opcoes) {
  const problemas = []
  // Posição real da rolagem (o app pode restaurar a rolagem de uma tela depois do scrollTo).
  const pos = window.scrollY <= 2 ? 'topo' : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2 ? 'fim' : 'meio'
  const rolavel = document.documentElement.scrollHeight > window.innerHeight + 2
  const vw = window.innerWidth
  const vh = window.innerHeight
  const SEL_CLICAVEL =
    'button, a[href], summary, select, input:not([type=hidden]), textarea, [role=button], [role=tab], [role=menuitem], [role=checkbox], [role=switch], [tabindex]:not([tabindex="-1"])'

  const caminho = (el) => {
    const partes = []
    for (let n = el; n && n.nodeType === 1 && partes.length < 4; n = n.parentElement) {
      let s = n.tagName.toLowerCase()
      if (n.id) s += '#' + n.id
      else if (typeof n.className === 'string' && n.className.trim()) s += '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.')
      partes.unshift(s)
    }
    return partes.join(' > ')
  }
  const rotulo = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 50)
  const registrar = (tipo, el, detalhe, outro) =>
    problemas.push({ tipo, onde: caminho(el), texto: rotulo(el), detalhe, outro: outro ? `${caminho(outro)} “${rotulo(outro)}”` : undefined })

  function ehVisivelBasico(el) {
    const cs = getComputedStyle(el)
    return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity !== 0
  }
  const ehVisivel = (el) => {
    // Conteúdo de <details> fechado não aparece (o navegador ainda devolve caixas para ele).
    const d = el.closest('details:not([open])')
    if (d && !(el.closest('summary') && el.closest('summary').parentElement === d)) return false
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false
    const r = el.getBoundingClientRect()
    return r.width >= 1 && r.height >= 1
  }
  // Parte do elemento que aparece de fato: recortada por antepassados com overflow que não é visível.
  const retanguloVisivel = (el) => {
    let r = el.getBoundingClientRect()
    let x1 = r.left, y1 = r.top, x2 = r.right, y2 = r.bottom
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.position === 'fixed') break
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const pr = p.getBoundingClientRect()
        if (cs.overflowX !== 'visible') { x1 = Math.max(x1, pr.left); x2 = Math.min(x2, pr.right) }
        if (cs.overflowY !== 'visible') { y1 = Math.max(y1, pr.top); y2 = Math.min(y2, pr.bottom) }
      }
    }
    if (x2 - x1 < 1 || y2 - y1 < 1) return null
    return { left: x1, top: y1, right: x2, bottom: y2, width: x2 - x1, height: y2 - y1 }
  }
  const dentroDeFixo = (el) => {
    for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') return true
    return false
  }
  // Elemento fixo ou grudado (barra, pílula, botão redondo): lado da janela em que ele fica.
  const fixoDe = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.position === 'fixed' || cs.position === 'sticky') {
        const r = p.getBoundingClientRect()
        const lado = cs.position === 'sticky' ? (cs.top !== 'auto' ? 'topo' : 'fim') : (r.top + r.bottom) / 2 < window.innerHeight / 2 ? 'topo' : 'fim'
        return { el: p, lado, sticky: cs.position === 'sticky' }
      }
    }
    return null
  }
  // Balões e painéis abertos por quem toca (dica, Atualizar do Tec, menu, busca) cobrem o conteúdo de propósito.
  const SEL_PAINEL = '.toast, .tec-pop, .dica-balao, .menu-mais, .busca-global, [role=dialog], [role=menu], [role=tooltip], [role=listbox], .notas'
  const painelDe = (el) => el.closest(SEL_PAINEL)
  // O conteúdo que rola passar por trás de uma barra é normal; só vale se, nesta posição de rolagem, ele não tem como sair de lá.
  const vale = (fixo) => !rolavel || fixo.lado === pos
  const ignorar = (el) => (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') || el.closest('[data-vl-ignorar], .pular-conteudo, .sr-only, .sr, .so-leitor') || el.matches('.pular-conteudo')

  // Folha, janela, busca ou modo foco abertos: o que está por trás fica coberto de propósito. Só conta o que está na camada de cima.
  const zDe = (el) => {
    const z = parseInt(getComputedStyle(el).zIndex, 10)
    return Number.isNaN(z) ? 0 : z
  }
  const camadas = [...document.querySelectorAll('body *')].filter((el) => {
    if (getComputedStyle(el).position !== 'fixed' || el.matches('.nav, .topo-movel, .lateral')) return false
    const r = el.getBoundingClientRect()
    return ((r.width >= vw * 0.9 && r.height >= vh * 0.9) || el.matches('.notas')) && ehVisivelBasico(el)
  })
  const camada = camadas.sort((a, b) => zDe(a) - zDe(b) || (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)).at(-1) ?? null
  const naCamada = (el) => {
    if (!camada) return true
    const f = fixoDe(el)
    if (!f) return false
    const raiz = f.el
    if (raiz === camada || camada.contains(raiz)) return true
    if (zDe(raiz) > zDe(camada)) return true
    return zDe(raiz) === zDe(camada) && !!(camada.compareDocumentPosition(raiz) & Node.DOCUMENT_POSITION_FOLLOWING)
  }
  const todos = [...document.querySelectorAll('body *')].filter((el) => !ignorar(el))
  const clicaveis = todos.filter((el) => el.matches(SEL_CLICAVEL) && ehVisivel(el) && !(el.matches('input[type=checkbox], input[type=radio]') && el.closest('label')))

  // 1. Texto que passa do próprio elemento
  const temTextoProprio = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
  for (const el of todos) {
    if (!temTextoProprio(el) || !ehVisivel(el)) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'inline' || cs.display === 'contents') continue
    const clic = !!el.closest(SEL_CLICAVEL)
    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue
    const box = el.getBoundingClientRect()
    const rg = document.createRange()
    let esq = Infinity, dir = -Infinity
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue
      rg.selectNodeContents(n)
      for (const rc of rg.getClientRects()) {
        if (rc.width < 1) continue
        esq = Math.min(esq, rc.left)
        dir = Math.max(dir, rc.right)
      }
    }
    if (!isFinite(esq)) continue
    const folga = 1.5
    const ret = cs.textOverflow === 'ellipsis' && cs.overflowX === 'hidden'
    if (ret) {
      if (clic && el.scrollWidth > el.clientWidth + 1) registrar('texto-cortado', el, `reticências cortam o rótulo (${el.scrollWidth}px em ${el.clientWidth}px)`)
      continue
    }
    if (esq < box.left - folga || dir > box.right + folga) {
      registrar('texto-fora', el, `texto de ${Math.round(esq)} a ${Math.round(dir)}px, caixa de ${Math.round(box.left)} a ${Math.round(box.right)}px`)
    } else if (cs.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 1 && (clic || cs.whiteSpace === 'nowrap')) {
      registrar('texto-cortado', el, `conteúdo de ${el.scrollWidth}px em ${el.clientWidth}px com overflow oculto`)
    }
    if (clic && cs.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 2) registrar('texto-cortado', el, `altura ${el.scrollHeight}px em ${el.clientHeight}px`)
  }

  // 2. Clicáveis que se sobrepõem
  const info = clicaveis.map((el) => ({ el, r: retanguloVisivel(el) })).filter((x) => x.r && naCamada(x.el))
  for (let i = 0; i < info.length; i++) {
    for (let j = i + 1; j < info.length; j++) {
      const a = info[i], b = info[j]
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue
      // Links no meio de um parágrafo quebram em várias linhas e a caixa deles cruza a do vizinho sem cobrir nada.
      if ((getComputedStyle(a.el).display === 'inline' && getComputedStyle(b.el).display === 'inline')) continue
      const fa = fixoDe(a.el), fb = fixoDe(b.el)
      if (!!fa !== !!fb && !vale(fa ?? fb)) continue
      if (fa && fb && (fa.sticky || fb.sticky)) continue
      if (fa && fb && fa.el === fb.el) continue
      const pa = painelDe(a.el), pb = painelDe(b.el)
      if (pa !== pb && ((pa && !fb) || (pb && !fa))) continue
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
      if (w > 3 && h > 3 && w * h > 24) registrar('sobreposto', a.el, `cruza ${Math.round(w)}×${Math.round(h)}px com outro clicável`, b.el)
    }
  }

  // 3. Algo cobre o clicável (só vale para o que está na janela)
  for (const { el, r } of info) {
    const cx = Math.min(Math.max((r.left + r.right) / 2, 0), vw - 1)
    const cy = (r.top + r.bottom) / 2
    if (r.right < 0 || r.left > vw || cy < 0 || cy > vh) continue
    const pontos = [[cx, cy], [r.left + Math.min(6, r.width / 3), cy], [r.right - Math.min(6, r.width / 3), cy]]
    for (const [px, py] of pontos) {
      if (px < 0 || px >= vw || py < 0 || py >= vh) continue
      const topo = document.elementFromPoint(px, py)
      if (!topo || topo === el || el.contains(topo) || topo.contains(el)) continue
      const painelTopo = painelDe(topo)
      if (painelTopo && painelTopo !== painelDe(el)) break
      const fixoTopo = fixoDe(topo)
      if (fixoTopo && !fixoDe(el) && !vale(fixoTopo)) break
      if (fixoTopo && fixoTopo.sticky && fixoDe(el)) break
      if (topo.closest('label') && topo.closest('label').contains(el)) continue
      if (el.closest('label') && el.closest('label') === topo.closest('label')) continue
      // Clicável coberto por outro clicável já é "sobreposto"; aqui interessa o que não é clicável (barra, pílula, painel).
      registrar('coberto', el, `coberto por ${caminho(topo)} em (${Math.round(px)}, ${Math.round(py)})`, topo)
      break
    }
  }

  // 3b. Clicável (lista de seleção, campo, botão) que passa da borda do próprio cartão, folha ou bloco
  for (const el of clicaveis) {
    const cartao = el.parentElement && el.parentElement.closest('.cartao, .folha, .proximo, .kpi, .plano-cartao, .materia-cartao')
    if (!cartao || cartao === el || !ehVisivel(cartao)) continue
    let rola = false
    for (let p = el.parentElement; p && p !== cartao; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX
      if (o === 'auto' || o === 'scroll') rola = true
    }
    if (rola) continue
    const r = el.getBoundingClientRect(), c = cartao.getBoundingClientRect()
    if (r.right > c.right + 1.5 || r.left < c.left - 1.5) registrar('passa-do-cartao', el, `de ${Math.round(r.left)} a ${Math.round(r.right)}px, cartão de ${Math.round(c.left)} a ${Math.round(c.right)}px`)
  }

  // 4. Rolagem lateral e clicável fora da janela
  const larg = document.documentElement.scrollWidth
  if (larg > vw + 1) {
    const culpado = todos.find((el) => ehVisivel(el) && !dentroDeFixo(el) && retanguloVisivel(el)?.right > vw + 1)
    problemas.push({ tipo: 'rolagem-lateral', onde: culpado ? caminho(culpado) : 'página', texto: culpado ? rotulo(culpado) : '', detalhe: `página com ${larg}px em janela de ${vw}px` })
  }
  for (const { el, r } of info) {
    if (r.left < -1 || r.right > vw + 1) registrar('fora-da-janela', el, `de ${Math.round(r.left)} a ${Math.round(r.right)}px em janela de ${vw}px`)
  }

  // 5. Barras fixas translúcidas
  for (const el of todos) {
    const cs = getComputedStyle(el)
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue
    if (!ehVisivel(el) || !el.matches('nav, header, .nav, .topo-movel')) continue
    const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/)
    if (!m) continue
    const partes = m[1].split(/[ ,/]+/).filter(Boolean)
    const alfa = partes.length > 3 ? parseFloat(partes[3]) : 1
    if (alfa < 0.999) registrar('barra-translucida', el, `fundo com opacidade ${alfa}`)
  }

  // 6. Acessibilidade (só com --a11y): contraste do texto e nome acessível dos controles
  if (opcoes.a11y) {
    const analisa = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/)
      if (!m) return null
      const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
      return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }
    }
    const sobre = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 })
    const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
    const fundoDe = (el) => {
      const pilha = []
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        const cs = getComputedStyle(n)
        if (cs.backgroundImage && cs.backgroundImage !== 'none') return null
        const c = analisa(cs.backgroundColor)
        if (c && c.a > 0) { pilha.push(c); if (c.a >= 0.999) break }
      }
      let base = { r: 255, g: 255, b: 255, a: 1 }
      if (!pilha.length || pilha[pilha.length - 1].a < 0.999) { const cb = analisa(getComputedStyle(document.body).backgroundColor); if (cb && cb.a > 0.999) base = cb }
      for (let i = pilha.length - 1; i >= 0; i--) base = sobre(pilha[i], base)
      return base
    }
    for (const el of todos) {
      if (!ehVisivel(el) || el.closest('[aria-hidden=true]') || el.matches(':disabled')) continue
      const temTexto = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
      if (!temTexto) continue
      const cs = getComputedStyle(el)
      const fundo = fundoDe(el)
      const fr = analisa(cs.color)
      if (!fundo || !fr) continue
      let op = 1
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) op *= parseFloat(getComputedStyle(n).opacity)
      const cor = sobre({ ...fr, a: fr.a * op }, fundo)
      const L1 = lum(cor), L2 = lum(fundo)
      const razao = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
      const px = parseFloat(cs.fontSize), negrito = parseInt(cs.fontWeight, 10) >= 700
      const minimo = px >= 24 || (px >= 18.66 && negrito) ? 3 : 4.5
      if (razao < minimo) registrar('contraste', el, `razão ${razao.toFixed(2)}:1 (mínimo ${minimo}:1)`)
    }
    for (const el of todos) {
      if (!ehVisivel(el) || !el.matches('button, a[href], select, input:not([type=hidden]), textarea, [role=tab], [role=button]')) continue
      const nome = (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.innerText || el.textContent || '').trim() || (el.labels && el.labels.length ? 'rotulo' : '') || (el.closest('label') ? 'rotulo' : '')
      if (!nome) registrar('sem-nome-acessivel', el, 'controle sem texto, rótulo ou aria-label')
    }
  }

  return problemas
}

// Rola até o fim e confere de novo: aí o relógio flutuante e o Registrar não podem cobrir nada.
async function verificarPagina(page, vistos, ctx0, rotuloEtapa) {
  if (args.a11y) await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' }).catch(() => {}) // mede a cor final, não a meio de uma animação
  const achados = []
  // Se um toque levou a outra tela, o achado vale para a tela onde a página está agora.
  const ctx = { ...ctx0, rota: new URL(page.url()).pathname }
  for (const pos of ['topo', 'fim']) {
    await page.evaluate((p) => window.scrollTo(0, p === 'fim' ? document.documentElement.scrollHeight : 0), pos)
    await page.waitForTimeout(60)
    const probs = await page.evaluate(verificarNaPagina, { pos, a11y: !!args.a11y })
    for (const p of probs) {
      // No topo da página, o que está embaixo fica atrás da barra de baixo por rolar; só conta no fim ou se não for conteúdo da página.
      achados.push({ ...p, pos })
    }
  }
  // Dedup por tipo + onde + texto
  for (const p of achados) {
    const k = `${ctx.rota}|${p.tipo}|${p.onde}|${p.texto}|${p.outro ?? ''}`
    const chave = `${p.tipo}|${p.onde}|${p.texto}|${p.outro ?? ''}`
    const ja = vistos.get(k)
    const cenario = `${ctx.estado} · ${ctx.largura}px · fonte ${ctx.fonte}%${rotuloEtapa ? ' · ' + rotuloEtapa : ''}`
    if (ja) {
      if (ja.cenarios.length < 3) ja.cenarios.push(cenario)
      ja.total++
    } else vistos.set(k, { rota: ctx.rota, tipo: p.tipo, onde: p.onde, texto: p.texto, detalhe: p.detalhe, outro: p.outro, cenarios: [cenario], total: 1, chave })
  }
}

// Teclado (só com --a11y): Tab percorre a página; cada controle focado precisa ter indicador de foco visível, caber na janela e não prender o foco.
async function verificarTeclado(page, vistos, ctx) {
  await page.evaluate(() => { window.scrollTo(0, 0); document.activeElement && document.activeElement.blur && document.activeElement.blur() })
  await page.addStyleTag({ content: '*{transition:none!important}' }) // a sombra do foco é animada: mede o valor final
  let igual = 0, ultimo = ''
  let focados = 0
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab')
    const r = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const cs = getComputedStyle(el)
      const b = el.getBoundingClientRect()
      const contorno = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
      const sombra = cs.boxShadow && cs.boxShadow !== 'none'
      const rotulo = (el.getAttribute('aria-label') || el.innerText || (el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('placeholder') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 50)
      const partes = []
      for (let n = el; n && n.nodeType === 1 && partes.length < 3; n = n.parentElement) partes.unshift(n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/)[0] : ''))
      window.__vlc = window.__vlc || 0
      if (!el.__vl) el.__vl = ++window.__vlc
      return { chave: String(el.__vl), onde: partes.join(' > '), rotulo, visivel: contorno || !!sombra, noQuadro: b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth, vazio: b.width < 1 || b.height < 1, fv: el.matches(':focus-visible'), sombra: cs.boxShadow, contorno: cs.outlineStyle + ' ' + cs.outlineWidth, composto: el.matches('input[type=date],input[type=time],input[type=datetime-local],input[type=month],input[type=week]') }
    })
    if (!r) continue
    focados++
    igual = r.chave === ultimo ? igual + 1 : 0
    ultimo = r.chave
    const reg = (tipo, detalhe) => {
      const k = `${ctx.rota}|${tipo}|${r.onde}|${r.rotulo}|`
      const cenario = `${ctx.estado} · ${ctx.largura}px · fonte ${ctx.fonte}%`
      const ja = vistos.get(k)
      if (ja) { ja.total++ } else vistos.set(k, { rota: ctx.rota, tipo, onde: r.onde, texto: r.rotulo, detalhe, outro: undefined, cenarios: [cenario], total: 1, chave: `${tipo}|${r.onde}|${r.rotulo}|` })
    }
    if (!r.vazio && !r.visivel) reg('foco-invisivel', `sem contorno nem sombra ao receber o foco pelo teclado (:focus-visible=${r.fv}, sombra=${r.sombra}, contorno=${r.contorno})`)
    if (!r.vazio && !r.noQuadro) reg('foco-fora-da-janela', 'o controle focado não ficou visível na janela')
    if (igual >= 3 && !r.composto) { reg('foco-preso', 'o foco não saiu deste controle com Tab'); break }
  }
  return focados
}

// Aumenta o texto como a fonte do sistema do Android: reescreve os tamanhos de fonte em px das folhas de estilo.
function rotearFonte(contexto, fonte) {
  if (fonte === 100) return
  const f = fonte / 100
  return contexto.route(/\.css($|\?)|estilo\.css/, async (route) => {
    const resp = await route.fetch()
    let corpo = await resp.text()
    corpo = corpo.replace(/(font-size:\s*)(\d*\.?\d+)px/g, (_, a, n) => `${a}${(+n * f).toFixed(2)}px`)
    corpo = corpo.replace(/(--t-[a-z0-9]+:\s*)(\d*\.?\d+)px/g, (_, a, n) => `${a}${(+n * f).toFixed(2)}px`)
    corpo = corpo.replace(/(\bfont:\s*(?:[a-z0-9 ]+\s)?)(\d*\.?\d+)px/g, (_, a, n) => `${a}${(+n * f).toFixed(2)}px`)
    await route.fulfill({ response: resp, body: corpo })
  })
}

const CONFIRMAR_NOVOS = [
  { rota: '/', texto: 'Baixa energia hoje' },
  { rota: '/nota-simulada', texto: 'Tempo durante a prova' },
  { rota: '/simulados', texto: 'Previsto × resultado' },
]
const CONFIRMAR = { 'ligacoes-longas': [{ rota: '/central?aproveitar=1', texto: 'Aproveitar as provas já importadas' }], 'cartoes-novos': CONFIRMAR_NOVOS, 'cartoes-novos-longos': CONFIRMAR_NOVOS }

const TEXTO_PERIGOSO = /apagar|excluir|zerar|remover|fechar ciclo|sair|limpar|descartar|deletar|restaurar|recome|substituir|desfazer|cancelar plano|encerrar/i

async function rodarCenario(browser, sementes, estado, largura, altura, fonte, rotas, vistos, stats) {
  const contexto = await browser.newContext({ viewport: { width: largura, height: altura }, hasTouch: true, isMobile: largura < 900, deviceScaleFactor: 1 })
  await rotearFonte(contexto, fonte)
  const s = sementes[estado]
  await contexto.addInitScript(
    ({ estado: est, foco, extra, escuro, chaveTema, paleta }) => {
      if (sessionStorage.getItem('vl')) return
      sessionStorage.setItem('vl', '1')
      localStorage.clear()
      localStorage.setItem('buda:estado:v1', est)
      localStorage.setItem('buda:tour:v1', '1')
      if (foco) localStorage.setItem('buda:foco:v1', foco)
      for (const [k, v] of Object.entries(extra ?? {})) (k.startsWith('sessao:') ? sessionStorage.setItem(k.slice(7), v) : localStorage.setItem(k, v))
      if (escuro) localStorage.setItem(chaveTema, 'escuro')
      if (paleta) localStorage.setItem('buda:paleta', paleta)
    },
    { estado: s.estado, foco: s.foco, extra: s.extra, escuro: !!args.escuro, chaveTema: CHAVE_TEMA, paleta: typeof args.paleta === 'string' ? args.paleta : null },
  )
  const page = await contexto.newPage()
  page.on('dialog', (d) => d.dismiss().catch(() => {}))
  const erros = []
  page.on('pageerror', (e) => erros.push(String(e)))
  for (const rota of rotas) {
    const ctx = { estado, largura, fonte, rota }
    await page.evaluate(() => sessionStorage.removeItem('vl')).catch(() => {})
    await page.goto(BASE + rota, { waitUntil: 'load' })
    await page.waitForTimeout(250)
    if (process.env.VL_CSS_DE_TESTE) await page.addStyleTag({ content: process.env.VL_CSS_DE_TESTE }) // só para provar que a varredura enxerga o defeito
    await verificarPagina(page, vistos, ctx, '')
    if (args.a11y) stats.focados = (stats.focados ?? 0) + (await verificarTeclado(page, vistos, ctx))
    stats.paginas++
    for (const c of CONFIRMAR[estado] ?? []) {
      if (c.rota !== rota) continue
      const achou = await page.evaluate((t) => document.body.innerText.includes(t), c.texto)
      stats.confirmados.push(`${achou ? 'ok' : 'AUSENTE'}: “${c.texto}” em ${rota} (${estado}, ${largura}px)`)
      if (!achou) vistos.set(`ausente|${rota}|${c.texto}|${largura}`, { rota, tipo: 'cartao-ausente', onde: c.texto, texto: '', detalhe: 'o estado de teste não faz o cartão aparecer', cenarios: [`${estado} · ${largura}px`], total: 1 })
    }
    if (!COM_CLIQUES) continue
    // Abre folhas, janelas e menus: clica em cada botão (um por vez) e confere de novo.
    const alvos = await page.evaluate((perigo) => {
      const re = new RegExp(perigo, 'i')
      const lista = [...document.querySelectorAll('.casca button, .casca summary, .casca [role=tab], .casca a.botao[href^="#"]')]
      return lista
        .map((el, i) => ({ el, i }))
        .filter(({ el }) => {
          const r = el.getBoundingClientRect()
          const cs = getComputedStyle(el)
          const t = (el.textContent + ' ' + (el.getAttribute('aria-label') ?? '')).trim()
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !re.test(t) && !el.disabled && !el.closest('[data-vl-ignorar]')
        })
        .map(({ el, i }) => {
          el.setAttribute('data-vl-i', String(i))
          return { i, t: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) }
        })
    }, TEXTO_PERIGOSO.source)
    const limite = Number(args.limite ?? (completa ? 40 : 18))
    const vistosTextos = new Set()
    let n = 0
    for (const alvo of alvos) {
      if (n >= limite) break
      if (vistosTextos.has(alvo.t)) continue
      vistosTextos.add(alvo.t)
      n++
      try {
        await page.evaluate(() => sessionStorage.removeItem('vl'))
        await page.goto(BASE + rota, { waitUntil: 'load' })
        await page.waitForTimeout(150)
        const ok = await page.evaluate((i) => {
          const lista = [...document.querySelectorAll('.casca button, .casca summary, .casca [role=tab], .casca a.botao[href^="#"]')]
          const el = lista[i]
          if (!el) return false
          el.scrollIntoView({ block: 'center' })
          return true
        }, alvo.i)
        if (!ok) continue
        const loc = page.locator('.casca button, .casca summary, .casca [role=tab], .casca a.botao[href^="#"]').nth(alvo.i)
        await loc.click({ timeout: 1500, force: true, noWaitAfter: true })
        await page.waitForTimeout(220)
        await verificarPagina(page, vistos, ctx, `após tocar em “${alvo.t}”`)
        stats.cliques++
      } catch {
        /* botão sumiu ou não aceitou o toque: segue */
      }
    }
  }
  if (erros.length) stats.errosJs.push(...erros.slice(0, 3).map((e) => `${estado}/${largura}: ${e}`))
  await contexto.close()
}

// ---------- principal ----------
const servidor = await subirServidor()
const navegador = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const vistos = new Map()
const stats = { paginas: 0, cliques: 0, errosJs: [], confirmados: [] }
const inicio = Date.now()
try {
  const pagina0 = await (await navegador.newContext()).newPage()
  const sementes = await montarSementes(pagina0)
  const tamanhos = [...LARGURAS.map((w) => ({ w, h: w < 600 ? 800 : w < 1000 ? 1024 : 800 })), ...DEITADOS.map((d) => ({ w: d.w, h: d.h }))]
  for (const estado of ESTADOS) {
    for (const { w, h } of tamanhos) {
      for (const fonte of FONTES) {
        process.stderr.write(`· ${estado} ${w}x${h} fonte ${fonte}%\n`)
        await rodarCenario(navegador, sementes, estado, w, h, fonte, ROTAS, vistos, stats)
      }
    }
  }
} finally {
  await navegador.close()
  servidor?.kill()
}

const achados = [...vistos.values()]
const porTipo = {}
for (const a of achados) (porTipo[a.tipo] ??= []).push(a)
const linhas = []
for (const [tipo, arr] of Object.entries(porTipo)) {
  linhas.push(`\n## ${tipo} (${arr.length})`)
  for (const a of arr) {
    linhas.push(`- ${a.rota}  ${a.onde}${a.texto ? `  “${a.texto}”` : ''}\n    ${a.detalhe}${a.outro ? `\n    com: ${a.outro}` : ''}\n    ${a.cenarios.join(' | ')}${a.total > a.cenarios.length ? ` (+${a.total - a.cenarios.length})` : ''}`)
  }
}
const resumo = `Varredura de layout: ${stats.paginas} telas, ${stats.cliques} aberturas${args.a11y ? ` e ${stats.focados ?? 0} focos de teclado` : ""} em ${Math.round((Date.now() - inicio) / 1000)} s. Problemas: ${achados.length}.`
console.log(resumo + linhas.join('\n'))
if (stats.confirmados.length) console.log('\nCartões conferidos:\n' + [...new Set(stats.confirmados)].join('\n'))
if (stats.errosJs.length) console.log('\nErros de JavaScript na página:\n' + stats.errosJs.join('\n'))
if (args.json) writeFileSync(String(args.json), JSON.stringify(achados, null, 1))
process.exit(achados.length ? 1 : 0)
