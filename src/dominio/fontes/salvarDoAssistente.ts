// O que o botão "Salvar" do assistente de importar edital faz, sem tela: aplica o rascunho, guarda as árvores do Tec na Central de Fontes,
// liga cada árvore à matéria em cujo campo foi colada e grava as escolhas da página de equivalências. É a mesma conta que a página de
// equivalências usa para mostrar, antes de salvar, o que o app ligou sozinho e o que falta.
import { materiaPeloNome } from '../edital'
import { aplicarRascunho, provasDoEstado, vinculos, type OpcoesAplicar, type Rascunho } from '../importacao'
import type { EstadoApp } from '../tipos'
import { preencherAlvoSeVazio } from './alvoDaColeta'
import { equivalenciasDoAssistente, gravarArvoresDoAssistente, ligarAoPlano, sobrasForaDoEdital } from './doAssistente'

export interface AlvoInformado { orgao: string; cargo: string; area: string }

/** Órgão e cargo da série: o que a pessoa/IA informou no assistente, senão o já guardado no plano. */
export const alvoDaSerie = (e: EstadoApp, a: AlvoInformado) => ({ orgao: a.orgao || e.fontes?.alvoManual?.orgao || '', cargo: a.cargo || e.fontes?.alvoManual?.cargo || '', area: a.area || e.fontes?.alvoManual?.area || '' })
/** Plano sem nenhuma prova (nem no estado, nem no rascunho): só então a árvore passa a ser a fonte das contas. */
export const semProvasNoPlano = (e: EstadoApp, r: Rascunho) => !provasDoEstado(e).some((p) => !p.semDados) && !(r.provas ?? []).length

export interface OpcoesDoAssistente extends Pick<OpcoesAplicar, 'modo' | 'novasNoGiro' | 'tirarForaDoEdital'> {
  hoje: string
  alvo: AlvoInformado
  /** Só no salvamento de verdade: assuntos do Tec que não cobrem nenhum item do edital ficam fora do edital (a prévia das equivalências os mostra como sobra). */
  sobrasForaDoEdital?: boolean
}

export function salvarDoAssistente(e: EstadoApp, r: Rascunho, o: OpcoesDoAssistente): { estado: EstadoApp; serieId: string | null; avisos: string[] } {
  const base = preencherAlvoSeVazio(aplicarRascunho(e, r, { hoje: o.hoje, modo: o.modo, novasNoGiro: o.novasNoGiro, tirarForaDoEdital: o.tirarForaDoEdital }), o.alvo, o.hoje)
  if (!r.arvoresTec?.colagens.length) return { estado: base, serieId: null, avisos: [] }
  const g = gravarArvoresDoAssistente(base.fontes, r.arvoresTec, { banca: r.banca, ...alvoDaSerie(base, o.alvo) }, o.hoje, semProvasNoPlano(base, r))
  // A matéria do plano que recebeu cada matéria do edital: a mesma regra do aplicarRascunho (vínculo escolhido, senão o nome).
  const vinc = vinculos(e.materias, r.materias)
  const materiaIdDe = (nome: string) => {
    const k = r.materias.findIndex((m) => m.nome === nome)
    const v = k >= 0 ? vinc[k] : ''
    return v && base.materias.some((m) => m.id === v) ? v : materiaPeloNome(base.materias, nome)?.id
  }
  let fontes = ligarAoPlano(g.fontes, r.arvoresTec, materiaIdDe, r.equivalenciasTec, base.editalItens)
  if (o.sobrasForaDoEdital) {
    const coladas = new Set(r.arvoresTec.colagens.map((c) => c.materia).filter(Boolean))
    const grupos = equivalenciasDoAssistente({ ...base, fontes }, g.serieId, r.arvoresTec).filter((x) => coladas.has(x.materia))
    fontes = sobrasForaDoEdital(fontes, grupos.map((x) => ({ sobrando: x.pendentes })))
  }
  return { estado: { ...base, fontes }, serieId: g.serieId, avisos: g.avisos }
}
