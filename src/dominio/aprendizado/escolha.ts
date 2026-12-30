import { somarDias } from '../evolucao'
import type { EstadoApp } from '../tipos'
import { cabeNoContexto, recursosDoContexto, type ContextoExecucao, type Recurso } from './metodos'
import { adequacaoDaPessoa, estadoDoMetodo, metodoPorId, pesoDePreferencia, podeRecomendarSozinho, type PerfilAprendizagem } from './perfil'
import { CRITERIOS_EFICACIA, capturaPlausivel, capturaSuavizada, fracaoDaDistancia, ganhoProvavelDe, retornoEsperadoPorHora, type Criterios } from './eficacia'
import { VERSAO_DA_REGRA } from './intervencoes'
import { PROTOCOLOS_BASE, custoDoProtocoloMin, dimensionar, sessaoDoProtocolo, type EtapaDimensionada, type PassoDaSessao } from './protocolos'
import type { CandidatoConsiderado, Intervencao, Protocolo, RegistroDaRecomendacao, SinalDoProblema } from './tipos'

/**
 * Escolha do protocolo e replanejamento (etapa 3). Determinístico, sem IA, evolui o fluxo de recuperação que já existe:
 * quem escolhe O ASSUNTO continua sendo o motor atual (ganho de pontos, cobertura, prazo); aqui só se escolhe COMO estudar
 * dentro do assunto. A taxa de captura global é igual para todos os protocolos, então sozinha nunca reordena nada.
 */

export const MAX_FALHAS_ANTES_DE_PAUSAR = 2
/** Dias em que um protocolo com tentativas sem melhora fica de fora antes de poder ser tentado de novo. */
export const COOLDOWN_DIAS = 30
/** Distância mínima da prova (dias) para experimentar métodos novos. */
export const DIAS_MINIMOS_PARA_EXPERIMENTAR = 21

/** Do id de intervenção da causa (tags do caderno de erros) para o sinal do problema. Sem causa: desconhecida, nunca suposta. */
export function sinalDaIntervencao(intervencaoId: string | null | undefined): SinalDoProblema {
  switch (intervencaoId) {
    case 'teoria': return 'nao-dominado'
    case 'esquecimento': return 'esquecimento'
    case 'interpretacao': return 'interpretacao'
    case 'desatencao': return 'desatencao'
    case 'confusao': return 'confusao'
    case 'calculo': return 'calculo'
    case 'pratica': return 'aplicacao'
    case 'chute': return 'chute'
    case 'tempo': return 'tempo'
    default: return 'desconhecida'
  }
}

export interface EntradaDeEscolha {
  perfil: PerfilAprendizagem
  estado: Pick<EstadoApp, 'intervencoes' | 'parametros' | 'materias' | 'log' | 'editalItens' | 'equivalencias' | 'resultadosRecuperacao'>
  materiaId: string
  n: number
  sinal: SinalDoProblema
  /** A causa veio de marcação (confirmada) ou é só hipótese? Muda a confiança, nunca o diagnóstico. */
  causa: 'confirmada' | 'hipotese' | 'desconhecida'
  hoje: string
  /** Minutos disponíveis agora. null = sem limite informado. */
  tempo: number | null
  contexto: ContextoExecucao
  recursos?: Recurso[]
  /** Ganho potencial do assunto em pontos de prova (do motor atual). Sem ele, o retorno em pontos fica indisponível. */
  potencial?: number
  proximaProva?: string
  /** Assunto crítico: nada de experimento. */
  critico?: boolean
  /** Protocolos extras (personalizados). */
  extras?: Protocolo[]
}

export interface CandidatoAvaliado {
  protocolo: Protocolo
  etapas: EtapaDimensionada[]
  minutos: number
  viavel: boolean
  motivo: string
  /** Métodos que a pessoa marcou "quero experimentar". */
  experimental: boolean
  pref: number
  adequacao: number
  /** Dados reais de tentativas válidas: base do retorno esperado. */
  evidencia: { validas: number; captura: number | null }
  retornoPorHora: number | null
  falhas: number
}

export interface Escolha {
  escolhido: CandidatoAvaliado | null
  alternativas: CandidatoAvaliado[]
  descartados: CandidatoAvaliado[]
  registro: RegistroDaRecomendacao
  /** Sessão de hoje com a continuidade já considerada. */
  sessao: PassoDaSessao[]
  /** Nenhum candidato válido: explica e oferece ajuste, nunca trava os estudos. */
  semCandidato?: string
  experimento: boolean
}

/** Hipóteses iniciais de adequação por matéria (heurísticas, nunca fixas): só desempatam entre candidatos já viáveis. */
export const HIPOTESES_DE_ADEQUACAO: { padrao: RegExp; metodos: string[]; texto: string }[] = [
  { padrao: /governan|gest[aã]o|legisla|administr|direito|[eé]tica/i, metodos: ['aud-', 'que-'], texto: 'Hipótese inicial: áudio e questões costumam servir a conteúdo de lei e gestão.' },
  { padrao: /rede|infraestrutura/i, metodos: ['vis-', 'que-'], texto: 'Hipótese inicial: diagramas e questões costumam servir a redes.' },
  { padrao: /banco de dados|programa|desenvolv|algoritm/i, metodos: ['pra-', 'teo-exemplos'], texto: 'Hipótese inicial: prática e exemplos costumam servir a banco de dados e programação.' },
  { padrao: /seguran/i, metodos: ['aud-', 'teo-exemplos', 'que-'], texto: 'Hipótese inicial: áudio, exemplos e questões costumam servir a segurança.' },
  { padrao: /portugu|l[oó]gic|racioc|matem/i, metodos: ['que-'], texto: 'Hipótese inicial: questões comentadas e exercícios costumam servir a português e lógica.' },
]

/** A hipótese de fábrica para o nome de uma matéria (ponto de partida, nunca regra). */
export const hipoteseDeFabrica = (nomeDaMateria: string) => HIPOTESES_DE_ADEQUACAO.find((x) => x.padrao.test(nomeDaMateria))

function adequacaoDaMateria(e: EntradaDeEscolha, proto: Protocolo): number {
  // O palpite da pessoa para a matéria vale no lugar da hipótese de fábrica (que é só um ponto de partida).
  const propria = adequacaoDaPessoa(e.perfil, e.materiaId)
  if (propria) {
    if (!propria.length) return 0
    const acerta = proto.etapas.filter((et) => { const f = metodoPorId(e.perfil, et.metodoId)?.familia; return !!f && propria.includes(f) }).length
    return acerta / Math.max(1, proto.etapas.length)
  }
  const nome = e.estado.materias.find((m) => m.id === e.materiaId)?.nome ?? ''
  const h = HIPOTESES_DE_ADEQUACAO.find((x) => x.padrao.test(nome))
  if (!h) return 0
  const acerta = proto.etapas.filter((et) => h.metodos.some((p) => et.metodoId.startsWith(p))).length
  return acerta / Math.max(1, proto.etapas.length)
}

const hashDeterministico = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return ((h >>> 0) % 10000) / 10000
}

const tentativasDoAssunto = (e: EntradaDeEscolha): Intervencao[] => (e.estado.intervencoes ?? []).filter((i) => i.materiaId === e.materiaId && i.n === e.n)

/** Capturas observadas em tentativas válidas de um protocolo, com o peso do escopo: mesmo assunto 1, mesma matéria 0,6, outras 0,3. */
function evidenciaDoProtocolo(e: EntradaDeEscolha, protocoloId: string, meta: number, paralelo: boolean): { validas: number; captura: number | null; amostra: { captura: number; peso: number }[] } {
  const amostra: { captura: number; peso: number }[] = []
  let validas = 0
  for (const i of e.estado.intervencoes ?? []) {
    if (i.protocoloExecutadoId !== protocoloId || i.paralelo !== paralelo || !i.resultado?.valida) continue
    validas++
    const f = fracaoDaDistancia(i.resultado.baseline ?? null, i.resultado.pos ?? null, i.meta ?? meta)
    if (f === null) continue
    const escopo = i.materiaId === e.materiaId ? (i.n === e.n ? 1 : 0.6) : 0.3
    amostra.push({ captura: f, peso: Math.max(1, (i.resultado.pos?.ineditas ?? 1) * escopo) })
  }
  return { validas, captura: amostra.length ? capturaSuavizada(amostra, 0.5) : null, amostra }
}

/**
 * Avalia todos os protocolos do sinal e escolhe um. Ordem (desempates documentados e determinísticos):
 *  1. com evidência real comparável (3 ou mais tentativas válidas): maior retorno esperado em pontos por hora;
 *  2. sem evidência: preferência da pessoa, depois a hipótese de adequação da matéria (subordinada ao perfil), depois menor custo, depois id.
 *     (Todos os candidatos já são adequados ao problema: só entram protocolos do sinal.)
 * Bloqueados, sem recurso, que não cabem no tempo e com tentativas repetidas sem melhora ficam de fora, com o motivo.
 */
export function escolherProtocolo(e: EntradaDeEscolha, c: Criterios = CRITERIOS_EFICACIA): Escolha {
  const { perfil } = e
  const alvo = { materiaId: e.materiaId, n: e.n }
  const meta = e.estado.parametros.metaAcerto
  const paralelo = e.contexto === 'caminhada' || e.contexto === 'academia' || e.contexto === 'tarefas' || e.contexto === 'passageiro'
  const todos = [...PROTOCOLOS_BASE, ...(e.extras ?? [])].filter((p) => !p.arquivado && p.sinais.includes(e.sinal))
  const historico = tentativasDoAssunto(e)
  const recursos = e.recursos ?? recursosDoContexto(e.contexto)
  const avaliados: CandidatoAvaliado[] = todos.map((protocolo) => {
    const etapas = dimensionar(protocolo, e.estado.parametros, perfil)
    const minutos = custoDoProtocoloMin(etapas)
    const metodos = protocolo.etapas.map((et) => metodoPorId(perfil, et.metodoId))
    let motivo = ''
    let experimental = false
    for (const [i, et] of protocolo.etapas.entries()) {
      const m = metodos[i]
      if (!m || m.arquivado) { motivo = `usa um método que não está no catálogo ativo (${et.metodoId})`; break }
      const estado = estadoDoMetodo(perfil, m.id, alvo)
      if (!podeRecomendarSozinho(perfil, m.id, alvo)) {
        motivo = estado.estado === 'experimentar' ? `${m.nome} está como "quero experimentar", mas a experimentação está desligada` : `${m.nome} está ${estado.estado === 'bloqueado' ? 'bloqueado no seu perfil' : 'indisponível por enquanto'}`
        break
      }
      if (estado.estado === 'experimentar') experimental = true
      // Só a primeira etapa precisa caber agora; as seguintes que não cabem (ex.: questões durante uma caminhada) ficam para um momento seguro.
      if (i === 0 && !cabeNoContexto(m, e.contexto, recursos)) { motivo = `${m.nome} não cabe no contexto atual (precisa de ${m.recursos.join(', ') || 'nada'})`; break }
    }
    const pesos = metodos.map((m) => (m ? pesoDePreferencia(estadoDoMetodo(perfil, m.id, alvo).estado) : 0))
    const pref = pesos.reduce((s, x) => s + x, 0) / Math.max(1, pesos.length)
    // Janela de tempo: só descarta se nem a primeira etapa cabe (o resto vira outra sessão, com a continuidade guardada).
    if (!motivo && e.tempo !== null && etapas[0] && (metodoPorId(perfil, etapas[0].metodoId)?.minMin ?? 1) > e.tempo) motivo = `não cabe em ${e.tempo} min (a primeira etapa pede ao menos ${metodoPorId(perfil, etapas[0].metodoId)?.minMin} min)`
    const proprias = historico.filter((i) => i.protocoloExecutadoId === protocolo.id)
    const falhas = proprias.filter((i) => i.resultado?.valida && (i.resultado.estado === 'sem-melhora' || i.resultado.estado === 'piorou')).length
    const ultimaFalha = proprias.filter((i) => i.resultado?.valida && (i.resultado.estado === 'sem-melhora' || i.resultado.estado === 'piorou')).map((i) => i.fim ?? i.inicio).sort().at(-1)
    if (!motivo && falhas >= MAX_FALHAS_ANTES_DE_PAUSAR && ultimaFalha && e.hoje < somarDias(ultimaFalha, COOLDOWN_DIAS)) motivo = `${falhas} tentativas sem melhora neste assunto; só volta depois de ${COOLDOWN_DIAS} dias da última (ou com nova justificativa)`
    const ev = evidenciaDoProtocolo(e, protocolo.id, meta, paralelo)
    const tem = ev.validas >= c.minTentativas && ev.captura !== null
    const horas = minutos > 0 ? minutos / 60 : null
    const retorno = tem && e.potencial !== undefined ? retornoEsperadoPorHora(ganhoProvavelDe(e.potencial, ev.captura!), horas) : null
    return { protocolo, etapas, minutos, viavel: !motivo, motivo, experimental, pref, adequacao: adequacaoDaMateria(e, protocolo), evidencia: { validas: ev.validas, captura: tem ? ev.captura : null }, retornoPorHora: retorno, falhas }
  })
  const viaveis = avaliados.filter((x) => x.viavel)
  const comEvidencia = (x: CandidatoAvaliado) => x.evidencia.captura !== null
  const retornoOuCaptura = (x: CandidatoAvaliado) => (x.retornoPorHora !== null ? x.retornoPorHora : x.minutos > 0 ? capturaPlausivel(x.evidencia.captura ?? 0) / (x.minutos / 60) : 0)
  const ordenados = [...viaveis].sort(
    (a, b) =>
      // Tentado sem melhora vai para o fim (uma vez só: ainda é fallback; duas já foi descartado acima).
      a.falhas - b.falhas ||
      Number(comEvidencia(b)) - Number(comEvidencia(a)) ||
      (comEvidencia(a) && comEvidencia(b) ? retornoOuCaptura(b) - retornoOuCaptura(a) : 0) ||
      b.pref - a.pref ||
      b.adequacao - a.adequacao ||
      a.minutos - b.minutos ||
      a.protocolo.id.localeCompare(b.protocolo.id),
  )
  // Experimentação: opt-in, pequena parcela, fora de assunto crítico e longe da prova; o sorteio é determinístico (reproduzível).
  const diasParaProva = e.proximaProva ? Math.round((Date.parse(e.proximaProva) - Date.parse(e.hoje)) / 86_400_000) : Infinity
  const podeExperimentar = perfil.experimentacao.ativa && !e.critico && e.sinal !== 'dominado' && diasParaProva >= DIAS_MINIMOS_PARA_EXPERIMENTAR
  const experimentais = ordenados.filter((x) => x.experimental)
  const sorteio = hashDeterministico(`${e.materiaId}|${e.n}|${historico.length}|${e.hoje}`)
  const naoExperimentais = ordenados.filter((x) => !x.experimental)
  // Estagnação (várias tentativas sem melhora) é a hora de provar o diferente; fora dela, só na parcela reservada.
  const estagnado = e.sinal === 'estagnacao' || historico.filter((i) => i.resultado?.valida && (i.resultado.estado === 'sem-melhora' || i.resultado.estado === 'piorou')).length >= 2
  const experimento = podeExperimentar && experimentais.length > 0 && (estagnado || sorteio < perfil.experimentacao.parcela)
  const escolhido = experimento ? experimentais[0] : (naoExperimentais[0] ?? (podeExperimentar ? experimentais[0] : undefined) ?? null)

  const nenhum = !escolhido
  const jaTentou = historico.length > 0
  const candidatos: CandidatoConsiderado[] = avaliados.map((x) => ({ protocoloId: x.protocolo.id, descartado: !x.viavel || x !== escolhido, motivo: !x.viavel ? x.motivo : x === escolhido ? (experimento ? 'escolhido como experimento' : 'escolhido') : x.falhas ? `tentado antes sem melhora (${x.falhas}x)` : 'viável, mas outro protocolo ficou à frente' }))
  const dados: string[] = []
  if (e.causa === 'confirmada') dados.push('causa confirmada nas marcações de erros')
  else if (e.causa === 'hipotese') dados.push('causa é só hipótese: o plano começa por confirmar')
  else dados.push('causa desconhecida: sem diagnóstico, o app não supõe')
  if (jaTentou) dados.push(`${historico.length} tentativa(s) anterior(es) neste assunto`)
  if (escolhido && comEvidencia(escolhido)) dados.push(`${escolhido.evidencia.validas} tentativas válidas deste protocolo no seu histórico`)
  else dados.push('sem tentativas válidas suficientes deste protocolo: escolha por adequação, preferência e custo (provisória)')
  const registro: RegistroDaRecomendacao = {
    versaoDaRegra: VERSAO_DA_REGRA,
    candidatos,
    dados,
    ...(escolhido ? { custoHoras: escolhido.minutos / 60 } : {}),
    ...(escolhido && e.potencial !== undefined && escolhido.retornoPorHora !== null ? { valorPrevisto: escolhido.retornoPorHora } : {}),
    confianca: escolhido && comEvidencia(escolhido) ? (escolhido.evidencia.validas >= c.minTentativas * 2 ? 'media' : 'baixa') : 'provisoria',
  }
  const semCandidato = nenhum
    ? avaliados.length === 0
      ? 'Não há protocolo no catálogo para este tipo de problema. Faça questões do assunto e marque a causa dos erros.'
      : `Nenhum método disponível agora: ${[...new Set(avaliados.map((x) => x.motivo).filter(Boolean))].slice(0, 3).join('; ')}. Ajuste o perfil, o contexto ou o tempo, ou faça um diagnóstico curto.`
    : undefined
  return {
    escolhido: escolhido ?? null,
    alternativas: ordenados.filter((x) => x !== escolhido).slice(0, 4),
    descartados: avaliados.filter((x) => !x.viavel),
    registro,
    sessao: escolhido ? sessaoDoProtocolo(escolhido.etapas, perfil, e.tempo, 0, (id) => { const m = metodoPorId(perfil, id); return !!m && cabeNoContexto(m, e.contexto, recursos) }) : [],
    ...(semCandidato ? { semCandidato } : {}),
    experimento: !!escolhido && experimento,
  }
}

// ---------------------------------------------------------------- replanejamento

export type AcaoDeReplanejamento = 'iniciar' | 'consolidar' | 'continuar' | 'coletar-dados' | 'trocar' | 'reexaminar' | 'diagnosticar'

export interface Replanejamento {
  acao: AcaoDeReplanejamento
  motivo: string
  /** Quando a ação é trocar ou iniciar: a escolha já feita, sem repetir o que não funcionou. */
  escolha?: Escolha
  /** Protocolo que acabou de falhar e por que não volta já. */
  anterior?: { protocoloId: string | null; estado: string }
  /** Revisão de segurança já existente (3 dias) preservada: o app não a apaga ao replanejar. */
  preservaRevisao: boolean
}

/**
 * O que fazer depois da última tentativa do assunto, pelo fluxo da seção 7.4: meta atingida e confirmada consolida;
 * aumento parcial continua; amostra insuficiente coleta dados (separando falta de execução de falta de efeito); sem
 * melhora ou piora troca de método, sem repetir cegamente o que já foi tentado.
 */
export function replanejar(e: EntradaDeEscolha, c: Criterios = CRITERIOS_EFICACIA): Replanejamento {
  const hist = tentativasDoAssunto(e).sort((a, b) => a.inicio.localeCompare(b.inicio) || a.tentativa - b.tentativa)
  const ultima = hist.at(-1)
  const r = ultima?.resultado
  if (!ultima || !r) {
    const escolha = escolherProtocolo({ ...e, sinal: e.sinal === 'desconhecida' ? 'desconhecida' : e.sinal }, c)
    return { acao: e.sinal === 'desconhecida' ? 'diagnosticar' : 'iniciar', motivo: 'Ainda não há tentativa neste assunto.', escolha, preservaRevisao: true }
  }
  const anterior = { protocoloId: ultima.protocoloExecutadoId, estado: r.estado }
  switch (r.estado) {
    case 'meta-atingida':
      return { acao: 'consolidar', motivo: 'Meta atingida e mantida na retenção: consolidar com as revisões já agendadas (7 e 30 dias).', anterior, preservaRevisao: true }
    case 'pendente-retencao':
      return { acao: 'consolidar', motivo: 'Meta atingida, retenção ainda não medida: agendar a reavaliação e rever antes.', anterior, preservaRevisao: true }
    case 'melhorou':
      return { acao: 'continuar', motivo: `Melhora confiável (${r.deltaPp} pp) mas ainda abaixo da meta${r.sustentacao === 'baixa' ? ' e com a retenção caindo' : ''}: continuar ou ajustar a duração, sem abandonar cedo.`, anterior, preservaRevisao: true }
    case 'pendente':
    case 'inconclusivo':
    case 'abortado': {
      const planejado = ultima.protocoloExecutadoId ? PROTOCOLOS_BASE.find((p) => p.id === ultima.protocoloExecutadoId) : undefined
      const previsto = planejado ? custoDoProtocoloMin(dimensionar(planejado, e.estado.parametros, e.perfil)) : 0
      const executou = previsto > 0 ? ultima.minutos / previsto : 1
      const motivo = r.estado === 'abortado' ? 'Tentativa interrompida: não é fracasso do método. Retomar de onde parou.' : executou < 0.5 ? `Só ${Math.round(executou * 100)}% do protocolo foi executado: o problema é a execução, não o efeito. Retome antes de trocar.` : 'Faltam questões inéditas comparáveis para medir: coletar mais dados antes de decidir.'
      return { acao: 'coletar-dados', motivo, anterior, preservaRevisao: true }
    }
    case 'sem-melhora':
    case 'piorou': {
      const falhas = hist.filter((i) => i.resultado?.valida && (i.resultado.estado === 'sem-melhora' || i.resultado.estado === 'piorou')).length
      const sinal: SinalDoProblema = falhas >= 2 && e.sinal !== 'desconhecida' ? 'estagnacao' : e.sinal
      const escolha = escolherProtocolo({ ...e, sinal: sinal === 'estagnacao' ? e.sinal : sinal }, c)
      // Sem alternativa no mesmo sinal, a estagnação procura pré-requisitos.
      const alternativa = escolha.escolhido && escolha.escolhido.protocolo.id !== ultima.protocoloExecutadoId ? escolha : escolherProtocolo({ ...e, sinal: 'estagnacao' }, c)
      const final = alternativa.escolhido ? alternativa : escolha
      return {
        acao: r.estado === 'piorou' ? 'reexaminar' : 'trocar',
        motivo: r.estado === 'piorou' ? 'O acerto piorou: reexaminar pré-requisitos e dificuldade e oferecer uma ação diferente, sem insistir.' : `Sem melhora clara em avaliações comparáveis${falhas >= 2 ? ` (${falhas} tentativas)` : ''}: reformular a causa e trocar de método, registrando a tentativa.`,
        escolha: final,
        anterior,
        preservaRevisao: true,
      }
    }
  }
}

/** Ganho estimado em pontos de prova de uma tentativa concluída: potencial × fração da distância até a meta que ela fechou (limitada a 0..1). null sem os dois lados. */
export function ganhoEstimadoDaTentativa(i: Intervencao, potencial: number, meta: number): number | null {
  const f = fracaoDaDistancia(i.resultado?.baseline ?? null, i.resultado?.pos ?? null, i.meta ?? meta)
  return f === null ? null : ganhoProvavelDe(potencial, f)
}
