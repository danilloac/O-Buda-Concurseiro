import { diasEntre } from './datas'
import { acertoDaMateria, type LinhaGiro } from './giro'
import { calcularNota, regrasDe, type IndisponivelNaProva } from './notaSimulada'
import { concursosVivos, estadoDoConcurso } from './quadroConcurso'
import { assuntosDoEstado, assuntosDoPlano } from './dominioAssunto'
import { custoDaIntervencao, retornoPorHora } from './custoIntervencao'
import { capturaDaIntervencao, fraseDoGanhoProvavel, type CapturaDaIntervencao } from './ganhoProvavel'
import { diasAteProva, fatorDePrioridade, pesosDe, temCriterioAtivo, type FatorPrioridade } from './prioridade'
import { aplicarSinais, juntarSinais, mediaSegPorQuestao, minutosDeQuestoesPorDia, PESO_RETENCAO_PADRAO, PESO_VELOCIDADE_PADRAO, retencaoDeLinhas, velocidadeDe, type PesosSinais, type SinaisDominio } from './sinaisDominio'
import type { EstadoApp, Materia, Parametros } from './tipos'

/**
 * Diagnóstico de domínio e prioridade por ganho de pontos.
 *
 * Tudo aqui é conta, sem IA: o mesmo estado dá sempre o mesmo resultado e cada número tem fonte.
 *
 * Domínio observado = acertos ÷ questões do Log (mais o histórico trazido de outro plano).
 * Domínio estimado  = observado puxado para 50% quando há poucas questões (prior de PRIOR_PESO
 *                     questões a 50%), contando em dobro as questões dos últimos RECENTE_DIAS dias.
 *                     Assim 100% em 2 questões vale bem menos que 90% em 100.
 * Confiança         = nº de questões: sem dados (0), baixa (< 10), média (< 30), alta (30+).
 * Prioridade        = ganho de nota se a matéria chegar à meta de acerto ÷ horas estimadas até reavaliar (ver custoIntervencao.ts).
 *                     O tempo ideal do ciclo é cota de agenda e NÃO entra no divisor.
 */

export const PRIOR_ACERTO = 0.5
export const PRIOR_PESO = 10
export const RECENTE_DIAS = 14
export const PESO_RECENTE = 2
export const MIN_DIAGNOSTICO = 5
export const QUESTOES_CONFIANCA_MEDIA = 10
export const QUESTOES_CONFIANCA_ALTA = 30
/** Limites do estado (domínio estimado). "Bom" começa na meta de acerto do plano. */
export const LIMITE_CRITICO = 0.45
export const LIMITE_FRACO = 0.6
export const LIMITE_DOMINADO = 0.85
/** Dominado e sem estudar há mais que isso vira "Em manutenção" (precisa só de revisão leve). */
export const DIAS_MANUTENCAO = 14
/** Esforço mínimo (min) usado na divisão, para a matéria quase sem tempo no ciclo não disparar o ranking. */
export const ESFORCO_MINIMO_MIN = 15

export type EstadoDominio = 'Não diagnosticado' | 'Crítico' | 'Fraco' | 'Em desenvolvimento' | 'Bom' | 'Dominado' | 'Em manutenção'
export type NivelConfianca = 'sem dados' | 'baixa' | 'média' | 'alta'

export interface Dominio {
  resolvidas: number
  acertos: number
  /** Acerto bruto; null sem questões. */
  observado: number | null
  /** Acerto estimado (puxado para 50% quando há poucas questões). */
  estimado: number
  confianca: NivelConfianca
  estado: EstadoDominio
  ultimo: string | null
  /** Poucas questões: qualquer recomendação baseada nisto é provisória. */
  provisorio: boolean
  /** O que entrou no domínio estimado além do acerto bruto (chutes, refeitas), para explicar. Vazio = nada. */
  ajustes: string[]
  /** Sinais de retenção e velocidade usados (ou só informativos) e o que faltou para usá-los. */
  sinais?: SinaisDominio
  /** Por que retenção ou velocidade não entraram (amostra curta, sem tempo registrado). */
  semDado: string[]
}

export const PESO_CHUTE_PADRAO = 0.5
export const PESO_REFEITA_PADRAO = 1
/** Quanto vale um acerto de chute e um acerto em questão refeita no domínio estimado (configurável em Ajustes). */
export function pesosDoDiagnostico(p: Pick<Parametros, 'pesosDiagnostico'>): { chute: number; refeita: number; retencao: number; velocidade: number } {
  const c = (v: number | undefined, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d)
  return {
    chute: c(p.pesosDiagnostico?.chute, PESO_CHUTE_PADRAO),
    refeita: c(p.pesosDiagnostico?.refeita, PESO_REFEITA_PADRAO),
    retencao: c(p.pesosDiagnostico?.retencao, PESO_RETENCAO_PADRAO),
    velocidade: c(p.pesosDiagnostico?.velocidade, PESO_VELOCIDADE_PADRAO),
  }
}

const nivelDaConfianca = (n: number): NivelConfianca =>
  n <= 0 ? 'sem dados' : n < QUESTOES_CONFIANCA_MEDIA ? 'baixa' : n < QUESTOES_CONFIANCA_ALTA ? 'média' : 'alta'

/** Contagem de questões de uma matéria ou de um assunto, a base do domínio. */
export interface ContagemQuestoes {
  resolvidas: number
  acertos: number
  /** Questões e acertos dos últimos RECENTE_DIAS dias (já contidos nos totais). */
  rec: number
  acRec: number
  ultimo: string | null
  /** Acertos que não valem inteiros no estimado (chute e refeita) e a parte deles dos últimos dias. Ausente = 0. */
  ajuste?: number
  ajusteRec?: number
  /** Acertos de chute e acertos em refeitas informados (só para explicar). */
  chutes?: number
  acRefeitas?: number
  /** Parte do ajuste que vem das refeitas (para explicar). */
  ajusteRefeitas?: number
  /** Retenção e velocidade medidas para esta matéria ou assunto, quando há amostra. */
  sinais?: SinaisDominio
}

/** Domínio a partir das contagens: a mesma conta para a matéria e para o assunto. */
export function dominioDeContagens(c: ContagemQuestoes, meta: number, hoje: string, pesosSinais: PesosSinais = { retencao: PESO_RETENCAO_PADRAO, velocidade: PESO_VELOCIDADE_PADRAO }): Dominio {
  const { resolvidas, acertos, ultimo } = c
  // Os últimos dias contam em dobro: o desempenho recente pesa mais que o de meses atrás.
  const r = resolvidas + (PESO_RECENTE - 1) * c.rec
  const a = acertos - (c.ajuste ?? 0) + (PESO_RECENTE - 1) * (c.acRec - (c.ajusteRec ?? 0))
  const { estimado, usados } = aplicarSinais((a + PRIOR_ACERTO * PRIOR_PESO) / (r + PRIOR_PESO), c.sinais, pesosSinais)
  const observado = resolvidas > 0 ? acertos / resolvidas : null
  let estado: EstadoDominio
  if (resolvidas < MIN_DIAGNOSTICO) estado = 'Não diagnosticado'
  else if (estimado < LIMITE_CRITICO) estado = 'Crítico'
  else if (estimado < LIMITE_FRACO) estado = 'Fraco'
  else if (estimado < meta) estado = 'Em desenvolvimento'
  else if (estimado < LIMITE_DOMINADO || resolvidas < QUESTOES_CONFIANCA_ALTA) estado = 'Bom'
  else estado = ultimo && diasEntre(ultimo, hoje) > DIAS_MANUTENCAO ? 'Em manutenção' : 'Dominado'
  return {
    resolvidas,
    acertos,
    observado,
    estimado,
    confianca: nivelDaConfianca(resolvidas),
    estado,
    ultimo,
    provisorio: resolvidas < QUESTOES_CONFIANCA_MEDIA,
    sinais: c.sinais,
    semDado: c.sinais?.semDado ?? [],
    ajustes: [
      ...usados,
      ...(c.chutes ? [`${c.chutes} ${c.chutes === 1 ? 'acerto foi chute' : 'acertos foram chute'} e ${c.chutes === 1 ? 'vale' : 'valem'} menos no domínio estimado.`] : []),
      ...((c.ajusteRefeitas ?? 0) > 0 ? [`${c.acRefeitas} acertos em questões refeitas valem menos no domínio estimado.`] : []),
    ],
  }
}

/** Soma uma linha do Log na contagem (ignora linhas sem questões). */
export function somarNaContagem(
  c: ContagemQuestoes,
  l: { data: string; resolvidas: number; acertos: number; chutes?: number; acertosRefeitas?: number },
  hoje: string,
  pesos: { chute: number; refeita: number } = { chute: PESO_CHUTE_PADRAO, refeita: PESO_REFEITA_PADRAO },
): void {
  if (l.resolvidas <= 0) return
  c.resolvidas += l.resolvidas
  c.acertos += l.acertos
  if (!c.ultimo || l.data > c.ultimo) c.ultimo = l.data
  // Um acerto que foi chute (ou acerto em refeita) vale menos que um acerto limpo; sem informar, vale inteiro.
  const chutes = Math.min(l.chutes ?? 0, l.acertos)
  const refeitas = Math.min(l.acertosRefeitas ?? 0, Math.max(0, l.acertos - chutes))
  const ajuste = chutes * (1 - pesos.chute) + refeitas * (1 - pesos.refeita)
  c.ajuste = (c.ajuste ?? 0) + ajuste
  c.chutes = (c.chutes ?? 0) + chutes
  c.acRefeitas = (c.acRefeitas ?? 0) + refeitas
  c.ajusteRefeitas = (c.ajusteRefeitas ?? 0) + refeitas * (1 - pesos.refeita)
  if (diasEntre(l.data, hoje) <= RECENTE_DIAS) {
    c.rec += l.resolvidas
    c.acRec += l.acertos
    c.ajusteRec = (c.ajusteRec ?? 0) + ajuste
  }
}

/** Domínio de uma matéria pelo Log (e pelo histórico de outro plano). */
export function dominioDaMateria(
  e: Pick<EstadoApp, 'log' | 'historicoBase' | 'parametros'> & Partial<Pick<EstadoApp, 'sessoes'>>,
  m: Materia,
  hoje: string,
): Dominio {
  const { resolvidas, acertos } = acertoDaMateria(m, e.log, e.historicoBase)
  const c: ContagemQuestoes = { resolvidas, acertos, rec: 0, acRec: 0, ultimo: null }
  const pesos = pesosDoDiagnostico(e.parametros)
  for (const l of e.log) {
    if (l.materiaId !== m.id || l.resolvidas <= 0) continue
    if (!c.ultimo || l.data > c.ultimo) c.ultimo = l.data
    const chutes = Math.min(l.chutes ?? 0, l.acertos)
    const refeitas = Math.min(l.acertosRefeitas ?? 0, Math.max(0, l.acertos - chutes))
    const ajuste = chutes * (1 - pesos.chute) + refeitas * (1 - pesos.refeita)
    c.ajuste = (c.ajuste ?? 0) + ajuste
    c.chutes = (c.chutes ?? 0) + chutes
    c.acRefeitas = (c.acRefeitas ?? 0) + refeitas
    c.ajusteRefeitas = (c.ajusteRefeitas ?? 0) + refeitas * (1 - pesos.refeita)
    if (diasEntre(l.data, hoje) <= RECENTE_DIAS) {
      c.rec += l.resolvidas
      c.acRec += l.acertos
      c.ajusteRec = (c.ajusteRec ?? 0) + ajuste
    }
  }
  const linhas = e.log.filter((l) => l.materiaId === m.id)
  const min = minutosDeQuestoesPorDia(e)
  let tm = 0
  let tq = 0
  const porDia = new Map<string, number>()
  for (const l of linhas) porDia.set(l.data, (porDia.get(l.data) ?? 0) + l.resolvidas)
  for (const [d, q] of porDia) {
    const t = min.get(`${d}|${m.id}`)
    if (t && t > 0) {
      tm += t
      tq += q
    }
  }
  c.sinais = juntarSinais(retencaoDeLinhas(linhas), velocidadeDe(tm, tq, mediaSegPorQuestao({ log: e.log, sessoes: e.sessoes ?? [] })))
  return dominioDeContagens(c, e.parametros.metaAcerto, hoje, pesos)
}

/** Questões de cada matéria na prova objetiva e quanto vale cada uma na nota final (Nota simulada). */
export function pesosNaProva(e: EstadoApp, hoje: string): Map<string, { questoes: number; valorQ: number; indisponivel: IndisponivelNaProva }> {
  const res = calcularNota(e, hoje)
  const fator = regrasDe(e).anulaErrada ? 2 : 1
  const out = new Map<string, { questoes: number; valorQ: number; indisponivel: IndisponivelNaProva }>()
  for (const b of res.blocos) for (const l of b.linhas) out.set(l.materia.id, { questoes: l.questoes, valorQ: b.valorQuestao * fator, indisponivel: l.indisponivel })
  return out
}

export interface PrioridadeMateria {
  materiaId: string
  dominio: Dominio
  /** Quanto a nota final (0 a 10) sobe se a matéria chegar à meta de acerto. */
  ganho: number
  /**
   * Horas estimadas até reavaliar a matéria: a soma, por assunto que ainda tem ganho, de uma sessão de teoria e das inéditas da
   * reavaliação (a mesma conta do assunto, para a matéria e o assunto serem comparáveis). Não depende do tempo do ciclo.
   */
  horas: number
  /** Tempo ideal da matéria no ciclo, em horas: só a cota da agenda. Informativo; NÃO entra no retorno por hora. */
  cotaDoCiclo: number
  /** Quantos assuntos ainda têm ganho e entram no custo (0 = sem edital, custo de um assunto só). */
  assuntosNoCusto: number
  /** Pontos de nota por hora até reavaliar (ganho ÷ horas). Estimativa, não garantia. */
  porHora: number
  /** Questões da matéria na prova (estimadas). */
  questoes: number
  /** A matéria não está na prova objetiva da Nota simulada: sem ganho calculado. */
  foraDaProva: boolean
  /**
   * Sem número de questões confiável (quadro em conflito com o total oficial, ou nem total nem previsão): o ganho em pontos e o retorno por hora NÃO existem
   * (ficam 0 e a tela diz por quê). O tempo da matéria ainda é distribuído pela agenda (exploração), nunca por pontos por hora.
   */
  retornoIndisponivel: boolean
  motivoIndisponivel?: 'conflito' | 'sem-total'
  /** Fração do ganho potencial que a intervenção costuma fechar (provisória ou calibrada). O ganho provável é ganho × central; não entra na ordem. */
  captura: CapturaDaIntervencao
  /** Ajuste dos critérios de prioridade de Ajustes (1 = nenhum). A ordem do dia usa porHora × fator. */
  fator: number
  criterios?: FatorPrioridade
}

/**
 * Prioridade de cada matéria do Ciclo: ganho estimado de nota por hora. Reaproveita o peso da
 * matéria da Nota simulada (questões na prova × valor de cada questão na nota final).
 *
 * Plano com dois ou mais concursos e quadro preenchido para algum: é a mesma regra dos assuntos (assuntosDoEstado). O ganho
 * da matéria é a soma do ganho dela em cada concurso vivo, com o quadro e as regras dele, × o peso (importância × urgência);
 * o esforço (horas) é contado uma vez. Concurso concluído não entra. Sem quadro preenchido, vale o quadro único do plano.
 */
export function prioridadesDasMaterias(e: EstadoApp, linhas: LinhaGiro[], hoje: string): Map<string, PrioridadeMateria> {
  const base = prioridadesDoPlano(e, linhas, hoje)
  const vivos = concursosVivos(e, hoje)
  if (!vivos) return base
  const por = vivos.filter((c) => c.peso > 0).map((c) => ({ peso: c.peso, mapa: prioridadesDoPlano(estadoDoConcurso(e, c.nome, hoje), linhas, hoje) }))
  const out = new Map<string, PrioridadeMateria>()
  // O esforço é contado uma vez, sobre os assuntos que rendem em algum concurso vivo (a mesma conta do assunto), não sobre o quadro
  // único do plano: ele pode nem ter número de questões quando os totais estão nos quadros dos concursos.
  const doEdital = assuntosDoEstado(e, hoje)
  for (const [id, p] of base) {
    const comGanho = (doEdital.get(id)?.assuntos ?? []).filter((a) => a.ganho > 0.0005)
    const horas = comGanho.length ? comGanho.reduce((s, a) => s + a.horasAteReavaliar, 0) : custoDaIntervencao(e.parametros, p.dominio.estado === 'Crítico').total
    let ganho = 0
    let q = 0
    let pesoQ = 0
    for (const c of por) {
      const x = c.mapa.get(id)
      if (!x || x.foraDaProva) continue
      ganho += x.ganho * c.peso
      q += x.questoes * c.peso
      pesoQ += c.peso
    }
    const relevantes = por.map((c) => c.mapa.get(id)).filter((x) => x && !x.foraDaProva)
    const semBase = relevantes.length > 0 && relevantes.every((x) => x!.retornoIndisponivel)
    out.set(id, { ...p, ganho, horas, assuntosNoCusto: comGanho.length, porHora: retornoPorHora(ganho, horas), questoes: pesoQ ? q / pesoQ : 0, foraDaProva: pesoQ === 0, retornoIndisponivel: semBase, motivoIndisponivel: semBase ? relevantes[0]!.motivoIndisponivel : undefined })
  }
  return out
}

function prioridadesDoPlano(e: EstadoApp, linhas: LinhaGiro[], hoje: string): Map<string, PrioridadeMateria> {
  const naProva = pesosNaProva(e, hoje)
  const meta = e.parametros.metaAcerto
  const out = new Map<string, PrioridadeMateria>()
  const pesos = pesosDe(e)
  const ativo = temCriterioAtivo(e)
  const diasProva = ativo ? diasAteProva(e, hoje) : null
  const doEdital = assuntosDoPlano(e, hoje)
  const captura = capturaDaIntervencao(e)
  for (const l of linhas) {
    const dominio = dominioDaMateria(e, l.materia, hoje)
    const criterios = ativo
      ? fatorDePrioridade(
          pesos,
          {
            dominio,
            recorrentes: e.errosTec?.materias.find((x) => x.materiaId === l.materia.id)?.recorrentes ?? 0,
            deficit: l.metas.ideal > 0 ? Math.max(0, 1 - l.minutos / l.metas.ideal) : null,
            importancia: 0.5,
          },
          hoje,
          diasProva,
        )
      : undefined
    const p = naProva.get(l.materia.id)
    const cotaDoCiclo = Math.max(ESFORCO_MINIMO_MIN, l.metas.ideal) / 60
    const semBase = !!p?.indisponivel
    const ganho = p && !semBase ? p.questoes * Math.max(0, meta - dominio.estimado) * p.valorQ : 0
    // Custo da intervenção completa: a soma dos assuntos que ainda rendem (a mesma conta do assunto). Sem edital, um assunto só.
    const comGanho = (doEdital.get(l.materia.id)?.assuntos ?? []).filter((a) => a.ganho > 0.0005)
    const horas = comGanho.length ? comGanho.reduce((s, a) => s + a.horasAteReavaliar, 0) : custoDaIntervencao(e.parametros, dominio.estado === 'Crítico').total
    out.set(l.materia.id, {
      materiaId: l.materia.id,
      dominio,
      ganho,
      horas,
      cotaDoCiclo,
      assuntosNoCusto: comGanho.length,
      porHora: retornoPorHora(ganho, horas),
      questoes: p?.questoes ?? 0,
      foraDaProva: !p,
      retornoIndisponivel: semBase,
      motivoIndisponivel: p?.indisponivel ?? undefined,
      captura,
      fator: criterios?.fator ?? 1,
      criterios,
    })
  }
  return out
}

/** Só os pontos por hora, para ordenar o dia (ver planoDoDia). */
export const pontosPorHora = (m: Map<string, PrioridadeMateria>): Map<string, number> =>
  new Map([...m].map(([id, p]) => [id, p.porHora * (p.fator ?? 1)]))

const pct = (v: number) => `${Math.round(v * 100)}%`
const pontos = (v: number) => v.toFixed(2).replace('.', ',')

/** Frases do "Por que esta?" sobre domínio e ganho de pontos, com a fonte dos números. */
export function rotuloDeGanho(p: PrioridadeMateria): string[] {
  const d = p.dominio
  const out: string[] = []
  if (p.retornoIndisponivel)
    out.push(
      p.motivoIndisponivel === 'conflito'
        ? 'Retorno em pontos indisponível: o quadro de questões não fecha com o total oficial do bloco. Corrija o quadro; o app não redistribui sozinho nem promete ganho enquanto os números se contradizem.'
        : 'Retorno em pontos indisponível: não há total de questões nem previsão pelas provas para esta matéria. O tempo dela vem da agenda do ciclo, não de pontos por hora.',
    )
  if (d.resolvidas === 0) out.push('Domínio não diagnosticado: ainda não há questões registradas nesta matéria.')
  else
    out.push(
      `Domínio ${d.estado.toLowerCase()}: ${pct(d.observado ?? 0)} de acerto em ${d.resolvidas} questões (estimado ${pct(d.estimado)}, confiança ${d.confianca}).`,
    )
  out.push(...d.ajustes)
  if (p.foraDaProva) out.push('Não entra na prova objetiva da Nota simulada, então o ganho de pontos não foi calculado.')
  else if (p.ganho > 0.0005)
    out.push(`Ganho potencial de ${pontos(p.ganho)} ponto na nota se a matéria inteira chegar à meta (${p.questoes.toFixed(1).replace('.', ',')} questões na prova), dividido pelas cerca de ${p.horas.toFixed(1).replace('.', ',')} h até reavaliar (${p.assuntosNoCusto > 1 ? `${p.assuntosNoCusto} assuntos com ganho, cada um com uma sessão de teoria e as inéditas da reavaliação` : 'uma sessão de teoria e as inéditas da reavaliação'}): cerca de ${pontos(p.porHora)} ponto por hora. O tempo ideal do ciclo (${p.cotaDoCiclo.toFixed(1).replace('.', ',')} h) é só a cota da agenda e não entra na conta. Estimativa provisória, não garantia.`)
  if (!p.foraDaProva && p.ganho > 0.0005) out.push(fraseDoGanhoProvavel(p.ganho, p.captura))
  if (!p.foraDaProva && p.ganho <= 0.0005) out.push('Já está na meta de acerto: o ganho de nota esperado aqui é pequeno.')
  if (d.provisorio) out.push('Recomendação provisória: poucas questões registradas, a estimativa pode mudar bastante com mais dados.')
  return out
}
