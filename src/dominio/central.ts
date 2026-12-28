// Central de Inteligência: o que o app sabe sobre o concurso (editais, retificações, provas anteriores,
// regras de pontuação) e de onde veio. Reúne o que já existe (Importar edital, Pontos da prova, Tec × edital,
// Nota simulada) sem repetir telas; aqui ficam só os registros novos, num campo opcional do plano:
//
//   EstadoApp.central = { v: 1, eventos, versoes, ultimoN }
//
// Reversível: nenhum campo antigo muda de forma. Um app que não conhece `central` simplesmente a ignora, e
// apagar o campo devolve o plano ao que era (as provas só ganham campos opcionais).

import { hojeISO } from './datas'
import { assuntosDoEstado, type Assunto } from './dominioAssunto'
import type { EstadoApp } from './tipos'

export const VERSAO_CENTRAL = 1
const MAX_EVENTOS = 300

export type TipoDeEvento =
  | 'prova'
  | 'prova-removida'
  | 'prova-corrigida'
  | 'prova-ativada'
  | 'gabarito'
  | 'reprocesso'
  | 'edital'
  | 'retificacao'
  | 'versao'
  | 'criterio'

export interface LinhaImpacto {
  tipo: 'materia' | 'assunto' | 'faixa' | 'ganho' | 'saiu' | 'entrou'
  titulo: string
  antes: string
  depois: string
  motivo?: string
}

export interface EventoCentral {
  id: string
  /** ISO. */
  em: string
  tipo: TipoDeEvento
  titulo: string
  detalhe?: string
  /** De onde veio a informação (arquivo, link, "colado", IA…). */
  fonte?: string
  /** O que mudou nas prioridades por causa deste evento. */
  impacto?: LinhaImpacto[]
}

export interface ItemDaVersao {
  materia: string
  texto: string
}

export interface VersaoEdital {
  id: string
  numero: number
  rotulo: string
  tipo: 'edital' | 'retificacao'
  /** Concurso do plano a que a retificação se aplicou (ausente = o plano inteiro). */
  concurso?: string
  /** Data de publicação do documento (AAAA-MM-DD), quando a pessoa informa. */
  publicadoEm: string
  /** ISO de quando entrou no plano. */
  aplicadoEm: string
  fonte: string
  anteriorId: string | null
  resumo: { adicionados: number; removidos: number; alterados: number; materiasNovas: number; materiasRetiradas: number }
  /** Os itens do edital nesta versão (para comparar com a próxima). */
  itens: ItemDaVersao[]
  /** Questões e peso de cada matéria na versão (quadro de provas). */
  quadro?: Record<string, { questoes: number | null; peso: number | null }>
  dataProva?: string
}

export interface DadosCentral {
  v: 1
  eventos: EventoCentral[]
  versoes: VersaoEdital[]
  /** Maior nº de item de edital já usado: nunca se reaproveita o número de um assunto retirado. */
  ultimoN?: number
}

export const centralVazia = (): DadosCentral => ({ v: VERSAO_CENTRAL, eventos: [], versoes: [] })
export const centralDe = (e: Pick<EstadoApp, 'central'>): DadosCentral => e.central ?? centralVazia()

let contador = 0
const novoId = (prefixo: string) => `${prefixo}-${Date.now().toString(36)}-${(contador++).toString(36)}`

export function comEvento(e: EstadoApp, ev: Omit<EventoCentral, 'id' | 'em'> & { em?: string }): EstadoApp {
  const c = centralDe(e)
  const evento: EventoCentral = { ...ev, id: novoId('ev'), em: ev.em ?? new Date().toISOString() }
  return { ...e, central: { ...c, eventos: [evento, ...c.eventos].slice(0, MAX_EVENTOS) } }
}

/** Marca de um texto: a mesma entrada, escrita com outros espaços ou maiúsculas, dá a mesma marca (FNV-1a de 32 bits). */
export function hashDoTexto(texto: string): string {
  const t = texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
  let h = 0x811c9dc5
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

// ---------------------------------------------------------------- impacto da atualização

export interface ImpactoDaAtualizacao {
  linhas: LinhaImpacto[]
  resumo: string
  semMudanca: boolean
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const pontos = (v: number) => v.toFixed(1).replace('.', ',')
const chaveDoAssunto = (a: Assunto) => `${a.materiaId}|${a.n}`

function achatar(e: EstadoApp, hoje: string) {
  const m = assuntosDoEstado(e, hoje)
  const assuntos = new Map<string, Assunto>()
  for (const d of m.values()) for (const a of d.assuntos) assuntos.set(chaveDoAssunto(a), a)
  const ganhoPorMateria = new Map<string, number>()
  let ganho = 0
  for (const a of assuntos.values()) {
    ganhoPorMateria.set(a.materiaId, (ganhoPorMateria.get(a.materiaId) ?? 0) + a.ganho)
    ganho += a.ganho
  }
  return { assuntos, ganhoPorMateria, ganho }
}

/**
 * Compara dois estados do mesmo plano (antes e depois de uma prova, edital ou retificação) pelos mesmos
 * cálculos que o app usa nas telas: parte de cada assunto na matéria, raiz/ramos e ganho potencial de pontos.
 * "Prioridade" aqui é a parte do ganho potencial de cada matéria.
 */
export function impactoDaAtualizacao(antes: EstadoApp, depois: EstadoApp, hoje = hojeISO()): ImpactoDaAtualizacao {
  const a = achatar(antes, hoje)
  const d = achatar(depois, hoje)
  const nomeMateria = (id: string) => depois.materias.find((m) => m.id === id)?.nome ?? antes.materias.find((m) => m.id === id)?.nome ?? id
  const linhas: LinhaImpacto[] = []

  // 1. prioridade (parte do ganho potencial) de cada matéria
  const materias = new Set([...a.ganhoPorMateria.keys(), ...d.ganhoPorMateria.keys()])
  const parte = (g: Map<string, number>, total: number, id: string) => (total > 0 ? (g.get(id) ?? 0) / total : 0)
  const motivoDaMateria = (id: string, subiu: boolean): string | undefined => {
    const mudancas: { texto: string; delta: number }[] = []
    for (const [k, x] of d.assuntos) {
      if (x.materiaId !== id) continue
      const y = a.assuntos.get(k)
      const delta = x.incidencia.parte - (y?.incidencia.parte ?? 0)
      if (Math.abs(delta) >= 0.02) mudancas.push({ texto: x.item, delta })
    }
    const alvo = mudancas.filter((m) => (subiu ? m.delta > 0 : m.delta < 0)).sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta)).slice(0, 2)
    if (!alvo.length) return undefined
    return `${subiu ? 'aumento' : 'queda'} da incidência de ${alvo.map((m) => m.texto).join(' e ')}`
  }
  const porMateria = [...materias]
    .map((id) => ({ id, antes: parte(a.ganhoPorMateria, a.ganho, id), depois: parte(d.ganhoPorMateria, d.ganho, id) }))
    .filter((x) => Math.abs(x.depois - x.antes) >= 0.01)
    .sort((p, q) => Math.abs(q.depois - q.antes) - Math.abs(p.depois - p.antes))
    .slice(0, 6)
  for (const x of porMateria) {
    linhas.push({ tipo: 'materia', titulo: nomeMateria(x.id), antes: pct(x.antes), depois: pct(x.depois), motivo: motivoDaMateria(x.id, x.depois > x.antes) })
  }

  // 2. parte de cada assunto na matéria
  const assuntos: { chave: string; x: Assunto; y: Assunto | undefined; delta: number }[] = []
  for (const [k, x] of d.assuntos) {
    const y = a.assuntos.get(k)
    if (y) assuntos.push({ chave: k, x, y, delta: x.incidencia.parte - y.incidencia.parte })
  }
  assuntos
    .filter((s) => Math.abs(s.delta) >= 0.02)
    .sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta))
    .slice(0, 6)
    .forEach((s) =>
      linhas.push({
        tipo: 'assunto',
        titulo: `${nomeMateria(s.x.materiaId)} · ${s.x.item}`,
        antes: `${pct(s.y!.incidencia.parte)} da matéria`,
        depois: `${pct(s.x.incidencia.parte)} da matéria`,
        motivo:
          s.x.incidencia.fonte !== 'incidencia'
            ? 'a matéria ainda não tem prova contada: divisão provisória'
            : s.x.incidencia.contadas === 0
              ? 'não apareceu nas provas contadas'
              : `incidência contada: ${s.y!.incidencia.contadas.toFixed(1).replace('.', ',')} → ${s.x.incidencia.contadas.toFixed(1).replace('.', ',')} questões`,
      }),
    )

  // 3. raiz e ramos
  for (const [k, x] of d.assuntos) {
    const y = a.assuntos.get(k)
    if (y && x.faixa !== y.faixa && x.faixa && y.faixa) {
      const nome = (f: string) => (f === 'núcleo' ? 'raiz' : f === 'cauda' ? 'ramos' : 'fora do edital cobrado')
      linhas.push({ tipo: 'faixa', titulo: `${nomeMateria(x.materiaId)} · ${x.item}`, antes: nome(y.faixa), depois: nome(x.faixa) })
    }
  }

  // 4. entrou e saiu das prioridades
  const saiu = [...a.assuntos].filter(([k]) => !d.assuntos.has(k)).map(([, v]) => v)
  const entrou = [...d.assuntos].filter(([k]) => !a.assuntos.has(k)).map(([, v]) => v)
  if (saiu.length) {
    const amostra = saiu.slice(0, 4).map((v) => v.item).join('; ')
    linhas.push({ tipo: 'saiu', titulo: `${saiu.length} ${saiu.length === 1 ? 'assunto saiu' : 'assuntos saíram'} das prioridades`, antes: 'no edital', depois: 'fora', motivo: amostra + (saiu.length > 4 ? '…' : '') })
  }
  if (entrou.length) {
    const amostra = entrou.slice(0, 4).map((v) => v.item).join('; ')
    linhas.push({ tipo: 'entrou', titulo: `${entrou.length} ${entrou.length === 1 ? 'assunto entrou' : 'assuntos entraram'} nas prioridades`, antes: 'fora', depois: 'no edital', motivo: amostra + (entrou.length > 4 ? '…' : '') })
  }

  // 5. ganho potencial de pontos
  if (Math.abs(d.ganho - a.ganho) >= 0.05) {
    linhas.push({ tipo: 'ganho', titulo: 'Ganho potencial de pontos', antes: `${pontos(a.ganho)} pts`, depois: `${pontos(d.ganho)} pts` })
  }

  const semMudanca = linhas.length === 0
  return {
    linhas,
    semMudanca,
    resumo: semMudanca ? 'Nenhuma prioridade mudou o bastante para aparecer aqui.' : `${linhas.length} ${linhas.length === 1 ? 'mudança' : 'mudanças'} nas prioridades.`,
  }
}
