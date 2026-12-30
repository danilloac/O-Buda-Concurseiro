// Tarefas de coleta: lista operacional DERIVADA do plano de coleta guardado e do inventário real.
// Não é uma base estatística: concluir uma tarefa não torna a fonte elegível, suficiente nem ativa.
import { consolidarColeta, etapaInicial, inventarioDoEstado, opcoesPadrao, validarResposta, UNIVERSOS, type EtapaDaColeta, type ItemDeColeta, type Universo } from '../planejarFontes'
import type { EstadoApp } from '../tipos'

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
}

const aberta = (t: TarefaDeColeta) => t.etapa !== 'importado' && t.etapa !== 'descartado'

export function tarefasDeColeta(e: EstadoApp, hoje: string): { tarefas: TarefaDeColeta[]; faltam: number; erro: string | null } | null {
  const c = e.fontes?.coleta
  if (!c?.resposta) return null
  const r = validarResposta(c.resposta, c.alvo)
  if (!r.plano) return { tarefas: [], faltam: 0, erro: r.erros[0] ?? 'A resposta guardada não passou na conferência.' }
  const itens = consolidarColeta(r.plano, inventarioDoEstado(e, c.alvo, c.opcoes ?? opcoesPadrao()))
  void hoje
  const tarefas = itens.map((item): TarefaDeColeta => {
    const derivada = item.situacao === 'ja-importada'
    const etapa: EtapaDaColeta = derivada ? 'importado' : (c.etapas ?? {})[item.chave] ?? etapaInicial(item)
    const semConfirmacao = !derivada && etapa === 'importado'
    const motivo = item.prova ? `${item.prova.cargo}. ${item.prova.justificativa}` : item.filtro ? item.filtro.justificativa : ''
    const proximoPasso =
      etapa === 'importado' ? 'Nada a fazer. Importar não ativa nada: veja a aba Qualidade.' :
      etapa === 'descartado' ? 'Dispensada por você.' :
      item.situacao === 'possivel-duplicidade' ? 'Confira antes: parece haver uma prova do mesmo órgão e ano já importada.' :
      item.tipo === 'prova' ? (etapa === 'baixado' ? 'Importe a prova em Importar edital e provas.' : 'Abra a fonte, baixe a prova e o gabarito e importe.') :
      etapa === 'baixado' ? 'Cole as duas árvores (Matéria e assunto e Concursos e provas) na aba Importar.' : 'Crie o filtro no Tec com a receita, copie as duas árvores e cole na aba Importar.'
    return { item, etapa, derivada, semConfirmacao, motivo, proximoPasso }
  })
  return { tarefas, faltam: tarefas.filter(aberta).length, erro: null }
}

export function filtrarTarefas(ts: TarefaDeColeta[], f: { universo: Universo | ''; etapa: EtapaDaColeta | 'abertas' | '' }): TarefaDeColeta[] {
  return ts.filter((t) => (!f.universo || t.item.universos.includes(f.universo)) && (!f.etapa || (f.etapa === 'abertas' ? aberta(t) : t.etapa === f.etapa)))
}
export { UNIVERSOS }
