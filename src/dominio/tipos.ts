// Modelo de dados do app. Espelha as abas da planilha "Método do Buda":
// Formulário inicial + Configuração inicial (parâmetros e matérias),
// Diário (giro atual), Histórico (giros fechados) e Revisão (fila de teoria).

import type { CriterioProvas, ProvaAnterior } from './provasAnteriores'
import type { DadosCentral } from './central'
import type { QuadroConcurso } from './quadroConcurso'

export interface FotoDaRetiradaDeProvas {
  /** Quando saiu (ISO) e até que dia o Desfazer vale (AAAA-MM-DD). */
  em: string
  ate: string
  resumo: string
  /** As provas como estavam (inclusive a "sem dados" derivada de estado antigo). */
  provas: ProvaAnterior[]
  /** O estado antigo não tinha a lista de provas (só a incidência dos itens). */
  legado: boolean
  /** Incidência dos itens antes da retirada (nº do item). */
  itens: Record<number, { incid?: number; pct?: number }>
}

export type NivelExperiencia = 'Iniciante' | 'Intermediário' | 'Avançado'
export type NivelMateria = 'Facilidade' | 'Dificuldade' | 'Lei seca'
export type Incidencia = 'Altíssima' | 'Alta' | 'Moderada' | 'Baixa' | 'Baixíssima' | ''
export type StatusTopico = 'Não compreendido' | 'Parcialmente compreendido' | 'Compreendido'

export interface Prova {
  id: string
  nome: string
  banca: string
  data: string // AAAA-MM-DD; vazia = pré-edital (edital ainda não saiu)
}

/** Tipos de dia para hoje (só hoje; a rotina da semana não muda). */
export type TipoDeDia = 'cheio' | 'normal' | 'tranquilo' | 'sem'

export interface Parametros {
  /** Minutos de cada tipo de dia (ausente = 60, 120 e 180). */
  tiposDeDia?: { cheio: number; normal: number; tranquilo: number }
  concurso: string
  /** Horas disponíveis em cada dia da semana, de segunda (0) a domingo (6). */
  horasSemana: number[]
  nivel: NivelExperiencia
  minPorInedita: number
  minPorErro: number
  minPorRevisao: number // duração de uma sessão de teoria (para contar tópicos)
  metaAcerto: number // 0 a 1
  /** Multiplicadores de dedicação por nível da matéria. */
  multFacilidade: number
  multDificuldade: number
  /** Sem horas fixas por semana: os dias valem como o tempo desejado para fechar o giro (só muda os textos). */
  giroLivre?: boolean
  /** Tempo total do giro (min). null = automático (horas da semana × 60). */
  tempoGiroManual: number | null
  /** Divisão do tempo (0 a 1): as três somam 1. */
  pctErros: number
  pctIneditas: number
  pctRevisao: number
  /** Parte do tempo de inéditas que vai para o núcleo (o resto é cauda). */
  pctNucleo: number
  tamanhoBloco: number // só para estimar questões a partir dos minutos
  espacamentoRevisao: number // posições no ciclo
  /** Refaz a ordem do ciclo intercalando fáceis e difíceis a cada giro novo (padrão: sim). */
  intercalarNoGiro?: boolean
  /** Minutos para o dia contar na constância (desde a v9). */
  minConstancia: number
  /** Quantos dias de folga por semana não quebram a sequência (ausente = 1). */
  folgasPorSemana?: number
  /** Dias depois do estudo para as revisões agendadas (desde a v9). */
  intervalosRevisao: number[]
  /** Mínimo, ideal e máximo da semana do caderno de erros, à mão (min). null/ausente = automático. */
  metasErros?: FaixaMeta | null
  /** Mínimo, ideal e máximo da semana da revisão, à mão (min). null/ausente = automático. */
  metasRevisao?: FaixaMeta | null
  /** Link do caderno de erros (todas as matérias juntas). */
  linkCadernoErros?: string
  /** Avisa quando uma matéria do giro fica esse número de dias sem estudo (ausente = 7). */
  diasMateriaParada?: number | null
  /** Reta final: nas últimas semanas antes da prova, mais erros, revisão e simulado (ausente = ligada). */
  retaFinal?: boolean
  /** Quantos dias antes da prova a reta final começa (ausente = 21). */
  diasRetaFinal?: number
  /** Quanto cada critério ajusta a prioridade dos assuntos, de 0 a 1 (ausente = 0: o plano segue só o ganho de pontos por hora). */
  criteriosPrioridade?: Partial<Record<'confianca' | 'recorrentes' | 'semEstudar' | 'proximidade' | 'deficit' | 'fundamento', number>>
  /** Quanto vale, no domínio estimado, um acerto de chute (padrão 0,5) e um acerto em questão refeita (padrão 1: igual às inéditas). */
  pesosDiagnostico?: { chute?: number; refeita?: number; retencao?: number; velocidade?: number }
}

/** Três tempos da semana, em minutos. */
export interface FaixaMeta {
  minimo: number
  ideal: number
  maximo: number
}

export interface Materia {
  id: string
  nome: string
  entraNoGiro: boolean
  /** Nível manual. Com nivelAuto, o app usa o acerto no Log (≥ 70% = Facilidade). */
  nivel: NivelMateria
  nivelAuto: boolean
  /** Núcleo + cauda (cadernos separados) ou caderno único. */
  temCauda: boolean
  /** Peso no edital: questões na prova (se souber) ou itens do edital, vezes o peso do bloco. */
  itensEdital: number
  pesoBloco: number // Conhecimentos Gerais = 1, Específicos = 2
  questoesProva: number | null
  /**
   * De onde veio `questoesProva`: 'edital' e 'digitado' o "Recalcular tudo" nunca mexe; 'estimado' foi o app que previu.
   * Ausente = não se sabe (dado anterior a este campo): o "Recalcular tudo" pergunta antes de trocar.
   */
  questoesOrigem?: 'edital' | 'digitado' | 'estimado'
  /** Links dos cadernos (Tec ou outro site). Sem cauda, o do núcleo é o caderno único. */
  cadernos?: CadernosMateria
  /** Total de questões, etapas e marcos de cada caderno. */
  progresso?: Partial<Record<ParteCaderno, ProgressoCaderno>>
}

export interface CadernosMateria {
  nucleo?: string
  cauda?: string
}

/** Parte da matéria que tem caderno de questões (a raiz é o `nucleo`; os ramos, a `cauda`). */
export type ParteCaderno = 'nucleo' | 'cauda'

/** Um marco (25, 50, 75 ou 100%) já batido, com o acerto até ali para comparar os trechos. */
export interface MarcoBatido {
  pct: 25 | 50 | 75 | 100
  feitas: number
  acertos: number
  em: string // AAAA-MM-DD
  resgatado: boolean
}

/** Etapas e marcos de um caderno de questões. Sem `total`, o caderno fica sem etapas. */
export interface ProgressoCaderno {
  total?: number
  /** Questões por etapa (padrão 30). */
  etapa?: number
  /** Recompensa de cada marco (25, 50, 75 e 100%). Vazio ou ausente = a sugerida. */
  recompensas?: string[]
  /** Número do caderno no Tec, guardado na leitura. */
  tecId?: string
  /** Última leitura do Tec: resolvidas e acertos do caderno inteiro até essa data. */
  tecResolvidas?: number
  tecAcertos?: number
  tecEm?: string
  marcos?: MarcoBatido[]
}

/** Minutos estudados numa matéria no giro atual. */
export interface MarcacaoMateria {
  nucleo: number
  cauda: number
  revisao: number
  /** Aula ou áudio: conta no tempo da matéria, fora da divisão núcleo/cauda. Ausente nos estados antigos. */
  aula?: number
}

export interface GiroAtual {
  numero: number
  inicio: string // AAAA-MM-DD
  ordem: string[] // ids de matéria, na ordem do ciclo
  marcacoes: Record<string, MarcacaoMateria>
  errosMin: number // caderno de erros, minutos no giro (semana)
}

export interface GiroFechado {
  numero: number
  inicio: string // '' quando a planilha não registra (giro 1)
  fechamento: string
  totalMaterias: number
  concluidas?: number // matérias com as inéditas do giro feitas
  // Fechados pelo app até a v7 (metas em questões).
  feitas?: number
  meta?: number
  materiasComErros?: number
  materiasComRevisao?: number
  // Fechados pelo app a partir da v8 (metas em minutos).
  minutos?: number
  metaMinutos?: number
  errosMin?: number
  revisaoMin?: number
  // Vindos da aba Histórico da planilha: dias com caderno de erros e com revisão.
  diasErros?: number
  diasRevisao?: number
}

export interface TopicoRevisao {
  id: string
  materia: string
  topico: string
  observacao: string
  incidencia: Incidencia
  acumulado: number | null // 0 a 1
  status: StatusTopico
  recorrente: boolean
  entrouEm?: string // AAAA-MM-DD
  concluidoEm?: string // quando virou Compreendido
  concluidoNoGiro?: number // para a regra "só volta depois de 2 giros"
  saiuComAcerto?: number // saiu sozinho da fila ao chegar a 70% (0 a 1)
  fixoNaFila?: boolean // posto (ou devolvido) à mão já com 70%+: não sai sozinho
}

export interface Lembrete {
  id: string
  nome: string
  nota: string
  feito: boolean
}

/** Uma linha da aba Logs Questões. */
export interface LogQuestao {
  id: string
  data: string // AAAA-MM-DD
  materiaId: string
  topico: string // nome do filtro do Tec
  resolvidas: number
  acertos: number
  obs: string
  /** Caderno da matéria a que as questões pertencem (ausente = raiz / caderno único). */
  parte?: ParteCaderno
  /** Nome da matéria no plano de onde a linha veio (histórico trazido para um plano novo). */
  materiaNome?: string
  /** Quantas das questões já tinham sido resolvidas antes (refeitas). Ausente = não informado: o app não supõe nada. */
  refeitas?: number
  /** Acertos entre as refeitas (só com `refeitas`). */
  acertosRefeitas?: number
  /** Feito fora do Tec: a leitura e a planilha do Tec não descontam esta linha. */
  foraDoTec?: boolean
  /** Parte desta linha manual que a leitura ou a planilha do Tec já descontou (acertos, erros), para não descontar de novo. */
  descontadoTec?: [number, number]
  /** Quantos dos acertos foram chute (opcional). Ausente = não informado: o app não supõe nada. */
  chutes?: number
  /** Banca das questões (opcional). Ausente = não informada. */
  banca?: string
}

/** Acerto acumulado de uma matéria em outro plano, só para balancear (Facilidade × Dificuldade). */
export interface BaseHistorica {
  materia: string // nome
  resolvidas: number
  acertos: number
}

/** Aba Erros Tec: foto da última leitura do caderno de erros do Tec Concursos. */
export interface ErrosTec {
  leitura: string // AAAA-MM-DD
  /** 'planilha' = montado dos erros da planilha do Tec (sem recorrentes nem refeitas); ausente = leitura do caderno. */
  origem?: 'planilha'
  materias: {
    materiaId: string
    noCaderno: number
    pctProva: number | null // peso da matéria na prova (0 a 1); null = sem peso de TI
    recorrentes: number
    acertoRefazer: number | null
  }[]
  topicos: {
    materiaId: string
    topico: string
    noCaderno: number
    refeitasAcertos: number
    refeitasErros: number
    recorrentes: number
    incidencia: Incidencia
  }[]
}

/** 'Ambos' ou '' = cai em todos os concursos; 'Só X' (ou só 'X') = só no concurso X. */
export type ConcursoEdital = string
export interface ItemEdital {
  n: number
  bloco: string // Gerais, Específicos, Discursiva ('' quando importado)
  materiaId: string
  item: string
  edital: ConcursoEdital
  /** Vindos do assistente de importação (opcionais nos editais antigos). */
  nivel?: number // 1 = tópico, 2 = subtópico
  relev?: number | null // relevância 0 a 5
  incid?: number // questões contadas nas provas anteriores / no Tec
  pct?: number // parte do item na matéria (0 a 1)
}
export type StatusEdital = 'Não visto' | 'Teoria' | 'Questões' | 'Revisado'

/** Frente de uma sessão de estudo: questões do núcleo, da cauda, revisão de teoria, caderno de erros ou aula/áudio. */
export type FrenteSessao = 'nucleo' | 'cauda' | 'revisao' | 'erros' | 'aula'

/** Uma sessão de estudo registrada (pela folha Registrar ou pelo modo foco), com data. */
export interface SessaoEstudo {
  id: string
  data: string // AAAA-MM-DD
  materiaId: string | null // null = caderno de erros (todas as matérias)
  frente: FrenteSessao
  minutos: number
  topico: string
  obs: string
  origem: 'registro' | 'foco' | 'giro' // giro = +5/−5 na tela Giro ou minutos antigos que ganharam data
  giro: number // giro em que somou (0 = antes do giro atual, só fica no histórico)
  /** Sessão do modo foco que gerou este registro (evita gravar a mesma sessão duas vezes). Ausente nos registros antigos e nos manuais. */
  focoId?: string
}

export interface EstadoApp {
  versao: 10
  atualizadoEm: string // ISO
  /** Identifica o plano de estudo (um por edital). Ausente nos estados antigos: o app gera ao abrir. */
  planoId?: string
  criadoEm?: string // AAAA-MM-DD
  /** Plano guardado em espera: fica de fora do foco, nunca é o plano ativo e nada dele mexe nos outros. Ausente = normal. */
  emEspera?: boolean
  /** Acerto trazido de outro plano só para balancear as matérias (sem copiar o Log). */
  historicoBase?: BaseHistorica[]
  /**
   * Provas anteriores guardadas uma a uma, com a ficha (banca, cargo, data…) e as questões por item do edital.
   * Ausente = as contagens já somadas viram "sem dados da prova" quando for preciso (ver provasDoEstado).
   */
  provasAnteriores?: ProvaAnterior[]
  /** Filtros e pesos que valem para o plano (a incidência dos itens é derivada deles). Ausente = todas as provas, peso igual. */
  criterioProvas?: CriterioProvas
  /** Item que só cai num concurso do plano e usa a incidência de um item parecido de outro (nº do item → ligação). Ver emprestimos.ts. */
  incidenciaEmprestada?: Record<number, import('./emprestimos').EmprestimoDeIncidencia>
  /** Escolhas da pessoa para assuntos de prova sem item no edital (chave = assunto normalizado). Valem nas próximas provas do plano. */
  decisoesAssuntos?: Record<string, import('./naoMapeadas').DecisaoDeAssunto>
  /** Tendência por padrão: o aviso de impacto da primeira vez já foi visto em (AAAA-MM-DD). */
  tendencia?: { avisoVisto?: string }
  /** Central de Inteligência: histórico de atualizações e versões do edital. Ausente = nada registrado ainda. */
  central?: DadosCentral
  /** Foto do que o último "Recalcular tudo" trocou, para desfazer. Ausente = nada para desfazer. */
  ultimoRecalculo?: import('./recalcular').FotoDoRecalculo
  /** Foto da última retirada de todas as provas, para desfazer até `ate`. Ausente = nada para desfazer. */
  ultimaRetiradaDeProvas?: FotoDaRetiradaDeProvas
  /** Foto das fontes (séries, árvores, lotes, roteiro) antes de "Refazer as fontes", para desfazer até `ate`. Ausente = nada para desfazer. */
  ultimaRefacaoDeFontes?: import('./fontes/refazer').FotoDeRefazerFontes
  /** Quadro de prova, regras, versão do edital e conclusão de cada concurso do plano (nome do concurso → quadro). Ausente = um quadro só para o plano. */
  quadros?: Record<string, QuadroConcurso>
  parametros: Parametros
  provas: Prova[]
  materias: Materia[]
  giro: GiroAtual
  historico: GiroFechado[]
  revisao: TopicoRevisao[]
  lembretes: Lembrete[]
  log: LogQuestao[]
  errosTec: ErrosTec
  editalItens: ItemEdital[]
  edital: Record<string, StatusEdital> // nº do item → status (ausente = Não visto)
  importacoes: string[] // lotes da leitura do Tec já aplicados (os mais recentes)
  /** Totais do Tec já contados por matéria + tópico ([acertos, erros]); ponto de partida da planilha exportada. */
  tecBase?: Record<string, [number, number]>
  tecPlanilhaEm?: string // AAAA-MM-DD da última planilha do Tec importada
  /** Tópico do Tec (chave matéria|tópico) → item do edital confirmado à mão ou pela IA. */
  equivalencias?: Record<string, { n: number; item: string; origem: 'manual' | 'ia'; outros?: { n: number; item: string }[]; rejeitada?: boolean }>
  /** Horas só de hoje; `tipo` quando vieram de um tipo de dia (cheio, normal, tranquilo ou sem disponibilidade). */
  horasHoje: { data: string; horas: number; tipo?: TipoDeDia } | null
  /** Dias marcados como folga (AAAA-MM-DD): não quebram a sequência de constância. */
  folgas?: string[]
  /** Ordem dos blocos de cada tela, escolhida arrastando (tela → ids dos blocos). Ausente = ordem padrão. */
  layouts?: Record<string, string[]>
  /** Largura escolhida de cada bloco (tela → bloco → tela inteira ou meia tela). Ausente = a padrão do bloco. */
  larguras?: Record<string, Record<string, 'cheia' | 'meia'>>
  /** Blocos tirados de cada tela (tela → ids). Voltam pelo modo Organizar. */
  ocultos?: Record<string, string[]>
  /** Blocos de outras telas colocados em cada tela (tela → ids do catálogo). */
  extras?: Record<string, string[]>
  sessoes: SessaoEstudo[] // desde a v9; os minutos de antes estão só nos giros
  agendadas: RevisaoAgendada[] // revisões com data marcada (desde a v9)
  simulados: Simulado[] // desde a v9
  anotacoes: Record<string, string> // 'geral' ou id da matéria → texto (desde a v9)
  /** Regras de pontuação do edital para a Nota simulada (ausente = padrão). */
  notaSimulada?: RegrasNota
  /** "Parei em" de cada matéria (id → onde retomar). Ausente = nada anotado. */
  pareiEm?: Record<string, ParouEm>
  /** Desafios do ciclo, do mais antigo ao mais novo; o último é o atual. Ausente = nenhum ainda. */
  desafios?: DesafioCiclo[]
  /** Causa dos erros marcada à mão (opcional). Ausente = nenhuma marcada. */
  causasErros?: RegistroCausa[]
  /** Tags de causa de erro (cada uma com o link do caderno do Tec e a intervenção). Ausente = as tags padrão. */
  tagsErro?: TagErro[]
  /** Causa lida dos cadernos de erros por tag do Tec: confirmada por quem leu, é a fotografia mais recente. */
  causasCaderno?: CausaCaderno[]
  /** Planos de recuperação que a pessoa iniciou (os demais são só sugeridos). Ausente = nenhum. */
  recuperacoes?: RecuperacaoIniciada[]
  /** Planos que a pessoa encerrou à mão: o registro de questões não os recomeça sozinho; só o botão "Seguir este plano" os reabre. */
  recuperacoesEncerradas?: string[]
  /** Planos que a pessoa adiou: chave → data até a qual o plano some do Hoje (não começa nem é recusado). */
  recuperacoesAdiadas?: Record<string, string>
  /** Fila de dados da Central (seção 4.1): o que a pessoa adiou ou marcou como indisponível. Ausente = tudo pendente. */
  /** Pré-requisitos entre assuntos (códigos do item do edital), já validados. Ausente = nenhum informado. */
  prerequisitos?: { de: string; para: string; tipo: 'obrigatorio' | 'recomendado' }[]
  solicitacoes?: Record<string, { status: 'adiada' | 'indisponivel'; ate?: string }>
  /** Resultado de cada plano de recuperação que chegou ao fim (só cresce: nada é apagado). */
  resultadosRecuperacao?: ResultadoRecuperacao[]
  /** Motor de aprendizagem adaptativa: tentativas de intervenção do plano e as avaliações ligadas a elas. Ausentes nos backups antigos: nada é inferido. */
  intervencoes?: import('./aprendizado/tipos').Intervencao[]
  avaliacoes?: import('./aprendizado/tipos').Avaliacao[]
  /** Materiais que a pessoa vinculou a métodos e assuntos (opcional; nada é lido nem inferido automaticamente). */
  materiais?: import('./aprendizado/materiais').MaterialDeEstudo[]
  /** Fontes de estatísticas (árvores do Tec): séries, instantâneos, decisões e fonte efetiva. Ausente = só provas individuais. */
  fontes?: import('./fontes/tipos').EstadoFontes
}

/** Id de uma tag de causa. Padrão: teoria, esquecimento (Esqueci), interpretacao, desatencao, decoreba, e as anteriores (confusao, calculo, pratica, chute, tempo). Tags novas ganham ids próprios. */
export type CausaErro = string

/** Uma tag de causa de erro. */
export interface TagErro {
  id: string
  nome: string
  /** Mostrada nas fila e botões; ausente = o nome. */
  curto?: string
  /** Qual intervenção a recuperação usa para os erros dessa tag: o id de uma intervenção pronta, ou 'diagnostico'. */
  intervencao: string
  /** Link do caderno de erros dessa tag no Tec. Vazio = ainda não colado. */
  link?: string
  /** Aparece nos botões do Log. As outras ficam em "mais causas". */
  principal: boolean
}

/** Erros de um tópico que estão no caderno de uma tag (fotografia da última leitura). */
export interface CausaCaderno {
  tag: string
  materiaId: string
  topico: string
  /** Questões do tópico no caderno da tag = erros com essa causa. Não muda quando a questão é refeita. */
  noCaderno: number
  /** Dessas, refeitas e acertadas (já recuperadas). Informação: não soma questão nem mexe no acerto. */
  refeitasAcertos: number
  refeitasErros: number
  leitura: string // AAAA-MM-DD
}

/** Causa de alguns erros de um tópico do Log. `qtd` erros receberam essa causa. */
export interface RegistroCausa {
  id: string
  data: string // AAAA-MM-DD
  materiaId: string
  topico: string // nome do filtro do Tec (o item do edital sai da equivalência)
  causa: CausaErro
  qtd: number
  /** Linha do Log de onde veio (some junto com ela). Ausente = marcada depois, na tela Erros. */
  logId?: string
}

/** Plano de recuperação de um assunto que a pessoa começou a seguir. */
export interface RecuperacaoIniciada {
  chave: string // materiaId|nº do item do edital
  desde: string // AAAA-MM-DD: só contam as questões desta data em diante
  prazo: string // AAAA-MM-DD
  /** Questões inéditas da reavaliação e meta de acerto no dia em que o plano começou (ausente = valores atuais do plano). */
  questoes?: number
  meta?: number
  /** O resultado já foi gravado em resultadosRecuperacao: não se grava de novo. */
  fechada?: boolean
  /** Começou sozinho, ao registrar questões do assunto, sem a pessoa apertar "Seguir este plano". */
  automatico?: boolean
}

/** Como terminou um plano de recuperação: guardado para o histórico mesmo depois de o assunto sair dos pontos fracos. */
export interface ResultadoRecuperacao {
  chave: string // materiaId|nº do item do edital
  item: string
  materiaId: string
  desde: string
  fechadoEm: string // AAAA-MM-DD
  situacao: 'atingida' | 'nao-atingida' | 'vencido'
  /** Acerto nas questões inéditas da reavaliação (null = não chegou às questões). */
  acerto: number | null
  feitas: number
  meta: number
  /** Meta não atingida: o plano foi refeito (sai dos seguidos, volta a ser sugerido com a causa de agora). */
  replanejado?: boolean
  /** Minutos de sessões do assunto desde o início do plano (execução). Ausente nos resultados antigos. */
  minutos?: number
  /** Causa predominante dos erros do assunto quando o plano fechou (id da tag); ausente = sem causa marcada. */
  causa?: string
  /** O que o app fez ou fará depois deste resultado (revisões agendadas ou plano refeito). */
  proximoPasso?: string
}

/** Uma meta por ciclo, criada a partir do ponto mais fraco. */
export interface DesafioCiclo {
  id: string
  /** Ciclo (giro) em que foi criado: só vale enquanto esse ciclo está aberto. */
  giro: number
  criadoEm: string // AAAA-MM-DD; só contam os registros desta data em diante
  tipo: 'topico' | 'materia' | 'constancia'
  materiaId?: string
  topico?: string
  /** Questões a resolver (tópico e matéria) ou dias de estudo (constância). */
  meta: number
  /** Acerto a alcançar (0 a 1); só nos desafios de questões. */
  alvo?: number
  /** Quantas vezes a pessoa trocou o desafio (pula para o próximo ponto fraco). */
  trocas: number
  cumpridoEm?: string
}

/** Onde a pessoa parou numa matéria, para retomar de lá. */
export interface ParouEm {
  texto: string
  em: string // AAAA-MM-DD
}

/** Regras de um bloco da prova objetiva (null = automático / sem mínimo). */
export interface RegraBloco {
  questoes: number | null
  peso: number | null
  minimo: number | null // nota mínima do bloco, 0–10
}

/** Regras de pontuação do edital, para projetar a nota da prova objetiva. */
export interface RegrasNota {
  /** blocos: nota de cada bloco (0–10) e média pelo peso (FCC). pontos: soma de acertos × peso. */
  formula: 'blocos' | 'pontos'
  anulaErrada: boolean // uma errada anula uma certa (Cebraspe)
  notaMinima: number | null // corte da ampla concorrência, 0–10
  cota: { nome: string; nota: number } | null // corte próprio (PcD, negros…)
  blocos: Record<string, RegraBloco> // pelo nome do bloco
  /** De onde vem o acerto: só as questões do giro atual (padrão) ou todo o histórico. */
  acertoDe: 'giro' | 'tudo'
  /** Duração da prova objetiva em minutos (do edital), para a estratégia de tempo. Ausente = não informada. */
  duracaoMin?: number | null
}

/** Revisão com data marcada, criada ao registrar um estudo (1, 7, 30, 60 dias depois). */
export interface RevisaoAgendada {
  id: string
  materiaId: string
  topico: string
  estudadoEm: string // AAAA-MM-DD do estudo que gerou
  data: string // quando revisar
  intervalo: number // dias
  status: 'pendente' | 'feita' | 'ignorada'
  resolvidaEm?: string
  /** Prazo adaptativo: data marcada no estudo, antes de o desempenho mudá-la. */
  dataOriginal?: string
  /** Por que o prazo mudou (desempenho, erros recorrentes, incidência, prova). */
  motivo?: string
  /** De onde veio: de um estudo registrado (padrão) ou do fim de um plano de recuperação. */
  origem?: 'estudo' | 'recuperacao'
  /** Como as datas nasceram: pelo desempenho e pela prova (automático) ou dias escolhidos à mão (manual, vale como ajuste). */
  modo?: 'automatico' | 'manual'
  /** Plano de recuperação que gerou a revisão (materiaId|nº do item), para rastrear. */
  recuperacao?: string
}

export interface LinhaSimulado {
  materiaId: string
  peso: number
  questoes: number
  certas: number
}

export interface Simulado {
  id: string
  data: string
  nome: string
  banca: string
  tempoMin: number
  linhas: LinhaSimulado[]
  /** Resultado oficial da prova real (importado por prompt). Serve de evidência de desempenho e calibração; não cria incidência. */
  oficial?: { concurso: string; nota: number | null; anuladas: number }
}

// ---------------------------------------------------------------- vários concursos

export type PrioridadeConcurso = 'baixa' | 'normal' | 'alta'

/** Ponta de uma ligação: um assunto (item do edital) de um plano. O item é guardado pelo texto, que sobrevive a reimportar o edital. */
export interface PontaLigacao {
  planoId: string
  item: string
}

/**
 * Decisão da pessoa sobre dois assuntos de editais diferentes. `confirmada` = é o mesmo assunto (vale a ligação
 * mesmo que o app não a tenha sugerido); `desfeita` = não é o mesmo (a sugestão do app deixa de valer).
 */
export interface LigacaoAssunto {
  chave: string
  a: PontaLigacao
  b: PontaLigacao
  estado: 'confirmada' | 'desfeita'
  origem: 'sugestao' | 'manual'
}

/** Escolhas de quem estuda para mais de um concurso. Ausente ou com um concurso só = tudo funciona como antes. */
export interface ConfigConcursos {
  /** Planos (ids) estudados juntos. */
  emFoco: string[]
  /** Prioridade pessoal de cada concurso (ausente = normal). */
  prioridade: Record<string, PrioridadeConcurso>
  ligacoes: LigacaoAssunto[]
}
