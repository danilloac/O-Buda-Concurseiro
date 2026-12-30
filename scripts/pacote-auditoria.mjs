// Gera o pacote de auditoria independente: só arquivos versionados no git, sem segredos e sem dados pessoais.
// Uso: node scripts/pacote-auditoria.mjs <saida.zip> [rotulo]
// Recusa o arquivo (e avisa) se achar chave, token, backup do usuário ou arquivo .env. Nada é enviado para fora.
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { zipSync } from 'fflate'

export const PROIBIDOS_NO_NOME = [/(^|\/)\.env(\.|$)/i, /backup.*\.json$/i, /\.pem$/, /\.key$/, /(^|\/)node_modules\//, /(^|\/)dist\//, /\.zip$/i, /service[-_]?role/i]
export const PADROES_DE_SEGREDO = [
  ['chave privada', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['token JWT longo', /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/],
  ['chave sk-', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['token do GitHub', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['chave da AWS', /\bAKIA[0-9A-Z]{16}\b/],
  ['segredo atribuído', /(?:secret|password|senha|api[_-]?key|service_role)\s*[:=]\s*['"][^'"\s]{12,}['"]/i],
  ['backup do app', /"formato"\s*:\s*"buda-backup"/],
]

/** Decide o que vai no pacote. Pura e testável: recebe nomes e uma função que lê o texto. */
export function selecionar(nomes, ler) {
  const incluidos = []
  const recusados = []
  for (const n of nomes) {
    if (PROIBIDOS_NO_NOME.some((r) => r.test(n))) {
      recusados.push({ arquivo: n, motivo: 'nome proibido' })
      continue
    }
    const buf = ler(n)
    if (buf === null) continue
    const texto = buf.includes(0) ? '' : buf.toString('utf8')
    const achado = PADROES_DE_SEGREDO.find(([, r]) => r.test(texto))
    if (achado) recusados.push({ arquivo: n, motivo: achado[0] })
    else incluidos.push(n)
  }
  return { incluidos, recusados }
}

if (process.argv[1] && process.argv[1].endsWith('pacote-auditoria.mjs')) {
  const saida = process.argv[2]
  if (!saida) throw new Error('Uso: node scripts/pacote-auditoria.mjs <saida.zip>')
  const nomes = execFileSync('git', ['ls-files', '-z']).toString('utf8').split('\0').filter(Boolean)
  const { incluidos, recusados } = selecionar(nomes, (n) => {
    try {
      return statSync(n).isFile() ? readFileSync(n) : null
    } catch {
      return null
    }
  })
  const dados = {}
  for (const n of incluidos) dados[`buda-concurseiro/${n}`] = readFileSync(n)
  writeFileSync(saida, zipSync(dados))
  console.log(`Pacote: ${incluidos.length} arquivo(s) em ${saida}`)
  if (recusados.length) console.log(`Recusados (${recusados.length}):\n` + recusados.map((r) => `- ${r.arquivo}: ${r.motivo}`).join('\n'))
}
