// Quadro de provas do assistente "Importar edital": as questões de cada matéria já vêm preenchidas, nesta ordem:
//  1) o número do edital (matéria ou total do bloco, lido do texto ou trazido pela IA);
//  2) sem ele, o previsto pelas provas anteriores (as do rascunho, as deste plano e as de outros planos, que serão ligadas
//     ao edital pelo texto), com mais peso para mesma banca e recentes;
//  3) sem edital e sem provas, uma sugestão plausível pelos itens.
// O que a pessoa digitou ou o que o edital trouxe nunca é sobrescrito; o resto é refeito a cada mudança. O app não chama IA.

import { hojeISO } from './datas'
import { fontesDeProvas, religarProva } from './reaproveitarProvas'
import { indiceDoEdital } from './centralProvas'
import { forcaDaMateria, semAcento, sugerirQuadro, type MateriaRascunho, type Rascunho } from './importacao'
import { alfaEfetivo, CONFIANCA_MINIMA, confiancaDoBloco, dividirBloco, repartirInteiro } from './divisaoDoBloco'
import { chaveDaProva, criterioPadrao, pesoDaProva, type ProvaAnterior } from './provasAnteriores'
import { criterioDoPlano } from './incidencia'
import type { Cofre } from './planos'
import type { EstadoApp, ItemEdital, Materia } from './tipos'

/** Total plausível de questões da prova objetiva quando nada mais diz (provas de analista costumam ter perto de 60). */
export const TOTAL_PLAUSIVEL = 60

export type OrigemSugerida = 'provas' | 'fraca' | 'itens' | 'plausivel'
const SUGERIDAS: (string | undefined)[] = ['provas', 'fraca', 'itens', 'plausivel']
const ehSugestao = (m: MateriaRascunho) => m.questoes === null || SUGERIDAS.includes(m.origemQuestoes)

/** Uma prova anterior ligada ao rascunho: só as questões que casaram com algum item (contagem PARCIAL, não a prova inteira). */
export interface ProvaLigada {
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
}

const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b)
  return o.length ? o[Math.floor((o.length - 1) / 2)] : 0
}
/** Prova de analista de TRT tem em torno de 60 questões; ficha com menos de 40 é prova parcial e não serve de total. */
const TOTAL_MINIMO_CONFIAVEL = 40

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
  // provas deste rascunho: a incidência já está somada nos itens
  const proprias = (r.provas ?? []).filter((p) => !p.semDados)
  const incid = new Map<string, number>()
  for (const m of r.materias) {
    const f = forcaDaMateria(m)
    if (f.fonte === 'incidencia') incid.set(semAcento(m.nome), f.valor)
  }
  if (incid.size) {
    const n = Math.max(1, proprias.length)
    const totais = proprias.map((p) => p.total ?? 0).filter((t) => t >= TOTAL_MINIMO_CONFIAVEL)
    for (let k = 0; k < n; k++) {
      const porMateria = new Map([...incid].map(([nome, v]): [string, number] => [nome, v / n]))
      provas.push({ peso: 1, total: totais.length ? mediana(totais) : null, porMateria, bruta: porMateria, ligadas: soma([...porMateria.values()]) })
    }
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
        if (porMateria.size) provas.push({ peso, total: p.total && p.total >= TOTAL_MINIMO_CONFIAVEL ? p.total : null, porMateria, bruta, ligadas })
      }
  }
  return { provas }
}

/** Soma ponderada por prova (média por prova). */
function mediaPorProva(provas: ProvaLigada[], nomes: string[], campo: 'porMateria' | 'bruta' = 'porMateria'): number {
  const pesos = soma(provas.map((p) => p.peso))
  return pesos > 0 ? soma(provas.map((p) => p.peso * soma(nomes.map((n) => p[campo].get(n) ?? 0)))) / pesos : 0
}

/** Total plausível da prova: a mediana dos totais das fichas das provas (se confiáveis) ou 60. */
export function totalDaProva(ev: EvidenciaDasProvas): { total: number; dasProvas: boolean } {
  const totais = ev.provas.map((p) => p.total).filter((t): t is number => !!t)
  return totais.length ? { total: mediana(totais), dasProvas: true } : { total: TOTAL_PLAUSIVEL, dasProvas: false }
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
export function preencherQuadro(materias: MateriaRascunho[], opc: { fonte: string; r: Rascunho; provas: EvidenciaDasProvas }): MateriaRascunho[] {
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
  const nomesDe = (g: string) => base.filter((m) => m.bloco === g).map((m) => semAcento(m.nome))
  const itensDe = (m: MateriaRascunho) => Math.max(1, m.itens.length)

  // 2) total de cada bloco: o do edital; senão a estrutura de uma prova COMPLETA já ligada (mesma banca e cargo, quase todas as
  //    questões casaram); senão o total plausível da prova dividido entre os blocos. Nunca a "fatia do que foi ligado".
  const totalBloco = new Map<string, { total: number; origem: 'edital' | 'provas' | 'plausivel' }>()
  for (const g of grupos) if (g && totaisEdital.has(semAcento(g))) totalBloco.set(g, { total: totaisEdital.get(semAcento(g))!, origem: 'edital' })
  const livres = grupos.filter((g) => !totalBloco.has(g))
  if (livres.length) {
    const { total: totalProva, dasProvas } = totalDaProva(ev)
    const fixo = soma([...totalBloco.values()].map((x) => x.total))
    const informadas = soma(base.filter((m) => livres.includes(m.bloco) && !ehSugestao(m)).map((m) => m.questoes ?? 0))
    const alvo = Math.max(totalProva - fixo, informadas, livres.length)
    // prova completa: as questões ligadas somam quase o total da ficha, então dá para ler a estrutura por bloco
    const completas = ev.provas.filter((p) => p.total && p.ligadas >= 0.85 * p.total && p.ligadas <= 1.1 * p.total)
    let partes: number[] | null = null
    let origem: 'provas' | 'plausivel' = 'plausivel'
    if (completas.length && livres.length === grupos.length) {
      const porBloco = livres.map((g) => mediaPorProva(completas, nomesDe(g), 'bruta'))
      if (porBloco.every((x) => x > 0)) {
        partes = repartirInteiro(alvo, porBloco)
        origem = 'provas'
      }
    }
    if (!partes) {
      // sem estrutura confiável: FCC de TRT costuma ter 1/3 de Gerais e 2/3 de Específicos; outro quadro, pelos itens
      const ehGeral = (g: string) => /gerai|basic|comum/i.test(semAcento(g))
      const ehEspec = (g: string) => /especif/i.test(semAcento(g))
      const padrao = livres.length === 2 && livres.some(ehGeral) && livres.some(ehEspec)
      partes = repartirInteiro(alvo, livres.map((g) => (padrao ? (ehGeral(g) ? 1 : 2) : soma(base.filter((m) => m.bloco === g).map(itensDe)))))
    }
    livres.forEach((g, k) => totalBloco.set(g, { total: partes![k], origem }))
    void dasProvas
  }

  // 3) dentro de cada bloco: o que o edital ou a pessoa fixou fica; o resto divide a sobra (divisaoDoBloco: provas misturadas
  //    com os itens, teto por matéria, mínimo de 1 questão). A origem diz o quanto dá para confiar.
  for (const g of grupos) {
    const t = totalBloco.get(g)!
    const doBloco = base.filter((m) => m.bloco === g)
    const fixas = doBloco.filter((m) => !ehSugestao(m))
    const livresM = doBloco.filter(ehSugestao)
    if (!livresM.length) continue
    const sobra = Math.max(0, t.total - soma(fixas.map((m) => m.questoes ?? 0)))
    const forcas = livresM.map((m) => soma(ev.provas.map((p) => p.peso * (p.porMateria.get(semAcento(m.nome)) ?? 0))) / (soma(ev.provas.map((p) => p.peso)) || 1))
    const alfa = confiancaDoBloco(mediaPorProva(ev.provas, nomesDe(g), 'bruta'), t.total)
    const livresDiv = livresM.map((m, k) => ({ itens: itensDe(m), forca: forcas[k] }))
    const q = dividirBloco(sobra, livresDiv, alfa)
    const alfaFinal = alfaEfetivo(alfa, livresDiv)
    const nadaDeProvas = !ev.provas.length
    const nova = new Map<string, { questoes: number; origem: OrigemSugerida }>()
    livresM.forEach((m, k) => {
      const comProva = forcas[k] > 0
      const origem: OrigemSugerida = comProva ? (alfaFinal >= CONFIANCA_MINIMA ? 'provas' : 'fraca') : t.origem !== 'edital' && nadaDeProvas ? 'plausivel' : 'itens'
      nova.set(m.nome, { questoes: q[k], origem })
    })
    base = base.map((m) => (nova.has(m.nome) ? { ...m, questoes: nova.get(m.nome)!.questoes, origemQuestoes: nova.get(m.nome)!.origem } : m))
  }
  return base
}

/** Texto curto da origem de cada número, para a tela. */
export const ROTULO_ORIGEM_QUESTOES: Record<NonNullable<MateriaRascunho['origemQuestoes']>, string> = {
  edital: 'do edital',
  digitado: 'digitado por você',
  provas: 'previsto pelas provas',
  fraca: 'previsão fraca, poucos dados',
  itens: 'provisório, pelos itens',
  plausivel: 'sugestão plausível',
}

/** Explicação completa de cada origem (dica ao passar o mouse). */
export const EXPLICA_ORIGEM_QUESTOES: Record<NonNullable<MateriaRascunho['origemQuestoes']>, string> = {
  edital: 'O número vem do edital.',
  digitado: 'Você digitou este número; o app não o altera.',
  provas: 'Previsto pelas provas anteriores já importadas (mesma banca, cargo e órgão pesam mais), misturado com os itens do edital. É uma sugestão.',
  fraca: 'Poucas questões das provas casaram com o edital, então a previsão é pouco confiável e pesa mais a quantidade de itens. É uma sugestão.',
  itens: 'Nenhuma prova importada comprova o número desta matéria: divisão provisória pelos itens do edital. É uma sugestão.',
  plausivel: 'Sem número no edital e sem provas que sustentem: sugestão plausível (prova de 60 questões, um terço de conhecimentos gerais). Mude se souber o número.',
}
