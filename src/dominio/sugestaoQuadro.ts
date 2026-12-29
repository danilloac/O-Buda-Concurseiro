// Quadro de provas do assistente "Importar edital": as questões de cada matéria já vêm preenchidas, nesta ordem:
//  1) o número do edital (matéria ou total do bloco, lido do texto ou trazido pela IA);
//  2) sem ele, o previsto pelas provas anteriores (as do rascunho, as deste plano e as de outros planos, que serão ligadas
//     ao edital pelo texto), com mais peso para mesma banca e recentes;
//  3) sem edital e sem provas, uma sugestão plausível pelos itens.
// O que a pessoa digitou ou o que o edital trouxe nunca é sobrescrito; o resto é refeito a cada mudança. O app não chama IA.

import { hojeISO } from './datas'
import { fontesDeProvas, religarProva } from './reaproveitarProvas'
import { indiceDoEdital } from './centralProvas'
import { forcaDaMateria, repartirInteiro, semAcento, sugerirQuadro, type MateriaRascunho, type Rascunho } from './importacao'
import { criterioPadrao, pesoDaProva, type ProvaAnterior } from './provasAnteriores'
import type { Cofre } from './planos'
import type { EstadoApp, ItemEdital, Materia } from './tipos'

/** Total plausível de questões da prova objetiva quando nada mais diz (provas de analista costumam ter perto de 60). */
export const TOTAL_PLAUSIVEL = 60

export type OrigemSugerida = 'provas' | 'itens' | 'plausivel'
const SUGERIDAS: (string | undefined)[] = ['provas', 'itens', 'plausivel']
const ehSugestao = (m: MateriaRascunho) => m.questoes === null || SUGERIDAS.includes(m.origemQuestoes)

export interface ForcasDasProvas {
  /** Matéria (nome sem acento) → questões ponderadas que as provas cobraram nela. */
  forcas: Map<string, number>
  /** Totais de questões das provas usadas (para estimar o total da prova). */
  totais: number[]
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
 * O que as provas já importadas dizem de cada matéria do rascunho: a incidência já contada no rascunho somada às provas
 * deste plano e de outros planos, religadas aos itens do rascunho pelo texto (a ligação definitiva é feita depois de
 * salvar, na Central). Peso maior para mesma banca e para as mais recentes.
 */
export function forcasDasProvas(r: Rascunho, estado: EstadoApp, cofre: Cofre, hoje = hojeISO()): ForcasDasProvas {
  const forcas = new Map<string, number>()
  const totais: number[] = []
  const add = (nome: string, v: number) => v > 0 && forcas.set(semAcento(nome), (forcas.get(semAcento(nome)) ?? 0) + v)
  for (const m of r.materias) {
    const f = forcaDaMateria(m)
    if (f.fonte === 'incidencia') add(m.nome, f.valor)
  }
  for (const p of r.provas ?? []) if (!p.semDados && p.total) totais.push(p.total)

  const fontes: { origem: EstadoApp; provas: ProvaAnterior[] }[] = []
  const planoAtual = estado.provasAnteriores?.length ? [{ origem: estado, provas: estado.provasAnteriores.filter((p) => !p.semDados && Object.values(p.contagens).some((q) => q > 0)) }] : []
  fontes.push(...planoAtual.filter((f) => f.provas.length), ...fontesDeProvas(cofre).map((f) => ({ origem: f.plano, provas: f.provas })))
  if (fontes.length && r.materias.length) {
    const { destino, nomePorId } = destinoDoRascunho(estado, r)
    const indice = indiceDoEdital(destino)
    const criterio = { ...criterioPadrao(r.banca), semelhanca: true, recencia: true }
    const materiaDoN = new Map(destino.editalItens.map((i) => [i.n, nomePorId.get(i.materiaId) ?? '']))
    for (const f of fontes)
      for (const p of f.provas) {
        const peso = pesoDaProva(p, criterio, hoje).peso
        const previa = religarProva(destino, f.origem, p, indice)
        let usou = false
        for (const l of previa.linhas) {
          if (l.n === null) continue
          add(materiaDoN.get(l.n) ?? '', l.questoes * Math.max(0.3, l.confianca) * peso)
          usou = true
        }
        if (usou && p.total) totais.push(p.total)
      }
  }
  return { forcas, totais }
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

/**
 * Preenche as questões das matérias que ainda não têm número do edital nem digitado. Função pura e idempotente:
 * o que está marcado 'edital' ou 'digitado' fica como está, e o resto é recalculado a partir disso.
 */
export function preencherQuadro(materias: MateriaRascunho[], opc: { fonte: string; r: Rascunho; provas: ForcasDasProvas }): MateriaRascunho[] {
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
  const { forcas, totais } = opc.provas
  const forca = (m: MateriaRascunho) => forcas.get(semAcento(m.nome)) ?? 0
  const itensDe = (m: MateriaRascunho) => Math.max(1, m.itens.length)

  // 2) total de cada bloco: o do edital; senão, o total da prova (média das provas, ou o plausível) dividido entre os blocos
  const totalBloco = new Map<string, { total: number; origem: 'edital' | 'provas' | 'plausivel' }>()
  const livres = grupos.filter((g) => !(g && totaisEdital.has(semAcento(g))))
  for (const g of grupos) if (g && totaisEdital.has(semAcento(g))) totalBloco.set(g, { total: totaisEdital.get(semAcento(g))!, origem: 'edital' })
  if (livres.length) {
    const doBloco = (g: string) => base.filter((m) => m.bloco === g)
    const informadas = soma(livres.flatMap(doBloco).filter((m) => !ehSugestao(m)).map((m) => m.questoes ?? 0))
    const totalProva = totais.length ? Math.round(soma(totais) / totais.length) : TOTAL_PLAUSIVEL
    const fixo = soma([...totalBloco.values()].map((x) => x.total))
    const todosComForca = livres.every((g) => soma(doBloco(g).map(forca)) > 0)
    const pesos = livres.map((g) => (todosComForca ? soma(doBloco(g).map(forca)) : soma(doBloco(g).map(itensDe))))
    const alvo = Math.max(totalProva - fixo, informadas)
    const partes = repartirInteiro(alvo, pesos)
    livres.forEach((g, k) => totalBloco.set(g, { total: partes[k], origem: totais.length && todosComForca ? 'provas' : 'plausivel' }))
  }

  // 3) dentro de cada bloco: o que o edital ou a pessoa fixou fica; o resto divide a sobra (provas primeiro, itens para quem nenhuma prova cobriu)
  for (const g of grupos) {
    const t = totalBloco.get(g)!
    const doBloco = base.filter((m) => m.bloco === g)
    const fixas = doBloco.filter((m) => !ehSugestao(m))
    const livresM = doBloco.filter(ehSugestao)
    if (!livresM.length) continue
    const sobra = Math.max(0, t.total - soma(fixas.map((m) => m.questoes ?? 0)))
    const comDados = livresM.filter((m) => forca(m) > 0)
    const semDados = livresM.filter((m) => !comDados.includes(m))
    let reserva = 0
    if (comDados.length && semDados.length) reserva = Math.min(sobra, Math.max(semDados.length, Math.round((sobra * soma(semDados.map(itensDe))) / soma(livresM.map(itensDe)))))
    else if (!comDados.length) reserva = sobra
    const pSem = repartirInteiro(reserva, semDados.map(itensDe))
    const pCom = repartirInteiro(sobra - reserva, comDados.map(forca))
    const nova = new Map<string, { questoes: number; origem: OrigemSugerida }>()
    const nadaDeProvas = !totais.length && !soma([...forcas.values()])
    semDados.forEach((m, k) => nova.set(m.nome, { questoes: pSem[k], origem: t.origem !== 'edital' && nadaDeProvas ? 'plausivel' : 'itens' }))
    comDados.forEach((m, k) => nova.set(m.nome, { questoes: pCom[k], origem: 'provas' }))
    base = base.map((m) => (nova.has(m.nome) ? { ...m, questoes: nova.get(m.nome)!.questoes, origemQuestoes: nova.get(m.nome)!.origem } : m))
  }
  return base
}

/** Texto curto da origem de cada número, para a tela. */
export const ROTULO_ORIGEM_QUESTOES: Record<NonNullable<MateriaRascunho['origemQuestoes']>, string> = {
  edital: 'do edital',
  digitado: 'digitado por você',
  provas: 'previsto pelas provas anteriores',
  itens: 'provisório, pelos itens do edital (sem prova que cubra esta matéria)',
  plausivel: 'sugestão plausível (sem edital nem provas)',
}

