import { somarDias } from './evolucao'
import { horasDoDiaReal, linhasDoGiro, resumoDoGiro, temRevisaoPendente } from './giro'
import { prioridadesDasMaterias, pontosPorHora } from './dominioMateria'
import { planosDeDiagnostico, planosDeRecuperacao } from './recuperacao'
import { assuntosDoEstado } from './dominioAssunto'
import { gruposAgendadas } from './agendadas'
import { DIAS_SEM_SIMULADO, materiasEmRisco, proximaProva } from './retaFinal'
import { minutosNoDia } from './sessoes'
import { planosEmFoco } from './multiConcurso'
import type { Cofre } from './planos'
import type { EstadoApp, Prova } from './tipos'

/**
 * Planejamento pelo tempo até a prova (seção 23 da auditoria de 28/12).
 *
 * Compara duas coisas, ambas tiradas só de dados reais do plano:
 *  - tempo que a rotina realmente deixa até a véspera da prova (horas de cada dia da semana, ou as horas ajustadas hoje,
 *    menos pausas e o que já foi registrado hoje);
 *  - tempo que as pendências pedem hoje: mínimos que faltam no Ciclo, caderno de erros e revisão do Ciclo, planos de
 *    recuperação e simulados (só com a duração média dos simulados que a pessoa já registrou).
 * Nada é inventado: sem dados para estimar um item (simulado sem histórico), ele aparece sem minutos e é dito isso.
 * Quando não cabe, as demandas entram por ordem de importância até o tempo acabar; o que sobra fica "em risco".
 */

export type TipoDemanda = 'risco' | 'minimo' | 'erros-revisao' | 'recuperacao' | 'diagnostico' | 'revisao-agendada' | 'simulado'

export interface Demanda {
  tipo: TipoDemanda
  titulo: string
  /** null = não há dado para estimar (simulado sem histórico). */
  minutos: number | null
  /** Quanto entra no tempo disponível (preenchido por ordem de importância). */
  cabe: number
  /** Ordem da importância (1 = primeiro). */
  ordem: number
}

export interface TempoAteProva {
  prova: Prova
  /** Dias até a prova (a conta usa os dias de hoje até a véspera). */
  dias: number
  disponivel: number
  diasComTempo: number
  necessario: number
  demandas: Demanda[]
  /** Há pendências sem estimativa (simulados sem histórico): o total é um mínimo, não o todo. */
  incompleto: boolean
  /** O tempo cobre tudo o que foi estimado. */
  cabe: boolean
  /** Pendências com e sem tempo estimado: a conta só vale para as estimadas (cobertura parcial das estimativas). */
  cobertura: { estimadas: number; semEstimativa: number; assuntosSemDiagnostico: number; assuntosDesconhecidos: number }
  /** Faixa do tempo pedido: o mínimo é o estimado; o máximo soma um palpite de 30 min por pendência sem estimativa (hipótese, não dado). */
  faixaNecessario: { min: number; max: number }
  /** Quantos Ciclos no ritmo ideal cabem no tempo (null sem Ciclo definido). */
  ciclosQueCabem: number | null
  minutosDoCiclo: number
  /** Matérias de blocos abaixo da nota mínima (risco eliminatório). */
  emRisco: string[]
  frases: string[]
}

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`)
const dm = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`

/** Minutos livres de hoje até a véspera, só com a rotina e os registros reais. */
export function tempoLivreAte(e: EstadoApp, hoje: string, ultimoDia: string): { minutos: number; dias: number } {
  const folgas = new Set(e.folgas ?? [])
  let minutos = 0
  let dias = 0
  for (let d = hoje; d <= ultimoDia; d = somarDias(d, 1)) {
    if (folgas.has(d)) continue
    const horas = horasDoDiaReal(e, d, hoje)
    const min = Math.max(0, Math.round(horas * 60) - (d === hoje ? minutosNoDia(e.sessoes ?? [], hoje) : 0))
    if (min > 0) dias++
    minutos += min
  }
  return { minutos, dias }
}

export function tempoAteProva(e: EstadoApp, hoje: string): TempoAteProva | null {
  const p = proximaProva(e, hoje)
  if (!p || p.dias < 1) return null
  const { minutos: disponivel, dias: diasComTempo } = tempoLivreAte(e, hoje, somarDias(p.prova.data, -1))

  const linhas = linhasDoGiro(e)
  const resumo = resumoDoGiro(e, linhas)
  const pph = pontosPorHora(prioridadesDasMaterias(e, linhas, hoje))
  const risco = materiasEmRisco(e, hoje)
  const falta = (l: (typeof linhas)[number]) => Math.max(0, l.metas.minimo - l.minutos)

  const lista: Omit<Demanda, 'cabe' | 'ordem'>[] = []
  // 1. Mínimo das matérias em blocos abaixo da nota mínima (eliminatório).
  const emRisco = linhas.filter((l) => risco[l.materia.id] && falta(l) > 0)
  for (const l of emRisco) lista.push({ tipo: 'risco', titulo: `${l.materia.nome}: mínimo do Ciclo (bloco abaixo da nota mínima)`, minutos: falta(l) })
  // 2. Demais mínimos, das que mais rendem pontos por hora.
  const outras = linhas.filter((l) => !risco[l.materia.id] && falta(l) > 0).sort((a, b) => (pph.get(b.materia.id) ?? 0) - (pph.get(a.materia.id) ?? 0))
  for (const l of outras) lista.push({ tipo: 'minimo', titulo: `${l.materia.nome}: mínimo do Ciclo`, minutos: falta(l) })
  // 3. Caderno de erros e revisão do Ciclo.
  const errosFalta = Math.max(0, resumo.errosFaixa.minimo - resumo.errosMin)
  if (errosFalta > 0) lista.push({ tipo: 'erros-revisao', titulo: 'Caderno de erros: mínimo do Ciclo', minutos: errosFalta })
  const revFalta = temRevisaoPendente(e) ? Math.max(0, resumo.revisaoFaixa.minimo - resumo.revisaoMin) : 0
  if (revFalta > 0) lista.push({ tipo: 'erros-revisao', titulo: 'Revisão: mínimo do Ciclo', minutos: revFalta })
  // 4. Recuperação dos pontos fracos, dos que mais rendem; planos já em andamento só contam o que falta.
  const planos = planosDeRecuperacao(e, hoje)
    .filter((x) => x.ganho > 0 && !x.recusado)
    .sort((a, b) => b.porHora - a.porHora)
  for (const x of planos.slice(0, 8)) lista.push({ tipo: 'recuperacao', titulo: `Recuperar ${x.item}`, minutos: x.minutos })
  // 4b. Diagnóstico dos assuntos que caem na prova e ainda não têm questões (o tempo sai do minutos por inédita do plano).
  const diagnosticos = planosDeDiagnostico(e, assuntosDoEstado(e, hoje))
  for (const x of diagnosticos) lista.push({ tipo: 'diagnostico', titulo: `Descobrir o nível em ${x.item}`, minutos: x.minutos })
  // 4c. Revisões marcadas vencidas ou para hoje (a duração é a do plano por revisão).
  const g = gruposAgendadas(e, hoje)
  const venc = g.atrasadas.length + g.hoje.length
  if (venc > 0) lista.push({ tipo: 'revisao-agendada', titulo: `${venc} ${venc === 1 ? 'revisão marcada' : 'revisões marcadas'} vencida${venc === 1 ? '' : 's'}`, minutos: venc * Math.max(5, e.parametros.minPorRevisao || 30) })
  // 5. Simulados: um a cada 7 dias até a prova, com a duração média dos que a pessoa já fez.
  const duracoes = e.simulados.map((s) => s.tempoMin).filter((m) => m > 0)
  const quantos = Math.floor(p.dias / DIAS_SEM_SIMULADO)
  if (quantos > 0) {
    const media = duracoes.length ? Math.round(duracoes.reduce((s, m) => s + m, 0) / duracoes.length) : null
    lista.push({ tipo: 'simulado', titulo: `${quantos} ${quantos === 1 ? 'simulado' : 'simulados'} (um a cada ${DIAS_SEM_SIMULADO} dias)`, minutos: media === null ? null : media * quantos })
  }

  let restante = disponivel
  const demandas: Demanda[] = lista.map((d, i) => {
    const cabe = d.minutos === null ? 0 : Math.min(d.minutos, restante)
    restante -= cabe
    return { ...d, cabe, ordem: i + 1 }
  })
  const necessario = demandas.reduce((s, d) => s + (d.minutos ?? 0), 0)
  const incompleto = demandas.some((d) => d.minutos === null)
  const cabe = necessario <= disponivel
  const semEstimativa = demandas.filter((d) => d.minutos === null).length
  const MIN_PALPITE_SEM_ESTIMATIVA = 30
  const faixaNecessario = { min: necessario, max: necessario + semEstimativa * MIN_PALPITE_SEM_ESTIMATIVA }
  const assuntosSemDiagnostico = [...assuntosDoEstado(e, hoje).values()].reduce((s, d) => s + d.assuntos.filter((a) => a.dominio.estado === 'Não diagnosticado' && a.faixa !== 'fora').length, 0)
  const cobertura = { estimadas: demandas.length - semEstimativa, semEstimativa, assuntosSemDiagnostico, assuntosDesconhecidos: Math.max(0, assuntosSemDiagnostico - diagnosticos.length) }
  const minutosDoCiclo = resumo.meta + resumo.errosMeta + resumo.revisaoMeta
  const ciclosQueCabem = minutosDoCiclo > 0 ? Math.floor((disponivel / minutosDoCiclo) * 10) / 10 : null

  const frases: string[] = []
  if (cabe) {
    const parcial = incompleto || assuntosSemDiagnostico > diagnosticos.length
    frases.push(
      parcial
        ? `As pendências com tempo estimado cabem na rotina: ${fmtMin(necessario)} pedidos para ${fmtMin(disponivel)} livres até ${dm(somarDias(p.prova.data, -1))}. O esforço total é desconhecido.`
        : `O tempo da rotina cobre o que está pendente: ${fmtMin(necessario)} pedidos para ${fmtMin(disponivel)} livres até ${dm(somarDias(p.prova.data, -1))}.`,
    )
    if (incompleto) frases.push(`Há itens sem estimativa de tempo (veja abaixo), então o total pedido é um mínimo: de ${fmtMin(faixaNecessario.min)} a ${fmtMin(faixaNecessario.max)} só contando os ${semEstimativa} ${semEstimativa === 1 ? 'item sem estimativa' : 'itens sem estimativa'}, com palpite de até 30 min cada (palpite, não dado). A faixa não inclui os assuntos sem diagnóstico.`)
    if (assuntosSemDiagnostico > diagnosticos.length) frases.push(`Cobertura parcial das estimativas: ${assuntosSemDiagnostico} assuntos ainda sem diagnóstico, só ${diagnosticos.length} com tempo estimado aqui. Dizer que tudo cabe seria palpite: o que falta saber pode pedir mais tempo.`)
  } else {
    const fora = demandas.filter((d) => d.minutos !== null && d.cabe < d.minutos)
    const dentro = demandas.filter((d) => d.minutos !== null && d.cabe >= d.minutos)
    frases.push(`As pendências pedem ${fmtMin(necessario)} e a rotina deixa ${fmtMin(disponivel)} até ${dm(somarDias(p.prova.data, -1))}. Falta ${fmtMin(necessario - disponivel)}.`)
    if (dentro.length) frases.push(`Priorize, nesta ordem: ${dentro.slice(0, 3).map((d) => d.titulo).join('; ')}${dentro.length > 3 ? ` e mais ${dentro.length - 3}` : ''}.`)
    if (fora.length) frases.push(`Ficam sem tempo: ${fora.slice(0, 3).map((d) => d.titulo).join('; ')}${fora.length > 3 ? ` e mais ${fora.length - 3}` : ''}.`)
    if (diasComTempo > 0) frases.push(`Somar cerca de ${fmtMin(Math.ceil((necessario - disponivel) / diasComTempo / 5) * 5)} por dia nos ${diasComTempo} ${diasComTempo === 1 ? 'dia' : 'dias'} com tempo fecha a conta.`)
  }
  return { prova: p.prova, dias: p.dias, disponivel, diasComTempo, necessario, demandas, incompleto, cabe, cobertura, faixaNecessario, ciclosQueCabem, minutosDoCiclo, emRisco: Object.values(risco).filter((v, i, a) => a.indexOf(v) === i), frases }
}

// ----------------------------------------------------------------------------- vários concursos (seção 23)

export interface LinhaTempoConjunto {
  id: string
  nome: string
  dataProva: string
  dias: number
  /** O que o plano pede até a prova dele (mesma conta de tempoAteProva, sobre o estado do próprio plano). */
  necessario: number
  /** Soma do que este plano e os que têm prova antes pedem. */
  acumulado: number
  /** Minutos livres da rotina até a véspera desta prova. */
  disponivelAte: number
  /** Positivo = sobra; negativo = falta. */
  folga: number
  cabe: boolean
  incompleto: boolean
}

export interface TempoConjunto {
  linhas: LinhaTempoConjunto[]
  /** Planos em foco sem prova com data: não entram na conta. */
  semData: string[]
  cabeTudo: boolean
  frases: string[]
}

/**
 * Tempo até as provas de todos os concursos em foco (Concursos). Uma pessoa só tem uma rotina: o tempo livre é o da
 * rotina do plano ativo, e cada prova precisa que a soma do que ela e as anteriores pedem caiba até a sua véspera.
 * Limite: um assunto comum a dois planos pode ser contado nos dois pedidos, então o total tende a ser maior que o real.
 * Devolve null quando não há dois ou mais concursos em foco (vale então tempoAteProva do plano ativo).
 */
export function tempoConjunto(c: Cofre, hoje: string): TempoConjunto | null {
  const foco = planosEmFoco(c, hoje)
  if (foco.length < 2) return null
  const semData: string[] = []
  const comTempo = foco
    .map((p) => ({ p, t: tempoAteProva(p.estado, hoje) }))
    .filter((x) => {
      if (!x.t) semData.push(x.p.nome)
      return !!x.t
    })
    .sort((a, b) => a.t!.dias - b.t!.dias)
  if (comTempo.length < 2) return null
  let acumulado = 0
  const linhas: LinhaTempoConjunto[] = comTempo.map(({ p, t }) => {
    acumulado += t!.necessario
    const disponivelAte = tempoLivreAte(c.atual, hoje, somarDias(t!.prova.data, -1)).minutos
    return { id: p.id, nome: p.nome, dataProva: t!.prova.data, dias: t!.dias, necessario: t!.necessario, acumulado, disponivelAte, folga: disponivelAte - acumulado, cabe: acumulado <= disponivelAte, incompleto: t!.incompleto }
  })
  const cabeTudo = linhas.every((l) => l.cabe)
  const frases: string[] = []
  const primeira = linhas.find((l) => !l.cabe)
  if (cabeTudo) frases.push('A rotina cobre as pendências de todas as provas em foco, uma depois da outra.')
  else if (primeira) frases.push(`Não cabe até ${dm(primeira.dataProva)} (${primeira.nome}): pedem ${fmtMin(primeira.acumulado)} somando as provas até essa e a rotina deixa ${fmtMin(primeira.disponivelAte)}. Falta ${fmtMin(primeira.acumulado - primeira.disponivelAte)}.`)
  if (linhas.some((l) => l.incompleto)) frases.push('Algum concurso tem itens sem estimativa de tempo (simulados sem histórico): os totais são um mínimo.')
  if (semData.length) frases.push(`Sem data de prova, fora da conta: ${semData.join(', ')}.`)
  frases.push('Assuntos comuns a dois concursos podem estar contados nos dois pedidos, então o total pode estar um pouco acima do real.')
  return { linhas, semData, cabeTudo, frases }
}
