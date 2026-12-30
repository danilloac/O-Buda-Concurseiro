import { CATALOGO_BASE, CONTEXTOS, FAMILIAS, IDS_BASE, type ContextoExecucao, type FamiliaMetodo, type Metodo } from './metodos'

/**
 * Perfil de aprendizagem (etapa 1): as preferências de UMA pessoa sobre métodos de estudo.
 *
 * Regras:
 *  - Começa neutro: nenhum método é preferido nem bloqueado. O preset de exemplo só entra por escolha explícita.
 *  - Preferência não é eficácia. Ela filtra e desempata; o resultado observado (etapa 2) é outra coisa e fica nas evidências.
 *  - A restrição mais específica vence (tópico > matéria > global). Um bom resultado nunca reativa um método bloqueado.
 *  - O perfil é da pessoa (fica no cofre, ao lado dos planos), não de um plano; as evidências, ao contrário, são de cada plano.
 */

export type EstadoPreferencia = 'neutro' | 'preferencial' | 'aceito' | 'experimentar' | 'bloqueado' | 'indisponivel'

export const ESTADOS_PREFERENCIA: { id: EstadoPreferencia; nome: string; ajuda: string }[] = [
  { id: 'neutro', nome: 'Sem preferência', ajuda: 'Padrão: o método pode ser recomendado por adequação ao problema.' },
  { id: 'preferencial', nome: 'Preferencial', ajuda: 'Entra primeiro quando há mais de um método adequado.' },
  { id: 'aceito', nome: 'Aceito', ajuda: 'Pode ser recomendado, sem prioridade.' },
  { id: 'experimentar', nome: 'Quero experimentar', ajuda: 'Só é sugerido se a experimentação estiver ligada. Não presume que funciona.' },
  { id: 'bloqueado', nome: 'Não me adapto', ajuda: 'Nunca é recomendado sozinho. Continua no catálogo para escolha manual.' },
  { id: 'indisponivel', nome: 'Indisponível por enquanto', ajuda: 'Fora das recomendações até você liberar (falta o recurso ou o material).' },
]

export type EscopoPreferencia = { tipo: 'global' } | { tipo: 'materia'; materiaId: string } | { tipo: 'topico'; materiaId: string; n: number }

export interface PreferenciaMetodo {
  metodoId: string
  estado: EstadoPreferencia
  escopo: EscopoPreferencia
  atualizadoEm: string // AAAA-MM-DD
}

export interface AjusteDeMetodo {
  nome?: string
  minMin?: number
  sugMin?: number
  arquivado?: boolean
}

export interface RespostaQuestionario {
  opcoes: string[]
  outro?: string
  nenhuma?: boolean
  naoSei?: boolean
  /** Só na pergunta de matérias específicas. */
  materias?: string[]
}

export interface PerfilAprendizagem {
  versao: 1
  /** Identidade do perfil: as evidências e as preferências levam este id (um perfil por pessoa/conta). */
  id: string
  criadoEm: string
  atualizadoEm: string
  preferencias: PreferenciaMetodo[]
  /** Métodos que a pessoa cadastrou. Arquivar não apaga: o histórico continua apontando para eles. */
  personalizados: Metodo[]
  /** Nome, duração e arquivamento de métodos de fábrica que a pessoa mudou (o catálogo original não é alterado). */
  ajustes: Record<string, AjusteDeMetodo>
  experimentacao: { ativa: boolean; /** Parte das oportunidades reservada a testar alternativas (0 a 1). */ parcela: number }
  /** Teoria contínua máxima que a pessoa aceita, em minutos. null = sem limite informado. */
  limiteTeoriaMin: number | null
  /** Janela de estudo padrão da pessoa em minutos (ex.: 15). null = nenhuma. */
  tempoPadraoMin: number | null
  /** Contextos em que a pessoa costuma ouvir áudio (resposta do questionário). */
  contextosAudio: ContextoExecucao[]
  respostas: Record<string, RespostaQuestionario>
  /**
   * Quais famílias de método a pessoa acha que combinam com cada matéria (id da matéria). Vale no lugar da hipótese de fábrica daquela matéria
   * e só desempata entre candidatos que já cabem no perfil: nunca libera um método bloqueado. Lista vazia = "sem palpite" para a matéria.
   */
  adequacao?: Record<string, FamiliaMetodo[]>
  /** Preset de exemplo aplicado por escolha da pessoa (nunca preenchido sozinho). */
  presetAplicado?: { id: string; em: string }
}

export const PARCELA_EXPERIMENTACAO_PADRAO = 0.15

export function perfilNeutro(criadoEm: string): PerfilAprendizagem {
  return {
    versao: 1,
    id: 'perfil-principal',
    criadoEm,
    atualizadoEm: criadoEm,
    preferencias: [],
    personalizados: [],
    ajustes: {},
    experimentacao: { ativa: false, parcela: PARCELA_EXPERIMENTACAO_PADRAO },
    limiteTeoriaMin: null,
    tempoPadraoMin: null,
    contextosAudio: [],
    respostas: {},
  }
}

// ---------------------------------------------------------------- catálogo efetivo

/** Todos os métodos conhecidos, arquivados inclusive (o histórico precisa deles). Nome e duração já com os ajustes da pessoa. */
export function todosOsMetodos(p: PerfilAprendizagem): Metodo[] {
  const base = CATALOGO_BASE.map((m) => aplicarAjuste(m, p.ajustes[m.id]))
  const meus = p.personalizados.map((m) => aplicarAjuste(m, p.ajustes[m.id]))
  return [...base, ...meus]
}

function aplicarAjuste(m: Metodo, a: AjusteDeMetodo | undefined): Metodo {
  if (!a) return m
  const minMin = a.minMin !== undefined ? Math.max(1, Math.round(a.minMin)) : m.minMin
  const sugMin = Math.max(minMin, a.sugMin !== undefined ? Math.round(a.sugMin) : m.sugMin)
  return { ...m, nome: a.nome?.trim() || m.nome, minMin, sugMin, ...(a.arquivado !== undefined ? { arquivado: a.arquivado } : {}) }
}

/** Os métodos que podem ser recomendados ou escolhidos agora (sem os arquivados). */
export const catalogoAtivo = (p: PerfilAprendizagem): Metodo[] => todosOsMetodos(p).filter((m) => !m.arquivado)

export const metodoPorId = (p: PerfilAprendizagem, id: string): Metodo | undefined => todosOsMetodos(p).find((m) => m.id === id)

export function metodosPorFamilia(p: PerfilAprendizagem): { id: FamiliaMetodo; nome: string; metodos: Metodo[] }[] {
  const todos = todosOsMetodos(p)
  return FAMILIAS.map((f) => ({ ...f, metodos: todos.filter((m) => m.familia === f.id) })).filter((f) => f.metodos.length > 0)
}

// ---------------------------------------------------------------- edição do perfil (funções puras)

const toca = (p: PerfilAprendizagem, agora: string, mudanca: Partial<PerfilAprendizagem>): PerfilAprendizagem => ({ ...p, ...mudanca, atualizadoEm: agora })

const mesmoEscopo = (a: EscopoPreferencia, b: EscopoPreferencia): boolean =>
  a.tipo === b.tipo && (a.tipo === 'global' || (a.tipo === 'materia' && b.tipo === 'materia' && a.materiaId === b.materiaId) || (a.tipo === 'topico' && b.tipo === 'topico' && a.materiaId === b.materiaId && a.n === b.n))

/** Define o estado de um método num escopo. "Sem preferência" apaga a entrada (volta ao padrão). */
export function definirPreferencia(p: PerfilAprendizagem, metodoId: string, estado: EstadoPreferencia, agora: string, escopo: EscopoPreferencia = { tipo: 'global' }): PerfilAprendizagem {
  const resto = p.preferencias.filter((x) => !(x.metodoId === metodoId && mesmoEscopo(x.escopo, escopo)))
  if (estado === 'neutro' && escopo.tipo === 'global') return toca(p, agora, { preferencias: resto })
  // Num escopo específico, "neutro" também apaga a exceção (volta a valer o que está no global).
  if (estado === 'neutro') return toca(p, agora, { preferencias: resto })
  return toca(p, agora, { preferencias: [...resto, { metodoId, estado, escopo, atualizadoEm: agora }] })
}

export interface EstadoResolvido {
  estado: EstadoPreferencia
  /** De onde veio: o escopo da regra que venceu, ou 'padrao' quando nenhuma se aplica. */
  origem: 'topico' | 'materia' | 'global' | 'padrao'
}

/** A restrição mais específica vence: tópico, depois matéria, depois global, depois o padrão neutro. */
export function estadoDoMetodo(p: PerfilAprendizagem, metodoId: string, alvo?: { materiaId?: string; n?: number }): EstadoResolvido {
  const regras = p.preferencias.filter((x) => x.metodoId === metodoId)
  const topico = alvo?.materiaId !== undefined && alvo.n !== undefined ? regras.find((x) => x.escopo.tipo === 'topico' && x.escopo.materiaId === alvo.materiaId && x.escopo.n === alvo.n) : undefined
  if (topico) return { estado: topico.estado, origem: 'topico' }
  const materia = alvo?.materiaId !== undefined ? regras.find((x) => x.escopo.tipo === 'materia' && x.escopo.materiaId === alvo.materiaId) : undefined
  if (materia) return { estado: materia.estado, origem: 'materia' }
  const global = regras.find((x) => x.escopo.tipo === 'global')
  if (global) return { estado: global.estado, origem: 'global' }
  return { estado: 'neutro', origem: 'padrao' }
}

/** Pode ser recomendado SOZINHO pelo app? Bloqueado e indisponível nunca; "quero experimentar" só com a experimentação ligada. */
export function podeRecomendarSozinho(p: PerfilAprendizagem, metodoId: string, alvo?: { materiaId?: string; n?: number }): boolean {
  const { estado } = estadoDoMetodo(p, metodoId, alvo)
  if (estado === 'bloqueado' || estado === 'indisponivel') return false
  if (estado === 'experimentar') return p.experimentacao.ativa
  return true
}

/** Peso de desempate por preferência (não é eficácia nem ponto de prova): preferencial 2, aceito 1, resto 0. */
export const pesoDePreferencia = (e: EstadoPreferencia): number => (e === 'preferencial' ? 2 : e === 'aceito' ? 1 : 0)

export function definirExperimentacao(p: PerfilAprendizagem, ativa: boolean, agora: string, parcela?: number): PerfilAprendizagem {
  const parc = parcela === undefined ? p.experimentacao.parcela : Math.min(0.5, Math.max(0, parcela))
  return toca(p, agora, { experimentacao: { ativa, parcela: parc } })
}

export function definirLimiteTeoria(p: PerfilAprendizagem, minutos: number | null, agora: string): PerfilAprendizagem {
  return toca(p, agora, { limiteTeoriaMin: minutos === null || !(minutos > 0) ? null : Math.round(minutos) })
}

export function definirTempoPadrao(p: PerfilAprendizagem, minutos: number | null, agora: string): PerfilAprendizagem {
  return toca(p, agora, { tempoPadraoMin: minutos === null || !(minutos > 0) ? null : Math.round(minutos) })
}

/** Define (ou, com `null`, volta ao padrão de fábrica) as famílias de método que combinam com uma matéria. */
export function definirAdequacao(p: PerfilAprendizagem, materiaId: string, familias: FamiliaMetodo[] | null, agora: string): PerfilAprendizagem {
  const atual = { ...(p.adequacao ?? {}) }
  if (familias === null) delete atual[materiaId]
  else atual[materiaId] = [...new Set(familias)].sort()
  const adequacao = Object.keys(atual).length ? atual : undefined
  const { adequacao: _antes, ...resto } = p
  void _antes
  return { ...resto, ...(adequacao ? { adequacao } : {}), atualizadoEm: agora }
}

export const adequacaoDaPessoa = (p: PerfilAprendizagem, materiaId: string): FamiliaMetodo[] | undefined => p.adequacao?.[materiaId]

export function ajustarMetodo(p: PerfilAprendizagem, metodoId: string, ajuste: AjusteDeMetodo, agora: string): PerfilAprendizagem {
  const atual = p.ajustes[metodoId] ?? {}
  const novo: AjusteDeMetodo = { ...atual, ...ajuste }
  const limpo = Object.fromEntries(Object.entries(novo).filter(([, v]) => v !== undefined && v !== '')) as AjusteDeMetodo
  const ajustes = { ...p.ajustes }
  if (Object.keys(limpo).length) ajustes[metodoId] = limpo
  else delete ajustes[metodoId]
  return toca(p, agora, { ajustes })
}

export const arquivarMetodo = (p: PerfilAprendizagem, id: string, arquivado: boolean, agora: string) => ajustarMetodo(p, id, { arquivado }, agora)

export interface NovoMetodo {
  nome: string
  familia: FamiliaMetodo
  formato?: Metodo['formato']
  tecnica?: Metodo['tecnica']
  descricao?: string
  recursos?: Metodo['recursos']
  minMin?: number
  sugMin?: number
  teoria?: boolean
}

/** Cadastra um método próprio. O id é estável (não muda ao renomear). Sem mexer no código: ele entra no catálogo na hora. */
export function adicionarMetodo(p: PerfilAprendizagem, m: NovoMetodo, agora: string): { perfil: PerfilAprendizagem; id: string } {
  const nome = m.nome.trim()
  if (!nome) return { perfil: p, id: '' }
  let n = p.personalizados.length + 1
  while (p.personalizados.some((x) => x.id === `u-${n}`)) n++
  const id = `u-${n}`
  const minMin = Math.max(1, Math.round(m.minMin ?? 10))
  const metodo: Metodo = {
    id,
    nome,
    familia: m.familia === 'personalizada' ? 'personalizada' : m.familia,
    formato: m.formato ?? 'misto',
    tecnica: m.tecnica ?? 'exposicao',
    descricao: m.descricao?.trim() || 'Método cadastrado por você.',
    finalidade: 'Definida por você.',
    recursos: m.recursos ?? [],
    minMin,
    sugMin: Math.max(minMin, Math.round(m.sugMin ?? 15)),
    podePausar: true,
    ...(m.teoria ? { teoria: true } : {}),
    personalizado: true,
  }
  return { perfil: toca(p, agora, { personalizados: [...p.personalizados, metodo] }), id }
}

// ---------------------------------------------------------------- questionário (genérico, editável, opcional)

/** Cada opção de resposta aponta para os métodos do catálogo que ela representa. */
export const OPCOES_QUESTIONARIO: Record<string, { rotulo: string; metodos: string[] }> = {
  'video-curta': { rotulo: 'Videoaulas curtas', metodos: ['teo-video-curta'] },
  'video-longa': { rotulo: 'Videoaulas longas', metodos: ['teo-video-longa'] },
  audiobook: { rotulo: 'Audiobook ou áudio', metodos: ['aud-audiobook', 'aud-podcast', 'aud-aula-audio', 'aud-pdf-narrado'] },
  'audio-explicacao': { rotulo: 'Explicações ouvidas', metodos: ['aud-outra-explicacao', 'aud-aula-audio'] },
  'audio-revisao': { rotulo: 'Revisão em áudio', metodos: ['aud-revisao', 'aud-resumo-narrado'] },
  'pdf-curto': { rotulo: 'PDF curto e direcionado', metodos: ['teo-pdf-curto'] },
  'pdf-extenso': { rotulo: 'PDF extenso', metodos: ['teo-pdf-extenso'] },
  livro: { rotulo: 'Livros', metodos: ['teo-livro'] },
  'resumo-escrito': { rotulo: 'Resumos escritos', metodos: ['teo-resumo-escrito'] },
  exemplos: { rotulo: 'Exemplos e analogias', metodos: ['teo-exemplos-analogias', 'teo-exemplos-resolvidos'] },
  'questoes-resolvidas': { rotulo: 'Questões resolvidas e comentadas', metodos: ['que-comentadas', 'teo-exemplos-resolvidos'] },
  questoes: { rotulo: 'Questões de concurso', metodos: ['que-ineditas', 'que-comentadas'] },
  praticos: { rotulo: 'Exercícios e experiências práticas', metodos: ['pra-exercicio', 'pra-laboratorio', 'pra-programacao', 'pra-demonstracao'] },
  'refazer-erros': { rotulo: 'Refazer questões erradas', metodos: ['que-refazer-erros'] },
  flashcards: { rotulo: 'Flashcards', metodos: ['ati-flashcards'] },
  recordacao: { rotulo: 'Lembrar sem consultar', metodos: ['ati-recordacao-oral', 'ati-recordacao-escrita', 'ati-sem-consulta'] },
  feynman: { rotulo: 'Explicar em voz alta', metodos: ['ati-feynman-oral', 'ati-autoexplicacao', 'aud-autoexplicacao-oral'] },
  'mapas-prontos': { rotulo: 'Consultar esquemas, diagramas e tabelas', metodos: ['vis-esquema', 'vis-diagrama', 'vis-tabela', 'vis-mapa-pronto', 'vis-fluxograma', 'vis-infografico', 'vis-sketchnote'] },
  'mapa-mental': { rotulo: 'Elaborar mapas mentais e diagramas', metodos: ['pro-mapa-mental', 'pro-diagrama', 'pro-fluxograma', 'pro-tabela'] },
  historias: { rotulo: 'Histórias e analogias', metodos: ['teo-exemplos-analogias'] },
  demonstracoes: { rotulo: 'Demonstrações práticas', metodos: ['pra-demonstracao'] },
  desafios: { rotulo: 'Desafios e jogos', metodos: ['que-cronometradas', 'pra-jogo'] },
  simulados: { rotulo: 'Simulados', metodos: ['que-mini-simulado', 'que-simulado'] },
}

export interface PerguntaQuestionario {
  id: string
  texto: string
  /** O que uma resposta vira: preferência, restrição, limite de teoria ou contexto de áudio. */
  efeito: 'preferencial' | 'aceito' | 'bloqueado' | 'limite-teoria' | 'contextos-audio'
  opcoes: { id: string; rotulo: string }[]
  /** A resposta vale só para as matérias escolhidas. */
  porMateria?: boolean
}

const op = (...ids: string[]) => ids.map((id) => ({ id, rotulo: OPCOES_QUESTIONARIO[id].rotulo }))
const TODAS_AS_OPCOES = Object.keys(OPCOES_QUESTIONARIO)

export const PERGUNTAS: PerguntaQuestionario[] = [
  { id: 'novo', texto: 'Para aprender um conteúdo novo, o que funciona melhor para você?', efeito: 'preferencial', opcoes: op('video-curta', 'video-longa', 'audiobook', 'pdf-curto', 'pdf-extenso', 'livro', 'exemplos', 'praticos', 'questoes-resolvidas') },
  { id: 'lembrar', texto: 'O que faz você lembrar mais fácil do que estudou?', efeito: 'preferencial', opcoes: op('exemplos', 'audio-explicacao', 'praticos', 'questoes-resolvidas', 'mapas-prontos', 'recordacao', 'historias') },
  { id: 'dificuldade', texto: 'Quais formatos você tem dificuldade de usar?', efeito: 'bloqueado', opcoes: op('flashcards', 'pdf-extenso', 'video-longa', 'resumo-escrito', 'mapa-mental', 'livro', 'recordacao') },
  { id: 'nao-entendo', texto: 'Quando você não entende um assunto, o que costuma ajudar?', efeito: 'aceito', opcoes: op('audio-explicacao', 'mapas-prontos', 'exemplos', 'video-curta', 'questoes-resolvidas') },
  { id: 'revisao', texto: 'Como você prefere revisar?', efeito: 'preferencial', opcoes: op('audio-revisao', 'mapas-prontos', 'refazer-erros', 'recordacao', 'flashcards', 'questoes') },
  { id: 'audio-onde', texto: 'Quando você ouve áudio, onde costuma estar?', efeito: 'contextos-audio', opcoes: [{ id: 'caminhada', rotulo: 'Caminhada' }, { id: 'academia', rotulo: 'Academia' }, { id: 'tarefas', rotulo: 'Tarefas domésticas' }, { id: 'passageiro', rotulo: 'Deslocamentos' }] },
  { id: 'interesse', texto: 'O que mantém você interessado no estudo?', efeito: 'preferencial', opcoes: op('historias', 'demonstracoes', 'desafios', 'praticos', 'exemplos') },
  { id: 'teoria-tempo', texto: 'Quanto tempo de teoria seguida é confortável antes de variar?', efeito: 'limite-teoria', opcoes: [{ id: '10', rotulo: 'Até 10 minutos' }, { id: '15', rotulo: 'Até 15 minutos' }, { id: '30', rotulo: '20 a 30 minutos' }, { id: '45', rotulo: 'Até 45 minutos' }, { id: '60', rotulo: 'Até 1 hora' }, { id: '90', rotulo: 'Até 1h30' }] },
  { id: 'materia', texto: 'Para alguma matéria específica, algum formato funciona melhor?', efeito: 'preferencial', porMateria: true, opcoes: op(...TODAS_AS_OPCOES.filter((i) => i !== 'simulados')) },
  { id: 'eficientes', texto: 'Quais métodos você considera mais eficientes? (É uma impressão sua: o app vai medir o resultado de verdade.)', efeito: 'preferencial', opcoes: op('audiobook', 'video-curta', 'questoes-resolvidas', 'questoes', 'praticos', 'flashcards', 'recordacao', 'mapas-prontos') },
]

export function responder(p: PerfilAprendizagem, perguntaId: string, resposta: RespostaQuestionario | null, agora: string): PerfilAprendizagem {
  const respostas = { ...p.respostas }
  if (resposta === null) delete respostas[perguntaId]
  else respostas[perguntaId] = resposta
  return toca(p, agora, { respostas })
}

/** Apaga as respostas do questionário. Não desfaz as preferências que já foram confirmadas. */
export const redefinirQuestionario = (p: PerfilAprendizagem, agora: string): PerfilAprendizagem => toca(p, agora, { respostas: {} })

export interface SugestaoDePreferencia {
  /** Chave estável da sugestão (método + escopo), para marcar e desmarcar na tela. */
  chave: string
  metodoId: string
  estado: EstadoPreferencia
  escopo: EscopoPreferencia
  porque: string[]
  /** Outra resposta pede o contrário (gosta e tem dificuldade do mesmo método): a pessoa decide, nada é aplicado sozinho. */
  conflito: boolean
  /** Já existe uma preferência diferente salva: a sugestão não a substitui sem a pessoa marcar. */
  jaDefinido: EstadoPreferencia | null
}

const chaveEscopo = (e: EscopoPreferencia) => (e.tipo === 'global' ? 'g' : e.tipo === 'materia' ? `m:${e.materiaId}` : `t:${e.materiaId}:${e.n}`)

/** Sugestões de configuração a partir das respostas. Só sugere: a pessoa confirma, edita ou recusa cada uma. "Não sei" e "nenhuma" não geram nada. */
export function sugestoesDoQuestionario(p: PerfilAprendizagem): SugestaoDePreferencia[] {
  const mapa = new Map<string, SugestaoDePreferencia>()
  for (const q of PERGUNTAS) {
    const r = p.respostas[q.id]
    if (!r || r.nenhuma || r.naoSei) continue
    if (q.efeito !== 'preferencial' && q.efeito !== 'aceito' && q.efeito !== 'bloqueado') continue
    const estado: EstadoPreferencia = q.efeito
    const escopos: EscopoPreferencia[] = q.porMateria ? (r.materias ?? []).map((materiaId) => ({ tipo: 'materia' as const, materiaId })) : [{ tipo: 'global' }]
    for (const opcao of r.opcoes) {
      const def = OPCOES_QUESTIONARIO[opcao]
      if (!def) continue
      for (const metodoId of def.metodos) {
        for (const escopo of escopos) {
          const chave = `${metodoId}|${chaveEscopo(escopo)}`
          const motivo = `${q.texto.replace(/\?$/, '')}: ${def.rotulo.toLowerCase()}`
          const atual = mapa.get(chave)
          if (!atual) mapa.set(chave, { chave, metodoId, estado, escopo, porque: [motivo], conflito: false, jaDefinido: null })
          else {
            atual.porque.push(motivo)
            if (atual.estado !== estado) {
              atual.conflito = true
              // Em conflito fica a restrição, mas só se a pessoa marcar: o app não bloqueia nada por uma resposta ambígua.
              atual.estado = atual.estado === 'bloqueado' || estado === 'bloqueado' ? 'bloqueado' : atual.estado
            } else if (estado === 'preferencial') atual.estado = 'preferencial'
          }
        }
      }
    }
  }
  // Preferencial vence aceito (a mesma pessoa citou o método mais de uma vez como bom).
  return [...mapa.values()].map((s) => {
    const existente = p.preferencias.find((x) => x.metodoId === s.metodoId && mesmoEscopo(x.escopo, s.escopo))
    return { ...s, jaDefinido: existente && existente.estado !== s.estado ? existente.estado : null }
  })
}

/** Sugestões que ficam marcadas de saída: as sem conflito e sem preferência diferente já salva. */
export const sugestaoMarcadaPorPadrao = (s: SugestaoDePreferencia): boolean => !s.conflito && s.jaDefinido === null

/** Aplica só as sugestões escolhidas. Também grava o limite de teoria e os contextos de áudio das respostas, se a pessoa quiser. */
export function aplicarSugestoes(p: PerfilAprendizagem, sugestoes: SugestaoDePreferencia[], agora: string): PerfilAprendizagem {
  let n = p
  for (const s of sugestoes) n = definirPreferencia(n, s.metodoId, s.estado, agora, s.escopo)
  return n
}

/** Limite de teoria e contextos de áudio que as respostas indicam (para a pessoa confirmar). */
export function ajustesDasRespostas(p: PerfilAprendizagem): { limiteTeoriaMin: number | null; contextosAudio: ContextoExecucao[] } {
  const t = p.respostas['teoria-tempo']
  const min = t && !t.nenhuma && !t.naoSei && t.opcoes[0] ? Number(t.opcoes[0]) : NaN
  const a = p.respostas['audio-onde']
  const validos = new Set<string>(CONTEXTOS.map((c) => c.id))
  return {
    limiteTeoriaMin: Number.isFinite(min) && min > 0 ? min : null,
    contextosAudio: a && !a.nenhuma && !a.naoSei ? (a.opcoes.filter((o) => validos.has(o)) as ContextoExecucao[]) : [],
  }
}

export function aplicarAjustesDasRespostas(p: PerfilAprendizagem, agora: string): PerfilAprendizagem {
  const a = ajustesDasRespostas(p)
  return toca(p, agora, { ...(a.limiteTeoriaMin !== null ? { limiteTeoriaMin: a.limiteTeoriaMin } : {}), ...(a.contextosAudio.length ? { contextosAudio: a.contextosAudio } : {}) })
}

// ---------------------------------------------------------------- preset opcional de exemplo

export interface PresetDePerfil {
  id: string
  nome: string
  descricao: string
  preferencias: { metodoId: string; estado: EstadoPreferencia }[]
  limiteTeoriaMin: number | null
  tempoPadraoMin: number | null
  contextosAudio: ContextoExecucao[]
  experimentacao: boolean
}

const ids = (...x: string[]) => x

function doPreset(estado: EstadoPreferencia, metodos: string[]) {
  return metodos.map((metodoId) => ({ metodoId, estado }))
}

/**
 * Preset de exemplo para quem aprende sobretudo por áudio, vídeo curto e questões. É só um ponto de partida que a pessoa
 * escolhe aplicar: nenhuma conta nasce com ele, e o algoritmo não o conhece (usa as mesmas regras de qualquer perfil).
 */
export const PRESETS: PresetDePerfil[] = [
  {
    id: 'exemplo-audio-video-questoes',
    nome: 'Exemplo: áudio, vídeo curto e questões',
    descricao: 'Para quem aprende melhor ouvindo e resolvendo questões, estuda em janelas curtas e não gosta de produzir resumos ou mapas.',
    preferencias: [
      ...doPreset('preferencial', ids('aud-audiobook', 'aud-aula-audio', 'aud-revisao', 'teo-video-curta', 'que-comentadas', 'que-ineditas', 'teo-exemplos-resolvidos', 'pra-exercicio', 'teo-exemplos-analogias', 'que-refazer-erros', 'vis-diagrama', 'vis-tabela', 'vis-esquema', 'vis-sketchnote')),
      ...doPreset('aceito', ids('teo-pdf-curto', 'teo-documentacao', 'teo-legislacao', 'que-mini-simulado', 'que-simulado', 'que-cronometradas')),
      ...doPreset('experimentar', ids('ati-recordacao-oral', 'aud-autoexplicacao-oral', 'ati-feynman-oral', 'ati-intercalado', 'aud-gravar-explicacao')),
      ...doPreset('bloqueado', ids('ati-flashcards', 'teo-pdf-extenso', 'teo-video-longa', 'teo-resumo-escrito', 'pro-mapa-mental')),
    ],
    limiteTeoriaMin: 30,
    tempoPadraoMin: 15,
    contextosAudio: ['caminhada', 'academia', 'tarefas', 'passageiro'],
    experimentacao: true,
  },
]

export interface PrevisaoDoPreset {
  /** O que muda para cada método: de qual estado para qual. */
  mudancas: { metodoId: string; de: EstadoPreferencia; para: EstadoPreferencia }[]
  /** Métodos que a pessoa já tinha definido diferente: ficam como estão, a menos que escolha substituir. */
  preservadas: { metodoId: string; atual: EstadoPreferencia; preset: EstadoPreferencia }[]
  limiteTeoriaMin: { de: number | null; para: number | null } | null
}

/** Mostra o que o preset faria, sem mudar nada. */
export function preverPreset(p: PerfilAprendizagem, preset: PresetDePerfil, substituir: boolean): PrevisaoDoPreset {
  const mudancas: PrevisaoDoPreset['mudancas'] = []
  const preservadas: PrevisaoDoPreset['preservadas'] = []
  for (const x of preset.preferencias) {
    const de = estadoDoMetodo(p, x.metodoId).origem === 'global' ? estadoDoMetodo(p, x.metodoId).estado : 'neutro'
    if (de === x.estado) continue
    if (de !== 'neutro' && !substituir) preservadas.push({ metodoId: x.metodoId, atual: de, preset: x.estado })
    else mudancas.push({ metodoId: x.metodoId, de, para: x.estado })
  }
  const lim = preset.limiteTeoriaMin !== null && (p.limiteTeoriaMin === null || substituir) && p.limiteTeoriaMin !== preset.limiteTeoriaMin ? { de: p.limiteTeoriaMin, para: preset.limiteTeoriaMin } : null
  return { mudancas, preservadas, limiteTeoriaMin: lim }
}

/**
 * Aplica o preset ao perfil. Por padrão só preenche o que ainda está sem preferência: o que a pessoa já definiu fica.
 * Só o perfil que está sendo editado muda.
 */
export function aplicarPreset(p: PerfilAprendizagem, preset: PresetDePerfil, agora: string, substituir = false): PerfilAprendizagem {
  const previsao = preverPreset(p, preset, substituir)
  let n = p
  for (const m of previsao.mudancas) n = definirPreferencia(n, m.metodoId, m.para, agora)
  const limiteTeoriaMin = previsao.limiteTeoriaMin ? previsao.limiteTeoriaMin.para : n.limiteTeoriaMin
  const tempoPadraoMin = n.tempoPadraoMin === null || substituir ? (preset.tempoPadraoMin ?? n.tempoPadraoMin) : n.tempoPadraoMin
  const contextosAudio = n.contextosAudio.length && !substituir ? n.contextosAudio : preset.contextosAudio
  return { ...n, limiteTeoriaMin, tempoPadraoMin, contextosAudio, experimentacao: { ...n.experimentacao, ativa: n.experimentacao.ativa || preset.experimentacao }, presetAplicado: { id: preset.id, em: agora }, atualizadoEm: agora }
}

// ---------------------------------------------------------------- exportar e importar só as preferências

export const FORMATO_PREFERENCIAS = 'buda-preferencias'

export interface ArquivoDePreferencias {
  formato: typeof FORMATO_PREFERENCIAS
  versao: 1
  criadoEm: string
  preferencias: PreferenciaMetodo[]
  personalizados: Metodo[]
  ajustes: Record<string, AjusteDeMetodo>
  experimentacao: PerfilAprendizagem['experimentacao']
  limiteTeoriaMin: number | null
  tempoPadraoMin: number | null
  contextosAudio: ContextoExecucao[]
}

/** Só preferências e catálogo próprio: nenhuma evidência, resultado, registro ou dado do plano sai por aqui. */
export function exportarPreferencias(p: PerfilAprendizagem, agora: string): ArquivoDePreferencias {
  return {
    formato: FORMATO_PREFERENCIAS,
    versao: 1,
    criadoEm: agora,
    preferencias: p.preferencias,
    personalizados: p.personalizados,
    ajustes: p.ajustes,
    experimentacao: p.experimentacao,
    limiteTeoriaMin: p.limiteTeoriaMin,
    tempoPadraoMin: p.tempoPadraoMin,
    contextosAudio: p.contextosAudio,
  }
}

const ESTADOS_VALIDOS = new Set<string>(ESTADOS_PREFERENCIA.map((e) => e.id))

export type LeituraDePreferencias = { ok: true; arquivo: ArquivoDePreferencias; avisos: string[] } | { ok: false; erro: string }

/** Lê e valida o texto de um arquivo de preferências. Nada é aplicado aqui: a pessoa vê a prévia e confirma. */
export function lerPreferencias(texto: string): LeituraDePreferencias {
  let bruto: unknown
  try {
    bruto = JSON.parse(texto)
  } catch {
    return { ok: false, erro: 'Este arquivo não é um JSON válido.' }
  }
  const a = bruto as Partial<ArquivoDePreferencias> | null
  if (!a || a.formato !== FORMATO_PREFERENCIAS) return { ok: false, erro: 'Este arquivo não é uma exportação de preferências do app.' }
  if (a.versao !== 1) return { ok: false, erro: 'Esta exportação é de uma versão que este app não conhece.' }
  if (!Array.isArray(a.preferencias)) return { ok: false, erro: 'Faltam as preferências no arquivo.' }
  const avisos: string[] = []
  const validas = a.preferencias.filter((x): x is PreferenciaMetodo => !!x && typeof x.metodoId === 'string' && ESTADOS_VALIDOS.has(x.estado) && !!x.escopo && typeof x.escopo.tipo === 'string')
  if (validas.length < a.preferencias.length) avisos.push(`${a.preferencias.length - validas.length} preferência(s) inválida(s) foram ignoradas.`)
  const personalizados = (Array.isArray(a.personalizados) ? a.personalizados : []).filter((m): m is Metodo => !!m && typeof m.id === 'string' && /^u-\d+$/.test(m.id) && typeof m.nome === 'string')
  return {
    ok: true,
    avisos,
    arquivo: {
      formato: FORMATO_PREFERENCIAS,
      versao: 1,
      criadoEm: typeof a.criadoEm === 'string' ? a.criadoEm : '',
      preferencias: validas,
      personalizados,
      ajustes: a.ajustes && typeof a.ajustes === 'object' ? a.ajustes : {},
      experimentacao: a.experimentacao && typeof a.experimentacao.ativa === 'boolean' ? { ativa: a.experimentacao.ativa, parcela: Math.min(0.5, Math.max(0, Number(a.experimentacao.parcela) || PARCELA_EXPERIMENTACAO_PADRAO)) } : { ativa: false, parcela: PARCELA_EXPERIMENTACAO_PADRAO },
      limiteTeoriaMin: typeof a.limiteTeoriaMin === 'number' && a.limiteTeoriaMin > 0 ? a.limiteTeoriaMin : null,
      tempoPadraoMin: typeof a.tempoPadraoMin === 'number' && a.tempoPadraoMin > 0 ? a.tempoPadraoMin : null,
      contextosAudio: Array.isArray(a.contextosAudio) ? a.contextosAudio.filter((c) => CONTEXTOS.some((x) => x.id === c)) : [],
    },
  }
}

/**
 * Traz as preferências de um arquivo para este perfil, só quando a pessoa pede. Preferências em escopo de matéria ou tópico
 * ficam de fora (os ids são de outro plano); métodos próprios com o mesmo id de outro já existente ganham um id novo.
 */
export function importarPreferencias(p: PerfilAprendizagem, a: ArquivoDePreferencias, agora: string): PerfilAprendizagem {
  let n = p
  const renomeado = new Map<string, string>()
  for (const m of a.personalizados) {
    const existe = n.personalizados.find((x) => x.id === m.id)
    if (existe && existe.nome === m.nome) continue
    const r = adicionarMetodo(n, { nome: m.nome, familia: m.familia, formato: m.formato, tecnica: m.tecnica, descricao: m.descricao, recursos: m.recursos, minMin: m.minMin, sugMin: m.sugMin, teoria: m.teoria }, agora)
    n = r.perfil
    renomeado.set(m.id, r.id)
  }
  for (const x of a.preferencias) {
    if (x.escopo.tipo !== 'global') continue
    const id = renomeado.get(x.metodoId) ?? x.metodoId
    if (!IDS_BASE.has(id) && !n.personalizados.some((m) => m.id === id)) continue
    n = definirPreferencia(n, id, x.estado, agora)
  }
  for (const [id, aj] of Object.entries(a.ajustes)) {
    if (IDS_BASE.has(id)) n = ajustarMetodo(n, id, aj, agora)
  }
  return { ...n, experimentacao: a.experimentacao, limiteTeoriaMin: a.limiteTeoriaMin, tempoPadraoMin: a.tempoPadraoMin, contextosAudio: a.contextosAudio, atualizadoEm: agora }
}
