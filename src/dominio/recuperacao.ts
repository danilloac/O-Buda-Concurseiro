import { somarDias as addDias } from './evolucao'
import { agendarRevisoes } from './agendadas'
import { assuntosDoEstado, pontuacao, type Assunto, type AssuntosDaMateria } from './dominioAssunto'
import { infoDaCausa, intervencaoDaTag, resumoDasCausas, sugestoesDeCausa, tagsDe, type SugestaoDeCausa } from './causasErros'
import { resolvedorDeEquivalencias, topicosDoTec } from './equivalencia'
import { MIN_DIAGNOSTICO, QUESTOES_CONFIANCA_MEDIA } from './dominioMateria'
import { ganhoProvavel, type GanhoProvavel } from './ganhoProvavel'
import { retornoPorHora } from './custoIntervencao'
import { MAX_MATERIAS_POR_DIA, MAX_PASSADA_MIN, MIN_PASSADA_MIN } from './giro'
import { ajustarAtividades, sinaisDoAssunto } from './aprendizagem'
import type { CausaErro, EstadoApp, RecuperacaoIniciada, ResultadoRecuperacao } from './tipos'

/**
 * Planos de recuperação dos pontos fracos.
 *
 * Não é uma lista de tarefas à parte: os pontos fracos saem dos mesmos assuntos do motor (domínio, confiança e ganho de
 * pontos por hora de dominioAssunto). A causa vem das marcações do caderno de erros; sem causa marcada o plano diz isso
 * e começa por um diagnóstico, em vez de supor. O Próximo mostra a atividade do plano dentro do tempo que já reservou
 * ao assunto, sem criar tempo extra.
 */

export type Prioridade = 'alta' | 'media' | 'baixa'

export interface AtividadePlano {
  titulo: string
  como: string
  minutos: number
}

export interface ProgressoPlano {
  desde: string
  prazo: string
  feitas: number
  acertos: number
  /** null = ainda não chegou às questões da reavaliação. */
  acerto: number | null
  /** 'a-confirmar': acertou a meta, mas as questões são de um dia só; o plano só termina com a meta repetida em outro dia. */
  situacao: 'andamento' | 'a-confirmar' | 'atingida' | 'nao-atingida' | 'vencido'
  /** Dias diferentes em que houve questões novas do assunto. */
  dias: number
  /** Tudo o que foi registrado do assunto desde o início do plano, inéditas e refeitas: o acerto bruto. Não é a medida do plano. */
  brutas: number
  acertosBrutos: number
  /** Refeitas informadas no período: a prática repetida, que não conta como evidência de aprendizagem nova. */
  refeitas: number
}

export interface PlanoRecuperacao {
  chave: string
  materiaId: string
  n: number
  item: string
  problema: string
  causa: CausaErro | null
  causaTexto: string
  /** Sinais de aprendizagem (memorização, estagnação) que mudaram as atividades do plano. */
  aprendizagem: string[]
  prioridade: Prioridade
  atividades: AtividadePlano[]
  /** Tempo total do plano concreto, já com a reavaliação (as questões inéditas) e a análise dos erros, sem contar nada duas vezes. */
  minutos: number
  /** Parte de `minutos` que é a reavaliação (as questões inéditas que provam o ganho). */
  minutosReavaliacao: number
  metaDe: number | null
  metaPara: number
  questoesReavaliacao: number
  reavaliacao: string
  prazo: string
  /** Ganho potencial: quanto a nota sobe se o assunto chegar à meta. */
  ganho: number
  /** Ganho provável ao reavaliar: potencial × taxa de captura (provisória até haver planos fechados). Estimativa, não garantia. */
  ganhoProvavel: GanhoProvavel
  /** Retorno do PLANO concreto: ganho potencial ÷ `minutos` do plano (em horas). É o número que a fila usa para este plano. */
  porHora: number
  /** Retorno da OPORTUNIDADE do assunto: ganho ÷ custo genérico de uma intervenção (sessão de teoria + inéditas). Não é o do plano. */
  porHoraOportunidade: number
  /** Causa só provável (sem causa marcada): a pessoa ainda não confirmou. */
  causaProvavel: SugestaoDeCausa | null
  /** Poucas questões ou poucos erros com causa marcada: o plano pode mudar. */
  provisorio: boolean
  progresso: ProgressoPlano | null
  /** A pessoa recusou o plano (encerrou sem ele ter começado): não aparece no Hoje nem pede tempo; só "Seguir este plano" o reabre. */
  recusado: boolean
  /** Plano adiado: some do Hoje até esta data (inclusive o dia anterior). null = não adiado. */
  adiadoAte: string | null
}

export const chavePlano = (materiaId: string, n: number) => `${materiaId}|${n}`
/** Questões novas do assunto para reavaliar. */
export const QUESTOES_REAVALIACAO = 10
const PRAZO_DIAS = 14
const MAX_PLANOS = 12
const pct = (v: number) => `${Math.round(v * 100)}%`

/** O que muda o tamanho do plano de um assunto para outro: a gravidade, os erros que ele tem e a importância dele. */
export interface ContextoDoPlano {
  /** Crítico leva mais teoria e mais questões de reavaliação que Fraco. */
  critico: boolean
  /** Erros do assunto no Log (resolvidas − acertos): definem quanto tempo vale refazer. */
  erros: number
  /** Importância relativa (0 a 1) entre os assuntos com plano: define o tamanho do diagnóstico quando a causa é desconhecida. */
  importancia: number
}
const CONTEXTO_PADRAO: ContextoDoPlano = { critico: false, erros: 5, importancia: 1 }
export const questoesDeReavaliacao = (c: Pick<ContextoDoPlano, 'critico'>) => (c.critico ? QUESTOES_REAVALIACAO + 5 : QUESTOES_REAVALIACAO)

/** Atividades por causa; os minutos saem dos tempos por questão do próprio plano de estudo. */
export function atividadesDaCausa(e: EstadoApp, causa: CausaErro | null, ctx: ContextoDoPlano = CONTEXTO_PADRAO): AtividadePlano[] {
  const p = e.parametros
  const q = (n: number) => Math.max(5, Math.round(n * p.minPorInedita))
  // Refazer: tempo proporcional aos erros que o assunto realmente tem (5 a 10 erros por vez).
  const erros = Math.max(5, Math.round(Math.min(10, Math.max(1, ctx.erros)) * p.minPorErro))
  const rev = Math.max(5, p.minPorRevisao)
  const teoria = ctx.critico ? 30 : 20
  const nq = questoesDeReavaliacao(ctx)
  const novas = { titulo: `${nq} questões inéditas`, como: 'Questões que você ainda não fez: elas dizem se o plano funcionou.', minutos: q(nq) }
  // Cada tag escolhe a intervenção que usa; tag sem intervenção escolhida cai no diagnóstico.
  switch (intervencaoDaTag(e, causa)) {
    case 'teoria':
      return [{ titulo: 'Teoria direcionada', como: 'Estudar só este assunto no material, sem abrir outros.', minutos: teoria }, novas]
    case 'esquecimento':
      return [
        { titulo: 'Revisão espaçada', como: 'Pôr o assunto na fila de revisão e rever nos intervalos do ciclo.', minutos: rev },
        { titulo: 'Refazer os erros', como: 'Refazer no Tec os erros do assunto, alguns dias depois.', minutos: erros },
        novas,
      ]
    case 'interpretacao':
      return [{ titulo: 'Resolução comentada', como: 'Grifar o que a questão pede e só então olhar as alternativas; ler o comentário de cada erro.', minutos: q(8) }, novas]
    case 'desatencao':
      return [{ titulo: 'Resolução controlada', como: 'Resolver sem pressa, conferindo cada alternativa, e anotar onde a atenção falhou.', minutos: q(8) }, novas]
    case 'confusao':
      return [{ titulo: 'Estudo comparativo', como: 'Montar uma tabela lado a lado dos conceitos que você mistura.', minutos: teoria }, { titulo: 'Refazer os erros', como: 'Refazer os erros do assunto olhando a tabela.', minutos: erros }, novas]
    case 'calculo':
      return [{ titulo: 'Cálculo passo a passo', como: 'Refazer as contas dos erros no papel, uma etapa por vez.', minutos: q(6) }, novas]
    case 'pratica':
      return [{ titulo: 'Exercícios práticos', como: 'Praticar o assunto aplicado, do mais simples ao mais cobrado.', minutos: 25 }, novas]
    case 'chute':
      return [{ titulo: 'Estudo antes de responder', como: 'Estudar o assunto e só marcar quando souber justificar a alternativa.', minutos: teoria }, novas]
    case 'tempo':
      return [{ titulo: 'Exercícios cronometrados', como: 'Resolver com o tempo por questão da prova.', minutos: q(nq) }]
    default:
      return [
        // Sem causa conhecida: o diagnóstico é proporcional à importância do assunto (5 a 10 questões).
        { titulo: 'Diagnóstico', como: `Resolver ${Math.round(5 + 5 * ctx.importancia)} questões do assunto e marcar a causa de cada erro (Questões ou Erros) para o plano escolher a intervenção.`, minutos: q(Math.round(5 + 5 * ctx.importancia)) },
        { titulo: 'Refazer os erros', como: 'Refazer no Tec os erros do assunto.', minutos: erros },
        // A reavaliação também é tempo do plano: sem ela o tempo e o retorno por hora sairiam menores do que o plano custa.
        novas,
      ]
  }
}

function problemaDe(a: Assunto): string {
  const d = a.dominio
  if (!d.resolvidas) return `${a.item}: sem questões registradas.`
  return `${a.item}: acerto de ${pct(d.observado ?? 0)} em ${d.resolvidas} questões, domínio ${d.estado.toLowerCase()} (estimado ${pct(d.estimado)}, confiança ${d.confianca}).`
}

/** Pontos fracos com plano: assunto crítico ou fraco que ainda rende pontos. Não diagnosticados ficam de fora. */
export const temPlano = (a: Assunto) => a.ganho > 0 && a.faixa !== 'fora' && (a.dominio.estado === 'Crítico' || a.dominio.estado === 'Fraco')

/** Dias seguidos exigidos para fechar com a meta: a melhora precisa aparecer em mais de um dia (não basta uma sessão boa). */
export const DIAS_PARA_CONFIRMAR = 2

/**
 * Questões inéditas do assunto registradas a partir de `ini.desde`.
 * A meta (`meta`) é a do plano: não é um 80% universal, vem da meta de acerto escolhida e fica guardada ao seguir o plano.
 * Atingida = acerto na meta com as questões da reavaliação feitas em pelo menos 2 dias diferentes; com um dia só fica "a confirmar".
 */
export function progressoPorChave(e: EstadoApp, materiaId: string, n: number, ini: { desde: string; prazo: string }, hoje: string, nq: number, meta: number): ProgressoPlano {
  const resolver = resolvedorDeEquivalencias(e)
  let feitas = 0
  let acertos = 0
  let brutas = 0
  let acertosBrutos = 0
  let refeitasTotal = 0
  const diasComQuestoes = new Set<string>()
  for (const l of e.log) {
    if (l.materiaId !== materiaId || l.data < ini.desde || resolver(l.materiaId, l.topico).item?.n !== n) continue
    // A reavaliação é por questões inéditas: onde a pessoa informou as refeitas, elas ficam de fora; onde não informou, o app
    // não sabe e conta tudo (e o aviso do plano diz isso).
    const refeitas = Math.min(l.refeitas ?? 0, l.resolvidas)
    brutas += l.resolvidas
    acertosBrutos += Math.min(l.acertos, l.resolvidas)
    refeitasTotal += refeitas
    const novas = l.resolvidas - refeitas
    if (novas > 0) diasComQuestoes.add(l.data)
    feitas += novas
    acertos += l.acertos - Math.min(l.acertosRefeitas ?? 0, l.acertos)
  }
  const dias = diasComQuestoes.size
  const acerto = feitas >= nq ? acertos / feitas : null
  const situacao: ProgressoPlano['situacao'] =
    acerto !== null
      ? acerto < meta
        ? 'nao-atingida'
        : dias >= DIAS_PARA_CONFIRMAR
          ? 'atingida'
          : hoje > ini.prazo
            ? 'vencido'
            : 'a-confirmar'
      : hoje > ini.prazo
        ? 'vencido'
        : 'andamento'
  return { ...ini, feitas, acertos, acerto, situacao, dias, brutas, acertosBrutos, refeitas: refeitasTotal }
}

const progressoDe = (e: EstadoApp, a: Assunto, ini: RecuperacaoIniciada, hoje: string, nq: number): ProgressoPlano =>
  progressoPorChave(e, a.materiaId, a.n, ini, hoje, ini.questoes ?? nq, ini.meta ?? e.parametros.metaAcerto)

/** Planos de recuperação, do que mais rende por hora para o que menos rende. */
export function planosDeRecuperacao(e: EstadoApp, hoje: string, porMateria: Map<string, AssuntosDaMateria> = assuntosDoEstado(e, hoje)): PlanoRecuperacao[] {
  const fracos: Assunto[] = []
  for (const d of porMateria.values()) for (const a of d.assuntos) if (temPlano(a)) fracos.push(a)
  fracos.sort((a, b) => pontuacao(b) - pontuacao(a) || a.dominio.estimado - b.dominio.estimado)
  const topo = fracos[0] ? pontuacao(fracos[0]) : 0
  const proximaProva = e.provas.map((p) => p.data).filter((d) => d && d > hoje).sort()[0]
  const prazoPadrao = addDias(hoje, PRAZO_DIAS)
  const iniciados = new Map((e.recuperacoes ?? []).map((r) => [r.chave, r]))
  // Causa provável por assunto (as sugestões são por tópico do Tec; aqui chegam ao item do edital).
  const resolver = resolvedorDeEquivalencias(e)
  const provaveis = new Map<number, SugestaoDeCausa>()
  for (const sg of sugestoesDeCausa(e)) {
    const n = resolver(sg.materiaId, sg.topico).item?.n
    const atual = n === undefined ? undefined : provaveis.get(n)
    if (n !== undefined && (!atual || sg.erros > atual.erros)) provaveis.set(n, sg)
  }
  return fracos.slice(0, MAX_PLANOS).map((a) => {
    const chave = chavePlano(a.materiaId, a.n)
    const r = resumoDasCausas(e, { materiaId: a.materiaId, itemN: a.n })
    const rel = topo > 0 ? pontuacao(a) / topo : 0
    const sug = r.predominante ? null : (provaveis.get(a.n) ?? null)
    const ctx: ContextoDoPlano = { critico: a.dominio.estado === 'Crítico', erros: Math.max(0, a.dominio.resolvidas - a.dominio.acertos), importancia: Math.min(1, rel) }
    const nq = questoesDeReavaliacao(ctx)
    const ajuste = ajustarAtividades(atividadesDaCausa(e, r.predominante, ctx), sinaisDoAssunto(e, a.materiaId, a.n))
    const atividades = ajuste.atividades
    const minutos = atividades.reduce((s, x) => s + x.minutos, 0)
    // A reavaliação é a última atividade do plano (questões inéditas ou, no plano de tempo, as cronometradas): conta uma vez só.
    const minutosReavaliacao = atividades[atividades.length - 1]?.minutos ?? 0
    const prazoSugerido = proximaProva && proximaProva <= prazoPadrao ? addDias(proximaProva, -1) : prazoPadrao
    const ini = iniciados.get(chave)
    let causaTexto: string
    if (r.predominante) causaTexto = `${infoDaCausa(r.predominante, tagsDe(e)).nome}: ${r.porCausa[0].qtd} de ${r.marcados} erros com causa confirmada${r.porCausa[0].doCaderno ? ` (${r.porCausa[0].doCaderno} lidos do caderno do Tec)` : ' à mão'}.`
    else if (sug) causaTexto = `Causa provável, a confirmar: ${infoDaCausa(sug.causa, tagsDe(e)).nome.toLowerCase()} (confiança ${sug.confianca === 'media' ? 'média' : 'baixa'}). ${sug.evidencia} Enquanto você não confirmar, o plano começa por um diagnóstico.`
    else if (r.marcados > 0) causaTexto = `Sem causa predominante ainda (${r.marcados} erro${r.marcados > 1 ? 's' : ''} com causa marcada).`
    else causaTexto = 'Causa não informada: marque a causa dos erros para o plano escolher a intervenção.'
    return {
      chave,
      materiaId: a.materiaId,
      n: a.n,
      item: a.item,
      problema: problemaDe(a),
      causa: r.predominante,
      causaProvavel: sug,
      causaTexto,
      aprendizagem: ajuste.frases,
      prioridade: rel >= 0.6 ? 'alta' : rel >= 0.25 ? 'media' : 'baixa',
      atividades,
      minutos,
      minutosReavaliacao,
      metaDe: a.dominio.observado,
      metaPara: e.parametros.metaAcerto,
      questoesReavaliacao: nq,
      reavaliacao: `Depois das atividades, resolver ${nq} questões inéditas do assunto: se o acerto chegar a ${pct(e.parametros.metaAcerto)}, o plano termina; se não, rever a causa.`,
      prazo: ini?.prazo ?? prazoSugerido,
      ganho: a.ganho,
      ganhoProvavel: ganhoProvavel(a.ganho, a.captura),
      porHora: retornoPorHora(a.ganho, minutos / 60),
      porHoraOportunidade: a.porHora,
      provisorio: a.provisorio || r.provisorio,
      progresso: ini ? progressoDe(e, a, ini, hoje, nq) : null,
      recusado: !ini && (e.recuperacoesEncerradas ?? []).includes(chave),
      adiadoAte: !ini && (e.recuperacoesAdiadas?.[chave] ?? '') > hoje ? (e.recuperacoesAdiadas?.[chave] ?? null) : null,
    }
  })
}

/**
 * Minutos já dedicados ao assunto do plano desde que ele começou (sessões registradas com tópico ligado ao item), para o
 * Próximo continuar de onde parou em vez de repetir a primeira atividade. Plano que ainda não começou = 0.
 */
export function minutosFeitosDoPlano(e: EstadoApp, p: Pick<PlanoRecuperacao, 'materiaId' | 'n' | 'progresso'>): number {
  const desde = p.progresso?.desde
  if (!desde) return 0
  const resolver = resolvedorDeEquivalencias(e)
  let min = 0
  for (const s of e.sessoes ?? []) {
    if (s.materiaId !== p.materiaId || s.data < desde || !s.topico.trim() || s.frente === 'erros') continue
    if (resolver(s.materiaId, s.topico).item?.n === p.n) min += s.minutos
  }
  return min
}

/** Piso do que falta de um plano ao medir o retorno: evita que um plano quase pronto dispare o ganho por hora. */
const MIN_RESTANTE_PLANO = 10

/**
 * Retorno do que FALTA nos planos que a pessoa já segue: ganho ÷ minutos restantes do plano. O assunto com plano em andamento
 * compete pelo mesmo critério dos demais (ganho de pontos por hora), só que pelo custo que ainda resta, então um plano quase
 * pronto tende a continuar e perde a vez quando outro assunto rende mais. Não muda a ordem entre as matérias nem o tempo do dia.
 */
export function comRetornoDoPlano(e: EstadoApp, porMateria: Map<string, AssuntosDaMateria>, planos: PlanoRecuperacao[]): Map<string, AssuntosDaMateria> {
  const seguidos = new Map(planos.filter((p) => p.progresso && !p.recusado).map((p) => [p.chave, p]))
  if (!seguidos.size) return porMateria
  const out = new Map<string, AssuntosDaMateria>()
  for (const [id, d] of porMateria) {
    out.set(id, {
      ...d,
      assuntos: d.assuntos.map((a) => {
        const p = seguidos.get(chavePlano(a.materiaId, a.n))
        if (!p) return a
        const restante = Math.max(MIN_RESTANTE_PLANO, p.minutos - minutosFeitosDoPlano(e, p))
        return { ...a, porHora: retornoPorHora(a.ganho, restante / 60) }
      }),
    })
  }
  return out
}

/** Tópico para registrar o estudo do plano: o do Tec que já aponta para o assunto, ou o próprio nome do assunto. */
export function topicoDoPlano(e: EstadoApp, p: Pick<PlanoRecuperacao, 'materiaId' | 'n' | 'item'>): string {
  const resolver = resolvedorDeEquivalencias(e)
  const tec = topicosDoTec(e)
    .filter((t) => t.materiaId === p.materiaId && resolver(t.materiaId, t.topico).item?.n === p.n)
    .sort((a, b) => b.resolvidas - a.resolvidas)[0]
  return tec?.topico ?? p.item
}

/** Começa a seguir o plano: as questões do assunto passam a contar para a reavaliação a partir de hoje. */
export function iniciarRecuperacao(e: EstadoApp, p: Pick<PlanoRecuperacao, 'chave' | 'prazo'> & Partial<Pick<PlanoRecuperacao, 'questoesReavaliacao' | 'metaPara'>>, hoje: string): EstadoApp {
  const outras = (e.recuperacoes ?? []).filter((r) => r.chave !== p.chave)
  const extra: Partial<RecuperacaoIniciada> = { ...(p.questoesReavaliacao ? { questoes: p.questoesReavaliacao } : {}), ...(p.metaPara ? { meta: p.metaPara } : {}) }
  const encerradas = (e.recuperacoesEncerradas ?? []).filter((c) => c !== p.chave)
  return { ...e, recuperacoes: [...outras, { chave: p.chave, desde: hoje, prazo: p.prazo, ...extra }], recuperacoesEncerradas: encerradas.length ? encerradas : undefined, recuperacoesAdiadas: semChave(e.recuperacoesAdiadas, p.chave) }
}

function semChave(m: Record<string, string> | undefined, chave: string): Record<string, string> | undefined {
  if (!m || !(chave in m)) return m
  const { [chave]: _fora, ...resto } = m
  return Object.keys(resto).length ? resto : undefined
}

/** O plano é sugerido no Hoje: não foi recusado nem está adiado (um plano já seguido sempre aparece). */
export const planoVisivelNoHoje = (p: Pick<PlanoRecuperacao, 'recusado' | 'adiadoAte' | 'progresso'>): boolean => !!p.progresso || (!p.recusado && !p.adiadoAte)

/** Adia a sugestão do plano: ele some do Hoje até `ate` e volta sozinho nesse dia. Não começa o plano e não o recusa. Idempotente. */
export function adiarRecuperacao(e: EstadoApp, chave: string, ate: string): EstadoApp {
  return { ...e, recuperacoesAdiadas: { ...(e.recuperacoesAdiadas ?? {}), [chave]: ate } }
}

/** Recusa o plano: encerrado sem ter começado, não volta sozinho (nem ao registrar questões); "Seguir este plano" o reabre. */
export function recusarRecuperacao(e: EstadoApp, chave: string): EstadoApp {
  return encerrarRecuperacao({ ...e, recuperacoesAdiadas: semChave(e.recuperacoesAdiadas, chave) }, chave)
}

/**
 * Começa sozinho a seguir o plano de um assunto fraco quando a pessoa registra questões dele, sem depender do botão "Seguir este plano".
 * Compara o estado de antes e o de depois da mudança: só olha para registros novos do Log, então não custa nada no resto do tempo.
 * A contagem da reavaliação começa no dia seguinte ao primeiro registro novo: as questões que geraram o plano (os erros de hoje) não valem como
 * reavaliação. Plano já seguido, já fechado ou sem registro novo do assunto fica como está. Idempotente.
 */
export function iniciarRecuperacoesPorRegistro(antes: EstadoApp, depois: EstadoApp, hoje: string): EstadoApp {
  if (depois.log.length <= antes.log.length) return depois
  const vistos = new Set(antes.log.map((l) => l.id))
  const novos = depois.log.filter((l) => !vistos.has(l.id) && l.resolvidas > 0)
  if (!novos.length) return depois
  const jaSeguidos = new Set([...(depois.recuperacoes ?? []).map((r) => r.chave), ...(depois.recuperacoesEncerradas ?? [])])
  const resolver = resolvedorDeEquivalencias(depois)
  const dataPorChave = new Map<string, string>()
  for (const l of novos) {
    const n = resolver(l.materiaId, l.topico).item?.n
    if (n === undefined) continue
    const chave = chavePlano(l.materiaId, n)
    if (jaSeguidos.has(chave)) continue
    const d = dataPorChave.get(chave)
    if (!d || l.data < d) dataPorChave.set(chave, l.data)
  }
  if (!dataPorChave.size) return depois
  const planos = planosDeRecuperacao(antes, hoje).filter((p) => dataPorChave.has(p.chave))
  if (!planos.length) return depois
  const novas: RecuperacaoIniciada[] = planos.map((p) => ({
    chave: p.chave,
    desde: addDias(dataPorChave.get(p.chave)!, 1),
    prazo: p.prazo,
    questoes: p.questoesReavaliacao,
    meta: p.metaPara,
    automatico: true,
  }))
  return { ...depois, recuperacoes: [...(depois.recuperacoes ?? []), ...novas] }
}

/**
 * Fecha os planos seguidos que chegaram a um resultado: grava o resultado (uma vez, em resultadosRecuperacao), e, se a meta foi
 * atingida com a confirmação em outro dia, agenda a consolidação: revisões aos 7 e 30 dias, ligadas ao plano (rastreáveis) e
 * dentro da folga antes da prova. Meta não atingida só registra o resultado (o plano continua na tela para rever a causa).
 * Sem plano a fechar devolve o mesmo estado (barata o bastante para rodar a cada mudança). Idempotente: `fechada` impede repetir.
 */
export function fecharRecuperacoes(e: EstadoApp, hoje: string): EstadoApp {
  const abertas = (e.recuperacoes ?? []).filter((r) => !r.fechada)
  if (!abertas.length) return e
  let n = e
  const fechadas = new Set<string>()
  const resultados: ResultadoRecuperacao[] = []
  for (const r of abertas) {
    const [materiaId, nItem] = r.chave.split('|')
    const num = Number(nItem)
    if (!materiaId || !Number.isFinite(num)) continue
    const meta = r.meta ?? e.parametros.metaAcerto
    const pr = progressoPorChave(e, materiaId, num, r, hoje, r.questoes ?? QUESTOES_REAVALIACAO, meta)
    if (pr.situacao !== 'atingida' && pr.situacao !== 'nao-atingida') continue
    const item = e.editalItens.find((i) => i.n === num && i.materiaId === materiaId)?.item ?? r.chave
    const replanejado = pr.situacao === 'nao-atingida'
    const causa = resumoDasCausas(e, { materiaId, itemN: num }).predominante
    const minutos = minutosFeitosDoPlano(e, { materiaId, n: num, progresso: pr })
    const proximoPasso = replanejado
      ? 'Plano refeito com a causa e o domínio de agora; uma revisão em 3 dias traz o assunto de volta antes do prazo normal. O novo plano começa quando você registrar questões do assunto.'
      : 'Meta atingida em mais de um dia: revisões aos 7 e 30 dias agendadas para consolidar.'
    resultados.push({ chave: r.chave, item, materiaId, desde: r.desde, fechadoEm: hoje, situacao: pr.situacao, acerto: pr.acerto, feitas: pr.feitas, meta, ...(replanejado ? { replanejado: true } : {}), minutos, ...(causa ? { causa } : {}), proximoPasso })
    fechadas.add(r.chave)
    const jaAgendado = (n.agendadas ?? []).some((x) => x.recuperacao === r.chave && x.estudadoEm === hoje)
    if (pr.situacao === 'atingida' && !jaAgendado)
      n = agendarRevisoes(n, { materiaId, topico: item, estudadoEm: hoje, intervalos: [7, 30], origem: 'recuperacao', recuperacao: r.chave })
    // Meta não atingida: o assunto volta mais cedo (uma revisão em 3 dias) e o plano é refeito, não repetido: sai da lista dos
    // seguidos, o próximo plano parte da causa e do domínio de agora, e começa quando você registrar questões do assunto.
    if (replanejado && !jaAgendado)
      n = agendarRevisoes(n, { materiaId, topico: item, estudadoEm: hoje, intervalos: [3], origem: 'recuperacao', recuperacao: r.chave, motivo: 'Reavaliação abaixo da meta: o assunto volta antes do prazo normal enquanto o plano é refeito.' })
  }
  if (!fechadas.size) return e
  const replanejadas = new Set(resultados.filter((x) => x.replanejado).map((x) => x.chave))
  return {
    ...n,
    recuperacoes: (n.recuperacoes ?? []).filter((r) => !replanejadas.has(r.chave) || r.fechada).map((r) => (fechadas.has(r.chave) && !r.fechada ? { ...r, fechada: true } : r)),
    resultadosRecuperacao: [...(n.resultadosRecuperacao ?? []), ...resultados],
  }
}

export function encerrarRecuperacao(e: EstadoApp, chave: string): EstadoApp {
  const ficam = (e.recuperacoes ?? []).filter((r) => r.chave !== chave)
  const encerradas = new Set([...(e.recuperacoesEncerradas ?? []), chave])
  return { ...e, recuperacoes: ficam.length ? ficam : undefined, recuperacoesEncerradas: [...encerradas] }
}

// ---------------------------------------------------------------- diagnóstico de assuntos sem dado

export interface PlanoDiagnostico {
  chave: string
  materiaId: string
  n: number
  item: string
  prioridade: Prioridade
  /** Questões inéditas que ainda faltam para o assunto ter um diagnóstico com confiança média. */
  questoes: number
  /** Questões já registradas no assunto. */
  resolvidas: number
  /** Tempo estimado, dentro da passada de 15 a 60 min que o dia reserva a uma matéria. */
  minutos: number
  criterio: string
  ganho: number
  /** Retorno da oportunidade do assunto (intervenção completa), não do diagnóstico: o ganho só existe se o acerto sair abaixo da meta. */
  porHoraOportunidade: number
  /** Incidência vinda do edital (provas anteriores ou relevância). */
  incidencia: string
}

/**
 * Plano curto para assuntos "Não diagnosticado" que têm incidência conhecida e ainda rendem pontos: resolver questões
 * inéditas para descobrir o nível. Respeita os limites do dia: um assunto por matéria, no máximo 5 matérias, e cada
 * sessão entre 15 e 60 min (o tempo sai do minutos-por-questão do plano de estudo). Assuntos sem incidência no edital
 * ficam de fora: sem ela não há como saber se o diagnóstico vale o tempo. Não cria tempo extra: o assunto entra na
 * passada que o Próximo já reserva à matéria.
 */
export function planosDeDiagnostico(e: EstadoApp, porMateria: Map<string, AssuntosDaMateria>): PlanoDiagnostico[] {
  const candidatos: Assunto[] = []
  for (const d of porMateria.values()) {
    const melhores = d.assuntos
      .filter((a) => a.dominio.estado === 'Não diagnosticado' && a.ganho > 0 && a.faixa !== 'fora' && !a.incidencia.desconhecida)
      .sort((a, b) => pontuacao(b) - pontuacao(a) || a.n - b.n)
    if (melhores[0]) candidatos.push(melhores[0])
  }
  candidatos.sort((a, b) => pontuacao(b) - pontuacao(a) || a.materiaId.localeCompare(b.materiaId))
  const topo = candidatos[0] ? pontuacao(candidatos[0]) : 0
  return candidatos.slice(0, MAX_MATERIAS_POR_DIA).map((a) => {
    const questoes = Math.max(MIN_DIAGNOSTICO - a.dominio.resolvidas, QUESTOES_CONFIANCA_MEDIA - a.dominio.resolvidas)
    const minutos = Math.min(MAX_PASSADA_MIN, Math.max(MIN_PASSADA_MIN, Math.round((questoes * e.parametros.minPorInedita) / 5) * 5))
    const rel = topo > 0 ? pontuacao(a) / topo : 0
    const i = a.incidencia
    return {
      chave: chavePlano(a.materiaId, a.n),
      materiaId: a.materiaId,
      n: a.n,
      item: a.item,
      prioridade: rel >= 0.6 ? 'alta' : rel >= 0.25 ? 'media' : 'baixa',
      questoes,
      resolvidas: a.dominio.resolvidas,
      minutos,
      criterio: `Com ${MIN_DIAGNOSTICO} questões registradas o app já calcula o domínio (provisório); com ${QUESTOES_CONFIANCA_MEDIA}, a confiança passa a média. Se o acerto ficar abaixo de ${pct(e.parametros.metaAcerto)}, o assunto ganha um plano de recuperação.`,
      ganho: a.ganho,
      porHoraOportunidade: a.porHora,
      incidencia: `${i.fonte === 'incidencia' ? `${i.contadas} questões nas provas anteriores` : 'relevância do edital'}, cerca de ${(i.esperado ?? 0).toFixed(1).replace('.', ',')} questões na prova`,
    }
  })
}


// ---------------------------------------------------------------- dividir o plano em sessões

export interface EtapaDoPlano {
  titulo: string
  como: string
  /** Minutos desta atividade que cabem na sessão de hoje. */
  hoje: number
  /** Minutos da atividade inteira. */
  total: number
  /** A atividade é maior que a sessão: o resto fica para a próxima. */
  continua: boolean
  /** Atividade seguinte do plano, se sobrar tempo na sessão depois desta. */
  depois: string | null
}

/**
 * O que fazer do plano numa sessão de `minutos` (uma microjanela de 5 min ou a passada de 60). Atividade maior que o tempo é
 * dividida: o que cabe hoje e o resto numa próxima sessão. Sobrando tempo, a próxima atividade entra em seguida.
 * `jaFeitos` = minutos do plano já feitos em sessões anteriores (para continuar de onde parou).
 */
export function etapaDoPlano(p: Pick<PlanoRecuperacao, 'atividades'>, minutos: number, jaFeitos = 0): EtapaDoPlano | null {
  let pulo = Math.max(0, jaFeitos)
  for (let i = 0; i < p.atividades.length; i++) {
    const a = p.atividades[i]
    if (pulo >= a.minutos) {
      pulo -= a.minutos
      continue
    }
    const falta = a.minutos - pulo
    const hoje = Math.min(falta, Math.max(1, Math.round(minutos)))
    const sobra = minutos - hoje
    const seguinte = p.atividades[i + 1]
    return { titulo: a.titulo, como: a.como, hoje, total: a.minutos, continua: hoje < falta, depois: sobra >= 5 && seguinte ? seguinte.titulo : null }
  }
  return null
}
