// Exportação de auditoria do motor de aprendizagem adaptativa. Node >=24. Sem rede, sem credenciais, sem escrita fora do arquivo de saída.
// Uso: node --experimental-strip-types scripts/auditoria/exportar-aprendizagem.mjs <raiz-do-codigo> [saida.md] [backup.json] [AAAA-MM-DD]
//  - sem backup: usa uma fixture sintética (dados fictícios) para mostrar as recomendações e os motivos;
//  - com backup: lê o arquivo SÓ para calcular as recomendações; nada dele é copiado além dos nomes de matéria e assunto que aparecem nelas.
import { registerHooks } from 'node:module'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'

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

const [raiz, saida = '-', backup = 'sintetico', dataArg] = process.argv.slice(2)
if (!raiz) { console.error('Uso: node --experimental-strip-types exportar-aprendizagem.mjs <raiz-do-codigo> [saida.md|-] [backup.json|sintetico] [AAAA-MM-DD]'); process.exit(2) }
const hoje = dataArg ?? new Date().toISOString().slice(0, 10)
const url = (p) => pathToFileURL(resolve(raiz, p)).href
const { migrar } = await import(url('src/dados/migracao.ts'))
const { estadoSemente: estadoInicial } = await import(url('src/teste/semente/inicial.ts'))
const { desserializar, todosOsPlanos } = await import(url('src/dominio/planos.ts'))
const { planosDeRecuperacao, planosDeDiagnostico } = await import(url('src/dominio/recuperacao.ts'))
const { assuntosDoEstado } = await import(url('src/dominio/dominioAssunto.ts'))
const { marcarCausa } = await import(url('src/dominio/causasErros.ts'))
const { recomendacaoDoAlvo, porQueDaEscolha } = await import(url('src/dominio/aprendizado/recomendacao.ts'))
const { perfilNeutro } = await import(url('src/dominio/aprendizado/perfil.ts'))
const { PROTOCOLOS_BASE } = await import(url('src/dominio/aprendizado/protocolos.ts'))
const { CATALOGO_BASE } = await import(url('src/dominio/aprendizado/metodos.ts'))
const { CRITERIOS_EFICACIA } = await import(url('src/dominio/aprendizado/eficacia.ts'))

const L = []
const p = (...x) => L.push(...x)
const lerArquivo = (rel) => readFileSync(resolve(raiz, rel), 'utf8')
const lista = (dir, ext) => readdirSync(resolve(raiz, dir)).filter((f) => ext.test(f)).sort().map((f) => join(dir, f))

p('# Auditoria do motor de aprendizagem adaptativa', '', `Gerado em ${hoje}. Fonte dos dados: ${backup === 'sintetico' ? 'fixture sintética (dados fictícios)' : 'cópia local de um backup informado (não incluída aqui)'}. Nenhuma credencial é lida nem escrita.`, '')

p('## 1. Arquivos-fonte relevantes', '')
const fontes = [...lista('src/dominio/aprendizado', /\.ts$/), 'src/dados/perfil.ts', 'src/componentes/MetodoDoDia.tsx', 'src/componentes/MateriaisDoAssunto.tsx', 'src/componentes/contextoDeEstudo.ts', 'src/telas/PerfilAprendizagem.tsx', 'src/telas/EficaciaDosMetodos.tsx', 'src/telas/Recuperacao.tsx', 'docs/motor-aprendizagem.md', 'docs/motor-aprendizagem-relatorio.md']
for (const f of fontes) if (existsSync(resolve(raiz, f))) p(`- \`${f}\` (${lerArquivo(f).split('\n').length} linhas)`)
p('')

p('## 2. Schemas (tipos exportados)', '')
for (const f of ['src/dominio/aprendizado/tipos.ts', 'src/dominio/aprendizado/materiais.ts']) {
  p(`### \`${f}\``, '', '```ts')
  const src = lerArquivo(f)
  for (const m of src.matchAll(/(?:\/\*\*[\s\S]*?\*\/\s*)?export (?:interface|type) [\s\S]*?\n}\n|export type [^\n]+\n/g)) p(m[0].trim(), '')
  p('```', '')
}
const per = lerArquivo('src/dominio/aprendizado/perfil.ts').match(/export interface PerfilAprendizagem[\s\S]*?\n}\n/)
if (per) p('### `PerfilAprendizagem`', '', '```ts', per[0].trim(), '```', '')

p('## 3. Regras, limites e catálogo', '', `- Critérios de eficácia: \`${JSON.stringify(CRITERIOS_EFICACIA)}\``, `- Métodos de fábrica: ${CATALOGO_BASE.length}; protocolos de fábrica: ${PROTOCOLOS_BASE.length}.`, '')

p('## 4. Como reproduzir', '', '```sh', 'npx vitest run src/dominio/aprendizado   # testes do motor (A01 a A52 nos nomes dos blocos)', 'npm run typecheck', 'npm run build', 'node --experimental-strip-types scripts/auditoria/validar-sintetico.mjs .', 'node --experimental-strip-types scripts/auditoria/exportar-aprendizagem.mjs . auditoria-aprendizagem.md', '```', '')

// --- recomendações
let planos
if (backup === 'sintetico') {
  const e0 = estadoInicial()
  let n = 0
  const itens = [], eqs = [], logs = [], alvos = []
  const dia = (d) => new Date(Date.parse(hoje + 'T12:00:00Z') - d * 864e5).toISOString().slice(0, 10)
  for (const m of e0.materias.slice(0, 4)) {
    for (const [i, t, inc, r, a, d] of [[1, 'Assunto Alfa', 6, 80, 72, 8], [2, 'Assunto Beta', 3, 40, 14, 5]]) {
      const k = ++n
      itens.push({ n: k, bloco: '', materiaId: m.id, item: `${t} ${m.nome}`, edital: '', nivel: 1, incid: inc })
      eqs.push([`${m.id}|${t} ${m.nome}`, { n: k, item: `${t} ${m.nome}`, origem: 'manual' }])
      logs.push({ id: `${m.id}-${i}`, data: dia(d), materiaId: m.id, topico: `${t} ${m.nome}`, resolvidas: r, acertos: a, obs: '', refeitas: 0, acertosRefeitas: 0 })
      if (i === 2) alvos.push({ id: m.id, t: `${t} ${m.nome}` })
    }
  }
  let e = { ...e0, giro: { ...e0.giro, inicio: dia(10), marcacoes: {}, errosMin: 0 }, sessoes: [], agendadas: [], revisao: [], historicoBase: [], provas: [], causasErros: undefined, recuperacoes: undefined, editalItens: itens, equivalencias: Object.fromEntries(eqs), log: logs }
  for (const a of alvos) e = marcarCausa(e, { data: hoje, materiaId: a.id, topico: a.t, causa: 'confusao', qtd: 10 })
  planos = [{ estado: e, perfil: perfilNeutro(hoje) }]
} else {
  const bruto = JSON.parse(readFileSync(backup, 'utf8'))
  const cofre = desserializar(bruto.formato ? bruto.dados : bruto, migrar)
  planos = todosOsPlanos(cofre).map((estado) => ({ estado, perfil: cofre.perfil }))
}

p('## 5. Recomendações e motivos', '', 'Cada linha vem do mesmo código que a tela Hoje usa (`recomendacaoDoAlvo`). Perfil neutro quando o documento não tem um. Nada aqui é enviado a uma IA.', '')
let total = 0
planos.forEach(({ estado, perfil }, i) => {
  const assuntos = assuntosDoEstado(estado, hoje)
  const rec = planosDeRecuperacao(estado, hoje, assuntos)
  const diag = planosDeDiagnostico(estado, assuntos)
  p(`### Plano ${i + 1}: ${rec.length} recuperação(ões), ${diag.length} diagnóstico(s)`, '')
  const nomeM = (id) => estado.materias.find((m) => m.id === id)?.nome ?? id
  for (const [alvo, plano] of [...rec.slice(0, 12).map((x) => [x, x]), ...diag.slice(0, 6).map((x) => [x, null])]) {
    const r = recomendacaoDoAlvo(estado, perfil, alvo, plano, { hoje, tempo: null, contexto: 'exclusivo' })
    total++
    const esc = r.escolha.escolhido
    p(`#### ${nomeM(alvo.materiaId)} · item ${alvo.n}: ${alvo.item}`, '', `- Sinal: ${r.entrada.sinal}; causa: ${r.statusCausa}`)
    if (esc) {
      p(`- Escolhido: **${esc.protocolo.nome}** (${esc.minutos} min)`, `  - Etapas: ${esc.protocolo.etapas.map((et) => et.metodoId).join(' → ')}`, `  - Por quê: ${porQueDaEscolha(perfil, esc, r.statusCausa, alvo)}`)
      if (r.escolha.alternativas.length) p(`- Alternativas: ${r.escolha.alternativas.map((a) => a.protocolo.nome).join('; ')}`)
    } else p(`- Sem candidato: ${r.escolha.semCandidato}`)
    const descartados = r.escolha.registro.candidatos.filter((c) => c.descartado)
    if (descartados.length) p(`- Descartados: ${descartados.slice(0, 6).map((c) => `${c.protocoloId} (${c.motivo})`).join('; ')}`)
    p(`- Próximo passo: ${r.proximo.acao} — ${r.proximo.motivo}`, '')
  }
})
p(`Total de recomendações listadas: ${total}.`, '')

const texto = L.join('\n')
if (saida === '-') process.stdout.write(texto + '\n')
else { writeFileSync(saida, texto + '\n'); console.log(`escrito: ${saida} (${total} recomendações)`) }
