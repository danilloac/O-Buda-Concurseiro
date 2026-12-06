// Cartões das provas na tela Hoje: contagem de dias para edital com data e
// mensagens para os momentos em que a contagem não ajuda (pré-edital, véspera,
// dia da prova e os dois dias de descanso depois dela).
import { contagemRegressiva, diasEntre } from './datas'
import type { Prova } from './tipos'

export type Fase = 'pre-edital' | 'contagem' | 'vespera' | 'dia' | 'descanso'

export interface CartaoProva {
  id: string
  nome: string
  fase: Fase
  /** Dias até a prova (só na fase contagem). */
  dias?: number
  /** Texto curto abaixo dos dias, ou o rótulo da fase. */
  sub: string
  /** Mensagem do cartão nas fases sem contagem. */
  titulo?: string
  mensagem?: string
}

/** Dias de descanso depois da prova em que o cartão ainda aparece. */
export const DIAS_DESCANSO = 2

const PRE_EDITAL: [string, string][] = [
  ['Quem estuda antes do edital chega na frente', 'Cada tópico que você fecha agora é um a menos quando o edital sair.'],
  ['O edital vai sair. Você vai estar pronto', 'Pré-edital é base: constância hoje vira vantagem amanhã.'],
  ['Sem data ainda, mas com rumo', 'Estude como se a prova fosse logo. Quando sair, é só ajustar.'],
  ['A aprovação começa antes do edital', 'Pouco todo dia vale mais que muito de vez em quando.'],
  ['Foco no processo', 'Você não controla quando o edital sai. Controla o que estuda hoje.'],
]

const DIA_DA_PROVA: [string, string][] = [
  ['É hoje! Você se preparou para isso', 'Confie no que estudou, leia com calma e vá questão por questão.'],
  ['Dia de colher o que plantou', 'Respire fundo, faça primeiro o que sabe e volte às difíceis depois.'],
  ['Hoje é o seu dia', 'Cada hora de estudo está com você nessa prova. Vai com tudo!'],
]

const DESCANSO: [string, string][] = [
  ['Prova feita. Agora, descanse', 'Você merece. Durma bem, saia, desligue. O estudo espera um pouco.'],
  ['Missão cumprida', 'Descansar também faz parte da aprovação. Recarregue antes do próximo passo.'],
]

/** Escolhe uma mensagem que muda de um dia para o outro, mas fica igual o dia todo. */
function doDia(lista: [string, string][], hoje: string, semente = ''): [string, string] {
  let h = 0
  for (const c of hoje + semente) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return lista[h % lista.length]
}

function rotulo(p: Prova): string {
  return p.banca.trim() ? `${p.nome} · ${p.banca}` : p.nome
}

/** Cartão de uma prova hoje, ou null quando a prova passou há mais de dois dias. */
export function cartaoDaProva(p: Prova, hoje: string): CartaoProva | null {
  const base = { id: p.id, nome: rotulo(p) }
  if (!p.data) {
    const [titulo, mensagem] = doDia(PRE_EDITAL, hoje, p.id)
    return { ...base, fase: 'pre-edital', sub: 'Pré-edital', titulo, mensagem }
  }
  const dias = diasEntre(hoje, p.data)
  if (dias > 1) return { ...base, fase: 'contagem', dias, sub: contagemRegressiva(p.data, hoje).texto }
  if (dias === 1)
    return { ...base, fase: 'vespera', sub: 'Amanhã', titulo: 'Boa prova!', mensagem: 'Revise pouco, durma cedo e separe documento e caneta. Amanhã é com você.' }
  if (dias === 0) {
    const [titulo, mensagem] = doDia(DIA_DA_PROVA, hoje, p.id)
    return { ...base, fase: 'dia', sub: 'Hoje', titulo, mensagem }
  }
  if (-dias <= DIAS_DESCANSO) {
    const [titulo, mensagem] = doDia(DESCANSO, hoje, p.id)
    return { ...base, fase: 'descanso', sub: 'Descanso', titulo, mensagem }
  }
  return null
}

const ORDEM: Record<Fase, number> = { dia: 0, vespera: 1, descanso: 2, contagem: 3, 'pre-edital': 4 }

function termos(t: string): string {
  return ` ${t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
}

/** A prova é do plano quando o nome dela aparece no nome do plano (ou o contrário). Ex.: "TRT 4" e "TRT 4 — Analista TI". */
export function provaDoPlano(p: Prova, concurso: string): boolean {
  const a = termos(p.nome)
  const b = termos(concurso)
  if (!a.trim() || !b.trim()) return false
  return b.includes(a) || a.includes(b)
}

/** A prova aparece na Hoje? A escolha da pessoa manda; sem escolha, vale o nome (ou todas, se o plano não tem nome). */
export function provaNaHoje(p: Prova, concurso: string): boolean {
  if (typeof p.naHoje === 'boolean') return p.naHoje
  return !concurso.trim() || provaDoPlano(p, concurso)
}

/** Provas que aparecem na tela Hoje. */
export function provasDoPlano(provas: Prova[], concurso: string): Prova[] {
  return provas.filter((p) => provaNaHoje(p, concurso))
}

/**
 * Cartões do topo da tela Hoje, só das provas do plano ativo. Os de mensagem do dia (prova,
 * véspera, descanso) vêm primeiro, depois a contagem e por fim os pré-editais. Sem prova do
 * plano cadastrada, o plano está em pré-edital e ganha um cartão só com a mensagem.
 */
export function cartoesDasProvas(todas: Prova[], hoje: string, concurso = ''): CartaoProva[] {
  const provas = provasDoPlano(todas, concurso)
  if (provas.length === 0) {
    const [titulo, mensagem] = doDia(PRE_EDITAL, hoje)
    return [{ id: 'pre-edital', nome: concurso.trim() || 'Seu concurso', fase: 'pre-edital', sub: 'Pré-edital', titulo, mensagem }]
  }
  return provas
    .map((p) => cartaoDaProva(p, hoje))
    .filter((c): c is CartaoProva => c !== null)
    .sort((a, b) => ORDEM[a.fase] - ORDEM[b.fase] || (a.dias ?? 0) - (b.dias ?? 0))
}
