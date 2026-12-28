// Prompt da classificação por IA. Sem dependências: o app só gera o texto para copiar.

export type TipoPrompt = 'provas' | 'tec'

export interface ItemIA {
  codigo: string // "3.12" = matéria 3, item 12
  materia: string
  texto: string
}

export function montarPrompt(itens: ItemIA[], tipo: TipoPrompt, banca: string): string {
  const linhas: string[] = []
  let materia = ''
  for (const i of itens) {
    if (i.materia !== materia) linhas.push(`\n${i.materia}`)
    materia = i.materia
    linhas.push(`${i.codigo} ${i.texto}`)
  }
  const daBanca = banca.trim() ? ` da banca ${banca.trim()}` : ''
  const tarefa =
    tipo === 'provas'
      ? `Vou te mandar uma ou mais provas anteriores${daBanca} (texto ou PDF). Para CADA questão, identifique o item do edital abaixo que ela cobra (o mais específico) e ligue a questão a UM item só: nunca conte a mesma questão em dois itens. Questão anulada CONTA normalmente: a banca a cobrou, então ligue-a ao item como qualquer outra (ela conta uma vez só). Questão que teve o gabarito alterado também conta. Questão que não cabe em nenhum item, ignore.`
      : `Vou te mandar a árvore de assuntos do Tec Concursos com o número de questões${daBanca} em cada assunto. Para cada assunto, identifique o item do edital abaixo a que ele corresponde e some as questões no item. Assunto que não cabe em nenhum item, ignore.`
  const formato =
    tipo === 'provas'
      ? `Responda SOMENTE neste formato, um bloco por prova:
PROVA: concurso | órgão | cargo | banca | data da prova (AAAA-MM-DD) | total de questões da prova objetiva | questões anuladas
código: quantidade
Exemplo:
PROVA: TRT 4 | TRT da 4ª Região | Analista Judiciário – TI | FCC | 2023-03-12 | 60 | 1
1.3: 4
2.10: 1
Se não achar algum dado da prova (órgão, cargo, data, total), deixe o campo em branco entre as barras: não invente. Use uma linha PROVA para cada prova e as linhas de código logo abaixo dela. Sem comentários, sem títulos, sem tabela.`
      : `Responda SOMENTE com uma linha por item que recebeu questões, no formato
código: quantidade
Exemplo:
1.3: 4
2.10: 1
Sem comentários, sem títulos, sem tabela.`
  return `${tarefa}

${formato}

ITENS DO EDITAL (código e texto):${linhas.join('\n')}
`
}
