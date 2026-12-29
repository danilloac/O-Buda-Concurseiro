/**
 * Estratégia de tempo durante a prova (seção 14). Conta fixa, sem IA, e sem prometer resultado.
 *
 * Entradas: duração da prova (do edital), questões por matéria, acerto previsto por matéria (cenário intermediário da projeção),
 * ritmo pessoal dos simulados e a regra de penalização. Saídas: ordem de resolução, minutos e segundos por questão de cada
 * matéria, marcos de controle, o que fazer com questão duvidosa e se o ritmo cabe.
 *
 * Regras:
 *  - reserva de 10% do tempo para marcar o cartão e revisar;
 *  - ordem do que mais domina para o que menos domina (os pontos seguros primeiro; o difícil não trava o resto);
 *  - o tempo de cada matéria é proporcional às questões, com ajuste de 0,8 (acerto alto) a 1,2 (acerto baixo): quem erra mais precisa de um pouco mais;
 *  - matéria sem acerto medido entra com ajuste 1 e vai depois das medidas (desconhecido não é "difícil" nem "fácil").
 */
export const VERSAO_ESTRATEGIA_PROVA = 1
export const RESERVA_REVISAO = 0.1

export interface MateriaDaProva {
  materia: string
  questoes: number
  /** Acerto previsto de 0 a 1; null = sem medida. */
  acerto: number | null
  /** Quanto vale cada questão (só desempata a ordem). */
  valorQ?: number
}

export interface EntradaDaEstrategia {
  duracaoMin: number | null
  materias: MateriaDaProva[]
  /** Segundos por questão medidos nos seus simulados e registros; null = sem medida. */
  segPessoal: number | null
  /** Uma errada anula uma certa (Cebraspe). */
  anulaErrada: boolean
}

export interface PassoDaEstrategia {
  materia: string
  questoes: number
  minutos: number
  segPorQuestao: number
  acerto: number | null
}

export type SituacaoDoRitmo = 'folgado' | 'justo' | 'apertado' | 'sem-ritmo'

export interface EstrategiaDaProva {
  versao: number
  duracaoMin: number
  totalQuestoes: number
  reservaMin: number
  segMedios: number
  situacao: SituacaoDoRitmo
  ordem: PassoDaEstrategia[]
  marcos: { aoMinuto: number; questoesFeitas: number }[]
  regraDeDuvida: string
  frases: string[]
}

export function estrategiaDeProva(e: EntradaDaEstrategia): EstrategiaDaProva | { semDados: string } {
  const materias = e.materias.filter((m) => m.questoes > 0)
  const total = materias.reduce((s, m) => s + m.questoes, 0)
  if (!e.duracaoMin || e.duracaoMin <= 0) return { semDados: 'Falta a duração da prova (está no edital). Informe-a para montar a estratégia.' }
  if (total <= 0) return { semDados: 'Falta o quadro de questões por matéria: importe o edital ou as provas.' }
  const reservaMin = Math.round(e.duracaoMin * RESERVA_REVISAO)
  const util = e.duracaoMin - reservaMin
  const ordenadas = [...materias].sort((a, b) => (a.acerto === null ? 1 : 0) - (b.acerto === null ? 1 : 0) || (b.acerto ?? 0) - (a.acerto ?? 0) || (b.valorQ ?? 0) - (a.valorQ ?? 0) || a.materia.localeCompare(b.materia))
  const ajuste = (m: MateriaDaProva) => (m.acerto === null ? 1 : 0.8 + 0.4 * (1 - Math.min(1, Math.max(0, m.acerto))))
  const pesos = ordenadas.map((m) => m.questoes * ajuste(m))
  const somaPesos = pesos.reduce((s, p) => s + p, 0)
  const ordem: PassoDaEstrategia[] = ordenadas.map((m, i) => {
    const minutos = (util * pesos[i]) / somaPesos
    return { materia: m.materia, questoes: m.questoes, minutos: Math.round(minutos), segPorQuestao: Math.round((minutos * 60) / m.questoes), acerto: m.acerto }
  })
  const segMedios = Math.round((util * 60) / total)
  let acumMin = 0
  let acumQ = 0
  const marcos = ordem.map((p) => {
    acumMin += p.minutos
    acumQ += p.questoes
    return { aoMinuto: acumMin, questoesFeitas: acumQ }
  })
  let situacao: SituacaoDoRitmo = 'sem-ritmo'
  const frases: string[] = []
  if (e.segPessoal !== null && e.segPessoal > 0) {
    const razao = e.segPessoal / segMedios
    situacao = razao <= 0.85 ? 'folgado' : razao <= 1 ? 'justo' : 'apertado'
    frases.push(
      situacao === 'apertado'
        ? `Seu ritmo medido é de ${Math.round(e.segPessoal)} s por questão e a prova dá ${segMedios} s: o tempo aperta. Treine questões cronometradas e comece pelas matérias que domina, sem travar em questão difícil.`
        : `Seu ritmo medido é de ${Math.round(e.segPessoal)} s por questão e a prova dá ${segMedios} s: ${situacao === 'folgado' ? 'há folga' : 'cabe, sem sobra'}.`,
    )
  } else frases.push('Sem ritmo medido nos seus simulados: o tempo abaixo é só a divisão da prova. Faça um simulado cronometrado para saber se cabe.')
  const regraDeDuvida = e.anulaErrada
    ? 'Nesta prova uma errada anula uma certa: só marque se tiver pelo menos 50% de certeza; senão, deixe em branco.'
    : 'Nesta prova errar não tira ponto: nunca deixe em branco; marque a mais provável.'
  frases.push('Passe adiante a questão que passar do tempo da matéria, marque no caderno e volte nos minutos de reserva. É um plano de ritmo, não uma garantia de nota.')
  return { versao: VERSAO_ESTRATEGIA_PROVA, duracaoMin: e.duracaoMin, totalQuestoes: total, reservaMin, segMedios, situacao, ordem, marcos, regraDeDuvida, frases }
}
