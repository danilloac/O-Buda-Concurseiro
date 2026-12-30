// Mede o leitor de árvores do Tec (A-01). Uso: node --experimental-strip-types scripts/benchmark-leitor.mjs [raiz=.]
// Datasets de 1k, 5k, 20k e 50k linhas: repetidas, únicas, profundas, com milhares pt-BR. Mediana de 5 execuções após 2 de aquecimento.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
const raiz = process.argv[2] ?? '.'
const { lerArvore } = await import(pathToFileURL(resolve(raiz, 'src/dominio/fontes/leitor.ts')).href)

const gen = {
  repetidas: (n) => 'Crase (1.234)\n'.repeat(n),
  unicas: (n) => Array.from({ length: n }, (_, i) => `Assunto ${i} (${(i % 900) + 1}) ${(((i % 90) + 1) / 10).toFixed(2).replace('.', ',')}%`).join('\n'),
  profundas: (n) => Array.from({ length: n }, (_, i) => `${'  '.repeat(i % 6)}Nó ${Math.floor(i / 6)}-${i % 6} (${1000 + (i % 7)})`).join('\n'),
  mescladas: (n) => Array.from({ length: n }, (_, i) => (i % 3 === 0 ? `Matéria ${Math.floor(i / 300)} (12.345)` : i % 3 === 1 ? `  Repetido (2)` : `  Único ${i} (3)`)).join('\n'),
}
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
console.log(`# Máquina: ${os.cpus()[0].model} x${os.cpus().length}; Node ${process.version}; ${process.platform}`)
console.log('| dataset | linhas | mediana ms | ms/1k linhas | nós | hash da saída |')
console.log('|---|---:|---:|---:|---:|---|')
for (const [nome, g] of Object.entries(gen)) {
  for (const n of [1000, 5000, 20000, 50000]) {
    const texto = g(n); const ts = []; let r
    for (let i = 0; i < 7; i++) { const t0 = performance.now(); r = lerArvore(texto); if (i >= 2) ts.push(performance.now() - t0) }
    const h = createHash('sha256').update(JSON.stringify([r.nos.map((x) => [x.id, x.paiId, x.contagem, x.percentual]), r.avisos.length])).digest('hex').slice(0, 12)
    console.log(`| ${nome} | ${n} | ${med(ts).toFixed(1)} | ${(med(ts) / (n / 1000)).toFixed(2)} | ${r.nos.length} | ${h} |`)
  }
}
