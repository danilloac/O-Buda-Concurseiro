// "Nota simulada": a aba Simulado da planilha. Projeta a nota da prova objetiva
// a partir do acerto atual em cada matéria, com as regras de pontuação do edital
// (questões e peso de cada bloco, nota mínima geral e por bloco, cota).
// Não confundir com a tela Simulados, onde se lançam provas feitas.
import type { EstadoApp, LogQuestao, Materia, RegrasNota } from './tipos'
import { diasEntre } from './datas'
import { logDoGiro } from './historico'
import { calcularDpqComFonte, contextoDpq } from './fontes/dpqArvores'
import { alvoDoPlano, parametrosDoCriterio, provasParaDpq } from './dpqProvas'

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

export const semAcentoNome = (s: string) => semAcento(s)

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
  /** Sem número de questões confiável para esta matéria: 'conflito' (quadro não fecha com o total) ou 'sem-total' (nada oficial nem previsto). */
  indisponivel: IndisponivelNaProva
}

export type IndisponivelNaProva = 'conflito' | 'sem-total' | null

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
  /** 0–10, o que falta medir todo certo: teto teórico (não é previsão). */
  notaTeto: number
  abaixoDoMinimo: boolean
  /** Quanto 1 questão deste bloco vale na nota final (0–10). */
  valorQuestao: number
}

/** Cobertura mínima (parte das questões da prova com desempenho medido) para falar em habilitação como resultado e não como parcial. */
export const COBERTURA_CONCLUSIVA = 0.8

export interface ResultadoNota {
  /** Parte das questões da prova com desempenho medido (0 a 1). */
  cobertura: number
  /** Cobertura suficiente (total e nos blocos com nota mínima) para tratar a situação como conclusiva. Abaixo disso a tela diz "parcial". */
  conclusiva: boolean
  blocos: BlocoNota[]
  nota: number | null // final, 0–10
  notaPior: number | null
  /** Teto teórico: tudo o que falta medir certo. */
  notaTeto: number | null
  pontos: number | null // nota em pontos (acertos × peso), projetada para a prova toda
  pontosMax: number
  questoes: number
  cobertas: number
  semDados: Materia[]
  corte: number | null
  corteNome: string
  situacao: 'habilitado' | 'abaixo' | 'eliminado-bloco' | 'sem-dados'
  falta: number // pontos na nota final até o corte (0 quando já passa)
  /**
   * O quadro de questões não fecha com o total oficial de algum bloco. Enquanto houver conflito NÃO existe nota, ganho em pontos nem
   * ranking: o app nunca normaliza em silêncio números que se contradizem. Cada texto diz o que corrigir.
   */
  conflitos: string[]
  /** Matérias sem número de questões confiável (sem total oficial nem previsão): ficam de fora da conta e a nota nunca é conclusiva. */
  semQuestoes: Materia[]
}

/** Matérias que entram na prova objetiva (redação e discursiva ficam de fora). */
export function materiasDaObjetiva(e: Pick<EstadoApp, 'materias' | 'editalItens'>): { m: Materia; bloco: string }[] {
  return e.materias
    .map((m) => ({ m, bloco: blocoDaMateria(e, m) }))
    .filter(({ m, bloco }) => !ehDiscursiva(bloco) && !ehDiscursiva(m.nome))
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Uma matéria na estrutura da prova: de onde vêm as questões e quanto cada uma vale. */
export interface MateriaNaProva {
  materia: Materia
  bloco: string
  /** Peso do bloco da matéria. */
  peso: number
  /** Questões informadas em "Questões na prova" (null = não informadas; aí valem os itens do edital). */
  base: number
  baseEhItens: boolean
  /** Questões da matéria na prova, reescaladas para o total do bloco. */
  questoes: number
  /** Quanto 1 questão vale na nota final (0 a 10). */
  valorQuestao: number
  /** Sem número de questões confiável: 'conflito' no bloco ou 'sem-total'. Nunca estimado pelos itens do edital. */
  indisponivel: IndisponivelNaProva
}

export interface BlocoDaProva {
  nome: string
  peso: number
  /** Total do bloco: o das regras da Nota simulada ou, sem ele, a soma das matérias. */
  questoes: number
  questoesAuto: boolean
  /** Soma do que foi informado em "Questões na prova" nas matérias do bloco. */
  informadas: number
  materias: MateriaNaProva[]
  valorQuestao: number
}

export interface EstruturaProva {
  blocos: BlocoDaProva[]
  materias: Map<string, MateriaNaProva>
  /** Total de questões da prova objetiva (a base de todas as telas). */
  questoes: number
  /** Parte do total que veio de "Questões na prova" informadas. O resto é estimado pelos itens do edital ou ajustado pelas regras do bloco. */
  informadas: number
  pontosMax: number
  somaPesos: number
  /** Blocos cujo quadro não fecha com o total oficial (ver ResultadoNota.conflitos). */
  conflitos: string[]
}

/**
 * Estrutura da prova objetiva: UMA fonte para quantas questões cada matéria e bloco têm, o peso e o valor de cada
 * questão. Nota simulada, Pontos da prova, Matriz, Edital e Hoje leem daqui (nenhuma tela refaz essa conta).
 * Total do bloco = regra da Nota simulada, senão a soma das matérias (questões informadas, ou itens do edital onde faltam).
 * Cada matéria recebe a fatia do total pelo seu "base". Discursiva e redação ficam de fora.
 */
export function estruturaDaProva(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'notaSimulada'> & Partial<Pick<EstadoApp, 'provasAnteriores' | 'criterioProvas' | 'provas'>>, hoje: string): EstruturaProva {
  const r = regrasDe(e)
  const grupos = new Map<string, Materia[]>()
  for (const { m, bloco } of materiasDaObjetiva(e)) grupos.set(bloco, [...(grupos.get(bloco) ?? []), m])
  const ordem = (n: string) => (n === GERAIS ? 0 : n === ESPECIFICOS ? 1 : 2)
  const nomes = [...grupos.keys()].sort((a, b) => ordem(a) - ordem(b) || a.localeCompare(b))
  const pesos = nomes.map((n) => r.blocos[n]?.peso || grupos.get(n)![0]?.pesoBloco || 1)
  // A quantidade de ITENS do edital mede granularidade, não incidência: nunca vira número de questões. Sem número, a matéria fica
  // "sem-total" (fora da conta), e o tempo de estudo dela é decidido em outro lugar (giro), não em pontos por hora.
  const baseDe = (m: Materia) => m.questoesProva ?? 0
  const totais = nomes.map((n) => {
    const regra = r.blocos[n]
    const soma = grupos.get(n)!.reduce((s, m) => s + baseDe(m), 0)
    return { questoes: regra?.questoes || soma, auto: !regra?.questoes }
  })
  const somaPesos = pesos.reduce((s, p) => s + p, 0) || 1
  const pontosMax = totais.reduce((s, t, i) => s + t.questoes * pesos[i], 0)
  const valorQ = (i: number) => {
    if (!totais[i].questoes) return 0
    return r.formula === 'blocos' ? ((10 / totais[i].questoes) * pesos[i]) / somaPesos : pontosMax ? (10 * pesos[i]) / pontosMax : 0
  }
  const materias = new Map<string, MateriaNaProva>()
  const conflitos: string[] = []
  const blocos: BlocoDaProva[] = nomes.map((nome, i) => {
    const ms = grupos.get(nome)!
    // Total oficial do bloco + matéria sem número: o motor DPQ prevê pelas provas completas (ou divide igual, provisório). Sem total
    // oficial do bloco a matéria sem número fica desconhecida.
    const total = r.blocos[nome]?.questoes
    const previsao = new Map<string, number>()
    let conflito: string | null = null
    // Número gravado como ESTIMATIVA (origem 'estimado') também é livre quando há total oficial: o motor refaz a previsão pelas provas e pelo
    // critério de hoje, em vez de congelar um número antigo (edital e digitado ficam; a visão por concurso já traz o número resolvido, sem a origem 'estimado').
    const livre = (m: Materia) => m.questoesProva === null || (m.questoesOrigem === 'estimado' && !!total)
    if (total && ms.some(livre)) {
      const fixas = Object.fromEntries(ms.filter((m) => !livre(m)).map((m) => [m.id, { valor: m.questoesProva as number, origem: m.questoesOrigem === 'edital' ? ('oficial' as const) : m.questoesOrigem === 'digitado' ? ('manual' as const) : ('legado' as const) }]))
      const dpq = calcularDpqComFonte({
        alvo: alvoDoPlano(e, hoje),
        hoje,
        total,
        fixas,
        livres: ms.filter(livre).map((m) => ({ id: m.id, nome: m.nome })),
        materias: ms.map((m) => ({ id: m.id, nome: m.nome })),
        provas: provasParaDpq(e, 'todos', hoje),
        parametros: parametrosDoCriterio(e),
        ...contextoDpq(e, hoje),
      })
      // fixas passando do total = conflito: o motor não estima e a conta NÃO segue (nada de redistribuir em silêncio).
      if (dpq.estado === 'conflito') conflito = dpq.conflitos.join(' ') || `O quadro do bloco ${nome} não fecha com o total oficial.`
      else for (const l of dpq.linhas) if (l.esperado !== null) previsao.set(l.id, l.esperado)
    } else if (total) {
      const somaInf = ms.reduce((s, m) => s + (m.questoesProva ?? 0), 0)
      if (Math.abs(somaInf - total) > 1e-6) conflito = `As matérias do bloco ${nome} somam ${fmtQ(somaInf)} e o total oficial é ${fmtQ(total)}: confira o quadro (o app não redistribui sozinho).`
    }
    if (conflito) conflitos.push(`${nome}: ${conflito}`)
    const lista = ms.map((m): MateriaNaProva => {
      const q = previsao.get(m.id) ?? m.questoesProva ?? 0
      const indisponivel: IndisponivelNaProva = conflito ? 'conflito' : m.questoesProva === null && !previsao.has(m.id) ? 'sem-total' : null
      const x = { materia: m, bloco: nome, peso: pesos[i], base: baseDe(m), baseEhItens: m.questoesProva === null, questoes: q, valorQuestao: valorQ(i), indisponivel }
      materias.set(m.id, x)
      return x
    })
    return { nome, peso: pesos[i], questoes: totais[i].questoes, questoesAuto: totais[i].auto, informadas: ms.reduce((s, m) => s + (m.questoesProva ?? 0), 0), materias: lista, valorQuestao: valorQ(i) }
  })
  return { blocos, materias, questoes: blocos.reduce((s, b) => s + b.questoes, 0), informadas: blocos.reduce((s, b) => s + b.informadas, 0), pontosMax, somaPesos, conflitos }
}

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
  const est = estruturaDaProva(e, hoje)
  const nomes = est.blocos.map((b) => b.nome)
  const pesos = est.blocos.map((b) => b.peso)
  const somaPesos = est.somaPesos
  const pontosMax = est.pontosMax
  const valorQ = (i: number) => est.blocos[i].valorQuestao

  const blocos: BlocoNota[] = nomes.map((nome, i) => {
    const total = est.blocos[i].questoes
    const linhas: LinhaNota[] = est.blocos[i].materias.map((mp) => {
      const m = mp.materia
      const base = mp.base
      const questoes = mp.questoes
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
        indisponivel: mp.indisponivel,
      }
    })
    linhas.sort((a, b) => b.questoes - a.questoes || a.materia.nome.localeCompare(b.materia.nome))
    const cobertas = linhas.reduce((s, l) => s + (l.pct === null ? 0 : l.questoes), 0)
    const acertos = Math.max(0, linhas.reduce((s, l) => s + (l.acertos ?? 0), 0))
    const nota = cobertas > 0 ? Math.min(10, (acertos / cobertas) * 10) : null
    const notaPior = total > 0 ? Math.min(10, (acertos / total) * 10) : 0
    const notaTeto = total > 0 ? Math.min(10, ((acertos + Math.max(0, total - cobertas)) / total) * 10) : 0
    const minimo = r.blocos[nome]?.minimo ?? null
    return {
      nome,
      peso: pesos[i],
      questoes: total,
      questoesAuto: est.blocos[i].questoesAuto,
      minimo,
      linhas,
      cobertas,
      acertos,
      nota,
      notaPior,
      notaTeto,
      abaixoDoMinimo: minimo !== null && nota !== null && nota < minimo,
      valorQuestao: valorQ(i),
    }
  })

  const medidos = blocos.filter((b) => b.nota !== null)
  let nota: number | null = null
  let notaPior: number | null = null
  let notaTeto: number | null = null
  if (medidos.length) {
    if (r.formula === 'blocos') {
      const sp = medidos.reduce((s, b) => s + b.peso, 0)
      nota = medidos.reduce((s, b) => s + b.nota! * b.peso, 0) / sp
      notaPior = blocos.reduce((s, b) => s + b.notaPior * b.peso, 0) / somaPesos
      notaTeto = blocos.reduce((s, b) => s + b.notaTeto * b.peso, 0) / somaPesos
    } else {
      const cobertosPeso = medidos.reduce((s, b) => s + b.cobertas * b.peso, 0)
      const ganhos = blocos.reduce((s, b) => s + b.acertos * b.peso, 0)
      nota = cobertosPeso ? Math.min(10, (ganhos / cobertosPeso) * 10) : null
      notaPior = pontosMax ? (ganhos / pontosMax) * 10 : 0
      const faltaPeso = blocos.reduce((s, b) => s + Math.max(0, b.questoes - b.cobertas) * b.peso, 0)
      notaTeto = pontosMax ? Math.min(10, ((ganhos + faltaPeso) / pontosMax) * 10) : 0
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
  const cobertura = questoes ? cobertas / questoes : 0
  const semQuestoes = blocos.flatMap((b) => b.linhas.filter((l) => l.indisponivel === 'sem-total').map((l) => l.materia))
  const conflitos = est.conflitos
  // Conflito do quadro = sem nota. Matéria sem número de questões = a nota nunca é conclusiva (falta parte da prova).
  const conclusiva = !conflitos.length && !semQuestoes.length && cobertura >= COBERTURA_CONCLUSIVA && blocos.every((b) => b.minimo === null || !b.questoes || b.cobertas / b.questoes >= COBERTURA_CONCLUSIVA)
  if (conflitos.length) {
    nota = null
    notaPior = null
    notaTeto = null
    situacao = 'sem-dados'
    for (const b of blocos) {
      b.nota = null
      b.abaixoDoMinimo = false
    }
  }
  return {
    cobertura,
    conclusiva,
    blocos,
    nota,
    notaPior,
    notaTeto,
    conflitos,
    semQuestoes,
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
