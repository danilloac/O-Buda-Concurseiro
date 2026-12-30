// Para cada eixo da qualidade que ainda não está ok: por que importa, a quais perguntas serve e a ação mínima que o resolve.
// Só descreve e aponta; não muda nenhum limiar nem a avaliação (isso continua em suficiencia.ts).
import type { AbaFontes } from './visaoGeral'
import type { Dimensao } from './suficiencia'

export interface AcaoDaDimensao {
  porQueImporta: string
  serveA: ('U1' | 'U2' | 'U3')[]
  /** null quando não há ação útil agora; `semAcaoPorque` explica. */
  acao: { texto: string; aba: AbaFontes; ancora?: string } | null
  semAcaoPorque?: string
}

const TABELA: Record<string, AcaoDaDimensao> = {
  pareamento: { porQueImporta: 'Duas árvores do mesmo caderno descrevem as mesmas questões: só com as duas confirmadas a amostra vale N, não 2N, e a composição pode ser conferida.', serveA: ['U1', 'U2'], acao: { texto: 'Completar o lote pareado', aba: 'coletar', ancora: 'lote-pareado' } },
  cobertura: { porQueImporta: 'Assunto sem ligação com o edital fica fora da estratégia, mesmo contando questões.', serveA: ['U2', 'U3'], acao: { texto: 'Ligar assuntos ao edital', aba: 'qualidade', ancora: 'pendencias-fontes' } },
  semelhanca: { porQueImporta: 'Sem saber quais grupos se parecem com o seu cargo, a amostra pode misturar provas de perfis muito diferentes.', serveA: ['U2', 'U3'], acao: { texto: 'Definir o perfil do alvo', aba: 'previsao', ancora: 'alvo-e-fonte' } },
  volume: { porQueImporta: 'Poucas questões ou poucos anos deixam a taxa de cada assunto instável.', serveA: ['U1', 'U2', 'U3'], acao: { texto: 'Importar mais anos ou planejar a coleta', aba: 'tarefas' } },
  estabilidade: { porQueImporta: 'Se a previsão muda muito com outros pesos, ela depende mais da escolha do que dos dados.', serveA: ['U2', 'U3'], acao: { texto: 'Revisar as fontes e os pesos', aba: 'previsao' } },
  recorte: { porQueImporta: 'Árvore de uma matéria ou recorte não mede a composição da prova inteira.', serveA: ['U1'], acao: { texto: 'Importar a árvore de conteúdo completo e confirmar que está expandida', aba: 'coletar' } },
  cruzamentos: { porQueImporta: 'Duas marginais não dizem qual assunto caiu em qual prova. Para a maioria das decisões isso não é necessário.', serveA: ['U1'], acao: null, semAcaoPorque: 'Só vale pedir complemento quando o próximo pedido, logo abaixo, aparecer. Sem pedido, não há complemento útil dentro do esforço que você aceita ou nenhuma matéria o justifica.' },
  validacao: { porQueImporta: 'Sem teste cronológico, não dá para dizer se árvores ou provas erram menos. Nada é afirmado antes de medir.', serveA: ['U1', 'U2'], acao: { texto: 'Importar provas individuais com data e matéria (mínimo de 4)', aba: 'planejar' } },
}

export const acaoDaDimensao = (d: Pick<Dimensao, 'chave' | 'estado'>): AcaoDaDimensao | null => (d.estado === 'ok' ? null : TABELA[d.chave] ?? null)
