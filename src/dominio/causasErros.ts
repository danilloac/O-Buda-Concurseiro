import { resolvedorDeEquivalencias } from './equivalencia'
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
  const erros = e.log.filter((l) => noFiltro(l.materiaId, l.topico)).reduce((s, l) => s + Math.max(0, l.resolvidas - l.acertos), 0)
  const soma = new Map<CausaErro, number>()
  let marcados = 0
  for (const c of e.causasErros ?? []) {
    if (!noFiltro(c.materiaId, c.topico)) continue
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
