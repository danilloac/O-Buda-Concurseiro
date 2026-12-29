/**
 * Análise pós-prova (seção 14, T42): compara o que o app previu com o resultado real, por matéria, e diz onde errou.
 * O resultado importado só alimenta calibração e desempenho; NÃO cria incidência (isso vem das questões da prova, já classificadas).
 */
export const LIMITE_ERRO_PREVISAO = 0.1

export interface PrevistoDaMateria {
  materia: string
  /** Acerto esperado de 0 a 1 (projeção do app antes da prova). */
  previsto: number
  questoes: number
}

export interface RealDaMateria {
  materia: string
  acertos: number
  questoes: number
}

export interface LinhaPosProva {
  materia: string
  previsto: number | null
  real: number | null
  /** real − previsto, em pontos de acerto (0 a 1). */
  erro: number | null
  situacao: 'previu-bem' | 'foi-pior' | 'foi-melhor' | 'sem-comparacao'
}

export interface AnalisePosProva {
  linhas: LinhaPosProva[]
  /** Erro médio ponderado pelas questões, só nas matérias comparáveis. */
  erroMedio: number | null
  frases: string[]
}

export function analisePosProva(previsto: PrevistoDaMateria[], real: RealDaMateria[]): AnalisePosProva {
  const nomes = [...new Set([...previsto.map((p) => p.materia), ...real.map((r) => r.materia)])]
  const linhas: LinhaPosProva[] = nomes.map((m) => {
    const p = previsto.find((x) => x.materia === m)
    const r = real.find((x) => x.materia === m)
    const taxa = r && r.questoes > 0 ? r.acertos / r.questoes : null
    if (!p || taxa === null) return { materia: m, previsto: p?.previsto ?? null, real: taxa, erro: null, situacao: 'sem-comparacao' }
    const erro = taxa - p.previsto
    return { materia: m, previsto: p.previsto, real: taxa, erro, situacao: Math.abs(erro) <= LIMITE_ERRO_PREVISAO ? 'previu-bem' : erro < 0 ? 'foi-pior' : 'foi-melhor' }
  })
  const comp = linhas.filter((l) => l.erro !== null)
  const peso = (m: string) => real.find((r) => r.materia === m)?.questoes ?? 0
  const soma = comp.reduce((s, l) => s + peso(l.materia), 0)
  const erroMedio = soma > 0 ? comp.reduce((s, l) => s + (l.erro as number) * peso(l.materia), 0) / soma : null
  const frases: string[] = []
  const pior = comp.filter((l) => l.situacao === 'foi-pior')
  const melhor = comp.filter((l) => l.situacao === 'foi-melhor')
  if (pior.length) frases.push(`A previsão foi otimista em ${pior.map((l) => l.materia).join(', ')}.`)
  if (melhor.length) frases.push(`Você foi melhor que o previsto em ${melhor.map((l) => l.materia).join(', ')}.`)
  if (!comp.length) frases.push('Sem matéria comparável: confira os nomes das matérias do resultado.')
  frases.push('Uma prova é uma amostra pequena: use como evidência de calibração, não como veredito.')
  return { linhas, erroMedio, frases }
}
