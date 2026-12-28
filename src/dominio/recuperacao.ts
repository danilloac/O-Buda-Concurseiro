import { somarDias as addDias } from './evolucao'
import { assuntosDoEstado, pontuacao, type Assunto, type AssuntosDaMateria } from './dominioAssunto'
import { infoDaCausa, resumoDasCausas } from './causasErros'
import { resolvedorDeEquivalencias } from './equivalencia'
import { MIN_DIAGNOSTICO, QUESTOES_CONFIANCA_MEDIA } from './dominioMateria'
import { MAX_MATERIAS_POR_DIA, MAX_PASSADA_MIN, MIN_PASSADA_MIN } from './giro'
import type { CausaErro, EstadoApp } from './tipos'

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
  situacao: 'andamento' | 'atingida' | 'nao-atingida' | 'vencido'
}

export interface PlanoRecuperacao {
  chave: string
  materiaId: string
  n: number
  item: string
  problema: string
  causa: CausaErro | null
  causaTexto: string
  prioridade: Prioridade
  atividades: AtividadePlano[]
  minutos: number
  metaDe: number | null
  metaPara: number
  questoesReavaliacao: number
  reavaliacao: string
  prazo: string
  ganho: number
  porHora: number
  /** Poucas questões ou poucos erros com causa marcada: o plano pode mudar. */
  provisorio: boolean
  progresso: ProgressoPlano | null
}

export const chavePlano = (materiaId: string, n: number) => `${materiaId}|${n}`
/** Questões novas do assunto para reavaliar. */
export const QUESTOES_REAVALIACAO = 10
const PRAZO_DIAS = 14
const MAX_PLANOS = 12
const pct = (v: number) => `${Math.round(v * 100)}%`

/** Atividades por causa; os minutos saem dos tempos por questão do próprio plano de estudo. */
function atividadesDaCausa(e: EstadoApp, causa: CausaErro | null): AtividadePlano[] {
  const p = e.parametros
  const q = (n: number) => Math.max(5, Math.round(n * p.minPorInedita))
  const erros = Math.max(5, Math.round(5 * p.minPorErro))
  const rev = Math.max(5, p.minPorRevisao)
  const novas = { titulo: `${QUESTOES_REAVALIACAO} questões inéditas`, como: 'Questões que você ainda não fez: elas dizem se o plano funcionou.', minutos: q(QUESTOES_REAVALIACAO) }
  switch (causa) {
    case 'teoria':
      return [{ titulo: 'Teoria direcionada', como: 'Estudar só este assunto no material, sem abrir outros.', minutos: 20 }, novas]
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
      return [{ titulo: 'Estudo comparativo', como: 'Montar uma tabela lado a lado dos conceitos que você mistura.', minutos: 20 }, { titulo: 'Refazer os erros', como: 'Refazer os erros do assunto olhando a tabela.', minutos: erros }, novas]
    case 'calculo':
      return [{ titulo: 'Cálculo passo a passo', como: 'Refazer as contas dos erros no papel, uma etapa por vez.', minutos: q(6) }, novas]
    case 'pratica':
      return [{ titulo: 'Exercícios práticos', como: 'Praticar o assunto aplicado, do mais simples ao mais cobrado.', minutos: 25 }, novas]
    case 'chute':
      return [{ titulo: 'Estudo antes de responder', como: 'Estudar o assunto e só marcar quando souber justificar a alternativa.', minutos: 20 }, novas]
    case 'tempo':
      return [{ titulo: 'Exercícios cronometrados', como: 'Resolver com o tempo por questão da prova.', minutos: q(QUESTOES_REAVALIACAO) }]
    default:
      return [
        { titulo: 'Diagnóstico', como: 'Resolver questões do assunto e marcar a causa de cada erro (Questões ou Erros) para o plano escolher a intervenção.', minutos: q(QUESTOES_REAVALIACAO) },
        { titulo: 'Refazer os erros', como: 'Refazer no Tec os erros do assunto.', minutos: erros },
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

/** Questões do assunto registradas a partir de uma data. */
function progressoDe(e: EstadoApp, a: Assunto, ini: { desde: string; prazo: string }, hoje: string): ProgressoPlano {
  const resolver = resolvedorDeEquivalencias(e)
  let feitas = 0
  let acertos = 0
  for (const l of e.log) {
    if (l.materiaId !== a.materiaId || l.data < ini.desde || resolver(l.materiaId, l.topico).item?.n !== a.n) continue
    feitas += l.resolvidas
    acertos += l.acertos
  }
  const acerto = feitas >= QUESTOES_REAVALIACAO ? acertos / feitas : null
  const situacao = acerto !== null ? (acerto >= e.parametros.metaAcerto ? 'atingida' : 'nao-atingida') : hoje > ini.prazo ? 'vencido' : 'andamento'
  return { ...ini, feitas, acertos, acerto, situacao }
}

/** Planos de recuperação, do que mais rende por hora para o que menos rende. */
export function planosDeRecuperacao(e: EstadoApp, hoje: string, porMateria: Map<string, AssuntosDaMateria> = assuntosDoEstado(e, hoje)): PlanoRecuperacao[] {
  const fracos: Assunto[] = []
  for (const d of porMateria.values()) for (const a of d.assuntos) if (temPlano(a)) fracos.push(a)
  fracos.sort((a, b) => pontuacao(b) - pontuacao(a) || a.dominio.estimado - b.dominio.estimado)
  const topo = fracos[0] ? pontuacao(fracos[0]) : 0
  const proximaProva = e.provas.map((p) => p.data).filter((d) => d && d > hoje).sort()[0]
  const prazoPadrao = addDias(hoje, PRAZO_DIAS)
  const iniciados = new Map((e.recuperacoes ?? []).map((r) => [r.chave, r]))
  return fracos.slice(0, MAX_PLANOS).map((a) => {
    const chave = chavePlano(a.materiaId, a.n)
    const r = resumoDasCausas(e, { materiaId: a.materiaId, itemN: a.n })
    const atividades = atividadesDaCausa(e, r.predominante)
    const rel = topo > 0 ? pontuacao(a) / topo : 0
    const prazoSugerido = proximaProva && proximaProva <= prazoPadrao ? addDias(proximaProva, -1) : prazoPadrao
    const ini = iniciados.get(chave)
    let causaTexto: string
    if (r.predominante) causaTexto = `${infoDaCausa(r.predominante).nome}: ${r.porCausa[0].qtd} de ${r.marcados} erros com causa marcada.`
    else if (r.marcados > 0) causaTexto = `Sem causa predominante ainda (${r.marcados} erro${r.marcados > 1 ? 's' : ''} com causa marcada).`
    else causaTexto = 'Causa não informada: marque a causa dos erros para o plano escolher a intervenção.'
    return {
      chave,
      materiaId: a.materiaId,
      n: a.n,
      item: a.item,
      problema: problemaDe(a),
      causa: r.predominante,
      causaTexto,
      prioridade: rel >= 0.6 ? 'alta' : rel >= 0.25 ? 'media' : 'baixa',
      atividades,
      minutos: atividades.reduce((s, x) => s + x.minutos, 0),
      metaDe: a.dominio.observado,
      metaPara: e.parametros.metaAcerto,
      questoesReavaliacao: QUESTOES_REAVALIACAO,
      reavaliacao: `Depois das atividades, resolver ${QUESTOES_REAVALIACAO} questões inéditas do assunto: se o acerto chegar a ${pct(e.parametros.metaAcerto)}, o plano termina; se não, rever a causa.`,
      prazo: ini?.prazo ?? prazoSugerido,
      ganho: a.ganho,
      porHora: a.porHora,
      provisorio: a.provisorio || r.provisorio,
      progresso: ini ? progressoDe(e, a, ini, hoje) : null,
    }
  })
}

/** Começa a seguir o plano: as questões do assunto passam a contar para a reavaliação a partir de hoje. */
export function iniciarRecuperacao(e: EstadoApp, p: Pick<PlanoRecuperacao, 'chave' | 'prazo'>, hoje: string): EstadoApp {
  const outras = (e.recuperacoes ?? []).filter((r) => r.chave !== p.chave)
  return { ...e, recuperacoes: [...outras, { chave: p.chave, desde: hoje, prazo: p.prazo }] }
}

export function encerrarRecuperacao(e: EstadoApp, chave: string): EstadoApp {
  const ficam = (e.recuperacoes ?? []).filter((r) => r.chave !== chave)
  return { ...e, recuperacoes: ficam.length ? ficam : undefined }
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
  porHora: number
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
      porHora: a.porHora,
      incidencia: `${i.fonte === 'incidencia' ? `${i.contadas} questões nas provas anteriores` : 'relevância do edital'}, cerca de ${(i.esperado ?? 0).toFixed(1).replace('.', ',')} questões na prova`,
    }
  })
}
