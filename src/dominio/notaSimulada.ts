// "Nota simulada": a aba Simulado da planilha. Projeta a nota da prova objetiva
// a partir do acerto atual em cada matéria, com as regras de pontuação do edital
// (questões e peso de cada bloco, nota mínima geral e por bloco, cota).
// Não confundir com a tela Simulados, onde se lançam provas feitas.
import type { EstadoApp, LogQuestao, Materia, RegrasNota } from './tipos'
import { diasEntre } from './datas'
import { logDoGiro } from './historico'

export const REGRAS_PADRAO: RegrasNota = {
  formula: 'blocos',
  anulaErrada: false,
  notaMinima: 6,
  cota: null,
  blocos: {},
  acertoDe: 'giro',
}

export const regrasDe = (e: Pick<EstadoApp, 'notaSimulada'>): RegrasNota => {
  const { periodo: _antigo, ...salvo } = (e.notaSimulada ?? {}) as Partial<RegrasNota> & { periodo?: number }
  return { ...REGRAS_PADRAO, ...salvo, blocos: { ...salvo.blocos }, acertoDe: salvo.acertoDe === 'tudo' ? 'tudo' : 'giro' }
}

export const GERAIS = 'Conhecimentos Gerais'
export const ESPECIFICOS = 'Conhecimentos Específicos'

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()

/** Prova discursiva ou redação não entra na objetiva. */
const ehDiscursiva = (s: string) => /discursiv|redac/.test(semAcento(s))

/** Nome do bloco da matéria: o do edital importado; sem edital, pelo peso (1 = Gerais, 2 = Específicos). */
export function blocoDaMateria(e: Pick<EstadoApp, 'editalItens'>, m: Materia): string {
  const doEdital = e.editalItens.find((i) => i.materiaId === m.id && i.bloco)?.bloco ?? ''
  if (!semAcento(doEdital)) return m.pesoBloco === 1 ? GERAIS : ESPECIFICOS
  return nomeDoBloco(doEdital)
}

/** Nome do bloco como a Nota simulada o guarda ("Gerais", "Conhecimentos Básicos" → Conhecimentos Gerais). */
export function nomeDoBloco(doEdital: string): string {
  const b = semAcento(doEdital)
  if (ehDiscursiva(b)) return doEdital
  if (b === 'gerais' || b === 'conhecimentos gerais' || b === 'basicos' || b === 'conhecimentos basicos') return GERAIS
  if (b === 'especificos' || b === 'conhecimentos especificos') return ESPECIFICOS
  return doEdital.trim()
}

export interface Acerto {
  resolvidas: number
  acertos: number
}

/** Acerto por matéria no Log (no período; 0 = tudo) mais o histórico trazido de outro plano (só em "tudo"). */
export function acertoPorMateria(e: Pick<EstadoApp, 'log' | 'materias' | 'historicoBase'>, periodo: number, hoje: string): Map<string, Acerto> {
  const out = new Map<string, Acerto>()
  const soma = (id: string, r: number, a: number) => {
    const g = out.get(id) ?? { resolvidas: 0, acertos: 0 }
    g.resolvidas += r
    g.acertos += a
    out.set(id, g)
  }
  const dentro = (l: LogQuestao) => !periodo || diasEntre(l.data, hoje) < periodo
  for (const l of e.log) if (dentro(l)) soma(l.materiaId, l.resolvidas, l.acertos)
  if (!periodo) {
    for (const b of e.historicoBase ?? []) {
      const m = e.materias.find((x) => semAcento(x.nome) === semAcento(b.materia))
      if (m) soma(m.id, b.resolvidas, b.acertos)
    }
  }
  return out
}

export interface LinhaNota {
  materia: Materia
  base: number // questões na prova (ou itens do edital, quando não se sabe)
  baseEhItens: boolean
  questoes: number // estimadas na prova, reescaladas para o total do bloco
  resolvidas: number // no período
  pctMedido: number | null
  pct: number | null // o usado: o "e se" ou o medido
  simulado: boolean // o % veio do "e se"
  acertos: number | null // questões estimadas de acerto (líquidas, se errada anula certa)
  /** Quanto a nota final (0–10) sobe com +10 pontos percentuais de acerto aqui. */
  valor10: number
}

export interface BlocoNota {
  nome: string
  peso: number
  questoes: number
  questoesAuto: boolean // o total veio da soma das matérias (o edital não foi informado)
  minimo: number | null
  linhas: LinhaNota[]
  cobertas: number // questões com desempenho medido (ou simulado)
  acertos: number // nas questões cobertas
  nota: number | null // 0–10, só com as cobertas (projeção parcial, como na planilha)
  notaPior: number // 0–10, sem dados = 0
  abaixoDoMinimo: boolean
  /** Quanto 1 questão deste bloco vale na nota final (0–10). */
  valorQuestao: number
}

export interface ResultadoNota {
  blocos: BlocoNota[]
  nota: number | null // final, 0–10
  notaPior: number | null
  pontos: number | null // nota em pontos (acertos × peso), projetada para a prova toda
  pontosMax: number
  questoes: number
  cobertas: number
  semDados: Materia[]
  corte: number | null
  corteNome: string
  situacao: 'habilitado' | 'abaixo' | 'eliminado-bloco' | 'sem-dados'
  falta: number // pontos na nota final até o corte (0 quando já passa)
}

/** Matérias que entram na prova objetiva (redação e discursiva ficam de fora). */
export function materiasDaObjetiva(e: Pick<EstadoApp, 'materias' | 'editalItens'>): { m: Materia; bloco: string }[] {
  return e.materias
    .map((m) => ({ m, bloco: blocoDaMateria(e, m) }))
    .filter(({ m, bloco }) => !ehDiscursiva(bloco) && !ehDiscursiva(m.nome))
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

type Base = Pick<EstadoApp, 'materias' | 'editalItens' | 'log' | 'historicoBase' | 'notaSimulada'> & { giro?: Pick<EstadoApp['giro'], 'inicio'> }

export function calcularNota(e: Base, hoje: string, eSe: Record<string, number> = {}, logFixo?: LogQuestao[]): ResultadoNota {
  const r = regrasDe(e)
  const acerto =
    logFixo !== undefined
      ? acertoPorMateria({ ...e, log: logFixo, historicoBase: undefined }, 0, hoje)
      : r.acertoDe === 'giro'
        ? acertoPorMateria({ ...e, log: logDoGiro(e.log, e.giro?.inicio ?? '', null), historicoBase: undefined }, 0, hoje)
        : acertoPorMateria(e, 0, hoje)
  const fator = r.anulaErrada ? 2 : 1

  // Agrupa por bloco, na ordem: Gerais, Específicos, os outros.
  const grupos = new Map<string, Materia[]>()
  for (const { m, bloco } of materiasDaObjetiva(e)) grupos.set(bloco, [...(grupos.get(bloco) ?? []), m])
  const ordem = (n: string) => (n === GERAIS ? 0 : n === ESPECIFICOS ? 1 : 2)
  const nomes = [...grupos.keys()].sort((a, b) => ordem(a) - ordem(b) || a.localeCompare(b))

  const pesos = nomes.map((n) => {
    const regra = r.blocos[n]
    if (regra?.peso) return regra.peso
    const ms = grupos.get(n)!
    return ms[0]?.pesoBloco || 1
  })
  const totais = nomes.map((n) => {
    const regra = r.blocos[n]
    const soma = grupos.get(n)!.reduce((s, m) => s + (m.questoesProva ?? m.itensEdital), 0)
    return { questoes: regra?.questoes || soma, auto: !regra?.questoes }
  })
  const somaPesos = pesos.reduce((s, p) => s + p, 0) || 1
  const pontosMax = totais.reduce((s, t, i) => s + t.questoes * pesos[i], 0)
  // Valor de 1 questão do bloco i na nota final (0–10).
  const valorQ = (i: number) => {
    if (!totais[i].questoes) return 0
    return r.formula === 'blocos' ? ((10 / totais[i].questoes) * pesos[i]) / somaPesos : pontosMax ? (10 * pesos[i]) / pontosMax : 0
  }

  const blocos: BlocoNota[] = nomes.map((nome, i) => {
    const ms = grupos.get(nome)!
    const somaBase = ms.reduce((s, m) => s + (m.questoesProva ?? m.itensEdital), 0)
    const total = totais[i].questoes
    const linhas: LinhaNota[] = ms.map((m) => {
      const base = m.questoesProva ?? m.itensEdital
      const questoes = somaBase ? (base / somaBase) * total : 0
      const a = acerto.get(m.id)
      const pctMedido = a && a.resolvidas > 0 ? a.acertos / a.resolvidas : null
      const simulado = eSe[m.id] !== undefined
      const pct = simulado ? clamp01(eSe[m.id]) : pctMedido
      const acertos = pct === null ? null : questoes * (r.anulaErrada ? 2 * pct - 1 : pct)
      return {
        materia: m,
        base,
        baseEhItens: m.questoesProva === null,
        questoes,
        resolvidas: a?.resolvidas ?? 0,
        pctMedido,
        pct,
        simulado,
        acertos,
        valor10: questoes * 0.1 * fator * valorQ(i),
      }
    })
    linhas.sort((a, b) => b.questoes - a.questoes || a.materia.nome.localeCompare(b.materia.nome))
    const cobertas = linhas.reduce((s, l) => s + (l.pct === null ? 0 : l.questoes), 0)
    const acertos = Math.max(0, linhas.reduce((s, l) => s + (l.acertos ?? 0), 0))
    const nota = cobertas > 0 ? Math.min(10, (acertos / cobertas) * 10) : null
    const notaPior = total > 0 ? Math.min(10, (acertos / total) * 10) : 0
    const minimo = r.blocos[nome]?.minimo ?? null
    return {
      nome,
      peso: pesos[i],
      questoes: total,
      questoesAuto: totais[i].auto,
      minimo,
      linhas,
      cobertas,
      acertos,
      nota,
      notaPior,
      abaixoDoMinimo: minimo !== null && nota !== null && nota < minimo,
      valorQuestao: valorQ(i),
    }
  })

  const medidos = blocos.filter((b) => b.nota !== null)
  let nota: number | null = null
  let notaPior: number | null = null
  if (medidos.length) {
    if (r.formula === 'blocos') {
      const sp = medidos.reduce((s, b) => s + b.peso, 0)
      nota = medidos.reduce((s, b) => s + b.nota! * b.peso, 0) / sp
      notaPior = blocos.reduce((s, b) => s + b.notaPior * b.peso, 0) / somaPesos
    } else {
      const cobertosPeso = medidos.reduce((s, b) => s + b.cobertas * b.peso, 0)
      const ganhos = blocos.reduce((s, b) => s + b.acertos * b.peso, 0)
      nota = cobertosPeso ? Math.min(10, (ganhos / cobertosPeso) * 10) : null
      notaPior = pontosMax ? (ganhos / pontosMax) * 10 : 0
    }
  }

  const corte = r.cota?.nota ?? r.notaMinima
  const corteNome = r.cota ? r.cota.nome || 'sua cota' : 'ampla concorrência'
  let situacao: ResultadoNota['situacao'] = 'sem-dados'
  if (nota !== null) {
    if (blocos.some((b) => b.abaixoDoMinimo)) situacao = 'eliminado-bloco'
    else if (corte !== null && nota < corte) situacao = 'abaixo'
    else situacao = 'habilitado'
  }
  const questoes = blocos.reduce((s, b) => s + b.questoes, 0)
  const cobertas = blocos.reduce((s, b) => s + b.cobertas, 0)
  return {
    blocos,
    nota,
    notaPior,
    pontos: nota === null ? null : (nota / 10) * pontosMax,
    pontosMax,
    questoes,
    cobertas,
    semDados: blocos.flatMap((b) => b.linhas.filter((l) => l.pct === null).map((l) => l.materia)),
    corte,
    corteNome,
    situacao,
    falta: nota !== null && corte !== null ? Math.max(0, corte - nota) : 0,
  }
}

export interface NotaDoGiro {
  numero: number
  inicio: string
  fim: string // fechamento, ou hoje no giro em andamento
  emAndamento: boolean
  resolvidas: number
  res: ResultadoNota
}

/** Nota simulada de cada giro, só com as questões feitas nele (regras de hoje). Do mais antigo ao atual. */
export function notasPorGiro(e: Base & Pick<EstadoApp, 'historico' | 'giro'>, hoje: string): NotaDoGiro[] {
  const linha = (numero: number, inicio: string, fim: string | null): NotaDoGiro => {
    const log = logDoGiro(e.log, inicio, fim)
    return {
      numero,
      inicio,
      fim: fim ?? hoje,
      emAndamento: fim === null,
      resolvidas: log.reduce((s, l) => s + l.resolvidas, 0),
      res: calcularNota(e, hoje, {}, log),
    }
  }
  return [...e.historico.map((g) => linha(g.numero, g.inicio, g.fechamento)), linha(e.giro.numero, e.giro.inicio, null)]
}

/** Onde +10% de acerto rende mais na nota, entre as matérias que ainda têm espaço para subir. */
export function ondeRendeMais(res: ResultadoNota, n = 3): LinhaNota[] {
  return res.blocos
    .flatMap((b) => b.linhas)
    .filter((l) => l.questoes > 0 && (l.pct === null || l.pct < 0.95))
    .sort((a, b) => b.valor10 - a.valor10)
    .slice(0, n)
}

/** Grava uma mudança nas regras da nota simulada do plano. */
export function alterarRegras(e: EstadoApp, patch: Partial<RegrasNota>): EstadoApp {
  return { ...e, notaSimulada: { ...regrasDe(e), ...patch } }
}

export const fmtNota = (v: number | null, casas = 2) => (v === null ? '—' : v.toFixed(casas).replace('.', ','))
export const fmtQ = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','))
