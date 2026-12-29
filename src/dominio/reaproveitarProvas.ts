// Aproveitar as provas de um plano em outro (por exemplo TRT 8 → TRT 23, mesma banca): as contagens por item
// do edital de ORIGEM são religadas aos itens do edital de DESTINO pelo texto (mesma matéria primeiro).
// Regras: a origem nunca muda; o que não casa aparece para conferir (nunca some); a mesma prova não entra
// duas vezes; e o app não chama IA: se quiser ajuda para ligar o que sobrou, gera um prompt e cola a resposta.

import { hojeISO } from './datas'
import { citamVersoesDiferentes, indiceDoEdital, incorporarProva, nivelDaConfianca, type IndiceDoEdital, type NivelDeConfianca } from './centralProvas'
import { parecenca, provasBancaDe, provasDoEstado } from './importacao'
import { coberturaDaProva, errosDaFicha, errosDasContagens } from './validacaoProva'
import { ESQUEMA_DA_PROVA, norm, rotuloDaProva, somaDaProva, type ProvaAnterior } from './provasAnteriores'
import type { Cofre } from './planos'
import type { EstadoApp } from './tipos'
import { todosOsPlanos } from './planos'
import { provaJaCadastrada, sobreposicoesDe } from './centralProvas'

const PARECIDO_MINIMO = 0.34
const palavras = (t: string) => t.trim().split(/\s+/).filter((w) => w.length > 2).length

export const VERSAO_REAPROVEITAMENTO = 'reaproveitada-v1'

/** Um plano de onde dá para trazer provas, com a banca em comum já indicada. */
export interface FonteDeProvas {
  plano: EstadoApp
  nome: string
  provas: ProvaAnterior[]
  /** A banca do concurso do plano de origem é a mesma do destino (ou há provas dela): sugerida primeiro. */
  mesmaBanca: boolean
}

export function fontesDeProvas(c: Cofre): FonteDeProvas[] {
  const destino = c.atual
  const bancaDestino = norm(provasBancaDe(destino))
  return todosOsPlanos(c)
    .filter((p) => p.planoId !== destino.planoId)
    .map((plano) => {
      const provas = provasDoEstado(plano).filter((p) => !p.semDados && Object.values(p.contagens).some((q) => q > 0))
      const bancaPlano = norm(provasBancaDe(plano))
      const bancas = new Set(provas.map((p) => norm(p.banca)).filter(Boolean))
      const mesmaBanca = !!bancaDestino && (bancaPlano === bancaDestino || bancas.has(bancaDestino))
      return { plano, nome: plano.parametros.concurso || plano.planoId || 'Plano', provas, mesmaBanca }
    })
    .filter((f) => f.provas.length > 0)
    .sort((a, b) => Number(b.mesmaBanca) - Number(a.mesmaBanca))
}

export interface LinhaReligada {
  id: number
  /** nº do item no edital de origem. */
  nOrigem: number
  materia: string
  texto: string
  questoes: number
  /** nº do item no edital de destino; null = sem lugar (a pessoa escolhe ou ignora). */
  n: number | null
  confianca: number
  nivel: NivelDeConfianca
  /** Os dois textos citam números diferentes ("Java 8" × "Java 17"): confira antes de aceitar. */
  versaoDiferente: boolean
  /** O item de destino já é o escolhido por outra linha da mesma prova (as questões se somam nele). */
  soma?: boolean
}

export interface PreviaDoReaproveitamento {
  prova: ProvaAnterior
  linhas: LinhaReligada[]
  /** Já existe no destino (mesmo documento, identificação ou contagens): não entra de novo. */
  repetida?: { id: string; rotulo: string }
  /** Parece outro caderno do mesmo exame que já está no destino: entra desativada. */
  sobrepostas: { id: string; rotulo: string }[]
}

function melhorItem(indice: IndiceDoEdital, materia: string, texto: string): { n: number | null; confianca: number; versaoDiferente: boolean } {
  const candidatas = materia ? indice.itens.filter((x) => parecenca(x.materia, materia) >= 0.5) : []
  const universo = candidatas.length ? candidatas : indice.itens
  let melhor: { n: number; nota: number; texto: string } | null = null
  for (const x of universo) {
    const nota = parecenca(texto, x.item.item)
    if (!melhor || nota > melhor.nota) melhor = { n: x.item.n, nota, texto: x.item.item }
  }
  if (!melhor || melhor.nota < PARECIDO_MINIMO) return { n: null, confianca: 0, versaoDiferente: false }
  const versaoDiferente = citamVersoesDiferentes(texto, melhor.texto)
  // texto de uma ou duas palavras contra um item longo coincide pela raiz de uma palavra só: sugestão, nunca certeza
  const curta = palavras(texto) <= 2 && palavras(melhor.texto) >= 6
  const teto = versaoDiferente ? 0.4 : curta ? 0.5 : 1
  return { n: melhor.n, confianca: Math.max(0, Math.min(teto, melhor.nota)), versaoDiferente }
}

/** Liga as contagens de uma prova do plano de origem aos itens do plano de destino. Não grava nada. */
export function religarProva(destino: EstadoApp, origem: EstadoApp, prova: ProvaAnterior, indice = indiceDoEdital(destino)): PreviaDoReaproveitamento {
  const nomeDe = new Map(origem.materias.map((m) => [m.id, m.nome]))
  const itens = new Map(origem.editalItens.map((i) => [i.n, i]))
  const linhas: LinhaReligada[] = []
  let id = 0
  for (const [k, q] of Object.entries(prova.contagens)) {
    const nOrigem = Number(k)
    if (!(q > 0)) continue
    const it = itens.get(nOrigem)
    const materia = it ? nomeDe.get(it.materiaId) ?? '' : ''
    const texto = it?.item ?? `(item ${nOrigem} que não existe mais no plano de origem)`
    const r = it ? melhorItem(indice, materia, texto) : { n: null, confianca: 0, versaoDiferente: false }
    linhas.push({ id: id++, nOrigem, materia, texto, questoes: q, n: r.n, confianca: r.confianca, nivel: nivelDaConfianca(r.confianca, r.n !== null), versaoDiferente: r.versaoDiferente })
  }
  const candidata = provaCandidata(destino, prova, linhas, {})
  const repetida = provaJaCadastrada(destino, candidata)
  const sobrepostas = repetida ? [] : sobreposicoesDe(candidata, provasDoEstado(destino)).map((s) => ({ id: s.id, rotulo: rotuloDaProva(s) }))
  return { prova, linhas, repetida: repetida ? { id: repetida.id, rotulo: rotuloDaProva(repetida) } : undefined, sobrepostas }
}

/** Escolha da pessoa para uma linha: número do item de destino, ou null para deixar de fora. */
export type Escolhas = Record<number, number | null>

export function contagensReligadas(linhas: LinhaReligada[], escolhas: Escolhas): { contagens: Record<number, number>; confianca: Record<number, number>; semLugar: LinhaReligada[] } {
  const contagens: Record<number, number> = {}
  const confianca: Record<number, number> = {}
  const semLugar: LinhaReligada[] = []
  for (const l of linhas) {
    const manual = Object.prototype.hasOwnProperty.call(escolhas, l.id)
    const n = manual ? escolhas[l.id] : l.n
    if (n === null || n === undefined) {
      semLugar.push(l)
      continue
    }
    contagens[n] = (contagens[n] ?? 0) + l.questoes
    const c = manual ? 1 : l.confianca
    confianca[n] = confianca[n] === undefined ? c : Math.min(confianca[n], c)
  }
  return { contagens, confianca, semLugar }
}

function provaCandidata(destino: EstadoApp, p: ProvaAnterior, linhas: LinhaReligada[], escolhas: Escolhas, hoje = hojeISO()): ProvaAnterior {
  const { contagens, confianca, semLugar } = contagensReligadas(linhas, escolhas)
  const nDeOrigem = new Map<number, number>()
  for (const l of linhas) {
    const manual = Object.prototype.hasOwnProperty.call(escolhas, l.id)
    const n = manual ? escolhas[l.id] : l.n
    if (n !== null && n !== undefined) nDeOrigem.set(l.nOrigem, n)
  }
  const anuladasPorItem: Record<number, number> = {}
  for (const [k, q] of Object.entries(p.anuladasPorItem ?? {})) {
    const n = nDeOrigem.get(Number(k))
    if (n !== undefined) anuladasPorItem[n] = (anuladasPorItem[n] ?? 0) + q
  }
  const antes = p.semClassificacao ?? { ignoradas: 0, foraEscopo: 0, ambiguas: 0 }
  const semClassificacao = { ...antes, ignoradas: antes.ignoradas + semLugar.reduce((t, l) => t + l.questoes, 0) }
  const cob = coberturaDaProva({ total: p.total, anuladas: p.anuladas, contagens, semClassificacao })
  const ids = new Set(provasDoEstado(destino).map((x) => x.id))
  let k = ids.size + 1
  while (ids.has(`prova-${k}`)) k++
  return {
    concurso: p.concurso, orgao: p.orgao, cargo: p.cargo, banca: p.banca, data: p.data, total: p.total, anuladas: p.anuladas,
    anuladasNasContagens: p.anuladasNasContagens, especialidade: p.especialidade, escolaridade: p.escolaridade, caderno: p.caderno,
    id: `prova-${k}`,
    contagens,
    confianca,
    hash: p.hash,
    // sem `bruto`, `questoes` e `impressao`: os códigos deles são do edital de origem
    adicionadaEm: hoje,
    gabaritoEm: p.gabaritoEm,
    ativa: true,
    fonte: `Aproveitada de “${origemNome(p)}”`,
    contrato: 'agregado',
    versaoPrompt: `${VERSAO_REAPROVEITAMENTO}/${p.versaoPrompt ?? 'sem-versao'}`,
    semClassificacao,
    anuladasPorItem: Object.keys(anuladasPorItem).length ? anuladasPorItem : undefined,
    registroDeImportacao: { esquema: ESQUEMA_DA_PROVA, em: hoje, totalOriginal: p.total, anuladas: p.anuladas, classificadas: cob.classificadas, semClassificacao: cob.semClassificacao, convencao: p.anuladasNasContagens ?? 'nao-sei' },
  }
}

const origemNome = (p: ProvaAnterior) => rotuloDaProva(p)

/** A prova pronta para guardar no destino, com as escolhas da pessoa. `fonteNome` = nome do plano de origem. */
export function provaReaproveitada(destino: EstadoApp, previa: PreviaDoReaproveitamento, escolhas: Escolhas, fonteNome: string, hoje = hojeISO()): ProvaAnterior | null {
  const c = provaCandidata(destino, previa.prova, previa.linhas, escolhas, hoje)
  if (!Object.keys(c.contagens).length) return null
  return { ...c, fonte: `Aproveitada do plano “${fonteNome}” (${rotuloDaProva(previa.prova)})` }
}

export interface ResultadoDoReaproveitamento {
  estado: EstadoApp
  entraram: number
  ignoradas: { rotulo: string; motivo: string }[]
  questoesSemLugar: number
}

/**
 * Traz as provas escolhidas ao plano de destino (uma a uma, pelo caminho normal de incorporar uma prova: recusa duplicada,
 * valida contagens, desativa outro caderno do mesmo exame e recalcula a incidência). A origem não é tocada.
 */
export function aproveitarProvas(
  destino: EstadoApp,
  origem: EstadoApp,
  quais: { id: string; escolhas?: Escolhas }[],
  o: { hoje?: string; agora?: string } = {},
): ResultadoDoReaproveitamento {
  const hoje = o.hoje ?? hojeISO()
  const indice = indiceDoEdital(destino)
  const fonteNome = origem.parametros.concurso || origem.planoId || 'outro plano'
  let atual = destino
  let entraram = 0
  let questoesSemLugar = 0
  const ignoradas: { rotulo: string; motivo: string }[] = []
  const lista = provasDoEstado(origem)
  for (const q of quais) {
    const p = lista.find((x) => x.id === q.id)
    if (!p) continue
    const previa = religarProva(atual, origem, p, indice)
    const prova = provaReaproveitada(atual, previa, q.escolhas ?? {}, fonteNome, hoje)
    const rotulo = rotuloDaProva(p)
    if (!prova) {
      ignoradas.push({ rotulo, motivo: 'nenhum assunto dela casou com o edital deste plano' })
      continue
    }
    const erros = [...errosDaFicha(prova), ...errosDasContagens(prova.contagens, prova.total)]
    if (erros.length) {
      ignoradas.push({ rotulo, motivo: erros[0] })
      continue
    }
    const r = incorporarProva(atual, prova, { hoje, agora: o.agora })
    if (r.repetida || r.erro) {
      ignoradas.push({ rotulo, motivo: r.repetida ? 'já está neste plano' : r.erro ?? 'recusada' })
      continue
    }
    atual = r.estado
    entraram++
    questoesSemLugar += contagensReligadas(previa.linhas, q.escolhas ?? {}).semLugar.reduce((t, l) => t + l.questoes, 0)
  }
  return { estado: atual, entraram, ignoradas, questoesSemLugar }
}

// ---------------------------------------------------------------- ajuda de IA por fora (só prompt e resposta colada)

/** Prompt para qualquer IA ligar as linhas sem lugar aos itens do edital novo. A resposta é colada de volta no app. */
export function promptDeLigacao(destino: EstadoApp, pendentes: { id: number; materia: string; texto: string }[]): string {
  const indice = indiceDoEdital(destino)
  const itens = indice.itens.map((x) => `${x.codigo} | ${x.materia} | ${x.item.item}`).join('\n')
  const linhas = pendentes.map((l) => `L${l.id} | ${l.materia || '(sem matéria)'} | ${l.texto}`).join('\n')
  return [
    'Você vai ligar assuntos de um edital antigo aos itens de um edital novo de concurso.',
    'Para cada linha "L<número> | matéria | assunto" abaixo, diga qual item do EDITAL NOVO cobre o mesmo assunto.',
    'Regras: use só os códigos da lista; se nenhum item cobrir o assunto, responda "-"; se o assunto citar versão ou número diferente do item (ex.: Java 8 × Java 17), responda "-"; não invente códigos; não explique.',
    'Formato da resposta, uma linha por assunto, exatamente assim:',
    'L0: 3.12',
    'L1: -',
    '',
    'EDITAL NOVO (código | matéria | item):',
    itens,
    '',
    'ASSUNTOS A LIGAR:',
    linhas,
  ].join('\n')
}

/** Lê a resposta colada ("L3: 2.5", "L4: -"). Código que não existe fica de fora (e é devolvido em `invalidos`). */
export function lerLigacoes(destino: EstadoApp, resposta: string): { escolhas: Escolhas; invalidos: string[] } {
  const indice = indiceDoEdital(destino)
  const escolhas: Escolhas = {}
  const invalidos: string[] = []
  for (const linha of resposta.split(/\r?\n/)) {
    const m = linha.match(/^\s*[-*]?\s*L(\d+)\s*[:=\-–]\s*([0-9]+\.[0-9]+|-|—|nenhum)\s*$/i)
    if (!m) continue
    const id = Number(m[1])
    if (/^[0-9]/.test(m[2])) {
      const x = indice.porCodigo.get(m[2])
      if (x) escolhas[id] = x.item.n
      else invalidos.push(`L${id}: ${m[2]}`)
    } else escolhas[id] = null
  }
  return { escolhas, invalidos }
}

export { somaDaProva }
