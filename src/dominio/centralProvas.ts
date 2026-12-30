// Provas anteriores na Central: prévia para validar, importação idempotente, correções, gabarito,
// reprocesso, comparação e sobreposição. O app NÃO lê PDF nem imagem nem chama IA: a pessoa leva o
// arquivo a uma IA, com o prompt daqui, e cola a resposta; texto colado e planilha o app lê direto.

import { comEvento, hashDoTexto, impactoDaAtualizacao, type ImpactoDaAtualizacao } from './central'
import { impressaoDasQuestoes, lerDetalhado, PROMPT_DETALHADO, VERSAO_CONTRATO_DETALHADO } from './provaDetalhada'
import { coberturaDaProva, errosDaFicha, errosDasContagens, quantidadesInvalidas, situacaoDaClassificacao, textoDaCobertura, type CoberturaDaProva } from './validacaoProva'
import { aplicarCriterioDasProvas, lerContagens, parecenca, promptParaIA, provasBancaDe, provasDoEstado, rascunhoDoEstado, type MateriaRascunho } from './importacao'
import { criterioDoPlano } from './incidencia'
import {
  chaveDaProva,
  ESQUEMA_DA_PROVA,
  dividirProvas,
  escalaDaProva,
  fichaVazia,
  identificada,
  motivoDeFora,
  norm,
  normalizarData,
  possivelmenteSemAnuladas,
  VERSAO_PROMPT_PROVAS,
  provaRepetida,
  rotuloDaProva,
  somaDaProva,
  type FichaProva,
  type ProvaAnterior,
  type RestanteNomeado,
} from './provasAnteriores'
import type { EstadoApp, FotoDaRetiradaDeProvas, ItemEdital } from './tipos'
import { juntarRestantes, lerRestantes } from './naoMapeadas'
import type { QuestaoDetalhada, VersaoAnteriorDaProva } from './provasAnteriores'

// ---------------------------------------------------------------- o edital como lista de itens com código

export interface ItemIndexado {
  item: ItemEdital
  materia: string
  /** "3.12" = matéria 3, item 12: o mesmo código que o prompt manda para a IA. */
  codigo: string
}

export interface IndiceDoEdital {
  itens: ItemIndexado[]
  porCodigo: Map<string, ItemIndexado>
  rascunho: MateriaRascunho[]
}

/** Os itens do edital na mesma ordem e com os mesmos códigos do prompt (rascunhoDoEstado). */
export function indiceDoEdital(e: EstadoApp): IndiceDoEdital {
  const itens: ItemIndexado[] = []
  const porCodigo = new Map<string, ItemIndexado>()
  let mi = 0
  for (const m of e.materias) {
    const lista = e.editalItens.filter((i) => i.materiaId === m.id)
    if (!lista.length) continue
    lista.forEach((item, ii) => {
      const x: ItemIndexado = { item, materia: m.nome, codigo: `${mi + 1}.${ii + 1}` }
      itens.push(x)
      porCodigo.set(x.codigo, x)
    })
    mi++
  }
  return { itens, porCodigo, rascunho: rascunhoDoEstado(e).materias }
}

// ---------------------------------------------------------------- ligar o texto aos itens

export type Via = 'codigo' | 'texto'

export interface LinhaDaPrevia {
  id: number
  /** O que veio na entrada ("1.3: 4" ou "Crase (35)"). */
  origem: string
  via: Via
  /** Matéria em que a linha estava ("# Matéria") quando veio agrupada. */
  materia: string
  questoes: number
  /** nº do item do edital; null = sem lugar (fica de fora até a pessoa escolher). */
  n: number | null
  /** 1 = código ou escolha manual; menor = ligada pelo texto. */
  confianca: number
  /** O texto e o item citam números diferentes ("Java 8" × "Java 17"): não é o mesmo assunto sem conferir. */
  versaoDiferente: boolean
}

const PARECIDO_MINIMO = 0.34
const palavras = (t: string) => t.trim().split(/\s+/).filter((w) => w.length > 2).length

const numerosDe = (t: string) => new Set((t.match(/\d+/g) ?? []).map((x) => String(Number(x))))
/** Dois textos com números diferentes (versões de tecnologia, leis). Só vale quando os dois citam número. */
export function citamVersoesDiferentes(a: string, b: string): boolean {
  const na = numerosDe(a)
  const nb = numerosDe(b)
  if (!na.size || !nb.size) return false
  for (const x of na) if (nb.has(x)) return false
  return true
}

/** Liga cada linha da entrada ao item do edital: por código, ou pelo texto mais parecido. */
export function ligarLinhas(indice: IndiceDoEdital, texto: string): { linhas: LinhaDaPrevia[]; ignoradas: number } {
  const c = lerContagens(texto)
  const linhas: LinhaDaPrevia[] = []
  let id = 0
  for (const [cod, q] of c.porCodigo) {
    const x = indice.porCodigo.get(cod)
    linhas.push({ id: id++, origem: `${cod}: ${q}`, via: 'codigo', materia: x?.materia ?? '', questoes: q, n: x?.item.n ?? null, confianca: x ? 1 : 0, versaoDiferente: false })
  }
  for (const ct of c.porTexto) {
    const candidatas = ct.materia ? indice.itens.filter((x) => parecenca(x.materia, ct.materia) >= 0.5) : []
    const universo = candidatas.length ? candidatas : indice.itens
    let melhor: { x: ItemIndexado; nota: number } | null = null
    for (const x of universo) {
      const nota = parecenca(ct.texto, x.item.item)
      if (!melhor || nota > melhor.nota) melhor = { x, nota }
    }
    const ok = melhor && melhor.nota >= PARECIDO_MINIMO
    const versaoDiferente = !!ok && citamVersoesDiferentes(ct.texto, melhor!.x.item.item)
    // Linha de uma ou duas palavras casando com um item longo (ex.: "Conjunção" × "…de um conjunto de hipóteses…") coincide
    // pela raiz de uma palavra só: vale como sugestão, nunca como certeza.
    const curtaDemais = !!ok && palavras(ct.texto) <= 2 && palavras(melhor!.x.item.item) >= 6
    linhas.push({
      id: id++,
      origem: `${ct.texto} (${ct.questoes})`,
      via: 'texto',
      materia: ct.materia,
      questoes: ct.questoes,
      n: ok ? melhor!.x.item.n : null,
      confianca: ok ? (versaoDiferente ? Math.min(0.4, melhor!.nota) : Math.max(0, Math.min(curtaDemais ? 0.5 : 1, melhor!.nota))) : 0,
      versaoDiferente,
    })
  }
  return { linhas, ignoradas: 0 }
}

export type NivelDeConfianca = 'alta' | 'media' | 'baixa' | 'sem'
export const nivelDaConfianca = (c: number, ligada: boolean): NivelDeConfianca => (!ligada ? 'sem' : c >= 0.8 ? 'alta' : c >= 0.55 ? 'media' : 'baixa')

// ---------------------------------------------------------------- prévia

export interface PreviaDaProva {
  ficha: FichaProva
  fonte: string
  texto: string
  hash: string
  linhas: LinhaDaPrevia[]
  repetida?: { id: string; rotulo: string; motivo: 'documento' | 'identificacao' | 'contagens' | 'questoes' | 'lote' }
  /** Provas já no plano que parecem o mesmo exame em outro caderno: a nova entra desativada, a menos que a pessoa decida contar. */
  sobrepostas: { id: string; rotulo: string }[]
  /** Erros que impedem salvar: a pessoa corrige (ou deixa a prova de fora). Nada é reduzido em silêncio. */
  erros: string[]
  avisos: string[]
  contrato: 'agregado' | 'detalhado-v1'
  /** Contrato detalhado: as questões lidas (número, status, item primário, confiança, justificativa, fonte). */
  questoes?: QuestaoDetalhada[]
  impressao?: string
  /** Contrato detalhado: questões que ficaram sem assunto, por motivo. */
  semAssuntoDetalhado?: { ignoradas: number; foraEscopo: number; ambiguas: number }
  /** Assuntos nomeados que a resposta trouxe como “SEM ITEM” (já com as escolhas lembradas do plano). */
  restantes?: RestanteNomeado[]
  /** Quanto da prova ficou classificada nas escolhas atuais (muda quando a pessoa escolhe ou ignora linhas). */
  cobertura: CoberturaDaProva
}

export const assinaturaDeContagens = (c: Record<number, number>) =>
  Object.entries(c)
    .filter(([, q]) => q > 0)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([n, q]) => `${n}:${Math.round(q * 100)}`)
    .join('|')

/** Contagens por item de uma lista de linhas já escolhidas. */
export function contagensDasLinhas(linhas: LinhaDaPrevia[], escolhas: Record<number, number | null> = {}): { contagens: Record<number, number>; confianca: Record<number, number>; ignoradas: LinhaDaPrevia[] } {
  const contagens: Record<number, number> = {}
  const confianca: Record<number, number> = {}
  const ignoradas: LinhaDaPrevia[] = []
  for (const l of linhas) {
    const manual = Object.prototype.hasOwnProperty.call(escolhas, l.id)
    const n = manual ? escolhas[l.id] : l.n
    if (n === null || n === undefined) {
      ignoradas.push(l)
      continue
    }
    contagens[n] = (contagens[n] ?? 0) + l.questoes
    const c = manual ? 1 : l.confianca
    confianca[n] = confianca[n] === undefined ? c : Math.min(confianca[n], c)
  }
  return { contagens, confianca, ignoradas }
}

export const identificacaoDe = (f: FichaProva) => ({ ...f, semDados: false })

/** O que fica sem classificação na prova, dadas as linhas e as escolhas (linha ignorada = questões sem assunto, nunca zero de tópico). */
export function semClassificacaoDaPrevia(previa: Pick<PreviaDaProva, 'linhas' | 'semAssuntoDetalhado'>, escolhas: Record<number, number | null> = {}) {
  const { ignoradas } = contagensDasLinhas(previa.linhas, escolhas)
  const d = previa.semAssuntoDetalhado ?? { ignoradas: 0, foraEscopo: 0, ambiguas: 0 }
  return { ignoradas: ignoradas.reduce((t, l) => t + l.questoes, 0) + d.ignoradas, foraEscopo: d.foraEscopo, ambiguas: d.ambiguas }
}

/**
 * Lê a entrada e mostra o que o app entendeu, antes de qualquer coisa ser gravada.
 * `errosDeEntrada` são os problemas do cabeçalho "PROVA: …" que o leitor já achou (total negativo, data impossível…).
 */
export function previaDaProva(
  e: EstadoApp,
  ficha: FichaProva,
  texto: string,
  fonte: string,
  escolhas: Record<number, number | null> = {},
  errosDeEntrada: string[] = [],
): PreviaDaProva {
  const indice = indiceDoEdital(e)
  // Linhas “SEM ITEM: matéria | assunto | quantidade | motivo” saem do texto antes de ler “código: quantidade”.
  const lr = lerRestantes(texto)
  const textoLinhas = lr.resto
  const det = lerDetalhado(textoLinhas)
  // No contrato detalhado cada questão vale 1 no item primário dela: viram "código: quantidade" e passam pela mesma ligação.
  const { linhas } = ligarLinhas(indice, det.detectado ? det.texto : textoLinhas)
  if (det.detectado)
    for (const l of linhas) {
      const c = det.confiancaPorCodigo.get(l.origem.split(':')[0])
      if (c !== undefined && l.n !== null) l.confianca = Math.min(l.confianca, c)
    }
  const hash = hashDoTexto(texto)
  const avisos: string[] = []
  const erros: string[] = [...errosDeEntrada, ...det.erros]
  if (!det.detectado) for (const q of quantidadesInvalidas(textoLinhas)) erros.push(`Quantidade negativa ou fracionária na linha “${q}”: use números inteiros.`)
  if (!indice.itens.length) avisos.push('O plano ainda não tem edital: sem itens não dá para classificar as questões.')
  if (!linhas.length && textoLinhas.trim() && !det.detectado) avisos.push('Não encontrei nenhuma linha com assunto e quantidade (como “1.3: 4” ou “Crase (12)”).')
  const { contagens: contagensDasLinhasLidas, ignoradas } = contagensDasLinhas(linhas, escolhas)
  const semAntes = semClassificacaoDaPrevia({ linhas, semAssuntoDetalhado: det.detectado ? det.semAssunto : undefined }, escolhas)
  const junto = juntarRestantes(contagensDasLinhasLidas, {}, semAntes, lr.restantes, e.decisoesAssuntos, new Set(e.editalItens.map((i) => i.n)))
  const contagens = junto.contagens
  const soma = somaDaProva({ contagens })
  const nomeadas = junto.restantes.reduce((t, r) => t + r.questoes, 0)
  const pendentes = junto.restantes.filter((r) => !r.estado)
  if (lr.invalidas.length) avisos.push(`${lr.invalidas.length} linha(s) “SEM ITEM” sem assunto ou sem quantidade foram ignoradas: ${lr.invalidas.slice(0, 3).map((x) => `“${x.slice(0, 60)}”`).join(', ')}.`)
  if (pendentes.length) avisos.push(`${pendentes.length} ${pendentes.length === 1 ? 'assunto' : 'assuntos'} sem item no edital (${pendentes.reduce((t, r) => t + r.questoes, 0)} questões): depois de salvar, aparecem em “Questões sem item” para você ligar a um item ou marcar “Não está no meu edital”.`)
  const resolvidosAgora = junto.restantes.length - pendentes.length
  if (resolvidosAgora) avisos.push(`${resolvidosAgora} ${resolvidosAgora === 1 ? 'assunto já foi resolvido' : 'assuntos já foram resolvidos'} por escolhas suas de antes, sem você precisar repetir.`)
  const semDoDetalhe = det.semAssunto
  const sem = ignoradas.filter((l) => l.questoes > 0)
  // Código que não existe no edital, e que a pessoa ainda não resolveu nem mandou ignorar, impede salvar.
  const semCodigo = sem.filter((l) => l.via === 'codigo' && !Object.prototype.hasOwnProperty.call(escolhas, l.id))
  for (const l of semCodigo) erros.push(`O código ${l.origem.split(':')[0]} não existe no edital deste plano: escolha o assunto certo ou ignore a linha.`)
  const outras = sem.filter((l) => !semCodigo.includes(l))
  if (outras.length) avisos.push(`${outras.length} ${outras.length === 1 ? 'linha ficou' : 'linhas ficaram'} sem assunto (${outras.reduce((t, l) => t + l.questoes, 0)} questões): entram como “sem classificação”, não como zero de nenhum tópico.`)
  errosDaFicha(ficha).forEach((x) => (erros.includes(x) ? 0 : erros.push(x)))
  for (const x of errosDasContagens(contagens, ficha.total)) erros.push(x)
  if (det.detectado) {
    const maior = Math.max(0, ...det.questoes.map((q) => q.num))
    if (ficha.total !== null && maior > ficha.total) erros.push(`A questão ${maior} não existe: a prova tem ${ficha.total} questões.`)
    const baixa = det.questoes.filter((q) => q.confianca !== null && q.confianca < 0.5).length
    if (baixa) avisos.push(`${baixa} ${baixa === 1 ? 'questão tem' : 'questões têm'} confiança abaixo de 50%: confira a classificação.`)
    avisos.push(`Contrato detalhado (${VERSAO_CONTRATO_DETALHADO}): ${det.questoes.length} questões lidas uma a uma, com número, item primário e fonte.`)
  } else if (soma > 0) avisos.push('Contrato agregado (“código: quantidade”): não há número de cada questão, então o app só reconhece a mesma prova pela identificação e pelas contagens.')
  const total = ficha.total
  if (total === null && soma > 0) avisos.push('Sem o total de questões da prova não dá para conferir se alguma questão foi contada em dois assuntos.')
  if (ficha.anuladasNasContagens === 'nao' && ficha.anuladas > 0 && total !== null && soma > total - ficha.anuladas + 0.5)
    erros.push(`Você disse que as anuladas ficaram de fora das contagens, mas elas somam ${Math.round(soma)} e a prova tem ${total} − ${ficha.anuladas} = ${total - ficha.anuladas} fora as anuladas: uma das duas informações está errada.`)
  if (possivelmenteSemAnuladas({ total, anuladas: ficha.anuladas, anuladasNasContagens: ficha.anuladasNasContagens, contagens })) {
    avisos.push(`A soma (${Math.round(soma)}) é igual ao total menos as anuladas (${total} − ${ficha.anuladas}). Pode ser coincidência: confira no caderno se as anuladas entraram nas contagens e diga isso no campo “As contagens incluem as anuladas?”. O app não soma nada sozinho.`)
  } else if (ficha.anuladasNasContagens === 'nao' && ficha.anuladas > 0) {
    avisos.push(`Você declarou que as ${ficha.anuladas} anulada(s) ficaram de fora das contagens. Anulada conta na incidência como as outras, então esta prova entra com classificação incompleta (${Math.round(soma)}${total !== null ? ` de ${total}` : ''} classificadas): nada é imputado às que faltam e elas não viram zero de assunto nenhum. Depois de salvar, gere o prompt de reanálise na prova para classificar as anuladas.`)
  } else if (total !== null && soma + junto.restantes.filter((r) => r.estado?.tipo !== 'ligada').reduce((t, r) => t + r.questoes, 0) < total && soma > 0) {
    const faltam = Math.round(total - soma - junto.restantes.filter((r) => r.estado?.tipo !== 'ligada').reduce((t, r) => t + r.questoes, 0))
    const nota = !ficha.anuladas
      ? ''
      : ficha.anuladasNasContagens === 'sim'
        ? `; você disse que as ${ficha.anuladas} anulada(s) estão nas contagens, então a diferença não é delas`
        : `; ${ficha.anuladas} anulada(s) contam como as outras, mas não se sabe se estão nas contagens (diga no campo “As contagens incluem as anuladas?”)`
    avisos.push(`Prova parcial: ${Math.round(soma)} de ${total} classificadas${nomeadas ? `, mais ${Math.round(nomeadas - junto.restantes.filter((r) => r.estado?.tipo === 'ligada').reduce((t, r) => t + r.questoes, 0))} em assuntos sem item` : ''}. ${faltam} questões não foram listadas nem como assunto sem item: a IA as omitiu (a soma precisa fechar com o total). Peça a ela as linhas “SEM ITEM” que faltam${nota}. Nada é somado nem imputado às que faltam.`)
  }
  if (linhas.some((l) => l.versaoDiferente)) avisos.push('Há assuntos com número de versão diferente do item do edital (por exemplo Java 8 e Java 17): confira antes de aceitar.')
  if (!identificada(ficha)) avisos.push('Informe pelo menos dois entre concurso, cargo, banca e data: sem isso o app não reconhece a mesma prova importada de novo.')

  const existentes = provasDoEstado(e)
  const impressao = det.detectado && det.questoes.length ? impressaoDasQuestoes(det.questoes) : undefined
  let repetida: PreviaDaProva['repetida']
  const igualDoc = existentes.find((p) => p.hash && p.hash === hash)
  const igualId = provaRepetida(ficha, existentes)
  const igualQuestoes = impressao ? existentes.find((p) => p.impressao && p.impressao === impressao) : undefined
  const igualContagem = soma > 0 ? existentes.find((p) => !p.semDados && assinaturaDeContagens(p.contagens) === assinaturaDeContagens(contagens)) : undefined
  if (igualDoc) repetida = { id: igualDoc.id, rotulo: rotuloDaProva(igualDoc), motivo: 'documento' }
  else if (igualId) repetida = { id: igualId.id, rotulo: rotuloDaProva(igualId), motivo: 'identificacao' }
  else if (igualQuestoes) repetida = { id: igualQuestoes.id, rotulo: rotuloDaProva(igualQuestoes), motivo: 'questoes' }
  else if (igualContagem) repetida = { id: igualContagem.id, rotulo: rotuloDaProva(igualContagem), motivo: 'contagens' }

  const sobrepostas = sobreposicoesDe({ ...fichaVazia(), ...ficha }, existentes).map((s) => ({ id: s.id, rotulo: rotuloDaProva(s) }))
  for (const s of sobrepostas) avisos.push(`Parece o mesmo exame de “${s.rotulo}” em outro caderno: somar as duas contaria as mesmas questões duas vezes. Esta entra desativada, a menos que você marque que é outra prova.`)
  const semClass = junto.sem
  const cobertura = coberturaDaProva({ total, anuladas: ficha.anuladas, contagens, semClassificacao: semClass })
  if (soma > 0 && !erros.length) avisos.unshift(textoDaCobertura(cobertura))
  return {
    ficha,
    fonte,
    texto,
    hash,
    linhas,
    repetida,
    sobrepostas,
    erros,
    avisos,
    contrato: det.detectado ? VERSAO_CONTRATO_DETALHADO : 'agregado',
    questoes: det.detectado ? det.questoes : undefined,
    impressao,
    semAssuntoDetalhado: det.detectado ? semDoDetalhe : undefined,
    restantes: junto.restantes,
    cobertura,
  }
}

/**
 * Provas de um lote que repetem uma anterior do MESMO lote (o mesmo documento colado duas vezes, a mesma
 * identificação, as mesmas questões ou as mesmas contagens). A segunda é marcada como repetida; a primeira vale.
 */
export function marcarRepetidasNoLote(previas: PreviaDaProva[], escolhas: Record<number, number | null>[] = []): PreviaDaProva[] {
  const rotulo = (p: PreviaDaProva) => [p.ficha.concurso, p.ficha.cargo, p.ficha.banca, p.ficha.data].filter(Boolean).join(' · ') || 'prova sem identificação'
  return previas.map((p, k) => {
    if (p.repetida) return p
    const mias = contagensDasLinhas(p.linhas, escolhas[k] ?? {}).contagens
    const sig = assinaturaDeContagens(mias)
    for (let j = 0; j < k; j++) {
      const q = previas[j]
      if (q.repetida && q.repetida.motivo !== 'lote') continue
      const mesmoDoc = q.hash === p.hash
      const mesmaId = identificada(p.ficha) && identificada(q.ficha) && chaveDaProva(p.ficha) === chaveDaProva(q.ficha)
      const mesmasQuestoes = !!p.impressao && p.impressao === q.impressao
      const mesmasContagens = !!sig && sig === assinaturaDeContagens(contagensDasLinhas(q.linhas, escolhas[j] ?? {}).contagens)
      if (mesmoDoc || mesmaId || mesmasQuestoes || mesmasContagens) return { ...p, repetida: { id: `lote-${j}`, rotulo: `a prova ${j + 1} deste lote (${rotulo(q)})`, motivo: 'lote' as const } }
    }
    return p
  })
}

/** Provas do plano que parecem o mesmo exame (mesma banca, data e cargo parecido) com identificação diferente, em geral outro caderno. */
export function sobreposicoesDe(f: FichaProva, lista: ProvaAnterior[]): ProvaAnterior[] {
  if (!f.banca.trim() || !normalizarData(f.data)) return []
  return lista.filter((p) => {
    if (p.semDados || p.ativa === false) return false
    if (norm(p.banca) !== norm(f.banca) || normalizarData(p.data) !== normalizarData(f.data)) return false
    if (chaveDaProva(p) === chaveDaProva(f)) return false // a mesma prova: é "repetida", não sobreposta
    const cargoIgual = !f.cargo.trim() || !p.cargo.trim() || norm(f.cargo) === norm(p.cargo) || norm(f.cargo).includes(norm(p.cargo)) || norm(p.cargo).includes(norm(f.cargo))
    const concursoIgual = !f.concurso.trim() || !p.concurso.trim() || norm(f.concurso) === norm(p.concurso)
    return cargoIgual && concursoIgual && (norm(f.caderno ?? '') !== norm(p.caderno ?? '') || p.total === f.total)
  })
}

export function pares(lista: ProvaAnterior[]): [ProvaAnterior, ProvaAnterior][] {
  const out: [ProvaAnterior, ProvaAnterior][] = []
  for (const [k, p] of lista.entries()) for (const s of sobreposicoesDe(p, lista.slice(k + 1))) out.push([p, s])
  return out
}

// ---------------------------------------------------------------- incorporar

export interface ResultadoDaAtualizacao {
  estado: EstadoApp
  impacto: ImpactoDaAtualizacao
  /** A operação foi recusada por deixar a prova inválida (o estado volta igual). */
  erro?: string
}

const recusar = (e: EstadoApp, erro: string): ResultadoDaAtualizacao => ({ estado: e, impacto: { linhas: [], resumo: erro, semMudanca: true }, erro })

/**
 * Recusa só o que PIORA: uma prova antiga já inválida pode ser corrigida em etapas, mas nenhuma edição cria erro
 * novo nem aumenta o excesso da soma sobre o total.
 */
function erroNovo(antes: ProvaAnterior, depois: ProvaAnterior): string | null {
  const jaTinha = new Set(errosDaFicha(antes))
  const novoNaFicha = errosDaFicha(depois).find((x) => !jaTinha.has(x))
  if (novoNaFicha) return novoNaFicha
  const excesso = (p: ProvaAnterior) => (p.total === null ? 0 : Math.max(0, somaDaProva(p) - p.total))
  const invalidos = (p: ProvaAnterior) => Object.values(p.contagens).filter((q) => !Number.isInteger(q) || q < 0).length
  if (excesso(depois) > excesso(antes) || invalidos(depois) > invalidos(antes)) return errosDasContagens(depois.contagens, depois.total)[0] ?? null
  return null
}

/** A prova pronta para guardar, depois das escolhas da pessoa na prévia. */
export function provaDaPrevia(e: EstadoApp, previa: PreviaDaProva, escolhas: Record<number, number | null>, hoje: string): ProvaAnterior | null {
  const lidas = contagensDasLinhas(previa.linhas, escolhas)
  if (!Object.keys(lidas.contagens).length && !(previa.restantes ?? []).length) return null
  if (previa.erros.length) return null // contagem ou metadado inválido: a pessoa corrige antes (nada é reduzido ou ajustado sozinho)
  const existentes = provasDoEstado(e)
  const porCodigo = indiceDoEdital(e).porCodigo
  let k = existentes.length + 1
  while (existentes.some((p) => p.id === `prova-${k}`)) k++
  const ficha = { ...previa.ficha, data: normalizarData(previa.ficha.data) || '' }
  // Convenção registrada: no contrato detalhado cada anulada tem status e código (ou não), então dá para saber.
  const anuladasQ = (previa.questoes ?? []).filter((q) => q.status === 'anulada')
  const declarada = ficha.anuladasNasContagens
  const nasContagens: 'sim' | 'nao' | 'nao-sei' = declarada && declarada !== 'nao-sei' ? declarada : anuladasQ.length ? (anuladasQ.some((q) => q.codigo) ? 'sim' : 'nao') : 'nao-sei'
  const junto = juntarRestantes(lidas.contagens, lidas.confianca, semClassificacaoDaPrevia(previa, escolhas), (previa.restantes ?? []).map(({ estado: _x, ...r }) => r), e.decisoesAssuntos, new Set(e.editalItens.map((i) => i.n)))
  const { contagens, confianca } = junto
  if (!Object.keys(contagens).length) return null
  const semClass = junto.sem
  const cob = coberturaDaProva({ total: ficha.total, anuladas: ficha.anuladas, contagens, semClassificacao: semClass })
  const anuladasPorItem: Record<number, number> = {}
  for (const q of anuladasQ) {
    const n = q.codigo ? porCodigo.get(q.codigo)?.item.n : undefined
    if (n !== undefined && contagens[n] !== undefined) anuladasPorItem[n] = (anuladasPorItem[n] ?? 0) + 1
  }
  return {
    ...ficha,
    registroDeImportacao: { esquema: ESQUEMA_DA_PROVA, em: hoje, totalOriginal: ficha.total, anuladas: ficha.anuladas, classificadas: cob.classificadas, semClassificacao: cob.semClassificacao, convencao: nasContagens },
    anuladasPorItem: Object.keys(anuladasPorItem).length ? anuladasPorItem : undefined,
    versaoPrompt: ficha.versaoPrompt ?? `${VERSAO_PROMPT_PROVAS}/${previa.contrato}`,
    anuladasNasContagens: nasContagens,
    id: `prova-${k}`,
    contagens,
    confianca,
    hash: previa.hash,
    bruto: previa.texto.slice(0, 20_000),
    adicionadaEm: hoje,
    gabaritoEm: ficha.anuladas > 0 ? hoje : undefined,
    ativa: true,
    fonte: previa.fonte || ficha.fonte || 'Colada na Central',
    contrato: previa.contrato,
    semClassificacao: semClass,
    naoMapeadas: junto.restantes.length ? junto.restantes : undefined,
    questoes: previa.questoes?.map((q) => ({ ...q, n: q.codigo ? porCodigo.get(q.codigo)?.item.n : undefined })),
    impressao: previa.impressao,
  }
}

/** Grava as provas e recalcula a incidência dos itens pelo critério do plano. Não mexe em Log, sessões, ciclo nem revisões. */
export function recalcular(e: EstadoApp, provas: ProvaAnterior[], hoje: string): EstadoApp {
  const criterio = criterioDoPlano(e, provasBancaDe(e), hoje)
  const antes = { ...e, provasAnteriores: provas }
  const depois = aplicarCriterioDasProvas(antes, criterio, hoje)
  // aplicarCriterioDasProvas devolve o estado de entrada quando o critério deixaria o plano sem nenhuma contagem
  // (todas as provas fora do filtro ou desativadas): aí a incidência fica sem dados em vez de zerada.
  if (depois === antes && provas.length) return semNenhumaProvaNaConta(antes, hoje)
  return depois
}

function semNenhumaProvaNaConta(e: EstadoApp, hoje: string): EstadoApp {
  const criterio = criterioDoPlano(e, '', hoje)
  const temAlguma = (e.provasAnteriores ?? []).some((p) => !motivoDeFora(p, criterio.filtro, hoje) && Object.values(p.contagens).some((q) => q > 0))
  if (temAlguma) return e
  // Nenhuma prova conta: tira a incidência derivada. Ausente (undefined) quer dizer "sem dados", nunca zero.
  return { ...e, editalItens: e.editalItens.map((i) => (i.incid === undefined ? i : { ...i, incid: undefined, pct: undefined })) }
}

/** A prova já está no plano (mesmo documento, mesma identificação ou mesmas contagens)? Importar de novo não soma nada. */
export function provaJaCadastrada(e: EstadoApp, prova: Pick<ProvaAnterior, 'hash' | 'contagens'> & FichaProva): ProvaAnterior | undefined {
  const lista = provasDoEstado(e)
  return (
    (prova.hash ? lista.find((p) => p.hash === prova.hash) : undefined) ??
    provaRepetida(prova, lista) ??
    (somaDaProva(prova) > 0 ? lista.find((p) => !p.semDados && assinaturaDeContagens(p.contagens) === assinaturaDeContagens(prova.contagens)) : undefined)
  )
}

export function incorporarProva(e: EstadoApp, prova: ProvaAnterior, o: { hoje: string; agora?: string; somarMesmoAssim?: boolean }): ResultadoDaAtualizacao & { repetida?: ProvaAnterior; erro?: string } {
  const hoje = o.hoje
  // Última barreira: o domínio também recusa prova com contagem ou metadado inválido, venha da tela que vier.
  const erros = [...errosDaFicha(prova), ...errosDasContagens(prova.contagens, prova.total)]
  if (erros.length) return { estado: e, impacto: { linhas: [], resumo: `Prova não salva: ${erros[0]}`, semMudanca: true }, erro: erros.join(' ') }
  const repetida = o.somarMesmoAssim ? undefined : provaJaCadastrada(e, prova)
  if (repetida) return { estado: e, impacto: { linhas: [], resumo: `Esta prova já está no plano (${rotuloDaProva(repetida)}): nada foi somado.`, semMudanca: true }, repetida }
  // Mesmo exame em outro caderno: guarda a prova, mas desativada, para não contar as mesmas questões duas vezes.
  const parecida = o.somarMesmoAssim ? [] : sobreposicoesDe(prova, provasDoEstado(e))
  if (parecida.length) prova = { ...prova, ativa: false }
  const lista = [...provasDoEstado(e), prova]
  const depois = recalcular(e, lista, hoje)
  const impacto = impactoDaAtualizacao(e, depois, hoje)
  const fora = motivoDeFora(prova, criterioDoPlano(e, '', hoje).filtro, hoje)
  const estado = comEvento(depois, {
    em: o.agora,
    tipo: 'prova',
    titulo: `Prova adicionada: ${rotuloDaProva(prova)}`,
    detalhe: `${Math.round(somaDaProva(prova))} questões em ${Object.keys(prova.contagens).length} assuntos${fora ? `; fora da conta pelo filtro atual (${fora})` : ''}${parecida.length ? `; entrou desativada: parece outro caderno de “${rotuloDaProva(parecida[0])}”` : ''}`,
    fonte: prova.fonte,
    impacto: impacto.linhas,
  })
  return { estado, impacto }
}

/**
 * Reimportação corrigida da MESMA prova (mesma identificação ou mesmas questões): troca as contagens depois da conferência,
 * sem criar uma segunda prova. A versão antiga fica na própria prova (versoesAnteriores) e no histórico da Central.
 * Repetir a mesma substituição não muda nada.
 */
export function substituirProva(e: EstadoApp, id: string, nova: ProvaAnterior, hoje: string): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const erros = [...errosDaFicha(nova), ...errosDasContagens(nova.contagens, nova.total)]
  if (erros.length) return recusar(e, `Prova não substituída: ${erros[0]}`)
  const igual = assinaturaDeContagens(p.contagens) === assinaturaDeContagens(nova.contagens) && p.anuladas === nova.anuladas && p.total === nova.total && p.anuladasNasContagens === nova.anuladasNasContagens
  if (igual) return { estado: e, impacto: { linhas: [], resumo: `A prova ${rotuloDaProva(p)} já está com estas contagens: nada mudou.`, semMudanca: true } }
  const anterior: VersaoAnteriorDaProva = { em: hoje, motivo: 'substituída por importação corrigida', contagens: p.contagens, anuladas: p.anuladas, total: p.total, hash: p.hash }
  const depois = trocarProva(e, id, (x) => ({
    ...x,
    ...nova,
    id: x.id,
    ativa: x.ativa,
    adicionadaEm: x.adicionadaEm,
    gabaritoEm: nova.anuladas !== x.anuladas ? hoje : x.gabaritoEm,
    versoesAnteriores: [...(x.versoesAnteriores ?? []), anterior].slice(-10),
  }), hoje)
  return comImpacto(e, depois, { tipo: 'prova-corrigida', titulo: `Prova substituída pela versão corrigida: ${rotuloDaProva(p)}`, detalhe: `${Math.round(somaDaProva(p))} → ${Math.round(somaDaProva(nova))} questões classificadas; a versão anterior ficou guardada` }, hoje)
}

/** Prompt para reclassificar UMA prova já guardada (classificação incompleta ou convenção das anuladas desconhecida). O app não chama IA: a pessoa cola a resposta de volta em "Adicionar prova". */
export function promptDeReanalise(e: EstadoApp, p: ProvaAnterior): string {
  const sit = situacaoDaClassificacao(p)
  const cob = coberturaDaProva(p)
  const id = [p.concurso, p.cargo, p.banca, p.data].filter(Boolean).join(' · ') || 'prova sem identificação'
  return `REANÁLISE DE UMA PROVA JÁ IMPORTADA: ${id}.
O que está registrado: ${p.total ?? 'total não informado'} questões, ${p.anuladas} anulada(s), ${cob.classificadas} classificadas${cob.semClassificacao ? `, ${cob.semClassificacao} sem classificação` : ''}. Convenção das anuladas: ${p.anuladasNasContagens === 'sim' ? 'incluídas nas contagens' : p.anuladasNasContagens === 'nao' ? 'ficaram de fora das contagens' : 'desconhecida'}.
Por que reanalisar: ${sit.motivos.join(' ') || 'conferência.'}
Refaça a classificação de TODAS as questões da prova (não só das que faltam), inclusive as anuladas: anulada CONTA no assunto dela, uma vez só. Repita na linha PROVA o concurso, o cargo, a banca e a data acima, para o app reconhecer que é a mesma prova e oferecer a substituição. Não invente classificação: questão que você não consegue ligar a um item do edital vai como "nao-classificada" ou "fora".

${promptDeProvas(e)}`
}

// ---------------------------------------------------------------- gerenciar

const trocarProva = (e: EstadoApp, id: string, f: (p: ProvaAnterior) => ProvaAnterior, hoje: string): EstadoApp => recalcular(e, provasDoEstado(e).map((p) => (p.id === id ? f(p) : p)), hoje)

function comImpacto(antes: EstadoApp, depois: EstadoApp, ev: { tipo: Parameters<typeof comEvento>[1]['tipo']; titulo: string; detalhe?: string; fonte?: string }, hoje: string): ResultadoDaAtualizacao {
  const impacto = impactoDaAtualizacao(antes, depois, hoje)
  return { estado: comEvento(depois, { ...ev, impacto: impacto.linhas }), impacto }
}

export function ativarProva(e: EstadoApp, id: string, ativa: boolean, hoje: string): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const depois = trocarProva(e, id, (x) => ({ ...x, ativa }), hoje)
  return comImpacto(e, depois, { tipo: 'prova-ativada', titulo: `${ativa ? 'Prova ativada' : 'Prova desativada'} neste plano: ${rotuloDaProva(p)}` }, hoje)
}

/** Tira a prova do plano. A confirmação fica a cargo da tela. */
export function excluirProva(e: EstadoApp, id: string, hoje: string): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const depois = recalcular(e, provasDoEstado(e).filter((x) => x.id !== id), hoje)
  return comImpacto(e, depois, { tipo: 'prova-removida', titulo: `Prova excluída: ${rotuloDaProva(p)}`, detalhe: `${Math.round(somaDaProva(p))} questões deixaram a base` }, hoje)
}

/** Quantas provas e questões saem com "Retirar todas": só para a confirmação mostrar. */
export function resumoDeRetirarTodas(e: EstadoApp): { provas: number; questoes: number } {
  const lista = provasDoEstado(e)
  return { provas: lista.length, questoes: Math.round(lista.reduce((s, p) => s + somaDaProva(p), 0)) }
}

export const DIAS_PARA_DESFAZER_RETIRADA = 7

const maisDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10)

/** O Desfazer da última retirada ainda vale? (7 dias; some depois ou quando for usado.) */
export function retiradaDesfazivel(e: EstadoApp, hoje: string): FotoDaRetiradaDeProvas | null {
  const f = e.ultimaRetiradaDeProvas
  return f && hoje <= f.ate ? f : null
}

/**
 * Tira TODAS as provas do plano de uma vez. A incidência que elas geraram sai junto (fica "sem dados", nunca zero);
 * ligações emprestadas entre concursos ficam guardadas, mas sem prova de origem não emprestam nada.
 * Recalcula a partir do estado recebido, para a sincronia refazer a retirada sobre a nuvem sem trazer as provas de volta.
 * Guarda uma foto (ultimaRetiradaDeProvas) para o Desfazer, que vale por 7 dias.
 */
export function retirarTodasAsProvas(e: EstadoApp, hoje: string): ResultadoDaAtualizacao {
  const lista = provasDoEstado(e)
  if (!lista.length) return { estado: e, impacto: { linhas: [], resumo: 'Não há provas no plano.', semMudanca: true } }
  const n = lista.length
  const q = Math.round(lista.reduce((s, p) => s + somaDaProva(p), 0))
  const itens: FotoDaRetiradaDeProvas['itens'] = {}
  for (const i of e.editalItens) if (i.incid !== undefined || i.pct !== undefined) itens[i.n] = { incid: i.incid, pct: i.pct }
  const foto: FotoDaRetiradaDeProvas = { em: new Date().toISOString(), ate: maisDias(hoje, DIAS_PARA_DESFAZER_RETIRADA), resumo: `${n} ${n === 1 ? 'prova' : 'provas'}, ${q} questões`, provas: lista, legado: !e.provasAnteriores, itens }
  const depois: EstadoApp = {
    ...e,
    provasAnteriores: [],
    ultimaRetiradaDeProvas: foto,
    editalItens: e.editalItens.map((i) => (i.incid === undefined && i.pct === undefined ? i : { ...i, incid: undefined, pct: undefined })),
  }
  return comImpacto(e, depois, { tipo: 'prova-removida', titulo: `Todas as provas retiradas (${n})`, detalhe: `${q} questões deixaram a base` }, hoje)
}

/**
 * Devolve as provas da última retirada. Recalcula a partir do estado recebido: provas que ele adicionou depois ficam,
 * as devolvidas entram junto (sem repetir a mesma prova; id em conflito ganha outro), e o resto do plano não é tocado.
 * Sem nada adicionado depois, a incidência volta exatamente como estava.
 */
export function desfazerRetiradaDeProvas(e: EstadoApp, hoje: string): ResultadoDaAtualizacao {
  const f = retiradaDesfazivel(e, hoje)
  if (!f) return { estado: e, impacto: { linhas: [], resumo: 'Não há retirada para desfazer.', semMudanca: true } }
  const atuais = e.provasAnteriores ?? []
  const base = { ...e }
  delete base.ultimaRetiradaDeProvas
  let depois: EstadoApp
  if (!atuais.length) {
    const itens = e.editalItens.map((i) => {
      const a = f.itens[i.n]
      return a && i.incid === undefined ? { ...i, incid: a.incid, pct: a.pct } : i
    })
    depois = { ...base, editalItens: itens }
    if (f.legado) delete depois.provasAnteriores
    else depois.provasAnteriores = f.provas
  } else {
    const ids = new Set(atuais.map((p) => p.id))
    const devolver: ProvaAnterior[] = []
    for (const p of f.provas) {
      if (provaRepetida(p, [...atuais, ...devolver])) continue
      let id = p.id
      for (let k = 2; ids.has(id); k++) id = `${p.id}-d${k}`
      ids.add(id)
      devolver.push({ ...p, id })
    }
    depois = recalcular(base, [...devolver, ...atuais], hoje)
  }
  return comImpacto(e, depois, { tipo: 'prova', titulo: 'Retirada das provas desfeita', detalhe: f.resumo }, hoje)
}

export function corrigirFicha(e: EstadoApp, id: string, mudar: Partial<FichaProva>, hoje: string): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  if (mudar.data !== undefined && mudar.data.trim() && !normalizarData(mudar.data)) return recusar(e, `Data “${mudar.data}” inválida. Use AAAA-MM-DD, DD/MM/AAAA ou só o ano.`)
  const nova: ProvaAnterior = { ...p, ...mudar, data: mudar.data !== undefined ? normalizarData(mudar.data) : p.data, semDados: false }
  const problema = erroNovo(p, nova)
  if (problema) return recusar(e, problema)
  const depois = trocarProva(e, id, () => nova, hoje)
  return comImpacto(e, depois, { tipo: 'prova-corrigida', titulo: `Ficha corrigida: ${rotuloDaProva(p)}` }, hoje)
}

/** Corrige a classificação: troca as contagens da prova (confiança 1 nos assuntos mexidos à mão). */
export function corrigirClassificacao(e: EstadoApp, id: string, contagens: Record<number, number>, hoje: string): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const limpas: Record<number, number> = {}
  const conf: Record<number, number> = { ...(p.confianca ?? {}) }
  for (const [n, q] of Object.entries(contagens)) {
    if (!(q > 0)) continue
    limpas[Number(n)] = q
    if ((p.contagens[Number(n)] ?? 0) !== q || conf[Number(n)] === undefined) conf[Number(n)] = 1
  }
  for (const n of Object.keys(conf)) if (!limpas[Number(n)]) delete conf[Number(n)]
  if (!Object.keys(limpas).length) return { estado: e, impacto: { linhas: [], resumo: 'A prova ficaria sem nenhuma questão: exclua a prova em vez disso.', semMudanca: true } }
  const problema = erroNovo(p, { ...p, contagens: limpas })
  if (problema) return recusar(e, problema)
  const depois = trocarProva(e, id, (x) => ({ ...x, contagens: limpas, confianca: conf }), hoje)
  return comImpacto(e, depois, { tipo: 'prova-corrigida', titulo: `Classificação corrigida: ${rotuloDaProva(p)}` }, hoje)
}

/** Dá ou atualiza o gabarito: as questões anuladas saem da contagem e a prova vale no máximo o resto. */
export function atualizarGabarito(e: EstadoApp, id: string, anuladas: number, hoje: string): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  if (!Number.isFinite(anuladas) || anuladas < 0 || !Number.isInteger(anuladas)) return recusar(e, 'O número de anuladas precisa ser um inteiro, zero ou mais.')
  const n = anuladas
  const problema = erroNovo(p, { ...p, anuladas: n })
  if (problema) return recusar(e, problema)
  const depois = trocarProva(e, id, (x) => ({ ...x, anuladas: n, gabaritoEm: hoje }), hoje)
  return comImpacto(e, depois, { tipo: 'gabarito', titulo: `Gabarito atualizado: ${rotuloDaProva(p)}`, detalhe: `${n} ${n === 1 ? 'questão anulada' : 'questões anuladas'}` }, hoje)
}

export interface MudancaDeReprocesso {
  n: number
  item: string
  antes: number
  depois: number
}

/** Refaz a classificação da prova com o texto guardado contra o edital de agora. Só mostra; aplicar é `aplicarReprocesso`. */
export function previaDoReprocesso(e: EstadoApp, id: string): { previa: PreviaDaProva; mudancas: MudancaDeReprocesso[] } | null {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p?.bruto) return null
  const previa = previaDaProva(e, p, p.bruto, p.fonte)
  const novas = contagensDasLinhas(previa.linhas).contagens
  const nomes = new Map(e.editalItens.map((i) => [i.n, i.item]))
  const mudancas: MudancaDeReprocesso[] = []
  for (const n of new Set([...Object.keys(p.contagens), ...Object.keys(novas)].map(Number))) {
    const a = p.contagens[n] ?? 0
    const d = novas[n] ?? 0
    if (Math.abs(a - d) > 1e-9) mudancas.push({ n, item: nomes.get(n) ?? `item ${n} (já não está no edital)`, antes: a, depois: d })
  }
  return { previa, mudancas }
}

export function aplicarReprocesso(e: EstadoApp, id: string, escolhas: Record<number, number | null> = {}, hoje: string): ResultadoDaAtualizacao {
  const r = previaDoReprocesso(e, id)
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!r || !p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const { contagens, confianca } = contagensDasLinhas(r.previa.linhas, escolhas)
  if (!Object.keys(contagens).length) return { estado: e, impacto: { linhas: [], resumo: 'O reprocesso não achou nenhum assunto: a prova ficou como estava.', semMudanca: true } }
  const depois = trocarProva(e, id, (x) => ({ ...x, contagens, confianca }), hoje)
  return comImpacto(e, depois, { tipo: 'reprocesso', titulo: `Prova reprocessada: ${rotuloDaProva(p)}`, detalhe: `${r.mudancas.length} assuntos mudaram` }, hoje)
}

// ---------------------------------------------------------------- comparar

export interface LinhaComparacao {
  n: number
  materia: string
  item: string
  a: number
  b: number
  /** Parte de cada prova no total dela (0 a 1), para comparar provas de tamanhos diferentes. */
  parteA: number
  parteB: number
}

export function compararProvas(e: EstadoApp, a: ProvaAnterior, b: ProvaAnterior): { linhas: LinhaComparacao[]; totalA: number; totalB: number } {
  const totalA = somaDaProva(a) * escalaDaProva(a)
  const totalB = somaDaProva(b) * escalaDaProva(b)
  const nomes = new Map(e.editalItens.map((i) => [i.n, i]))
  const materia = new Map(e.materias.map((m) => [m.id, m.nome]))
  const ns = new Set([...Object.keys(a.contagens), ...Object.keys(b.contagens)].map(Number))
  const linhas: LinhaComparacao[] = [...ns].map((n) => {
    const i = nomes.get(n)
    const qa = (a.contagens[n] ?? 0) * escalaDaProva(a)
    const qb = (b.contagens[n] ?? 0) * escalaDaProva(b)
    return { n, materia: i ? (materia.get(i.materiaId) ?? '') : '', item: i?.item ?? `item ${n} (já não está no edital)`, a: qa, b: qb, parteA: totalA ? qa / totalA : 0, parteB: totalB ? qb / totalB : 0 }
  })
  linhas.sort((x, y) => Math.abs(y.parteA - y.parteB) - Math.abs(x.parteA - x.parteB) || y.a + y.b - (x.a + x.b))
  return { linhas, totalA, totalB }
}

// ---------------------------------------------------------------- planilha (CSV ou XLSX já lidos em linhas)

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

const PAPEIS: Record<string, RegExp> = {
  assunto: /^(assunto|topico|item|conteudo|codigo|cod|descricao|tema)s?$/,
  questoes: /^(questoes|quantidade|qtd|qtde|total|n|numero de questoes|incidencia|ocorrencias)$/,
  materia: /^(materia|disciplina)s?$/,
  prova: /^(prova|concurso|exame)$/,
  banca: /^banca$/,
  data: /^(data|ano|data da prova)$/,
  cargo: /^cargo$/,
  orgao: /^(orgao|instituicao)$/,
  totalProva: /^(total da prova|total de questoes|questoes da prova)$/,
  anuladas: /^(anuladas|questoes anuladas)$/,
}

export interface ProvasDaPlanilha {
  /** Texto no formato "PROVA: … | …" e "código: quantidade" que a prévia lê. */
  texto: string
  provas: number
  linhasLidas: number
  ignoradas: number
  /** Colunas que reconheci, para a pessoa conferir. */
  colunas: string[]
}

/** Converte as linhas de uma planilha (uma aba) no mesmo texto que a IA devolveria, para passar pela mesma prévia. */
export function provasDaPlanilha(linhas: string[][]): ProvasDaPlanilha | null {
  let cab = -1
  let idx: Record<string, number> = {}
  for (let r = 0; r < Math.min(linhas.length, 15); r++) {
    const achados: Record<string, number> = {}
    linhas[r].forEach((c, k) => {
      const t = semAcento(c).replace(/[^a-z0-9 ]/g, '').trim()
      for (const [papel, re] of Object.entries(PAPEIS)) if (re.test(t) && achados[papel] === undefined) achados[papel] = k
    })
    if (achados.assunto !== undefined && achados.questoes !== undefined) {
      cab = r
      idx = achados
      break
    }
  }
  if (cab < 0) return null
  const celula = (l: string[], papel: string) => (idx[papel] === undefined ? '' : (l[idx[papel]] ?? '').trim())
  const grupos = new Map<string, { cabecalho: string; linhas: string[] }>()
  let lidas = 0
  let ignoradas = 0
  for (const l of linhas.slice(cab + 1)) {
    const assunto = celula(l, 'assunto')
    const q = Number(celula(l, 'questoes').replace(',', '.'))
    if (!assunto) continue
    if (!(q > 0) || !Number.isFinite(q)) {
      ignoradas++
      continue
    }
    const cab2 = [celula(l, 'prova'), celula(l, 'orgao'), celula(l, 'cargo'), celula(l, 'banca'), celula(l, 'data'), celula(l, 'totalProva'), celula(l, 'anuladas')]
    const temCab = cab2.some(Boolean)
    const chave = temCab ? cab2.join('|') : ''
    const g = grupos.get(chave) ?? { cabecalho: temCab ? `PROVA: ${cab2.join(' | ')}` : '', linhas: [] }
    const materia = celula(l, 'materia')
    if (materia && g.linhas.length === 0) g.linhas.push(`# ${materia}`)
    else if (materia && !g.linhas.includes(`# ${materia}`)) g.linhas.push(`# ${materia}`)
    g.linhas.push(/^\d{1,3}\.\d{1,3}$/.test(assunto) ? `${assunto}: ${Math.round(q)}` : `${assunto} (${Math.round(q)})`)
    grupos.set(chave, g)
    lidas++
  }
  if (!lidas) return null
  const texto = [...grupos.values()].map((g) => [g.cabecalho, ...g.linhas].filter(Boolean).join('\n')).join('\n\n')
  return { texto, provas: grupos.size, linhasLidas: lidas, ignoradas, colunas: Object.keys(idx) }
}

/** Separa a entrada em provas (cada "PROVA: …" é uma) e devolve a ficha e o texto de cada. */
export function provasDoTexto(texto: string, base: FichaProva): { ficha: FichaProva; texto: string; erros: string[] }[] {
  const blocos = dividirProvas(texto)
  if (!blocos.length) return [{ ficha: base, texto, erros: [] }]
  return blocos.map((b) => ({
    ficha: {
      ...base,
      ...Object.fromEntries(Object.entries(b.ficha ?? {}).filter(([, v]) => v !== '' && v !== null && v !== 0)),
    } as FichaProva,
    texto: b.texto,
    erros: b.erros,
  }))
}

// ---------------------------------------------------------------- prompt

/** Prompt para levar a qualquer IA (ChatGPT, Claude, Gemini) junto com o PDF, a imagem ou o link da prova. */
export function promptDeProvas(e: EstadoApp): string {
  const base = promptParaIA(indiceDoEdital(e).rascunho, 'provas', provasBancaDe(e))
  return `${base}
Observações sobre o arquivo que eu vou anexar (PDF, foto, texto ou link público): se for imagem ou PDF digitalizado, leia o texto das questões antes de classificar. Questão anulada CONTA: classifique-a por assunto como as outras. Se o gabarito estiver no arquivo, informe QUANTAS questões foram anuladas na linha PROVA (só informação; elas não saem das contagens). Se houver mais de um caderno da mesma aplicação (A, B, C…), conte só um deles. Não invente questão nem assunto.
${PROMPT_DETALHADO}
`
}

export type { PreviaDaProva as Previa }
export { hashDoTexto }
