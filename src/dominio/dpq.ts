// Distribuição Preditiva de Questões (DPQ): o ÚNICO motor que diz quantas questões cada matéria deve ter na prova.
// Função pura e determinística: mesma entrada, mesma saída (sem relógio, sem sorteio, sem rede, sem IA). Quem precisa do
// número (assistente de importação, "Por concurso", Recalcular tudo) chama este motor; nenhuma tela tem regra própria.
//
// Hierarquia (a de cima vence):
//  1. número oficial do edital vigente;
//  2. ajuste manual confirmado (preenche lacuna; nunca vira "oficial");
//  3. previsão pelas provas anteriores COMPLETAS (peso = similaridade × qualidade × recência);
//  4. sem provas completas: divisão neutra do que sobra do total oficial, marcada PROVISÓRIA, confiança baixa;
//  5. sem total oficial do bloco: nenhum total é inventado. Só a participação percentual (quando há base) e o aviso.
//
// Proibido aqui: estimar questões pela quantidade de itens do edital (a granularidade do edital não mede incidência), impor
// mínimo de 1 questão por matéria e transformar silêncio (matéria sem registro, prova incompleta) em zero.
//
// Fórmulas (seção 4.3 do prompt de 29/12):
//   w_i = similaridade_i × qualidade_i × 2^(−idade_i / meiaVida)
//   share_i,m = q_i,m / Σ_(m' elegível do bloco) q_i,m'          (só prova completa, mesma unidade e denominador)
//   p_m = Σ w_i·share_i,m / Σ w_i  ->  suavização:  (n_ef·p_m + k·neutro) / (n_ef + k),  n_ef = (Σw)² / Σw²
//   R = total_oficial − Σ fixas;  E_m = R · p_m / Σ_(livres) p      (expectativa fracionária)
//   inteiros: maiores restos (piso + restos, desempate pela ordem da entrada), fixas intactas, soma = total.

import { idadeEmAnos, provaNoFuturo } from './provasAnteriores'

export const VERSAO_DPQ = 'dpq-v1'

export const PARAMETROS_DPQ: Readonly<ParametrosDpq> = {
  /** A prova perde metade do peso a cada tanto de anos. Inicial, calibrável (ver backtest). */
  meiaVidaAnos: 2,
  /** Critério do plano: recência e semelhança desligadas valem peso 1 (igual para todas as provas), como na incidência por tópico. */
  usarRecencia: true,
  usarSemelhanca: true,
  /** Similaridade inicial entre a prova e o concurso-alvo. Parâmetros iniciais, não verdade estatística. */
  similaridade: { igual: 1, orgaoSemelhante: 0.8, outraInstituicao: 0.6, outraBanca: 0.3, incompativel: 0 },
  /** Prova só entra na composição se (classificadas + fora do escopo) ÷ total chega a isto. */
  coberturaMinima: 0.9,
  /** Força do prior neutro, em "provas de peso 1" (suavização). */
  forcaDoPrior: 1,
  /** Menos provas independentes que isto: matéria sem registro NÃO vira zero observado. */
  minProvasParaZero: 3,
  /** Faixa entre provas só aparece com pelo menos isto de provas completas independentes. */
  minProvasParaFaixa: 5,
  /** Tendência: mínimo de provas independentes e de anos de intervalo; teto de ajuste relativo. */
  tendenciaMinProvas: 6,
  tendenciaMinAnos: 3,
  tendenciaTeto: 0.25,
  /** Tendência só liga se o backtest fora da amostra melhora o erro em pelo menos isto. */
  melhoriaMinima: 0.05,
}

export interface ParametrosDpq {
  meiaVidaAnos: number
  /** false = todas as provas têm o mesmo peso de recência (1). */
  usarRecencia: boolean
  /** false = todas as provas têm o mesmo peso de semelhança (1) e nenhuma é excluída por incompatibilidade. */
  usarSemelhanca: boolean
  similaridade: { igual: number; orgaoSemelhante: number; outraInstituicao: number; outraBanca: number; incompativel: number }
  coberturaMinima: number
  forcaDoPrior: number
  minProvasParaZero: number
  minProvasParaFaixa: number
  tendenciaMinProvas: number
  tendenciaMinAnos: number
  tendenciaTeto: number
  melhoriaMinima: number
}

export type OrigemDpq = 'oficial' | 'manual' | 'legado' | 'previsto' | 'provisorio' | 'desconhecido'
export type ConfiancaDpq = 'alta' | 'media' | 'baixa' | 'provisoria' | 'nenhuma'
export type TendenciaDpq = 'alta' | 'queda' | 'estavel' | 'inconclusiva'

export interface AlvoDpq {
  banca: string
  orgao: string
  cargo: string
  especialidade?: string
}

/** Uma prova anterior como o motor a lê: contagens por matéria do bloco + o que diz se ela está completa. */
export interface ProvaDpq {
  id: string
  rotulo: string
  /** AAAA-MM-DD, AAAA-MM, AAAA ou ''. */
  data: string
  banca: string
  orgao: string
  cargo: string
  especialidade?: string
  /** Questões da prova objetiva; null = não informado (prova nunca é "completa" sem total). */
  total: number | null
  /** Questões classificadas em CADA matéria do bloco (matéria elegível = livre ou fixa). Uma questão conta uma vez só (anulada inclusive). */
  porMateria: Record<string, number>
  /** Questões classificadas em qualquer matéria (do bloco ou não). */
  classificadas: number
  /** Questões marcadas como fora do escopo do edital atual. */
  foraEscopo: number
  /**
   * Questões sem item que a pessoa já resolveu (aceitas como não identificadas ou ignoradas). Resolvidas NA TELA (a pendência some),
   * mas continuam DESCONHECIDAS para a estatística: NÃO entram na cobertura real nem no denominador. Só informam o motivo.
   */
  aceitasSemItem?: number
  /** A prova ficou fora do universo escolhido (filtro de banca, cargo, órgão ou período): o motivo, em palavras. */
  excluidaPor?: string
  /** Prova desativada pela pessoa: fica guardada e não entra. */
  ativa?: boolean
  /** Identidade canônica do exame (cadernos equivalentes repetem a mesma). Ausente = a própria id. */
  exame?: string
}

export interface MateriaDpq {
  id: string
  nome: string
}

export interface FixaDpq {
  valor: number
  origem: 'oficial' | 'manual' | 'legado'
}

/** Estrato agregado (uma árvore do Tec): contagens por matéria do plano. NÃO é uma prova: não tem identidade de prova nem média por prova. */
export interface EstratoDpq {
  id: string
  rotulo: string
  /** Data de referência do período (fim do período, limitada a hoje). */
  data: string
  /** Peso de semelhança do estrato (0 a 1), separado da qualidade e da recência. */
  similaridade: number
  /** Questões da árvore por matéria do plano (só o que está dentro do edital). */
  porMateria: Record<string, number>
  /** Questões da árvore dentro do edital, em todas as matérias. */
  dentro: number
  foraDoEdital: number
  pendentes: number
  elegivel: boolean
  motivo: string
  parcial: boolean
  pareado: boolean
}

export type FonteDpqEntrada = 'provas' | 'arvores' | 'automatico' | 'comparar'

export interface EntradaDpq {
  /** De onde vem a composição por matéria. Ausente = provas individuais. Só vale em calcularDpqComFonte. */
  fonteDpq?: FonteDpqEntrada
  estratos?: EstratoDpq[]
  alvo: AlvoDpq
  hoje: string
  /** Total OFICIAL do bloco; null = desconhecido (nunca é inventado). */
  total: number | null
  /** Matérias do bloco com número oficial, manual ou legado: ficam como estão. */
  fixas: Record<string, FixaDpq>
  /** Matérias do bloco sem número: o motor prevê. Ordem estável da entrada = desempate. */
  livres: MateriaDpq[]
  /** Todas as matérias do bloco (fixas e livres), para nomes e elegibilidade. */
  materias: MateriaDpq[]
  provas: ProvaDpq[]
  parametros?: Partial<ParametrosDpq>
  /**
   * 'auto' (padrão): a tendência só entra se o backtest fora da amostra a justificar. 'ligada'/'desligada' forçam (usado pelo próprio backtest
   * para medir o modelo com tendência e sem ela com EXATAMENTE o motor de produção).
   */
  tendencia?: 'auto' | 'ligada' | 'desligada'
  /** Uso interno: 0 = chamada normal; 1 = chamada feita de dentro do backtest (sem backtest dentro do backtest). */
  profundidade?: number
}

export interface UsoDaProvaDpq {
  id: string
  rotulo: string
  data: string
  usada: boolean
  /** Por que ficou de fora (ou a observação, quando usada). */
  motivo: string
  similaridade: number
  qualidade: number
  recencia: number
  peso: number
  /** Participação de cada matéria elegível do bloco nesta prova (só prova usada). */
  participacao: Record<string, number>
  /** Questões aceitas sem item: desconhecidas para a estatística (não contam como cobertura). */
  desconhecidas: number
  /** Cobertura real: (classificadas + fora do edital comprovado) ÷ total. */
  coberturaReal: number | null
}

export interface LinhaDpq {
  id: string
  nome: string
  origem: OrigemDpq
  /** Quantidade inteira exibida (null = não dá para dizer: sem total oficial). */
  inteiro: number | null
  /** Expectativa fracionária (null = sem total oficial). Guardada separada do inteiro. */
  esperado: number | null
  /** Participação no bloco, 0 a 1 (null = sem base alguma). */
  participacao: number | null
  confianca: ConfiancaDpq
  tendencia: TendenciaDpq
  /** Faixa 10%–90% entre as provas, só com provas suficientes; em questões (com total) ou em participação. */
  faixa: { min: number; max: number; unidade: 'questoes' | 'participacao' } | null
  /** Matéria sem registro nas provas completas: não vira zero, recebe o prior. */
  semHistorico: boolean
  /** Explicação curta da origem, para a tela. */
  porque: string
}

export interface SaidaDpq {
  versao: string
  estado: 'ok' | 'sem-total' | 'sem-base' | 'conflito'
  total: number | null
  fixas: number
  saldo: number | null
  linhas: LinhaDpq[]
  provas: UsoDaProvaDpq[]
  provasCompletas: number
  provasEfetivas: number
  confianca: ConfiancaDpq
  tendenciaAplicada: boolean
  conflitos: string[]
  /** O que falta para melhorar, em linguagem simples. */
  faltas: string[]
  /** Backtest cronológico da composição (só com provas completas suficientes). Ausente = base pequena demais para testar. */
  validacao?: ResultadoBacktest
  /** Qual fonte produziu esta saída. Ausente = provas individuais. */
  fonte?: 'provas' | 'arvores'
  /** Só nas árvores: os estratos usados e o quanto a resposta muda com outros pesos (em pontos de participação). */
  estratos?: { id: string; rotulo: string; data: string; usado: boolean; motivo: string; peso: number; questoes: number }[]
  sensibilidade?: number
  /** Modo Comparar: a outra previsão, lado a lado (nunca somada). */
  alternativa?: SaidaDpq
  /** Por que a fonte pedida não foi usada (quando houve recuo). */
  avisoDaFonte?: string
}

export const TOLERANCIA_ERRO = 1e-9
const ARRED = 1e-9
const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Família do órgão: "TRT 4", "TRT da 8ª Região" e "Tribunal Regional do Trabalho" são da mesma família. */
function familiaDoOrgao(o: string): string {
  const n = norm(o)
  if (!n) return ''
  if (/\btrt\b|tribunal regional do trabalho/.test(n)) return 'trt'
  if (/\btrf\b|tribunal regional federal/.test(n)) return 'trf'
  if (/\btre\b|tribunal regional eleitoral/.test(n)) return 'tre'
  if (/\btj\b|tribunal de justica/.test(n)) return 'tj'
  return n.split(' ')[0].replace(/\d+/g, '')
}

/** 1 = cargo igual ou um contido no outro; 0,5 = parecido; 0 = outro. */
function compatibilidadeDeCargo(alvo: AlvoDpq, p: Pick<ProvaDpq, 'cargo' | 'especialidade'>): number {
  const a = norm(`${alvo.cargo} ${alvo.especialidade ?? ''}`)
  const b = norm(`${p.cargo} ${p.especialidade ?? ''}`)
  if (!a || !b) return -1 // não dá para comparar
  if (a === b || a.includes(b) || b.includes(a)) return 1
  const pa = new Set(a.split(' ').filter((w) => w.length > 2))
  const pb = new Set(b.split(' ').filter((w) => w.length > 2))
  if (!pa.size || !pb.size) return 0
  let comum = 0
  for (const w of pa) if (pb.has(w)) comum++
  return comum / Math.min(pa.size, pb.size) >= 0.6 ? 0.5 : 0
}

/** Similaridade entre a prova e o concurso-alvo (tabela versionada em PARAMETROS_DPQ). Nunca usa o nome do órgão sozinho. */
export function similaridadeDpq(alvo: AlvoDpq, p: Pick<ProvaDpq, 'banca' | 'orgao' | 'cargo' | 'especialidade'>, par: ParametrosDpq = PARAMETROS_DPQ): { valor: number; nota: string } {
  const s = par.similaridade
  const cargo = compatibilidadeDeCargo(alvo, p)
  if (cargo === 0) return { valor: s.incompativel, nota: 'cargo incompatível' }
  const bancaAlvo = norm(alvo.banca)
  const bancaProva = norm(p.banca)
  if (!bancaAlvo && !alvo.cargo.trim()) return { valor: 1, nota: 'sem alvo definido: semelhança neutra' }
  const mesmaBanca = !bancaAlvo || !bancaProva ? null : bancaAlvo === bancaProva
  const cargoOk = cargo === -1 ? null : cargo >= 0.5
  if (mesmaBanca === false) return { valor: s.outraBanca, nota: 'outra banca, cargo compatível' }
  const orgaoAlvo = familiaDoOrgao(alvo.orgao)
  const orgaoProva = familiaDoOrgao(p.orgao)
  const mesmoOrgao = norm(alvo.orgao) && norm(alvo.orgao) === norm(p.orgao)
  const familiaIgual = !!orgaoAlvo && orgaoAlvo === orgaoProva
  if (mesmaBanca && cargo === 1 && (mesmoOrgao || !norm(alvo.orgao))) return { valor: s.igual, nota: 'mesma banca, cargo e órgão' }
  if (mesmaBanca && cargoOk !== false && familiaIgual) return { valor: s.orgaoSemelhante, nota: 'mesma banca, órgão semelhante' }
  if (mesmaBanca === null || cargoOk === null) return { valor: s.outraInstituicao, nota: 'ficha incompleta (banca ou cargo faltando): semelhança conservadora' }
  return { valor: s.outraInstituicao, nota: 'mesma banca, outra instituição' }
}

/** Recência normalizada: 2^(−idade/meia-vida). Sem data: 0,5 (neutro e conservador), com a nota. */
export function recenciaDpq(data: string, hoje: string, meiaVida: number): { valor: number; nota: string } {
  const idade = idadeEmAnos(data, hoje)
  if (idade === null) return { valor: 0.5, nota: 'sem data: recência neutra (0,5)' }
  return { valor: Math.pow(2, -idade / Math.max(0.25, meiaVida)), nota: `${idade.toFixed(1).replace('.', ',')} ano(s) de idade` }
}

/** Reparte `total` (inteiro) em partes inteiras proporcionais aos pesos, somando exatamente `total`: maiores restos, desempate pela ordem. */
export function maioresRestos(total: number, pesos: number[]): number[] {
  const t = Math.max(0, Math.round(total))
  if (!pesos.length) return []
  const s = soma(pesos)
  if (!(s > 0)) return pesos.map((_, i) => (i === 0 ? t : 0))
  const exatos = pesos.map((p) => (t * p) / s)
  const base = exatos.map((x) => Math.floor(x + ARRED))
  let falta = t - soma(base)
  const ordem = exatos.map((x, i) => ({ i, resto: x - Math.floor(x + ARRED) })).sort((a, b) => b.resto - a.resto || a.i - b.i)
  for (const { i } of ordem) {
    if (falta <= 0) break
    base[i] += 1
    falta -= 1
  }
  return base
}

/** Quantil ponderado (0 a 1) de valores com pesos. */
export function quantilPonderado(valores: number[], pesos: number[], q: number): number {
  const itens = valores.map((v, i) => ({ v, w: pesos[i] })).sort((a, b) => a.v - b.v)
  const total = soma(itens.map((x) => x.w))
  if (!itens.length || !(total > 0)) return 0
  let acc = 0
  for (const it of itens) {
    acc += it.w
    if (acc / total >= q - ARRED) return it.v
  }
  return itens[itens.length - 1].v
}

const nEfetivo = (pesos: number[]) => {
  const s = soma(pesos)
  const s2 = soma(pesos.map((w) => w * w))
  return s2 > 0 ? (s * s) / s2 : 0
}

/** Quantas provas independentes há (cadernos do mesmo exame contam uma vez). */
function exameDe(p: ProvaDpq): string {
  return p.exame || p.id
}

// ---------------------------------------------------------------- a conta

interface Preparada {
  prova: ProvaDpq
  uso: UsoDaProvaDpq
  shares: Record<string, number> | null
}

function prepararProvas(e: EntradaDpq, par: ParametrosDpq): Preparada[] {
  const ids = e.materias.map((m) => m.id)
  // cadernos equivalentes do mesmo exame: fica o mais bem classificado
  const melhorPorExame = new Map<string, ProvaDpq>()
  for (const p of e.provas) {
    if (p.ativa === false) continue
    const k = exameDe(p)
    const atual = melhorPorExame.get(k)
    if (!atual || p.classificadas + p.foraEscopo > atual.classificadas + atual.foraEscopo) melhorPorExame.set(k, p)
  }
  return e.provas.map((p): Preparada => {
    const coberturaReal = p.total !== null && p.total > 0 ? Math.min(1, (p.classificadas + p.foraEscopo) / p.total) : null
    const base = { id: p.id, rotulo: p.rotulo, data: p.data, usada: false, similaridade: 0, qualidade: 0, recencia: 0, peso: 0, participacao: {} as Record<string, number>, desconhecidas: p.aceitasSemItem ?? 0, coberturaReal }
    const sem = (motivo: string): Preparada => ({ prova: p, uso: { ...base, motivo }, shares: null })
    if (p.ativa === false) return sem('desativada pela pessoa')
    if (p.excluidaPor) return sem(`fora do universo escolhido (${p.excluidaPor})`)
    if (provaNoFuturo(p.data, e.hoje)) return sem('prova com data posterior à data de referência: ainda não aconteceu, não vale como histórico nem entra na previsão')
    if (melhorPorExame.get(exameDe(p)) !== p) return sem('caderno equivalente de um exame já contado (não é amostra independente)')
    const sim = par.usarSemelhanca ? similaridadeDpq(e.alvo, p, par) : { valor: 1, nota: 'semelhança desligada no critério do plano (peso 1)' }
    if (sim.valor <= 0) return sem(`${sim.nota}: não entra`)
    if (p.total === null || !(p.total > 0)) return sem('sem o total de questões: não dá para saber se a prova está completa')
    // Cobertura REAL: questão aceita sem item é "resolvida" na tela, mas segue desconhecida para a estatística (ausência de classificação
    // não é zero de incidência). Só classificadas e fora do edital comprovado contam.
    const cobertura = Math.min(1, (p.classificadas + p.foraEscopo) / p.total)
    if (cobertura < par.coberturaMinima - ARRED) {
      const aceitas = p.aceitasSemItem ?? 0
      return sem(
        `prova incompleta: cobertura real de ${Math.round(cobertura * 100)}% (mínimo ${Math.round(par.coberturaMinima * 100)}%): as questões sem classificação poderiam mudar a distribuição, então ela não entra na composição${aceitas ? `; as ${aceitas} aceitas sem item estão resolvidas na tela, mas continuam desconhecidas para a estatística` : ''}`,
      )
    }
    const denom = soma(ids.map((id) => Math.max(0, p.porMateria[id] ?? 0)))
    if (!(denom > 0)) return sem('nenhuma questão nas matérias deste bloco')
    const rec = par.usarRecencia ? recenciaDpq(p.data, e.hoje, par.meiaVidaAnos) : { valor: 1, nota: 'recência desligada no critério do plano (peso 1)' }
    const peso = sim.valor * cobertura * rec.valor
    const shares: Record<string, number> = {}
    for (const id of ids) shares[id] = Math.max(0, p.porMateria[id] ?? 0) / denom
    return {
      prova: p,
      uso: { ...base, usada: true, motivo: `${sim.nota}; ${rec.nota}`, similaridade: sim.valor, qualidade: cobertura, recencia: rec.valor, peso, participacao: shares },
      shares,
    }
  })
}

/** Tendência de uma matéria: inclinação da participação no tempo (mínimos quadrados ponderados), limitada e só se houver base. */
export function tendenciaDaSerie(pontos: { ano: number; share: number; peso: number }[], par: ParametrosDpq = PARAMETROS_DPQ): { classe: TendenciaDpq; inclinacao: number } {
  if (pontos.length < par.tendenciaMinProvas) return { classe: 'inconclusiva', inclinacao: 0 }
  const anos = pontos.map((p) => p.ano)
  if (Math.max(...anos) - Math.min(...anos) < par.tendenciaMinAnos) return { classe: 'inconclusiva', inclinacao: 0 }
  const w = pontos.map((p) => p.peso)
  const sw = soma(w)
  const mx = soma(pontos.map((p, i) => w[i] * p.ano)) / sw
  const my = soma(pontos.map((p, i) => w[i] * p.share)) / sw
  const sxx = soma(pontos.map((p, i) => w[i] * (p.ano - mx) ** 2))
  if (!(sxx > 0)) return { classe: 'inconclusiva', inclinacao: 0 }
  const b = soma(pontos.map((p, i) => w[i] * (p.ano - mx) * (p.share - my))) / sxx
  const a = my - b * mx
  const resid = pontos.map((p) => p.share - (a + b * p.ano))
  const s2 = soma(pontos.map((_, i) => w[i] * resid[i] ** 2)) / Math.max(1, sw * (1 - 1 / pontos.length))
  const erro = Math.sqrt(s2 / sxx)
  // Reta perfeita (resíduo numericamente nulo) com inclinação não nula é a tendência mais clara possível, não "inconclusiva".
  const perfeita = !(erro > 1e-12) && Math.abs(b) >= 1e-9
  if (!perfeita && (!(erro > 0) || Math.abs(b) < 2 * erro)) return { classe: Math.abs(b) < 1e-9 ? 'estavel' : 'inconclusiva', inclinacao: 0 }
  return { classe: b > 0 ? 'alta' : 'queda', inclinacao: b }
}

const anoDe = (data: string, hoje: string) => {
  const idade = idadeEmAnos(data, hoje)
  return idade === null ? null : -idade
}

export interface ResultadoBacktest {
  provasTestadas: number
  /** Erro absoluto médio em questões e em pontos percentuais, por modelo. */
  modelos: { nome: 'neutro' | 'media' | 'ponderado' | 'ponderado-tendencia'; maeQuestoes: number; maePontos: number }[]
  /**
   * Modelo EFETIVAMENTE aplicado pelo motor: 'ponderado' (recência × semelhança × qualidade, suavizado pelo prior) ou 'ponderado-tendencia'
   * quando a tendência passa no backtest. Nunca é o campeão retrospectivo só porque ele venceu: o backtest informa, não troca o modelo.
   */
  modeloAplicado: 'ponderado' | 'ponderado-tendencia'
  /** Mesmo valor de `modeloAplicado` (nome mantido por compatibilidade com quem já lia este campo). */
  escolhido: 'ponderado' | 'ponderado-tendencia'
  /** O de menor erro nos testes (inclui neutro e média simples, que são só comparação). Não é o modelo aplicado. */
  campeaoRetrospectivo: 'neutro' | 'media' | 'ponderado' | 'ponderado-tendencia'
  tendenciaElegivel: boolean
  calibrado: boolean
  motivo: string
  detalhes: { prova: string; data: string; previsto: Record<string, number>; real: Record<string, number> }[]
}

/**
 * Backtest cronológico (rolling-origin) da composição por matéria. Cada prova-alvo é prevista SÓ com exames estritamente anteriores, e a
 * previsão dos modelos "ponderado" e "ponderado-tendencia" é feita pelo PRÓPRIO `calcularDpq` de produção (mesmos pesos de
 * similaridade, qualidade e recência, mesma suavização com o prior, mesmo condicionamento de fixas e livres), com a data de referência
 * posta no dia da prova-alvo (só o que se sabia então). A diferença entre os dois é só a tendência, ligada ou desligada à força.
 * O erro é medido sobre as matérias livres do bloco, na participação entre elas (a das fixas é número oficial, não previsão).
 * Neutro e média simples são os modelos de comparação. Usa só provas completas e independentes.
 */
export function backtestDpq(e: EntradaDpq): ResultadoBacktest {
  const par: ParametrosDpq = { ...PARAMETROS_DPQ, ...e.parametros }
  const livres = e.livres.map((m) => m.id)
  const completas = prepararProvas({ ...e, hoje: e.hoje }, par)
    .filter((x) => x.uso.usada && x.shares)
    .map((x) => ({ ...x, t: anoDe(x.prova.data, e.hoje) }))
    .filter((x): x is typeof x & { t: number } => x.t !== null)
    .sort((a, b) => a.t - b.t)
  const nomes = ['neutro', 'media', 'ponderado', 'ponderado-tendencia'] as const
  const erros = { neutro: { q: 0, p: 0 }, media: { q: 0, p: 0 }, ponderado: { q: 0, p: 0 }, 'ponderado-tendencia': { q: 0, p: 0 } }
  const detalhes: ResultadoBacktest['detalhes'] = []
  const condicionar = (v: Record<string, number>) => {
    const s = soma(livres.map((id) => v[id] ?? 0))
    return Object.fromEntries(livres.map((id) => [id, s > 0 ? (v[id] ?? 0) / s : 1 / livres.length])) as Record<string, number>
  }
  let n = 0
  if (livres.length >= 2)
    for (let i = 3; i < completas.length; i++) {
      const alvo = completas[i]
      const ant = completas.slice(0, i).filter((x) => x.t < alvo.t)
      if (ant.length < 3) continue
      const N = soma(livres.map((id) => alvo.prova.porMateria[id] ?? 0))
      if (!(N > 0)) continue
      const real = condicionar(alvo.shares!)
      const produzir = (tendencia: 'ligada' | 'desligada') => {
        const s = calcularDpq({ ...e, hoje: alvo.prova.data, provas: ant.map((x) => x.prova), tendencia, profundidade: 1 })
        const v = Object.fromEntries(s.linhas.filter((l) => livres.includes(l.id)).map((l) => [l.id, l.esperado ?? l.participacao ?? 0])) as Record<string, number>
        return condicionar(v)
      }
      const previsoes = {
        neutro: Object.fromEntries(livres.map((id) => [id, 1 / livres.length])) as Record<string, number>,
        media: condicionar(Object.fromEntries(livres.map((id) => [id, soma(ant.map((x) => x.shares![id])) / ant.length]))),
        ponderado: produzir('desligada'),
        'ponderado-tendencia': produzir('ligada'),
      }
      for (const nome of nomes) {
        erros[nome].p += soma(livres.map((id) => Math.abs(previsoes[nome][id] - real[id]))) / livres.length
        erros[nome].q += soma(livres.map((id) => Math.abs(previsoes[nome][id] - real[id]) * N)) / livres.length
      }
      detalhes.push({ prova: alvo.prova.rotulo, data: alvo.prova.data, previsto: previsoes.ponderado, real })
      n++
    }
  const modelos = nomes.map((nome) => ({ nome, maeQuestoes: n ? erros[nome].q / n : 0, maePontos: n ? (erros[nome].p / n) * 100 : 0 }))
  const mae = (nome: (typeof nomes)[number]) => modelos.find((m) => m.nome === nome)!.maeQuestoes
  // Tendência só vale se REDUZ o erro: melhora absoluta acima da tolerância numérica E relativa mínima. Erro zero contra erro zero
  // (ou empate) não é melhora: fica o modelo mais simples.
  const melhoraAbs = mae('ponderado') - mae('ponderado-tendencia')
  const tendenciaElegivel = n >= 3 && completas.length >= par.tendenciaMinProvas && melhoraAbs > TOLERANCIA_ERRO && mae('ponderado-tendencia') <= mae('ponderado') * (1 - par.melhoriaMinima)
  const campeaoRetrospectivo = [...modelos].sort((a, b) => a.maeQuestoes - b.maeQuestoes)[0]?.nome ?? 'ponderado'
  const modeloAplicado: ResultadoBacktest['modeloAplicado'] = tendenciaElegivel ? 'ponderado-tendencia' : 'ponderado'
  const nomeBonito = (m: string) => (m === 'media' ? 'média simples' : m === 'neutro' ? 'divisão neutra' : m === 'ponderado' ? 'média ponderada' : 'média ponderada com tendência')
  let motivo: string
  if (n < 3) {
    motivo = `Só ${completas.length} prova(s) completa(s) e independente(s): ${n} teste(s) cronológico(s). Poucos para calibrar; aplico a média ponderada por recência e semelhança, como modelo não calibrado.`
  } else if (tendenciaElegivel) {
    motivo = `A tendência reduziu o erro em pelo menos ${Math.round(par.melhoriaMinima * 100)}% fora da amostra em ${n} teste(s): aplico a média ponderada com tendência.`
  } else {
    motivo = `Em ${n} teste(s), o menor erro retrospectivo foi o da ${nomeBonito(campeaoRetrospectivo)}${campeaoRetrospectivo === 'ponderado' ? '' : ' (campeão retrospectivo, não o modelo aplicado)'}. A tendência não reduziu o erro, então não é aplicada. O modelo aplicado é a média ponderada por recência e semelhança: o backtest só informa e não troca o modelo sozinho (trocar exigiria validar a escolha em provas separadas das usadas para avaliar).${n < 5 ? ' Poucos testes: não calibrado.' : ''}`
  }
  return { provasTestadas: n, modelos, modeloAplicado, escolhido: modeloAplicado, campeaoRetrospectivo, tendenciaElegivel, calibrado: n >= 5, motivo, detalhes }
}

const rotuloConfianca = (nIndep: number, nEf: number): ConfiancaDpq => (nIndep === 0 ? 'provisoria' : nIndep >= 5 && nEf >= 3 ? 'alta' : nIndep >= 3 ? 'media' : 'baixa')

/**
 * Quais provas o motor aceita na previsão e por que as outras ficam de fora (a mesma regra de `calcularDpq`, sem fazer a conta).
 * `materias` são as do bloco (ou do plano, quando se quer o universo geral): a prova precisa ter ao menos uma questão nelas.
 */
export function usoDasProvasDpq(e: Pick<EntradaDpq, 'alvo' | 'hoje' | 'materias' | 'provas' | 'parametros'>): UsoDaProvaDpq[] {
  const par: ParametrosDpq = { ...PARAMETROS_DPQ, ...e.parametros }
  return prepararProvas(e as EntradaDpq, par).map((x) => x.uso)
}

/** O motor. Sempre devolve algo; nunca lança. */
export function calcularDpq(e: EntradaDpq): SaidaDpq {
  const par: ParametrosDpq = { ...PARAMETROS_DPQ, ...e.parametros }
  const conflitos: string[] = []
  const faltas: string[] = []
  const prep = prepararProvas(e, par)
  const usadas = prep.filter((x) => x.uso.usada && x.shares)
  const nIndep = new Set(usadas.map((x) => exameDe(x.prova))).size
  const pesos = usadas.map((x) => x.uso.peso)
  const nEf = nEfetivo(pesos)

  const livres = e.livres
  const fixasSoma = soma(Object.values(e.fixas).map((f) => f.valor))
  const total = e.total !== null && e.total > 0 ? Math.round(e.total) : null
  for (const [id, f] of Object.entries(e.fixas)) if (!(f.valor >= 0) || !Number.isInteger(f.valor)) conflitos.push(`Valor inválido em ${e.materias.find((m) => m.id === id)?.nome ?? id}: use um inteiro maior ou igual a zero.`)

  const linhasFixas: LinhaDpq[] = e.materias
    .filter((m) => e.fixas[m.id])
    .map((m) => {
      const f = e.fixas[m.id]
      return {
        id: m.id,
        nome: m.nome,
        origem: f.origem,
        inteiro: f.valor,
        esperado: f.valor,
        participacao: total ? f.valor / total : null,
        confianca: f.origem === 'oficial' ? 'alta' : 'media',
        tendencia: 'inconclusiva',
        faixa: null,
        semHistorico: false,
        porque: f.origem === 'oficial' ? 'Número oficial: não muda.' : f.origem === 'manual' ? 'Ajuste manual confirmado: não muda.' : 'Número antigo, sem origem registrada: mantido como está até você confirmar de onde veio.',
      }
    })

  const saida = (estado: SaidaDpq['estado'], linhasLivres: LinhaDpq[], saldo: number | null, tendenciaAplicada: boolean, confianca: ConfiancaDpq): SaidaDpq => ({
    versao: VERSAO_DPQ,
    estado,
    total,
    fixas: fixasSoma,
    saldo,
    linhas: e.materias.map((m) => linhasFixas.find((l) => l.id === m.id) ?? linhasLivres.find((l) => l.id === m.id)!).filter(Boolean),
    provas: prep.map((x) => x.uso),
    provasCompletas: nIndep,
    provasEfetivas: nEf,
    confianca,
    tendenciaAplicada,
    conflitos,
    faltas,
    validacao: nIndep >= 4 && !(e.profundidade && e.profundidade > 0) ? backtestDpq(e) : undefined,
  })

  if (!livres.length) {
    if (total !== null && Math.abs(fixasSoma - total) > ARRED) conflitos.push(`As matérias fixas somam ${fixasSoma} e o total oficial do bloco é ${total}: corrija um dos dois.`)
    return saida(conflitos.length ? 'conflito' : 'ok', [], total === null ? null : total - fixasSoma, false, 'alta')
  }

  // sem total oficial: nenhum total inventado; só participação percentual quando há base
  if (total === null) {
    faltas.push('Total oficial de questões do bloco (está no edital). Sem ele o app não inventa quantidades.')
    const neutro = 1 / livres.length
    const p = distribuirParticipacao(e, par, usadas, livres, nEf, nIndep)
    const linhas = livres.map((m): LinhaDpq => {
      const x = p.partes.get(m.id)!
      return {
        id: m.id,
        nome: m.nome,
        origem: usadas.length ? 'previsto' : 'desconhecido',
        inteiro: null,
        esperado: null,
        participacao: usadas.length ? x.p : null,
        confianca: usadas.length ? rotuloConfianca(nIndep, nEf) : 'nenhuma',
        tendencia: x.tendencia,
        faixa: x.faixa,
        semHistorico: x.semHistorico,
        porque: usadas.length ? `Participação estimada pelas provas (${(x.p * 100).toFixed(0)}%). Sem o total oficial do bloco, não há número de questões.` : `Dados insuficientes: sem o total do bloco e sem provas completas. Participação neutra seria ${(neutro * 100).toFixed(0)}%, mas não é previsão.`,
      }
    })
    return saida('sem-total', linhas, null, p.tendenciaAplicada, usadas.length ? rotuloConfianca(nIndep, nEf) : 'nenhuma')
  }

  const saldoBruto = total - fixasSoma
  if (saldoBruto < -ARRED) {
    conflitos.push(`As matérias fixas somam ${fixasSoma} e passam do total oficial de ${total}. Corrija o número oficial ou o ajuste manual: nenhuma estimativa foi feita.`)
    return saida('conflito', livres.map((m) => linhaSemBase(m, 'Conflito no bloco: veja o aviso.')), 0, false, 'nenhuma')
  }
  const saldo = Math.max(0, saldoBruto)

  const p = distribuirParticipacao(e, par, usadas, livres, nEf, nIndep)
  const provisorio = usadas.length === 0
  if (provisorio) faltas.push('Provas anteriores completas (classificadas em matéria, com o total) para prever em vez de dividir igualmente.')
  const ordem = livres.map((m) => p.partes.get(m.id)!.p)
  const esperados = ordem.map((x) => saldo * x)
  const inteiros = maioresRestos(saldo, ordem)
  const confianca = provisorio ? 'provisoria' : rotuloConfianca(nIndep, nEf)
  const linhasLivres = livres.map((m, k): LinhaDpq => {
    const x = p.partes.get(m.id)!
    const faixa = x.faixa && x.faixa.unidade === 'participacao' ? { min: x.faixa.min * saldo, max: x.faixa.max * saldo, unidade: 'questoes' as const } : null
    return {
      id: m.id,
      nome: m.nome,
      origem: provisorio ? 'provisorio' : 'previsto',
      inteiro: inteiros[k],
      esperado: esperados[k],
      participacao: saldo > 0 ? esperados[k] / total : 0,
      confianca,
      tendencia: x.tendencia,
      faixa,
      semHistorico: x.semHistorico,
      porque: provisorio
        ? 'Provisório: divisão igual do que sobra do total oficial, porque nenhuma prova completa comprova a proporção. Baixa confiança.'
        : x.semHistorico
          ? 'Matéria sem registro nas provas completas: recebe a parte neutra, não zero. Previsão pelas demais provas e prior.'
          : `Previsto por ${nIndep} prova(s) completa(s) (n efetivo ${nEf.toFixed(1).replace('.', ',')}), com recência e semelhança.`,
    }
  })
  return saida('ok', linhasLivres, saldo, p.tendenciaAplicada, confianca)
}

const linhaSemBase = (m: MateriaDpq, porque: string): LinhaDpq => ({ id: m.id, nome: m.nome, origem: 'desconhecido', inteiro: null, esperado: null, participacao: null, confianca: 'nenhuma', tendencia: 'inconclusiva', faixa: null, semHistorico: false, porque })

interface Parte {
  p: number
  tendencia: TendenciaDpq
  faixa: LinhaDpq['faixa']
  semHistorico: boolean
}

/** Participação de cada livre (soma 1 entre as livres): provas ponderadas, suavizadas com o prior neutro; matéria sem registro recebe o prior. */
function distribuirParticipacao(e: EntradaDpq, par: ParametrosDpq, usadas: Preparada[], livres: MateriaDpq[], nEf: number, nIndep: number): { partes: Map<string, Parte>; tendenciaAplicada: boolean } {
  const neutro = 1 / livres.length
  const partes = new Map<string, Parte>()
  if (!usadas.length) {
    for (const m of livres) partes.set(m.id, { p: neutro, tendencia: 'inconclusiva', faixa: null, semHistorico: false })
    return { partes, tendenciaAplicada: false }
  }
  const sw = soma(usadas.map((x) => x.uso.peso))
  // participação nas livres: cada prova é condicionada às livres (normalizada), para os pesos fixos oficiais não distorcerem
  const condicionadas = usadas.map((x) => {
    const s = soma(livres.map((m) => x.shares![m.id]))
    return { x, f: Object.fromEntries(livres.map((m) => [m.id, s > 0 ? x.shares![m.id] / s : neutro])) as Record<string, number> }
  })
  const empirica = Object.fromEntries(livres.map((m) => [m.id, soma(condicionadas.map((c) => c.x.uso.peso * c.f[m.id])) / sw])) as Record<string, number>
  // matéria sem registro em nenhuma prova completa: com poucos exames não vira zero observado
  const semHist = new Set(livres.filter((m) => condicionadas.every((c) => (c.x.prova.porMateria[m.id] ?? 0) <= 0) && nIndep < par.minProvasParaZero).map((m) => m.id))
  const comRegistro = livres.filter((m) => !semHist.has(m.id))
  const massaRegistro = soma(comRegistro.map((m) => empirica[m.id]))
  const bruta = Object.fromEntries(
    livres.map((m) => [m.id, semHist.has(m.id) ? neutro : massaRegistro > 0 ? (empirica[m.id] / massaRegistro) * (1 - semHist.size * neutro) : neutro]),
  ) as Record<string, number>
  const sBruta = soma(Object.values(bruta))
  for (const m of livres) bruta[m.id] /= sBruta

  // tendência: só se o backtest cronológico a justifica
  const modo = e.tendencia ?? 'auto'
  const bt = modo === 'auto' && nIndep >= par.tendenciaMinProvas && !(e.profundidade && e.profundidade > 0) ? backtestDpq({ ...e, parametros: e.parametros }) : null
  const aplicar = modo === 'ligada' ? true : modo === 'desligada' ? false : !!bt?.tendenciaElegivel
  const tendencias = new Map<string, { classe: TendenciaDpq; inclinacao: number }>()
  const comAno = usadas.map((x) => ({ x, t: anoDe(x.prova.data, e.hoje) })).filter((c): c is { x: Preparada; t: number } => c.t !== null)
  for (const m of livres) tendencias.set(m.id, tendenciaDaSerie(comAno.map((c) => ({ ano: c.t, share: c.x.shares![m.id], peso: c.x.uso.peso })), par))

  const final = Object.fromEntries(livres.map((m) => [m.id, (nEf * bruta[m.id] + par.forcaDoPrior * neutro) / (nEf + par.forcaDoPrior)])) as Record<string, number>
  if (aplicar) {
    const tw = soma(comAno.map((c) => c.x.uso.peso))
    const tMedio = soma(comAno.map((c) => c.x.uso.peso * c.t)) / tw
    for (const m of livres) {
      const r = tendencias.get(m.id)!
      if (r.classe !== 'alta' && r.classe !== 'queda') continue
      const lim = par.tendenciaTeto * final[m.id]
      final[m.id] = Math.max(0, final[m.id] + Math.max(-lim, Math.min(lim, r.inclinacao * (0 - tMedio))))
    }
  }
  const sFinal = soma(Object.values(final))
  for (const m of livres) final[m.id] /= sFinal

  const podeFaixa = nIndep >= par.minProvasParaFaixa
  for (const m of livres) {
    const valores = condicionadas.map((c) => c.f[m.id])
    const pesos = condicionadas.map((c) => c.x.uso.peso)
    const faixa = podeFaixa && !semHist.has(m.id) ? { min: quantilPonderado(valores, pesos, 0.1), max: quantilPonderado(valores, pesos, 0.9), unidade: 'participacao' as const } : null
    const t = tendencias.get(m.id)!.classe
    partes.set(m.id, { p: final[m.id], tendencia: aplicar ? t : t === 'alta' || t === 'queda' ? 'inconclusiva' : t, faixa, semHistorico: semHist.has(m.id) })
  }
  return { partes, tendenciaAplicada: aplicar }
}

// ---------------------------------------------------------------- tópicos dentro da matéria (4.4)

export interface TopicoDpq {
  n: number
  /** Incidência ponderada observada nas provas (0 ou ausente = nenhuma observação). */
  incid: number
}

export interface TopicoPrevisto {
  n: number
  esperado: number
  origem: 'empirica' | 'neutra'
}

/**
 * Reparte a expectativa da MATÉRIA entre os tópicos elegíveis, sem multiplicar a incidência pela da matéria outra vez e sem
 * mudar a soma. Tópicos sem nenhuma observação recebem a parte neutra (marcada), nunca zero. Dividir um tópico em subtópicos
 * não muda a expectativa da matéria, que vem do motor acima e não da quantidade de itens. Pode ser fracionário.
 */
export function distribuirNosTopicos(esperadoDaMateria: number, topicos: TopicoDpq[]): TopicoPrevisto[] {
  if (!topicos.length) return []
  const obs = topicos.reduce((s, t) => s + Math.max(0, t.incid), 0)
  if (!(obs > 0)) return topicos.map((t) => ({ n: t.n, esperado: esperadoDaMateria / topicos.length, origem: 'neutra' }))
  const neutro = 1 / topicos.length
  const semObs = topicos.filter((t) => !(t.incid > 0))
  const massaNeutra = semObs.length * neutro * 0.5 // tópico sem observação ganha metade do neutro, nunca zero
  const base = obs
  const partes = topicos.map((t) => (t.incid > 0 ? (t.incid / base) * (1 - massaNeutra) : neutro * 0.5))
  const s = soma(partes)
  return topicos.map((t, i) => ({ n: t.n, esperado: (esperadoDaMateria * partes[i]) / s, origem: t.incid > 0 ? 'empirica' : 'neutra' }))
}
