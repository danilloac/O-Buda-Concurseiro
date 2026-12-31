// Leitor local da árvore de assuntos copiada do Tec (e de listas parecidas). Só texto: não executa HTML, não segue link,
// não chama IA e não envia nada para fora. Devolve a árvore com nível, caminho, contagem absoluta e percentual SEPARADOS;
// a conferência (subtotais, residual, duplicidade) fica em reconciliar.ts.
//
// Formatos lidos:
//  - Markdown do Tec (amostra real): `- [**Matéria**](url)`, a contagem na linha seguinte (`3 (1.04%)`), níveis de 2 espaços;
//  - texto com indentação/TAB, `# Matéria`, códigos hierárquicos (01.02), contagem na mesma linha: `Assunto (1.234)`,
//    `Assunto<TAB>1234<TAB>12,5%`, `Assunto – 12 questões`, `Assunto 9 questões`;
//  - HTML copiado do navegador com listas/tabelas (convertido para texto por um tokenizador próprio).
// Um número só é contagem quando há marca estrutural (parênteses no fim, coluna separada por TAB, "questões", ou linha própria
// logo abaixo do nome). "ITIL 4", "ISO 27001", "Lei 8.112/1990" e "IPv6" continuam sendo parte do nome.

export const VERSAO_PARSER = 'arvore-tec-v1'
export const LIMITE_CARACTERES = 2_000_000
export const LIMITE_LINHAS = 50_000

export type FormatoLido = 'markdown-tec' | 'indentado' | 'codigos' | 'plano' | 'html'

export interface NoLido {
  /** Chave estável: caminho normalizado (matéria › … › nó). Códigos repetidos em matérias diferentes não colidem. */
  id: string
  nome: string
  nivel: number
  caminho: string[]
  paiId: string | null
  filhos: string[]
  /** Quantidade absoluta de questões. null = a colagem não trouxe (não é zero). */
  contagem: number | null
  /** Percentual exibido pelo Tec (campo à parte; nunca é lido como quantidade). */
  percentual: number | null
  codigo?: string
  linha: number
  semClassificacao: boolean
  /** Símbolo de ramo recolhido na cópia: os filhos podem não ter vindo. */
  recolhido?: boolean
  /** A contagem não veio na colagem e foi somada dos filhos diretos (marcada, nunca silenciosa). */
  contagemDerivada?: boolean
}

export interface AvisoLeitura {
  codigo: 'sem-hierarquia' | 'salto-de-nivel' | 'contagem-ausente' | 'contagem-orfa' | 'ramo-recolhido' | 'indentacao-irregular' | 'caminho-repetido' | 'limite' | 'html-ativo' | 'total-reconstruido' | 'niveis-pelas-quantidades'
  texto: string
  no?: string
}

export interface LinhaNaoLida {
  linha: number
  texto: string
  motivo: string
}

export interface ArvoreLida {
  versaoParser: string
  formato: FormatoLido
  nos: NoLido[]
  raizes: string[]
  /** Total que a própria colagem declara ("Total: 100 questões"). null = não declarado. */
  totalDeclarado: number | null
  linhasNaoLidas: LinhaNaoLida[]
  avisos: AvisoLeitura[]
  linhasTotal: number
  /** A colagem trouxe níveis (indentação, #, códigos ou HTML aninhado). Sem isso nenhum subtotal é inferido. */
  temHierarquia: boolean
}

export const semAcentoMin = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Normalização usada nas chaves: sem acento, minúscula, símbolos viram espaço (números, "/" e "." de leis ficam). */
export const normChave = (s: string) => semAcentoMin(s).replace(/[^a-z0-9/.]+/g, ' ').replace(/\s*\.\s*$/, '').trim()

/** Inteiro com separador de milhares brasileiro: "1.234" = 1234, "35" = 35. null se não for assim. */
export function inteiroBR(s: string): number | null {
  const t = s.trim()
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''))
  if (/^\d+$/.test(t)) return Number(t)
  return null
}
/** Percentual decimal com ponto ou vírgula ("1.04", "12,5"). */
export function percentual(s: string): number | null {
  const n = Number(s.trim().replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

const SEM_CLASSIFICACAO = /^sem classificacao/
export const ehSemClassificacao = (nome: string) => SEM_CLASSIFICACAO.test(semAcentoMin(nome).replace(/\s+/g, ' ').trim())

// ---------------------------------------------------------------- HTML → texto (sem DOM, sem executar nada)

/** Converte HTML copiado em linhas "- texto" com indentação por lista/linha de tabela. Descarta script, estilo, iframe e atributos. */
export function htmlParaTexto(html: string): { texto: string; ativo: boolean } {
  let ativo = /<\s*(script|iframe|object|embed)\b|\son\w+\s*=|javascript:/i.test(html)
  const limpo = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<\s*(script|style|iframe|object|embed|template)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
  const entidades: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
  const decodificar = (s: string) => s.replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (entidades[e.toLowerCase()] ?? m)))
  const linhas: string[] = []
  let prof = 0
  let atual = ''
  let celulas: string[] | null = null
  let nivelLinha: number | null = null
  const fecha = () => {
    const t = decodificar(atual).replace(/[ \t\r\n]+/g, ' ').trim()
    atual = ''
    if (!t) return
    if (celulas) celulas.push(t)
    else linhas.push(`${'  '.repeat(Math.max(0, prof - 1))}- ${t}`)
  }
  const pecas = limpo.split(/(<[^>]*>)/)
  for (const p of pecas) {
    if (!p.startsWith('<')) {
      atual += p
      continue
    }
    const m = p.match(/^<\s*(\/)?\s*([a-z0-9]+)([^>]*)>$/i)
    if (!m) continue
    const fechamento = !!m[1]
    const tag = m[2].toLowerCase()
    if (tag === 'li') {
      fecha()
      if (!fechamento) prof++
      else prof = Math.max(0, prof - 1)
    } else if (tag === 'ul' || tag === 'ol') fecha()
    else if (tag === 'br' || tag === 'p' || tag === 'div') fecha()
    else if (tag === 'tr') {
      fecha()
      if (!fechamento) {
        celulas = []
        const nv = m[3].match(/(?:data-level|aria-level|data-depth)\s*=\s*["']?(\d+)/i)
        nivelLinha = nv ? Math.max(0, Number(nv[1]) - 1) : null
      } else if (celulas) {
        const c = celulas
        celulas = null
        if (c.length) linhas.push(`${'  '.repeat(nivelLinha ?? 0)}- ${c.join('\t')}`)
        nivelLinha = null
      }
    } else if (tag === 'td' || tag === 'th') fecha()
  }
  fecha()
  return { texto: linhas.join('\n'), ativo }
}

// ---------------------------------------------------------------- classificação de linha

interface LinhaNo {
  tipo: 'no'
  linha: number
  largura: number
  titulo: number | null // # = 1, ## = 2…
  nome: string
  codigo?: string
  contagem: number | null
  percentual: number | null
  recolhido: boolean
  comLink: boolean
}
interface LinhaContagem {
  tipo: 'contagem'
  linha: number
  largura: number
  contagem: number | null
  percentual: number | null
  /** true quando só há o número (sem % entre parênteses): vale como contagem só logo abaixo de um nome sem contagem. */
  soNumero: boolean
}
type LinhaLida = LinhaNo | LinhaContagem | { tipo: 'total'; valor: number } | { tipo: 'ignorada' } | { tipo: 'invalida'; linha: number; texto: string; motivo: string }

const SIMBOLOS_ARVORE = /^[\s▾▸▶►▼▽▷◂◀▿▹›»+−]+(?=[^\s])/u
const RECOLHE = /^\s*[▸▶►▷›+]\s*/u

const NUM = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)`
const PCT = String.raw`(\d+(?:[.,]\d+)?)\s*%`
const RE_CONTAGEM_LINHA = new RegExp(String.raw`^${NUM}\s*(?:\(\s*${PCT}\s*\))?$`)
const RE_PCT_SOZINHA = new RegExp(String.raw`^\(?\s*${PCT}\s*\)?$`)
const RE_TOTAL = new RegExp(String.raw`^total(?:\s+geral)?\s*[:=\-–]?\s*${NUM}(?:\s+quest(?:ões|oes))?\s*$`, 'i')

function largura(s: string): number {
  let w = 0
  for (const c of s) w += c === '\t' ? 4 : 1
  return w
}

/** Separa nome e contagem de um texto de linha, só com marca estrutural. */
function separarContagem(texto: string): { nome: string; contagem: number | null; percentual: number | null } {
  const t = texto.trim()
  // colunas por TAB: Nome<TAB>1234<TAB>12,5%
  if (t.includes('\t')) {
    const col = t.split(/\t+/).map((c) => c.trim()).filter(Boolean)
    const nome = col[0]
    let contagem: number | null = null
    let pct: number | null = null
    for (const c of col.slice(1)) {
      const p = c.match(new RegExp(String.raw`^${PCT}$`))
      if (p) pct = percentual(p[1])
      else {
        const par = c.match(new RegExp(String.raw`^${NUM}\s*\(\s*${PCT}\s*\)$`))
        if (par) {
          contagem = inteiroBR(par[1])
          pct = percentual(par[2])
        } else if (contagem === null && inteiroBR(c) !== null) contagem = inteiroBR(c)
      }
    }
    return { nome, contagem, percentual: pct }
  }
  const padroes: { re: RegExp; n: number; p?: number }[] = [
    { re: new RegExp(String.raw`^(.*\S)\s+${NUM}\s*\(\s*${PCT}\s*\)$`), n: 2, p: 3 }, // Nome 3 (1.04%)
    { re: new RegExp(String.raw`^(.*\S)\s*\(\s*${NUM}\s*\)\s*(?:${PCT})?$`), n: 2, p: 3 }, // Nome (35) [12,5%]
    { re: new RegExp(String.raw`^(.*\S)\s+[–—-]\s*${NUM}\s+quest(?:ões|oes)\s*(?:${PCT})?$`, 'i'), n: 2, p: 3 }, // Nome – 12 questões
    { re: new RegExp(String.raw`^(.*\D)\s+${NUM}\s+quest(?:ões|oes)\s*(?:${PCT})?$`, 'i'), n: 2, p: 3 }, // Nome 9 questões
    { re: new RegExp(String.raw`^(.*\S)\s+[–—|-]\s+${NUM}$`), n: 2 }, // Nome - 12
  ]
  for (const { re, n, p } of padroes) {
    const m = t.match(re)
    if (m && inteiroBR(m[n]) !== null) return { nome: m[1].trim(), contagem: inteiroBR(m[n]), percentual: p && m[p] ? percentual(m[p]) : null }
  }
  return { nome: t, contagem: null, percentual: null }
}

function lerLinha(bruta: string, linha: number): LinhaLida {
  const s = bruta.replace(/\u00a0/g, ' ').replace(/\r/g, '')
  if (!s.trim()) return { tipo: 'ignorada' }
  const ws = s.match(/^[ \t]*/)![0]
  let resto = s.slice(ws.length)
  let w = largura(ws)
  // marcador solto ("-", "*", "•") sem nada depois: aparece no fim de ramos e é ignorado
  if (/^[-*+•–—]+$/.test(resto.trim())) return { tipo: 'ignorada' }
  let titulo: number | null = null
  const h = resto.match(/^(#{1,6})\s+(.*)$/)
  if (h) {
    titulo = h[1].length
    resto = h[2]
  } else {
    const marcador = resto.match(/^([-*+•])\s+(.*)$/)
    if (marcador) resto = marcador[2]
  }
  let recolhido = false
  if (RECOLHE.test(resto) && !/^[+]\s*\d/.test(resto)) {
    recolhido = true
  }
  resto = resto.replace(SIMBOLOS_ARVORE, '').trim()
  resto = resto.replace(/^\*\*(.*)\*\*$/, '$1').replace(/^__(.*)__$/, '$1')
  if (!resto) return { tipo: 'ignorada' }

  // linha só de contagem: "3 (1.04%)" / "53" / "(12,5%)"
  const cl = resto.match(RE_CONTAGEM_LINHA)
  if (cl && !titulo) return { tipo: 'contagem', linha, largura: w, contagem: inteiroBR(cl[1]), percentual: cl[2] ? percentual(cl[2]) : null, soNumero: !cl[2] }
  const ps = resto.match(RE_PCT_SOZINHA)
  if (ps && !titulo) return { tipo: 'contagem', linha, largura: w, contagem: null, percentual: percentual(ps[1]), soNumero: false }
  const tot = resto.match(RE_TOTAL)
  if (tot) return { tipo: 'total', valor: inteiroBR(tot[1]) ?? 0 }

  // nome em link Markdown: [Nome](url) — o texto entre colchetes (pode ter parênteses e colchetes) é o nome; a URL é descartada
  let comLink = false
  let nome = resto
  let contagem: number | null = null
  let pct: number | null = null
  if (resto.startsWith('[') && resto.includes('](')) {
    const fim = resto.lastIndexOf('](')
    const alvo = resto.slice(fim + 2)
    if (/^[^\s)]*\)\s*$/.test(alvo) || /\)\s*$/.test(alvo)) {
      nome = resto.slice(1, fim).trim().replace(/^\*\*(.*)\*\*$/, '$1').replace(/^__(.*)__$/, '$1')
      comLink = true
    }
  }
  if (!comLink) {
    const sep = separarContagem(resto)
    nome = sep.nome
    contagem = sep.contagem
    pct = sep.percentual
  } else {
    // contagem na mesma linha do link (cópias de outro navegador): "[Nome](url) 3 (1.04%)" — cai fora do colchete
    const depois = resto.slice(resto.lastIndexOf('](') + 2).replace(/^[^)]*\)/, '').trim()
    if (depois) {
      const cl2 = depois.match(RE_CONTAGEM_LINHA)
      if (cl2) {
        contagem = inteiroBR(cl2[1])
        pct = cl2[2] ? percentual(cl2[2]) : null
      }
    }
  }
  nome = nome.replace(/\s+/g, ' ').trim()
  if (!nome) return { tipo: 'invalida', linha, texto: bruta.trim(), motivo: 'nome vazio' }

  // código hierárquico no começo do nome (01.02, 02.01.03 ou 01); fica à parte, o nome sai limpo
  let codigo: string | undefined
  const cod = nome.match(/^(\d{1,3}(?:\.\d{1,3})+|0\d{1,2})[\s.)-]+(\p{L}.*)$/u)
  if (cod) {
    codigo = cod[1]
    nome = cod[2].trim()
  }
  return { tipo: 'no', linha, largura: w, titulo, nome, codigo, contagem, percentual: pct, recolhido, comLink }
}

// ---------------------------------------------------------------- níveis pelas quantidades (colagem sem recuo)

/**
 * Árvore do Tec colada sem recuo: cada assunto vem seguido da sua linha "N (P%)", e a matéria (raiz) mostra 100%. Os filhos de um assunto vêm
 * logo depois dele e, no Tec, somam o total dele; a ordem das linhas é a da árvore aberta. Procura a divisão em que cada ramo fecha exatamente
 * (preferindo dar filhos a um assunto quando as linhas seguintes fecham o total dele). Se nenhuma fecha, cada assunto entra no ramo aberto mais
 * fundo que ainda tem espaço para ele. Só vale quando toda linha tem quantidade e a primeira é uma raiz de 100%: uma lista solta
 * ("Crase (35)", "Pontuação (28)") continua lista.
 */
function niveisPelasQuantidades(itens: (LinhaNo | LinhaContagem)[]): { niveis: Map<LinhaNo, number>; exato: boolean } | null {
  const nos: { no: LinhaNo; c: number; pct: number | null }[] = []
  for (let k = 0; k < itens.length; k++) {
    const it = itens[k]
    if (it.tipo !== 'no') continue
    let c = it.contagem
    let pct = it.percentual
    const prox = itens[k + 1]
    if (c === null && prox?.tipo === 'contagem' && !prox.soNumero) {
      c = prox.contagem
      pct = prox.percentual
    }
    if (c === null) return null
    nos.push({ no: it, c, pct })
  }
  const raiz = (i: number) => nos[i].pct !== null && Math.abs(nos[i].pct! - 100) < 0.005
  if (nos.length < 3 || !raiz(0)) return null

  // Uma matéria por bloco: cada linha de 100% abre uma raiz nova.
  const inicios = nos.map((_, i) => i).filter(raiz)
  const niveis = new Map<LinhaNo, number>()
  let exato = true
  for (const [b, ini] of inicios.entries()) {
    const fim = inicios[b + 1] ?? nos.length
    const c = nos.slice(ini, fim).map((x) => x.c)
    const prof = profundidadesExatas(c) ?? (exato = false, profundidadesPorEspaco(c))
    prof.forEach((p, k) => niveis.set(nos[ini + k].no, p))
  }
  return { niveis, exato }
}

/**
 * Profundidade de cada linha (0 = raiz) numa divisão em que os filhos de cada ramo somam exatamente o ramo; null se não houver.
 * Pode haver mais de uma divisão que fecha (ex.: "Storages 12" seguido de "Sistema Operacional de Rede 12"): fica a mais rasa, porque o Tec
 * abre um ramo novo no nível de cima mais vezes do que encadeia um ramo dentro de uma folha de mesmo total.
 */
function profundidadesExatas(c: number[]): number[] | null {
  const n = c.length
  if (n > 1500) return null
  // fins(i, alvo): onde pode terminar uma sequência de irmãos que começa na linha i e soma exatamente `alvo`, com o menor custo
  // (soma das profundidades relativas) e a escolha que o dá (fim dos filhos da linha i, ou null se ela é folha).
  type Escolha = { custo: number; filhos: number | null }
  const memo = new Map<string, Map<number, Escolha>>()
  const fins = (i: number, alvo: number): Map<number, Escolha> => {
    if (alvo === 0) return new Map([[i, { custo: 0, filhos: null }]])
    if (i >= n || c[i] > alvo) return new Map()
    const chave = `${i}|${alvo}`
    const pronto = memo.get(chave)
    if (pronto) return pronto
    const res = new Map<number, Escolha>()
    const pegar = (e: number, custo: number, filhos: number | null) => {
      const atual = res.get(e)
      if (!atual || custo < atual.custo) res.set(e, { custo, filhos })
    }
    for (const [e, x] of fins(i + 1, alvo - c[i])) pegar(e, x.custo, null) // a linha i como folha
    if (c[i] > 0)
      for (const [ff, f] of fins(i + 1, c[i])) {
        const custoFilhos = f.custo + (ff - i - 1) // cada linha dentro do ramo desce um nível
        for (const [e, x] of fins(ff, alvo - c[i])) pegar(e, custoFilhos + x.custo, ff)
      }
    memo.set(chave, res)
    return res
  }
  if (!fins(1, c[0]).has(n)) return null
  const prof = new Array<number>(n).fill(0)
  const montar = (i: number, alvo: number, d: number, fim: number) => {
    while (alvo > 0) {
      prof[i] = d
      const ff = fins(i, alvo).get(fim)!.filhos
      if (ff !== null) {
        montar(i + 1, c[i], d + 1, ff)
        alvo -= c[i]
        i = ff
      } else {
        alvo -= c[i]
        i += 1
      }
    }
  }
  montar(1, c[0], 1, n)
  return prof
}

/** Sem divisão exata: cada linha entra no ramo aberto mais fundo que ainda tem espaço para ela; o que não cabe sobe até a raiz. */
function profundidadesPorEspaco(c: number[]): number[] {
  const pilha: { d: number; resto: number }[] = [{ d: 0, resto: c[0] }]
  const prof = [0]
  for (let k = 1; k < c.length; k++) {
    while (pilha.length > 1 && c[k] > pilha[pilha.length - 1].resto) pilha.pop()
    const pai = pilha[pilha.length - 1]
    pai.resto -= c[k]
    prof.push(pai.d + 1)
    pilha.push({ d: pai.d + 1, resto: c[k] })
  }
  return prof
}

// ---------------------------------------------------------------- construção da árvore

export interface OpcoesLeitura {
  /** HTML do clipboard, quando o navegador entregou. */
  html?: string
}

/** Lê a colagem e devolve a árvore. Nunca lança: o que não foi entendido vai em linhasNaoLidas/avisos. */
export function lerArvore(texto: string, opcoes: OpcoesLeitura = {}): ArvoreLida {
  const avisos: AvisoLeitura[] = []
  let fonte = texto ?? ''
  if (fonte.length > LIMITE_CARACTERES) {
    fonte = fonte.slice(0, LIMITE_CARACTERES)
    avisos.push({ codigo: 'limite', texto: `A colagem passou de ${LIMITE_CARACTERES.toLocaleString('pt-BR')} caracteres; li só o começo.` })
  }
  let r = lerTexto(fonte, avisos)
  if (opcoes.html && (!r.temHierarquia || r.nos.length === 0)) {
    const h = htmlParaTexto(opcoes.html)
    if (h.texto.trim()) {
      const avisosHtml: AvisoLeitura[] = []
      if (h.ativo) avisosHtml.push({ codigo: 'html-ativo', texto: 'O HTML tinha conteúdo ativo (script, evento ou link javascript). Ignorei tudo isso e li só o texto.' })
      const rh = lerTexto(h.texto, avisosHtml)
      if (rh.temHierarquia && rh.nos.length >= r.nos.length) r = { ...rh, formato: 'html', avisos: [...avisos, ...rh.avisos] }
    }
  }
  if (/<\s*(script|iframe)\b/i.test(fonte)) r.avisos.push({ codigo: 'html-ativo', texto: 'O texto colado tinha marcas de script. Nada foi executado; as linhas que não são árvore aparecem em "linhas não lidas".' })
  return r
}

function lerTexto(texto: string, avisosIniciais: AvisoLeitura[]): ArvoreLida {
  const avisos = [...avisosIniciais]
  let brutas = texto.replace(/\r\n?/g, '\n').split('\n')
  if (brutas.length > LIMITE_LINHAS) {
    brutas = brutas.slice(0, LIMITE_LINHAS)
    avisos.push({ codigo: 'limite', texto: `A colagem passou de ${LIMITE_LINHAS.toLocaleString('pt-BR')} linhas; li só o começo.` })
  }
  const lidas = brutas.map((l, i) => lerLinha(l, i + 1))
  const linhasNaoLidas: LinhaNaoLida[] = []
  let totalDeclarado: number | null = null

  const itens: (LinhaNo | LinhaContagem)[] = []
  for (const l of lidas) {
    if (l.tipo === 'total') totalDeclarado = l.valor
    else if (l.tipo === 'invalida') linhasNaoLidas.push({ linha: l.linha, texto: l.texto, motivo: l.motivo })
    else if (l.tipo !== 'ignorada') itens.push(l)
  }
  const nosLinha = itens.filter((i): i is LinhaNo => i.tipo === 'no')

  // modo: níveis por # , por indentação ou por código hierárquico
  const larguras = new Set(nosLinha.filter((n) => n.titulo === null).map((n) => n.largura))
  const temTitulo = nosLinha.some((n) => n.titulo !== null)
  const comCodigo = nosLinha.filter((n) => n.codigo).length
  const modoCodigo = !temTitulo && larguras.size <= 1 && nosLinha.length > 0 && comCodigo / nosLinha.length >= 0.5

  // nível de cada linha de nome
  const nivelDe = new Map<LinhaNo, number>()
  // Cópia do Tec sem recuo nem marcadores (comum no celular): nome e "N (P%)" alternados. Os níveis saem das quantidades.
  const pelasQuantidades = !temTitulo && !modoCodigo && larguras.size <= 1 ? niveisPelasQuantidades(itens) : null
  if (pelasQuantidades) {
    for (const [n, nv] of pelasQuantidades.niveis) nivelDe.set(n, nv)
    avisos.push({ codigo: 'niveis-pelas-quantidades', texto: pelasQuantidades.exato ? 'A colagem veio sem recuo: deduzi os níveis pelas quantidades (os filhos de cada assunto somam o total dele).' : 'A colagem veio sem recuo e as quantidades não fecham em todos os ramos: deduzi os níveis pelas quantidades, mas confira a árvore.' })
  }
  let base = 0
  let pilhaLargura: number[] = []
  for (const n of pelasQuantidades ? [] : nosLinha) {
    if (n.titulo !== null) {
      nivelDe.set(n, n.titulo - 1)
      base = n.titulo
      pilhaLargura = []
      continue
    }
    if (modoCodigo) {
      nivelDe.set(n, n.codigo ? n.codigo.split('.').length : 0)
      continue
    }
    while (pilhaLargura.length && pilhaLargura[pilhaLargura.length - 1] > n.largura) pilhaLargura.pop()
    if (!pilhaLargura.length) pilhaLargura.push(n.largura)
    else if (pilhaLargura[pilhaLargura.length - 1] < n.largura) pilhaLargura.push(n.largura)
    else if (pilhaLargura[pilhaLargura.length - 1] !== n.largura) {
      avisos.push({ codigo: 'indentacao-irregular', texto: `Linha ${n.linha}: a indentação não bate com nenhum nível acima; assumi o mais próximo.` })
    }
    nivelDe.set(n, base + pilhaLargura.length - 1)
  }

  const nos: NoLido[] = []
  const porId = new Map<string, NoLido>()
  const proximoSufixo = new Map<string, number>()
  const pilha: NoLido[] = []
  let pendente: NoLido | null = null
  let larguraPendente = 0
  for (const it of itens) {
    if (it.tipo === 'contagem') {
      if (pendente && pendente.contagem === null && pendente.percentual === null && (!it.soNumero || it.largura > larguraPendente)) {
        pendente.contagem = it.contagem
        pendente.percentual = it.percentual
        pendente = null
      } else {
        linhasNaoLidas.push({ linha: it.linha, texto: brutas[it.linha - 1].trim(), motivo: 'número sem nome acima para receber a contagem' })
        avisos.push({ codigo: 'contagem-orfa', texto: `Linha ${it.linha}: contagem sem assunto correspondente; ignorei.` })
      }
      continue
    }
    const nivel = nivelDe.get(it) ?? 0
    while (pilha.length && pilha[pilha.length - 1].nivel >= nivel) pilha.pop()
    const pai = pilha[pilha.length - 1] ?? null
    if (nivel > 0 && (!pai || nivel > pai.nivel + 1)) {
      avisos.push({ codigo: 'salto-de-nivel', texto: `Linha ${it.linha}: "${it.nome}" pula de nível${pai ? ` (depois de "${pai.nome}")` : ' (sem assunto acima)'}.` })
    }
    const caminho = [...(pai?.caminho ?? []), it.nome]
    const chaveBase = caminho.map(normChave).join(' › ')
    // Índice por caminho (A-01): o sufixo continua de onde parou, sem varrer de novo os "#2", "#3"... já usados.
    let id = chaveBase
    let k = proximoSufixo.get(chaveBase) ?? 2
    while (porId.has(id)) id = `${chaveBase}#${k++}`
    if (id !== chaveBase) proximoSufixo.set(chaveBase, k)
    if (id !== chaveBase) avisos.push({ codigo: 'caminho-repetido', texto: `Linha ${it.linha}: "${it.nome}" aparece duas vezes no mesmo caminho; guardei as duas (não somei nem apaguei).`, no: id })
    const no: NoLido = { id, nome: it.nome, nivel: pai ? pai.nivel + 1 : 0, caminho, paiId: pai?.id ?? null, filhos: [], contagem: it.contagem, percentual: it.percentual, linha: it.linha, semClassificacao: ehSemClassificacao(it.nome), ...(it.codigo ? { codigo: it.codigo } : {}), ...(it.recolhido ? { recolhido: true } : {}) }
    if (pai) pai.filhos.push(id)
    nos.push(no)
    porId.set(id, no)
    pilha.push(no)
    pendente = no.contagem === null ? no : null
    larguraPendente = it.largura
    if (it.recolhido) avisos.push({ codigo: 'ramo-recolhido', texto: `"${it.nome}" veio marcado como ramo recolhido: os filhos podem não estar na colagem. Expanda e copie de novo para vê-los.`, no: id })
  }

  // contagem ausente: soma dos filhos diretos (marcada) ou aviso
  for (const no of [...nos].reverse()) {
    if (no.contagem !== null) continue
    const filhos = no.filhos.map((f) => porId.get(f)!).filter((f) => f.contagem !== null)
    if (filhos.length && filhos.length === no.filhos.length) {
      no.contagem = filhos.reduce((s, f) => s + (f.contagem ?? 0), 0)
      no.contagemDerivada = true
    } else if (no.percentual === null) avisos.push({ codigo: 'contagem-ausente', texto: `"${no.nome}" ficou sem contagem na colagem (não é zero).`, no: no.id })
  }

  const raizes = nos.filter((n) => !n.paiId).map((n) => n.id)
  const temHierarquia = nos.some((n) => n.filhos.length > 0)
  if (nos.length > 4 && !temHierarquia && !temTitulo) {
    avisos.push({ codigo: 'sem-hierarquia', texto: 'A colagem não trouxe níveis (indentação, # ou códigos). Tratei cada linha como um item solto e não inferi subtotais. Copie de novo com os ramos expandidos ou use o HTML da página.' })
  }
  const nMd = nosLinha.filter((n) => n.comLink).length
  const formato: FormatoLido = nosLinha.length && nMd / nosLinha.length > 0.5 ? 'markdown-tec' : modoCodigo ? 'codigos' : temHierarquia || temTitulo ? 'indentado' : 'plano'
  return { versaoParser: VERSAO_PARSER, formato, nos, raizes, totalDeclarado, linhasNaoLidas, avisos, linhasTotal: brutas.length, temHierarquia }
}
