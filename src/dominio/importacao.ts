import { religar } from './planos'
import { lerArvore } from './fontes/leitor'
import { emprestimosValidos } from './emprestimos'
import type { EstadoApp, ItemEdital, Materia, RegrasNota } from './tipos'
import { regrasDe } from './notaSimulada'
import { idDoNome, materiaNova, ordenarProvas } from './config'
import { concursoDoItem, materiaPeloNome, nomeDeMateria } from './edital'
import { montarPrompt, type ItemIA, type TipoPrompt } from './promptIA'
import { criterioEfetivo, incidenciaPrevista } from './tendencia'
import { itensNovos, materiaDosItens } from './itensNovos'
import {
  SEM_DADOS_ID,
  chaveItem,
  provaRepetida,
  type CriterioProvas,
  type FichaProva,
  type ProvaAnterior,
  type ProvaRascunho,
} from './provasAnteriores'

// Assistente "Importar edital": PDF ou texto do edital → árvore de matérias e itens
// (editável como texto), quadro de provas (questões e peso), incidência por item
// (provas anteriores, árvore do Tec ou nota 0 a 5) e a prévia do balanceamento.

export const CORTE_NUCLEO = 0.03 // item com 3% ou mais da matéria é núcleo (como na planilha)

export interface ItemRascunho {
  texto: string
  nivel: number // 1 = tópico, 2 = subtópico…
  relev: number | null // nota 0 a 5 dada à mão (ou pela IA)
  incid: number // questões contadas nas provas / no Tec
}

export interface MateriaRascunho {
  nome: string
  bloco: string // Conhecimentos Gerais, Específicos… ('' se o edital não diz)
  itens: ItemRascunho[]
  questoes: number | null // questões na prova (quadro de provas)
  peso: number // peso da questão (1 ou 2…)
  /** De onde veio `questoes`: 'edital' e 'digitado' ficam como estão; 'provas', 'fraca', 'neutro' e 'desconhecido' são do motor DPQ (refeitos sozinhos); 'itens' e 'plausivel' são legado. */
  origemQuestoes?: 'edital' | 'digitado' | 'provas' | 'fraca' | 'neutro' | 'desconhecido' | 'itens' | 'plausivel'
  /** Expectativa fracionária do motor DPQ (guardada à parte do inteiro) e participação no bloco. */
  esperado?: number | null
  participacao?: number | null
  /** Matéria do app que recebe esta: id, '' = criar nova, ausente = automático (nome igual ou parecido). */
  vinculo?: string
  /** Para quais cargos o edital diz que é esta parte ("Para os cargos: A01 – Analista…"); '' = todos. */
  secao?: string
}

export interface Rascunho {
  concurso: string
  banca: string
  data: string // AAAA-MM-DD ou ''
  materias: MateriaRascunho[]
  /** Regras da Nota simulada lidas do edital (pela IA por fora); ausente = ficam as atuais. */
  regras?: Partial<RegrasNota> | null
  /**
   * Provas anteriores que sustentam a incidência dos itens (cada uma com a ficha e as questões por item).
   * Contagem sem prova (resposta da IA com total só por item, itens editados) entra como "sem dados da prova".
   */
  provas?: ProvaRascunho[]
  /** Árvores do Tec coladas no assistente (uma por matéria): vão para a Central de Fontes ao salvar, sem virar prova. */
  arvoresTec?: import('./fontes/doAssistente').ArvoresDoAssistente
  /** Escolhas da página de equivalências do assistente (nó do Tec → item do edital ou fora). Viram decisões da Central ao salvar. */
  equivalenciasTec?: Record<string, import('./fontes/doAssistente').EscolhaDoAssistente>
}

/** As regras do rascunho entram no plano? Ao somar outro concurso, só se o plano ainda não tem regras. */
export const regrasEntram = (e: Pick<EstadoApp, 'notaSimulada'>, r: Rascunho, modo: OpcoesAplicar['modo']) =>
  !!r.regras && (modo !== 'acrescentar' || !e.notaSimulada)

export const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

// ---------------------------------------------------------------- texto do PDF

/**
 * Junta as linhas de cada página do PDF num texto só, sem cabeçalhos e rodapés
 * repetidos (linhas iguais em 3 páginas ou mais) nem números de página.
 */
export function limparPaginas(paginas: string[][]): string {
  // Só as linhas da borda da página (3 de cima, 3 de baixo) podem ser cabeçalho ou rodapé. Conteúdo repetido no
  // meio da página (a mesma lista de matérias para vários cargos) fica.
  const BORDA = 3
  const naBorda = (p: string[], i: number) => i < BORDA || i >= p.length - BORDA
  const vezes = new Map<string, number>()
  for (const p of paginas) {
    const vistas = new Set<string>()
    p.forEach((x, i) => naBorda(p, i) && vistas.add(semAcento(x)))
    for (const l of vistas) vezes.set(l, (vezes.get(l) ?? 0) + 1)
  }
  const minimo = Math.max(3, Math.ceil(paginas.length * 0.2))
  const repetida = (l: string) => paginas.length >= 3 && (vezes.get(semAcento(l)) ?? 0) >= minimo && semAcento(l).length > 0
  const lixo = (l: string) => /^\s*(p[aá]gina\s*)?\d{1,4}(\s*(de|\/)\s*\d{1,4})?\s*$/i.test(l)
  return paginas
    .map((p) => p.filter((l, i) => l.trim() && !(naBorda(p, i) && repetida(l)) && !lixo(l)).join('\n'))
    .join('\n')
}

/** Trecho do conteúdo programático: a partir da ocorrência escolhida até a próxima seção que não é conteúdo. */
export function trechoAPartirDe(texto: string, inicio: number): string {
  const resto = texto.slice(inicio)
  const fim = resto.slice(200).search(/\n\s*(ANEXO\s+[IVX]+|CRONOGRAMA|MODELO DE|REQUERIMENTO|DECLARA[ÇC][ÃA]O)\b/)
  return fim >= 0 ? resto.slice(0, fim + 200) : resto
}

export interface Ocorrencia {
  pos: number
  trecho: string
}

/** Onde o termo aparece no texto (para escolher onde começa o conteúdo do cargo). */
export function ocorrencias(texto: string, termo: string, max = 12): Ocorrencia[] {
  const alvo = semAcento(termo)
  if (alvo.length < 3) return []
  const base = texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const out: Ocorrencia[] = []
  let i = base.indexOf(alvo)
  while (i >= 0 && out.length < max) {
    out.push({ pos: i, trecho: texto.slice(Math.max(0, i - 40), i + 160).replace(/\s+/g, ' ') })
    i = base.indexOf(alvo, i + alvo.length)
  }
  return out
}

/** Começo provável do conteúdo programático (0 se não achar). */
export function inicioProvavel(texto: string): number {
  const marcas = [...texto.matchAll(/CONTE[ÚU]DO\s+PROGRAM[ÁA]TICO|CONTE[ÚU]DOS\s+PROGRAM[ÁA]TICOS/g)]
  // A última costuma ser o anexo (as primeiras aparecem no sumário e no corpo do edital).
  return marcas.length ? marcas[marcas.length - 1].index! : 0
}

// ---------------------------------------------------------------- leitura

const PALAVRAS_DE_MATERIA =
  /^(l[ií]ngua|no[çc][õo]es|direito|direitos|racioc[ií]nio|matem[áa]tica|inform[áa]tica|legisla[çc][ãa]o|conhecimentos|portugu[êe]s|ingl[êe]s|espanhol|arquivologia|administra[çc][ãa]o|contabilidade|economia|estat[íi]stica|atualidades|[ée]tica|regimento|realidade|hist[óo]ria|geografia|f[íi]sica|qu[íi]mica|biologia|auditoria|finan[çc]as|gest[ãa]o|governan[çc]a|seguran[çc]a|banco|bancos|engenharia|desenvolvimento|redes|sistemas|tecnologia|ci[êe]ncia|an[áa]lise|sustentabilidade|reda[çc][ãa]o|pol[íi]ticas|sa[úu]de|educa[çc][ãa]o|psicologia|servi[çc]o|arquitetura|infraestrutura|programa[çc][ãa]o|intelig[êe]ncia)\b/i

const BLOCO = /^(CONHECIMENTOS\s+(GERAIS|B[ÁA]SICOS|ESPEC[ÍI]FICOS|COMPLEMENTARES)|M[ÓO]DULO\s+[IVX\d]+|PROVA\s+(OBJETIVA|DISCURSIVA)[^\n:]{0,40})\s*:?\s*$/i
/** "CONHECIMENTOS GERAIS - Para os cargos: A01 – Analista…" ou "Conhecimentos Gerais somente para o Cargo X": bloco + para quem. */
const BLOCO_COM_CARGOS = /^(CONHECIMENTOS\s+(?:GERAIS|B[ÁA]SICOS|ESPEC[ÍI]FICOS|COMPLEMENTARES))\b\s*[-–—:]?\s*((?:somente\s+|apenas\s+|exclusivamente\s+)?(?:para|aos?|do|dos|ao)\b.*)$/iu
/** Título de cargo: "A01 – ANALISTA JUDICIÁRIO – ÁREA JUDICIÁRIA", "CARGO 3: TÉCNICO…", "ANALISTA JUDICIÁRIO – ESPECIALIDADE TI". */
const PALAVRA_DE_CARGO = /\b(ANALISTA|T[ÉE]CNICO|AUXILIAR|OFICIAL|AGENTE|ESCRIV[ÃA]O|PERITO|DELEGADO|AUDITOR|INSPETOR|ASSISTENTE|ESPECIALISTA|PROFESSOR|ENGENHEIRO|M[ÉE]DICO|ESPECIALIDADE)\b/u
function tituloDeCargo(l: string): boolean {
  if (l.length > 220) return false
  if (/^[A-Z]\d{2}\s*[-–—]\s*\S/u.test(l)) return true
  // "14 – Analista Judiciário – Área Apoio Especializado – Especialidade Tecnologia da Informação"
  if (/^\d{1,3}\s*[-–—]\s*\p{Lu}/u.test(l) && NOMEIA_CARGO.test(l) && !/:/.test(l) && !/[.;,]$/.test(l)) return true
  if (/^CARGO\s*(\d+|[A-Z]\d*)?\s*[:–—-]/u.test(l) && ehMaiusculo(l)) return true
  return ehMaiusculo(l) && PALAVRA_DE_CARGO.test(l) && !/:\s*\S/.test(l) && !/[.;]$/.test(l)
}
/** Títulos de seção do edital que não são matéria. */
const NAO_MATERIA = /^(anexo\b|conte[úu]dos?\s+program|observa[çc]|edital\b|cap[íi]tulo\b|quadro\b|tabela\b|cronograma\b|d[aoe]s?\s|para\s+os?\s+cargo|cargos?\b|conhecimentos\s+(gerais|b[áa]sicos|espec[íi]ficos|complementares)\b)/i

const ehMaiusculo = (s: string) => {
  const letras = s.replace(/[^\p{L}]/gu, '')
  return letras.length > 2 && letras.replace(/[^\p{Lu}]/gu, '').length / letras.length > 0.75
}

/** "LÍNGUA PORTUGUESA" ou "Noções de Direito Administrativo" valem como nome de matéria. */
function pareceMateria(nome: string, conhecidas: string[]): boolean {
  const n = nome.trim()
  if (NAO_MATERIA.test(semAcento(n)) || NAO_MATERIA.test(n)) return false
  // Pedaço de item quebrado na linha ("OIT);", "(arts. 1º a 5º)") ou sigla solta não é matéria.
  if (/[();,\[\]]/.test(n) || (!/\s/.test(n) && n.replace(/[^\p{L}]/gu, '').length <= 4 && !conhecidas.some((c) => semAcento(c) === semAcento(n)))) return false
  if (n.length < 3 || n.length > 90 || /\d/.test(n) || n.split(/\s+/).length > 10) return false
  // Uma palavra só ("PMBOK", "IPSEC") só vale se for nome de matéria mesmo ("INFORMÁTICA", "CONTABILIDADE").
  if (!/\s/.test(n.replace(/[.\s]+$/, ''))) return PALAVRAS_DE_MATERIA.test(n) || conhecidas.some((c) => semAcento(c) === semAcento(n))
  if (ehMaiusculo(n)) return true
  if (conhecidas.some((c) => semAcento(c) === semAcento(n))) return true
  return PALAVRAS_DE_MATERIA.test(n)
}

const NUM = /(?:^|\s)(\d{1,2}(?:\.\d{1,2}){0,3})[.)]?\s+(?=[\p{Lu}(“"])/gu

/** Quebra o conteúdo de uma matéria em itens: numerados ("1 … 1.1 … 2 …") ou frases ("Crase. Pontuação."). */
export function quebrarItens(conteudo: string): ItemRascunho[] {
  const t = conteudo.replace(/\s+/g, ' ').trim()
  if (!t) return []
  const marcas = [...t.matchAll(NUM)].filter((m) => {
    const partes = m[1].split('.').map(Number)
    return partes.every((p) => p >= 1 && p <= 60)
  })
  // Numeração de verdade: começa em 1 e tem pelo menos 2 números de primeiro nível.
  const primeiros = marcas.filter((m) => !m[1].includes('.')).map((m) => Number(m[1]))
  if (primeiros.length >= 2 && primeiros[0] === 1) {
    const out: ItemRascunho[] = []
    const antes = t.slice(0, marcas[0].index).trim()
    if (antes.length > 3) out.push(...porFrases(antes))
    for (const [k, m] of marcas.entries()) {
      const ini = m.index! + m[0].length
      const fim = k + 1 < marcas.length ? marcas[k + 1].index! : t.length
      const texto = limparItem(t.slice(ini, fim))
      if (texto) out.push({ texto, nivel: m[1].split('.').length, relev: null, incid: 0 })
    }
    return out
  }
  return porFrases(t)
}

function porFrases(t: string): ItemRascunho[] {
  return t
    .split(/(?<=[\p{L}\d)”"])[.;]\s+(?=[\p{Lu}])/u)
    .map(limparItem)
    .filter((x) => x.length > 1)
    .map((texto) => ({ texto, nivel: 1, relev: null, incid: 0 }))
}

const limparItem = (s: string) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—•·:;,.]+/, '')
    .replace(/[\s.;,]+$/, '')
    .trim()

const ROTULO = /(?:^|(?<=[.;]\s))(\p{Lu}[^.;:]{2,70}?)\s?:\s/gu

/** O rótulo "Xxx:" no texto corrido de um cargo é matéria? 2 = bate com matéria do app, 1 = tem palavra de matéria, 0 = não. */
function rotuloEhMateria(nome: string, conhecidas: string[]): 0 | 1 | 2 {
  if (/\d/.test(nome) || nome.split(/\s+/).length > 10 || NAO_MATERIA.test(nome)) return 0
  if (conhecidas.some((c) => parecencaDeNome(c, nome) >= 0.6)) return 2
  return PALAVRAS_DE_MATERIA.test(nome) ? 1 : 0
}

/**
 * Separa o texto corrido de um cargo pelas matérias rotuladas ("Banco de Dados: … Redes de computadores: …").
 * Rótulo que parece subtópico de uma matéria já aberta ("Redes sem fio" depois de "Redes de computadores"), ou só
 * com palavra de matéria e pouco texto, fica como item.
 */
export function dividirPorRotulos(nome: string, texto: string, conhecidas: string[] = []): { nome: string; texto: string }[] {
  const t = texto.replace(/\s+/g, ' ').trim()
  let cortes: { pos: number; fim: number; nome: string; forca: number }[] = []
  for (const m of t.matchAll(ROTULO)) {
    const rotulo = m[1].trim()
    const pos = m.index! + m[0].indexOf(m[1])
    const forca = rotuloEhMateria(rotulo, conhecidas)
    if ((pos === 0 && !nome) || forca) cortes.push({ pos, fim: m.index! + m[0].length, nome: nomeDeMateria(rotulo), forca: pos === 0 ? 2 : forca })
  }
  // Tira os subtópicos (mesma palavra de uma matéria já aberta).
  const vistas = new Set(raizesDeNome(nome))
  cortes = cortes.filter((c) => {
    const r = [...raizesDeNome(c.nome)]
    const filho = r.some((w) => vistas.has(w))
    r.forEach((w) => vistas.add(w))
    return !filho || (c.pos === 0 && !nome)
  })
  // Só palavra de matéria e pouco texto até o próximo corte: fica como item.
  cortes = cortes.filter((c, k) => c.forca === 2 || (k + 1 < cortes.length ? cortes[k + 1].pos : t.length) - c.fim >= 250)
  const out: { nome: string; texto: string }[] = []
  let atual = { nome: nome || 'Conhecimentos Específicos', texto: '' }
  let ultimo = 0
  for (const c of cortes) {
    atual.texto += t.slice(ultimo, c.pos)
    if (atual.texto.trim()) out.push(atual)
    atual = { nome: c.nome, texto: '' }
    ultimo = c.fim
  }
  atual.texto += t.slice(ultimo)
  if (atual.texto.trim() || !out.length) out.push(atual)
  return out
}

/**
 * Lê o conteúdo programático extraído do PDF (ou colado). Linhas de bloco
 * ("CONHECIMENTOS ESPECÍFICOS") mudam o bloco; "NOME DA MATÉRIA:" abre a matéria;
 * o resto do texto, junto, é quebrado em itens.
 */
export function lerConteudo(texto: string, conhecidas: string[] = []): MateriaRascunho[] {
  const linhas = texto
    .replace(/\r/g, '')
    .replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2') // palavra hifenizada na quebra de linha
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const materias: MateriaRascunho[] = []
  let bloco = ''
  let secao = '' // para quais cargos vale o trecho atual
  let secaoDeCargo = false // a seção veio de um título de cargo (vale também para os blocos abaixo dele)
  let completandoSecao = false // a lista de cargos continua na linha de baixo
  let atual: { nome: string; bloco: string; secao: string; partes: string[] } | null = null
  const guardar = (nome: string, b: string, sec: string, texto: string) => {
    const itens = quebrarItens(texto)
    const igual = materias.find((m) => semAcento(m.nome) === semAcento(nome) && (m.secao ?? '') === sec && m.bloco === b)
    if (igual) igual.itens.push(...itens)
    else materias.push({ nome, bloco: b, itens, questoes: null, peso: 1, ...(sec ? { secao: sec } : {}) })
  }
  const fechar = () => {
    if (atual) {
      const texto = atual.partes.join(' ')
      // Conteúdo de um cargo em texto corrido ("Banco de Dados: … Redes de computadores: …"): separa pelas matérias.
      if (secaoDeCargo) for (const d of dividirPorRotulos(atual.nome, texto, conhecidas)) guardar(d.nome, atual.bloco, atual.secao, d.texto)
      else guardar(atual.nome, atual.bloco, atual.secao, texto)
    }
    atual = null
  }
  let fimDaFrase = true // a linha anterior terminou frase (ou foi título)?
  for (const linha of linhas) {
    const b = linha.match(BLOCO)
    const bc = b ? null : linha.match(BLOCO_COM_CARGOS)
    if (b || bc) {
      fechar()
      bloco = nomeDeMateria((b ? b[1] : bc![1]).replace(/\s+/g, ' '))
      if (bc) {
        secao = bc[2].replace(/\s+/g, ' ').trim()
        secaoDeCargo = false
        completandoSecao = !/\.$/.test(secao)
      } else if (!secaoDeCargo) secao = ''
      fimDaFrase = true
      continue
    }
    if (!completandoSecao && tituloDeCargo(linha)) {
      fechar()
      // Título de cargo depois das partes gerais sem "CONHECIMENTOS ESPECÍFICOS" no meio: começou o específico.
      if (!secaoDeCargo && /gerais|b[áa]sicos/i.test(bloco)) bloco = 'Conhecimentos Específicos'
      secao = linha.replace(/\s+/g, ' ').trim()
      secaoDeCargo = true
      completandoSecao = false
      fimDaFrase = true
      atual = { nome: '', bloco, secao, partes: [] } // o texto logo abaixo do cargo já é conteúdo
      continue
    }
    // Cabeçalhos podem estar no meio da linha (texto corrido do PDF): "… Crase. RACIOCÍNIO LÓGICO: 1 …".
    // No meio da linha, só em MAIÚSCULAS; no começo, também "Noções de Direito:", se a linha de cima fechou a frase.
    const pedacos = linha.split(/(?<=^|[.;]\s)(?=[^.;:]{3,90}:\s)/u)
    for (const [k, p] of pedacos.entries()) {
      const m = p.match(/^([^.;:]{3,90}):\s*(.*)$/u)
      const podeTitulo = k === 0 ? fimDaFrase || completandoSecao || ehMaiusculo(m?.[1] ?? '') : ehMaiusculo(m?.[1] ?? '')
      const so = !m && k === 0 && ehMaiusculo(p) && pareceMateria(p, conhecidas) && p.length < 90 && !/[.;]$/.test(p)
      if (m && podeTitulo && pareceMateria(m[1], conhecidas)) {
        fechar()
        completandoSecao = false
        atual = { nome: nomeDeMateria(m[1].replace(/\s+/g, ' ').trim()), bloco, secao, partes: [m[2]] }
      } else if (so) {
        fechar()
        completandoSecao = false
        atual = { nome: nomeDeMateria(p), bloco, secao, partes: [] }
      } else if (atual) atual.partes.push(p)
      else if (completandoSecao && secao.length < 600) secao = `${secao} ${p}`.trim()
    }
    fimDaFrase = /[.;:!?)]$/.test(linha) || ehMaiusculo(linha)
  }
  fechar()
  const peso = (b: string) => (/espec[íi]fic/i.test(b) ? 2 : 1)
  return materias.filter((m) => m.itens.length).map((m) => ({ ...m, peso: peso(m.bloco) }))
}

// ---------------------------------------------------------------- partes do edital por cargo

export interface Secao {
  chave: string
  bloco: string
  secao: string // '' = vale para todos
  materias: number
  itens: number
}

export const chaveDaSecao = (m: Pick<MateriaRascunho, 'bloco' | 'secao'>) => `${m.bloco}|${m.secao ?? ''}`

/** As partes do edital (bloco + para quais cargos), na ordem em que aparecem. */
export function secoesDoEdital(materias: MateriaRascunho[]): Secao[] {
  const out = new Map<string, Secao>()
  for (const m of materias) {
    const chave = chaveDaSecao(m)
    const s = out.get(chave) ?? { chave, bloco: m.bloco, secao: m.secao ?? '', materias: 0, itens: 0 }
    s.materias++
    s.itens += m.itens.length
    out.set(chave, s)
  }
  return [...out.values()]
}

const CODIGO_DE_CARGO = /\b[A-Z]\d{2}\b/g
const NOMEIA_CARGO = /\b(analista|t[ée]cnico|auxiliar|oficial|agente|escriv[ãa]o|perito|delegado|auditor|inspetor|assistente|especialista|professor|engenheiro|m[ée]dico|especialidade)\b/iu

/** O texto da seção cita cargos (e não é "para todos os cargos/áreas")? */
const citaCargos = (secao: string) => NOMEIA_CARGO.test(secao) || (secao.match(CODIGO_DE_CARGO)?.length ?? 0) > 0

const expandirCargo = (c: string) =>
  c
    .replace(/\bTIC?\b/g, ' Tecnologia da Informação ')

/**
 * Quanto a seção bate com o cargo (0 a 1), pela melhor entrada da lista de cargos dela.
 * Só contam as palavras do cargo que aparecem em alguma seção (tira "TRT 18" e afins).
 */
export function pontuarSecao(secao: string, cargo: string, vocabulario?: Set<string>): number {
  const codigos = cargo.toUpperCase().match(CODIGO_DE_CARGO) ?? []
  if (codigos.some((c) => new RegExp(`\\b${c}\\b`).test(secao))) return 1
  let rc = [...raizes(expandirCargo(cargo))].filter((w) => !GENERICAS.has(w))
  if (vocabulario) rc = rc.filter((w) => vocabulario.has(w))
  if (!rc.length) return 0
  const entradas = secao.split(/[,;]|\s+e\s+(?=[A-Z]?\d{2}\s*[-–—])|\s(?=[A-Z]?\d{2}\s*[-–—]\s*\p{Lu})/u)
  let melhor = 0
  for (const e of entradas) {
    const re = [...raizes(e)].filter((w) => !GENERICAS.has(w) && !/^[a-z]?\d+$/.test(w))
    const comuns = rc.filter((w) => re.includes(w)).length
    // Palavras a mais na entrada ("… Tecnologia da Informação" para quem é da Área Judiciária) tiram um pouco.
    melhor = Math.max(melhor, comuns / rc.length - 0.02 * (re.length - comuns))
  }
  return melhor
}
/** Palavras que aparecem em qualquer cargo e não distinguem um do outro. */
const GENERICAS = new Set(['soment', 'apenas', 'exclus', 'cargo', 'cargos', 'area', 'areas', 'especi', 'apoio', 'para'])

/** Quais partes ficam para o cargo: as gerais (para todos) e as que mais batem com o cargo. Sem cargo ou sem acerto, todas. */
export function secoesDoCargo(secoes: Secao[], cargo: string): Set<string> {
  const todas = new Set(secoes.map((s) => s.chave))
  const especificas = secoes.filter((s) => citaCargos(s.secao))
  if (!cargo.trim() || !especificas.length) return todas
  const vocabulario = new Set<string>()
  for (const s of especificas) for (const w of raizes(s.secao)) vocabulario.add(w)
  const notas = new Map(especificas.map((s) => [s.chave, pontuarSecao(s.secao, cargo, vocabulario)]))
  const melhor = Math.max(...notas.values())
  if (melhor < 0.5) return todas
  return new Set(secoes.filter((s) => !citaCargos(s.secao) || notas.get(s.chave)! >= melhor - 0.001).map((s) => s.chave))
}

/** Só as matérias das partes escolhidas; a mesma matéria em duas partes do mesmo bloco vira uma só. */
export function soDasSecoes(materias: MateriaRascunho[], chaves: Set<string>): MateriaRascunho[] {
  const out: MateriaRascunho[] = []
  for (const m of materias) {
    if (!chaves.has(chaveDaSecao(m))) continue
    const igual = out.find((x) => x.bloco === m.bloco && semAcento(x.nome) === semAcento(m.nome))
    if (!igual) {
      out.push({ ...m, itens: [...m.itens] })
      continue
    }
    const tem = new Set(igual.itens.map((i) => semAcento(i.texto)))
    igual.itens.push(...m.itens.filter((i) => !tem.has(semAcento(i.texto))))
  }
  return out
}

// ---------------------------------------------------------------- árvore como texto

/**
 * Texto editável da árvore, no espírito do "criar em lote":
 *   ## Conhecimentos Gerais        (bloco)
 *   # Língua Portuguesa            (matéria)
 *   Compreensão de textos [4]      (item; [4] = relevância 0 a 5)
 *     Coesão                       (subitem: 2 espaços ou Tab por nível)
 */
export function arvoreParaTexto(materias: MateriaRascunho[]): string {
  const out: string[] = []
  let bloco: string | null = null
  for (const m of materias) {
    if (m.bloco !== bloco && m.bloco) out.push(`${out.length ? '\n' : ''}## ${m.bloco}`)
    bloco = m.bloco
    out.push(`# ${m.nome}`)
    for (const i of m.itens) out.push(`${'  '.repeat(Math.max(0, i.nivel - 1))}${i.texto}${i.relev !== null ? ` [${i.relev}]` : ''}`)
  }
  return out.join('\n')
}

export function textoParaArvore(texto: string, anteriores: MateriaRascunho[] = []): { materias: MateriaRascunho[]; soltas: number } {
  const materias: MateriaRascunho[] = []
  let bloco = ''
  let atual: MateriaRascunho | null = null
  let soltas = 0
  for (const bruta of texto.replace(/\r/g, '').split('\n')) {
    if (!bruta.trim()) continue
    const t = bruta.trim()
    if (t.startsWith('##')) {
      bloco = t.replace(/^#+\s*/, '').trim()
      continue
    }
    if (t.startsWith('#')) {
      const nome = t.replace(/^#+\s*/, '').trim()
      const antes = anteriores.find((m) => semAcento(m.nome) === semAcento(nome))
      atual = { nome, bloco, itens: [], questoes: antes?.questoes ?? null, peso: antes?.peso ?? (/espec[íi]fic/i.test(bloco) ? 2 : 1) }
      if (antes?.vinculo !== undefined) atual.vinculo = antes.vinculo
      materias.push(atual)
      continue
    }
    if (!atual) {
      soltas++
      continue
    }
    const recuo = bruta.match(/^[\t ]*/)![0].replace(/\t/g, '  ').length
    const r = t.match(/\s*\[([0-5])\]\s*$/)
    const textoItem = (r ? t.slice(0, r.index) : t).replace(/^[-•*]\s+/, '').trim()
    const antes = anteriores.find((m) => semAcento(m.nome) === semAcento(atual!.nome))?.itens.find((i) => i.texto === textoItem)
    atual.itens.push({ texto: textoItem, nivel: 1 + Math.floor(recuo / 2), relev: r ? Number(r[1]) : null, incid: antes?.incid ?? 0 })
  }
  return { materias, soltas }
}

// ---------------------------------------------------------------- quadro de provas

/**
 * Procura no texto do edital o quadro de provas: uma linha com o nome da matéria
 * (ou do bloco) seguida de números. O 1º número é o de questões; um 2º de 1 a 5, o peso.
 */
export function sugerirQuadro(texto: string, materias: MateriaRascunho[]): Map<string, { questoes: number; peso: number | null }> {
  const linhas = texto.split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
  const out = new Map<string, { questoes: number; peso: number | null }>()
  const nomes = [...materias.map((m) => m.nome), ...new Set(materias.map((m) => m.bloco).filter(Boolean))]
  for (const nome of nomes) {
    const alvo = semAcento(nome)
    for (const l of linhas) {
      const s = semAcento(l)
      const i = s.indexOf(alvo)
      if (i < 0) continue
      const depois = s.slice(i + alvo.length)
      // Número de quadro, não de item: "Língua Portuguesa: 3 Domínio da ortografia" não conta.
      const m = depois.match(/^\s*[:\-–]?\s*(\d{1,3})(?:\s+quest[õo]es)?(?:\s+(\d(?:[.,]\d)?))?\b(?![.,]\d)(?!\s*[a-z])/)
      if (!m) continue
      const q = Number(m[1])
      if (q < 1 || q > 150) continue
      const peso = m[2] ? Number(m[2].replace(',', '.')) : null
      out.set(semAcento(nome), { questoes: q, peso: peso && peso <= 5 ? peso : null })
      break
    }
  }
  return out
}

/** Aplica o quadro sugerido: matéria com número próprio; senão, reparte o número do bloco. */
export function aplicarQuadro(materias: MateriaRascunho[], quadro: Map<string, { questoes: number; peso: number | null }>): MateriaRascunho[] {
  let out = materias.map((m) => {
    const q = quadro.get(semAcento(m.nome))
    return q ? { ...m, questoes: q.questoes, peso: q.peso ?? m.peso } : m
  })
  for (const bloco of new Set(out.map((m) => m.bloco).filter(Boolean))) {
    const q = quadro.get(semAcento(bloco))
    if (!q) continue
    const doBloco = out.filter((m) => m.bloco === bloco && m.questoes === null).map((m) => m.nome)
    if (doBloco.length) out = repartir(out, doBloco, q.questoes, q.peso ?? undefined)
  }
  return out
}

export { repartirInteiro } from './divisaoDoBloco'

/** Peso relativo de cada matéria pela incidência (questões contadas) ou pela relevância; sem nenhuma das duas, partes iguais (nunca o nº de itens do edital). */
export function forcaDaMateria(m: MateriaRascunho): { valor: number; fonte: 'incidencia' | 'relevancia' | 'igual' } {
  const incid = m.itens.reduce((s, i) => s + i.incid, 0)
  if (incid > 0) return { valor: incid, fonte: 'incidencia' }
  const relev = m.itens.reduce((s, i) => s + (i.relev ?? 0), 0)
  if (m.itens.some((i) => i.relev !== null) && relev > 0) return { valor: relev, fonte: 'relevancia' }
  return { valor: 1, fonte: 'igual' }
}

/**
 * Reparte N questões de um bloco ("Conhecimentos Específicos: 40") entre as matérias
 * escolhidas, na proporção da incidência delas (ou em partes iguais, sem incidência: o nº de itens do edital não vira questão).
 * Usa o maior resto, para a soma dar exatamente N.
 */
export function repartir(materias: MateriaRascunho[], nomes: string[], total: number, peso?: number): MateriaRascunho[] {
  const alvo = materias.filter((m) => nomes.includes(m.nome))
  const comIncid = alvo.some((m) => forcaDaMateria(m).fonte === 'incidencia')
  const forca = (m: MateriaRascunho) => {
    const f = forcaDaMateria(m)
    return comIncid ? (f.fonte === 'incidencia' ? f.valor : 0) : f.valor
  }
  const soma = alvo.reduce((s, m) => s + forca(m), 0)
  if (!soma) return materias
  const brutos = alvo.map((m) => (total * forca(m)) / soma)
  const inteiros = brutos.map(Math.floor)
  let falta = total - inteiros.reduce((s, v) => s + v, 0)
  const ordem = brutos.map((b, k) => ({ k, resto: b - Math.floor(b) })).sort((a, b) => b.resto - a.resto)
  for (const { k } of ordem) {
    if (falta <= 0) break
    inteiros[k]++
    falta--
  }
  const porNome = new Map(alvo.map((m, k) => [m.nome, inteiros[k]]))
  return materias.map((m) => (porNome.has(m.nome) ? { ...m, questoes: porNome.get(m.nome)!, peso: peso ?? m.peso } : m))
}

// ---------------------------------------------------------------- incidência

export interface Contagem {
  materia: string // '' quando não veio agrupada
  texto: string
  questoes: number
}

/** Converte a árvore exportada do Tec (Markdown colado) em "Assunto (n)" por "# Matéria", só com as folhas (o pai soma os filhos). Texto que não é árvore volta igual. */
export function arvoreTecParaContagens(texto: string): string {
  const a = lerArvore(texto)
  if (!a.temHierarquia || !a.nos.some((n) => n.contagem !== null)) return texto
  const porId = new Map(a.nos.map((n) => [n.id, n]))
  const linhas: string[] = []
  const descer = (id: string) => {
    const n = porId.get(id)
    if (!n) return
    if (n.filhos.length === 0) {
      if (n.contagem) linhas.push(`${n.nome} (${n.contagem})`)
      return
    }
    n.filhos.forEach(descer)
  }
  for (const id of a.raizes) {
    const raiz = porId.get(id)
    if (!raiz) continue
    linhas.push(`# ${raiz.nome}`)
    if (raiz.filhos.length === 0 && raiz.contagem) linhas.push(`${raiz.nome} (${raiz.contagem})`)
    else raiz.filhos.forEach(descer)
  }
  return linhas.length ? linhas.join('\n') : texto
}

/**
 * Lê contagens coladas: árvore do Tec ("Crase (35)", "Crase\t35", "Crase – 35 questões"),
 * agrupadas ou não por "# Matéria"; ou a resposta da IA ("1.3: 4").
 */
export function lerContagens(texto: string): { porCodigo: Map<string, number>; porTexto: Contagem[] } {
  const porCodigo = new Map<string, number>()
  const porTexto: Contagem[] = []
  let materia = ''
  for (const bruta of texto.replace(/\r/g, '').split('\n')) {
    // a IA costuma devolver listas com marcador, negrito, crases ou tabela: tudo isso sai antes de ler a linha
    const t = bruta.replace(/\*\*|__|`/g, '').replace(/^[\s>*•\-–—]+(?=[\[\d\p{L}])/u, '').replace(/^\|\s*/, '').replace(/\s*\|\s*$/, '').trim()
    if (!t) continue
    if (t.startsWith('#')) {
      materia = t.replace(/^#+\s*/, '').trim()
      continue
    }
    const cod = t.match(/^\[?(\d{1,3}\.\d{1,3})\]?\s*(?:[:;=\-–>→|]+|\()\s*(\d{1,5})\b/)
    if (cod) {
      porCodigo.set(cod[1], (porCodigo.get(cod[1]) ?? 0) + Number(cod[2]))
      continue
    }
    const m =
      t.match(/^(.+?)\s*\((\d{1,6})\)\s*$/) ??
      t.match(/^(.+?)\t+(\d{1,6})\s*$/) ??
      t.match(/^(.+?)\s+[-–—|]\s*(\d{1,6})(?:\s+quest[õo]es)?\s*$/i) ??
      t.match(/^(.+?\D)\s+(\d{1,6})\s+quest[õo]es\s*$/i)
    if (m && m[1].trim().length > 1) porTexto.push({ materia, texto: m[1].replace(/^[-•*\d.\s]+(?=\p{L})/u, '').trim(), questoes: Number(m[2]) })
  }
  return { porCodigo, porTexto }
}

const PARADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'as', 'os', 'na', 'no', 'nas', 'nos', 'para', 'com', 'por', 'sua', 'seu', 'suas', 'seus', 'ao', 'aos', 'lei', 'art', 'arts', 'n', 'no.', 'sobre', 'entre'])
const raizes = (s: string) =>
  new Set(
    semAcento(s)
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(' ')
      .filter((w) => w.length > 2 && !PARADAS.has(w))
      .map((w) => (/^\d+$/.test(w) ? w : w.slice(0, 6))),
  )

/** Parecença entre dois textos (0 a 1): quanto das palavras do menor está no maior. */
export function parecenca(a: string, b: string): number {
  const ra = raizes(a)
  const rb = raizes(b)
  if (!ra.size || !rb.size) return 0
  let comum = 0
  for (const w of ra) if (rb.has(w)) comum++
  return comum / Math.min(ra.size, rb.size) - Math.abs(ra.size - rb.size) * 0.01
}

export const codigoDoItem = (mi: number, ii: number) => `${mi + 1}.${ii + 1}`

/**
 * Soma as contagens nos itens. Por código ("1.3") vai direto; por texto, procura o item
 * mais parecido (na matéria indicada, se houver). Devolve o que não achou lugar.
 */
export function aplicarContagens(materias: MateriaRascunho[], c: ReturnType<typeof lerContagens>, somar: boolean): { materias: MateriaRascunho[]; ligadas: number; soltas: Contagem[] } {
  const out = materias.map((m) => ({ ...m, itens: m.itens.map((i) => ({ ...i, incid: somar ? i.incid : 0 })) }))
  let ligadas = 0
  for (const [cod, q] of c.porCodigo) {
    const [mi, ii] = cod.split('.').map((x) => Number(x) - 1)
    const item = out[mi]?.itens[ii]
    if (item) {
      item.incid += q
      ligadas++
    }
  }
  const soltas: Contagem[] = []
  for (const ct of c.porTexto) {
    const candidatas = ct.materia ? out.filter((m) => parecenca(m.nome, ct.materia) >= 0.5) : out
    let melhor: { item: ItemRascunho; nota: number } | null = null
    for (const m of candidatas.length ? candidatas : out)
      for (const it of m.itens) {
        const nota = parecenca(ct.texto, it.texto)
        if (!melhor || nota > melhor.nota) melhor = { item: it, nota }
      }
    if (melhor && melhor.nota >= 0.34) {
      melhor.item.incid += ct.questoes
      ligadas++
    } else soltas.push(ct)
  }
  return { materias: out, ligadas, soltas }
}

/** % de cada item dentro da matéria: pela incidência, ou pela relevância quando não há contagem. */
export function pctDosItens(m: MateriaRascunho | { itens: Pick<ItemRascunho, 'incid' | 'relev'>[] }): number[] {
  const incid = m.itens.reduce((s, i) => s + i.incid, 0)
  if (incid > 0) return m.itens.map((i) => i.incid / incid)
  const relev = m.itens.reduce((s, i) => s + (i.relev ?? 0), 0)
  if (relev > 0) return m.itens.map((i) => (i.relev ?? 0) / relev)
  return m.itens.map(() => 0)
}

export type Faixa = 'núcleo' | 'cauda' | 'fora' | null

/** Núcleo (≥ 3% da matéria ou relevância ≥ 3), cauda (abaixo disso) ou fora (0 / sem questões). */
export function faixaDoItem(pct: number, temDado: boolean, relev: number | null, incid: number, porIncid: boolean): Faixa {
  if (!temDado) return null
  if (porIncid) return incid <= 0 ? 'fora' : pct >= CORTE_NUCLEO ? 'núcleo' : 'cauda'
  if (relev === null) return null
  return relev === 0 ? 'fora' : relev >= 3 ? 'núcleo' : 'cauda'
}

export function faixas(m: MateriaRascunho): Faixa[] {
  const pct = pctDosItens(m)
  const porIncid = m.itens.some((i) => i.incid > 0)
  const temDado = porIncid || m.itens.some((i) => i.relev !== null)
  return m.itens.map((i, k) => faixaDoItem(pct[k], temDado, i.relev, i.incid, porIncid))
}

// ---------------------------------------------------------------- prompt para IA

export type { TipoPrompt } from './promptIA'

/** Prompt para colar numa IA (ChatGPT, Claude, Gemini) junto com as provas ou a árvore do Tec. */
export function promptParaIA(materias: MateriaRascunho[], tipo: TipoPrompt, banca: string): string {
  return montarPrompt(listaParaIA(materias), tipo, banca)
}

/** Itens com código, agrupados por matéria (é o que vai para a IA). */
export function listaParaIA(materias: MateriaRascunho[]): ItemIA[] {
  return materias.flatMap((m, mi) => m.itens.map((i, ii) => ({ codigo: codigoDoItem(mi, ii), materia: m.nome, texto: i.texto })))
}

// ---------------------------------------------------------------- gravar

/**
 * Matéria do app que corresponde a um nome do edital: a de nome igual, senão a mais
 * parecida ("Língua Portuguesa" → "Português", "Redes de Computadores" → "Redes"). '' = nenhuma.
 */
/** Palavras que quase todo nome de matéria tem e não dizem qual é ("Direito do Trabalho" não é "Direitos Humanos"). */
const GENERICAS_DE_MATERIA = new Set(['direito', 'direitos', 'nocoes', 'conhecim', 'lingua', 'gerais', 'basicos', 'basicas'])
/** Raízes mais longas que as de parecenca: "Informática" não é "Informação". */
const raizesDeNome = (s: string) =>
  new Set(
    semAcento(s)
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(' ')
      .filter((w) => w.length > 2 && !PARADAS.has(w))
      .map((w) => w.slice(0, 8))
      .filter((w) => !GENERICAS_DE_MATERIA.has(w)),
  )
/** Parecença entre nomes de matéria, sem as palavras genéricas ("Direito do Trabalho" não é "Direitos Humanos"). */
function parecencaDeNome(a: string, b: string): number {
  const ra = raizesDeNome(a)
  const rb = raizesDeNome(b)
  if (!ra.size || !rb.size) return 0
  let comum = 0
  for (const w of ra) if (rb.has(w)) comum++
  return comum / Math.min(ra.size, rb.size) - Math.abs(ra.size - rb.size) * 0.01
}

export function sugerirVinculo(materias: Pick<Materia, 'id' | 'nome'>[], nome: string, usadas: Set<string> = new Set()): string {
  const igual = materias.find((m) => semAcento(m.nome) === semAcento(nome))
  if (igual) return igual.id
  let melhor: { id: string; nota: number } | null = null
  for (const m of materias) {
    if (usadas.has(m.id)) continue
    const nota = parecencaDeNome(m.nome, nome)
    if (nota >= 0.6 && (!melhor || nota > melhor.nota)) melhor = { id: m.id, nota }
  }
  return melhor?.id ?? ''
}

/** Vínculo em uso para cada matéria do rascunho (o escolhido ou o sugerido), sem repetir matéria do app. */
export function vinculos(materias: Pick<Materia, 'id' | 'nome'>[], rascunho: MateriaRascunho[]): string[] {
  const usadas = new Set(rascunho.map((m) => m.vinculo).filter((v): v is string => !!v))
  return rascunho.map((m) => {
    if (m.vinculo !== undefined) return m.vinculo
    const v = sugerirVinculo(materias, m.nome, usadas)
    if (v) usadas.add(v)
    return v
  })
}

export interface OpcoesAplicar {
  /** Data de referência dos cálculos desta aplicação (vem do app; o domínio não lê o relógio). */
  hoje: string
  /** substituir: troca o edital; acrescentar: outro concurso (itens iguais viram "Ambos"); atualizar: o mesmo edital revisto (mantém o status dos itens). */
  modo: 'substituir' | 'acrescentar' | 'atualizar'
  novasNoGiro: boolean
  /** Ao trocar o edital: matérias do giro que não estão no edital novo saem do giro. */
  tirarForaDoEdital?: boolean
  /**
   * Retificação ou nova versão do mesmo edital (com modo 'atualizar'): só mexe no que o texto novo traz.
   * Mantém incidência, parte e relevância dos itens (as provas continuam as de antes), só troca quadro de provas
   * que o texto informa, não tira os itens de matérias que o texto nem cita, e nunca reaproveita o número de
   * um item que saiu. O item de texto alterado mas parecido continua o mesmo item (status e equivalência ficam).
   */
  retificacao?: boolean
  /** Com `retificacao`: o texto traz o edital INTEIRO, então matéria que ele não cita sai do edital (o histórico fica). */
  inteiro?: boolean
  /**
   * Com `retificacao`: até onde o texto vale. 'pontual' = só os itens citados (nada sai sem ser pedido); 'materia' = a lista de
   * cada matéria citada é a completa da matéria; 'completo' = o edital inteiro. Ausente: `inteiro` ? 'completo' : 'materia'.
   */
  escopo?: EscopoRetificacao
  /** Retificação de UM concurso do plano que tem vários: só mexe nos itens dele (os comuns e os só dele); item novo vira "Só <concurso>". */
  concursoAlvo?: string
  /** Com `retificacao`: nº dos itens que saem do edital. Ausente: vale a regra do `escopo` (como antes). */
  remover?: number[]
  /** Itens comuns que saem de um concurso mas continuam valendo em outro: nº → novo valor de `edital` ("Só TRT 4"). */
  rebaixar?: Record<number, string>
}

export type EscopoRetificacao = 'pontual' | 'materia' | 'completo'

/** O escopo da retificação: o pedido, ou o que `inteiro` quer dizer. */
export const escopoDe = (o: { escopo?: EscopoRetificacao; inteiro?: boolean }): EscopoRetificacao => o.escopo ?? (o.inteiro ? 'completo' : 'materia')

/** O item vale para o concurso (comum ou só dele)? Sem concurso, vale sempre. */
export const itemDoConcurso = (i: Pick<ItemEdital, 'edital'>, concurso: string | undefined): boolean => {
  if (!concurso) return true
  const c = concursoDoItem(i)
  return c === null || c === concurso
}

const normItem = (s: string) => semAcento(s).replace(/\s+/g, ' ').trim()

/**
 * Casa cada texto novo com um item que o edital já tem na matéria: primeiro o texto igual, depois o mais
 * parecido (parecença de 75% ou mais). Cada item antigo casa uma vez só. null = item novo.
 */
export function casarItens(antigos: ItemEdital[], textos: string[]): (ItemEdital | null)[] {
  const usados = new Set<number>()
  const saida: (ItemEdital | null)[] = textos.map(() => null)
  textos.forEach((t, k) => {
    const igual = antigos.find((b) => !usados.has(b.n) && normItem(b.item) === normItem(t))
    if (igual) {
      usados.add(igual.n)
      saida[k] = igual
    }
  })
  const candidatos: { k: number; b: ItemEdital; nota: number }[] = []
  textos.forEach((t, k) => {
    if (saida[k]) return
    for (const b of antigos) if (!usados.has(b.n)) candidatos.push({ k, b, nota: parecenca(b.item, t) })
  })
  candidatos.sort((a, b) => b.nota - a.nota)
  for (const c of candidatos) {
    if (c.nota < 0.75 || saida[c.k] || usados.has(c.b.n)) continue
    usados.add(c.b.n)
    saida[c.k] = c.b
  }
  return saida
}

/** Estado novo com o rascunho aplicado: matérias (questões, peso, cauda), itens com incidência e a prova. */
export function aplicarRascunho(e: EstadoApp, r: Rascunho, o: OpcoesAplicar): EstadoApp {
  const materias: Materia[] = e.materias.map((m) => ({ ...m }))
  const ordem = [...e.giro.ordem]
  const concurso = r.concurso.trim()
  const substituir = o.modo === 'substituir'
  const atualizar = o.modo === 'atualizar'
  const base: ItemEdital[] = substituir ? [] : e.editalItens.map((i) => ({ ...i }))
  let n = base.reduce((max, i) => Math.max(max, i.n), o.retificacao ? (e.central?.ultimoN ?? 0) : 0)
  const novos: ItemEdital[] = []
  const vistos = new Set<number>()
  // as provas anteriores: o estado de antes (só ao acrescentar) e o item do edital de cada contagem do rascunho
  const baseProvas = o.modo === 'acrescentar' ? provasDoEstado(e) : []
  const numeroDaChave = new Map<string, number>()
  const ligados: { alvo: ItemEdital; mi: number; chave: string; incid: number }[] = []

  const vinc = vinculos(e.materias, r.materias)
  const tocadas = new Set<string>()
  for (const [mi, mr] of r.materias.entries()) {
    if (!mr.itens.length) continue
    let m = vinc[mi] ? materias.find((x) => x.id === vinc[mi]) : undefined
    if (!m) m = materiaPeloNome(materias, mr.nome) // nome igual: a mesma matéria, mesmo pedindo "nova"
    if (!m) {
      m = materiaNova(idDoNome(mr.nome, materias.map((x) => x.id)), mr.nome.trim(), o.novasNoGiro, mr.itens.length)
      materias.push(m)
      if (o.novasNoGiro) ordem.push(m.id)
    }
    tocadas.add(m.id)
    m.itensEdital = mr.itens.length
    if ((!o.retificacao || mr.questoes !== null) && !o.concursoAlvo) {
      m.pesoBloco = mr.peso
      m.questoesProva = mr.questoes
      m.questoesOrigem = mr.questoes === null ? undefined : mr.origemQuestoes === 'digitado' ? 'digitado' : mr.origemQuestoes === 'edital' ? 'edital' : mr.origemQuestoes ? 'estimado' : undefined
    }
    // núcleo e cauda ficam abertos; só a caixa "Matéria de caderno único" desliga a cauda

    const pct = pctDosItens(mr)
    const casados = atualizar ? casarItens(base.filter((b) => b.materiaId === m!.id && !vistos.has(b.n) && itemDoConcurso(b, o.concursoAlvo)), mr.itens.map((i) => i.texto)) : []
    for (const [k, it] of mr.itens.entries()) {
      const extra: Partial<ItemEdital> = o.retificacao ? { nivel: it.nivel, ...(it.relev !== null ? { relev: it.relev } : {}) } : { nivel: it.nivel, relev: it.relev, incid: it.incid, pct: pct[k] || 0 }
      const chave = chaveItem(mr.nome, it.texto)
      const ligar = (alvo: ItemEdital) => {
        if (!numeroDaChave.has(chave)) numeroDaChave.set(chave, alvo.n)
        ligados.push({ alvo, mi, chave, incid: it.incid })
      }
      if (atualizar) {
        const igual = o.retificacao ? casados[k] : base.find((b) => !vistos.has(b.n) && b.materiaId === m!.id && b.item === it.texto)
        if (igual) {
          vistos.add(igual.n)
          Object.assign(igual, extra, { bloco: mr.bloco || igual.bloco }, o.retificacao ? { item: it.texto } : {})
          ligar(igual)
          continue
        }
      } else if (!substituir) {
        const igual = base.find((b) => b.materiaId === m!.id && parecenca(b.item, it.texto) >= 0.75)
        if (igual) {
          if (igual.edital && !/^ambos$/i.test(igual.edital)) igual.edital = 'Ambos'
          Object.assign(igual, extra)
          ligar(igual)
          continue
        }
      }
      if (atualizar && o.retificacao && o.concursoAlvo) {
        const deOutro = base.find((b) => b.materiaId === m!.id && !vistos.has(b.n) && !itemDoConcurso(b, o.concursoAlvo) && parecenca(b.item, it.texto) >= 0.75)
        if (deOutro) {
          vistos.add(deOutro.n)
          deOutro.edital = 'Ambos'
          Object.assign(deOutro, extra)
          ligar(deOutro)
          continue
        }
      }
      const edital = atualizar && o.retificacao && o.concursoAlvo ? `Só ${o.concursoAlvo}` : substituir || atualizar || !concurso ? '' : `Só ${concurso}`
      const novo: ItemEdital = { n: ++n, bloco: mr.bloco, materiaId: m.id, item: it.texto, edital, ...(extra as Pick<ItemEdital, 'nivel' | 'relev' | 'incid' | 'pct'>) }
      novos.push(novo)
      ligar(novo)
    }
  }

  // Ao atualizar, item que saiu da árvore sai do edital (o status dele fica guardado, sem efeito).
  const escopo = escopoDe(o)
  const base2 = base.map((b) => (o.rebaixar?.[b.n] !== undefined ? { ...b, edital: o.rebaixar[b.n] } : b))
  const sai = new Set(o.remover ?? [])
  const mantem = (b: ItemEdital) => {
    if (!atualizar) return true
    if (o.retificacao && o.remover) return !sai.has(b.n)
    if (vistos.has(b.n)) return true
    if (o.concursoAlvo && !itemDoConcurso(b, o.concursoAlvo)) return true
    if (o.retificacao && escopo === 'pontual') return true
    return !!o.retificacao && escopo !== 'completo' && !tocadas.has(b.materiaId)
  }
  const itensFinais = [...base2.filter(mantem), ...novos]
  const temItens = new Set(itensFinais.map((i) => i.materiaId))

  let ordemFinal = ordem
  if ((substituir || (o.retificacao && escopo === 'completo')) && o.tirarForaDoEdital) {
    for (const m of materias) if (!tocadas.has(m.id) && !temItens.has(m.id) && m.entraNoGiro) m.entraNoGiro = false
    ordemFinal = ordem.filter((id) => tocadas.has(id) || temItens.has(id))
  }
  // Retificação: a quantidade de itens de cada matéria é a do edital que ficou (e não só a do texto, que pode ser parcial).
  if (o.retificacao) for (const m of materias) if (temItens.has(m.id)) m.itensEdital = itensFinais.filter((i) => i.materiaId === m.id).length

  let provas = e.provas
  const existe = concurso ? provas.find((p) => semAcento(p.nome) === semAcento(concurso)) : undefined
  // sem data, o concurso entra como pré-edital (só se ainda não tem prova com esse nome)
  if (concurso && (r.data || !existe)) {
    const id = idDoNome(concurso, provas.map((p) => p.id))
    const prova = { id: existe?.id ?? id, nome: concurso, banca: r.banca.trim(), data: r.data }
    provas = ordenarProvas([...provas.filter((p) => p.id !== prova.id), prova])
  }

  let notaSimulada = e.notaSimulada
  if (r.regras && regrasEntram(e, r, o.modo) && !o.concursoAlvo) {
    const atual = regrasDe(e)
    notaSimulada = { ...atual, ...r.regras, blocos: { ...(substituir ? {} : atual.blocos), ...r.regras.blocos } }
  }

  // provas anteriores: cada contagem fica na prova de onde veio e a incidência dos itens é derivada
  // delas pelo critério do plano (sem filtro nem peso, dá a soma de sempre).
  // (Retificação: as provas continuam as de antes, guardadas pelo número do item; quem recalcula é o chamador.)
  const provasAnt = o.retificacao ? (e.provasAnteriores ?? []) : provasDoRascunho(r, baseProvas, ligados, numeroDaChave)
  if (!o.retificacao) aplicarIncidenciaDerivada(ligados, provasAnt, criterioEfetivo(e.criterioProvas, provasAnt, r.banca.trim() || provasBancaDe(e), o.hoje).criterio, o.hoje)

  // religar: o histórico trazido de outro plano encontra as matérias novas pelo nome.
  return religar({
    ...e,
    provasAnteriores: provasAnt.length || e.provasAnteriores ? provasAnt : undefined,
    central: o.retificacao ? { ...(e.central ?? { v: 1 as const, eventos: [], versoes: [] }), ultimoN: Math.max(n, e.central?.ultimoN ?? 0) } : e.central,
    notaSimulada,
    parametros: (substituir || atualizar) && concurso && !o.concursoAlvo ? { ...e.parametros, concurso } : e.parametros,
    provas,
    materias,
    giro: { ...e.giro, ordem: ordemFinal },
    editalItens: itensFinais,
    edital: substituir ? {} : e.edital,
  })
}

// ---------------------------------------------------------------- provas anteriores no plano

/** Banca do concurso-alvo do plano (a da prova que leva o nome dele). */
export function provasBancaDe(e: Pick<EstadoApp, 'provas' | 'parametros'>): string {
  return e.provas.find((p) => semAcento(p.nome) === semAcento(e.parametros.concurso))?.banca ?? ''
}

/** As provas anteriores do plano. Sem elas guardadas, as contagens já somadas viram uma só, "sem dados da prova". */
export function provasDoEstado(e: Pick<EstadoApp, 'provasAnteriores' | 'editalItens'>): ProvaAnterior[] {
  if (e.provasAnteriores) return e.provasAnteriores
  const contagens: Record<number, number> = {}
  for (const i of e.editalItens) if ((i.incid ?? 0) > 0) contagens[i.n] = i.incid ?? 0
  if (!Object.keys(contagens).length) return []
  return [
    {
      id: SEM_DADOS_ID,
      concurso: '',
      orgao: '',
      cargo: '',
      banca: '',
      data: '',
      total: null,
      anuladas: 0,
      fonte: 'Contagens somadas antes de existir a ficha da prova',
      semDados: true,
      contagens,
    },
  ]
}

const idLivre = (lista: { id: string }[], preferido: string) => {
  let id = preferido || 'prova'
  for (let k = 2; lista.some((p) => p.id === id); k++) id = `${preferido || 'prova'}-${k}`
  return id
}

function juntarSemDados(lista: ProvaAnterior[], p: ProvaAnterior) {
  const alvo = lista.find((x) => x.semDados)
  if (!alvo) {
    lista.push({ ...p, id: idLivre(lista, SEM_DADOS_ID), semDados: true })
    return
  }
  for (const [n, q] of Object.entries(p.contagens)) alvo.contagens[Number(n)] = (alvo.contagens[Number(n)] ?? 0) + q
}

/** Provas do plano depois de aplicar o rascunho: as de antes (ao acrescentar), as do rascunho e o que sobrou sem prova. */
function provasDoRascunho(r: Rascunho, base: ProvaAnterior[], ligados: { alvo: ItemEdital; chave: string; incid: number }[], numeroDaChave: Map<string, number>): ProvaAnterior[] {
  const out: ProvaAnterior[] = base.map((p) => ({ ...p, contagens: { ...p.contagens } }))
  const restante = new Map<string, number>()
  for (const p of r.provas ?? []) {
    const contagens: Record<number, number> = {}
    for (const [chave, q] of Object.entries(p.contagens)) {
      restante.set(chave, (restante.get(chave) ?? 0) + q)
      const n = numeroDaChave.get(chave)
      if (n !== undefined && q > 0) contagens[n] = (contagens[n] ?? 0) + q
    }
    if (!Object.keys(contagens).length) continue
    const { contagens: _c, ...ficha } = p
    const ap: ProvaAnterior = { ...ficha, contagens }
    if (p.semDados) juntarSemDados(out, ap)
    else if (!provaRepetida(ap, out)) out.push({ ...ap, id: idLivre(out, ap.id) })
  }
  // o que o rascunho tem a mais do que as provas dele explicam (IA que só deu o total por item, item editado)
  const sobra: Record<number, number> = {}
  for (const l of ligados) {
    const usar = Math.min(l.incid, restante.get(l.chave) ?? 0)
    restante.set(l.chave, (restante.get(l.chave) ?? 0) - usar)
    if (l.incid - usar > 0.005) sobra[l.alvo.n] = (sobra[l.alvo.n] ?? 0) + (l.incid - usar)
  }
  if (Object.keys(sobra).length) {
    juntarSemDados(out, { id: SEM_DADOS_ID, concurso: '', orgao: '', cargo: '', banca: '', data: '', total: null, anuladas: 0, fonte: 'Contagens sem dados da prova', semDados: true, contagens: sobra })
  }
  return out
}

/**
 * A incidência de cada item passa a ser a derivada das provas pelo critério do plano (com o critério
 * padrão é a soma das contagens). Se o critério deixasse todos os itens sem contagem, mantém as contagens.
 */
function aplicarIncidenciaDerivada(ligados: { alvo: ItemEdital; mi: number; incid: number }[], provas: ProvaAnterior[], criterio: CriterioProvas, hoje: string) {
  if (!provas.length) return
  const inc = incidenciaPrevista(provas, criterio, hoje)
  const valor = (l: { alvo: ItemEdital }) => inc.porItem.get(l.alvo.n) ?? 0
  const antes = ligados.reduce((t, l) => t + l.incid, 0)
  const depois = ligados.reduce((t, l) => t + valor(l), 0)
  if (antes > 0 && depois === 0) return
  const porMateria = new Map<number, typeof ligados>()
  for (const l of ligados) porMateria.set(l.mi, [...(porMateria.get(l.mi) ?? []), l])
  for (const grupo of porMateria.values()) {
    if (!grupo.some((l) => Math.abs(valor(l) - l.incid) > 1e-9)) continue
    const soma = grupo.reduce((t, l) => t + valor(l), 0)
    for (const l of grupo) {
      l.alvo.incid = valor(l)
      if (soma > 0) l.alvo.pct = valor(l) / soma
    }
  }
}

/**
 * Grava no plano o critério das provas (filtros e pesos) e recalcula a incidência dos itens a partir
 * das provas guardadas. Só é chamado quando a pessoa pede; mudar o filtro na tela não passa por aqui.
 * Política explícita: se o critério deixasse o plano sem nenhuma contagem (filtro sem amostra), NÃO é salvo e o estado volta como estava, com o
 * critério anterior valendo; nada da foto antiga é reaproveitado porque a leitura (`comIncidenciaVigente`) sempre calcula das provas na data de hoje.
 */
export function aplicarCriterioDasProvas(e: EstadoApp, criterio: CriterioProvas, hoje: string): EstadoApp {
  const provas = provasDoEstado(e)
  const inc = incidenciaPrevista(provas, criterio, hoje, { novos: itensNovos(e), itensDaMateria: materiaDosItens(e), emprestimos: emprestimosValidos(e) })
  if (!inc.porItem.size && provas.length) return e
  const soma = new Map<string, number>()
  for (const i of e.editalItens) soma.set(i.materiaId, (soma.get(i.materiaId) ?? 0) + (inc.porItem.get(i.n) ?? 0))
  const editalItens = e.editalItens.map((i) => {
    const v = inc.porItem.get(i.n) ?? 0
    if (v === 0 && i.incid === undefined) return i
    const total = soma.get(i.materiaId) ?? 0
    return { ...i, incid: v, pct: total > 0 ? v / total : i.pct }
  })
  return { ...e, provasAnteriores: provas, criterioProvas: criterio, editalItens }
}

const novoIdDeProva = (existentes: { id: string }[]) => {
  let k = existentes.length + 1
  while (existentes.some((p) => p.id === `prova-${k}`)) k++
  return `prova-${k}`
}

export interface ResultadoSomaProva {
  rascunho: Rascunho
  ligadas: number
  soltas: Contagem[]
  questoes: number
  /** Nome da prova já somada com a mesma identificação: nada foi somado. */
  repetida?: string
}

/** Soma uma prova ao rascunho: as contagens vão para os itens e ficam guardadas na prova, com a ficha. */
export function somarProvaNoRascunho(r: Rascunho, ficha: FichaProva, contagensTexto: string, jaNoPlano: ProvaAnterior[]): ResultadoSomaProva {
  const sufixo = (p: { concurso: string; cargo: string; banca: string; data: string }) => [p.concurso, p.cargo, p.banca, p.data].filter(Boolean).join(' · ')
  const repetida = provaRepetida(ficha, [...jaNoPlano, ...(r.provas ?? [])])
  if (repetida) return { rascunho: r, ligadas: 0, soltas: [], questoes: 0, repetida: sufixo(repetida) }
  const c = lerContagens(contagensTexto)
  const res = aplicarContagens(r.materias, c, true)
  const contagens: Record<string, number> = {}
  let questoes = 0
  r.materias.forEach((m, mi) =>
    m.itens.forEach((it, ii) => {
      const delta = res.materias[mi].itens[ii].incid - it.incid
      if (delta > 0) {
        const chave = chaveItem(m.nome, it.texto)
        contagens[chave] = (contagens[chave] ?? 0) + delta
        questoes += delta
      }
    }),
  )
  if (!questoes) return { rascunho: r, ligadas: res.ligadas, soltas: res.soltas, questoes: 0 }
  const provas = [...(r.provas ?? []), { ...ficha, id: novoIdDeProva(r.provas ?? []), contagens }]
  return { rascunho: { ...r, materias: res.materias, provas }, ligadas: res.ligadas, soltas: res.soltas, questoes }
}

/** Tira uma prova do rascunho e as questões dela dos itens. */
export function tirarProvaDoRascunho(r: Rascunho, id: string): Rascunho {
  const prova = (r.provas ?? []).find((p) => p.id === id)
  if (!prova) return r
  const materias = r.materias.map((m) => ({
    ...m,
    itens: m.itens.map((it) => ({ ...it, incid: Math.max(0, it.incid - (prova.contagens[chaveItem(m.nome, it.texto)] ?? 0)) })),
  }))
  return { ...r, materias, provas: (r.provas ?? []).filter((p) => p.id !== id) }
}

/** Tira todas as provas do rascunho de uma vez, com as questões delas nos itens. */
export function tirarTodasAsProvasDoRascunho(r: Rascunho): Rascunho {
  return (r.provas ?? []).reduce((acc, p) => tirarProvaDoRascunho(acc, p.id), r)
}

/** Devolve ao rascunho as provas retiradas (e as questões delas nos itens), sem tocar no que mudou depois. */
export function devolverProvasAoRascunho(r: Rascunho, retiradas: NonNullable<Rascunho['provas']>): Rascunho {
  const atuais = r.provas ?? []
  const volta = retiradas.filter((p) => !atuais.some((q) => q.id === p.id))
  if (!volta.length) return r
  const materias = r.materias.map((m) => ({
    ...m,
    itens: m.itens.map((it) => ({ ...it, incid: it.incid + volta.reduce((s, p) => s + (p.contagens[chaveItem(m.nome, it.texto)] ?? 0), 0) })),
  }))
  return { ...r, materias, provas: [...volta, ...atuais] }
}

/** Corrige a ficha de uma prova do rascunho (à mão). */
export function editarProvaDoRascunho(r: Rascunho, id: string, mudar: Partial<FichaProva>): Rascunho {
  return { ...r, provas: (r.provas ?? []).map((p) => (p.id === id ? { ...p, ...mudar, semDados: false } : p)) }
}

export function zerarContagensDoRascunho(r: Rascunho): Rascunho {
  return { ...r, materias: r.materias.map((m) => ({ ...m, itens: m.itens.map((i) => ({ ...i, incid: 0 })) })), provas: [] }
}

/**
 * Rascunho a partir do edital que já está no app (para refazer a incidência ou o quadro).
 * Com `bruta` (assistente), a incidência de cada item é a soma das provas sem peso nem filtro e as provas
 * vão junto; sem ela, é a incidência do plano, como as telas a usam.
 */
export function rascunhoDoEstado(e: EstadoApp, opcoes: { bruta?: boolean } = {}): Rascunho {
  const materias: MateriaRascunho[] = []
  const chaves = new Map<number, string>()
  const provasEstado = opcoes.bruta ? provasDoEstado(e) : []
  const bruta = new Map<number, number>()
  for (const p of provasEstado) for (const [n, q] of Object.entries(p.contagens)) bruta.set(Number(n), (bruta.get(Number(n)) ?? 0) + q)
  for (const m of e.materias) {
    const itens = e.editalItens.filter((i) => i.materiaId === m.id)
    if (!itens.length) continue
    for (const i of itens) chaves.set(i.n, chaveItem(m.nome, i.item))
    materias.push({
      nome: m.nome,
      bloco: itens[0].bloco ?? '',
      itens: itens.map((i) => ({ texto: i.item, nivel: i.nivel ?? 1, relev: i.relev ?? null, incid: opcoes.bruta ? (bruta.get(i.n) ?? 0) : (i.incid ?? 0) })),
      questoes: m.questoesProva,
      peso: m.pesoBloco,
    })
  }
  const prova = e.provas.find((p) => semAcento(p.nome) === semAcento(e.parametros.concurso))
  const r: Rascunho = { concurso: e.parametros.concurso, banca: prova?.banca ?? '', data: prova?.data ?? '', materias }
  if (opcoes.bruta && provasEstado.length) {
    r.provas = provasEstado.map((p) => {
      const contagens: Record<string, number> = {}
      for (const [n, q] of Object.entries(p.contagens)) {
        const chave = chaves.get(Number(n))
        if (chave) contagens[chave] = (contagens[chave] ?? 0) + q
      }
      const { contagens: _c, ...ficha } = p
      return { ...ficha, contagens }
    })
  }
  return r
}
