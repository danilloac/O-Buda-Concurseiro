import { resolvedorDeEquivalencias } from '../equivalencia'
import { somarDias } from '../evolucao'
import type { CausaErro, EstadoApp, LogQuestao } from '../tipos'
import type { ContextoExecucao } from './metodos'
import { emParalelo } from './metodos'
import {
  CRITERIOS_EFICACIA,
  confiancaDaTentativa,
  deltaPp,
  intervaloDoDeltaPp,
  nivelDeEvidencia,
  retornoObservadoPpPorHora,
  taxa,
  type Criterios,
  type Lado,
  type NivelDeEvidencia,
} from './eficacia'
import type { Avaliacao, EstadoDoResultado, Intervencao, PapelDaAvaliacao, RegistroDaRecomendacao, ResultadoDaIntervencao, SinalDoProblema, StatusDaIntervencao } from './tipos'

/**
 * Intervenções e avaliações comparáveis (etapa 2).
 *
 * Uma intervenção é UMA tentativa de um protocolo num assunto. O resultado é do protocolo executado (não de cada etapa e
 * não do planejado, se a pessoa fez outra coisa). A avaliação só aponta para linhas do Log: nunca copia nem duplica questão.
 *
 * Ordem no tempo: o Log só tem a DATA, sem hora. Por isso uma linha do mesmo dia da tentativa não tem ordem verificável e
 * só vira pós-teste se a pessoa a ligou à tentativa (vínculo manual). Pré = antes do dia de início; pós = depois do dia do fim.
 */

export const JANELA_BASELINE_DIAS = 60
export const VERSAO_DA_REGRA = 1

export const chaveDoAssunto = (materiaId: string, n: number) => `${materiaId}|${n}`

export interface NovaIntervencao {
  materiaId: string
  n: number
  protocoloPlanejadoId: string | null
  protocoloExecutadoId?: string | null
  sinal: SinalDoProblema
  causa?: CausaErro | null
  statusDaCausa?: Intervencao['statusDaCausa']
  contexto?: ContextoExecucao
  inicio: string
  motivo?: string
  fonte?: Intervencao['fonte']
  recomendacao?: RegistroDaRecomendacao
  minutosPlanejados?: number
}

const ABERTAS: StatusDaIntervencao[] = ['planejada', 'em-andamento']
const noEstado = (e: EstadoApp) => e.intervencoes ?? []

/**
 * Começa uma tentativa. Repetir a mesma chamada (mesmo assunto e protocolo, ainda aberta) devolve o mesmo estado:
 * abrir duas vezes não duplica a tentativa.
 */
export function iniciarIntervencao(e: EstadoApp, p: NovaIntervencao): EstadoApp {
  const chave = chaveDoAssunto(p.materiaId, p.n)
  const executado = p.protocoloExecutadoId === undefined ? p.protocoloPlanejadoId : p.protocoloExecutadoId
  const aberta = noEstado(e).find((i) => i.chave === chave && ABERTAS.includes(i.status) && i.protocoloExecutadoId === executado)
  if (aberta) return e
  const tentativa = noEstado(e).filter((i) => i.chave === chave).length + 1
  const contexto = p.contexto ?? 'exclusivo'
  const nova: Intervencao = {
    id: `iv-${chave}-${tentativa}`,
    chave,
    materiaId: p.materiaId,
    n: p.n,
    tentativa,
    protocoloPlanejadoId: p.protocoloPlanejadoId,
    protocoloExecutadoId: executado,
    sinal: p.sinal,
    meta: e.parametros.metaAcerto,
    causa: p.causa ?? null,
    statusDaCausa: p.statusDaCausa ?? (p.causa ? 'confirmada' : 'desconhecida'),
    contexto,
    paralelo: emParalelo(contexto),
    inicio: p.inicio,
    status: 'em-andamento',
    minutos: 0,
    sessaoIds: [],
    fonte: p.fonte ?? 'recomendacao',
    motivo: p.motivo ?? '',
    ...(p.recomendacao ? { recomendacao: p.recomendacao } : {}),
    ...(p.minutosPlanejados ? { minutosPlanejados: p.minutosPlanejados } : {}),
  }
  return { ...e, intervencoes: [...noEstado(e), nova] }
}

const trocar = (e: EstadoApp, id: string, f: (i: Intervencao) => Intervencao): EstadoApp => {
  const i = noEstado(e).findIndex((x) => x.id === id)
  if (i < 0) return e
  const antes = noEstado(e)[i]
  const depois = f(antes)
  if (depois === antes) return e
  return { ...e, intervencoes: noEstado(e).map((x, k) => (k === i ? depois : x)) }
}

/** Minutos das sessões ligadas, cada sessão uma vez só (duas parciais do timer somam; a mesma sessão repetida não). */
export function minutosDasSessoes(e: Pick<EstadoApp, 'sessoes'>, ids: string[]): number {
  const unicos = new Set(ids)
  return (e.sessoes ?? []).filter((s) => unicos.has(s.id)).reduce((a, s) => a + s.minutos, 0)
}

/** Liga sessões à tentativa e refaz os minutos. Idempotente: ligar a mesma sessão de novo não soma de novo. */
export function ligarSessoes(e: EstadoApp, id: string, sessaoIds: string[]): EstadoApp {
  return trocar(e, id, (i) => {
    const ids = [...new Set([...i.sessaoIds, ...sessaoIds])]
    const minutos = minutosDasSessoes(e, ids)
    return ids.length === i.sessaoIds.length && minutos === i.minutos ? i : { ...i, sessaoIds: ids, minutos }
  })
}

/** Encerra a tentativa. Encerrar de novo com o mesmo status não muda nada. */
export function encerrarIntervencao(e: EstadoApp, id: string, status: Exclude<StatusDaIntervencao, 'planejada' | 'em-andamento'>, hoje: string): EstadoApp {
  return trocar(e, id, (i) => (i.status === status && i.fim ? i : { ...i, status, fim: i.fim ?? hoje }))
}

/**
 * Encerra à mão uma tentativa em andamento. O fim é o dia da última sessão ligada (só questões feitas depois dele medem o pós);
 * sem nenhuma sessão ligada a tentativa fica "interrompida" e não vira fracasso do método.
 */
export function encerrarAgora(e: EstadoApp, id: string, hoje: string): EstadoApp {
  const iv = (e.intervencoes ?? []).find((i) => i.id === id)
  if (!iv || (iv.status !== 'em-andamento' && iv.status !== 'planejada')) return e
  const ids = new Set(iv.sessaoIds)
  const ult = (e.sessoes ?? []).filter((s) => ids.has(s.id)).map((s) => s.data).sort().pop()
  return encerrarIntervencao(e, id, ult ? 'concluida' : 'interrompida', ult ?? hoje)
}

/** A pessoa fez outro protocolo: o resultado passa a ser do que foi feito, e o original e o motivo ficam guardados (uma vez só). */
export function trocarProtocolo(e: EstadoApp, id: string, novoProtocoloId: string, justificativa: string): EstadoApp {
  return trocar(e, id, (i) => {
    if (i.protocoloExecutadoId === novoProtocoloId) return i
    return { ...i, protocoloExecutadoId: novoProtocoloId, original: i.original ?? { protocoloId: i.protocoloExecutadoId, justificativa: justificativa.trim() || 'Trocado pela pessoa.' } }
  })
}

/** Liga à mão uma linha do Log à tentativa (vale mesmo no mesmo dia). Refazer a ligação não duplica. */
export function vincularQuestoes(e: EstadoApp, id: string, logId: string, papel: Exclude<PapelDaAvaliacao, 'baseline'>): EstadoApp {
  const iv = noEstado(e).find((x) => x.id === id)
  const l = e.log.find((x) => x.id === logId)
  if (!iv || !l) return e
  const aval = avaliacaoDaLinha(l, iv, papel, 'manual', 'boa')
  const resto = (e.avaliacoes ?? []).filter((a) => !(a.intervencaoId === id && a.logId === logId))
  return { ...e, avaliacoes: [...resto, aval] }
}

// ---------------------------------------------------------------- avaliações a partir do Log

/** Inéditas e acertos de uma linha do Log. Sem `refeitas` informado, o app não sabe: zero inéditas confirmadas. */
export function ladoDaLinha(l: Pick<LogQuestao, 'resolvidas' | 'acertos' | 'refeitas' | 'acertosRefeitas'>): { lado: Lado; origem: Avaliacao['origemIneditas'] } {
  if (l.refeitas === undefined) return { lado: { ineditas: 0, acertos: 0 }, origem: 'desconhecida' }
  const ref = Math.min(Math.max(0, l.refeitas), l.resolvidas)
  const aRef = Math.min(l.acertosRefeitas ?? 0, ref)
  return { lado: { ineditas: l.resolvidas - ref, acertos: Math.max(0, Math.min(l.acertos, l.resolvidas) - aRef) }, origem: 'declarada' }
}

function avaliacaoDaLinha(l: LogQuestao, iv: Intervencao, papel: PapelDaAvaliacao, vinculo: 'manual' | 'auto', qualidade: Avaliacao['qualidade'], motivo?: string): Avaliacao {
  const { lado, origem } = ladoDaLinha(l)
  return {
    id: `${iv.id}|${papel}|${l.id}`,
    intervencaoId: iv.id,
    papel,
    chave: iv.chave,
    data: l.data,
    logId: l.id,
    ineditas: lado.ineditas,
    acertos: lado.acertos,
    total: l.resolvidas,
    origemIneditas: origem,
    ...(l.banca ? { banca: l.banca } : {}),
    ...(l.chutes !== undefined ? { chutes: l.chutes } : {}),
    qualidade,
    ...(motivo ? { motivoExclusao: motivo } : {}),
    vinculo,
  }
}

/** Data da primeira prova depois de `data` (ou undefined). */
export const proximaProvaApos = (e: Pick<EstadoApp, 'provas'>, data: string | undefined): string | undefined => (data ? e.provas.map((p) => p.data).filter((d) => d && d > data).sort()[0] : undefined)

const sobrepoe = (a: Intervencao, b: Intervencao, hoje: string): boolean => a.inicio <= (b.fim ?? hoje) && b.inicio <= (a.fim ?? hoje)

/** Data prevista para medir a retenção: `retencaoDias` depois do fim. */
export function retencaoPrevista(iv: Pick<Intervencao, 'fim'>, c: Criterios = CRITERIOS_EFICACIA, proximaProva?: string): string | undefined {
  if (!iv.fim) return undefined
  const data = somarDias(iv.fim, c.retencaoDias)
  // Nunca agenda a retenção na prova ou depois dela: se não cabe, antecipa para o dia anterior; se nem isso cabe, não agenda.
  if (proximaProva && proximaProva > iv.fim && data >= proximaProva) {
    const antes = somarDias(proximaProva, -1)
    return antes > iv.fim ? antes : undefined
  }
  return data
}

/**
 * As avaliações automáticas de uma tentativa, a partir do Log do plano. Cada linha ganha um papel (pré, pós, retenção) pela
 * data, ou fica de fora com o motivo. Nunca cria questão: só aponta para a linha.
 */
export function avaliacoesAutomaticas(e: EstadoApp, iv: Intervencao, hoje: string, c: Criterios = CRITERIOS_EFICACIA): Avaliacao[] {
  const resolver = resolvedorDeEquivalencias(e)
  const ret = iv.retencaoEm ?? retencaoPrevista(iv, c, proximaProvaApos(e, iv.fim))
  const concorrentes = noEstado(e).filter((o) => o.id !== iv.id && o.chave === iv.chave && sobrepoe(iv, o, hoje) && o.status !== 'recusada')
  const manuais = new Set((e.avaliacoes ?? []).filter((a) => a.intervencaoId === iv.id && a.vinculo === 'manual').map((a) => a.logId))
  const desde = somarDias(iv.inicio, -JANELA_BASELINE_DIAS)
  const out: Avaliacao[] = []
  for (const l of e.log) {
    if (l.materiaId !== iv.materiaId || resolver(l.materiaId, l.topico).item?.n !== iv.n) continue
    if (manuais.has(l.id)) continue
    const semInedita = ladoDaLinha(l).origem === 'desconhecida'
    const limitada = (papel: PapelDaAvaliacao, motivo: string) => out.push(avaliacaoDaLinha(l, iv, papel, 'auto', 'limitada', motivo))
    const excluida = (papel: PapelDaAvaliacao, motivo: string) => out.push(avaliacaoDaLinha(l, iv, papel, 'auto', 'excluida', motivo))
    if (l.data < iv.inicio) {
      if (l.data < desde) continue // fora da janela do baseline: não entra
      if (semInedita) limitada('pre', 'Não se sabe se eram questões inéditas.')
      else out.push(avaliacaoDaLinha(l, iv, 'pre', 'auto', 'boa'))
      continue
    }
    // A partir do dia do início: só vale depois do dia do fim.
    if (!iv.fim) {
      excluida('pos', 'A tentativa ainda está em andamento: não há ordem verificável entre a atividade e estas questões.')
      continue
    }
    if (l.data <= iv.fim) {
      excluida('pos', 'Feita no mesmo dia ou durante a tentativa: o Log não tem hora, então a ordem não é verificável. Ligue à mão se foi depois.')
      continue
    }
    const papel: PapelDaAvaliacao = ret && l.data >= ret ? 'retencao' : 'pos'
    if (semInedita) limitada(papel, 'Não se sabe se eram questões inéditas.')
    else if (concorrentes.length) limitada(papel, 'Outra intervenção no mesmo assunto ao mesmo tempo: a atribuição é incerta.')
    else out.push(avaliacaoDaLinha(l, iv, papel, 'auto', 'boa'))
  }
  return out
}

const somar = (xs: Avaliacao[]): Lado => ({ ineditas: xs.reduce((s, a) => s + a.ineditas, 0), acertos: xs.reduce((s, a) => s + a.acertos, 0) })
const boas = (xs: Avaliacao[], papel: PapelDaAvaliacao) => xs.filter((a) => a.papel === papel && a.qualidade === 'boa')
const pct = (v: number) => `${Math.round(v * 100)}%`

/**
 * Resultado da tentativa. Estados: abortado (interrompida sem dado: não é fracasso), pendente (falta o pós), inconclusivo
 * (amostra pequena), piorou, sem melhora clara, melhorou, pendente de retenção ou meta atingida (com retenção medida).
 * A piora fica registrada com o sinal negativo; nada é truncado.
 */
export function resultadoDaTentativa(iv: Intervencao, avals: Avaliacao[], c: Criterios = CRITERIOS_EFICACIA): ResultadoDaIntervencao {
  const pre = boas(avals, 'pre')
  const pos = boas(avals, 'pos')
  const reten = boas(avals, 'retencao')
  const antes = somar(pre)
  const depois = somar(pos)
  const ret = somar(reten)
  const meta = iv.meta ?? 0.7
  const delta = deltaPp(antes, depois)
  const pAntes = taxa(antes)
  const pDepois = taxa(depois)
  const pRet = ret.ineditas >= c.minRetencao ? taxa(ret) : null
  const ate = pre.length ? pre.map((a) => a.data).sort().at(-1)! : iv.inicio
  const bancas = (xs: Avaliacao[]) => new Set(xs.map((a) => a.banca).filter((b): b is string => !!b))
  const bPre = bancas(pre)
  const bPos = bancas(pos)
  // Condições muito diferentes (bancas sem nenhuma em comum) não são equivalentes: o resultado não entra na comparação.
  const comparavel = !(bPre.size && bPos.size && ![...bPre].some((b) => bPos.has(b)))
  const base = {
    ...(pre.length ? { baseline: { ...antes, ate } } : {}),
    ...(pos.length ? { pos: depois } : {}),
    ...(reten.length ? { retencao: ret } : {}),
    deltaPp: delta,
    minutosAtribuiveis: iv.minutos,
  }
  let sustentacao: ResultadoDaIntervencao['sustentacao'] = 'pendente'
  if (pRet !== null && pDepois !== null) sustentacao = (pDepois - pRet) * 100 >= c.quedaRetencaoPp ? 'baixa' : 'boa'
  const suficiente = antes.ineditas >= c.minInedFase && depois.ineditas >= c.minInedFase
  const poucaExecucao = !!iv.minutosPlanejados && iv.minutos < iv.minutosPlanejados * c.execucaoMinima && iv.status !== 'em-andamento'
  const valida = suficiente && comparavel && !poucaExecucao && iv.status !== 'abortada'
  const confianca = comparavel ? confiancaDaTentativa(antes.ineditas ? antes : null, depois.ineditas ? depois : null, c) : 'provisoria'
  const fim = (estado: EstadoDoResultado, razao: string): ResultadoDaIntervencao => ({ ...base, estado, ganhoEstimado: null, confianca, sustentacao, valida, razao })

  if (iv.status === 'abortada' || (iv.status === 'interrompida' && !depois.ineditas)) return fim('abortado', 'A tentativa foi interrompida antes de haver questões para medir. Não conta como fracasso do método.')
  if (!depois.ineditas) return fim('pendente', iv.fim ? 'Faltam questões inéditas depois da atividade para medir o resultado.' : 'A tentativa ainda está em andamento.')
  if (poucaExecucao) return fim('inconclusivo', `Pouca execução: ${iv.minutos} de ${iv.minutosPlanejados} min previstos. Com tão pouco do método feito, o resultado não prova nada sobre ele (não é fracasso).`)
  if (!antes.ineditas) return fim('inconclusivo', 'Não há questões inéditas anteriores do assunto para servir de linha de base.')
  if (!suficiente) return fim('inconclusivo', `Amostra pequena (${antes.ineditas} antes e ${depois.ineditas} depois; preciso de ${c.minInedFase} de cada). Não dá para afirmar.`)
  if (!comparavel) return fim('inconclusivo', 'As questões de antes e de depois são de condições diferentes (bancas sem nenhuma em comum): não dá para comparar como equivalentes.')
  const dp = delta ?? 0
  const frase = `Acerto em inéditas de ${pct(pAntes ?? 0)} para ${pct(pDepois ?? 0)} (${dp > 0 ? '+' : ''}${String(dp).replace('.', ',')} pp). Isto é mudança no acerto, não em pontos da prova.`
  if (dp <= -c.melhoriaMinPp) return fim('piorou', `${frase} Piorou: o app não vai insistir cegamente neste método.`)
  if (dp < c.melhoriaMinPp) return fim('sem-melhora', `${frase} Sem melhora clara em uma tentativa; uma tentativa não prova que o método não funciona.`)
  if ((pDepois ?? 0) >= meta) {
    if (sustentacao === 'baixa') return fim('melhorou', `${frase} Meta atingida, mas a retenção caiu: priorize consolidar e rever.`)
    if (sustentacao === 'pendente') return fim('pendente-retencao', `${frase} Meta atingida; a retenção ainda não foi medida (resultado imediato e provisório).`)
    return fim('meta-atingida', `${frase} Meta atingida e mantida na retenção.`)
  }
  return fim('melhorou', `${frase} Melhorou, mas ainda abaixo da meta de ${pct(meta)}.`)
}

// ---------------------------------------------------------------- recalcular tudo (idempotente)

/**
 * Refaz minutos, avaliações automáticas e resultado de cada tentativa a partir do que está no estado. Devolve o MESMO
 * estado quando nada muda: pode rodar depois de cada registro ou importação sem duplicar nem custar nada.
 * Vínculos manuais são preservados; avaliações de tentativas que não existem mais são descartadas.
 */
export function recalcularEvidencias(e: EstadoApp, hoje: string, c: Criterios = CRITERIOS_EFICACIA): EstadoApp {
  const ivs = noEstado(e)
  if (!ivs.length && !(e.avaliacoes ?? []).length) return e
  const manuais = (e.avaliacoes ?? []).filter((a) => a.vinculo === 'manual' && ivs.some((i) => i.id === a.intervencaoId))
  const novas_avaliacoes: Avaliacao[] = []
  const resolver = resolvedorDeEquivalencias(e)
  const jaLigadas = new Set(ivs.flatMap((i) => i.sessaoIds))
  const refeitas = ivs.map((iv0) => {
    // Sessões do mesmo assunto registradas enquanto a tentativa está aberta entram sozinhas (cada sessão em uma só tentativa).
    let iv = iv0
    if (iv.status === 'em-andamento') {
      const novas = (e.sessoes ?? []).filter((s) => !jaLigadas.has(s.id) && s.materiaId === iv.materiaId && s.data >= iv.inicio && s.topico.trim() && resolver(s.materiaId, s.topico).item?.n === iv.n)
      if (novas.length) {
        for (const s of novas) jaLigadas.add(s.id)
        iv = { ...iv, sessaoIds: [...iv.sessaoIds, ...novas.map((s) => s.id)] }
      }
    }
    const minutos = minutosDasSessoes(e, iv.sessaoIds)
    // A tentativa se encerra sozinha no dia da última sessão (o pós é medido depois dele): (1) feito o que o protocolo previa; ou
    // (2) chegaram questões inéditas suficientes depois da execução. Com pouca execução ela fecha como inconclusiva, nunca como fracasso.
    if (iv.status === 'em-andamento' && iv.minutosPlanejados) {
      const ultimo = (e.sessoes ?? []).filter((s) => iv.sessaoIds.includes(s.id)).map((s) => s.data).sort().at(-1)
      if (minutos >= iv.minutosPlanejados) {
        iv = { ...iv, status: 'concluida', fim: ultimo ?? iv.inicio }
      } else if (ultimo && minutos > 0) {
        const teste: Intervencao = { ...iv, minutos, status: 'concluida', fim: ultimo }
        const depois = avaliacoesAutomaticas(e, teste, hoje, c).filter((a) => a.papel === 'pos').reduce((t, a) => t + a.ineditas, 0)
        if (depois >= c.minInedFase) iv = { ...iv, status: minutos >= iv.minutosPlanejados * c.execucaoMinima ? 'concluida' : 'interrompida', fim: ultimo }
      }
    }
    const retencaoEm = iv.fim ? (iv.retencaoEm ?? retencaoPrevista(iv, c, proximaProvaApos(e, iv.fim))) : iv.retencaoEm
    const base: Intervencao = { ...iv, minutos, ...(retencaoEm ? { retencaoEm } : {}) }
    const avals = [...manuais.filter((a) => a.intervencaoId === iv.id), ...avaliacoesAutomaticas(e, base, hoje, c)]
    novas_avaliacoes.push(...avals.filter((a) => a.vinculo !== 'manual'))
    return { ...base, resultado: resultadoDaTentativa(base, avals, c) }
  })
  const mesmo = JSON.stringify(refeitas) === JSON.stringify(ivs) && JSON.stringify(ordenar([...manuais, ...novas_avaliacoes])) === JSON.stringify(ordenar(e.avaliacoes ?? []))
  return mesmo ? e : { ...e, intervencoes: refeitas, avaliacoes: ordenar([...manuais, ...novas_avaliacoes]) }
}

const ordenar = (xs: Avaliacao[]): Avaliacao[] => [...xs].sort((a, b) => a.id.localeCompare(b.id))

// ---------------------------------------------------------------- eficácia por protocolo

export interface FiltroDeEficacia {
  materiaId?: string
  n?: number
  contexto?: ContextoExecucao
  /** true = só execuções em paralelo com outra atividade; false = só estudo concentrado; ausente = separa sempre (nunca mistura). */
  paralelo?: boolean
  de?: string
  ate?: string
}

export interface LinhaDeEficacia {
  protocoloId: string | null
  paralelo: boolean
  tentativas: number
  validas: number
  pendentes: number
  inconclusivas: number
  abortadas: number
  semMelhora: number
  pioraram: number
  questoesPre: number
  questoesPos: number
  questoesRetencao: number
  minutos: number
  /** Mudança agrupada em pp nas tentativas válidas; null sem nenhuma. */
  deltaPp: number | null
  intervalo: { min: number; max: number } | null
  /** pp por hora, só com tempo conhecido. */
  retornoPpPorHora: number | null
  retencaoPp: number | null
  evidencia: NivelDeEvidencia
  /** Só há ranking quando há tentativas válidas suficientes para comparar métodos. */
  comparavel: boolean
  ultima: string
}

/**
 * Eficácia por protocolo executado. Agrupa por protocolo e por contexto (paralelo ou concentrado, que não se comparam).
 * A unidade é a TENTATIVA: o delta agrupado soma as questões, mas o nível de evidência conta tentativas válidas.
 * Tentativas sem protocolo executado conhecido ficam em "método desconhecido" (protocoloId null) e não entram em ranking.
 */
export function eficaciaPorProtocolo(e: Pick<EstadoApp, 'intervencoes' | 'avaliacoes'>, f: FiltroDeEficacia = {}, c: Criterios = CRITERIOS_EFICACIA): LinhaDeEficacia[] {
  const grupos = new Map<string, Intervencao[]>()
  for (const iv of e.intervencoes ?? []) {
    if (f.materiaId && iv.materiaId !== f.materiaId) continue
    if (f.n !== undefined && iv.n !== f.n) continue
    if (f.contexto && iv.contexto !== f.contexto) continue
    if (f.paralelo !== undefined && iv.paralelo !== f.paralelo) continue
    if (f.de && iv.inicio < f.de) continue
    if (f.ate && iv.inicio > f.ate) continue
    const k = `${iv.protocoloExecutadoId ?? ''}|${iv.paralelo ? 'p' : 'e'}`
    grupos.set(k, [...(grupos.get(k) ?? []), iv])
  }
  const linhas: LinhaDeEficacia[] = []
  for (const ivs of grupos.values()) {
    const r = ivs.map((i) => i.resultado)
    const validas = ivs.filter((i) => i.resultado?.valida)
    const antes = { ineditas: 0, acertos: 0 }
    const depois = { ineditas: 0, acertos: 0 }
    let qRet = 0
    const retPp: number[] = []
    for (const i of validas) {
      antes.ineditas += i.resultado!.baseline?.ineditas ?? 0
      antes.acertos += i.resultado!.baseline?.acertos ?? 0
      depois.ineditas += i.resultado!.pos?.ineditas ?? 0
      depois.acertos += i.resultado!.pos?.acertos ?? 0
      const rt = i.resultado!.retencao
      if (rt?.ineditas) {
        qRet += rt.ineditas
        const pr = taxa(rt)
        const pp = taxa(i.resultado!.pos ?? null)
        if (pr !== null && pp !== null) retPp.push(Math.round((pr - pp) * 1000) / 10)
      }
    }
    const minutos = validas.reduce((s, i) => s + i.minutos, 0)
    const d = validas.length ? deltaPp(antes, depois) : null
    linhas.push({
      protocoloId: ivs[0].protocoloExecutadoId,
      paralelo: ivs[0].paralelo,
      tentativas: ivs.length,
      validas: validas.length,
      pendentes: r.filter((x) => !x || x.estado === 'pendente' || x.estado === 'pendente-retencao').length,
      inconclusivas: r.filter((x) => x?.estado === 'inconclusivo').length,
      abortadas: r.filter((x) => x?.estado === 'abortado').length,
      semMelhora: r.filter((x) => x?.estado === 'sem-melhora').length,
      pioraram: r.filter((x) => x?.estado === 'piorou').length,
      questoesPre: antes.ineditas,
      questoesPos: depois.ineditas,
      questoesRetencao: qRet,
      minutos,
      deltaPp: d,
      intervalo: validas.length ? intervaloDoDeltaPp(antes, depois) : null,
      retornoPpPorHora: retornoObservadoPpPorHora(d, minutos),
      retencaoPp: retPp.length ? Math.round((retPp.reduce((a, b) => a + b, 0) / retPp.length) * 10) / 10 : null,
      evidencia: ivs[0].protocoloExecutadoId === null ? 'sem-evidencia' : nivelDeEvidencia(validas.length, c),
      comparavel: ivs[0].protocoloExecutadoId !== null && validas.length >= c.minTentativas,
      ultima: ivs.map((i) => i.inicio).sort().at(-1)!,
    })
  }
  return linhas.sort((a, b) => b.validas - a.validas || a.ultima.localeCompare(b.ultima) * -1)
}
