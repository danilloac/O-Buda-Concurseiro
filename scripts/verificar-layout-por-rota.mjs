#!/usr/bin/env node
// A-06: varredura de layout com UM caso por rota (e por tema), cada um com timeout próprio, para que uma rota lenta
// não esconda as demais. Roda `verificar-layout.mjs` em processos separados e junta o resultado.
// Uso: node scripts/verificar-layout-por-rota.mjs [--larguras=360,390,412,768,1280] [--paletas=azul-terracota] [--modos=claro,escuro]
//        [--rotas=/,/giro] [--timeout=300] [--paralelo=3] [--saida=auditoria/resultados/layout-por-rota.json]
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true] }))
const lista = (v, d) => (typeof v === 'string' ? v.split(',') : d)
const ROTAS = lista(args.rotas, ['/', '/atencao', '/giro', '/materias', '/registrar', '/revisao', '/erros', '/recuperacao', '/painel', '/saude', '/evolucao', '/raio-x', '/simulados', '/nota-simulada', '/historico', '/central', '/edital', '/pontos-da-prova', '/matriz-assuntos', '/importar', '/fontes', '/concursos', '/planos', '/equivalencias', '/tec-planilha', '/configuracao', '/conta'])
const LARGURAS = lista(args.larguras, ['360', '390', '412', '768', '1280']).join(',')
const PALETAS = lista(args.paletas, ['azul-terracota'])
const MODOS = lista(args.modos, ['claro', 'escuro'])
// Rotas em que a varredura também abre folhas, menus e modais (lento); nas demais só mede a tela.
const COM_CLIQUES = new Set(lista(args.cliques, ['/', '/giro', '/registrar', '/central', '/configuracao', '/fontes']))
const TIMEOUT = Number(args.timeout ?? 300) * 1000
const PARALELO = Number(args.paralelo ?? 3)
const PORTA = 5199
// O Vite só aceita um servidor de desenvolvimento por projeto: sobe um e todos os casos o reutilizam.
const vite = spawn('npx', ['vite', '--port', String(PORTA), '--host', '127.0.0.1', '--strictPort'], { stdio: 'ignore' })
for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 500)); try { if ((await fetch(`http://127.0.0.1:${PORTA}`)).ok) break } catch { /* espera */ } }
const casos = []
for (const rota of ROTAS) for (const paleta of PALETAS) for (const modo of MODOS) casos.push({ rota, paleta, modo })
const resultados = []
let proximo = 0

function rodar(caso, porta) {
  return new Promise((ok) => {
    const t0 = Date.now()
    const a = ['scripts/verificar-layout.mjs', `--rotas=${caso.rota}`, `--larguras=${LARGURAS}`, '--fontes=100', '--estados=padrao', `--paleta=${caso.paleta}`, `--porta=${porta}`]
    if (caso.modo === 'escuro') a.push('--escuro')
    if (!COM_CLIQUES.has(caso.rota)) a.push('--sem-cliques')
    const p = spawn('node', a, { stdio: ['ignore', 'pipe', 'pipe'] })
    let saida = ''
    p.stdout.on('data', (d) => (saida += d)); p.stderr.on('data', (d) => (saida += d))
    const timer = setTimeout(() => { p.kill('SIGKILL') }, TIMEOUT)
    p.on('close', (codigo, sinal) => {
      clearTimeout(timer)
      const r = { ...caso, resultado: sinal ? 'TIMEOUT' : codigo === 0 ? 'PASS' : 'FAIL', segundos: Math.round((Date.now() - t0) / 1000), resumo: saida.trim().split('\n').filter((l) => /Varredura de layout|Problemas|✗|texto-|sobrep|rola/i.test(l)).slice(-6) }
      console.log(`${r.resultado} ${caso.rota} ${caso.paleta} ${caso.modo} (${r.segundos}s)`)
      ok(r)
    })
  })
}
async function trabalhador(k) {
  while (proximo < casos.length) { const c = casos[proximo++]; resultados.push(await rodar(c, PORTA)) }
}
await Promise.all(Array.from({ length: PARALELO }, (_, k) => trabalhador(k)))
vite.kill()
const falhas = resultados.filter((r) => r.resultado !== 'PASS')
console.log(`\nTotal ${resultados.length} casos; PASS ${resultados.length - falhas.length}; FAIL/TIMEOUT ${falhas.length}`)
if (args.saida) writeFileSync(args.saida, JSON.stringify({ larguras: LARGURAS, resultados }, null, 1))
process.exit(falhas.length ? 1 : 0)
