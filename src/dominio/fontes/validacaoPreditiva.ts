// Validação quantitativa: o quanto se perde (ou ganha) prevendo com árvores agregadas em vez de provas individuais.
// Divisão cronológica (rolling origin): para cada prova de teste só entra dado ANTERIOR a ela. Lote cujo período alcança a prova
// de teste (ou que declara conter essa prova) é excluído e marcado como vazamento. Nada é afirmado sem medir.
import { recenciaDpq } from '../dpq'
import { hash } from './serie'

export const PARAMETROS_VALIDACAO = {
  /** Aumento relativo do MAE tolerado do modelo A em relação a P (inicial, configurável; não é perda observada). */
  toleranciaRelativa: 0.05,
  /** Perto de zero a tolerância é absoluta, em questões por matéria. */
  toleranciaAbsoluta: 0.25,
  /** Testes mínimos para qualquer veredito. */
  testesMinimos: 3,
  meiaVidaAnos: 2,
  /** Top K do ranking de prioridades. */
  topK: 3,
} as const

export type VeredictoDelta = 'inconclusivo' | 'empate' | 'melhora' | 'dentro-da-tolerancia' | 'acima-da-tolerancia'

export interface DeltaDeErro {
  maeP: number | null
  maeA: number | null
  absoluto: number | null
  /** (MAE_A − MAE_P) ÷ MAE_P. null quando MAE_P = 0 (não divide por zero). */
  relativo: number | null
  veredito: VeredictoDelta
  texto: string
}

const EPS = 1e-9

/** Diferença de erro entre A e P. 5% = aumento relativo do ERRO, nunca "95% de precisão". Empate (inclusive 0 contra 0) não prova melhora. */
export function deltaDeErro(maeP: number | null, maeA: number | null, n: number, p: Partial<typeof PARAMETROS_VALIDACAO> = {}): DeltaDeErro {
  const par = { ...PARAMETROS_VALIDACAO, ...p }
  if (maeP === null || maeA === null || !Number.isFinite(maeP) || !Number.isFinite(maeA) || n < par.testesMinimos) return { maeP, maeA, absoluto: null, relativo: null, veredito: 'inconclusivo', texto: `Dados insuficientes para comparar (${n} teste(s); mínimo ${par.testesMinimos}). Estado: não calibrado.` }
  const absoluto = maeA - maeP
  const relativo = maeP > EPS ? absoluto / maeP : null
  if (Math.abs(absoluto) <= EPS) return { maeP, maeA, absoluto: 0, relativo: maeP > EPS ? 0 : null, veredito: 'empate', texto: maeP <= EPS ? 'Erro zero nos dois modelos: empate. Isso não prova que as árvores são melhores nem piores.' : 'Erros iguais: empate.' }
  if (absoluto < 0) return { maeP, maeA, absoluto, relativo, veredito: 'melhora', texto: `As árvores erraram menos (${fmt(maeA)} contra ${fmt(maeP)} questões por matéria).` }
  const dentro = relativo === null ? absoluto <= par.toleranciaAbsoluta : relativo <= par.toleranciaRelativa + 1e-9 || absoluto <= par.toleranciaAbsoluta * 0.1
  return {
    maeP,
    maeA,
    absoluto,
    relativo,
    veredito: dentro ? 'dentro-da-tolerancia' : 'acima-da-tolerancia',
    texto: `Erro das árvores ${fmt(maeA)} contra ${fmt(maeP)} das provas: ${relativo === null ? `diferença absoluta de ${fmt(absoluto)} questão(ões) por matéria` : `aumento relativo do erro de ${(Math.round(relativo * 1000) / 10).toString().replace('.', ',')}%`}. ${dentro ? 'Dentro da tolerância configurada (que não é uma perda medida).' : 'Acima da tolerância: mantenha as provas ou peça o complemento mais útil.'}`,
  }
}
const fmt = (x: number) => (Math.round(x * 100) / 100).toString().replace('.', ',')

// ---------------------------------------------------------------- backtest P × A

export interface ProvaDeTeste {
  id: string
  data: string
  /** Questões por matéria (só matérias comparáveis). */
  porMateria: Record<string, number>
}

export interface LoteParaTeste {
  id: string
  periodoInicio: string
  periodoFim: string
  porMateria: Record<string, number>
  /** Provas que o lote declara conter (quando a pessoa sabe). */
  contemProvas?: string[]
}

export interface ResultadoDoTeste {
  provaId: string
  maeP: number
  maeA: number
  /** Correlação de ranking entre a previsão e o observado (Spearman). */
  spearmanP: number | null
  spearmanA: number | null
  /** Acertos do top K de matérias. */
  topKP: number
  topKA: number
  lotesExcluidos: { id: string; motivo: string }[]
}

export interface ResultadoDaValidacao {
  modo: 'mesma-amostra' | 'universo-maior'
  testes: ResultadoDoTeste[]
  maeP: number | null
  maeA: number | null
  delta: DeltaDeErro
  /** O backtest não é independente (não foi possível separar treino e teste). */
  independente: boolean
  vazamentos: string[]
  /** Não confundir efeito do método com tamanho de amostra. */
  aviso: string
  concordanciaTopK: number | null
}

const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
function partes(porMateria: Record<string, number>, ids: string[]): number[] {
  const t = soma(ids.map((i) => porMateria[i] ?? 0))
  return ids.map((i) => (t > 0 ? (porMateria[i] ?? 0) / t : 0))
}
function postos(v: number[]): number[] {
  const ord = v.map((x, i) => ({ x, i })).sort((a, b) => b.x - a.x)
  const r = new Array(v.length).fill(0)
  let k = 0
  while (k < ord.length) {
    let j = k
    while (j + 1 < ord.length && ord[j + 1].x === ord[k].x) j++
    for (let m = k; m <= j; m++) r[ord[m].i] = (k + j) / 2 + 1
    k = j + 1
  }
  return r
}
export function spearman(a: number[], b: number[]): number | null {
  if (a.length < 3) return null
  const ra = postos(a)
  const rb = postos(b)
  const ma = soma(ra) / ra.length
  const mb = soma(rb) / rb.length
  const num = soma(ra.map((x, i) => (x - ma) * (rb[i] - mb)))
  const den = Math.sqrt(soma(ra.map((x) => (x - ma) ** 2)) * soma(rb.map((x) => (x - mb) ** 2)))
  return den > 0 ? num / den : null
}
const topK = (v: number[], k: number) => new Set(v.map((x, i) => ({ x, i })).sort((a, b) => b.x - a.x || a.i - b.i).slice(0, k).map((o) => o.i))

/**
 * Modelo P: média das participações POR PROVA (cada prova pesa o mesmo, com recência). Modelo A: participação sobre o conjunto de
 * QUESTÕES (marginais agregadas). 'mesma-amostra': A usa só as marginais das mesmas provas de treino (isola a perda de informação).
 * 'universo-maior': A usa os lotes (árvores) anteriores ao teste, no lugar das provas (efeito do universo, outro experimento).
 */
export function validarProvasContraArvores(provas: ProvaDeTeste[], materias: string[], modo: ResultadoDaValidacao['modo'], lotes: LoteParaTeste[] = [], p: Partial<typeof PARAMETROS_VALIDACAO> = {}): ResultadoDaValidacao {
  const par = { ...PARAMETROS_VALIDACAO, ...p }
  const ord = [...provas].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id))
  const testes: ResultadoDoTeste[] = []
  const vazamentos: string[] = []
  for (let t = Math.min(2, ord.length); t < ord.length; t++) {
    const teste = ord[t]
    const treino = ord.slice(0, t).filter((x) => x.data < teste.data)
    if (!treino.length) continue
    const w = treino.map((x) => recenciaDpq(x.data, teste.data, par.meiaVidaAnos).valor)
    const sw = soma(w)
    const predP = materias.map((_, k) => soma(treino.map((x, i) => w[i] * partes(x.porMateria, materias)[k])) / sw)
    const excluidos: { id: string; motivo: string }[] = []
    let predA: number[]
    if (modo === 'mesma-amostra') {
      const q = materias.map((m) => soma(treino.map((x, i) => w[i] * (x.porMateria[m] ?? 0))))
      const s = soma(q)
      predA = q.map((x) => (s > 0 ? x / s : 0))
    } else {
      const validos = lotes.filter((l) => {
        const vaza = l.periodoFim >= teste.data || (l.contemProvas ?? []).includes(teste.id)
        if (vaza) {
          excluidos.push({ id: l.id, motivo: (l.contemProvas ?? []).includes(teste.id) ? 'contém a prova de teste' : 'o período alcança a data da prova de teste' })
          vazamentos.push(`${l.id} × ${teste.id}`)
        }
        return !vaza
      })
      const wl = validos.map((l) => recenciaDpq(l.periodoFim, teste.data, par.meiaVidaAnos).valor)
      const q = materias.map((m) => soma(validos.map((l, i) => wl[i] * (l.porMateria[m] ?? 0) / Math.max(1, soma(materias.map((x) => l.porMateria[x] ?? 0))))))
      const s = soma(q)
      predA = validos.length && s > 0 ? q.map((x) => x / s) : []
      if (!predA.length) {
        testes.push({ provaId: teste.id, maeP: NaN, maeA: NaN, spearmanP: null, spearmanA: null, topKP: 0, topKA: 0, lotesExcluidos: excluidos })
        continue
      }
    }
    const total = soma(materias.map((m) => teste.porMateria[m] ?? 0))
    const real = materias.map((m) => teste.porMateria[m] ?? 0)
    const erro = (pred: number[]) => soma(pred.map((x, k) => Math.abs(x * total - real[k]))) / materias.length
    const rk = topK(real, par.topK)
    const cmp = (pred: number[]) => [...topK(pred, par.topK)].filter((i) => rk.has(i)).length
    testes.push({ provaId: teste.id, maeP: erro(predP), maeA: erro(predA), spearmanP: spearman(predP, real), spearmanA: spearman(predA, real), topKP: cmp(predP), topKA: cmp(predA), lotesExcluidos: excluidos })
  }
  const bons = testes.filter((x) => Number.isFinite(x.maeP) && Number.isFinite(x.maeA))
  const maeP = bons.length ? soma(bons.map((x) => x.maeP)) / bons.length : null
  const maeA = bons.length ? soma(bons.map((x) => x.maeA)) / bons.length : null
  const independente = modo === 'mesma-amostra' ? true : vazamentos.length === 0 && bons.length === testes.length
  const delta = deltaDeErro(maeP, maeA, bons.length, p)
  const k = bons.length ? soma(bons.map((x) => x.topKA)) / Math.max(1, soma(bons.map((x) => x.topKP))) : null
  return {
    modo,
    testes,
    maeP,
    maeA,
    delta: independente ? delta : { ...delta, veredito: 'inconclusivo', texto: `Backtest não independente: há lote que alcança a prova de teste (${vazamentos.join(', ')}). ${delta.texto}` },
    independente,
    vazamentos,
    aviso: modo === 'mesma-amostra' ? 'Mesma amostra: mede só a informação perdida ao resumir as provas em marginais. Não mede o ganho de um universo maior do Tec.' : 'Universo maior: mede o efeito de usar mais questões do Tec, misturado com a diferença de método e de classificação. Não compare direto com o experimento da mesma amostra.',
    concordanciaTopK: k,
  }
}

/** Resumo estável de uma validação para guardar/comparar sem reexecutar. */
export const assinaturaDaValidacao = (r: ResultadoDaValidacao) => hash(JSON.stringify([r.modo, r.testes.map((t) => [t.provaId, Math.round(t.maeP * 1e6), Math.round(t.maeA * 1e6)])]))
