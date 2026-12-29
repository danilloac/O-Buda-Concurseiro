import { cortarItem, type ItemFila } from './sessoes'

/**
 * Modo de baixa energia opcional (seção 13.2, T41). Escolhe do dia só atividades leves (revisão, caderno de erros, aula/áudio)
 * e blocos curtos, sem diagnosticar condição alguma. Nunca esquece a matéria prioritária: se a fila tem matéria (raiz/ramos),
 * a primeira dela entra em versão curta, e o app avisa que ela só foi encurtada, não dispensada.
 * Dia de pausa não é falha: sem fila, a resposta é descansar.
 */
export const MAX_BLOCO_BAIXA_ENERGIA = 15
const LEVES = new Set(['revisao', 'erros', 'aula'])

export interface PlanoBaixaEnergia {
  itens: ItemFila[]
  frases: string[]
}

export function filaDeBaixaEnergia(fila: ItemFila[], minutosDisponiveis: number): PlanoBaixaEnergia {
  if (minutosDisponiveis <= 0 || fila.length === 0) return { itens: [], frases: ['Dia de pausa: sem tarefa e sem cobrança. O Ciclo continua de onde parou.'] }
  const leves = fila.filter((x) => LEVES.has(x.frente))
  const prioritaria = fila.find((x) => !LEVES.has(x.frente))
  const escolhidos: ItemFila[] = []
  let resta = minutosDisponiveis
  for (const x of leves) {
    if (resta < 5) break
    const m = Math.min(x.minutos, resta, MAX_BLOCO_BAIXA_ENERGIA * 2)
    escolhidos.push(cortarItem(x, m))
    resta -= m
  }
  const frases = ['Modo de baixa energia: atividades leves e blocos curtos. O Ciclo e as cotas não mudam.']
  if (prioritaria && resta >= 5) {
    const m = Math.min(prioritaria.minutos, resta, MAX_BLOCO_BAIXA_ENERGIA)
    escolhidos.push(cortarItem(prioritaria, m))
    frases.push(`A matéria prioritária (${prioritaria.titulo}) entrou só por ${m} min: foi encurtada hoje, não esquecida.`)
  } else if (prioritaria) {
    frases.push(`A matéria prioritária (${prioritaria.titulo}) fica para o próximo dia com mais disposição, sem perder a vez.`)
  }
  if (!escolhidos.length) frases.push('Nada leve cabe agora: descansar também vale, sem penalidade.')
  return { itens: escolhidos, frases }
}
