#!/usr/bin/env node
// A-06: PWA. Confere manifesto e ícones, registro do service worker, navegação OFFLINE em várias rotas e
// atualização do service worker (novo build) sem perder a sessão guardada no aparelho.
// Uso: npm run build && node scripts/verificar-pwa.mjs   (usa o Chromium do Playwright; não toca em nenhuma conta)
import { createRequire } from 'node:module'
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const PORTA = 4175
const BASE = `http://127.0.0.1:${PORTA}`
const falhas = []
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) falhas.push(m) }

const prev = spawn('npx', ['vite', 'preview', '--port', String(PORTA), '--host', '127.0.0.1', '--strictPort'], { stdio: 'ignore' })
for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 500)); try { if ((await fetch(BASE)).ok) break } catch { /* espera */ } }
const browser = await chromium.launch()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
  const page = await ctx.newPage()
  const sessao = JSON.stringify({ marcador: 'sessao-ficticia-pwa' })
  await page.goto(BASE + '/', { waitUntil: 'load' })
  await page.evaluate((s) => localStorage.setItem('buda:teste-pwa', s), sessao)
  // manifesto e ícones
  const man = await (await fetch(BASE + '/manifest.webmanifest')).json()
  ok(man.display === 'standalone' && man.start_url === '/' && man.lang === 'pt-BR', 'manifesto: standalone, start_url, pt-BR')
  for (const ic of man.icons) ok((await fetch(`${BASE}/${ic.src}`)).ok, `ícone ${ic.src} responde 200`)
  ok(man.icons.some((i) => i.purpose === 'maskable'), 'ícone maskable presente')
  // service worker ativo
  const ativo = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active })
  ok(ativo, 'service worker registrado e ativo')
  await page.reload({ waitUntil: 'load' })
  const controla = await page.evaluate(() => !!navigator.serviceWorker.controller)
  ok(controla, 'a página passa a ser controlada pelo service worker')
  // offline
  await ctx.setOffline(true)
  for (const rota of ['/', '/giro', '/registrar', '/configuracao']) {
    await page.goto(BASE + rota, { waitUntil: 'load' }).catch(() => {})
    const texto = await page.evaluate(() => document.body.innerText.length)
    ok(texto > 50, `offline: ${rota} abre com conteúdo (${texto} caracteres)`)
  }
  const aindaLa = await page.evaluate(() => localStorage.getItem('buda:teste-pwa'))
  ok(aindaLa === sessao, 'offline: a sessão guardada continua intacta')
  await ctx.setOffline(false)
  // atualização do service worker: novo build com conteúdo diferente
  const scriptAntes = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => /assets\/index-/.test(s)))
  const principal = readFileSync('src/main.tsx', 'utf8')
  writeFileSync('src/main.tsx', principal + `\n// build-de-teste-pwa ${Date.now()}\nconsole.debug('build-de-teste-pwa')\n`)
  try { execFileSync('npx', ['vite', 'build'], { stdio: 'ignore' }) } finally { writeFileSync('src/main.tsx', principal) }
  await page.goto(BASE + '/', { waitUntil: 'load' })
  await page.waitForTimeout(3000)
  await page.reload({ waitUntil: 'load' })
  await page.waitForTimeout(1500)
  const scriptDepois = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => /assets\/index-/.test(s)))
  ok(JSON.stringify(scriptAntes) !== JSON.stringify(scriptDepois), `atualização: a página passou a usar o novo pacote (${scriptAntes.map((s) => s.split('/').pop())} → ${scriptDepois.map((s) => s.split('/').pop())})`)
  const depois = await page.evaluate(() => localStorage.getItem('buda:teste-pwa'))
  ok(depois === sessao, 'atualização: a sessão guardada continua intacta depois do novo service worker')
} finally {
  await browser.close(); prev.kill()
  execFileSync('git', ['checkout', '--', 'src/main.tsx'], { stdio: 'ignore' })
}
console.log(falhas.length ? `\n${falhas.length} FALHA(S)` : '\nPWA: tudo PASS')
process.exit(falhas.length ? 1 : 0)
