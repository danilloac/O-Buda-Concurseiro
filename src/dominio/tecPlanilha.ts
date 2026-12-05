import { idDoNome, materiaNova } from './config'
import { materiaPeloNome } from './edital'
import { semAcento } from './importacao'
import type { EstadoApp, LogQuestao, Materia } from './tipos'

/**
 * Importar as estatísticas que o Tec exporta como planilha (xlsx, csv ou Google Sheets).
 *
 * O Tec dá o total acumulado de acertos e erros por assunto. O app guarda o que já contou de
 * cada matéria + tópico (tecBase, como a aba oculta Tec Base da planilha) e, a cada arquivo,
 * lança no Log só a diferença. Tópico que ainda não está na base é comparado com o que o Log
 * já tem dele, para não lançar de novo o que a planilha ou a leitura do Claude já trouxeram.
 */

/** Uma linha lida do arquivo, já com os números. */
export interface LinhaTec {
  materia: string // '' = arquivo sem coluna de matéria (o usuário escolhe uma para todas)
  topico: string
  acertos: number
  erros: number
}

export interface Colunas {
  materia: number | null
  topico: number
  acertos: number | null
  erros: number | null
  total: number | null
}

export interface TabelaLida {
  indice: number // linha do cabeçalho
  cabecalho: string[]
  colunas: Colunas
  linhas: LinhaTec[]
  /** Linhas de assunto que somam os de baixo (assunto-pai): ficam de fora para não contar duas vezes. */
  agrupadoras: number
}

// ---------------------------------------------------------------------------
// Leitura de CSV e XLSX (sem bibliotecas além do descompactador do zip)
// ---------------------------------------------------------------------------

/** CSV com vírgula, ponto e vírgula ou tab; aspas duplas; BOM. */
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '')
  const primeira = t.split(/\r?\n/, 1)[0] ?? ''
  const conta = (c: string) => primeira.split(c).length - 1
  const sep = [';', '\t', ','].sort((a, b) => conta(b) - conta(a))[0]
  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ''
  let aspas = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') (campo += '"'), i++
      else if (c === '"') aspas = false
      else campo += c
    } else if (c === '"') aspas = true
    else if (c === sep) linha.push(campo), (campo = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      linha.push(campo)
      linhas.push(linha)
      linha = []
      campo = ''
    } else campo += c
  }
  if (campo || linha.length) linha.push(campo), linhas.push(linha)
  return linhas.filter((l) => l.some((c) => c.trim()))
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const desescapar = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENTIDADES[e] ?? m),
  )
const textoDe = (xml: string) => desescapar([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''))

/** "C12" → 2 (coluna, começando em 0). */
function colunaDaRef(ref: string): number {
  const letras = ref.replace(/\d+/g, '')
  let n = 0
  for (const l of letras) n = n * 26 + (l.charCodeAt(0) - 64)
  return n - 1
}

export interface ArquivosXlsx {
  [caminho: string]: string
}

/** Abas de uma pasta .xlsx já descompactada (caminho → XML). */
export function abasDoXlsx(arq: ArquivosXlsx): { nome: string; linhas: string[][] }[] {
  const compart = [...(arq['xl/sharedStrings.xml'] ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoDe(m[1]))
  const rels = new Map(
    [...(arq['xl/_rels/workbook.xml.rels'] ?? '').matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
      const id = /Id="([^"]+)"/.exec(m[0])?.[1] ?? ''
      const alvo = (/Target="([^"]+)"/.exec(m[0])?.[1] ?? '').replace(/^\/?xl\//, '').replace(/^\//, '')
      return [id, 'xl/' + alvo]
    }),
  )
  const folhas = [...(arq['xl/workbook.xml'] ?? '').matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    nome: desescapar(/name="([^"]*)"/.exec(m[0])?.[1] ?? ''),
    caminho: rels.get(/r:id="([^"]+)"/.exec(m[0])?.[1] ?? '') ?? '',
  }))
  const lista = folhas.length ? folhas : Object.keys(arq).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort().map((k, i) => ({ nome: `Aba ${i + 1}`, caminho: k }))
  return lista
    .filter((f) => arq[f.caminho])
    .map((f) => {
      const linhas: string[][] = []
      for (const r of arq[f.caminho].matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        const linha: string[] = []
        let proxima = 0
        for (const c of (r[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ref = /r="([A-Z]+\d+)"/.exec(c[1])?.[1]
          const col = ref ? colunaDaRef(ref) : proxima
          proxima = col + 1
          const tipo = /t="(\w+)"/.exec(c[1])?.[1]
          const corpo = c[2] ?? ''
          const v = /<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1]
          let valor = ''
          if (tipo === 's') valor = compart[+(v ?? -1)] ?? ''
          else if (tipo === 'inlineStr') valor = textoDe(corpo)
          else if (v !== undefined) valor = desescapar(v)
          while (linha.length < col) linha.push('')
          linha[col] = valor
        }
        if (linha.some((x) => x.trim())) linhas.push(linha)
      }
      return { nome: f.nome, linhas }
    })
}

// ---------------------------------------------------------------------------
// Reconhecer as colunas e as linhas
// ---------------------------------------------------------------------------

const norm = (s: string) => semAcento(s).replace(/[^a-z0-9%]+/g, ' ').trim()

function papelDaColuna(cab: string): keyof Colunas | null {
  const c = norm(cab)
  if (!c || c.includes('%') || /percent|aproveit|taxa|desempenho|indice/.test(c)) return null
  if (/^(materia|disciplina)s?\b/.test(c)) return 'materia'
  if (/^(assunto|topico|filtro|tema|conteudo|nome)s?\b/.test(c)) return 'topico'
  if (/^(acertos?|certas?|corretas?|acertadas?)\b/.test(c)) return 'acertos'
  if (/^(erros?|erradas?|incorretas?)\b/.test(c)) return 'erros'
  if (/^(total|resolvidas?|questoes( resolvidas)?|respondidas?|feitas)\b/.test(c)) return 'total'
  return null
}

/** Acha a linha de cabeçalho (a primeira com dois números entre acertos, erros e total). */
export function reconhecerColunas(linhas: string[][]): { indice: number; colunas: Colunas } | null {
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const cols: Partial<Colunas> = {}
    linhas[i].forEach((cab, j) => {
      const p = papelDaColuna(cab)
      if (p && cols[p] === undefined) cols[p] = j
    })
    const numeros = [cols.acertos, cols.erros, cols.total].filter((x) => x !== undefined).length
    if (numeros >= 2) {
      // Sem coluna de assunto com nome conhecido: a primeira coluna de texto à esquerda dos números.
      const topico = cols.topico ?? linhas[i].findIndex((_, j) => j !== cols.materia && !Object.values(cols).includes(j))
      if (topico < 0) return null
      return {
        indice: i,
        colunas: { materia: cols.materia ?? null, topico, acertos: cols.acertos ?? null, erros: cols.erros ?? null, total: cols.total ?? null },
      }
    }
  }
  return null
}

/** "1.234" / "1234" / "12,0" → inteiro; vazio ou texto → null. */
export function numero(s: string | undefined): number | null {
  const t = (s ?? '').trim().replace(/\s/g, '')
  if (!t) return null
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return +t.replace(/\./g, '')
  const n = Number(t.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

const NUMERACAO = /^(\d+(?:\.\d+)*)[.)\-–\s]\s*/

/** Nível de um assunto pela numeração ("1.2.3 Nome" = 3) ou pelo recuo; 0 = sem pista. */
function nivelDoAssunto(bruto: string): number {
  const num = NUMERACAO.exec(bruto.trim())
  if (num) return num[1].split('.').length
  const recuo = /^[\s ]*/.exec(bruto)?.[0].length ?? 0
  return recuo ? 1 + Math.floor(recuo / 2) : 0
}

/** Com `forcar`, usa as colunas escolhidas à mão em vez de reconhecer o cabeçalho. */
export function lerTabela(linhas: string[][], forcar?: { indice: number; colunas: Colunas }): TabelaLida | null {
  const r = forcar ?? reconhecerColunas(linhas)
  if (!r) return null
  const { colunas: c } = r
  type Bruta = LinhaTec & { nivel: number }
  const brutas: Bruta[] = []
  let materiaAtual = ''
  for (const l of linhas.slice(r.indice + 1)) {
    const topicoBruto = l[c.topico] ?? ''
    const materiaCel = c.materia !== null ? (l[c.materia] ?? '').trim() : ''
    if (materiaCel) materiaAtual = materiaCel
    const a = c.acertos !== null ? numero(l[c.acertos]) : null
    const e = c.erros !== null ? numero(l[c.erros]) : null
    const t = c.total !== null ? numero(l[c.total]) : null
    const acertos = a ?? (t !== null && e !== null ? t - e : null)
    const erros = e ?? (t !== null && a !== null ? t - a : null)
    const topico = topicoBruto.replace(NUMERACAO, '').replace(/\s+/g, ' ').trim()
    if (!topico || acertos === null || erros === null || acertos < 0 || erros < 0) continue
    if (/^(total|totais|total geral|soma)$/.test(norm(topico))) continue
    brutas.push({ materia: materiaAtual, topico, acertos, erros, nivel: nivelDoAssunto(topicoBruto) })
  }
  // Um assunto seguido de outros de nível maior é pai: os números dele já são a soma dos filhos.
  let agrupadoras = 0
  const folhas = brutas.filter((b, i) => {
    const prox = brutas[i + 1]
    const pai = !!prox && b.nivel > 0 && prox.nivel > b.nivel && prox.materia === b.materia
    if (pai) agrupadoras++
    return !pai
  })
  return {
    indice: r.indice,
    cabecalho: linhas[r.indice],
    colunas: c,
    linhas: folhas.map(({ materia, topico, acertos, erros }) => ({ materia, topico, acertos, erros })),
    agrupadoras,
  }
}

/** Link do Google Sheets → link de exportação em CSV da aba aberta. */
export function linkCsvDoSheets(url: string): string | null {
  const m = /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(url)
  if (!m) return null
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1]
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`
}

// ---------------------------------------------------------------------------
// Matérias do Tec → matérias do plano
// ---------------------------------------------------------------------------

/** Nomes das matérias no Tec que não batem com os do plano (os mesmos da leitura do Claude). */
const APELIDOS: Record<string, string> = {
  'lingua portuguesa (portugues)': 'Português',
  'lingua portuguesa': 'Português',
  'lingua inglesa (ingles)': 'Inglês Técnico',
  'lingua inglesa': 'Inglês Técnico',
  'raciocinio logico': 'RLM',
  'raciocinio logico matematico': 'RLM',
  'gestao de projetos (pmbok)': 'Governança de TI',
  'ti - banco de dados': 'Banco de Dados',
  'ti - ciencia de dados e inteligencia artificial': 'Ciência de Dados & IA',
  'ti - desenvolvimento de sistemas': 'Dev. Sistemas',
  'ti - engenharia de software': 'Engenharia de Software',
  'ti - gestao e governanca de ti': 'Governança de TI',
  'ti - redes de computadores': 'Redes',
  'ti - seguranca da informacao': 'Segurança da Informação',
  'ti - sistemas operacionais': 'Sistemas Operacionais',
}

/** Sugere a matéria do plano para um nome do Tec (null = nenhuma parecida). */
export function sugerirMateria(materias: Materia[], nomeTec: string): string | null {
  if (!nomeTec.trim()) return null
  const direto = materiaPeloNome(materias, nomeTec)
  if (direto) return direto.id
  const apelido = APELIDOS[semAcento(nomeTec).trim()]
  if (apelido) {
    const m = materiaPeloNome(materias, apelido)
    if (m) return m.id
  }
  const sem = norm(nomeTec.replace(/^TI\s*-\s*/i, ''))
  const parecida = materias.find((m) => {
    const n = norm(m.nome)
    return n.length > 3 && (sem.includes(n) || n.includes(sem))
  })
  return parecida?.id ?? null
}

// ---------------------------------------------------------------------------
// Diferença e aplicação
// ---------------------------------------------------------------------------

export const chaveTec = (materiaId: string, topico: string) => `${materiaId}|${norm(topico)}`

/** O que o Log já tem por matéria + tópico (acertos, erros). */
function somasDoLog(log: LogQuestao[]): Map<string, [number, number]> {
  const m = new Map<string, [number, number]>()
  for (const l of log) {
    const k = chaveTec(l.materiaId, l.topico)
    const s = m.get(k) ?? [0, 0]
    s[0] += l.acertos
    s[1] += l.resolvidas - l.acertos
    m.set(k, s)
  }
  return m
}

/** Destino de cada matéria do arquivo: id no plano, 'nova' (criar fora do giro) ou '' (ignorar). */
export type Destinos = Record<string, string>

export interface LinhaPrevia {
  materiaTec: string
  materiaId: string
  topico: string
  acertos: number
  erros: number
  /** Ponto de partida usado: base do Tec, o que o Log já tem, ou zero. */
  partida: 'base' | 'log' | 'zero'
  antes: [number, number]
  novas: number // resolvidas a lançar
  novosAcertos: number
}

export interface OpcoesPlanilha {
  data: string // AAAA-MM-DD dos lançamentos
  /** 'diferenca' lança o que passou do ponto de partida; 'partida' só grava o ponto de partida. */
  modo: 'diferenca' | 'partida'
}

export const ID_NOVA = 'nova'

export function previaPlanilha(e: EstadoApp, linhas: LinhaTec[], destinos: Destinos): LinhaPrevia[] {
  const base = e.tecBase ?? {}
  const log = somasDoLog(e.log)
  const vistos = new Map<string, LinhaPrevia>()
  for (const l of linhas) {
    const destino = destinos[l.materia] ?? ''
    if (!destino) continue
    const materiaId = destino === ID_NOVA ? `${ID_NOVA}:${l.materia}` : destino
    const k = chaveTec(materiaId, l.topico)
    const ja = vistos.get(k)
    if (ja) {
      // Mesmo tópico repetido no arquivo (dois cadernos da mesma matéria): soma.
      ja.acertos += l.acertos
      ja.erros += l.erros
      continue
    }
    const b = base[k]
    const g = log.get(k)
    const partida: LinhaPrevia['partida'] = b ? 'base' : g ? 'log' : 'zero'
    vistos.set(k, { materiaTec: l.materia, materiaId, topico: l.topico, acertos: l.acertos, erros: l.erros, partida, antes: b ?? g ?? [0, 0], novas: 0, novosAcertos: 0 })
  }
  return [...vistos.values()].map((p) => {
    const da = Math.max(p.acertos - p.antes[0], 0)
    const de = Math.max(p.erros - p.antes[1], 0)
    return { ...p, novas: da + de, novosAcertos: da }
  })
}

export interface ResumoPlanilha {
  lancamentos: number
  resolvidas: number
  acertos: number
  topicos: number // tópicos gravados no ponto de partida
  materiasNovas: string[]
}

/**
 * Aplica a prévia no plano: lança as diferenças no Log (modo 'diferenca') e grava os totais
 * do Tec como novo ponto de partida. Importar o mesmo arquivo de novo não lança nada.
 */
export function aplicarPlanilha(e: EstadoApp, previa: LinhaPrevia[], o: OpcoesPlanilha): { estado: EstadoApp; resumo: ResumoPlanilha } {
  const materias = [...e.materias]
  const novas: string[] = []
  const ids = new Map<string, string>()
  const idReal = (p: LinhaPrevia) => {
    if (!p.materiaId.startsWith(`${ID_NOVA}:`)) return p.materiaId
    const ja = ids.get(p.materiaTec) ?? materiaPeloNome(materias, p.materiaTec)?.id
    if (ja) return ja
    const id = idDoNome(p.materiaTec, materias.map((x) => x.id))
    materias.push(materiaNova(id, p.materiaTec.trim(), false))
    novas.push(p.materiaTec.trim())
    ids.set(p.materiaTec, id)
    return id
  }
  const base = { ...(e.tecBase ?? {}) }
  const lote = `planilha-${Date.now().toString(36)}`
  const linhas: LogQuestao[] = []
  for (const p of previa) {
    const materiaId = idReal(p)
    base[chaveTec(materiaId, p.topico)] = [p.acertos, p.erros]
    if (o.modo === 'diferenca' && p.novas > 0) {
      linhas.push({
        id: `tec-${lote}-${linhas.length + 1}`,
        data: o.data,
        materiaId,
        topico: p.topico,
        resolvidas: p.novas,
        acertos: p.novosAcertos,
        obs: 'Tec (planilha)',
      })
    }
  }
  return {
    estado: { ...e, materias, log: [...e.log, ...linhas], tecBase: base, tecPlanilhaEm: o.data },
    resumo: {
      lancamentos: linhas.length,
      resolvidas: linhas.reduce((s, l) => s + l.resolvidas, 0),
      acertos: linhas.reduce((s, l) => s + l.acertos, 0),
      topicos: previa.length,
      materiasNovas: novas,
    },
  }
}

/**
 * Os outros planos recebem a mesma importação só nas matérias que já têm (ligadas pelo nome
 * da matéria do plano ativo), cada um com o seu ponto de partida.
 */
export function aplicarPlanilhaEmOutro(outro: EstadoApp, ativo: EstadoApp, previa: LinhaPrevia[], o: OpcoesPlanilha): EstadoApp {
  const linhas: LinhaTec[] = []
  const destinos: Destinos = {}
  for (const p of previa) {
    const nome = ativo.materias.find((m) => m.id === p.materiaId)?.nome
    const m = nome ? materiaPeloNome(outro.materias, nome) : undefined
    if (!m) continue
    destinos[m.nome] = m.id
    linhas.push({ materia: m.nome, topico: p.topico, acertos: p.acertos, erros: p.erros })
  }
  if (!linhas.length) return outro
  return aplicarPlanilha(outro, previaPlanilha(outro, linhas, destinos), o).estado
}

/**
 * A leitura do Claude manda só as questões novas: soma-as ao ponto de partida dos tópicos que
 * já estão nele, para que a próxima planilha não lance de novo o que a leitura já lançou.
 */
export function somarNaBase(base: EstadoApp['tecBase'], linhas: LogQuestao[]): EstadoApp['tecBase'] {
  if (!base || !linhas.length) return base
  const nova = { ...base }
  for (const l of linhas) {
    const k = chaveTec(l.materiaId, l.topico)
    const b = nova[k]
    if (b) nova[k] = [b[0] + l.acertos, b[1] + l.resolvidas - l.acertos]
  }
  return nova
}
