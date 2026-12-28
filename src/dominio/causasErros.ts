import { diasEntre } from './datas'
import { resolvedorDeEquivalencias } from './equivalencia'
import { semAcento } from './importacao'
import type { CausaErro, EstadoApp, RegistroCausa } from './tipos'

/**
 * Causa dos erros e a intervenção de cada uma.
 *
 * A causa é marcada à mão (opcional) ao lançar questões ou depois, na tela Erros. O app nunca supõe a causa:
 * erro sem causa marcada aparece como "sem causa informada". Cada causa aponta para um tipo de intervenção
 * diferente, que o plano de recuperação usa.
 */

export interface InfoCausa {
  id: CausaErro
  nome: string
  /** Nome curto para os botões. */
  curto: string
  /** Intervenção recomendada para essa causa. */
  intervencao: string
}

export const CAUSAS: InfoCausa[] = [
  { id: 'teoria', nome: 'Falta de conhecimento teórico', curto: 'Teoria', intervencao: 'Estudo teórico direcionado ao assunto, seguido de questões.' },
  { id: 'esquecimento', nome: 'Esquecimento', curto: 'Esqueci', intervencao: 'Revisão espaçada do assunto e refação dos erros depois de alguns dias.' },
  { id: 'interpretacao', nome: 'Interpretação incorreta', curto: 'Interpretação', intervencao: 'Resolução comentada: grifar o que a questão pede antes de olhar as alternativas.' },
  { id: 'desatencao', nome: 'Desatenção', curto: 'Desatenção', intervencao: 'Resolução controlada, sem pressa, com análise de cada erro.' },
  { id: 'confusao', nome: 'Confusão entre conceitos', curto: 'Confusão', intervencao: 'Estudo comparativo: uma tabela lado a lado dos conceitos que se misturam.' },
  { id: 'calculo', nome: 'Erro de cálculo', curto: 'Cálculo', intervencao: 'Refazer os cálculos passo a passo e treinar a conta isolada.' },
  { id: 'pratica', nome: 'Dificuldade de aplicação prática', curto: 'Aplicação', intervencao: 'Exercícios práticos aplicados ao assunto, do mais simples ao mais cobrado.' },
  { id: 'chute', nome: 'Chute', curto: 'Chute', intervencao: 'Estudar o assunto antes de responder: só marcar quando souber justificar.' },
  { id: 'tempo', nome: 'Falta de tempo', curto: 'Tempo', intervencao: 'Exercícios cronometrados, com o tempo por questão da prova.' },
]

export const infoDaCausa = (c: CausaErro): InfoCausa => CAUSAS.find((x) => x.id === c)!

const novoId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export interface NovaCausa {
  data: string
  materiaId: string
  topico: string
  causa: CausaErro
  qtd: number
  logId?: string
}

/** Marca a causa de `qtd` erros. Quantidade inválida não muda nada. */
export function marcarCausa(e: EstadoApp, c: NovaCausa): EstadoApp {
  const qtd = Math.floor(c.qtd)
  if (!Number.isFinite(qtd) || qtd < 1 || !c.materiaId) return e
  const r: RegistroCausa = { id: novoId(), ...c, topico: c.topico.trim(), qtd }
  return { ...e, causasErros: [...(e.causasErros ?? []), r] }
}

export function removerCausa(e: EstadoApp, id: string): EstadoApp {
  return { ...e, causasErros: (e.causasErros ?? []).filter((c) => c.id !== id) }
}

/** Tira as causas ligadas a linhas do Log que saíram. */
export function limparCausasSemLog(e: EstadoApp): EstadoApp {
  if (!e.causasErros?.length) return e
  const ids = new Set(e.log.map((l) => l.id))
  const ficam = e.causasErros.filter((c) => !c.logId || ids.has(c.logId))
  return ficam.length === e.causasErros.length ? e : { ...e, causasErros: ficam.length ? ficam : undefined }
}

export interface FiltroCausas {
  materiaId?: string
  /** Só os erros deste item do edital (pela equivalência Tec × edital). */
  itemN?: number
  /** Só os erros desta data em diante (AAAA-MM-DD). */
  desde?: string
  /** Só os erros desta banca (linhas do Log com banca informada; causas marcadas sem ligação a uma linha ficam de fora). */
  banca?: string
}

export interface LinhaCausa {
  causa: CausaErro
  qtd: number
  /** Parte dos erros com causa marcada (0 a 1). */
  parte: number
}

export interface ResumoCausas {
  /** Erros do Log (resolvidas − acertos) dentro do filtro. */
  erros: number
  /** Erros que receberam causa. */
  marcados: number
  /** Erros sem causa informada. */
  semCausa: number
  porCausa: LinhaCausa[]
  /** Causa que mais aparece, só quando há dado suficiente (3 erros marcados e liderança clara). */
  predominante: CausaErro | null
  /** Poucos erros marcados: o padrão ainda pode mudar. */
  provisorio: boolean
}

export const MIN_MARCADOS = 3
export const MARCADOS_CONFIAVEL = 8

/** Padrões das causas, de todas as matérias, de uma matéria ou de um assunto. */
export function resumoDasCausas(e: EstadoApp, f: FiltroCausas = {}): ResumoCausas {
  const resolver = f.itemN !== undefined ? resolvedorDeEquivalencias(e) : null
  const noFiltro = (materiaId: string, topico: string) => {
    if (f.materiaId && materiaId !== f.materiaId) return false
    if (f.itemN !== undefined) return resolver!(materiaId, topico).item?.n === f.itemN
    return true
  }
  const bancaDe = (logId?: string) => (logId ? e.log.find((l) => l.id === logId)?.banca : undefined)
  const mesmaBanca = (b: string | undefined) => !f.banca || semAcento((b ?? '').trim()) === semAcento(f.banca.trim())
  const erros = e.log
    .filter((l) => noFiltro(l.materiaId, l.topico) && (!f.desde || l.data >= f.desde) && mesmaBanca(l.banca))
    .reduce((s, l) => s + Math.max(0, l.resolvidas - l.acertos), 0)
  const soma = new Map<CausaErro, number>()
  let marcados = 0
  for (const c of e.causasErros ?? []) {
    if (!noFiltro(c.materiaId, c.topico)) continue
    if (f.desde && c.data < f.desde) continue
    if (f.banca && !mesmaBanca(bancaDe(c.logId))) continue
    soma.set(c.causa, (soma.get(c.causa) ?? 0) + c.qtd)
    marcados += c.qtd
  }
  const porCausa = CAUSAS.filter((c) => soma.has(c.id))
    .map((c) => ({ causa: c.id, qtd: soma.get(c.id)!, parte: marcados ? soma.get(c.id)! / marcados : 0 }))
    .sort((a, b) => b.qtd - a.qtd)
  const lider = porCausa[0]
  const predominante = lider && marcados >= MIN_MARCADOS && (porCausa.length === 1 || lider.qtd > porCausa[1].qtd) ? lider.causa : null
  return { erros: Math.max(erros, marcados), marcados, semCausa: Math.max(0, erros - marcados), porCausa, predominante, provisorio: marcados < MARCADOS_CONFIAVEL }
}

// ---------------------------------------------------------------- causa provável (sugestão a confirmar)

export type ConfiancaCausa = 'media' | 'baixa'

export interface SugestaoDeCausa {
  materiaId: string
  topico: string
  causa: CausaErro
  confianca: ConfiancaCausa
  /** O que nos registros levou a esta sugestão, em palavras. */
  evidencia: string
  /** Erros do tópico ainda sem causa marcada (os que a confirmação marca). */
  erros: number
}

export const LIMITES_CAUSA = {
  /** Acertos com o campo de chutes informado, no mínimo, para sugerir "chute". */
  minAcertosChute: 5,
  /** Parte dos acertos informados que foi chute. */
  parteChute: 0.3,
  /** Questões mínimas antes e depois da pausa para sugerir "esquecimento". */
  minQuestoes: 10,
  /** Dias entre o trecho bom e o ruim. */
  pausaDias: 14,
  bom: 0.7,
  ruim: 0.5,
  /** Acerto no tópico (com 10+ questões) abaixo do qual a teoria é a hipótese. */
  teoria: 0.45,
  /** Erros recorrentes no caderno de erros para sugerir "confusão". */
  recorrentes: 3,
} as const
const LC = LIMITES_CAUSA
const pctc = (v: number) => `${Math.round(v * 100)}%`

/**
 * Sugere a causa provável dos erros ainda sem causa, por tópico, a partir do que já está nos registros. É só hipótese:
 * a pessoa confirma com um toque (vira uma marcação como as outras) ou ignora. Sem evidência suficiente, nenhuma sugestão.
 *
 * Regras, em ordem (a primeira que bate):
 *  1. Chute: parte grande dos acertos informados como chute → o acerto não mostra conhecimento.
 *  2. Esquecimento: acerto bom num trecho antigo e ruim depois de uma pausa de 14 dias ou mais.
 *  3. Confusão: erros recorrentes no caderno do Tec e acerto mediano (nem baixo, nem alto).
 *  4. Falta de teoria: acerto baixo com 10 questões ou mais, sem trecho bom antes.
 */
export function sugestoesDeCausa(e: EstadoApp): SugestaoDeCausa[] {
  const norm = (t: string) => semAcento(t.trim()).toLowerCase()
  const grupos = new Map<string, { materiaId: string; topico: string; linhas: EstadoApp['log'] }>()
  for (const l of e.log) {
    if (!l.topico.trim() || l.resolvidas <= 0) continue
    const k = `${l.materiaId}|${norm(l.topico)}`
    const g = grupos.get(k) ?? { materiaId: l.materiaId, topico: l.topico.trim(), linhas: [] }
    g.linhas.push(l)
    grupos.set(k, g)
  }
  const marcados = new Map<string, number>()
  for (const c of e.causasErros ?? []) marcados.set(`${c.materiaId}|${norm(c.topico)}`, (marcados.get(`${c.materiaId}|${norm(c.topico)}`) ?? 0) + c.qtd)
  const out: SugestaoDeCausa[] = []
  for (const [k, g] of grupos) {
    const erros = g.linhas.reduce((s, l) => s + Math.max(0, l.resolvidas - l.acertos), 0) - (marcados.get(k) ?? 0)
    if (erros < 1) continue
    const linhas = [...g.linhas].sort((a, b) => a.data.localeCompare(b.data))
    const resolvidas = linhas.reduce((s, l) => s + l.resolvidas, 0)
    const acertos = linhas.reduce((s, l) => s + l.acertos, 0)
    const base = { materiaId: g.materiaId, topico: g.topico, erros }
    // 1. chute
    const inf = linhas.filter((l) => l.chutes !== undefined)
    const acInf = inf.reduce((s, l) => s + l.acertos, 0)
    const chutes = inf.reduce((s, l) => s + (l.chutes ?? 0), 0)
    if (acInf >= LC.minAcertosChute && chutes / acInf >= LC.parteChute) {
      out.push({ ...base, causa: 'chute', confianca: acInf >= 10 ? 'media' : 'baixa', evidencia: `${chutes} de ${acInf} acertos informados foram chute (${pctc(chutes / acInf)}).` })
      continue
    }
    // 2. esquecimento
    const ultima = linhas[linhas.length - 1].data
    const corte = linhas.filter((l) => diasEntre(l.data, ultima) >= LC.pausaDias)
    const depois = linhas.filter((l) => diasEntre(l.data, ultima) < LC.pausaDias)
    const soma = (ls: typeof linhas) => ({ r: ls.reduce((s, l) => s + l.resolvidas, 0), a: ls.reduce((s, l) => s + l.acertos, 0) })
    const ant = soma(corte)
    const dep = soma(depois)
    const intervalo = corte.length && depois.length ? diasEntre(corte[corte.length - 1].data, depois[0].data) : 0
    if (ant.r >= LC.minQuestoes && dep.r >= LC.minQuestoes && intervalo >= LC.pausaDias && ant.a / ant.r >= LC.bom && dep.a / dep.r < LC.ruim) {
      out.push({ ...base, causa: 'esquecimento', confianca: 'media', evidencia: `Acertava ${pctc(ant.a / ant.r)} (${ant.r} questões) e depois de ${intervalo} dias sem o assunto caiu para ${pctc(dep.a / dep.r)} (${dep.r} questões).` })
      continue
    }
    // 3. confusão
    const rec = e.errosTec?.topicos.filter((t) => t.materiaId === g.materiaId && norm(t.topico) === norm(g.topico)).reduce((s, t) => s + t.recorrentes, 0) ?? 0
    const acerto = acertos / resolvidas
    if (rec >= LC.recorrentes && resolvidas >= LC.minQuestoes && acerto >= LC.ruim && acerto < LC.bom) {
      out.push({ ...base, causa: 'confusao', confianca: 'baixa', evidencia: `${rec} erros recorrentes no caderno do Tec, com acerto mediano de ${pctc(acerto)} em ${resolvidas} questões: pode ser conceito confundido.` })
      continue
    }
    // 4. teoria
    if (resolvidas >= LC.minQuestoes && acerto < LC.teoria) {
      out.push({ ...base, causa: 'teoria', confianca: resolvidas >= 20 ? 'media' : 'baixa', evidencia: `Acerto de ${pctc(acerto)} em ${resolvidas} questões, sem um trecho bom antes: o conteúdo provavelmente ainda não está firme.` })
    }
  }
  return out.sort((a, b) => b.erros - a.erros || a.topico.localeCompare(b.topico))
}

/** Aceita a sugestão: marca a causa nos erros do tópico que ainda estavam sem causa. */
export function confirmarSugestaoDeCausa(e: EstadoApp, s: SugestaoDeCausa, hoje: string): EstadoApp {
  return marcarCausa(e, { data: hoje, materiaId: s.materiaId, topico: s.topico, causa: s.causa, qtd: s.erros })
}
