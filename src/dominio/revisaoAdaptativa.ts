import { diasEntre } from './datas'
import { somarDias } from './evolucao'
import { horasDoDiaReal } from './giro'
import { proximaProva, retaFinalDe } from './retaFinal'
import { concursoDoItem } from './edital'
import { concursosDoPlano, provaDoConcurso } from './quadroConcurso'
import { resolvedorDeEquivalencias } from './equivalencia'
import { tendenciaDoPlano } from './tendenciaPlano'
import type { EstadoApp, Incidencia, RevisaoAgendada } from './tipos'

/**
 * Prazos adaptativos das revisões agendadas (1, 7, 30, 60 dias).
 *
 * As revisões continuam nascendo nos intervalos escolhidos ao registrar o estudo. Quando uma é feita, as seguintes
 * da mesma cadeia (mesmo tópico, mesmo estudo) são refeitas a partir de hoje: o espaço entre elas é multiplicado por
 * um fator que depende de como você foi nas questões do tópico depois do estudo, dos erros recorrentes, da incidência
 * e da prova. É regra fixa (sem IA) e cada prazo guarda o motivo. Revisões já agendadas só mudam quando a anterior da
 * cadeia é feita; nada é apagado nem tem a data original perdida (dataOriginal).
 *
 * A fila de teoria que sai aos 70% (revisao.ts) é outra lista e não é tocada: sair dela não cancela nem adianta
 * nenhuma revisão com data.
 */
export const REGRAS_ADAPTATIVAS = {
  minimoQuestoes: 5, // abaixo disso o desempenho é provisório e o prazo padrão é mantido
  janelaDias: 45, // questões consideradas: depois do estudo e até 45 dias atrás
  faixas: [
    { de: 0.85, fator: 1.5 },
    { de: 0.7, fator: 1.25 },
    { de: 0.55, fator: 1 },
    { de: 0.4, fator: 0.75 },
    { de: 0, fator: 0.5 },
  ],
  fatorRecorrente: 0.8,
  fatorIncidenciaAlta: 0.9,
  fatorIncidenciaBaixa: 1.15,
  fatorTendenciaAlta: 0.9, // assunto em alta nas provas recentes: revisão um pouco mais perto
  fatorTendenciaQueda: 1.1, // em queda: um pouco mais longe
  fatorMin: 0.4,
  fatorMax: 2,
  folgaProvaDias: 2, // a última revisão cai até 2 dias antes da prova
}

const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const pct = (v: number) => `${Math.round(v * 100)}%`

export interface FatorRevisao {
  fator: number
  provisorio: boolean
  motivos: string[]
}

/** Quanto esticar ou encurtar o espaço entre as próximas revisões desta cadeia. */
export function fatorDaRevisao(e: EstadoApp, r: Pick<RevisaoAgendada, 'materiaId' | 'topico' | 'estudadoEm'>, hoje: string): FatorRevisao {
  const R = REGRAS_ADAPTATIVAS
  const t = sem(r.topico)
  const desde = somarDias(hoje, -R.janelaDias)
  let n = 0
  let ac = 0
  for (const l of e.log) {
    if (l.materiaId !== r.materiaId || sem(l.topico) !== t || l.data <= r.estudadoEm || l.data < desde || l.data > hoje) continue
    n += l.resolvidas
    ac += Math.min(l.acertos, l.resolvidas)
  }
  const motivos: string[] = []
  let fator = 1
  let provisorio = false
  if (n < R.minimoQuestoes) {
    provisorio = true
    motivos.push(`Só ${n} ${n === 1 ? 'questão' : 'questões'} depois do estudo (mínimo ${R.minimoQuestoes}): prazo padrão, provisório.`)
  } else {
    const p = ac / n
    fator = R.faixas.find((f) => p >= f.de)!.fator
    motivos.push(`${pct(p)} de acerto em ${n} questões depois do estudo: ${fator > 1 ? 'prazo maior' : fator < 1 ? 'prazo menor' : 'prazo mantido'} (x${fator}).`)
  }
  const erro = e.errosTec?.topicos.find((x) => x.materiaId === r.materiaId && sem(x.topico) === t)
  if (erro && erro.recorrentes > 0) {
    fator *= R.fatorRecorrente
    motivos.push(`${erro.recorrentes} ${erro.recorrentes === 1 ? 'erro recorrente' : 'erros recorrentes'} no caderno: prazo menor (x${R.fatorRecorrente}).`)
  }
  const inc: Incidencia | undefined = erro?.incidencia
  if (inc === 'Alta' || inc === 'Altíssima') {
    fator *= R.fatorIncidenciaAlta
    motivos.push(`Incidência ${inc.toLowerCase()} na prova: revisão um pouco mais perto (x${R.fatorIncidenciaAlta}).`)
  } else if (inc === 'Baixa' || inc === 'Baixíssima') {
    fator *= R.fatorIncidenciaBaixa
    motivos.push(`Incidência ${inc.toLowerCase()} na prova: revisão um pouco mais longe (x${R.fatorIncidenciaBaixa}).`)
  }
  // Tendência do assunto nas provas recentes: só entra quando o ajuste de tendência vale (backtest ou escolha) e a confiança
  // não é baixa; tendência inconclusiva ou provisória nunca mexe no prazo.
  const item = resolvedorDeEquivalencias(e)(r.materiaId, r.topico).item
  if (item && e.provasAnteriores?.length) {
    const tp = tendenciaDoPlano(e, hoje)
    const t = tp.ajusteAplicado ? tp.porItem.get(item.n) : undefined
    if (t && t.confianca !== 'baixa' && (t.estado === 'alta' || t.estado === 'queda')) {
      const f = t.estado === 'alta' ? R.fatorTendenciaAlta : R.fatorTendenciaQueda
      fator *= f
      motivos.push(`Assunto ${t.estado === 'alta' ? 'em alta' : 'em queda'} nas provas recentes (confiança ${t.confianca}): revisão um pouco mais ${t.estado === 'alta' ? 'perto' : 'longe'} (x${f}).`)
    }
  }
  fator = Math.min(R.fatorMax, Math.max(R.fatorMin, fator))
  return { fator, provisorio, motivos }
}

/**
 * Chamada quando a revisão `id` é feita: reagenda as pendentes seguintes da mesma cadeia a partir de `hoje`.
 * Só mexe em pendentes com intervalo maior que o da feita; guarda a data original e o motivo.
 */
export function reajustarSeguintes(e: EstadoApp, id: string, hoje: string): EstadoApp {
  const feita = (e.agendadas ?? []).find((r) => r.id === id)
  if (!feita) return e
  const mesma = (r: RevisaoAgendada) => r.materiaId === feita.materiaId && sem(r.topico) === sem(feita.topico) && r.estudadoEm === feita.estudadoEm
  const seguintes = (e.agendadas ?? []).filter((r) => mesma(r) && r.status === 'pendente' && r.intervalo > feita.intervalo).sort((a, b) => a.intervalo - b.intervalo)
  if (!seguintes.length) return e
  const f = fatorDaRevisao(e, feita, hoje)
  const dataProva = dataDaProvaDoTopico(e, feita, hoje)
  const limite = dataProva ? somarDias(dataProva, -REGRAS_ADAPTATIVAS.folgaProvaDias) : null
  const novas = new Map<string, Partial<RevisaoAgendada>>()
  let anterior = hoje
  for (const r of seguintes) {
    let data = somarDias(hoje, Math.max(1, Math.round((r.intervalo - feita.intervalo) * f.fator)))
    if (data <= anterior) data = somarDias(anterior, 1)
    const motivos = [...f.motivos]
    if (limite && data > limite) {
      if (limite > anterior) {
        data = limite
        motivos.push(`Encaixada antes da prova (${REGRAS_ADAPTATIVAS.folgaProvaDias} dias de folga).`)
      } else if (limite > hoje) {
        // Já não cabe outra antes da prova: fica como ignorada (dá para Desfazer na tela Revisão).
        novas.set(r.id, { status: 'ignorada', resolvidaEm: hoje, dataOriginal: r.dataOriginal ?? r.data, motivo: 'Não cabe mais outra revisão antes da prova.' })
        continue
      } else data = r.data // prova encostando: não mexe
    }
    anterior = data
    if (data === r.data) continue
    novas.set(r.id, { data, intervalo: diasEntre(r.estudadoEm, data), dataOriginal: r.dataOriginal ?? r.data, motivo: motivos.join(' ') })
  }
  if (!novas.size) return e
  return { ...e, agendadas: (e.agendadas ?? []).map((r) => (novas.has(r.id) ? { ...r, ...novas.get(r.id) } : r)) }
}


// ---------------------------------------------------------------- primeiro agendamento automático

export interface IntervalosAutomaticos {
  intervalos: number[]
  motivos: string[]
  /** Sem questões antes do estudo nem outros sinais: ficam os dias padrão. */
  provisorio: boolean
}

/**
 * Datas das primeiras revisões de um estudo, sem a pessoa escolher os dias. Parte dos dias padrão (Ajustes) e escala por:
 *  - acerto no tópico ANTES do estudo (mín. 5 questões; abaixo de 55% encurta, a partir de 85% estica);
 *  - erros recorrentes, incidência e tendência do assunto (os mesmos sinais de fatorDaRevisao);
 *  - a prova: a última revisão cai até 2 dias antes dela; o que passar disso é descartado.
 * Sem tópico informado não há evidência de qual assunto foi estudado: valem os dias padrão da matéria.
 * Escolher os dias à mão continua possível e vale como ajuste (modo "manual").
 */
export function intervalosAutomaticos(e: EstadoApp, a: { materiaId: string; topico: string; estudadoEm: string }, base: number[], hoje: string): IntervalosAutomaticos {
  const R = REGRAS_ADAPTATIVAS
  const padrao = [...new Set(base.filter((n) => n > 0))].sort((x, y) => x - y)
  const motivos: string[] = []
  let fator = 1
  let provisorio = true
  const t = sem(a.topico)
  if (t) {
    const desde = somarDias(a.estudadoEm, -90)
    let n = 0
    let ac = 0
    for (const l of e.log) {
      if (l.materiaId !== a.materiaId || sem(l.topico) !== t || l.data > a.estudadoEm || l.data < desde) continue
      n += l.resolvidas
      ac += Math.min(l.acertos, l.resolvidas)
    }
    if (n >= R.minimoQuestoes) {
      provisorio = false
      const p = ac / n
      if (p < 0.55) {
        fator *= 0.75
        motivos.push(`${pct(p)} de acerto em ${n} questões antes do estudo: revisões mais perto (x0,75).`)
      } else if (p >= 0.85) {
        fator *= 1.25
        motivos.push(`${pct(p)} de acerto em ${n} questões antes do estudo: revisões mais espaçadas (x1,25).`)
      } else motivos.push(`${pct(p)} de acerto em ${n} questões antes do estudo: dias padrão.`)
    } else motivos.push(`Só ${n} ${n === 1 ? 'questão' : 'questões'} do tópico antes do estudo (mínimo ${R.minimoQuestoes}): dias padrão.`)
    const f = fatorDaRevisao(e, { materiaId: a.materiaId, topico: a.topico, estudadoEm: a.estudadoEm }, hoje)
    const sinais = f.motivos.filter((m) => !/depois do estudo/.test(m))
    if (sinais.length) {
      provisorio = false
      // fatorDaRevisao sem questões depois do estudo parte de 1: o que sobra é recorrência, incidência e tendência.
      fator *= f.fator
      motivos.push(...sinais)
    }
  } else motivos.push('Sem tópico informado: dias padrão da matéria (não há como saber qual assunto foi estudado).')
  fator = Math.min(1.5, Math.max(0.5, fator))
  let anterior = 0
  const ints: number[] = []
  for (const d of padrao) {
    let n = Math.max(1, Math.round(d * fator))
    if (n <= anterior) n = anterior + 1
    ints.push(n)
    anterior = n
  }
  const dataProva = dataDaProvaDoTopico(e, a, a.estudadoEm)
  let final = ints
  if (dataProva) {
    const limite = diasEntre(a.estudadoEm, somarDias(dataProva, -R.folgaProvaDias))
    final = ints.filter((n) => n <= limite)
    if (final.length < ints.length) {
      if (!final.length && limite >= 1) final = [limite]
      motivos.push(final.length ? `Só cabem revisões até ${R.folgaProvaDias} dias antes da prova: ${final.length} de ${ints.length} datas mantidas.` : 'A prova está perto demais para agendar revisões deste estudo.')
    }
  }
  return { intervalos: final, motivos, provisorio }
}

/**
 * A data de prova que limita as revisões de um tópico (a última cai REGRAS_ADAPTATIVAS.folgaProvaDias antes dela).
 * Plano com um concurso só: a prova mais próxima do plano, como sempre. Plano com dois ou mais, e o tópico ligado a um item do
 * edital: tópico exclusivo de um concurso usa a prova daquele concurso (a de outro não o encerra); tópico comum aos dois usa a
 * prova mais distante que ainda vai acontecer, porque ele serve a todas. Tópico sem item ou concurso sem prova futura datada
 * volta à prova mais próxima do plano (nunca fica sem limite por falta de dado).
 */
export function dataDaProvaDoTopico(e: EstadoApp, a: { materiaId: string; topico: string }, hoje: string): string | null {
  const geral = proximaProva(e, hoje)?.prova.data || null
  const concursos = concursosDoPlano(e)
  if (!concursos.length || !sem(a.topico)) return geral
  const item = resolvedorDeEquivalencias(e)(a.materiaId, a.topico).item
  if (!item) return geral
  const dele = concursoDoItem(item)
  const futuras = (dele ? [dele] : concursos)
    .map((c) => provaDoConcurso(e, c, hoje))
    .filter((p): p is NonNullable<typeof p> => !!p && !!p.data && p.data >= hoje)
    .map((p) => p.data)
    .sort()
  if (!futuras.length) return geral
  return dele ? futuras[0] : futuras[futuras.length - 1]
}

// ---------------------------------------------------------------- tipo e eficácia da revisão (seção 18)

export type TipoRevisao = 'teoria' | 'ativa' | 'validacao'

export const ROTULO_TIPO_REVISAO: Record<TipoRevisao, { nome: string; como: string }> = {
  teoria: { nome: 'Revisão de teoria', como: 'Reler o resumo ou a anotação do assunto e depois resolver poucas questões.' },
  ativa: { nome: 'Recuperação ativa', como: 'Sem consultar o material: refazer os erros e explicar o assunto de memória.' },
  validacao: { nome: 'Validação por questões inéditas', como: 'Resolver questões novas do assunto: o acerto diz se o assunto está mesmo firme.' },
}

const mesmaCadeia = (a: RevisaoAgendada, b: Pick<RevisaoAgendada, 'materiaId' | 'topico' | 'estudadoEm'>) => a.materiaId === b.materiaId && sem(a.topico) === sem(b.topico) && a.estudadoEm === b.estudadoEm

/** Acerto do tópico (questões do Log) numa faixa de datas: [de, ate]. */
function acertoDoTopico(e: EstadoApp, r: Pick<RevisaoAgendada, 'materiaId' | 'topico'>, de: string, ate: string) {
  const t = sem(r.topico)
  let n = 0
  let ac = 0
  for (const l of e.log) {
    if (l.materiaId !== r.materiaId || sem(l.topico) !== t || l.data < de || l.data > ate) continue
    n += l.resolvidas
    ac += Math.min(l.acertos, l.resolvidas)
  }
  return { n, acerto: n > 0 ? ac / n : null }
}

export interface EficaciaRevisao {
  situacao: 'eficaz' | 'parcial' | 'ineficaz' | 'sem-dados'
  antes: { n: number; acerto: number | null }
  depois: { n: number; acerto: number | null }
  motivo: string
}

/**
 * Uma revisão feita só é eficaz se o desempenho no tópico mostra isso: o acerto depois dela (até 30 dias) chega à meta ou sobe
 * 10 pontos sobre o de antes; abaixo de 55% foi ineficaz. Sem 5 questões depois, não dá para saber (nunca "eficaz" só por ter sido feita).
 */
export function eficaciaDaRevisao(e: EstadoApp, r: RevisaoAgendada, hoje: string): EficaciaRevisao | null {
  if (r.status !== 'feita' || !r.resolvidaEm) return null
  const R = REGRAS_ADAPTATIVAS
  const dia = r.resolvidaEm
  const antes = acertoDoTopico(e, r, somarDias(dia, -R.janelaDias), somarDias(dia, -1))
  const depois = acertoDoTopico(e, r, dia, somarDias(dia, 30) < hoje ? somarDias(dia, 30) : hoje)
  const meta = e.parametros.metaAcerto
  if (depois.n < R.minimoQuestoes || depois.acerto === null) return { situacao: 'sem-dados', antes, depois, motivo: `Só ${depois.n} questões do tópico depois da revisão (mínimo ${R.minimoQuestoes}): ainda não dá para dizer se ajudou.` }
  const ga = antes.n >= R.minimoQuestoes && antes.acerto !== null ? depois.acerto - antes.acerto : null
  if (depois.acerto >= meta) return { situacao: 'eficaz', antes, depois, motivo: `${pct(depois.acerto)} de acerto depois da revisão, na meta.` }
  if (ga !== null && ga >= 0.1) return { situacao: 'eficaz', antes, depois, motivo: `O acerto subiu de ${pct(antes.acerto!)} para ${pct(depois.acerto)}.` }
  if (depois.acerto < 0.55) return { situacao: 'ineficaz', antes, depois, motivo: `${pct(depois.acerto)} de acerto depois da revisão: abaixo de 55%, ela não fixou o assunto.` }
  return { situacao: 'parcial', antes, depois, motivo: `${pct(depois.acerto)} de acerto depois da revisão: melhor, mas ainda abaixo da meta.` }
}

/**
 * Que tipo de revisão fazer agora. Sem desempenho (menos de 5 questões depois do estudo): a primeira (1 dia) é de teoria e as seguintes
 * de recuperação ativa. Com desempenho: na meta ou acima → validação por questões inéditas; abaixo de 55% → teoria de novo;
 * no meio → recuperação ativa. Se a revisão anterior da cadeia foi ineficaz, volta para teoria.
 */
export function tipoDaRevisao(e: EstadoApp, r: RevisaoAgendada, hoje: string): { tipo: TipoRevisao; porque: string } {
  const anterior = (e.agendadas ?? [])
    .filter((x) => mesmaCadeia(x, r) && x.status === 'feita' && x.intervalo < r.intervalo)
    .sort((a, b) => b.intervalo - a.intervalo)[0]
  const ef = anterior ? eficaciaDaRevisao(e, anterior, hoje) : null
  if (ef?.situacao === 'ineficaz') return { tipo: 'teoria', porque: `A revisão anterior não fixou o assunto (${ef.motivo}) Volta para a teoria.` }
  const d = acertoDoTopico(e, r, r.estudadoEm, hoje)
  if (d.n < REGRAS_ADAPTATIVAS.minimoQuestoes || d.acerto === null)
    return r.intervalo <= 1 ? { tipo: 'teoria', porque: 'Primeira revisão, ainda sem questões do tópico: releitura curta.' } : { tipo: 'ativa', porque: 'Ainda sem questões do tópico para medir: recuperação ativa, sem olhar o material.' }
  if (d.acerto >= e.parametros.metaAcerto) return { tipo: 'validacao', porque: `${pct(d.acerto)} em ${d.n} questões depois do estudo: vale validar com questões inéditas.` }
  if (d.acerto < 0.55) return { tipo: 'teoria', porque: `${pct(d.acerto)} em ${d.n} questões depois do estudo: o assunto precisa de teoria.` }
  return { tipo: 'ativa', porque: `${pct(d.acerto)} em ${d.n} questões depois do estudo: recuperação ativa para fixar.` }
}

// ---------------------------------------------------------------- limite de tempo das revisões do dia

export interface RevisoesDoDia {
  /** Revisões que cabem no tempo de revisão de hoje, as mais urgentes primeiro. */
  cabem: RevisaoAgendada[]
  /** As que passam do limite: continuam pendentes e entram nos próximos dias. */
  ficam: RevisaoAgendada[]
  /** Tempo reservado à revisão hoje e o que as que cabem somam (min). */
  limite: number
  usado: number
}

const PESO_TIPO: Record<TipoRevisao, number> = { teoria: 0, ativa: 1, validacao: 2 }

/**
 * As revisões marcadas (hoje e atrasadas) não podem comer o dia: cabem no tempo que o balanceamento reserva à revisão
 * (percentual de revisão do plano, ou o da reta final) sobre as horas de hoje, com pelo menos uma. A ordem é a urgência:
 * tipo (teoria, de retenção baixa, antes), incidência alta e a data mais antiga.
 */
export function revisoesDoDia(e: EstadoApp, hoje: string): RevisoesDoDia {
  const vencidas = (e.agendadas ?? []).filter((r) => r.status === 'pendente' && r.data <= hoje)
  const horas = horasDoDiaReal(e, hoje, hoje)
  const reta = retaFinalDe(e, hoje)
  const parte = reta ? reta.pctRevisao : e.parametros.pctRevisao
  const porRevisao = Math.max(5, e.parametros.minPorRevisao || 30)
  const limite = Math.max(porRevisao, Math.round(horas * 60 * parte))
  const incid = (r: RevisaoAgendada) => {
    const i = e.errosTec?.topicos.find((x) => x.materiaId === r.materiaId && sem(x.topico) === sem(r.topico))?.incidencia
    return i === 'Alta' || i === 'Altíssima' ? 0 : 1
  }
  const ordenadas = vencidas
    .map((r) => ({ r, t: PESO_TIPO[tipoDaRevisao(e, r, hoje).tipo] }))
    .sort((a, b) => a.t - b.t || incid(a.r) - incid(b.r) || a.r.data.localeCompare(b.r.data))
    .map((x) => x.r)
  const cabem: RevisaoAgendada[] = []
  const ficam: RevisaoAgendada[] = []
  let usado = 0
  for (const r of ordenadas) {
    if (usado + porRevisao <= limite || cabem.length === 0) {
      cabem.push(r)
      usado += porRevisao
    } else ficam.push(r)
  }
  return { cabem, ficam, limite, usado }
}
