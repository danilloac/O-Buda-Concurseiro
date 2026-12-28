// Provas anteriores na Central: prévia para validar, importação idempotente, correções, gabarito,
// reprocesso, comparação e sobreposição. O app NÃO lê PDF nem imagem nem chama IA: a pessoa leva o
// arquivo a uma IA, com o prompt daqui, e cola a resposta; texto colado e planilha o app lê direto.

import { hojeISO } from './datas'
import { comEvento, hashDoTexto, impactoDaAtualizacao, type ImpactoDaAtualizacao } from './central'
import { aplicarCriterioDasProvas, lerContagens, parecenca, promptParaIA, provasBancaDe, provasDoEstado, rascunhoDoEstado, type MateriaRascunho } from './importacao'
import { criterioDoPlano } from './incidencia'
import {
  chaveDaProva,
  dividirProvas,
  escalaDaProva,
  fichaVazia,
  identificada,
  motivoDeFora,
  norm,
  normalizarData,
  possivelmenteSemAnuladas,
  provaRepetida,
  rotuloDaProva,
  somaDaProva,
  type FichaProva,
  type ProvaAnterior,
} from './provasAnteriores'
import type { EstadoApp, ItemEdital } from './tipos'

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
  repetida?: { id: string; rotulo: string; motivo: 'documento' | 'identificacao' | 'contagens' }
  avisos: string[]
}

const assinaturaDeContagens = (c: Record<number, number>) =>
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

/** Lê a entrada e mostra o que o app entendeu, antes de qualquer coisa ser gravada. */
export function previaDaProva(e: EstadoApp, ficha: FichaProva, texto: string, fonte: string, escolhas: Record<number, number | null> = {}): PreviaDaProva {
  const indice = indiceDoEdital(e)
  const { linhas } = ligarLinhas(indice, texto)
  const hash = hashDoTexto(texto)
  const avisos: string[] = []
  if (!indice.itens.length) avisos.push('O plano ainda não tem edital: sem itens não dá para classificar as questões.')
  if (!linhas.length && texto.trim()) avisos.push('Não encontrei nenhuma linha com assunto e quantidade (como “1.3: 4” ou “Crase (12)”).')
  const { contagens, ignoradas } = contagensDasLinhas(linhas, escolhas)
  const soma = somaDaProva({ contagens })
  const sem = ignoradas.filter((l) => l.questoes > 0)
  if (sem.length) avisos.push(`${sem.length} ${sem.length === 1 ? 'linha ficou' : 'linhas ficaram'} sem assunto (${sem.reduce((s, l) => s + l.questoes, 0)} questões): não entram até você escolher o assunto ou ignorar.`)
  if (ficha.total !== null && soma > ficha.total) {
    avisos.push(`As contagens somam ${soma} questões e a prova tem ${ficha.total}: alguma questão foi ligada a mais de um assunto. A prova entra reduzida na mesma proporção, para valer no máximo o total dela.`)
  }
  if (possivelmenteSemAnuladas({ total: ficha.total, anuladas: ficha.anuladas, contagens: contagens })) {
    avisos.push(`A prova tem ${ficha.anuladas} anulada(s) e as contagens somam ${soma} de ${ficha.total}: parece que a IA deixou as anuladas de fora. Elas contam na incidência; peça à IA para classificá-las e some as linhas dessas questões.`)
  }
  if (ficha.total === null && soma > 0) avisos.push('Sem o total de questões da prova não dá para conferir se alguma questão foi contada em dois assuntos.')
  if (linhas.some((l) => l.versaoDiferente)) avisos.push('Há assuntos com número de versão diferente do item do edital (por exemplo Java 8 e Java 17): confira antes de aceitar.')
  if (!identificada(ficha)) avisos.push('Informe pelo menos dois entre concurso, cargo, banca e data: sem isso o app não reconhece a mesma prova importada de novo.')

  const existentes = provasDoEstado(e)
  let repetida: PreviaDaProva['repetida']
  const igualDoc = existentes.find((p) => p.hash && p.hash === hash)
  const igualId = provaRepetida(ficha, existentes)
  const igualContagem = soma > 0 ? existentes.find((p) => !p.semDados && assinaturaDeContagens(p.contagens) === assinaturaDeContagens(contagens)) : undefined
  if (igualDoc) repetida = { id: igualDoc.id, rotulo: rotuloDaProva(igualDoc), motivo: 'documento' }
  else if (igualId) repetida = { id: igualId.id, rotulo: rotuloDaProva(igualId), motivo: 'identificacao' }
  else if (igualContagem) repetida = { id: igualContagem.id, rotulo: rotuloDaProva(igualContagem), motivo: 'contagens' }

  for (const s of sobreposicoesDe({ ...fichaVazia(), ...ficha }, existentes)) {
    avisos.push(`Parece o mesmo exame de “${rotuloDaProva(s)}” em outro caderno: somar as duas contaria as mesmas questões duas vezes. Deixe só uma ativa.`)
  }
  return { ficha, fonte, texto, hash, linhas, repetida, avisos }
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
}

/** A prova pronta para guardar, depois das escolhas da pessoa na prévia. */
export function provaDaPrevia(e: EstadoApp, previa: PreviaDaProva, escolhas: Record<number, number | null>, hoje = hojeISO()): ProvaAnterior | null {
  const { contagens, confianca } = contagensDasLinhas(previa.linhas, escolhas)
  if (!Object.keys(contagens).length) return null
  const existentes = provasDoEstado(e)
  let k = existentes.length + 1
  while (existentes.some((p) => p.id === `prova-${k}`)) k++
  const ficha = { ...previa.ficha, data: normalizarData(previa.ficha.data) || '' }
  return {
    ...ficha,
    id: `prova-${k}`,
    contagens,
    confianca,
    hash: previa.hash,
    bruto: previa.texto.slice(0, 20_000),
    adicionadaEm: hoje,
    gabaritoEm: ficha.anuladas > 0 ? hoje : undefined,
    ativa: true,
    fonte: previa.fonte || ficha.fonte || 'Colada na Central',
  }
}

/** Grava as provas e recalcula a incidência dos itens pelo critério do plano. Não mexe em Log, sessões, ciclo nem revisões. */
function recalcular(e: EstadoApp, provas: ProvaAnterior[]): EstadoApp {
  const criterio = criterioDoPlano(e, provasBancaDe(e))
  const antes = { ...e, provasAnteriores: provas }
  const depois = aplicarCriterioDasProvas(antes, criterio)
  // aplicarCriterioDasProvas devolve o estado de entrada quando o critério deixaria o plano sem nenhuma contagem
  // (todas as provas fora do filtro ou desativadas): aí a incidência fica sem dados em vez de zerada.
  if (depois === antes && provas.length) return semNenhumaProvaNaConta(antes)
  return depois
}

function semNenhumaProvaNaConta(e: EstadoApp): EstadoApp {
  const criterio = criterioDoPlano(e)
  const temAlguma = (e.provasAnteriores ?? []).some((p) => !motivoDeFora(p, criterio.filtro) && Object.values(p.contagens).some((q) => q > 0))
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

export function incorporarProva(e: EstadoApp, prova: ProvaAnterior, o: { hoje?: string; agora?: string; somarMesmoAssim?: boolean } = {}): ResultadoDaAtualizacao & { repetida?: ProvaAnterior } {
  const hoje = o.hoje ?? hojeISO()
  const repetida = o.somarMesmoAssim ? undefined : provaJaCadastrada(e, prova)
  if (repetida) return { estado: e, impacto: { linhas: [], resumo: `Esta prova já está no plano (${rotuloDaProva(repetida)}): nada foi somado.`, semMudanca: true }, repetida }
  const lista = [...provasDoEstado(e), prova]
  const depois = recalcular(e, lista)
  const impacto = impactoDaAtualizacao(e, depois, hoje)
  const fora = motivoDeFora(prova, criterioDoPlano(e).filtro)
  const estado = comEvento(depois, {
    em: o.agora,
    tipo: 'prova',
    titulo: `Prova adicionada: ${rotuloDaProva(prova)}`,
    detalhe: `${Math.round(somaDaProva(prova))} questões em ${Object.keys(prova.contagens).length} assuntos${fora ? `; fora da conta pelo filtro atual (${fora})` : ''}`,
    fonte: prova.fonte,
    impacto: impacto.linhas,
  })
  return { estado, impacto }
}

// ---------------------------------------------------------------- gerenciar

const trocarProva = (e: EstadoApp, id: string, f: (p: ProvaAnterior) => ProvaAnterior): EstadoApp => recalcular(e, provasDoEstado(e).map((p) => (p.id === id ? f(p) : p)))

function comImpacto(antes: EstadoApp, depois: EstadoApp, ev: { tipo: Parameters<typeof comEvento>[1]['tipo']; titulo: string; detalhe?: string; fonte?: string }, hoje: string): ResultadoDaAtualizacao {
  const impacto = impactoDaAtualizacao(antes, depois, hoje)
  return { estado: comEvento(depois, { ...ev, impacto: impacto.linhas }), impacto }
}

export function ativarProva(e: EstadoApp, id: string, ativa: boolean, hoje = hojeISO()): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const depois = trocarProva(e, id, (x) => ({ ...x, ativa }))
  return comImpacto(e, depois, { tipo: 'prova-ativada', titulo: `${ativa ? 'Prova ativada' : 'Prova desativada'} neste plano: ${rotuloDaProva(p)}` }, hoje)
}

/** Tira a prova do plano. A confirmação fica a cargo da tela. */
export function excluirProva(e: EstadoApp, id: string, hoje = hojeISO()): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const depois = recalcular(e, provasDoEstado(e).filter((x) => x.id !== id))
  return comImpacto(e, depois, { tipo: 'prova-removida', titulo: `Prova excluída: ${rotuloDaProva(p)}`, detalhe: `${Math.round(somaDaProva(p))} questões deixaram a base` }, hoje)
}

export function corrigirFicha(e: EstadoApp, id: string, mudar: Partial<FichaProva>, hoje = hojeISO()): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const depois = trocarProva(e, id, (x) => ({ ...x, ...mudar, data: mudar.data !== undefined ? normalizarData(mudar.data) : x.data, semDados: false }))
  return comImpacto(e, depois, { tipo: 'prova-corrigida', titulo: `Ficha corrigida: ${rotuloDaProva(p)}` }, hoje)
}

/** Corrige a classificação: troca as contagens da prova (confiança 1 nos assuntos mexidos à mão). */
export function corrigirClassificacao(e: EstadoApp, id: string, contagens: Record<number, number>, hoje = hojeISO()): ResultadoDaAtualizacao {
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
  const depois = trocarProva(e, id, (x) => ({ ...x, contagens: limpas, confianca: conf }))
  return comImpacto(e, depois, { tipo: 'prova-corrigida', titulo: `Classificação corrigida: ${rotuloDaProva(p)}` }, hoje)
}

/** Dá ou atualiza o gabarito: as questões anuladas saem da contagem e a prova vale no máximo o resto. */
export function atualizarGabarito(e: EstadoApp, id: string, anuladas: number, hoje = hojeISO()): ResultadoDaAtualizacao {
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const n = Math.max(0, Math.round(anuladas))
  const depois = trocarProva(e, id, (x) => ({ ...x, anuladas: n, gabaritoEm: hoje }))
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

export function aplicarReprocesso(e: EstadoApp, id: string, escolhas: Record<number, number | null> = {}, hoje = hojeISO()): ResultadoDaAtualizacao {
  const r = previaDoReprocesso(e, id)
  const p = provasDoEstado(e).find((x) => x.id === id)
  if (!r || !p) return { estado: e, impacto: { linhas: [], resumo: '', semMudanca: true } }
  const { contagens, confianca } = contagensDasLinhas(r.previa.linhas, escolhas)
  if (!Object.keys(contagens).length) return { estado: e, impacto: { linhas: [], resumo: 'O reprocesso não achou nenhum assunto: a prova ficou como estava.', semMudanca: true } }
  const depois = trocarProva(e, id, (x) => ({ ...x, contagens, confianca }))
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
export function provasDoTexto(texto: string, base: FichaProva): { ficha: FichaProva; texto: string }[] {
  const blocos = dividirProvas(texto)
  if (!blocos.length) return [{ ficha: base, texto }]
  return blocos.map((b) => ({
    ficha: {
      ...base,
      ...Object.fromEntries(Object.entries(b.ficha ?? {}).filter(([, v]) => v !== '' && v !== null && v !== 0)),
    } as FichaProva,
    texto: b.texto,
  }))
}

// ---------------------------------------------------------------- prompt

/** Prompt para levar a qualquer IA (ChatGPT, Claude, Gemini) junto com o PDF, a imagem ou o link da prova. */
export function promptDeProvas(e: EstadoApp): string {
  const base = promptParaIA(indiceDoEdital(e).rascunho, 'provas', provasBancaDe(e))
  return `${base}
Observações sobre o arquivo que eu vou anexar (PDF, foto, texto ou link público): se for imagem ou PDF digitalizado, leia o texto das questões antes de classificar. Questão anulada CONTA: classifique-a por assunto como as outras. Se o gabarito estiver no arquivo, informe QUANTAS questões foram anuladas na linha PROVA (só informação; elas não saem das contagens). Se houver mais de um caderno da mesma aplicação (A, B, C…), conte só um deles. Não invente questão nem assunto.
`
}

export type { PreviaDaProva as Previa }
export { hashDoTexto }
