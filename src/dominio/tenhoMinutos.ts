import { MIN_DIAGNOSTICO, rotuloDeGanho, type PrioridadeMateria } from './dominioMateria'
import type { RetaFinal } from './retaFinal'
import { chavePlano, type PlanoRecuperacao } from './recuperacao'
import { assuntoSugerido, rotuloDoAssunto, type Assunto, type AssuntosDaMateria } from './dominioAssunto'
import { faixaDaParte, metaEmDestaque, ROTULO_META, type FaseDoGiro, type LinhaGiro } from './giro'
import type { RitmoMateria } from './ritmoMaterias'
import { textoParada } from './ritmoMaterias'
import type { ItemFila } from './sessoes'

/** Atalhos do "Tenho X min". */
export const TEMPOS_AGORA = [5, 10, 15, 20, 30, 45, 60] as const

/**
 * Monta uma sessão do tamanho do tempo que a pessoa tem agora, seguindo a fila do dia:
 * pega os itens na ordem e corta o último para caber. Blocos menores que 5 min ficam de fora.
 */
export function sessaoNoTempo(fila: ItemFila[], minutos: number): ItemFila[] {
  const out: ItemFila[] = []
  let resta = Math.max(0, Math.round(minutos))
  for (const x of fila) {
    if (resta < 5) break
    const m = Math.min(x.minutos, resta)
    if (m < 5) continue
    out.push(m === x.minutos ? x : { ...x, minutos: m })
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
  if (r?.parada) motivos.push(`Está ${textoParada(r)}: voltar a ela evita esquecer o que já estudou.`)
  else if (r?.atrasada) motivos.push(`Está ${r.atraso} min atrás do ritmo da semana.`)
  return motivos
}

/** A recomendação de uma matéria é provisória quando há poucas questões registradas. */
export const tenhoPouco = (p: PrioridadeMateria): boolean => p.dominio.provisorio

/** Frases do "Por que esta?" quando o assunto sugerido tem plano de recuperação. */
export function frasesDoPlano(p: PlanoRecuperacao): string[] {
  const out = [`Plano de recuperação (${p.prioridade === 'alta' ? 'prioridade alta' : p.prioridade === 'media' ? 'prioridade média' : 'prioridade baixa'}): ${p.causaTexto}`]
  out.push(`Atividade: ${p.atividades[0].titulo}. ${p.atividades[0].como}`)
  if (p.provisorio) out.push('Plano provisório: poucas questões ou poucos erros com causa marcada.')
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
    out.push(`Rende cerca de ${fmt(pr.porHora)} ponto por hora, ${pr.porHora >= media ? 'acima' : 'abaixo'} da média de ${fmt(media)} das matérias já praticadas.`)
  }
  return out
}

// ---------------------------------------------------------------- tempo livre personalizado

/** Menor passada que vale abrir: abaixo disso nenhuma atividade da fila compensa. */
export const MINIMO_SESSAO_MIN = 5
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
  if (tenho < MINIMO_SESSAO_MIN)
    return `Com ${tenho} min não cabe uma sessão útil: a menor atividade do app é de ${MINIMO_SESSAO_MIN} min. Volte quando tiver ${MINIMO_SESSAO_MIN} min ou mais.`
  if (!fila.length) return 'A fila de hoje está vazia: não há nada a encaixar neste tempo.'
  if (sessaoNoTempo(fila, tenho).length === 0) return `Nenhuma atividade de hoje cabe em ${tenho} min.`
  return null
}

// ---------------------------------------------------------------- objetivo e critério da sessão

export interface ObjetivoDaSessao {
  objetivo: string
  criterio: string
}

const pct = (v: number) => `${Math.round(v * 100)}%`

/**
 * O que a sessão busca e como saber se deu certo. Usa só dados do app: o assunto sugerido e o domínio dele,
 * a meta de acerto do plano e o mínimo de questões para diagnosticar. Sem estimativa de quantas questões cabem.
 */
export function objetivoDaSessao(x: ItemFila, meta: number, assunto?: Assunto | null): ObjetivoDaSessao {
  if (x.frente === 'erros')
    return {
      objetivo: `Refazer ${x.minutos} min de questões que você errou, olhando o comentário de cada uma.`,
      criterio: 'Acertar na nova tentativa o que errou antes. O que errar de novo continua no caderno de erros.',
    }
  if (x.frente === 'revisao') {
    const quem = x.topico || x.detalhe
    return {
      objetivo: `Rever ${quem} e fixar o que está sendo esquecido.`,
      criterio: `Fechar a sessão acertando ${pct(meta)} ou mais nas questões do tópico; abaixo disso a revisão volta mais cedo.`,
    }
  }
  if (assunto && assunto.dominio.resolvidas < MIN_DIAGNOSTICO)
    return {
      objetivo: `Descobrir seu nível em ${assunto.item}, ainda sem diagnóstico.`,
      criterio: `Registrar pelo menos ${MIN_DIAGNOSTICO} questões inéditas do assunto: com elas o app calcula o domínio (ainda provisório).`,
    }
  if (assunto) {
    const d = assunto.dominio
    return {
      objetivo: `Subir o acerto em ${assunto.item}, hoje em ${pct(d.estimado)} (estimado), rumo a ${pct(meta)}.`,
      criterio: `Acertar ${pct(meta)} ou mais nas questões inéditas da sessão. Abaixo disso o assunto segue na fila.`,
    }
  }
  return {
    objetivo: `Resolver questões inéditas de ${x.titulo} por ${x.minutos} min.`,
    criterio: `Acerto de ${pct(meta)} ou mais nas questões da sessão, registrado no fim.`,
  }
}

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
