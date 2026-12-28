import { rotuloDeGanho, type PrioridadeMateria } from './dominioMateria'
import { chavePlano, type PlanoRecuperacao } from './recuperacao'
import { assuntoSugerido, rotuloDoAssunto, type AssuntosDaMateria } from './dominioAssunto'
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
export function porQueDoItem(x: ItemFila, linhas: LinhaGiro[], fase: FaseDoGiro, ritmos: RitmoMateria[] = [], prioridades?: Map<string, PrioridadeMateria>, assuntos?: Map<string, AssuntosDaMateria>, planos?: Map<string, PlanoRecuperacao>): string[] {
  const motivos: string[] = []
  if (x.frente === 'erros') {
    motivos.push('É a parte de hoje do caderno de erros, dividida pelos dias da semana para não acumular no fim.')
    motivos.push('Refazer o que você errou é o jeito mais rápido de não errar de novo na prova.')
    return motivos
  }
  if (x.frente === 'revisao') {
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
