// Prompt da classificação por IA. Sem dependências: é usado no app (prompt para
// copiar) e na função da Vercel (api/classificar.ts), que monta o mesmo texto.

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
      ? `Vou te mandar uma ou mais provas anteriores${daBanca} (texto ou PDF). Para CADA questão, identifique o item do edital abaixo que ela cobra (o mais específico). Questão que não cabe em nenhum item, ignore.`
      : `Vou te mandar a árvore de assuntos do Tec Concursos com o número de questões${daBanca} em cada assunto. Para cada assunto, identifique o item do edital abaixo a que ele corresponde e some as questões no item. Assunto que não cabe em nenhum item, ignore.`
  return `${tarefa}

Responda SOMENTE com uma linha por item que recebeu questões, no formato
código: quantidade
Exemplo:
1.3: 4
2.10: 1
Sem comentários, sem títulos, sem tabela.

ITENS DO EDITAL (código e texto):${linhas.join('\n')}
`
}
