/**
 * Catálogo de métodos e formatos de estudo (motor de aprendizagem adaptativa, etapa 1).
 *
 * O catálogo é genérico: vale para qualquer pessoa e qualquer edital. Nada aqui depende de quem usa o app.
 * Cada método tem um ID estável (o histórico aponta para o ID, nunca para o nome), uma família, um formato (a mídia),
 * uma técnica (o que se faz com ela), os recursos que exige e a duração mínima e sugerida de uma sessão.
 * Formato e técnica são coisas diferentes: "recordação ativa" pode ser feita em áudio, no papel ou em questões.
 */

export type FamiliaMetodo = 'auditiva' | 'visual-consulta' | 'visual-producao' | 'teorica' | 'ativa' | 'questoes' | 'pratica' | 'personalizada'
export type FormatoMetodo = 'texto' | 'audio' | 'video' | 'imagem' | 'pratica' | 'questoes' | 'misto'
export type TecnicaMetodo = 'exposicao' | 'consulta' | 'producao' | 'recordacao' | 'revisao-espacada' | 'comparacao' | 'teste' | 'pratica' | 'diagnostico'
/** O que a sessão precisa para acontecer. Contexto e viabilidade filtram por isto (e não por "indício de aprendizagem"). */
export type Recurso = 'audio' | 'tela' | 'material' | 'questoes' | 'laboratorio'

export interface Metodo {
  /** Estável: não muda ao renomear nem ao arquivar. Métodos personalizados ganham `u-` e um sufixo. */
  id: string
  nome: string
  familia: FamiliaMetodo
  formato: FormatoMetodo
  tecnica: TecnicaMetodo
  descricao: string
  finalidade: string
  recursos: Recurso[]
  /** Duração mínima e sugerida de UMA sessão (não a do material inteiro). Editáveis pela pessoa. */
  minMin: number
  sugMin: number
  /** Pode parar no meio e retomar do ponto em que parou. */
  podePausar: boolean
  /** É teoria contínua: entra no limite de teoria que a pessoa definiu (se definiu). */
  teoria?: boolean
  /** É uma estratégia de agendamento (revisão espaçada), não um modo exclusivo: não conta uma segunda vez a mesma atividade. */
  estrategia?: boolean
  personalizado?: boolean
  arquivado?: boolean
}

type Def = [id: string, nome: string, formato: FormatoMetodo, tecnica: TecnicaMetodo, recursos: Recurso[], min: number, sug: number, descricao: string, extra?: Partial<Metodo>]

const AUD: Recurso[] = ['audio']
const TELA: Recurso[] = ['tela']
const TELA_MAT: Recurso[] = ['tela', 'material']
const Q: Recurso[] = ['tela', 'questoes']

const lista = (familia: FamiliaMetodo, defs: Def[]): Metodo[] =>
  defs.map(([id, nome, formato, tecnica, recursos, minMin, sugMin, descricao, extra]) => ({
    id,
    nome,
    familia,
    formato,
    tecnica,
    descricao,
    finalidade: FINALIDADE[tecnica],
    recursos,
    minMin,
    sugMin,
    podePausar: true,
    ...extra,
  }))

const FINALIDADE: Record<TecnicaMetodo, string> = {
  exposicao: 'Conhecer ou entender um conteúdo ainda não dominado.',
  consulta: 'Consultar um recurso pronto para esclarecer ou comparar conceitos.',
  producao: 'Produzir o próprio material para organizar o que se sabe.',
  recordacao: 'Lembrar sem consultar, para fixar e testar a memória.',
  'revisao-espacada': 'Rever em intervalos crescentes para reter por mais tempo.',
  comparacao: 'Separar conceitos que se confundem.',
  teste: 'Medir o que já se sabe resolvendo questões.',
  pratica: 'Aplicar o conteúdo em exercícios, casos ou ferramentas.',
  diagnostico: 'Descobrir o que está faltando antes de escolher o que estudar.',
}

export const FAMILIAS: { id: FamiliaMetodo; nome: string }[] = [
  { id: 'auditiva', nome: 'Auditiva' },
  { id: 'visual-consulta', nome: 'Visual (consulta)' },
  { id: 'visual-producao', nome: 'Visual (produção)' },
  { id: 'teorica', nome: 'Teórica' },
  { id: 'ativa', nome: 'Ativa' },
  { id: 'questoes', nome: 'Questões' },
  { id: 'pratica', nome: 'Prática' },
  { id: 'personalizada', nome: 'Personalizados' },
]

/** Os métodos de fábrica. A ordem aqui é a da tela. */
export const CATALOGO_BASE: Metodo[] = [
  ...lista('auditiva', [
    ['aud-audiobook', 'Audiobook', 'audio', 'exposicao', AUD, 10, 20, 'Ouvir um livro ou trecho em áudio.', { teoria: true }],
    ['aud-podcast', 'Podcast educativo', 'audio', 'exposicao', AUD, 10, 20, 'Ouvir um episódio sobre o tema.', { teoria: true }],
    ['aud-aula-audio', 'Aula em áudio', 'audio', 'exposicao', AUD, 10, 20, 'Ouvir a aula sem precisar olhar a tela.', { teoria: true }],
    ['aud-pdf-narrado', 'PDF convertido em áudio', 'audio', 'exposicao', AUD, 10, 20, 'Ouvir um PDF que você mesmo converteu em áudio.', { teoria: true }],
    ['aud-resumo-narrado', 'Resumo narrado', 'audio', 'exposicao', AUD, 5, 15, 'Ouvir um resumo do assunto.', { teoria: true }],
    ['aud-lei-narrada', 'Lei seca narrada', 'audio', 'exposicao', AUD, 10, 20, 'Ouvir o texto da lei lido em voz alta.', { teoria: true }],
    ['aud-revisao', 'Revisão em áudio', 'audio', 'revisao-espacada', AUD, 5, 15, 'Ouvir de novo um conteúdo já estudado.'],
    ['aud-outra-explicacao', 'Ouvir outra explicação', 'audio', 'exposicao', AUD, 5, 15, 'Ouvir o mesmo assunto explicado por outra pessoa.', { teoria: true }],
    ['aud-autoexplicacao-oral', 'Autoexplicação oral', 'audio', 'recordacao', AUD, 5, 10, 'Explicar o assunto em voz alta, sem consultar.'],
    ['aud-gravar-explicacao', 'Gravar a própria explicação', 'audio', 'recordacao', AUD, 5, 10, 'Gravar a explicação e ouvi-la depois.'],
  ]),
  ...lista('visual-consulta', [
    ['vis-sketchnote', 'Sketchnote', 'imagem', 'consulta', TELA_MAT, 5, 10, 'Consultar uma anotação visual pronta.'],
    ['vis-infografico', 'Infográfico', 'imagem', 'consulta', TELA_MAT, 5, 10, 'Consultar um infográfico.'],
    ['vis-esquema', 'Esquema visual', 'imagem', 'consulta', TELA_MAT, 5, 10, 'Consultar um esquema do assunto.'],
    ['vis-fluxograma', 'Fluxograma', 'imagem', 'consulta', TELA_MAT, 5, 10, 'Consultar um fluxograma do processo.'],
    ['vis-diagrama', 'Diagrama', 'imagem', 'consulta', TELA_MAT, 5, 10, 'Consultar um diagrama pronto.'],
    ['vis-tabela', 'Tabela comparativa', 'imagem', 'comparacao', TELA_MAT, 5, 10, 'Consultar uma tabela que separa conceitos parecidos.'],
    ['vis-mapa-pronto', 'Mapa conceitual pronto', 'imagem', 'consulta', TELA_MAT, 5, 10, 'Consultar um mapa que outra pessoa fez.'],
    ['vis-animacao', 'Animação', 'video', 'consulta', TELA, 5, 10, 'Assistir a uma animação curta.'],
    ['vis-quadrinhos', 'História em quadrinhos educativa', 'imagem', 'consulta', TELA_MAT, 5, 10, 'Ler uma história em quadrinhos sobre o tema.'],
  ]),
  ...lista('visual-producao', [
    ['pro-diagrama', 'Elaborar diagrama', 'imagem', 'producao', ['material'], 10, 15, 'Desenhar o próprio diagrama do assunto.'],
    ['pro-mapa-mental', 'Construir mapa mental', 'imagem', 'producao', ['material'], 10, 20, 'Montar o próprio mapa mental.'],
    ['pro-fluxograma', 'Desenhar fluxograma', 'imagem', 'producao', ['material'], 10, 15, 'Desenhar o fluxo do processo.'],
    ['pro-tabela', 'Montar tabela comparativa', 'texto', 'producao', ['material'], 10, 15, 'Montar a própria tabela lado a lado.'],
  ]),
  ...lista('teorica', [
    ['teo-video-curta', 'Videoaula curta', 'video', 'exposicao', TELA, 10, 20, 'Videoaula de poucos minutos, focada em um assunto.', { teoria: true }],
    ['teo-video-longa', 'Videoaula longa', 'video', 'exposicao', TELA, 20, 40, 'Videoaula extensa, assistida em partes.', { teoria: true }],
    ['teo-pdf-curto', 'PDF direcionado ou curto', 'texto', 'exposicao', TELA_MAT, 10, 20, 'Ler um trecho curto, só do assunto.', { teoria: true }],
    ['teo-pdf-extenso', 'PDF extenso', 'texto', 'exposicao', TELA_MAT, 20, 40, 'Ler um material longo, em partes.', { teoria: true }],
    ['teo-livro', 'Livro', 'texto', 'exposicao', ['material'], 20, 30, 'Ler um capítulo ou trecho de livro.', { teoria: true }],
    ['teo-documentacao', 'Documentação técnica', 'texto', 'exposicao', TELA, 10, 25, 'Consultar a documentação oficial.', { teoria: true }],
    ['teo-legislacao', 'Leitura de legislação', 'texto', 'exposicao', TELA_MAT, 10, 25, 'Ler o texto da lei.', { teoria: true }],
    ['teo-resumo-escrito', 'Resumo escrito', 'texto', 'producao', ['material'], 10, 20, 'Escrever o próprio resumo.', { teoria: true }],
    ['teo-exemplos-analogias', 'Exemplos e analogias', 'misto', 'exposicao', ['tela'], 5, 15, 'Entender o assunto por exemplos e analogias.', { teoria: true }],
    ['teo-exemplos-resolvidos', 'Exemplos resolvidos', 'misto', 'exposicao', TELA_MAT, 5, 15, 'Acompanhar exercícios já resolvidos, passo a passo.', { teoria: true }],
  ]),
  ...lista('ativa', [
    ['ati-recordacao-oral', 'Recordação ativa oral', 'audio', 'recordacao', AUD, 5, 10, 'Dizer em voz alta tudo o que lembra do assunto, sem consultar.'],
    ['ati-recordacao-escrita', 'Recordação ativa escrita', 'texto', 'recordacao', ['material'], 5, 10, 'Escrever o que lembra do assunto, sem consultar.'],
    ['ati-feynman-oral', 'Técnica de Feynman oral', 'audio', 'recordacao', AUD, 10, 15, 'Explicar o assunto em voz alta como se ensinasse alguém.'],
    ['ati-autoexplicacao', 'Autoexplicação', 'misto', 'recordacao', [], 5, 10, 'Explicar para si mesmo cada passo de um exemplo.'],
    ['ati-revisao-espacada', 'Revisão espaçada', 'misto', 'revisao-espacada', [], 5, 10, 'Estratégia de agendamento: rever em intervalos crescentes, por qualquer atividade.', { estrategia: true }],
    ['ati-flashcards', 'Flashcards', 'texto', 'recordacao', TELA, 5, 15, 'Cartões de pergunta e resposta.'],
    ['ati-intercalado', 'Estudo intercalado', 'misto', 'teste', [], 15, 30, 'Alternar assuntos na mesma sessão.'],
    ['ati-sem-consulta', 'Recuperação de memória sem consulta', 'misto', 'recordacao', [], 5, 10, 'Tentar lembrar antes de olhar a resposta.'],
  ]),
  ...lista('questoes', [
    ['que-diagnostico', 'Diagnóstico curto', 'questoes', 'diagnostico', Q, 10, 15, 'Poucas questões para descobrir o nível e a causa dos erros.'],
    ['que-ineditas', 'Questões inéditas', 'questoes', 'teste', Q, 10, 20, 'Questões que você ainda não fez: medem o que você aprendeu de verdade.'],
    ['que-comentadas', 'Questões comentadas', 'questoes', 'pratica', Q, 10, 20, 'Resolver e ler o comentário de cada alternativa.'],
    ['que-refazer-erros', 'Refazer erros', 'questoes', 'recordacao', Q, 5, 15, 'Refazer as questões que você errou, a partir do caderno de erros.'],
    ['que-dificuldade', 'Questões por dificuldade', 'questoes', 'pratica', Q, 10, 20, 'Subir a dificuldade aos poucos.'],
    ['que-alternativas', 'Análise de alternativas', 'questoes', 'pratica', Q, 10, 20, 'Justificar por que cada alternativa está certa ou errada.'],
    ['que-cronometradas', 'Questões cronometradas', 'questoes', 'teste', Q, 10, 20, 'Resolver com o tempo por questão da prova.'],
    ['que-mini-simulado', 'Mini-simulado', 'questoes', 'teste', Q, 20, 40, 'Um bloco curto de questões em condição de prova.'],
    ['que-simulado', 'Simulado completo', 'questoes', 'teste', Q, 60, 120, 'Uma prova completa em condição de prova.', { podePausar: false }],
  ]),
  ...lista('pratica', [
    ['pra-exercicio', 'Exercício aplicado', 'pratica', 'pratica', ['material'], 10, 25, 'Praticar o assunto aplicado.'],
    ['pra-laboratorio', 'Laboratório', 'pratica', 'pratica', ['laboratorio', 'tela'], 15, 30, 'Praticar numa ferramenta ou ambiente de testes.'],
    ['pra-programacao', 'Programação', 'pratica', 'pratica', ['laboratorio', 'tela'], 15, 30, 'Escrever e executar código.'],
    ['pra-demonstracao', 'Demonstração', 'pratica', 'exposicao', TELA, 5, 15, 'Assistir a uma demonstração prática.'],
    ['pra-estudo-caso', 'Estudo de caso', 'pratica', 'pratica', TELA_MAT, 15, 30, 'Analisar um caso real ou fictício.'],
    ['pra-projeto', 'Projeto prático', 'pratica', 'pratica', ['laboratorio', 'tela'], 20, 45, 'Montar um projeto pequeno.'],
    ['pra-simulacao', 'Simulação', 'pratica', 'pratica', ['laboratorio', 'tela'], 10, 25, 'Usar um simulador do assunto.'],
    ['pra-jogo', 'Jogo educativo', 'pratica', 'pratica', TELA, 5, 15, 'Aprender jogando.'],
  ]),
]

export const IDS_BASE: ReadonlySet<string> = new Set(CATALOGO_BASE.map((m) => m.id))

// ---------------------------------------------------------------- contexto

export type ContextoExecucao = 'exclusivo' | 'caminhada' | 'academia' | 'tarefas' | 'passageiro' | 'computador' | 'outro'

export const CONTEXTOS: { id: ContextoExecucao; nome: string; recursos: Recurso[] }[] = [
  { id: 'exclusivo', nome: 'Estudo exclusivo', recursos: ['audio', 'tela', 'material', 'questoes'] },
  { id: 'computador', nome: 'No computador', recursos: ['audio', 'tela', 'material', 'questoes', 'laboratorio'] },
  { id: 'caminhada', nome: 'Caminhada', recursos: ['audio'] },
  { id: 'academia', nome: 'Academia', recursos: ['audio'] },
  { id: 'tarefas', nome: 'Tarefas domésticas', recursos: ['audio'] },
  { id: 'passageiro', nome: 'Deslocamento como passageiro', recursos: ['audio', 'tela', 'material', 'questoes'] },
  { id: 'outro', nome: 'Outro', recursos: ['audio', 'tela', 'material', 'questoes'] },
]

/** A atividade foi feita junto de outra coisa (caminhar, treinar, lavar louça, viajar): não é estudo concentrado e não se compara a ele. */
export const emParalelo = (c: ContextoExecucao): boolean => c === 'caminhada' || c === 'academia' || c === 'tarefas' || c === 'passageiro'

export const recursosDoContexto = (c: ContextoExecucao): Recurso[] => (CONTEXTOS.find((x) => x.id === c) ?? CONTEXTOS[0]).recursos

/** O método cabe no contexto e nos recursos que a pessoa tem agora? Filtro de viabilidade, não de eficácia. */
export function cabeNoContexto(m: Pick<Metodo, 'recursos'>, contexto: ContextoExecucao, recursos?: Recurso[]): boolean {
  const tem = new Set(recursos ?? recursosDoContexto(contexto))
  const doContexto = new Set(recursosDoContexto(contexto))
  return m.recursos.every((r) => tem.has(r) && doContexto.has(r))
}
