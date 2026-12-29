// Quadro de provas do assistente "Importar edital": as questões de cada matéria já vêm preenchidas pelo motor único (dpq.ts):
//  1) o número do edital (matéria ou total do bloco, lido do texto ou trazido pela IA) vale e nunca é sobrescrito;
//  2) o que o edital não numera é previsto pelas provas anteriores COMPLETAS (as do rascunho, as deste plano e as de outros
//     planos, ligadas ao edital pelo texto), com peso por semelhança, qualidade e recência;
//  3) sem provas completas, divisão igual do que sobra do total do bloco, marcada PROVISÓRIA;
//  4) sem total oficial do bloco, NENHUM número é inventado: a matéria fica sem número, com o aviso do que falta.
// Nunca se estima por quantidade de itens, nem se inventa total de prova (o antigo "60 questões, um terço de gerais" saiu).
// O que a pessoa digitou ou o que o edital trouxe nunca é sobrescrito; o resto é refeito a cada mudança. O app não chama IA.

import { hojeISO } from './datas'
import { fontesDeProvas, religarProva } from './reaproveitarProvas'
import { indiceDoEdital } from './centralProvas'
import { semAcento, sugerirQuadro, type MateriaRascunho, type Rascunho } from './importacao'
import { calcularDpq, type ProvaDpq, type SaidaDpq } from './dpq'
import { exameDaProva } from './dpqProvas'
import { chaveDaProva, chaveItem, criterioPadrao, pesoDaProva, type ProvaAnterior } from './provasAnteriores'
import { criterioDoPlano } from './incidencia'
import type { Cofre } from './planos'
import type { EstadoApp, ItemEdital, Materia } from './tipos'

export type OrigemSugerida = 'provas' | 'fraca' | 'neutro' | 'desconhecido'
// 'itens' e 'plausivel' são legado de rascunhos salvos antes do motor único: contam como sugestão e são refeitos.
const SUGERIDAS: (string | undefined)[] = ['provas', 'fraca', 'neutro', 'desconhecido', 'itens', 'plausivel']
const ehSugestao = (m: MateriaRascunho) => m.questoes === null || SUGERIDAS.includes(m.origemQuestoes)

/** Uma prova anterior ligada ao rascunho: só as questões que casaram com algum item (contagem PARCIAL, não a prova inteira). */
export interface ProvaLigada {
  /** Ficha da prova, para o motor pesar por semelhança e recência (ausente = sem ficha). */
  ficha?: { id: string; rotulo: string; data: string; banca: string; orgao: string; cargo: string; especialidade?: string; exame: string; foraEscopo: number; ativa?: boolean }
  /** Peso da prova (mesma banca, cargo e órgão, recência). */
  peso: number
  /** Total de questões da prova pela ficha (null = não informado). */
  total: number | null
  /** Questões ligadas, por matéria (nome sem acento), ponderadas pela confiança da ligação. */
  porMateria: Map<string, number>
  /** Quantas questões da prova casaram com algum item (sem ponderar): se chega perto do total, a prova está completa. */
  ligadas: number
  /** Questões ligadas por matéria, sem ponderar (para ler a estrutura da prova por bloco). */
  bruta: Map<string, number>
}

export interface EvidenciaDasProvas {
  provas: ProvaLigada[]
  /** Concurso-alvo (para a semelhança) e a data de referência do cálculo. */
  alvo?: { banca: string; orgao: string; cargo: string }
  hoje?: string
}

const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)

/** Estado só para ligar provas: as matérias e itens do rascunho, na ordem. */
function destinoDoRascunho(base: EstadoApp, r: Rascunho): { destino: EstadoApp; nomePorId: Map<string, string> } {
  const nomePorId = new Map<string, string>()
  const materias: Materia[] = []
  const itens: ItemEdital[] = []
  let n = 0
  r.materias.forEach((m, k) => {
    const id = `rascunho-${k}`
    nomePorId.set(id, m.nome)
    materias.push({ ...(base.materias[0] ?? ({} as Materia)), id, nome: m.nome })
    for (const it of m.itens) itens.push({ n: ++n, bloco: m.bloco, materiaId: id, item: it.texto, edital: '', nivel: it.nivel })
  })
  return { destino: { ...base, materias, editalItens: itens }, nomePorId }
}

/**
 * O que as provas já importadas dizem de cada matéria do rascunho: a incidência já contada no rascunho e as provas deste plano
 * e de outros planos, religadas aos itens do rascunho pelo texto (a ligação definitiva é feita depois de salvar, na Central).
 * A mesma prova que aparece em dois planos conta uma vez. Peso maior para mesma banca, cargo e órgão e para as mais recentes.
 */
export function evidenciaDasProvas(r: Rascunho, estado: EstadoApp, cofre: Cofre, hoje = hojeISO()): EvidenciaDasProvas {
  const provas: ProvaLigada[] = []
  // provas deste rascunho: cada uma com a ficha e as contagens por matéria + item
  const proprias = (r.provas ?? []).filter((p) => !p.semDados)
  const nomeDe = new Map<string, string>()
  for (const m of r.materias) for (const it of m.itens) nomeDe.set(chaveItem(m.nome, it.texto), semAcento(m.nome))
  for (const p of proprias) {
    const bruta = new Map<string, number>()
    for (const [k, q] of Object.entries(p.contagens)) {
      const nome = nomeDe.get(k)
      if (nome && q > 0) bruta.set(nome, (bruta.get(nome) ?? 0) + q)
    }
    if (!bruta.size) continue
    const ligadas = soma([...bruta.values()])
    provas.push({
      ficha: { id: p.id, rotulo: [p.concurso, p.cargo, p.banca, p.data].filter(Boolean).join(' · ') || 'Prova do rascunho', data: p.data, banca: p.banca, orgao: p.orgao, cargo: p.cargo, especialidade: p.especialidade, exame: exameDaProva({ ...p, contagens: {} } as ProvaAnterior), foraEscopo: 0 },
      peso: 1,
      total: p.total && p.total > 0 ? p.total : null,
      porMateria: bruta,
      bruta,
      ligadas,
    })
  }

  const vistas = new Set<string>()
  const fontes: { origem: EstadoApp; provas: ProvaAnterior[] }[] = []
  const doPlano = (estado.provasAnteriores ?? []).filter((p) => !p.semDados && Object.values(p.contagens).some((q) => q > 0))
  if (doPlano.length) fontes.push({ origem: estado, provas: doPlano })
  fontes.push(...fontesDeProvas(cofre).map((f) => ({ origem: f.plano, provas: f.provas })))
  if (fontes.length && r.materias.length) {
    const { destino, nomePorId } = destinoDoRascunho(estado, r)
    const indice = indiceDoEdital(destino)
    const base = criterioDoPlano(estado, r.banca, hoje)
    const criterio = { ...criterioPadrao(r.banca), semelhanca: true, recencia: true, alvo: { ...base.alvo, banca: r.banca || base.alvo.banca } }
    const materiaDoN = new Map(destino.editalItens.map((i) => [i.n, semAcento(nomePorId.get(i.materiaId) ?? '')]))
    for (const f of fontes)
      for (const p of f.provas) {
        const chave = p.hash || chaveDaProva(p)
        if (vistas.has(chave)) continue
        vistas.add(chave)
        const peso = pesoDaProva(p, criterio, hoje).peso
        const porMateria = new Map<string, number>()
        const bruta = new Map<string, number>()
        let ligadas = 0
        for (const l of religarProva(destino, f.origem, p, indice).linhas) {
          if (l.n === null) continue
          const nome = materiaDoN.get(l.n) ?? ''
          porMateria.set(nome, (porMateria.get(nome) ?? 0) + l.questoes * Math.max(0.3, l.confianca))
          bruta.set(nome, (bruta.get(nome) ?? 0) + l.questoes)
          ligadas += l.questoes
        }
        if (porMateria.size)
          provas.push({
            ficha: { id: p.id, rotulo: [p.concurso, p.cargo, p.banca, p.data].filter((x) => x.trim()).join(' · ') || 'Prova sem ficha', data: p.data, banca: p.banca, orgao: p.orgao, cargo: p.cargo, especialidade: p.especialidade, exame: exameDaProva(p), foraEscopo: p.semClassificacao?.foraEscopo ?? 0, ativa: p.ativa },
            peso,
            total: p.total && p.total > 0 ? p.total : null,
            porMateria,
            bruta,
            ligadas,
          })
      }
  }
  return { provas, alvo: { banca: r.banca || estado.criterioProvas?.alvo.banca || '', orgao: criterioDoPlano(estado, r.banca, hoje).alvo.orgao, cargo: criterioDoPlano(estado, r.banca, hoje).alvo.cargo }, hoje }
}

/** Totais de bloco que o edital trouxe: do texto do quadro e das regras lidas pela IA. */
export function totaisDoEdital(r: Rascunho, fonte: string): Map<string, number> {
  const out = new Map<string, number>()
  const blocos = new Set(r.materias.map((m) => m.bloco).filter(Boolean))
  if (fonte) {
    const q = sugerirQuadro(fonte, r.materias)
    for (const b of blocos) {
      const x = q.get(semAcento(b))
      if (x) out.set(semAcento(b), x.questoes)
    }
  }
  for (const [nome, b] of Object.entries(r.regras?.blocos ?? {})) {
    const alvo = [...blocos].find((x) => semAcento(x) === semAcento(nome) || semAcento(x).includes(semAcento(nome)) || semAcento(nome).includes(semAcento(x)))
    if (alvo && b?.questoes && b.questoes > 0 && !out.has(semAcento(alvo))) out.set(semAcento(alvo), Math.round(b.questoes))
  }
  return out
}

export interface DetalheDoBloco {
  bloco: string
  /** Total OFICIAL do bloco (do edital); null = desconhecido, e então nenhum número é inventado. */
  total: number | null
  dpq: SaidaDpq
  /** Cenário que a pessoa pode ESCOLHER (nunca aplicado sozinho): o tamanho do bloco na prova completa mais recente. */
  cenario: { total: number; prova: string } | null
}

const nomeId = (m: MateriaRascunho) => semAcento(m.nome)

/** Prova ligada → entrada do motor, só com as matérias do bloco. */
function provaParaMotor(p: ProvaLigada, nomes: string[], k: number): ProvaDpq {
  const f = p.ficha
  const porMateria: Record<string, number> = {}
  for (const n of nomes) porMateria[n] = p.bruta.get(n) ?? 0
  return {
    id: f?.id ?? `ligada-${k}`,
    rotulo: f?.rotulo ?? 'Prova sem ficha',
    data: f?.data ?? '',
    banca: f?.banca ?? '',
    orgao: f?.orgao ?? '',
    cargo: f?.cargo ?? '',
    especialidade: f?.especialidade,
    total: p.total,
    porMateria,
    classificadas: p.ligadas,
    foraEscopo: f?.foraEscopo ?? 0,
    ativa: f?.ativa,
    exame: f?.exame ?? f?.id ?? `ligada-${k}`,
  }
}

/**
 * Preenche as questões das matérias que ainda não têm número do edital nem digitado, pelo motor único (dpq.ts). Função pura e
 * idempotente: o que está marcado 'edital' ou 'digitado' fica como está, e o resto é recalculado a partir disso.
 * Devolve também, por bloco, o resultado completo do motor (para "Como foi calculado?").
 */
export function resolverQuadro(materias: MateriaRascunho[], opc: { fonte: string; r: Rascunho; provas: EvidenciaDasProvas }): { materias: MateriaRascunho[]; blocos: DetalheDoBloco[] } {
  const texto = opc.fonte ? sugerirQuadro(opc.fonte, materias) : new Map()
  // 1) o que o edital diz de cada matéria; número já existente sem marca vira do edital (veio da IA) ou digitado
  let base = materias.map((m) => {
    const q = texto.get(semAcento(m.nome))
    if (q && (m.questoes === null || ehSugestao(m))) return { ...m, questoes: q.questoes, peso: q.peso ?? m.peso, origemQuestoes: 'edital' as const }
    if (m.questoes !== null && !m.origemQuestoes) return { ...m, origemQuestoes: 'edital' as const }
    if (m.questoes === null && m.origemQuestoes) return { ...m, origemQuestoes: undefined }
    return m
  })
  const grupos = [...new Set(base.map((m) => m.bloco))]
  const totaisEdital = totaisDoEdital({ ...opc.r, materias: base }, opc.fonte)
  const ev = opc.provas
  const detalhes: DetalheDoBloco[] = []

  for (const g of grupos) {
    const total = g && totaisEdital.has(semAcento(g)) ? totaisEdital.get(semAcento(g))! : null
    const doBloco = base.filter((m) => m.bloco === g)
    const fixas = doBloco.filter((m) => !ehSugestao(m))
    const livres = doBloco.filter(ehSugestao)
    const nomes = doBloco.map(nomeId)
    const provas = ev.provas.map((p, k) => provaParaMotor(p, nomes, k))
    const dpq = calcularDpq({
      alvo: ev.alvo ?? { banca: opc.r.banca, orgao: '', cargo: '' },
      hoje: ev.hoje ?? hojeISO(),
      total,
      fixas: Object.fromEntries(fixas.map((m) => [nomeId(m), { valor: m.questoes ?? 0, origem: m.origemQuestoes === 'digitado' ? ('manual' as const) : ('oficial' as const) }])),
      livres: livres.map((m) => ({ id: nomeId(m), nome: m.nome })),
      materias: doBloco.map((m) => ({ id: nomeId(m), nome: m.nome })),
      provas,
    })
    // cenário (escolha da pessoa): tamanho do bloco na prova completa mais recente
    let cenario: DetalheDoBloco['cenario'] = null
    if (total === null) {
      const usadas = dpq.provas.filter((u) => u.usada).sort((a, b) => b.data.localeCompare(a.data))
      const mais = usadas[0]
      const prova = mais && provas.find((p) => p.id === mais.id)
      if (prova) {
        const n = Math.round(nomes.reduce((acc, id) => acc + (prova.porMateria[id] ?? 0), 0))
        if (n > 0) cenario = { total: n, prova: mais.rotulo }
      }
    }
    detalhes.push({ bloco: g, total, dpq, cenario })
    const nova = new Map<string, Partial<MateriaRascunho>>()
    for (const m of livres) {
      const l = dpq.linhas.find((x) => x.id === nomeId(m))
      if (!l) continue
      const origem: OrigemSugerida = l.origem === 'previsto' ? (l.confianca === 'alta' || l.confianca === 'media' ? 'provas' : 'fraca') : l.origem === 'provisorio' ? 'neutro' : 'desconhecido'
      nova.set(m.nome, { questoes: l.inteiro, origemQuestoes: origem, esperado: l.esperado, participacao: l.participacao })
    }
    base = base.map((m) => (nova.has(m.nome) ? { ...m, ...nova.get(m.nome) } : m))
  }
  return { materias: base, blocos: detalhes }
}

export const preencherQuadro = (materias: MateriaRascunho[], opc: { fonte: string; r: Rascunho; provas: EvidenciaDasProvas }): MateriaRascunho[] => resolverQuadro(materias, opc).materias

/** Texto curto da origem de cada número, para a tela. */
export const ROTULO_ORIGEM_QUESTOES: Record<NonNullable<MateriaRascunho['origemQuestoes']>, string> = {
  edital: 'do edital',
  digitado: 'digitado por você',
  provas: 'previsto pelas provas',
  fraca: 'previsão fraca, poucas provas',
  neutro: 'provisório, divisão igual',
  desconhecido: 'sem total do bloco',
  itens: 'antigo (pelos itens), será refeito',
  plausivel: 'antigo (sugestão), será refeito',
}

/** Explicação completa de cada origem (dica ao passar o mouse). */
export const EXPLICA_ORIGEM_QUESTOES: Record<NonNullable<MateriaRascunho['origemQuestoes']>, string> = {
  edital: 'O número vem do edital.',
  digitado: 'Você digitou este número; o app não o altera.',
  provas: 'Previsto pelas provas anteriores completas já importadas (semelhança, qualidade e recência). É uma sugestão.',
  fraca: 'Há poucas provas completas, então a previsão tem baixa confiança. É uma sugestão.',
  neutro: 'Nenhuma prova completa comprova a proporção: divisão igual do que sobra do total do bloco. Não é previsão empírica.',
  desconhecido: 'O edital não deu o total do bloco e o app não inventa um. Informe o total (ele está no edital) ou escolha um cenário.',
  itens: 'Número de uma versão antiga do app, calculado pelos itens do edital. É refeito sozinho.',
  plausivel: 'Número de uma versão antiga do app (prova de 60 questões presumida). É refeito sozinho.',
}
