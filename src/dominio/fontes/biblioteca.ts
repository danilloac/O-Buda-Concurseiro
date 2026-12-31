// Biblioteca de fontes: inventário unificado, só de leitura, sobre o que já está guardado (provas, árvores por ano e lotes pareados).
// Não duplica nenhuma fonte: cada linha aponta para o registro real. Quantidades sempre com a unidade (questões, nunca provas somadas a séries).
import type { EstadoApp } from '../tipos'
import { lotesAtivos } from './pareamento'
import { instantaneosEfetivos } from './serie'

export type TipoDeFonte = 'prova' | 'arvore' | 'lote'
export type FiltroBiblioteca = 'todas' | 'provas' | 'series' | 'lotes' | 'incompletas' | 'conflitos' | 'ativas'
export const FILTROS_BIBLIOTECA: { id: FiltroBiblioteca; nome: string }[] = [
  { id: 'todas', nome: 'Todas' }, { id: 'provas', nome: 'Provas' }, { id: 'series', nome: 'Árvores por ano' }, { id: 'lotes', nome: 'Lotes pareados' },
  { id: 'incompletas', nome: 'Incompletas' }, { id: 'conflitos', nome: 'Conflitos' }, { id: 'ativas', nome: 'Em uso' },
]

export interface LinhaDaBiblioteca {
  id: string
  tipo: TipoDeFonte
  titulo: string
  detalhe: string
  periodo: string
  /** Número com unidade inequívoca, ou null quando o app não sabe. */
  quantidade: string | null
  /** Texto de situação (nunca só cor). */
  situacao: string
  ativa: boolean
  incompleta: boolean
  conflito: boolean
  /** Id do registro real (instantâneo, lote ou prova) para as ações da própria linha. */
  origemId: string
  /** Alertas de importação e descarte, em palavras. */
  alertas: string[]
  /** Série a que pertence (só árvores e lotes). */
  serieId?: string
}
export const ROTULO_ANULADAS: Record<string, string> = { incluidas: 'anuladas incluídas', excluidas: 'anuladas removidas', desconhecido: 'anuladas: não sei' }

const ano = (d: string) => (d ? d.slice(0, 4) : '')
const q = (n: number) => `${n} questão(ões)`

export function bibliotecaDeFontes(e: Pick<EstadoApp, 'provasAnteriores' | 'fontes'>, hoje: string): LinhaDaBiblioteca[] {
  const linhas: LinhaDaBiblioteca[] = []
  for (const p of e.provasAnteriores ?? []) {
    const ativa = p.ativa !== false
    const incompleta = !!p.semDados || p.total === null
    linhas.push({
      id: `prova:${p.id}`, tipo: 'prova', titulo: p.concurso || 'Prova sem nome', detalhe: [p.orgao, p.banca, p.cargo].filter(Boolean).join(' · '),
      periodo: p.data ? `aplicada em ${p.data}` : 'data desconhecida', quantidade: p.total === null ? null : q(p.total),
      situacao: !ativa ? 'Guardada, fora da incidência' : incompleta ? 'Importada, sem total de questões' : 'Importada e em uso', ativa, incompleta, conflito: false, origemId: p.id, alertas: [],
    })
  }
  const f = e.fontes
  if (!f) return linhas
  const { usados, descartados } = instantaneosEfetivos(f, hoje, [])
  const usadosIds = new Set(usados.map((i) => i.id))
  const motivo = new Map(descartados.map((d) => [d.instantaneo.id, d.motivo]))
  for (const i of f.instantaneos) {
    if (i.substituidoPor) continue
    const s = f.series.find((x) => x.id === i.serieId)
    const vale = usadosIds.has(i.id)
    const conflito = i.ativo && !vale
    linhas.push({
      id: `arvore:${i.id}`, tipo: 'arvore', titulo: `${s?.rotulo ?? 'Série removida'} · ${ano(i.periodoInicio)}`, detalhe: `Árvore de assuntos; ${ROTULO_ANULADAS[i.anuladas] ?? i.anuladas}`,
      periodo: `${i.periodoInicio} a ${i.periodoFim}${i.parcial ? ' (parcial)' : ''}`, quantidade: q(i.totalDeclarado ?? i.totalReconstruido),
      situacao: vale ? 'Vale nas contas' : conflito ? `Ativa, mas fora das contas: ${motivo.get(i.id) ?? 'sobreposição'}` : 'Desativada', ativa: vale,
      incompleta: i.parcial || i.arvoreCompleta !== true, conflito, origemId: i.id, serieId: i.serieId, alertas: conflito ? [] : i.avisos.slice(0, 4),
    })
  }
  for (const l of lotesAtivos(f)) {
    const s = f.series.find((x) => x.id === l.serieId)
    linhas.push({
      id: `lote:${l.id}`, tipo: 'lote', titulo: `${s?.rotulo ?? 'Série removida'} · ${ano(l.periodoInicio)} (par de árvores)`, detalhe: l.rotuloCaderno ? `Caderno: ${l.rotuloCaderno}` : 'Duas árvores do mesmo filtro',
      periodo: `${l.periodoInicio} a ${l.periodoFim}`, quantidade: l.totalAssuntos != null || l.totalProvas != null ? q(l.totalAssuntos ?? l.totalProvas ?? 0) + ' (a mesma amostra, não somada duas vezes)' : null,
      situacao: { pareado: 'Par confirmado', incompleto: 'Incompleto: falta uma das árvores', incompativel: 'Incompatível: as duas não descrevem a mesma amostra', 'nao-confirmado': 'Aguardando a sua confirmação de mesmo caderno' }[l.status],
      ativa: l.status === 'pareado', incompleta: l.status === 'incompleto' || l.status === 'nao-confirmado', conflito: l.status === 'incompativel', origemId: l.id, serieId: l.serieId, alertas: [],
    })
  }
  return linhas
}

export function filtrarBiblioteca(ls: LinhaDaBiblioteca[], filtro: FiltroBiblioteca, busca: string): LinhaDaBiblioteca[] {
  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const b = norm(busca.trim())
  return ls.filter((l) => {
    const okF = filtro === 'todas' || (filtro === 'provas' && l.tipo === 'prova') || (filtro === 'series' && l.tipo === 'arvore') || (filtro === 'lotes' && l.tipo === 'lote') || (filtro === 'incompletas' && l.incompleta) || (filtro === 'conflitos' && l.conflito) || (filtro === 'ativas' && l.ativa)
    return okF && (!b || norm(`${l.titulo} ${l.detalhe} ${l.periodo}`).includes(b))
  })
}
