// Confere que o build de produção (dist/) não carrega a semente de testes nem dados pessoais.
// Uso: npm run build && node scripts/verificar-bundle-limpo.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const dist = 'dist'
if (!existsSync(dist)) { console.error('FAIL: dist/ não existe; rode npm run build antes.'); process.exit(2) }
const arquivos = []
const varre = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? varre(p) : arquivos.push(p) } }
varre(dist)
const texto = arquivos.filter((f) => /\.(js|mjs|css|html|json|map|webmanifest)$/.test(f)).map((f) => [f, readFileSync(f, 'utf8')])

// Marcadores: itens longos do edital da semente e tópicos do Log da semente (não existem em UI genérica).
const edital = JSON.parse(readFileSync('src/teste/semente/edital-inicial.json', 'utf8')).map((l) => l[3]).filter((s) => s.length >= 28)
const log = JSON.parse(readFileSync('src/teste/semente/log-inicial.json', 'utf8')).map((l) => l[2]).filter((s) => s.length >= 20)
const marcadores = [...new Set([...edital, ...log])]
const achados = []
for (const [f, t] of texto) {
  const n = marcadores.filter((m) => t.includes(m))
  if (n.length >= 3) achados.push(`${f}: ${n.length} marcadores (ex.: "${n[0]}")`)
  for (const m of ['log-inicial', 'edital-inicial', 'erros-inicial', 'estadoSemente', 'teste/semente']) if (t.includes(m)) achados.push(`${f}: contém "${m}"`)
}
if (achados.length) { console.error('FAIL: o bundle contém dados da semente:\n' + achados.join('\n')); process.exit(1) }
console.log(`PASS: ${texto.length} arquivos de dist/ conferidos contra ${marcadores.length} marcadores; nenhuma semente no bundle.`)
