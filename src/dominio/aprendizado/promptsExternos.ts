import type { EstadoApp } from '../tipos'
import { FORMATO_MATERIAIS, VERSAO_MATERIAIS } from './materiais'

/**
 * Prompts copiáveis para a pessoa levar a qualquer IA por conta própria. Nada é enviado pelo app e nada depende disso:
 * os templates são locais, a resposta é colada de volta e passa por prévia. O que a IA responde nunca vira evidência
 * de incidência, de desempenho ou de preferência.
 */
export type TipoDePrompt = 'roteiro-audio' | 'roteiro-video' | 'tabela-comparativa' | 'exemplos-analogias' | 'questoes-originais' | 'microestudo' | 'indicar-materiais'

export const TIPOS_DE_PROMPT: { id: TipoDePrompt; nome: string; pedido: string }[] = [
  { id: 'roteiro-audio', nome: 'Explicação curta em roteiro de áudio', pedido: 'Escreva um roteiro de áudio para ser ouvido (texto corrido, frases curtas, sem tabelas nem símbolos), com abertura de uma frase, o conteúdo em blocos curtos e uma recapitulação de 3 pontos no final.' },
  { id: 'roteiro-video', nome: 'Roteiro de videoaula curta', pedido: 'Escreva o roteiro de uma videoaula curta, em cenas numeradas, cada uma com a fala e o que aparece na tela. Termine com 3 perguntas para a pessoa responder sozinha.' },
  { id: 'tabela-comparativa', nome: 'Tabela comparativa', pedido: 'Monte uma tabela comparativa dos conceitos que costumam ser confundidos neste assunto: uma linha por conceito e colunas curtas (definição, quando se aplica, diferença-chave, pegadinha comum).' },
  { id: 'exemplos-analogias', nome: 'Exemplos e analogias', pedido: 'Explique o assunto com 3 exemplos concretos, do simples ao cobrado em prova, e 2 analogias do dia a dia. Diga onde cada analogia deixa de valer.' },
  { id: 'questoes-originais', nome: 'Questões originais de prática', pedido: 'Escreva questões ORIGINAIS de prática (não copie questões de provas reais), no estilo da banca, com gabarito e uma explicação curta de cada alternativa. Marque claramente que são questões de treino e não entram na estatística de provas.' },
  { id: 'microestudo', nome: 'Plano de microestudo', pedido: 'Monte um plano de microestudo em etapas curtas, cada uma com duração em minutos, que caibam no tempo informado, podendo ser pausadas e retomadas. A última etapa deve ser resolver questões inéditas.' },
  { id: 'indicar-materiais', nome: 'Indicar onde estudar (para importar)', pedido: `Sugira tipos de material para estudar este assunto. Responda SOMENTE com um JSON no formato abaixo, sem texto antes ou depois. NÃO invente links: se não tiver certeza de que o endereço existe, deixe "link" de fora. Use exatamente o "alvo" informado.` },
]

export interface ContextoDoPrompt {
  materia: string
  materiaId: string
  /** Item estável do edital. */
  n: number
  assunto: string
  banca?: string
  objetivo?: string
  minutos?: number
  /** Nome do método, quando já escolhido. */
  metodo?: string
  /** Nome do concurso ou do plano. */
  concurso?: string
}

/** Texto do prompt, em formato estruturado e sem dados pessoais. Determinístico. */
export function gerarPrompt(tipo: TipoDePrompt, c: ContextoDoPrompt): string {
  const t = TIPOS_DE_PROMPT.find((x) => x.id === tipo)!
  const linhas = [
    'Você vai me ajudar a estudar para um concurso público brasileiro. Responda em português do Brasil.',
    '',
    'CONTEXTO',
    `- Matéria: ${c.materia}`,
    `- Assunto do edital: ${c.assunto}`,
    ...(c.concurso ? [`- Concurso: ${c.concurso}`] : []),
    ...(c.banca ? [`- Banca: ${c.banca}`] : []),
    ...(c.objetivo ? [`- Objetivo: ${c.objetivo}`] : []),
    ...(c.metodo ? [`- Método de estudo: ${c.metodo}`] : []),
    ...(c.minutos ? [`- Tempo disponível: ${c.minutos} minutos`] : []),
    '',
    'PEDIDO',
    t.pedido,
    '',
    'REGRAS',
    '- Não invente dados, leis, números de artigos, links nem estatísticas de prova. Se não tiver certeza, diga que não tem.',
    '- Não afirme qual a incidência do assunto na prova nem o meu desempenho.',
  ]
  if (tipo === 'indicar-materiais') {
    const exemplo = {
      formato: FORMATO_MATERIAIS,
      versao: VERSAO_MATERIAIS,
      itens: [{ nome: 'Nome do material', tipo: 'pdf | video | audio | livro | site', link: '(opcional, só se tiver certeza)', retomada: '(opcional) capítulo ou trecho', metodoId: '(opcional) id do método do catálogo', alvo: { materiaId: c.materiaId, n: c.n } }],
    }
    linhas.push('', 'FORMATO DA RESPOSTA (JSON, no máximo 8 itens)', JSON.stringify(exemplo, null, 2))
  }
  return linhas.join('\n')
}

/** Contexto do prompt a partir do estado do plano, sem inventar o que falta. */
export function contextoDoPrompt(e: EstadoApp, alvo: { materiaId: string; n: number }, extra: { minutos?: number; metodo?: string; objetivo?: string } = {}): ContextoDoPrompt | null {
  const materia = e.materias.find((m) => m.id === alvo.materiaId)
  const item = e.editalItens.find((t) => t.materiaId === alvo.materiaId && t.n === alvo.n)
  if (!materia || !item) return null
  // A banca só entra quando todas as provas do plano concordam; senão não se presume.
  const bancas = [...new Set(e.provas.map((p) => p.banca.trim()).filter(Boolean))]
  return { materia: materia.nome, materiaId: materia.id, n: item.n, assunto: item.item, ...(bancas.length === 1 ? { banca: bancas[0] } : {}), ...extra }
}
