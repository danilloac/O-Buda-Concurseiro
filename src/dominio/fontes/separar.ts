// Separa o que foi colado em "árvore de assuntos" e "árvore de provas" sem nunca contar uma pela outra.
// Regra de segurança: se o reconhecimento não é seguro (rótulo que contradiz o conteúdo, bloco que parece de provas dentro dos assuntos,
// texto que não vira árvore), NADA é interpretado e a pessoa é chamada a confirmar. Não grava nada.
import { lerArvore } from './leitor'
import { camposDoTitulo } from './provas'

export const MARCA_ASSUNTOS = /^\s*(?:={2,}|#{1,4}|-{3,}|\*{2,})?\s*mat[eé]ria\s+e\s+assuntos?\s*(?:={2,}|\*{2,}|-{3,})?\s*:?\s*$/i
export const MARCA_PROVAS = /^\s*(?:={2,}|#{1,4}|-{3,}|\*{2,})?\s*concursos?\s+e\s+provas?\s*(?:={2,}|\*{2,}|-{3,})?\s*:?\s*$/i
const ANO = /^(19|20)\d\d$/

export interface Separacao {
  assuntos: string
  provas: string
  /** Por que não é seguro interpretar sozinho. Com isto preenchido, a tela não grava e pede uma decisão. */
  incerteza: string | null
  /** Quantas marcas ("Matéria e Assunto", "Concursos e Provas") o texto trazia. */
  marcas: number
}

/** Parte um texto em blocos de primeiro nível ("* [..." ou "- [..." na coluna 0), mantendo cada raiz com seus filhos. */
export function blocosDeRaiz(texto: string): string[] {
  const blocos: string[][] = []
  for (const l of texto.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^[*-]\s/.test(l)) blocos.push([l])
    else if (blocos.length) blocos[blocos.length - 1].push(l)
    else if (l.trim()) blocos.push([l])
  }
  return blocos.map((b) => b.join('\n'))
}

export interface PistaDoBloco { provas: boolean; assuntos: boolean }
/** Pistas do conteúdo: raiz que é um ano, ou qualquer título no formato "órgão / cargo / ano / área / especialidade" (5 partes). */
export function pistaDoBloco(bloco: string): PistaDoBloco {
  const nos = lerArvore(bloco).nos
  if (!nos.length) return { provas: false, assuntos: false }
  const raizes = nos.filter((n) => n.nivel === 0)
  const raizesDeAno = raizes.length > 0 && raizes.every((n) => ANO.test(n.nome.trim()) || camposDoTitulo(n.nome) !== null)
  const algumTituloDeProva = nos.some((n) => camposDoTitulo(n.nome) !== null)
  const provas = raizesDeAno || algumTituloDeProva
  // Assuntos: nenhum nó parece título de prova nem ano solto.
  const assuntos = !provas && nos.every((n) => !ANO.test(n.nome.trim()))
  return { provas, assuntos }
}

export function separarArvores(texto: string): Separacao {
  const lados: Record<'assuntos' | 'provas', string[]> = { assuntos: [], provas: [] }
  const incertezas: string[] = []
  let marcas = 0
  // Segmentos: cada marca abre um; o texto antes da primeira marca é um segmento sem rótulo.
  const segmentos: { rotulo: 'assuntos' | 'provas' | null; linhas: string[] }[] = [{ rotulo: null, linhas: [] }]
  for (const l of texto.replace(/\r\n?/g, '\n').split('\n')) {
    if (MARCA_ASSUNTOS.test(l)) { marcas++; segmentos.push({ rotulo: 'assuntos', linhas: [] }) }
    else if (MARCA_PROVAS.test(l)) { marcas++; segmentos.push({ rotulo: 'provas', linhas: [] }) }
    else segmentos[segmentos.length - 1].linhas.push(l)
  }
  for (const seg of segmentos) {
    const corpo = seg.linhas.join('\n')
    if (!corpo.trim()) continue
    for (const b of blocosDeRaiz(corpo)) {
      if (!b.trim()) continue
      const pista = pistaDoBloco(b)
      if (seg.rotulo === 'assuntos') {
        if (pista.provas) incertezas.push('Há um trecho com cara de “Concursos e Provas” (títulos órgão / cargo / ano / área / especialidade) logo abaixo de “Matéria e Assunto”.')
        else lados.assuntos.push(b)
      } else if (seg.rotulo === 'provas') {
        if (!pista.provas) incertezas.push('Há um trecho abaixo de “Concursos e Provas” que não tem cara de árvore de provas (sem ano nem títulos com 5 partes).')
        else lados.provas.push(b)
      } else if (pista.provas) lados.provas.push(b)
      else if (pista.assuntos) lados.assuntos.push(b)
      else incertezas.push('Há um trecho que não consegui reconhecer como assuntos nem como provas.')
    }
  }
  // Mesma raiz duas vezes no mesmo lado: o texto foi colado em dobro. Não se interpreta (somaria 2N).
  for (const lado of ['assuntos', 'provas'] as const) {
    const nomes = lados[lado].flatMap((b) => lerArvore(b).nos.filter((n) => n.nivel === 0).map((n) => n.nome.trim().toLowerCase()))
    const rep = nomes.find((n, k) => nomes.indexOf(n) !== k)
    if (rep) incertezas.push(`Parece que a árvore de ${lado === 'assuntos' ? 'assuntos' : 'provas'} foi colada duas vezes (a raiz “${rep}” aparece mais de uma vez). Cole uma vez só.`)
  }
  // Mais de uma árvore do mesmo tipo sem marcas pode ser duas colagens juntas; com marcas explícitas e blocos de raiz isso é normal.
  return { assuntos: lados.assuntos.join('\n').trim(), provas: lados.provas.join('\n').trim(), incerteza: incertezas.length ? [...new Set(incertezas)].join(' ') : null, marcas }
}
