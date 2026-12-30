// Navegação em cinco áreas (redesign, etapa 2). Só reagrupa: toda rota que existia continua respondendo.
// A lista abaixo é a fonte única do menu lateral, da barra do celular, do submenu da área e da busca.

export type AreaId = 'hoje' | 'estudar' | 'desempenho' | 'estrategia' | 'configuracoes'

export interface ItemNav {
  rota: string
  nome: string
  descricao: string
  /** Fora do submenu (tela aberta por link de outra), mas ainda pertence à área. */
  oculto?: boolean
}

export interface Area {
  id: AreaId
  nome: string
  /** Rótulo da barra do celular. */
  curto: string
  /** Para onde a área leva ao tocar nela. */
  entrada: string
  itens: ItemNav[]
}

export const AREAS: Area[] = [
  {
    id: 'hoje',
    nome: 'Hoje',
    curto: 'Hoje',
    entrada: '/',
    itens: [
      { rota: '/', nome: 'Hoje', descricao: 'O próximo estudo e o plano do dia' },
      { rota: '/atencao', nome: 'O que pede atenção', descricao: 'Matérias paradas ou atrasadas no ciclo', oculto: true },
    ],
  },
  {
    id: 'estudar',
    nome: 'Estudar',
    curto: 'Estudar',
    entrada: '/giro',
    itens: [
      { rota: '/giro', nome: 'Ciclo', descricao: 'A semana, matéria por matéria' },
      { rota: '/materias', nome: 'Matérias', descricao: 'Matérias, tópicos e registros' },
      { rota: '/registrar', nome: 'Questões', descricao: 'Log de questões resolvidas' },
      { rota: '/revisao', nome: 'Revisão', descricao: 'Fila de teoria para revisar' },
      { rota: '/erros', nome: 'Erros', descricao: 'Caderno de erros do Tec' },
      { rota: '/recuperacao', nome: 'Recuperação', descricao: 'Plano para cada ponto fraco, a partir da causa dos erros' },
    ],
  },
  {
    id: 'desempenho',
    nome: 'Desempenho',
    curto: 'Desempenho',
    entrada: '/painel',
    itens: [
      { rota: '/painel', nome: 'Painel', descricao: 'Gráficos de questões e acerto' },
      { rota: '/saude', nome: 'Saúde da preparação', descricao: 'Cobertura, domínio, revisões, erros e nota, com o que fazer em cada problema' },
      { rota: '/evolucao', nome: 'Evolução', descricao: 'Acerto, retenção, revisões e nota: o que mudou de um período para o outro' },
      { rota: '/raio-x', nome: 'Raio-X', descricao: 'Seu acerto em cada tópico, do pior ao melhor' },
      { rota: '/simulados', nome: 'Simulados', descricao: 'Provas completas e evolução' },
      { rota: '/nota-simulada', nome: 'Nota simulada', descricao: 'Sua nota na prova e o que mais a faria subir' },
      { rota: '/eficacia-metodos', nome: 'Eficácia dos métodos', descricao: 'O que mudou no seu acerto depois de cada método de estudo' },
      { rota: '/historico', nome: 'Histórico', descricao: 'Sessões dia a dia e ciclos fechados' },
    ],
  },
  {
    id: 'estrategia',
    nome: 'Estratégia',
    curto: 'Estratégia',
    entrada: '/central',
    itens: [
      { rota: '/central', nome: 'Central de Inteligência', descricao: 'Prioridades, tendências das provas, editais, retificações e a incidência que fundamenta o plano' },
      { rota: '/edital', nome: 'Edital', descricao: 'Edital verticalizado' },
      { rota: '/pontos-da-prova', nome: 'Pontos da prova', descricao: 'Quantas questões cada tópico deve ter na prova' },
      { rota: '/matriz-assuntos', nome: 'Matriz de assuntos', descricao: 'Onde investir: incidência × domínio de cada assunto (agora em Central de Inteligência, aba Prioridades)', oculto: true },
      { rota: '/fontes', nome: 'Central de Fontes', descricao: 'O que falta coletar, importar fontes, ligar ao edital e ativar o cálculo, em passos' },
      { rota: '/importar', nome: 'Edital por IA externa e provas', descricao: 'Importar edital e provas: assistente com prompt para IA externa e resposta colada de volta' },
    ],
  },
  {
    id: 'configuracoes',
    nome: 'Configurações',
    curto: 'Ajustes',
    entrada: '/configuracao',
    itens: [
      { rota: '/configuracao', nome: 'Configuração', descricao: 'Horas, matérias, provas e metas' },
      { rota: '/concursos', nome: 'Concursos', descricao: 'Estudar vários concursos juntos: assuntos em comum e onde estudar primeiro' },
      { rota: '/planos', nome: 'Planos', descricao: 'Um plano de estudo por edital' },
      { rota: '/perfil-aprendizagem', nome: 'Perfil de aprendizagem', descricao: 'Como você prefere estudar: métodos preferidos, aceitos e bloqueados' },
      { rota: '/equivalencias', nome: 'Tec × edital', descricao: 'Tópicos do Tec ligados aos itens do edital' },
      { rota: '/tec-planilha', nome: 'Planilha do Tec', descricao: 'Importar a planilha exportada do Tec, somando só a diferença' },
      { rota: '/conta', nome: 'Conta', descricao: 'Login, sincronização, aparência, backup e zerar registros' },
    ],
  },
]

/** Todas as rotas que o app responde (menos o redirecionamento do `*`). */
export const ROTAS: string[] = AREAS.flatMap((a) => a.itens.map((i) => i.rota))

/** Área a que uma rota pertence; rota desconhecida cai em Hoje (é para onde o app a redireciona). */
export function areaDaRota(caminho: string): Area {
  const limpo = caminho.length > 1 ? caminho.replace(/\/+$/, '') : caminho
  return AREAS.find((a) => a.itens.some((i) => i.rota === limpo)) ?? AREAS[0]
}

/** Itens que aparecem no submenu da área. Hoje não tem submenu: a tela é uma só. */
export function submenuDaArea(area: Area): ItemNav[] {
  const itens = area.itens.filter((i) => !i.oculto)
  return itens.length > 1 ? itens : []
}

/** Item de menu da rota (nome e descrição), se existir. */
export function itemDaRota(caminho: string): { area: Area; item: ItemNav } | null {
  for (const a of AREAS) {
    const item = a.itens.find((i) => i.rota === caminho)
    if (item) return { area: a, item }
  }
  return null
}
