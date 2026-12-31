// Fontes de estatísticas (schema 1): séries (filtros comparáveis) e instantâneos (um período e um escopo cada).
// Tudo aqui é incidência histórica da banca. Não é acerto, erro, questão resolvida nem domínio pessoal.

export const SCHEMA_FONTES = 1

export type AnuladasPolitica = 'incluidas' | 'excluidas' | 'desconhecido'
export type Amostragem = 'sem-corte' | 'cortada' | 'desconhecida'
export type EscopoDoFiltro = 'conteudo-completo' | 'restrito' | 'desconhecido'

export interface FiltrosDaSerie {
  bancas: string[]
  orgaos: string[]
  cargos: string[]
  area: string
  escopo: EscopoDoFiltro
  amostragem: Amostragem
  anuladas: AnuladasPolitica
  /** Outros critérios marcados no Tec (texto livre, para auditoria). */
  outros: string
}

export interface SerieEstatistica {
  id: string
  rotulo: string
  tipo: 'arvore-tec'
  filtros: FiltrosDaSerie
  criadaEm: string
  /** Para que a série serve: distribuição dos tópicos (padrão), composição por matéria ou as duas. */
  finalidade?: 'topico' | 'dpq' | 'ambas'
}

export interface NoDaFonte {
  id: string
  nome: string
  paiId: string | null
  nivel: number
  contagem: number | null
  percentual: number | null
  semClassificacao?: boolean
  recolhido?: boolean
  contagemDerivada?: boolean
}

export interface Instantaneo {
  schemaVersion: 1
  id: string
  serieId: string
  parserVersao: string
  /** Período coberto pelo filtro (AAAA-MM-DD). Diferente da data da captura. */
  periodoInicio: string
  periodoFim: string
  /** O período é parcial (ex.: ano corrente até hoje). */
  parcial: boolean
  capturadoEm: string
  anuladas: AnuladasPolitica
  totalDeclarado: number | null
  /** Soma das matérias, reconstruída da colagem (não declarada pelo Tec). */
  totalReconstruido: number
  totalInferido: boolean
  arvoreCompleta: boolean | null
  nos: NoDaFonte[]
  fingerprint: string
  /** Texto exatamente como foi colado (para auditoria e para reler com outra versão do leitor). */
  textoOrigem: string
  /** Aparece nas contas (a versão efetiva da série/período). */
  ativo: boolean
  /** Versão que substituiu esta (histórico: nada é apagado). */
  substituidoPor?: string
  avisos: string[]
}

export type DestinoDoNo =
  | { destino: 'item'; n: number; item: string }
  | { destino: 'itens'; ns: number[] } // agrupado: cobre vários itens sem divisão conhecida
  | { destino: 'fora' }
  | { destino: 'materia'; materiaId: string } // a matéria inteira vai para esta matéria do plano

// ---------------------------------------------------------------- lotes pareados (duas árvores, uma população)

/** Uma linha da árvore "Concursos e Provas": um grupo exibido no índice do Tec, NÃO uma prova oficial completa. */
export interface GrupoDeProva {
  id: string
  /** Título exatamente como veio (preservado para auditoria). */
  rotuloOriginal: string
  /** Campos lidos só quando o título tem 5 partes separadas por " / "; senão ficam vazios e o grupo vira "ambíguo". */
  orgao: string
  cargo: string
  ano: number | null
  area: string
  especialidade: string
  contagem: number
  percentual: number | null
  /** O mesmo rótulo apareceu mais de uma vez na colagem. */
  rotuloRepetido?: boolean
  /** Perfil confirmado pela pessoa (sobrepõe o calculado). */
  perfilManual?: PerfilDoGrupo
}

export type PerfilDoGrupo = 'alta' | 'media' | 'baixa' | 'desconhecida'

export type StatusDoLote = 'pareado' | 'incompleto' | 'incompativel' | 'nao-confirmado'

export interface LoteTec {
  id: string
  serieId: string
  periodoInicio: string
  periodoFim: string
  /** Rótulo ou identificador do caderno, digitado pela pessoa (opcional; nenhum link é consultado). */
  rotuloCaderno?: string
  capturadoEm: string
  versao: number
  /** Instantâneo da árvore Matéria e Assunto (pode faltar: rascunho). */
  instantaneoId?: string
  /** A árvore Concursos e Provas lida (pode faltar: rascunho). */
  grupos?: GrupoDeProva[]
  textoProvas?: string
  totalProvas?: number
  totalAssuntos?: number
  status: StatusDoLote
  /** Por que o status é este, em palavras. */
  motivo: string
  /** A pessoa confirmou que as duas árvores vieram do mesmo caderno, mesmos filtros e mesma seleção. */
  confirmouMesmoCaderno: boolean
  ativo: boolean
  substituidoPor?: string
  fingerprint: string
}

/** Recorte filho de um lote pai: mesmo filtro, uma dimensão a mais (uma matéria, um estrato de cargos ou uma prova). */
export interface ComplementoTec {
  id: string
  loteId: string
  tipo: 'materia' | 'estrato' | 'prova'
  /** A dimensão filtrada: nome da matéria, rótulo do estrato ou da prova. */
  alvo: string
  capturadoEm: string
  /** Matéria × grupo de prova (tipo 'materia' ou 'prova'): contagens observadas. */
  grupos: { rotulo: string; contagem: number }[]
  total: number
  /** A pessoa afirma que a lista cobre todos os grupos do lote pai (permite tratar ausência como zero). */
  visaoCompleta: boolean
  status: 'aplicado' | 'bloqueado'
  motivo: string
  materiaId?: string
  /** Estrato ou prova: questões por matéria (nome da matéria) lidas da árvore de assuntos do recorte. */
  porMateria?: Record<string, number>
}

export type FonteDpq = 'provas' | 'arvores' | 'automatico' | 'comparar'

export interface PedidoAdiado {
  chave: string
  estado: 'adiado' | 'ignorado'
  em: string
}

export interface PlanoDeColetaSalvo {
  versao: 'buda-plano-fontes-v1'
  salvoEm: string
  alvo: { concurso: string; orgao: string; banca: string | null; cargo: string; area: string; dataCorte: string }
  opcoes: { modo: 'provas' | 'filtros' | 'ambos'; anosHistorico: number; anosTendencia: number; limiteProvas: number | null; esforco: 'essencial' | 'ampliada' }
  /** A resposta da IA como foi colada (é revalidada ao reabrir; nada é confiado sem conferir). */
  resposta: string
  etapas: Record<string, 'a-baixar' | 'baixado' | 'importado' | 'descartado' | 'a-verificar'>
}

export interface EstadoFontes {
  schemaVersion: 1
  /** Lotes pareados (duas árvores). Ausente = nenhum; importações antigas continuam válidas. */
  lotes?: LoteTec[]
  complementos?: ComplementoTec[]
  /** De onde vêm as questões por matéria (DPQ). Ausente = provas individuais, como sempre foi. */
  fonteDpq?: FonteDpq
  pedidosDecididos?: PedidoAdiado[]
  /** Esforço de coleta que a pessoa aceita: básico (1 árvore), pareado (recomendado) ou aprofundado. */
  esforco?: 'basico' | 'pareado' | 'aprofundado'
  /** Limite opcional de filtros por período. */
  limiteDeFiltros?: number | null
  perfilAlvo?: PerfilAlvo
  /**
   * Órgão e cargo do concurso-alvo informados na Central de Fontes quando o plano ainda não tem critério de provas gravado (nesse caso
   * `criterioProvas.alvo` não pode ser criado sem mexer em contas). Nunca entra em cálculo. Ausente = nada informado (compatível com dados antigos).
   */
  alvoManual?: { orgao?: string; cargo?: string; area?: string }
  /** Contexto escolhido para planejar e importar quando o plano tem vários concursos (ausente = plano). Só orienta a coleta e as telas; não entra em conta. */
  /** Correções automáticas feitas ao carregar (referência a série que não existe mais). Aparece na Visão geral até a pessoa dispensar. */
  saneamento?: { em: string; mensagens: string[] }
  contextoColeta?: { tipo: 'plano' | 'concurso'; provaId?: string }
  /** Órgão, cargo e área confirmados para um concurso individual do plano (chave = id da prova/concurso). Só apresentação e pedidos. */
  alvoPorConcurso?: Record<string, { orgao?: string; cargo?: string; area?: string }>
  /** Plano de coleta ("Planejar minhas fontes"): só planejamento, guardado com confirmação. Nunca entra em nenhuma conta estatística. */
  coleta?: PlanoDeColetaSalvo
  /** Universos U2/U3 e modelo A/B/C (universos.ts). Ausente = comportamento anterior, sem nenhuma mudança. */
  universos?: import('./universos').ConfigUniversos

  series: SerieEstatistica[]
  instantaneos: Instantaneo[]
  /** Decisões reutilizáveis entre anos: chave = caminho normalizado do nó (sem série nem ano). */
  decisoes: Record<string, DestinoDoNo>
  /** Qual evidência alimenta a incidência do plano. Ausente = provas individuais, como sempre foi. */
  efetiva?: { modo: 'provas' | 'arvores' | 'comparar'; serieIds: string[]; desde: string }
  historicoEscolha?: { em: string; modo: string; serieIds: string[] }[]
}

/** O que a pessoa busca: define a similaridade dos grupos. Tudo editável; nada fixo no perfil de ninguém. */
export interface PerfilAlvo {
  /** Siglas de cargo (ex.: AJ, TJ). Vazio = não restringe. */
  cargos: string[]
  /** Prefixos do órgão (ex.: TRT, TRF). */
  orgaos: string[]
  /** Trechos que identificam a especialidade (sem acento, minúsculas). */
  especialidades: string[]
  /** Trechos da área (ex.: apoio especializado). */
  areas: string[]
}
