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
import { concursosVivos, estadoDoConcurso } from './quadroConcurso'
import { estruturaDaProva } from './notaSimulada'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { concursosDoEdital, noRecorte } from './edital'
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
  | 'recalculo'

export interface LinhaImpacto {
  tipo: 'escopo' | 'materia' | 'assunto' | 'faixa' | 'ganho' | 'saiu' | 'entrou'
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
  return { assuntos }
}

/** Quadro e regras que mexem no ganho: questões por matéria e peso de cada concurso, regras da nota. A versão do edital e o histórico ficam de fora. */
function fotoDoQuadroEDasRegras(e: EstadoApp): string {
  const quadros = Object.entries(e.quadros ?? {})
    .sort(([x], [y]) => x.localeCompare(y))
    .map(([nome, q]) => [nome, q.materias, q.regras, q.regrasConfirmadas, q.prioridade])
  return JSON.stringify([quadros, e.notaSimulada, e.materias.map((x) => [x.id, x.questoesProva, x.pesoBloco])])
}

/**
 * Contagem do escopo da retificação, além do total do plano: itens do concurso-alvo (os comuns mais os só dele) antes e depois,
 * e os dos outros concursos, que não devem mudar. Sem concurso-alvo, vazio.
 */
function escopoDoConcurso(antes: EstadoApp, depois: EstadoApp, alvo?: string): string {
  if (!alvo) return ''
  const q = (e: EstadoApp, c: string) => noRecorte(e.editalItens, c).length
  const partes = [`No escopo ${alvo}: ${q(antes, alvo)} → ${q(depois, alvo)} itens.`]
  for (const o of concursosDoEdital([...antes.editalItens, ...depois.editalItens]).filter((c) => c !== alvo)) {
    const a = q(antes, o)
    const d = q(depois, o)
    partes.push(a === d ? `${o}: ${a} itens, sem mudança.` : `${o}: ${a} → ${d} itens (o texto não deveria mexer neste concurso: confira).`)
  }
  return `${partes.join(' ')} Total do plano: ${antes.editalItens.length} → ${depois.editalItens.length}. `
}

/**
 * Compara dois estados do mesmo plano (antes e depois de uma prova, edital ou retificação) pelos mesmos
 * cálculos que o app usa nas telas: parte de cada assunto na matéria, raiz/ramos e ganho potencial de pontos.
 *
 * A comparação usa a MESMA população: as partes e o ganho só comparam os assuntos que existem antes e depois. O que
 * entrou ou saiu aparece à parte, com o ganho próprio, para a mudança de escopo não se passar por mudança de incidência.
 * Sem prova contada a divisão entre os itens é provisória (igual para todos): uma mudança nela não é evidência, e a
 * linha diz isso em vez de falar em "aumento de incidência".
 * "Prioridade" aqui é a parte do ganho potencial de cada matéria.
 */
export function impactoDaAtualizacao(antes: EstadoApp, depois: EstadoApp, hoje = hojeISO(), concursoAlvo?: string): ImpactoDaAtualizacao {
  const a = achatar(antes, hoje)
  const d = achatar(depois, hoje)
  const nomeMateria = (id: string) => depois.materias.find((m) => m.id === id)?.nome ?? antes.materias.find((m) => m.id === id)?.nome ?? id
  const linhas: LinhaImpacto[] = []

  const saiu = [...a.assuntos].filter(([k]) => !d.assuntos.has(k)).map(([, v]) => v)
  const entrou = [...d.assuntos].filter(([k]) => !a.assuntos.has(k)).map(([, v]) => v)
  const comuns = [...d.assuntos.keys()].filter((k) => a.assuntos.has(k))
  const medida = (x: Assunto) => x.incidencia.fonte === 'incidencia'
  const provisoriaDa = (materiaId: string) => [...d.assuntos.values()].some((x) => x.materiaId === materiaId && !medida(x))
  const SO_DIVISAO = 'só a divisão provisória entre os itens mudou (a matéria ainda não tem prova contada): não é evidência de que o assunto cai mais ou menos'

  // 0. a população comparada e o que é igual dos dois lados
  const mesmoQuadro = fotoDoQuadroEDasRegras(antes) === fotoDoQuadroEDasRegras(depois)
  const mudouQuadro = !mesmoQuadro
  // O ganho tem dois modos: um quadro só para o plano, ou um por concurso (ver `concursosVivos`). Trocar de modo muda a escala
  // dos pontos (a soma passa a ser ponderada por concurso), então os pontos de antes e de depois deixam de ser comparáveis.
  const modoMudou = (concursosVivos(antes, hoje) === null) !== (concursosVivos(depois, hoje) === null)
  if (saiu.length || entrou.length || !mesmoQuadro || modoMudou) {
    linhas.push({
      tipo: 'escopo',
      titulo: 'População comparada',
      antes: `${a.assuntos.size} assuntos`,
      depois: `${d.assuntos.size} assuntos`,
      motivo: `${escopoDoConcurso(antes, depois, concursoAlvo)}${comuns.length} em comum são comparados; ${entrou.length} novo${entrou.length === 1 ? '' : 's'} e ${saiu.length} retirado${saiu.length === 1 ? '' : 's'} aparecem à parte. Quadro de questões e regras da nota: ${mesmoQuadro ? 'iguais antes e depois' : 'mudaram, e isso também mexe no ganho'}.${modoMudou ? ' Atenção: com esta mudança o plano passa a calcular o ganho por concurso (antes era um quadro só para o plano); os pontos de antes e de depois estão em escalas diferentes e não são comparáveis.' : ''}`,
    })
  }

  // 1. prioridade (parte do ganho potencial) de cada matéria, só dos assuntos que existem dos dois lados
  // A parte de cada matéria é medida na população inteira de cada lado: tirar os assuntos novos do depois (ou os retirados do
  // antes) faria a matéria que ganhou o item parecer encolher e as outras, que não mudaram, parecerem crescer.
  const ganhoPorMateria = (e: { assuntos: Map<string, Assunto> }) => {
    const m = new Map<string, number>()
    let total = 0
    for (const x of e.assuntos.values()) {
      m.set(x.materiaId, (m.get(x.materiaId) ?? 0) + x.ganho)
      total += x.ganho
    }
    return { m, total }
  }
  const ga = ganhoPorMateria(a)
  const gd = ganhoPorMateria(d)
  const materias = new Set([...ga.m.keys(), ...gd.m.keys()])
  const parte = (g: Map<string, number>, total: number, id: string) => (total > 0 ? (g.get(id) ?? 0) / total : 0)
  const tocadas = new Set([...entrou, ...saiu].map((x) => x.materiaId))
  const porItens = (id: string) => depois.materias.find((m) => m.id === id)?.questoesProva === null
  const motivoDaMateria = (id: string, subiu: boolean): string | undefined => {
    // Matéria sem número oficial de questões: a nota estima pelo nº de itens do edital. Um item a mais em outra matéria
    // desloca essa estimativa, sem que o texto da retificação ou a prova tenham dito nada sobre esta matéria.
    if (!tocadas.has(id) && porItens(id) && !mudouQuadro && (entrou.length || saiu.length))
      return 'o texto não alterou esta matéria: a parte dela mudou porque o número de questões é estimado pelo nº de itens do edital e outra matéria ganhou ou perdeu itens (redistribuição da estimativa, não de incidência)'
    const mudancas: { texto: string; delta: number }[] = []
    for (const k of comuns) {
      const x = d.assuntos.get(k)!
      if (x.materiaId !== id) continue
      const delta = x.incidencia.parte - a.assuntos.get(k)!.incidencia.parte
      if (Math.abs(delta) >= 0.02) mudancas.push({ texto: x.item, delta })
    }
    if (provisoriaDa(id)) return mudancas.length ? `${SO_DIVISAO}.` : 'o ganho dos assuntos mudou, mas não a incidência (divisão provisória): foi o domínio ou o quadro'
    const alvo = mudancas.filter((m) => (subiu ? m.delta > 0 : m.delta < 0)).sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta)).slice(0, 2)
    if (!alvo.length) return undefined
    return `${subiu ? 'aumento' : 'queda'} da incidência de ${alvo.map((m) => m.texto).join(' e ')}`
  }
  const porMateria = [...materias]
    .map((id) => ({ id, antes: parte(ga.m, ga.total, id), depois: parte(gd.m, gd.total, id) }))
    .filter((x) => Math.abs(x.depois - x.antes) >= 0.01)
    .sort((p, q) => Math.abs(q.depois - q.antes) - Math.abs(p.depois - p.antes))
    .slice(0, 6)
  for (const x of porMateria) {
    linhas.push({ tipo: 'materia', titulo: nomeMateria(x.id), antes: pct(x.antes), depois: pct(x.depois), motivo: motivoDaMateria(x.id, x.depois > x.antes) })
  }

  // 2. parte de cada assunto na matéria (só os que existem antes e depois)
  const assuntos: { chave: string; x: Assunto; y: Assunto; delta: number }[] = []
  for (const k of comuns) {
    const x = d.assuntos.get(k)!
    const y = a.assuntos.get(k)!
    assuntos.push({ chave: k, x, y, delta: x.incidencia.parte - y.incidencia.parte })
  }
  assuntos
    .filter((s) => Math.abs(s.delta) >= 0.02)
    .sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta))
    .slice(0, 6)
    .forEach((s) =>
      linhas.push({
        tipo: 'assunto',
        titulo: `${nomeMateria(s.x.materiaId)} · ${s.x.item}`,
        antes: `${pct(s.y.incidencia.parte)} da matéria`,
        depois: `${pct(s.x.incidencia.parte)} da matéria`,
        motivo: !medida(s.x)
          ? `${SO_DIVISAO[0].toUpperCase()}${SO_DIVISAO.slice(1)}`
          : s.x.incidencia.contadas === 0
            ? 'não apareceu nas provas contadas'
            : `incidência contada: ${s.y.incidencia.contadas.toFixed(1).replace('.', ',')} → ${s.x.incidencia.contadas.toFixed(1).replace('.', ',')} questões`,
      }),
    )

  // 3. raiz e ramos
  for (const k of comuns) {
    const x = d.assuntos.get(k)!
    const y = a.assuntos.get(k)!
    if (x.faixa !== y.faixa && x.faixa && y.faixa) {
      const nome = (f: string) => (f === 'núcleo' ? 'raiz' : f === 'cauda' ? 'ramos' : 'fora do edital cobrado')
      linhas.push({ tipo: 'faixa', titulo: `${nomeMateria(x.materiaId)} · ${x.item}`, antes: nome(y.faixa), depois: nome(x.faixa) })
    }
  }

  // 4. entrou e saiu das prioridades
  if (saiu.length) {
    const amostra = saiu.slice(0, 4).map((v) => v.item).join('; ')
    linhas.push({ tipo: 'saiu', titulo: `${saiu.length} ${saiu.length === 1 ? 'assunto saiu' : 'assuntos saíram'} das prioridades`, antes: 'no edital', depois: 'fora', motivo: amostra + (saiu.length > 4 ? '…' : '') })
  }
  if (entrou.length) {
    const amostra = entrou.slice(0, 4).map((v) => v.item).join('; ')
    const provisorios = entrou.filter((v) => !medida(v)).length
    linhas.push({
      tipo: 'entrou',
      titulo: `${entrou.length} ${entrou.length === 1 ? 'assunto entrou' : 'assuntos entraram'} nas prioridades`,
      antes: 'fora',
      depois: 'no edital',
      motivo: `${amostra + (entrou.length > 4 ? '…' : '')}${provisorios ? `. Sem prova que o cobrasse: entra com a parte média da matéria e domínio sem dados, uma previsão provisória, não incidência medida` : ''}`,
    })
  }

  // 5. ganho potencial de pontos, separado: mesma população, assuntos novos e assuntos retirados
  const soma = (xs: Iterable<Assunto>) => [...xs].reduce((t, x) => t + x.ganho, 0)
  const ganhoComumAntes = comuns.reduce((t, k) => t + a.assuntos.get(k)!.ganho, 0)
  const ganhoComumDepois = comuns.reduce((t, k) => t + d.assuntos.get(k)!.ganho, 0)
  const alguemProvisorio = comuns.some((k) => !medida(d.assuntos.get(k)!))
  if (Math.abs(ganhoComumDepois - ganhoComumAntes) >= 0.05) {
    linhas.push({
      tipo: 'ganho',
      titulo: 'Ganho potencial dos assuntos que já existiam',
      antes: `${pontos(ganhoComumAntes)} pts`,
      depois: `${pontos(ganhoComumDepois)} pts`,
      motivo: modoMudou
        ? 'mesmos assuntos nos dois lados, mas o cálculo mudou de um quadro só para um por concurso: a diferença é de escala, não de prioridade'
        : alguemProvisorio
          ? 'mesmos assuntos nos dois lados; parte da mudança vem da divisão provisória entre os itens, não de evidência nova'
          : 'mesmos assuntos nos dois lados',
    })
  }
  const ganhoNovos = soma(entrou)
  if (ganhoNovos >= 0.05) {
    linhas.push({
      tipo: 'ganho',
      titulo: 'Ganho potencial dos assuntos novos',
      antes: '0 pts',
      depois: `${pontos(ganhoNovos)} pts`,
      motivo: entrou.some((v) => !medida(v)) ? 'estimativa provisória: assunto novo sem prova contada, com domínio sem dados (o ganho é a distância até a meta)' : 'com a incidência das provas contadas',
    })
  }
  const ganhoSaiu = soma(saiu)
  if (ganhoSaiu >= 0.05) linhas.push({ tipo: 'ganho', titulo: 'Ganho potencial dos assuntos retirados', antes: `${pontos(ganhoSaiu)} pts`, depois: '0 pts', motivo: 'saíram do edital: o ganho deles deixa de contar' })

  // 6. previsão de questões por matéria (motor DPQ) e retorno em pontos por hora, antes e depois (mesma conta das telas)
  const provasMudaram = JSON.stringify((antes.provasAnteriores ?? []).map((p) => [p.id, p.ativa, p.contagens, p.total])) !== JSON.stringify((depois.provasAnteriores ?? []).map((p) => [p.id, p.ativa, p.contagens, p.total]))
  if (provasMudaram) try {
    const vivos = concursosVivos(depois, hoje)
    const cenarios = vivos ? vivos.filter((c) => c.peso > 0).map((c) => ({ rotulo: ` (${c.nome})`, a: estadoDoConcurso(antes, c.nome, hoje), d: estadoDoConcurso(depois, c.nome, hoje) })) : [{ rotulo: '', a: antes, d: depois }]
    const ra = prioridadesDasMaterias(antes, linhasDoGiro(antes), hoje)
    const rd = prioridadesDasMaterias(depois, linhasDoGiro(depois), hoje)
    const fq = (v: number) => v.toFixed(1).replace('.', ',')
    for (const c of cenarios) for (const [id, x] of estruturaDaProva(c.d, hoje).materias) {
      const y = estruturaDaProva(c.a, hoje).materias.get(id)
      if (!y || Math.abs(x.questoes - y.questoes) < 0.5) continue
      linhas.push({ tipo: 'materia', titulo: `${nomeMateria(id)} · questões previstas na prova${c.rotulo}`, antes: fq(y.questoes), depois: fq(x.questoes), motivo: 'previsão do motor único (provas completas, semelhança e recência; divisão igual provisória sem elas)' })
    }
    for (const [id, x] of rd) {
      const y = ra.get(id)
      if (!y || x.foraDaProva || y.foraDaProva || Math.abs(x.porHora - y.porHora) < 0.01) continue
      linhas.push({ tipo: 'ganho', titulo: `${nomeMateria(id)} · retorno em pontos por hora`, antes: `${y.porHora.toFixed(2).replace('.', ',')} pts/h`, depois: `${x.porHora.toFixed(2).replace('.', ',')} pts/h`, motivo: 'ganho esperado até a meta ÷ horas até reavaliar; estimativa, não garantia' })
    }
  } catch {
    // o relatório nunca derruba a atualização
  }

  const semMudanca = linhas.length === 0
  return {
    linhas,
    semMudanca,
    resumo: semMudanca ? 'Nenhuma prioridade mudou o bastante para aparecer aqui.' : `${linhas.length} ${linhas.length === 1 ? 'mudança' : 'mudanças'} nas prioridades.`,
  }
}
