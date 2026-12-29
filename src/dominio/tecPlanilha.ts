import { idDoNome, materiaNova } from './config'
import { materiaPeloNome } from './edital'
import { semAcento } from './importacao'
import { pesoBruto } from './giro'
import { aplicarCadernoDaTag, type LinhaCadernoTag } from './causasErros'
import type { ErrosTec, EstadoApp, LogQuestao, Materia } from './tipos'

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
  /** Código do assunto na árvore do Tec ("01", "01.02"); vazio na linha da matéria. */
  hierarquia: number | null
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
  const c = norm(cab).replace(/^(quantidade|qtd|qtde|numero|n) (de )?/, '')
  if (!c || c.includes('%') || /percent|aproveit|taxa|desempenho|peso/.test(c)) return null
  if (/^(hierarquia|codigo|nivel|numeracao)\b/.test(c)) return 'hierarquia'
  if (/^(materia|disciplina)s?\b/.test(c)) return 'materia'
  if (/^(assunto|topico|filtro|tema|conteudo|nome|indice)s?\b/.test(c)) return 'topico'
  if (/^(acertos?|certas?|corretas?|acertadas?)\b/.test(c)) return 'acertos'
  if (/^(erros?|erradas?|incorretas?)\b/.test(c)) return 'erros'
  if (/^(total|resolvidas?|questoes( resolvidas)?|respondidas?|feitas)\b/.test(c)) return 'total'
  return null
}

export const COLUNAS_VAZIAS: Colunas = { materia: null, hierarquia: null, topico: 0, acertos: null, erros: null, total: null }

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
      // Sem coluna de assunto com nome conhecido: a primeira coluna de texto que sobrou.
      const usadas = Object.values(cols)
      const topico = cols.topico ?? linhas[i].findIndex((c, j) => !usadas.includes(j) && papelDaColuna(c) === null && !norm(c).includes('%'))
      if (topico < 0) return null
      return { indice: i, colunas: { ...COLUNAS_VAZIAS, ...cols, topico } }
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
const CODIGO = /^\d+(\.\d+)*$/
/** Assunto que o Tec põe sem código dentro da matéria (não é uma matéria nova). */
const SEM_CLASSIFICACAO = /^sem classificacao$/

/**
 * Lê as linhas da planilha. No arquivo do Tec ("Desempenho"), a coluna Hierarquia traz o código
 * do assunto (01, 01.02, ...) e fica vazia na linha da matéria; cada assunto-pai soma os filhos.
 * O app fica com o que é de cada assunto: os assuntos sem filhos e, num pai, só o que sobra além
 * da soma dos filhos (questões classificadas direto nele).
 */
export function lerTabela(linhas: string[][], forcar?: { indice: number; colunas: Colunas }): TabelaLida | null {
  const r = forcar ?? reconhecerColunas(linhas)
  if (!r) return null
  const c = { ...COLUNAS_VAZIAS, ...r.colunas }
  type No = LinhaTec & { codigo: string; recuo: number }
  const nos: No[] = []
  let materiaAtual = ''
  for (const l of linhas.slice(r.indice + 1)) {
    const bruto = l[c.topico] ?? ''
    const nome = bruto.replace(NUMERACAO, '').replace(/\s+/g, ' ').trim()
    if (!nome) continue
    if (/^(total|totais|total geral|soma)$/.test(norm(nome))) continue
    const materiaCel = c.materia !== null ? (l[c.materia] ?? '').trim() : ''
    if (materiaCel) materiaAtual = materiaCel
    const codHier = c.hierarquia !== null ? (l[c.hierarquia] ?? '').trim() : ''
    // Com coluna Hierarquia (e sem coluna Matéria), a linha sem código é a matéria.
    if (c.hierarquia !== null && c.materia === null && !codHier && !SEM_CLASSIFICACAO.test(norm(nome))) {
      materiaAtual = nome
      continue
    }
    const a = c.acertos !== null ? numero(l[c.acertos]) : null
    const e = c.erros !== null ? numero(l[c.erros]) : null
    const t = c.total !== null ? numero(l[c.total]) : null
    const acertos = a ?? (t !== null && e !== null ? t - e : null)
    const erros = e ?? (t !== null && a !== null ? t - a : null)
    if (acertos === null || erros === null || acertos < 0 || erros < 0) continue
    const codigo = CODIGO.test(codHier) ? codHier : (NUMERACAO.exec(bruto.trim())?.[1] ?? '')
    nos.push({ materia: materiaAtual, topico: nome, acertos, erros, codigo, recuo: /^[\s ]*/.exec(bruto)?.[0].length ?? 0 })
  }

  // Filhos diretos de cada nó: pelo código ("01" → "01.02") ou, sem códigos, pelo recuo.
  const filhos = nos.map(() => [] as number[])
  const pilha: number[] = []
  nos.forEach((n, i) => {
    const nivel = n.codigo ? n.codigo.split('.').length : n.recuo ? 1 + Math.floor(n.recuo / 2) : 0
    while (pilha.length) {
      const p = nos[pilha[pilha.length - 1]]
      const nivelP = p.codigo ? p.codigo.split('.').length : p.recuo ? 1 + Math.floor(p.recuo / 2) : 0
      const ehFilho = p.materia === n.materia && nivel > 0 && (n.codigo && p.codigo ? n.codigo.startsWith(p.codigo + '.') : nivel > nivelP)
      if (ehFilho) break
      pilha.pop()
    }
    if (pilha.length) filhos[pilha[pilha.length - 1]].push(i)
    if (nivel > 0) pilha.push(i)
  })

  let agrupadoras = 0
  const folhas: LinhaTec[] = []
  nos.forEach((n, i) => {
    let { acertos, erros } = n
    if (filhos[i].length) {
      agrupadoras++
      for (const f of filhos[i]) (acertos -= nos[f].acertos), (erros -= nos[f].erros)
    }
    if (acertos > 0 || erros > 0) folhas.push({ materia: n.materia, topico: n.topico, acertos: Math.max(acertos, 0), erros: Math.max(erros, 0) })
  })
  return { indice: r.indice, cabecalho: linhas[r.indice], colunas: c, linhas: folhas, agrupadoras }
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
  novas: number // resolvidas a lançar (já sem as que você lançou à mão)
  novosAcertos: number
  /** Questões da diferença que já estavam lançadas à mão e foram descontadas (acertos, erros). */
  descontadas?: [number, number]
}

export interface OpcoesPlanilha {
  data: string // AAAA-MM-DD dos lançamentos
  /** 'diferenca' lança o que passou do ponto de partida; 'partida' só grava o ponto de partida. */
  modo: 'diferenca' | 'partida'
}

export const ID_NOVA = 'nova'

/**
 * O Log tem bem menos questões do que o ponto de partida do Tec (ex.: as questões foram
 * zeradas sem esquecer o ponto de partida). Aí a planilha não acharia nada novo.
 */
export function logAtrasDaBase(e: EstadoApp): boolean {
  const base = Object.values(e.tecBase ?? {}).reduce((s, [a, er]) => s + a + er, 0)
  if (base === 0) return false
  const log = e.log.filter((l) => !l.materiaNome).reduce((s, l) => s + l.resolvidas, 0)
  return log < base * 0.5
}

export interface ItemTec {
  materiaId: string
  topico: string
  acertos: number
  erros: number
  /** Tópico já comparado com o Log inteiro: seus lançamentos manuais já estão na conta. */
  jaNoLog?: boolean
}

/** Última data em que o Tec já foi lido ou importado: lançamentos manuais anteriores a ela já foram contados. */
function ultimaLeituraTec(e: Pick<EstadoApp, 'log' | 'tecPlanilhaEm'>): string {
  let d = e.tecPlanilhaEm ?? ''
  for (const l of e.log) if (l.id.startsWith('tec-') && l.data > d) d = l.data
  return d
}

/**
 * Lançamentos feitos à mão (Registrar) que o Tec também contou: o Tec soma tudo o que foi feito
 * nele, então o que o app já tem lançado à mão é descontado da diferença, uma vez só.
 * Vale a mesma matéria e tópico; o que sobra tenta o mesmo tópico em outro nome, na mesma matéria.
 * Linhas marcadas "feito fora do Tec" e o histórico antigo (p1, p2...) nunca são descontados.
 * Devolve quanto descontar de cada item (acertos, erros) e o Log com o que já foi descontado marcado.
 */
export function descontarManuais(e: Pick<EstadoApp, 'log' | 'tecPlanilhaEm'>, itens: ItemTec[]): { descontos: [number, number][]; log: LogQuestao[] } {
  const corte = ultimaLeituraTec(e)
  const pend = new Map<number, [number, number]>() // índice no log → [acertos, erros] ainda não descontados
  e.log.forEach((l, i) => {
    if (l.id.startsWith('tec-') || !l.id.startsWith('q') || l.foraDoTec || l.materiaNome || l.data < corte) return
    const p: [number, number] = [l.acertos - (l.descontadoTec?.[0] ?? 0), l.resolvidas - l.acertos - (l.descontadoTec?.[1] ?? 0)]
    if (p[0] > 0 || p[1] > 0) pend.set(i, p)
  })
  const ja = new Set(itens.filter((i) => i.jaNoLog).map((i) => chaveTec(i.materiaId, i.topico)))
  const descontos: [number, number][] = itens.map(() => [0, 0])
  const marca = new Map<number, [number, number]>()
  const tirar = (n: number, quais: number[]) => {
    for (const k of quais) {
      const p = pend.get(k)!
      for (const f of [0, 1] as const) {
        const alvo = f === 0 ? itens[n].acertos : itens[n].erros
        const t = Math.min(p[f], alvo - descontos[n][f])
        if (t <= 0) continue
        p[f] -= t
        descontos[n][f] += t
        const m = marca.get(k) ?? [0, 0]
        m[f] += t
        marca.set(k, m)
      }
    }
  }
  const doTopico = (n: number) => [...pend.keys()].filter((k) => chaveTec(e.log[k].materiaId, e.log[k].topico) === chaveTec(itens[n].materiaId, itens[n].topico))
  itens.forEach((it, n) => {
    if (!it.jaNoLog) tirar(n, doTopico(n))
  })
  itens.forEach((it, n) => {
    if (it.jaNoLog) return
    const resto = [...pend.keys()].filter((k) => e.log[k].materiaId === it.materiaId && !ja.has(chaveTec(e.log[k].materiaId, e.log[k].topico)))
    tirar(n, resto)
  })
  const log = e.log.map((l, i) => {
    const m = marca.get(i)
    return m ? { ...l, descontadoTec: [(l.descontadoTec?.[0] ?? 0) + m[0], (l.descontadoTec?.[1] ?? 0) + m[1]] as [number, number] } : l
  })
  return { descontos, log }
}

/** contraLog: ignora o ponto de partida e compara cada assunto com o que o Log tem. */
export function previaPlanilha(e: EstadoApp, linhas: LinhaTec[], destinos: Destinos, contraLog = false): LinhaPrevia[] {
  const base = contraLog ? {} : (e.tecBase ?? {})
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
  const lista = [...vistos.values()]
  const brutos = lista.map((p) => [Math.max(p.acertos - p.antes[0], 0), Math.max(p.erros - p.antes[1], 0)] as const)
  // Já lançado à mão (Registrar) e que o Tec também contou: não entra de novo.
  const { descontos } = descontarManuais(
    e,
    lista.map((p, i) => ({ materiaId: p.materiaId, topico: p.topico, acertos: brutos[i][0], erros: brutos[i][1], jaNoLog: p.partida === 'log' })),
  )
  return lista.map((p, i) => {
    const [da, de] = [brutos[i][0] - descontos[i][0], brutos[i][1] - descontos[i][1]]
    return { ...p, novas: da + de, novosAcertos: da, ...(descontos[i][0] + descontos[i][1] ? { descontadas: descontos[i] } : {}) }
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
  // Marca nos lançamentos manuais o que esta importação já descontou (mesma conta da prévia).
  const marcado =
    o.modo === 'diferenca'
      ? descontarManuais(
          e,
          previa.map((p) => ({
            materiaId: idReal(p),
            topico: p.topico,
            acertos: p.novosAcertos + (p.descontadas?.[0] ?? 0),
            erros: p.novas - p.novosAcertos + (p.descontadas?.[1] ?? 0),
            jaNoLog: p.partida === 'log',
          })),
        ).log
      : e.log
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
  const topicosErros = previa.filter((p) => p.erros > 0).map((p) => ({ materiaId: idReal(p), topico: p.topico, erros: p.erros }))
  const errosTec = errosDaPlanilha({ ...e, materias }, topicosErros, o.data)
  return {
    estado: { ...e, materias, log: [...marcado, ...linhas], tecBase: base, tecPlanilhaEm: o.data, errosTec },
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
 * Sem leitura do caderno de erros feita pelo Claude, o Caderno de erros passa a usar os erros
 * da planilha (total de erradas por tópico). Recorrentes e refeitas só vêm da leitura do caderno,
 * e uma leitura dessas nunca é trocada pela planilha.
 */
export function errosDaPlanilha(
  e: Pick<EstadoApp, 'errosTec' | 'materias'>,
  topicos: { materiaId: string; topico: string; erros: number }[],
  data: string,
): ErrosTec {
  if (e.errosTec.leitura && e.errosTec.origem !== 'planilha') return e.errosTec
  if (!topicos.length) return e.errosTec
  const incidencia = new Map(e.errosTec.topicos.map((t) => [chaveTec(t.materiaId, t.topico), t.incidencia]))
  const porMateria = new Map<string, number>()
  const lista: ErrosTec['topicos'] = topicos.map((t) => {
    porMateria.set(t.materiaId, (porMateria.get(t.materiaId) ?? 0) + t.erros)
    return {
      materiaId: t.materiaId,
      topico: t.topico,
      noCaderno: t.erros,
      refeitasAcertos: 0,
      refeitasErros: 0,
      recorrentes: 0,
      incidencia: incidencia.get(chaveTec(t.materiaId, t.topico)) ?? '',
    }
  })
  // Peso na prova: o que já estava cadastrado ou, sem isso, a fatia da matéria no peso do giro.
  const noGiro = e.materias.filter((m) => m.entraNoGiro)
  const pesoTotal = noGiro.reduce((s, m) => s + pesoBruto(m), 0)
  const pctDe = (id: string) => {
    const antes = e.errosTec.materias.find((x) => x.materiaId === id)?.pctProva
    if (antes !== undefined && antes !== null) return antes
    const m = noGiro.find((x) => x.id === id)
    return m && pesoTotal ? pesoBruto(m) / pesoTotal : null
  }
  return {
    leitura: data,
    origem: 'planilha',
    topicos: lista,
    materias: [...porMateria].map(([materiaId, noCaderno]) => ({ materiaId, noCaderno, pctProva: pctDe(materiaId), recorrentes: 0, acertoRefazer: null })),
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

/**
 * Planilha exportada do caderno de erros de uma tag (Teoria, Esqueci…): vira a causa dos erros, não questões novas.
 * A planilha só traz o que já foi resolvido no caderno, então "no caderno" = acertos + erros dela.
 * Linhas de matéria ignorada ou nova ficam de fora. Devolve o estado e quantas linhas entraram.
 */
export function aplicarPlanilhaDeTag(e: EstadoApp, tagId: string, linhas: LinhaTec[], destinos: Destinos, data: string): { estado: EstadoApp; topicos: number; erros: number } {
  const lista: LinhaCadernoTag[] = []
  for (const l of linhas) {
    const id = destinos[l.materia]
    if (!id || id === ID_NOVA || !e.materias.some((m) => m.id === id)) continue
    const n = l.acertos + l.erros
    if (n > 0) lista.push({ materiaId: id, topico: l.topico, noCaderno: n, refeitasAcertos: l.acertos, refeitasErros: l.erros })
  }
  return { estado: aplicarCadernoDaTag(e, tagId, lista, data), topicos: lista.length, erros: lista.reduce((s, l) => s + l.noCaderno, 0) }
}
