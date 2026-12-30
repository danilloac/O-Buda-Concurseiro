// Tarefas de coleta: lista operacional DERIVADA do plano de coleta guardado e do inventário real.
// Não é uma base estatística: concluir uma tarefa não torna a fonte elegível, suficiente nem ativa.
import { consolidarColeta, etapaInicial, inventarioDoEstado, opcoesPadrao, validarResposta, UNIVERSOS, type EtapaDaColeta, type ItemDeColeta, type Universo } from '../planejarFontes'
import type { EstadoApp } from '../tipos'
import { registrarLote } from './pareamento'
import type { EstadoFontes, LoteTec } from './tipos'

const normaliza = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

export const ROTULO_ETAPA: Record<EtapaDaColeta, string> = {
  'a-verificar': 'A verificar',
  'a-baixar': 'A coletar',
  baixado: 'Em andamento',
  importado: 'Importado',
  descartado: 'Dispensado',
}
export const ETAPAS_ORDEM: EtapaDaColeta[] = ['a-verificar', 'a-baixar', 'baixado', 'importado', 'descartado']

export interface TarefaDeColeta {
  item: ItemDeColeta
  etapa: EtapaDaColeta
  /** A etapa vem do inventário real (a fonte já está importada) e não pode ser desfeita à mão. */
  derivada: boolean
  /** Marcada como importada à mão, mas o inventário não a encontra: o app avisa em vez de aceitar em silêncio. */
  semConfirmacao: boolean
  /** Por que a tarefa existe, nas palavras do plano. */
  motivo: string
  proximoPasso: string
  /** Filtro colado só com uma das árvores: o que falta. A tarefa continua em aberto. */
  incompleta: string | null
}

const aberta = (t: TarefaDeColeta) => (t.etapa !== 'importado' && t.etapa !== 'descartado') || !!t.incompleta

/** Uma tarefa a partir do item do roteiro e do andamento anotado. A mesma peça serve à lista do Planejar e à aba Tarefas. */
export function montarTarefa(item: ItemDeColeta, etapas: Record<string, EtapaDaColeta>, e?: Pick<EstadoApp, 'fontes'>): TarefaDeColeta {
    const derivada = item.situacao === 'ja-importada'
    const etapa: EtapaDaColeta = derivada ? 'importado' : etapas[item.chave] ?? etapaInicial(item)
    const semConfirmacao = !derivada && etapa === 'importado'
    const motivo = item.prova ? `${item.prova.cargo}. ${item.prova.justificativa}` : item.filtro ? item.filtro.justificativa : ''
    const proximoPasso =
      etapa === 'importado' ? 'Nada a fazer. Importar não ativa nada: veja a aba Qualidade.' :
      etapa === 'descartado' ? 'Dispensada por você.' :
      item.situacao === 'possivel-duplicidade' ? 'Confira antes: parece haver uma prova do mesmo órgão e ano já importada.' :
      item.tipo === 'prova' ? 'Abra a fonte, baixe a prova e o gabarito e preencha aqui embaixo, em “Preencher aqui”.' :
      'Crie o filtro no Tec com a receita, copie as duas árvores e cole aqui embaixo, em “Preencher aqui”.'
    const incompleta = e ? faltaNoFiltro(e, item) : null
    return { item, etapa, derivada, semConfirmacao, motivo, proximoPasso: incompleta ? `Falta ${incompleta}. Cole o que falta e salve de novo.` : proximoPasso, incompleta }
}

export function tarefasDeColeta(e: EstadoApp, hoje: string): { tarefas: TarefaDeColeta[]; faltam: number; erro: string | null } | null {
  const c = e.fontes?.coleta
  if (!c?.resposta) return null
  const r = validarResposta(c.resposta, c.alvo)
  if (!r.plano) return { tarefas: [], faltam: 0, erro: r.erros[0] ?? 'A resposta guardada não passou na conferência.' }
  const itens = consolidarColeta(r.plano, inventarioDoEstado(e, c.alvo, c.opcoes ?? opcoesPadrao()))
  void hoje
  const tarefas = itens.map((item) => montarTarefa(item, c.etapas ?? {}, e))
  return { tarefas, faltam: tarefas.filter(aberta).length, erro: null }
}

export function filtrarTarefas(ts: TarefaDeColeta[], f: { universo: Universo | ''; etapa: EtapaDaColeta | 'abertas' | '' }): TarefaDeColeta[] {
  return ts.filter((t) => (!f.universo || t.item.universos.includes(f.universo)) && (!f.etapa || (f.etapa === 'abertas' ? aberta(t) : t.etapa === f.etapa)))
}
export { UNIVERSOS }

/**
 * Filtro já colado, mas só com uma das árvores (ou sem a confirmação de mesmo filtro): diz o que falta, em palavras simples.
 * Null quando não há filtro colado para o ano ou quando ele está completo.
 */
/** O lote ativo do filtro daquele ano, se já houver (qualquer status). */
export function loteDoFiltro(e: Pick<EstadoApp, 'fontes'>, item: ItemDeColeta): LoteTec | null {
  const f = e.fontes
  if (item.tipo !== 'filtro' || !item.filtro || !f || item.ano === null) return null
  const serie = f.series.find((s) => normaliza(s.rotulo) === normaliza(item.filtro!.serie))
  if (!serie) return null
  return (f.lotes ?? []).find((l) => l.serieId === serie.id && l.ativo && !l.substituidoPor && l.periodoInicio.startsWith(String(item.ano))) ?? null
}

/** A pessoa confirma, de forma explícita, que as duas árvores já coladas são do mesmo filtro, período e seleção. Nunca é feito sozinho. */
export function confirmarMesmoFiltro(f: EstadoFontes, lote: LoteTec, hoje: string): EstadoFontes {
  return registrarLote(f, { serieId: lote.serieId, periodoInicio: lote.periodoInicio, periodoFim: lote.periodoFim, hoje, capturadoEm: hoje, confirmouMesmoCaderno: true }).fontes
}

/**
 * Filtro já colado, mas só com uma das árvores (ou sem a confirmação de mesmo filtro): diz o que falta, em palavras simples.
 * Null quando não há filtro colado para o ano ou quando ele está completo.
 */
export function faltaNoFiltro(e: Pick<EstadoApp, 'fontes'>, item: ItemDeColeta): string | null {
  const lote = loteDoFiltro(e, item)
  if (!lote || lote.status === 'pareado') return null
  if (!lote.grupos?.length) return 'a árvore “Concursos e provas” deste ano'
  if (!lote.instantaneoId) return 'a árvore “Matéria e assunto” deste ano'
  if (lote.status === 'nao-confirmado') return 'a sua confirmação de que as duas árvores são do mesmo filtro'
  return 'copiar as duas árvores de novo, do mesmo filtro e período'
}
