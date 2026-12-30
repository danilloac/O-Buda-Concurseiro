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

export interface EstadoFontes {
  schemaVersion: 1
  series: SerieEstatistica[]
  instantaneos: Instantaneo[]
  /** Decisões reutilizáveis entre anos: chave = caminho normalizado do nó (sem série nem ano). */
  decisoes: Record<string, DestinoDoNo>
  /** Qual evidência alimenta a incidência do plano. Ausente = provas individuais, como sempre foi. */
  efetiva?: { modo: 'provas' | 'arvores' | 'comparar'; serieIds: string[]; desde: string }
  historicoEscolha?: { em: string; modo: string; serieIds: string[] }[]
}
