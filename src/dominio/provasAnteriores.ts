// Provas anteriores guardadas uma a uma (concurso, órgão, cargo, banca, data, total de questões e fonte)
// com as questões contadas em cada item do edital. A incidência de cada item (ItemEdital.incid) é
// DERIVADA delas pelo critério do plano (filtros + peso por recência e semelhança), de forma visível e
// sem inventar dado: prova sem ficha vale como "sem dados da prova", com peso neutro.
//
// Medidas que não se misturam:
//  - incidência observada: questões contadas nas provas (esta conta);
//  - previsão: a incidência repartida nas questões do quadro de provas (mapaPontos);
//  - peso do edital: questões × peso do quadro de provas;
//  - questões que você praticou: o Log (dominioAssunto).

/** Convenção do prompt de provas: anulada conta no assunto dela, uma vez só. */
export const VERSAO_PROMPT_PROVAS = 'prompt-provas-v3-restantes-nomeados'

export interface FichaProva {
  concurso: string
  orgao: string
  cargo: string
  banca: string
  /** AAAA-MM-DD, AAAA-MM, AAAA ou '' (sem data). */
  data: string
  /** Questões da prova objetiva; null = não informado. */
  total: number | null
  /** Questões anuladas: só informação, elas contam na incidência como as outras. */
  anuladas: number
  /**
   * As contagens por assunto incluem as questões anuladas? 'sim' / 'nao' = a pessoa (ou o contrato detalhado) conferiu;
   * ausente ou 'nao-sei' = não se sabe. Total publicado, anuladas e classificadas são números independentes.
   */
  anuladasNasContagens?: 'sim' | 'nao' | 'nao-sei'
  /** Versão do prompt/contrato que gerou as contagens (para saber com que convenção a prova entrou). */
  versaoPrompt?: string
  /** De onde vieram as contagens (IA, Tec, à mão…). */
  fonte: string
  /** Versão ou tipo do caderno (A, B, branco…). Cadernos da mesma aplicação repetem as questões. */
  caderno?: string
  /** Área, especialidade e escolaridade do cargo, quando a prova informa. */
  especialidade?: string
  escolaridade?: string
}

export interface ProvaAnterior extends FichaProva {
  id: string
  /** Contagens somadas antes de existir a ficha da prova: valem com peso neutro, sem inventar nada. */
  semDados?: boolean
  /** nº do item do edital → questões que a prova cobrou nele. */
  contagens: Record<number, number>
  /** false = a prova fica guardada mas não entra na incidência deste plano. Ausente = entra. */
  ativa?: boolean
  /** Quando entrou na Central (AAAA-MM-DD). */
  adicionadaEm?: string
  /** Impressão digital do conteúdo importado: o mesmo documento importado de novo é reconhecido por ela. */
  hash?: string
  /** O texto das contagens como foi importado (para reprocessar contra o edital atual). */
  bruto?: string
  /** nº do item → confiança da classificação (1 = código ou correção manual; menor = ligada pelo texto). */
  confianca?: Record<number, number>
  /** Quando o gabarito (anuladas) foi dado ou atualizado pela última vez (AAAA-MM-DD). */
  gabaritoEm?: string
  /** Contrato de entrada: agregado ("código: quantidade", sem rastro por questão) ou detalhado (uma linha por questão). Ausente = agregado. */
  contrato?: 'agregado' | 'detalhado-v1'
  /** Questões da prova que NÃO entraram em nenhum assunto, por motivo (só o que a importação soube dizer). */
  semClassificacao?: { ignoradas: number; foraEscopo: number; ambiguas: number }
  /** Questões que não entraram em nenhum item, COM o nome do assunto (linhas "SEM ITEM:" da resposta ou assuntos sem lugar ao aproveitar de outro plano). */
  naoMapeadas?: RestanteNomeado[]
  /** A pessoa aceitou que as questões sem nome desta prova ficam como “não identificadas” (some o lembrete). */
  semNomeAceito?: boolean
  /** Contrato detalhado: uma entrada por questão, com status, item primário, confiança, justificativa e fonte. */
  questoes?: QuestaoDetalhada[]
  /** Contrato detalhado: impressão digital do conjunto (número da questão → item). Cadernos com as mesmas questões repetem a impressão. */
  impressao?: string
  /** Como a prova entrou (foto do momento da importação): total original, anuladas, classificadas, sem classificação e a convenção declarada. */
  registroDeImportacao?: RegistroDeImportacao
  /** Contrato detalhado: quantas questões anuladas há em cada item (subconjunto das contagens quando a convenção é "incluídas"). */
  anuladasPorItem?: Record<number, number>
  /** Versões anteriores das contagens, guardadas quando a prova foi substituída por uma importação corrigida. Nunca é apagado. */
  versoesAnteriores?: VersaoAnteriorDaProva[]
}

/** Um assunto que a prova cobrou e que ainda não tem item do edital. `estado` ausente = pendente. */
export interface RestanteNomeado {
  materia: string
  assunto: string
  questoes: number
  /** Por que ficou de fora, segundo a IA (fora do edital, ambígua, item parecido…). */
  motivo?: string
  estado?: { tipo: 'ligada'; n: number } | { tipo: 'fora' } | { tipo: 'ignorada' }
}

export const ESQUEMA_DA_PROVA = 'prova-esquema-v2'

export interface RegistroDeImportacao {
  esquema: string
  em: string
  totalOriginal: number | null
  anuladas: number
  classificadas: number
  /** total − classificadas; null sem o total. Questões sem classificação não são zero de assunto nenhum. */
  semClassificacao: number | null
  convencao: 'sim' | 'nao' | 'nao-sei'
}

export interface VersaoAnteriorDaProva {
  em: string
  motivo: string
  contagens: Record<number, number>
  anuladas: number
  total: number | null
  hash?: string
}

export type StatusDaQuestao = 'classificada' | 'anulada' | 'ambigua' | 'fora' | 'nao-classificada'

export interface QuestaoDetalhada {
  /** Número da questão na prova. */
  num: number
  status: StatusDaQuestao
  /** Código do item primário ("3.12"), quando classificada ou anulada com assunto. */
  codigo: string
  /** nº do item do edital em que a questão contou (quando o código foi resolvido). */
  n?: number
  confianca: number | null
  justificativa: string
  fonte: string
}

/** A mesma prova ainda no rascunho do assistente: as contagens vão por matéria + item (chaveItem). */
export interface ProvaRascunho extends FichaProva {
  id: string
  semDados?: boolean
  contagens: Record<string, number>
}

export interface FiltroProvas {
  bancas: string[]
  cargos: string[]
  orgaos: string[]
  /** Período (pela data da prova): início e fim, no formato da data. '' = sem limite. */
  de: string
  ate: string
  /** Provas sem ficha ("sem dados da prova") entram na conta. */
  semDados: boolean
}

export interface CriterioProvas {
  filtro: FiltroProvas
  /** Prova mais recente pesa mais (cai pela metade a cada `meiaVidaAnos`). */
  recencia: boolean
  meiaVidaAnos: number
  /** Prova mais parecida com o concurso-alvo (banca, cargo, órgão) pesa mais. */
  semelhanca: boolean
  alvo: { banca: string; cargo: string; orgao: string }
  /**
   * Ajuste de tendência sobre a taxa ponderada (limitado e normalizado por matéria):
   * 'auto' (padrão) só liga se o backtest temporal mostrar que ele melhora a previsão; 'ligado' força; 'desligado' nunca aplica.
   */
  tendencia?: 'auto' | 'ligado' | 'desligado'
  /** 'usuario' = a pessoa escolheu este critério em "Usar no plano": o app nunca o troca por conta própria. */
  origem?: 'usuario'
}

export const SEM_DADOS_ID = 'sem-dados'
/** Meia-vida inicial da recência: a prova perde metade do peso a cada 2 anos (ajustável; o backtest sugere outra). */
export const MEIA_VIDA_PADRAO = 2

export const fichaVazia = (): FichaProva => ({ concurso: '', orgao: '', cargo: '', banca: '', data: '', total: null, anuladas: 0, fonte: '' })

export const filtroVazio = (): FiltroProvas => ({ bancas: [], cargos: [], orgaos: [], de: '', ate: '', semDados: true })

export const criterioPadrao = (banca = ''): CriterioProvas => ({
  filtro: filtroVazio(),
  recencia: false,
  meiaVidaAnos: MEIA_VIDA_PADRAO,
  semelhanca: false,
  alvo: { banca, cargo: '', orgao: '' },
})

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Item do rascunho: matéria + texto, sem depender da posição na árvore (que o usuário ainda pode mexer). */
export const chaveItem = (materia: string, texto: string) => `${norm(materia)}||${norm(texto)}`

type ComFicha = Pick<FichaProva, 'concurso' | 'orgao' | 'cargo' | 'banca' | 'data'> & { semDados?: boolean }

/** Prova sem nenhum dado de identificação: não dá para saber de onde veio. */
export const semDadosDaProva = (p: ComFicha) => !!p.semDados || (!p.concurso && !p.orgao && !p.cargo && !p.banca && !p.data)

/** "2026-03-14", "14/03/2026", "03/2026" ou "2026" → AAAA-MM-DD, AAAA-MM ou AAAA; '' se não der para ler. */
export function normalizarData(texto: string): string {
  const t = texto.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return mesDiaValidos(m[2], m[3], m[1]) ? t : ''
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (m) return mesDiaValidos(m[2], m[1], m[3]) ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''
  m = t.match(/^(\d{4})-(\d{2})$/)
  if (m) return mesDiaValidos(m[2], '01') ? t : ''
  m = t.match(/^(\d{1,2})\/(\d{4})$/)
  if (m) return mesDiaValidos(m[1], '01') ? `${m[2]}-${m[1].padStart(2, '0')}` : ''
  m = t.match(/^(\d{4})$/)
  return m ? t : ''
}
const mesDiaValidos = (mes: string, dia: string, ano?: string) => {
  const m = Number(mes)
  const d = Number(dia)
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false
  if (ano === undefined) return true
  return d <= new Date(Date.UTC(Number(ano), m, 0)).getUTCDate() // 31/02, 30/02 e 29/02 de ano comum não existem
}

/** A data como número de dias (meio do período quando só tem ano ou mês). */
export function dias(data: string): number | null {
  const d = normalizarData(data)
  if (!d) return null
  const [a, m, dd] = d.split('-').map(Number)
  const mes = m ?? 7
  const dia = dd ?? (m ? 15 : 1)
  return Date.UTC(a, mes - 1, dia) / 86_400_000
}

export function idadeEmAnos(data: string, hoje: string): number | null {
  const a = dias(data)
  const b = dias(hoje)
  if (a === null || b === null) return null
  return Math.max(0, (b - a) / 365.25)
}

// ---------------------------------------------------------------- repetidas, anuladas e questão em dois assuntos

/** Chave de identificação da prova (campos normalizados). */
export const chaveDaProva = (f: Pick<FichaProva, 'concurso' | 'orgao' | 'cargo' | 'banca' | 'data' | 'total'>) =>
  [f.concurso, f.orgao, f.cargo, f.banca, normalizarData(f.data), f.total ?? ''].map((x) => norm(String(x))).join('|')

/** Identificada o bastante para saber se é a mesma prova: pelo menos 2 entre concurso, cargo, banca e data. */
export const identificada = (f: ComFicha) => [f.concurso, f.cargo, f.banca, f.data].filter((x) => x.trim()).length >= 2

/** A prova que já está na lista com a mesma identificação (a mesma prova importada de novo). */
type Identificacao = Pick<FichaProva, 'concurso' | 'orgao' | 'cargo' | 'banca' | 'data' | 'total'> & { semDados?: boolean }
export function provaRepetida<T extends Identificacao>(f: Identificacao, lista: T[]): T | undefined {
  if (!identificada(f)) return undefined
  const k = chaveDaProva(f)
  return lista.find((p) => !p.semDados && identificada(p) && chaveDaProva(p) === k)
}

/**
 * Escala da prova: se as contagens somam mais questões do que a prova tem, alguma questão foi ligada a
 * mais de um assunto. Reduz tudo na mesma proporção para a prova valer no máximo o total dela.
 * Questão anulada CONTA (a banca a cobrou): o nº de anuladas é só informação e não reduz nada.
 * Sem o total da prova, não mexe.
 */
export function escalaDaProva(p: { total: number | null; anuladas: number; contagens: Record<string | number, number> }): number {
  const soma = Object.values(p.contagens).reduce((s, v) => s + v, 0)
  if (p.total === null || p.total <= 0 || soma <= 0) return 1
  const limite = Math.max(1, p.total)
  return soma > limite ? limite / soma : 1
}

/**
 * A soma das contagens é EXATAMENTE o total menos as anuladas. É só uma coincidência a conferir, nunca prova de que as
 * anuladas ficaram de fora (podem ser questões fora do edital ou não listadas). Some nada sozinho. Some do aviso quando a
 * pessoa já disse se as contagens incluem as anuladas.
 */
export function possivelmenteSemAnuladas(p: { total: number | null; anuladas: number; anuladasNasContagens?: 'sim' | 'nao' | 'nao-sei'; contagens: Record<string | number, number> }): boolean {
  if (p.total === null || p.anuladas <= 0) return false
  if (p.anuladasNasContagens === 'sim' || p.anuladasNasContagens === 'nao') return false
  const soma = Object.values(p.contagens).reduce((s, v) => s + v, 0)
  return soma > 0 && Math.abs(soma - (p.total - p.anuladas)) < 0.5
}

/**
 * Oportunidades da prova para a taxa: questões com destino conhecido (classificadas em algum assunto, já com a escala,
 * mais as marcadas fora do edital). Questão sem classificação é desconhecida, não zero: não entra no denominador, senão
 * uma prova só em parte classificada faria todos os assuntos parecerem em queda. Cobertura = oportunidades ÷ total.
 */
export function oportunidadesDaProva(p: { total: number | null; contagens: Record<string | number, number>; semClassificacao?: { foraEscopo: number } }): { oportunidades: number; cobertura: number } {
  if (!p.total || p.total <= 0) return { oportunidades: 0, cobertura: 0 }
  const soma = Object.values(p.contagens).reduce((s, v) => s + (v > 0 ? v : 0), 0)
  const escala = soma > p.total ? p.total / soma : 1
  const o = Math.min(p.total, soma * escala + (p.semClassificacao?.foraEscopo ?? 0))
  return { oportunidades: o, cobertura: o / p.total }
}

export const somaDaProva = (p: { contagens: Record<string | number, number> }) => Object.values(p.contagens).reduce((s, v) => s + v, 0)

// ---------------------------------------------------------------- peso de cada prova

const PONTOS_SEMELHANCA = { banca: 0.5, cargo: 0.3, orgao: 0.2 }

export interface PesoDaProva {
  recencia: number
  semelhanca: number
  peso: number
  /** Explica o peso em linguagem simples (aparece na tela). */
  notas: string[]
}

export function pesoDaProva(p: ProvaAnterior, c: CriterioProvas, hoje: string): PesoDaProva {
  const notas: string[] = []
  let recencia = 1
  let semelhanca = 1
  if (c.recencia) {
    const idade = idadeEmAnos(p.data, hoje)
    if (idade === null) notas.push('sem data: peso de recência neutro')
    else {
      recencia = Math.pow(0.5, idade / Math.max(0.25, c.meiaVidaAnos))
      notas.push(`${idade < 1 ? 'menos de 1 ano' : `${Math.round(idade)} ano(s)`} de idade: recência ${recencia.toFixed(2).replace('.', ',')}`)
    }
  }
  if (c.semelhanca) {
    let possivel = 0
    let obtido = 0
    const campos: ['banca' | 'cargo' | 'orgao', string][] = [
      ['banca', 'banca'],
      ['cargo', 'cargo'],
      ['orgao', 'órgão'],
    ]
    const faltam: string[] = []
    for (const [campo, nome] of campos) {
      const alvo = norm(c.alvo[campo])
      const dela = norm(p[campo])
      if (!alvo) continue
      if (!dela) {
        faltam.push(nome)
        continue
      }
      possivel += PONTOS_SEMELHANCA[campo]
      // Cargo igual pontua inteiro; cargo só parecido (mesmo cargo, outra área ou especialidade) pontua pela metade.
      const parte = campo === 'cargo' ? semelhancaDeCargo(alvo, norm(`${p.cargo} ${p.especialidade ?? ''}`)) : alvo === dela ? 1 : 0
      obtido += PONTOS_SEMELHANCA[campo] * parte
      if (parte === 0) notas.push(`${nome} diferente do alvo`)
      else if (parte < 1) notas.push(`${nome} parecido, mas não igual (outra área ou especialidade): vale metade`)
    }
    if (possivel > 0) {
      semelhanca = 0.25 + 0.75 * (obtido / possivel)
      notas.push(`semelhança ${semelhanca.toFixed(2).replace('.', ',')}`)
    } else notas.push(faltam.length ? `sem ${faltam.join(', ')}: semelhança neutra` : 'sem alvo definido: semelhança neutra')
  }
  return { recencia, semelhanca, peso: recencia * semelhanca, notas }
}

/**
 * Semelhança do cargo (0 a 1): igual, ou um contém o outro (ex.: "Analista" no cargo "Analista TI") = 1; só parecido
 * (dividem a maior parte das palavras, mas cada um tem as suas: outra área ou especialidade) = 0,5; senão 0.
 * A especialidade da ficha, quando existe, entra no texto do cargo da prova.
 */
function semelhancaDeCargo(a: string, b: string): number {
  if (!b.trim()) return 0
  if (a === b || a.includes(b.trim()) || b.includes(a)) return 1
  const pa = new Set(a.split(' ').filter((w) => w.length > 2))
  const pb = new Set(b.split(' ').filter((w) => w.length > 2))
  if (!pa.size || !pb.size) return 0
  let comum = 0
  for (const w of pa) if (pb.has(w)) comum++
  return comum / Math.min(pa.size, pb.size) >= 0.6 ? 0.5 : 0
}

// ---------------------------------------------------------------- filtro

export type MotivoFora = 'desativada' | 'sem dados' | 'banca' | 'cargo' | 'órgão' | 'período' | 'futura'

/** Prova com data depois da data de referência: ainda não aconteceu, então não é histórico (só o dia exato conta como passado). */
export function provaNoFuturo(data: string, hoje: string): boolean {
  const d = dias(data)
  const h = dias(hoje)
  return d !== null && h !== null && d > h + 0.5
}

export function motivoDeFora(p: ProvaAnterior, f: FiltroProvas, hoje?: string): MotivoFora | null {
  if (p.ativa === false) return 'desativada'
  if (hoje && !semDadosDaProva(p) && provaNoFuturo(p.data, hoje)) return 'futura'
  if (semDadosDaProva(p)) return f.semDados ? null : 'sem dados'
  const fora = (campo: 'banca' | 'cargo' | 'orgao', lista: string[]) => lista.length > 0 && !lista.map(norm).includes(norm(p[campo]))
  if (fora('banca', f.bancas)) return 'banca'
  if (fora('cargo', f.cargos)) return 'cargo'
  if (fora('orgao', f.orgaos)) return 'órgão'
  if (f.de || f.ate) {
    const d = dias(p.data)
    if (d === null) return 'período'
    const de = f.de ? dias(f.de) : null
    const ate = f.ate ? diasFimDoPeriodo(f.ate) : null
    if ((de !== null && d < de - 0.5) || (ate !== null && d > ate + 0.5)) return 'período'
  }
  return null
}

/** O fim do período inclui o mês ou o ano inteiros quando só eles foram informados. */
function diasFimDoPeriodo(data: string): number | null {
  const d = normalizarData(data)
  if (!d) return null
  const [a, m, dd] = d.split('-').map(Number)
  if (dd) return Date.UTC(a, m - 1, dd) / 86_400_000
  if (m) return Date.UTC(a, m, 0) / 86_400_000
  return Date.UTC(a, 11, 31) / 86_400_000
}

export const filtroAtivo = (f: FiltroProvas) => f.bancas.length > 0 || f.cargos.length > 0 || f.orgaos.length > 0 || !!f.de || !!f.ate || !f.semDados

export function criteriosIguais(a: CriterioProvas, b: CriterioProvas): boolean {
  const lista = (x: string[]) => x.map(norm).sort().join('|')
  return (
    lista(a.filtro.bancas) === lista(b.filtro.bancas) &&
    lista(a.filtro.cargos) === lista(b.filtro.cargos) &&
    lista(a.filtro.orgaos) === lista(b.filtro.orgaos) &&
    a.filtro.de === b.filtro.de &&
    a.filtro.ate === b.filtro.ate &&
    a.filtro.semDados === b.filtro.semDados &&
    a.recencia === b.recencia &&
    (!a.recencia || a.meiaVidaAnos === b.meiaVidaAnos) &&
    a.semelhanca === b.semelhanca &&
    (!a.semelhanca || (norm(a.alvo.banca) === norm(b.alvo.banca) && norm(a.alvo.cargo) === norm(b.alvo.cargo) && norm(a.alvo.orgao) === norm(b.alvo.orgao))) &&
    (a.tendencia ?? 'auto') === (b.tendencia ?? 'auto')
  )
}

// ---------------------------------------------------------------- a conta

export interface UsoDaProva {
  prova: ProvaAnterior
  peso: PesoDaProva
  /** Escala por questão ligada a mais de um assunto (1 = nada a reduzir). */
  escala: number
  /** Questões contadas (já sem o excesso) e o quanto valem na incidência (× peso). */
  contadas: number
  efetivas: number
}

export interface IncidenciaDasProvas {
  /** nº do item → incidência (questões ponderadas, 2 casas). Item sem questão não aparece. */
  porItem: Map<number, number>
  usadas: UsoDaProva[]
  fora: { prova: ProvaAnterior; motivo: MotivoFora }[]
  amostra: { provas: number; questoes: number; semDados: number }
}

const arred = (v: number) => Math.round(v * 100) / 100

export function incidenciaDasProvas(provas: ProvaAnterior[], c: CriterioProvas, hoje: string): IncidenciaDasProvas {
  const porItem = new Map<number, number>()
  const usadas: UsoDaProva[] = []
  const fora: IncidenciaDasProvas['fora'] = []
  const elegiveis: ProvaAnterior[] = []
  for (const p of provas) {
    const motivo = motivoDeFora(p, c.filtro, hoje)
    if (motivo) fora.push({ prova: p, motivo })
    else elegiveis.push(p)
  }
  // Com a recência ligada (modo tendência), cada prova entra como taxa por oportunidade (contagem ÷ total da prova),
  // reescalada para o total médio das provas usadas: provas de tamanhos diferentes ficam comparáveis e, com totais
  // iguais ou desconhecidos, o número é o mesmo de antes. Sem a recência ligada, é a soma pura das contagens.
  const totais = elegiveis.map((p) => oportunidadesDaProva(p).oportunidades).filter((t) => t > 0)
  const referencia = totais.length ? totais.reduce((s, t) => s + t, 0) / totais.length : 0
  for (const p of elegiveis) {
    const peso = pesoDaProva(p, c, hoje)
    const escala = escalaDaProva(p)
    const op = oportunidadesDaProva(p).oportunidades
    const norma = c.recencia && referencia > 0 && op > 0 ? referencia / op : 1
    let contadas = 0
    for (const [n, q] of Object.entries(p.contagens)) {
      if (!(q > 0)) continue
      contadas += q * escala * norma
      porItem.set(Number(n), (porItem.get(Number(n)) ?? 0) + q * escala * norma * peso.peso)
    }
    usadas.push({ prova: p, peso, escala, contadas, efetivas: contadas * peso.peso })
  }
  for (const [n, v] of porItem) porItem.set(n, arred(v))
  return {
    porItem,
    usadas,
    fora,
    amostra: { provas: usadas.length, questoes: Math.round(usadas.reduce((s, u) => s + u.contadas, 0)), semDados: usadas.filter((u) => semDadosDaProva(u.prova)).length },
  }
}

/** De quais provas veio a incidência de um item (para rastrear o número). */
export function origemDoItem(r: IncidenciaDasProvas, n: number): { prova: ProvaAnterior; questoes: number }[] {
  return r.usadas.flatMap((u) => {
    const q = (u.prova.contagens[n] ?? 0) * u.escala
    return q > 0 ? [{ prova: u.prova, questoes: q }] : []
  })
}

/** Rótulo curto da prova para listas. */
export function rotuloDaProva(p: ProvaAnterior): string {
  if (p.semDados) return 'Provas somadas antes (sem dados da prova)'
  const partes = [p.concurso, p.cargo, p.banca, p.data].map((x) => x.trim()).filter(Boolean)
  return partes.length ? partes.join(' · ') : 'Prova sem dados'
}

/** Valores distintos de um campo, para os filtros (o primeiro nome escrito de cada um). */
export function valoresDe(provas: Pick<ProvaAnterior, 'banca' | 'cargo' | 'orgao'>[], campo: 'banca' | 'cargo' | 'orgao'): string[] {
  const vistos = new Map<string, string>()
  for (const p of provas) {
    const v = p[campo].trim()
    if (v && !vistos.has(norm(v))) vistos.set(norm(v), v)
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

// ---------------------------------------------------------------- resposta da IA com várias provas

export interface BlocoDeProva {
  /** Ficha lida da linha "PROVA: …"; null quando a resposta não trouxe cabeçalho. */
  ficha: Partial<FichaProva> | null
  texto: string
  /** Campos do cabeçalho que não deram para ler (total negativo ou fracionário, data impossível…): impedem salvar. */
  erros: string[]
}

const CABECALHO = /^\s*[*_#>\-\s]*prova\s*\d*\s*[:|]\s*(.*)$/i

/**
 * Separa a resposta em provas. Cada prova começa numa linha
 *   PROVA: concurso | órgão | cargo | banca | data | total de questões | anuladas
 * (campos vazios valem, o que a IA não achou fica em branco). Sem esse cabeçalho, é uma prova só.
 */
export function dividirProvas(bruto: string): BlocoDeProva[] {
  const blocos: BlocoDeProva[] = []
  let atual: BlocoDeProva | null = null
  for (const linha of bruto.replace(/\r/g, '').split('\n')) {
    const m = linha.replace(/\*\*/g, '').match(CABECALHO)
    if (m && !/^\s*\[?\d{1,3}\.\d{1,3}/.test(linha)) {
      const cab = lerCabecalho(m[1])
      atual = { ficha: cab.ficha, texto: '', erros: cab.erros }
      blocos.push(atual)
      continue
    }
    if (!atual) {
      if (!linha.trim()) continue
      atual = { ficha: null, texto: '', erros: [] }
      blocos.push(atual)
    }
    atual.texto += `${linha}\n`
  }
  return blocos
}

function lerCabecalho(resto: string): { ficha: Partial<FichaProva>; erros: string[] } {
  const [concurso = '', orgao = '', cargo = '', banca = '', data = '', total = '', anuladas = ''] = resto.split('|').map((x) => x.replace(/\s+/g, ' ').trim())
  const erros: string[] = []
  const inteiro = (texto: string, nome: string): number | null => {
    if (!texto) return null
    if (!/^\d+$/.test(texto)) {
      erros.push(`${nome} “${texto}” não é um número inteiro de questões.`)
      return null
    }
    return Number(texto)
  }
  const nt = inteiro(total, 'Total da prova')
  const na = inteiro(anuladas, 'Número de anuladas')
  const dataLida = normalizarData(data)
  if (data && !dataLida) erros.push(`Data “${data}” inválida. Use AAAA-MM-DD, DD/MM/AAAA ou só o ano.`)
  return {
    ficha: {
      concurso,
      orgao,
      cargo,
      banca,
      data: dataLida,
      total: nt !== null && nt > 0 ? nt : null,
      anuladas: na !== null && na > 0 ? na : 0,
    },
    erros,
  }
}
