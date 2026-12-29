import type { EstadoApp } from './tipos'
import { tempoPorQuestao } from './indicadores'
import { MIN_DIAGNOSTICO, rotuloDeGanho, type PrioridadeMateria } from './dominioMateria'
import type { RetaFinal } from './retaFinal'
import { chavePlano, type PlanoRecuperacao } from './recuperacao'
import { assuntoSugerido, rotuloDoAssunto, type Assunto, type AssuntosDaMateria } from './dominioAssunto'
import { faixaDaParte, metaEmDestaque, ROTULO_META, type FaseDoGiro, type LinhaGiro } from './giro'
import type { RitmoMateria } from './ritmoMaterias'
import { ganhoProvavel } from './ganhoProvavel'
import { textoParada } from './ritmoMaterias'
import { cortarItem, type ItemFila } from './sessoes'

/** Atalhos do "Tenho X min". */
export const TEMPOS_AGORA = [5, 10, 15, 20, 30, 45, 60] as const

/** Primeira atividade pode ter qualquer tamanho a partir de 1 min; as seguintes só entram com 5 min ou mais, para não picotar o tempo. */
const MINIMO_ENCAIXE_MIN = 5

/**
 * Monta uma sessão do tamanho do tempo que a pessoa tem agora, seguindo a fila do dia: pega os itens na ordem e
 * corta o último para caber. Ao cortar, o texto do item é refeito (raiz e ramos acompanham o tempo): nada fica
 * com a instrução do tempo original. Nenhuma atividade passa do tempo informado.
 */
export function sessaoNoTempo(fila: ItemFila[], minutos: number): ItemFila[] {
  const out: ItemFila[] = []
  let resta = Math.max(0, Math.round(minutos))
  for (const x of fila) {
    if (resta < (out.length ? MINIMO_ENCAIXE_MIN : MINIMO_SESSAO_MIN)) break
    const m = Math.min(x.minutos, resta)
    if (m < (out.length ? MINIMO_ENCAIXE_MIN : MINIMO_SESSAO_MIN)) continue
    out.push(cortarItem(x, m))
    resta -= m
  }
  return out
}

/** Minutos da sessão montada (pode ser menos que o tempo, se a fila do dia acabar antes). */
export const totalDaSessao = (itens: ItemFila[]) => itens.reduce((s, x) => s + x.minutos, 0)

/**
 * Por que o Próximo escolheu este item: os motivos, em frases curtas, na ordem do que mais pesou.
 */
export function porQueDoItem(x: ItemFila, linhas: LinhaGiro[], fase: FaseDoGiro, ritmos: RitmoMateria[] = [], prioridades?: Map<string, PrioridadeMateria>, assuntos?: Map<string, AssuntosDaMateria>, planos?: Map<string, PlanoRecuperacao>, reta?: RetaFinal | null): string[] {
  const motivos: string[] = []
  if (x.frente === 'erros') {
    if (reta) motivos.push(`Reta final: o caderno de erros leva ${Math.round(reta.pctErros * 100)}% do dia hoje (${reta.motivoErros}).`)
    motivos.push('É a parte de hoje do caderno de erros, dividida pelos dias da semana para não acumular no fim.')
    motivos.push('Refazer o que você errou é o jeito mais rápido de não errar de novo na prova.')
    return motivos
  }
  if (x.frente === 'revisao') {
    if (reta) motivos.push(`Reta final: a revisão leva ${Math.round(reta.pctRevisao * 100)}% do dia hoje (${reta.motivoRevisao}).`)
    if (/revisão de \d+ dias?/.test(x.detalhe))
      motivos.push(
        /atrasada/.test(x.detalhe)
          ? 'É uma revisão marcada que ficou para trás: quanto antes, menos você esquece.'
          : 'É uma revisão marcada para hoje, no intervalo que ajuda a fixar o que você estudou.',
      )
    else motivos.push(/recorrente/.test(x.detalhe) ? 'O tópico é erro recorrente e está na fila de teoria.' : 'O tópico está na fila de teoria porque o acerto nele ainda está abaixo de 70%.')
    motivos.push('A revisão entra entre as matérias para não ficar escondida no fim do dia.')
    return motivos
  }
  const l = linhas.find((y) => y.materia.id === x.materiaId)
  if (!l) return motivos
  const r = ritmos.find((y) => y.materiaId === x.materiaId)
  const pr = prioridades?.get(x.materiaId ?? '')
  if (reta) motivos.push(...frasesDaReta(reta, x.materiaId ?? '', prioridades))
  if (pr) motivos.push(...rotuloDeGanho(pr))
  const parte = x.frente === 'cauda' || x.frente === 'nucleo' ? x.frente : undefined
  const sugerido = parte ? assuntoSugerido(assuntos?.get(x.materiaId ?? ''), l.materia.temCauda ? parte : undefined) : null
  if (sugerido) motivos.push(...rotuloDoAssunto(sugerido))
  const plano = sugerido ? planos?.get(chavePlano(sugerido.materiaId, sugerido.n)) : undefined
  if (plano) motivos.push(...frasesDoPlano(plano))
  const f = faixaDaParte(l, l.materia.temCauda ? parte : undefined)
  const alvo = metaEmDestaque(f.feito, f)
  const falta = Math.max(0, f[alvo] - f.feito)
  const quem = l.materia.temCauda && parte ? `${parte === 'nucleo' ? 'a raiz' : 'os ramos'} de ${l.materia.nome}` : l.materia.nome
  if (fase === 'minimo') {
    motivos.push(
      falta > 0
        ? `Faltam ${falta} min para ${quem} chegar ao ${ROTULO_META[alvo]} da semana, e é a próxima na ordem do ciclo.`
        : `É a próxima na ordem do ciclo.`,
    )
  } else {
    motivos.push(`Todas as matérias já bateram o mínimo. Agora o ciclo vai rumo ao ${fase === 'ideal' ? 'ideal' : 'máximo'}, e as mais difíceis vêm primeiro.`)
    if (falta > 0) motivos.push(`Faltam ${falta} min para ${quem} chegar ao ${ROTULO_META[alvo]}.`)
  }
  if (l.nivel === 'Dificuldade') motivos.push('Ela está como Dificuldade (acerto abaixo de 70%), então ganha mais tempo no ciclo.')
  else if (l.nivel === 'Lei seca') motivos.push('É lei seca: rende mais em passadas frequentes.')
  if (r?.parada)
    motivos.push(
      r.dias === null
        ? 'Ainda não há estudo registrado nesta matéria: o primeiro contato é o diagnóstico do que você já domina.'
        : `Está ${textoParada(r)}: voltar a ela evita esquecer o que já estudou.`,
    )
  else if (r?.atrasada) motivos.push(`Está ${r.atraso} min atrás do ritmo da semana.`)
  return motivos
}

/**
 * Resumo do "Por que estudar isso agora?": no máximo 4 frases curtas, sem termos técnicos.
 * Os números detalhados continuam em porQueDoItem (o cálculo não muda).
 */
export function resumoDoPorQue(x: ItemFila, linhas: LinhaGiro[], fase: FaseDoGiro, ritmos: RitmoMateria[] = [], prioridades?: Map<string, PrioridadeMateria>, assuntos?: Map<string, AssuntosDaMateria>, planos?: Map<string, PlanoRecuperacao>, reta?: RetaFinal | null): string[] {
  if (x.frente === 'erros') return ['É a parte de hoje do caderno de erros.', 'Refazer o que você errou é o jeito mais rápido de não errar de novo na prova.']
  if (x.frente === 'revisao')
    return [/atrasada/.test(x.detalhe) ? 'Esta revisão ficou para trás: quanto antes, menos você esquece.' : 'É a hora certa de revisar para fixar o que você estudou.']
  const l = linhas.find((y) => y.materia.id === x.materiaId)
  if (!l) return []
  const id = x.materiaId ?? ''
  const out: string[] = []
  const pr = prioridades?.get(id)
  if (reta) out.push(`Faltam ${reta.dias} ${reta.dias === 1 ? 'dia' : 'dias'} para a prova.`)
  if (reta?.emRisco[id]) out.push('Esta matéria está abaixo da nota mínima, então vem na frente.')
  const parte = x.frente === 'cauda' || x.frente === 'nucleo' ? x.frente : undefined
  const sugerido = parte ? assuntoSugerido(assuntos?.get(id), l.materia.temCauda ? parte : undefined) : null
  const rende = (() => {
    if (!pr || pr.foraDaProva || pr.ganho <= 0.0005) return false
    const prat = [...(prioridades?.values() ?? [])].filter((p) => !p.foraDaProva && p.dominio.resolvidas >= MIN_DIAGNOSTICO)
    return prat.length > 0 && pr.porHora >= prat.reduce((s, p) => s + p.porHora, 0) / prat.length
  })()
  if (rende) out.push('É das que mais rendem pontos agora.')
  const d = sugerido?.dominio ?? pr?.dominio
  if (d && d.resolvidas > 0) out.push(`${sugerido ? `Em ${sugerido.item}` : 'Aqui'} você acerta ${Math.round((d.observado ?? d.estimado) * 100)}%.`)
  else if (sugerido) out.push(`Ainda não há questões em ${sugerido.item}: vale um diagnóstico.`)
  if (sugerido && planos?.get(chavePlano(sugerido.materiaId, sugerido.n))) out.push('Este assunto tem um plano de recuperação.')
  const r = ritmos.find((y) => y.materiaId === x.materiaId)
  if (r?.parada) out.push(r.dias === null ? 'Você ainda não estudou esta matéria.' : `Está ${textoParada(r)}.`)
  else if (out.length < 3) out.push(fase === 'minimo' ? 'É a próxima na ordem do ciclo.' : 'Todas as matérias já bateram o mínimo da semana.')
  return out.slice(0, 4)
}

/**
 * Cálculo em poucas linhas (o que abre em "Ver o cálculo"): ganho por hora e ganho provável, em números redondos.
 * O texto completo continua em porQueDoItem; a conta não muda.
 */
export function calculoResumido(x: ItemFila, linhas: LinhaGiro[], prioridades?: Map<string, PrioridadeMateria>, assuntos?: Map<string, AssuntosDaMateria>): string[] {
  if (x.frente === 'erros' || x.frente === 'revisao') return []
  const l = linhas.find((y) => y.materia.id === x.materiaId)
  const id = x.materiaId ?? ''
  const pr = prioridades?.get(id)
  if (!l || !pr || pr.foraDaProva) return []
  const parte = x.frente === 'cauda' || x.frente === 'nucleo' ? x.frente : undefined
  const a = parte ? assuntoSugerido(assuntos?.get(id), l.materia.temCauda ? parte : undefined) : null
  const base = a && a.ganho > 0.0005 ? { ganho: a.ganho, porHora: a.porHora, horas: a.horasAteReavaliar, captura: a.captura, de: 'do assunto' } : { ganho: pr.ganho, porHora: pr.porHora, horas: pr.horas, captura: pr.captura, de: 'da matéria' }
  if (base.ganho <= 0.0005) return ['Já está na meta de acerto: pouco a ganhar aqui.']
  const n = (v: number, c = 2) => v.toFixed(c).replace('.', ',')
  const g = ganhoProvavel(base.ganho, base.captura)
  return [
    `Chegar à meta vale cerca de ${n(base.ganho)} ponto na nota, em ${n(base.horas, 1)} h: ${n(base.porHora)} ponto por hora ${base.de}.`,
    `O ganho provável é menor: cerca de ${n(g.valor)} ponto${base.captura.origem === 'observada' ? '' : ' (taxa ainda provisória)'}.`,
    'É estimativa, não garantia.',
  ]
}

/** A recomendação de uma matéria é provisória quando há poucas questões registradas. */
export const tenhoPouco = (p: PrioridadeMateria): boolean => p.dominio.provisorio

/** Frases do "Por que esta?" quando o assunto sugerido tem plano de recuperação. */
export function frasesDoPlano(p: PlanoRecuperacao): string[] {
  const out = [`Plano de recuperação (${p.prioridade === 'alta' ? 'prioridade alta' : p.prioridade === 'media' ? 'prioridade média' : 'prioridade baixa'}): ${p.causaTexto}`]
  out.push(`Atividade: ${p.atividades[0].titulo}. ${p.atividades[0].como}`)
  const h = p.minutos / 60
  if (p.ganho > 0.0005 && h > 0)
    out.push(
      `Retorno do plano: ganho potencial de ${p.ganho.toFixed(2).replace('.', ',')} ponto (provável ${p.ganhoProvavel.valor.toFixed(2).replace('.', ',')}) para ${p.minutos} min de plano, já com a reavaliação, cerca de ${p.porHora.toFixed(p.porHora < 0.1 ? 3 : 2).replace('.', ',')} ponto por hora. Estimativa, não garantia.`,
    )
  if (p.provisorio) out.push('Plano provisório: poucas questões ou poucos erros com causa marcada.')
  out.push(...(p.aprendizagem ?? []))
  return out
}

/**
 * Frases da reta final no "Por que esta?": risco eliminatório e se conteúdo ainda pouco estudado vale a pena.
 * Não há regra absoluta: o retorno por hora da matéria é comparado com a média das já praticadas.
 */
export function frasesDaReta(reta: RetaFinal, materiaId: string, prioridades?: Map<string, PrioridadeMateria>): string[] {
  const out = [`Reta final: faltam ${reta.dias} ${reta.dias === 1 ? 'dia' : 'dias'} para a prova, então a ordem segue o retorno em pontos por hora.`]
  const bloco = reta.emRisco[materiaId]
  if (bloco) out.push(`O bloco ${bloco} está abaixo da nota mínima na Nota simulada (eliminatório), então esta matéria passa na frente.`)
  const pr = prioridades?.get(materiaId)
  if (!pr || pr.foraDaProva) return out
  const fmt = (v: number) => v.toFixed(2).replace('.', ',')
  const praticadas = [...(prioridades?.values() ?? [])].filter((p) => !p.foraDaProva && p.dominio.resolvidas >= MIN_DIAGNOSTICO)
  const media = praticadas.length ? praticadas.reduce((s, p) => s + p.porHora, 0) / praticadas.length : null
  if (pr.dominio.resolvidas < MIN_DIAGNOSTICO) {
    if (media === null) out.push('Conteúdo ainda sem diagnóstico e sem outra matéria praticada para comparar: o retorno é incerto.')
    else if (pr.porHora >= media)
      out.push(`Conteúdo novo (poucas questões), mas vale a pena: rende cerca de ${fmt(pr.porHora)} ponto por hora, acima da média de ${fmt(media)} das matérias já praticadas. Estimativa, não garantia.`)
    else
      out.push(`Conteúdo novo (poucas questões) que rende cerca de ${fmt(pr.porHora)} ponto por hora, abaixo da média de ${fmt(media)} das já praticadas: entra depois das outras, só vale se sobrar tempo.`)
  } else if (media !== null) {
    out.push(`Rende cerca de ${fmt(pr.porHora)} ponto por hora da matéria (pelas horas estimadas até reavaliar, não pelo tempo do ciclo), ${pr.porHora >= media ? 'acima' : 'abaixo'} da média de ${fmt(media)} das matérias já praticadas.`)
  }
  return out
}

// ---------------------------------------------------------------- tempo livre personalizado

/** Menor tempo que o app aceita: 1 min já vira uma atividade (uma questão, uma retomada). */
export const MINIMO_SESSAO_MIN = 1
/** Maior tempo digitado em "Outro tempo". */
export const MAXIMO_TEMPO_MIN = 600

/** Lê o "Outro tempo" digitado: inteiro entre 1 e 600 minutos, ou null se não for número válido. */
export function lerTempoDigitado(texto: string): number | null {
  const v = Number(texto.trim().replace(',', '.'))
  if (!Number.isFinite(v) || v < 1) return null
  return Math.min(MAXIMO_TEMPO_MIN, Math.round(v))
}

/**
 * Por que nenhuma atividade foi recomendada para o tempo informado (null = há sessão ou o motivo não é de tempo).
 * Nunca se recomenda uma atividade que não cabe: com menos de 5 min o app explica em vez de sugerir.
 */
export function motivoSemSessao(fila: ItemFila[], tenho: number | null): string | null {
  if (tenho === null) return null
  if (tenho < MINIMO_SESSAO_MIN) return `Informe pelo menos ${MINIMO_SESSAO_MIN} min.`
  if (!fila.length) return 'A fila de hoje está vazia: não há nada a encaixar neste tempo.'
  if (sessaoNoTempo(fila, tenho).length === 0) return `Nenhuma atividade de hoje cabe em ${tenho} min.`
  return null
}

// ---------------------------------------------------------------- objetivo e critério da sessão

export interface ObjetivoDaSessao {
  objetivo: string
  criterio: string
  /** Como o tempo se reparte (teoria, resolução, análise de erros) e quantas questões cabem; null em caderno de erros e revisão. */
  divisao: DivisaoDaSessao | null
}

export interface DivisaoDaSessao {
  teoria: number
  resolucao: number
  analise: number
  /** Questões que cabem na resolução, só com o seu tempo por questão medido (sessões × Log); null sem esse dado. Nunca inventado. */
  questoes: number | null
}

/** Partes de teoria e análise de erros numa sessão de questões inéditas. Resolução fica com o resto. */
export const MIN_AMOSTRA_TEMPO_QUESTAO = 20
export const PARTE_ANALISE = 0.25
export const PARTE_TEORIA_FRACO = 0.25
/** Abaixo disso a sessão é uma microjanela: sem teoria, só questões e uma olhada nos erros. */
export const MICROJANELA_MIN = 10

/**
 * Divisão do tempo de uma sessão de inéditas. Análise de erros = 25% (arredondada, 0 abaixo de 3 min); teoria = 25%
 * só quando o assunto está Crítico/Fraco e a sessão tem 10 min ou mais; resolução = o resto (sempre ao menos 1 min).
 * Quantas questões cabem = minutos de resolução × 60 ÷ segundos por questão REAIS do usuário; sem esse dado, null.
 */
export function dividirSessao(minutos: number, estadoDominio: string | null, segPorQuestao: number | null): DivisaoDaSessao {
  const min = Math.max(1, Math.round(minutos))
  const fraco = estadoDominio === 'Crítico' || estadoDominio === 'Fraco'
  const teoria = fraco && min >= MICROJANELA_MIN ? Math.round(min * PARTE_TEORIA_FRACO) : 0
  const analise = min >= 3 ? Math.round(min * PARTE_ANALISE) : 0
  const resolucao = Math.max(1, min - teoria - analise)
  const questoes = segPorQuestao && segPorQuestao > 0 ? Math.max(0, Math.floor((resolucao * 60) / segPorQuestao)) : null
  return { teoria, resolucao, analise, questoes }
}

/** Segundos por questão medidos nos últimos 60 dias, só com 20 questões ou mais comparáveis (o mesmo mínimo da tela Evolução) (sessão e Log no mesmo dia e matéria). */
export function segundosPorQuestaoReal(e: Pick<EstadoApp, 'log' | 'sessoes'>, hoje: string): number | null {
  const a = tempoPorQuestao(e, hoje, 60).comparacao.atual
  return a.valor !== null && a.n >= MIN_AMOSTRA_TEMPO_QUESTAO ? a.valor : null
}

const textoDivisao = (d: DivisaoDaSessao): string =>
  [d.teoria > 0 ? `${d.teoria} min de teoria` : null, `${d.resolucao} min resolvendo questões${d.questoes !== null ? ` (cerca de ${d.questoes}, pelo seu tempo por questão)` : ''}`, d.analise > 0 ? `${d.analise} min analisando os erros` : null]
    .filter(Boolean)
    .join(', ')

const pct = (v: number) => `${Math.round(v * 100)}%`

/**
 * O que a sessão busca e como saber se deu certo. Usa só dados do app: o assunto sugerido e o domínio dele,
 * a meta de acerto do plano e o mínimo de questões para diagnosticar. Sem estimativa de quantas questões cabem.
 */
export function objetivoDaSessao(x: ItemFila, meta: number, assunto?: Assunto | null, segPorQuestao: number | null = null): ObjetivoDaSessao {
  if (x.frente === 'erros')
    return {
      objetivo: `Refazer ${x.minutos} min de questões que você errou, olhando o comentário de cada uma.`,
      criterio: 'Acertar na nova tentativa o que errou antes. O que errar de novo continua no caderno de erros.',
      divisao: null,
    }
  if (x.frente === 'revisao') {
    const quem = x.topico || x.detalhe
    return {
      objetivo: `Rever ${quem} e fixar o que está sendo esquecido.`,
      criterio: `Fechar a sessão acertando ${pct(meta)} ou mais nas questões do tópico; abaixo disso a revisão volta mais cedo.`,
      divisao: null,
    }
  }
  const divisao = dividirSessao(x.minutos, assunto?.dominio.estado ?? null, segPorQuestao)
  const como = textoDivisao(divisao)
  const micro = x.minutos < MICROJANELA_MIN
  // Poucas questões não mudam o domínio: o critério da microjanela é fazer e registrar, não bater a meta.
  const poucas = divisao.questoes !== null ? divisao.questoes < 5 : micro
  const criterio = (cheio: string) => (poucas ? `Registrar o que fez no fim. Com tão poucas questões o acerto é só um sinal: o domínio muda a partir de ${MIN_DIAGNOSTICO} questões do assunto.` : cheio)
  if (assunto && assunto.dominio.resolvidas < MIN_DIAGNOSTICO)
    return {
      objetivo: `${micro ? `Em ${x.minutos} min, começar o diagnóstico de` : 'Descobrir seu nível em'} ${assunto.item}, ainda sem diagnóstico. Neste tempo: ${como}.`,
      criterio: `Registrar pelo menos ${MIN_DIAGNOSTICO} questões inéditas do assunto (somando sessões): com elas o app calcula o domínio (ainda provisório).`,
      divisao,
    }
  if (assunto) {
    const d = assunto.dominio
    return {
      objetivo: `Subir o acerto em ${assunto.item}, hoje em ${pct(d.estimado)} (estimado), rumo a ${pct(meta)}. Neste tempo: ${como}.`,
      criterio: criterio(`Acertar ${pct(meta)} ou mais nas questões inéditas da sessão. Abaixo disso o assunto segue na fila.`),
      divisao,
    }
  }
  return {
    objetivo: `Resolver questões inéditas de ${x.titulo} por ${x.minutos} min. Neste tempo: ${como}.`,
    criterio: criterio(`Acerto de ${pct(meta)} ou mais nas questões da sessão, registrado no fim.`),
    divisao,
  }
}

// ---------------------------------------------------------------- retomar o que foi interrompido

export interface Retomada {
  /** Minutos que a matéria já recebeu hoje (sessões registradas, inclusive as encerradas antes da hora). */
  feito: number
  /** Onde a pessoa parou na matéria ("Parei em"), se anotou. */
  parouEm: string | null
}

/**
 * Atividade interrompida = a matéria já tem sessão registrada hoje e ainda está na fila (o plano desconta o que foi
 * feito, então o que sobra é a continuação). Sem inventar estado novo: o tempo já feito está creditado no Ciclo e o
 * item só diz que é uma continuação. null quando não há nada feito hoje na matéria.
 */
export function retomadaDoItem(e: Pick<EstadoApp, 'sessoes' | 'pareiEm'>, x: ItemFila, hoje: string): Retomada | null {
  if ((x.frente !== 'nucleo' && x.frente !== 'cauda') || !x.materiaId) return null
  const feito = (e.sessoes ?? []).filter((s) => s.data === hoje && s.materiaId === x.materiaId && (s.frente === 'nucleo' || s.frente === 'cauda')).reduce((n, s) => n + s.minutos, 0)
  if (feito <= 0) return null
  const p = e.pareiEm?.[x.materiaId]
  return { feito, parouEm: p && p.texto.trim() ? p.texto : null }
}

export const textoDaRetomada = (r: Retomada): string => `Continuação: você já fez ${r.feito} min desta matéria hoje, e eles já contam no Ciclo.${r.parouEm ? ` Retome de: ${r.parouEm}.` : ''}`

// ---------------------------------------------------------------- outra opção

/**
 * Troca o item da frente da fila por outro: devolve a fila reordenada com o escolhido no topo.
 * A volta completa (trocas = tamanho da fila) devolve a sugestão original. O tempo registrado conta no Ciclo igual.
 */
export function comAlternativa(fila: ItemFila[], trocas: number): ItemFila[] {
  if (fila.length < 2 || trocas <= 0) return fila
  const i = trocas % fila.length
  return [fila[i], ...fila.filter((_, k) => k !== i)]
}

/** Em que a opção trocada difere da sugerida, com os números que existem. */
export function explicarAlternativa(original: ItemFila, escolhida: ItemFila, porHora?: Map<string, number>): string[] {
  const out: string[] = [`Em vez de ${original.titulo} (${original.minutos} min), a fila oferece ${escolhida.titulo} (${escolhida.minutos} min).`]
  const a = original.materiaId ? porHora?.get(original.materiaId) : undefined
  const b = escolhida.materiaId ? porHora?.get(escolhida.materiaId) : undefined
  const fmt = (v: number) => v.toFixed(2).replace('.', ',')
  const inedita = (x: ItemFila) => x.frente === 'nucleo' || x.frente === 'cauda'
  if (inedita(original) && inedita(escolhida) && a !== undefined && b !== undefined)
    out.push(
      b >= a
        ? `${escolhida.titulo} rende cerca de ${fmt(b)} ponto por hora, mais que os ${fmt(a)} de ${original.titulo} (estimativa).`
        : `${escolhida.titulo} rende cerca de ${fmt(b)} ponto por hora, menos que os ${fmt(a)} de ${original.titulo} (estimativa): a troca custa pontos, mas é válida.`,
    )
  else if (inedita(original) !== inedita(escolhida)) out.push(`Muda o tipo de estudo: de ${descricaoDoTipo(original)} para ${descricaoDoTipo(escolhida)}.`)
  out.push('O tempo estudado conta no Ciclo do mesmo jeito, e a sugerida volta quando você quiser.')
  return out
}

const descricaoDoTipo = (x: ItemFila) => (x.frente === 'erros' ? 'caderno de erros' : x.frente === 'revisao' ? 'revisão' : 'questões inéditas')
