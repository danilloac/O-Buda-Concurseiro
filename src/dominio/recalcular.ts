// "Recalcular tudo" da Central de Inteligência.
//
// Quase tudo no app é calculado na hora (ganho, nota, prioridades, ciclo, nível pelo acerto, raiz e ramos pelo Log). O botão
// só serve para o que ficou GRAVADO a partir de uma estimativa e não se atualiza sozinho:
//   1. questões por matéria (Materia.questoesProva) que o app previu no assistente, quando provas, edital ou pesos mudam;
//   2. a incidência gravada nos itens do edital (incid e pct), derivada das provas e do critério do plano;
//   3. a quantidade de itens de cada matéria (itensEdital), derivada do edital.
//
// Limites (regra do Danillo: nunca sobrescrever o que foi dito por ele ou pelo edital):
//   - número 'digitado' ou 'edital' nunca muda; só 'estimado';
//   - número sem origem gravada (dado antigo) NÃO é trocado em silêncio: a pessoa escolhe quais refazer;
//   - nada do histórico, das sessões, das ligações feitas à mão, das provas ou do quadro por concurso é tocado;
//   - tudo local, sem IA; o que muda aparece antes (antes e depois) e dá para desfazer.

import { hojeISO } from './datas'
import { comEvento } from './central'
import { aplicarCriterioDasProvas, provasBancaDe, type MateriaRascunho, type Rascunho } from './importacao'
import { regrasDe } from './notaSimulada'
import { criterioDoPlano } from './incidencia'
import { evidenciaDasProvas, preencherQuadro, type EvidenciaDasProvas } from './sugestaoQuadro'
import type { Cofre } from './planos'
import type { EstadoApp, Materia } from './tipos'

export type OrigemGravada = NonNullable<Materia['questoesOrigem']>

export interface MudancaDeQuestoes {
  materiaId: string
  nome: string
  antes: number | null
  depois: number
  /** 'estimado' = o app previu e gravou; 'incerto' = dado antigo, não se sabe se foi digitado. */
  situacao: 'estimado' | 'incerto'
}

export interface MudancaDeItens {
  materiaId: string
  nome: string
  antes: number
  depois: number
}

export interface PlanoDeRecalculo {
  /** Questões que o app estimou e que mudam (já vão marcadas). */
  questoes: MudancaDeQuestoes[]
  /** Números sem origem gravada que mudariam se a pessoa permitir: nada muda sem a escolha dela. */
  duvidosas: MudancaDeQuestoes[]
  /** Matérias cujo número é do edital ou digitado: ficam como estão. */
  protegidas: { nome: string; questoes: number; origem: 'edital' | 'digitado' }[]
  itens: MudancaDeItens[]
  /** Itens do edital cuja incidência gravada muda, e em quantas matérias. */
  incidencia: { itens: number; materias: string[] }
  /** Nada a trocar (as escolhas feitas, ou nenhuma, não mudam nada). */
  semMudanca: boolean
}

export interface FotoDoRecalculo {
  em: string
  resumo: string
  materias: Record<string, { questoesProva: number | null; questoesOrigem?: OrigemGravada; itensEdital: number }>
  itens: Record<number, { incid?: number; pct?: number }>
}

/** O que as provas já importadas (deste plano e dos outros planos) dizem de cada matéria. Pesado: calcule uma vez por abertura. */
export function evidenciaDoRecalculo(e: EstadoApp, cofre: Cofre, hoje = hojeISO()): EvidenciaDasProvas {
  const r = rascunhoDoEstado(e, new Set())
  return evidenciaDasProvas(r, e, cofre, hoje)
}

/** Estado como rascunho do assistente: as matérias com itens, com o número fixo (edital, digitado) ou em aberto (a prever). */
function rascunhoDoEstado(e: EstadoApp, emAberto: Set<string>): Rascunho {
  const materias: MateriaRascunho[] = []
  for (const m of e.materias) {
    const itens = e.editalItens.filter((i) => i.materiaId === m.id)
    if (!itens.length) continue
    const contagem = new Map<string, number>()
    for (const i of itens) contagem.set(i.bloco, (contagem.get(i.bloco) ?? 0) + 1)
    const bloco = [...contagem].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    const fixa = m.questoesProva !== null && !emAberto.has(m.id) && m.questoesOrigem !== 'estimado'
    materias.push({
      nome: m.nome,
      bloco,
      // a incidência fica de fora: as provas entram pela evidência, e contar as duas vezes pesaria em dobro
      itens: itens.map((i) => ({ texto: i.item, nivel: i.nivel ?? 1, relev: null, incid: 0 })),
      questoes: fixa ? m.questoesProva : null,
      peso: m.pesoBloco,
      origemQuestoes: fixa ? (m.questoesOrigem === 'digitado' ? 'digitado' : 'edital') : undefined,
    })
  }
  return { concurso: e.parametros.concurso, banca: provasBancaDe(e), data: '', materias, regras: { blocos: regrasDe(e).blocos } }
}

/** A situação do número gravado de uma matéria. */
export function situacaoDoNumero(m: Materia): 'sem-numero' | 'edital' | 'digitado' | 'estimado' | 'incerto' {
  if (m.questoesProva === null) return 'sem-numero'
  return m.questoesOrigem ?? 'incerto'
}

/**
 * O que o botão mudaria. `permitidas` = ids das matérias de origem incerta que a pessoa aceitou refazer (as outras ficam).
 * Função pura: não grava nada.
 */
export function planejarRecalculo(e: EstadoApp, evidencia: EvidenciaDasProvas, permitidas: Set<string> = new Set(), hoje = hojeISO()): PlanoDeRecalculo {
  const protegidas: PlanoDeRecalculo['protegidas'] = []
  for (const m of e.materias) {
    const s = situacaoDoNumero(m)
    if (s === 'edital' || s === 'digitado') protegidas.push({ nome: m.nome, questoes: m.questoesProva as number, origem: s })
  }
  const contas = (abertas: Set<string>): MudancaDeQuestoes[] => {
    const emAberto = new Set<string>()
    for (const m of e.materias) {
      const s = situacaoDoNumero(m)
      if (s === 'estimado' || (s === 'incerto' && abertas.has(m.id))) emAberto.add(m.id)
    }
    const r = rascunhoDoEstado(e, emAberto)
    // só refaz o que já era número gravado: matéria sem número fica como está (preencher é do assistente)
    const novo = preencherQuadro(r.materias, { fonte: '', r, provas: evidencia })
    const out: MudancaDeQuestoes[] = []
    for (const mr of novo) {
      const m = e.materias.find((x) => x.nome === mr.nome)
      if (!m || !emAberto.has(m.id) || mr.questoes === null || mr.questoes === m.questoesProva) continue
      out.push({ materiaId: m.id, nome: m.nome, antes: m.questoesProva, depois: mr.questoes, situacao: situacaoDoNumero(m) === 'estimado' ? 'estimado' : 'incerto' })
    }
    return out
  }
  const questoes = contas(permitidas)
  const incertos = new Set(e.materias.filter((m) => situacaoDoNumero(m) === 'incerto').map((m) => m.id))
  // o que mudaria se a pessoa também deixasse refazer os números de origem incerta (só para mostrar; nada muda sem a escolha)
  const duvidosas = incertos.size > permitidas.size || !permitidas.size ? contas(incertos).filter((x) => x.situacao === 'incerto' && !permitidas.has(x.materiaId)) : []

  // itens do edital por matéria (derivado do edital)
  const contados = new Map<string, number>()
  for (const i of e.editalItens) contados.set(i.materiaId, (contados.get(i.materiaId) ?? 0) + 1)
  const itens: MudancaDeItens[] = e.materias
    .filter((m) => contados.has(m.id) && contados.get(m.id) !== m.itensEdital)
    .map((m) => ({ materiaId: m.id, nome: m.nome, antes: m.itensEdital, depois: contados.get(m.id)! }))

  // incidência gravada nos itens (derivada das provas e do critério do plano)
  const recalc = aplicarCriterioDasProvas(e, criterioDoPlano(e, provasBancaDe(e), hoje)).editalItens
  const antes = new Map(e.editalItens.map((i) => [i.n, i]))
  const materiasTocadas = new Set<string>()
  let nItens = 0
  for (const i of recalc) {
    const a = antes.get(i.n)
    if (!a) continue
    if ((a.incid ?? 0) !== (i.incid ?? 0) || Math.abs((a.pct ?? 0) - (i.pct ?? 0)) > 1e-9) {
      nItens++
      materiasTocadas.add(e.materias.find((m) => m.id === i.materiaId)?.nome ?? i.materiaId)
    }
  }

  return {
    questoes,
    duvidosas,
    protegidas,
    itens,
    incidencia: { itens: nItens, materias: [...materiasTocadas] },
    semMudanca: !questoes.length && !itens.length && nItens === 0,
  }
}

/** Há algo desatualizado agora? Para o aviso ao lado do botão. Não olha números de origem incerta (isso é decisão da pessoa). */
export function avisosDeDesatualizado(e: EstadoApp, evidencia: EvidenciaDasProvas, hoje = hojeISO()): string[] {
  const p = planejarRecalculo(e, evidencia, new Set(), hoje)
  const avisos: string[] = []
  if (p.questoes.length) avisos.push(`${p.questoes.length} número${p.questoes.length === 1 ? '' : 's'} de questões por matéria estimado${p.questoes.length === 1 ? '' : 's'} pelo app mudaria${p.questoes.length === 1 ? '' : 'm'} com as provas e o edital de agora`)
  if (p.incidencia.itens) avisos.push(`a incidência gravada de ${p.incidencia.itens} assunto${p.incidencia.itens === 1 ? '' : 's'} está diferente do que as provas dizem`)
  if (p.itens.length) avisos.push(`a quantidade de itens de ${p.itens.length} matéria${p.itens.length === 1 ? '' : 's'} não bate com o edital`)
  return avisos
}

/** Aplica o plano: troca só o que ele lista, guarda a foto do antes (para desfazer) e registra na Central. */
export function aplicarRecalculo(e: EstadoApp, plano: PlanoDeRecalculo, permitidas: Set<string> = new Set(), agora = new Date().toISOString()): EstadoApp {
  const hoje = hojeISO()
  const foto: FotoDoRecalculo = { em: agora, resumo: '', materias: {}, itens: {} }
  const guardar = (m: Materia) => {
    foto.materias[m.id] ??= { questoesProva: m.questoesProva, questoesOrigem: m.questoesOrigem, itensEdital: m.itensEdital }
  }
  const novoQ = new Map(plano.questoes.filter((x) => x.situacao === 'estimado' || permitidas.has(x.materiaId)).map((x) => [x.materiaId, x.depois]))
  const novoItens = new Map(plano.itens.map((x) => [x.materiaId, x.depois]))
  const materias = e.materias.map((m) => {
    const q = novoQ.get(m.id)
    const it = novoItens.get(m.id)
    if (q === undefined && it === undefined) return m
    guardar(m)
    return { ...m, ...(q !== undefined ? { questoesProva: q, questoesOrigem: 'estimado' as const } : {}), ...(it !== undefined ? { itensEdital: it } : {}) }
  })
  const comMaterias: EstadoApp = { ...e, materias }
  // a incidência é recalculada sobre o estado já com as matérias novas; só os itens mudam
  const recalc = aplicarCriterioDasProvas(comMaterias, criterioDoPlano(e, provasBancaDe(e), hoje)).editalItens
  const antes = new Map(e.editalItens.map((i) => [i.n, i]))
  const editalItens = e.editalItens.map((a, k) => {
    const i = recalc.find((x) => x.n === a.n) ?? recalc[k]
    if (!i || ((a.incid ?? 0) === (i.incid ?? 0) && Math.abs((a.pct ?? 0) - (i.pct ?? 0)) <= 1e-9)) return a
    foto.itens[a.n] = { incid: antes.get(a.n)?.incid, pct: antes.get(a.n)?.pct }
    return { ...a, incid: i.incid, pct: i.pct }
  })
  const partes = [
    novoQ.size ? `${novoQ.size} número${novoQ.size === 1 ? '' : 's'} de questões` : '',
    plano.itens.length ? `itens de ${plano.itens.length} matéria${plano.itens.length === 1 ? '' : 's'}` : '',
    Object.keys(foto.itens).length ? `incidência de ${Object.keys(foto.itens).length} assunto${Object.keys(foto.itens).length === 1 ? '' : 's'}` : '',
  ].filter(Boolean)
  foto.resumo = partes.join(', ') || 'nada mudou'
  const com = comEvento({ ...e, materias, editalItens, ultimoRecalculo: foto }, { tipo: 'recalculo', titulo: 'Recalculou tudo', detalhe: foto.resumo, fonte: 'botão da Central' })
  return com
}

/** Devolve o que o último "Recalcular tudo" trocou. Só desfaz se a foto existe. */
export function desfazerRecalculo(e: EstadoApp): EstadoApp {
  const f = e.ultimoRecalculo
  if (!f) return e
  const materias = e.materias.map((m) => {
    const antes = f.materias[m.id]
    return antes ? { ...m, questoesProva: antes.questoesProva, questoesOrigem: antes.questoesOrigem, itensEdital: antes.itensEdital } : m
  })
  const editalItens = e.editalItens.map((i) => {
    const antes = f.itens[i.n]
    return antes ? { ...i, incid: antes.incid, pct: antes.pct } : i
  })
  const sem = { ...e, materias, editalItens }
  delete sem.ultimoRecalculo
  return comEvento(sem, { tipo: 'recalculo', titulo: 'Desfez o último recálculo', detalhe: f.resumo, fonte: 'botão da Central' })
}
