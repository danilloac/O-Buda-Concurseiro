// "Refazer as fontes": recomeça a coleta do plano ativo (roteiro, tarefas, séries e árvores importadas) sem tocar nos outros planos,
// nos registros de estudo nem, por padrão, nas provas importadas. Mostra antes o que sai e guarda uma foto para desfazer por 7 dias.
import { comEvento, impactoDaAtualizacao, type ImpactoDaAtualizacao } from '../central'
import { desfazerRetiradaDeProvas, resumoDeRetirarTodas, retirarTodasAsProvas } from '../centralProvas'
import type { EstadoApp } from '../tipos'
import { fontesVazias, sanearReferencias } from './serie'
import type { EstadoFontes } from './tipos'

export const DIAS_PARA_DESFAZER_REFACAO = 7
const maisDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10)

export interface FotoDeRefazerFontes {
  em: string
  ate: string
  resumo: string
  fontes: EstadoFontes | null
  /** As provas também saíram junto (o Desfazer as devolve). */
  provasRetiradas: boolean
}

export interface ResumoDoRefazer {
  series: number
  instantaneos: number
  lotes: number
  complementos: number
  decisoes: number
  /** Há roteiro de coleta guardado (as tarefas somem junto). */
  roteiro: boolean
  /** A incidência ou a composição usam hoje as árvores: refazer muda a previsão. */
  emUsoNoCalculo: boolean
  provas: number
  questoesDasProvas: number
  /** O novo cálculo (histórico e tendência) está ligado: refazer o desliga, porque as séries que ele usa saem. */
  novoCalculoLigado: boolean
  /** Vínculos de assunto já decididos (valem de novo se as mesmas árvores forem coladas outra vez). */
  vinculos: number
  /** Nada para refazer (nenhuma fonte, roteiro ou escolha guardada). */
  vazio: boolean
}

/** O que muda no cálculo, em palavras, ANTES de confirmar. */
export function consequenciasDeRefazer(e: EstadoApp, o: { retirarProvas: boolean; guardarVinculos: boolean }): string[] {
  const r = resumoDeRefazerFontes(e)
  const out: string[] = []
  if (r.emUsoNoCalculo) out.push('A incidência e a composição voltam a vir das provas individuais (fallback seguro). A previsão pode mudar; depois você vê a diferença.')
  if (r.novoCalculoLigado) out.push('O novo cálculo (histórico e tendência) é desligado: as séries que ele usava saem. Seus ajustes de modelo e parâmetros ficam guardados.')
  if (r.vinculos) out.push(o.guardarVinculos ? `Os ${r.vinculos} vínculos de assunto que você já decidiu ficam e valem de novo se colar as mesmas árvores.` : `Os ${r.vinculos} vínculos de assunto que você decidiu se perdem (dá para desfazer por 7 dias).`)
  if (o.retirarProvas && r.provas) out.push('Sem provas, a incidência e as questões previstas por matéria ficam sem previsão (divisão neutra provisória) até importar provas de novo.')
  if (!out.length) out.push('Nenhuma conta muda: o cálculo em uso já vem das provas.')
  return out
}

export function resumoDeRefazerFontes(e: EstadoApp): ResumoDoRefazer {
  const f = e.fontes
  const p = resumoDeRetirarTodas(e)
  const r = {
    series: f?.series.length ?? 0,
    instantaneos: f?.instantaneos.length ?? 0,
    lotes: f?.lotes?.length ?? 0,
    complementos: f?.complementos?.length ?? 0,
    decisoes: Object.keys(f?.decisoes ?? {}).length,
    roteiro: !!f?.coleta,
    emUsoNoCalculo: (!!f?.efetiva && f.efetiva.modo !== 'provas') || (!!f?.fonteDpq && f.fonteDpq !== 'provas'),
    provas: p.provas,
    questoesDasProvas: p.questoes,
    novoCalculoLigado: !!f?.universos?.ativo,
    vinculos: Object.keys(f?.decisoes ?? {}).length,
  }
  const algo = r.series + r.instantaneos + r.lotes + r.complementos + r.decisoes > 0 || r.roteiro || !!f?.efetiva || !!f?.fonteDpq || (f?.pedidosDecididos?.length ?? 0) > 0
  return { ...r, vazio: !algo }
}

/** O que fica: o alvo informado e os ajustes de esforço/universos (são preferências, não fontes). */
function fontesRefeitas(f: EstadoFontes | undefined, guardarVinculos: boolean): EstadoFontes {
  const novo = fontesVazias()
  if (!f) return novo
  const refeito: EstadoFontes = {
    ...novo,
    ...(guardarVinculos && Object.keys(f.decisoes ?? {}).length ? { decisoes: f.decisoes } : {}),
    ...(f.alvoManual ? { alvoManual: f.alvoManual } : {}),
    ...(f.esforco ? { esforco: f.esforco } : {}),
    ...(f.limiteDeFiltros !== undefined ? { limiteDeFiltros: f.limiteDeFiltros } : {}),
    ...(f.perfilAlvo ? { perfilAlvo: f.perfilAlvo } : {}),
    ...(f.universos ? { universos: f.universos } : {}),
  }
  // Nenhuma configuração ativa pode apontar para séries que acabaram de sair.
  return sanearReferencias(refeito).fontes
}

/** Remove de vez as fotos para desfazer que já venceram (7 dias): não ficam no estado, no backup nem na sincronização. */
export function descartarFotosVencidas(e: EstadoApp, hoje: string): EstadoApp {
  let r = e
  if (r.ultimaRefacaoDeFontes && hoje > r.ultimaRefacaoDeFontes.ate) { r = { ...r }; delete r.ultimaRefacaoDeFontes }
  if (r.ultimaRetiradaDeProvas && hoje > r.ultimaRetiradaDeProvas.ate) { r = { ...r }; delete r.ultimaRetiradaDeProvas }
  return r
}

export const refacaoDesfazivel = (e: EstadoApp, hoje: string): FotoDeRefazerFontes | null => {
  const f = e.ultimaRefacaoDeFontes
  return f && hoje <= f.ate ? f : null
}

/** Refaz as fontes do plano. Com `retirarProvas`, as provas importadas saem também (continua valendo o Desfazer delas). */
export function refazerFontes(e: EstadoApp, o: { retirarProvas: boolean; guardarVinculos?: boolean }, hoje: string): { estado: EstadoApp; impacto: ImpactoDaAtualizacao } {
  const r = resumoDeRefazerFontes(e)
  const partes = [
    r.series ? `${r.series} série(s)` : '', r.instantaneos ? `${r.instantaneos} árvore(s)` : '', r.roteiro ? 'o roteiro de coleta' : '',
    o.retirarProvas && r.provas ? `${r.provas} prova(s)` : '',
  ].filter(Boolean)
  const foto: FotoDeRefazerFontes = { em: new Date().toISOString(), ate: maisDias(hoje, DIAS_PARA_DESFAZER_REFACAO), resumo: partes.join(', ') || 'nada guardado', fontes: e.fontes ?? null, provasRetiradas: o.retirarProvas && r.provas > 0 }
  let depois: EstadoApp = { ...e, fontes: fontesRefeitas(e.fontes, o.guardarVinculos !== false), ultimaRefacaoDeFontes: foto }
  if (foto.provasRetiradas) depois = retirarTodasAsProvas(depois, hoje).estado
  const impacto = impactoDaAtualizacao(e, depois, hoje)
  return { estado: comEvento(depois, { tipo: 'fontes-refeitas', titulo: 'Fontes refeitas neste plano', detalhe: `Saíram: ${foto.resumo}`, impacto: impacto.linhas }), impacto }
}

/** Devolve as fontes da última refação (e as provas, se saíram junto). O que foi feito depois nas fontes se perde: o Desfazer volta ao estado de antes. */
export function desfazerRefacaoDeFontes(e: EstadoApp, hoje: string): { estado: EstadoApp; impacto: ImpactoDaAtualizacao } {
  const f = refacaoDesfazivel(e, hoje)
  if (!f) return { estado: e, impacto: { linhas: [], resumo: 'Não há refação para desfazer.', semMudanca: true } }
  let depois: EstadoApp = { ...e, fontes: f.fontes ?? undefined }
  delete depois.ultimaRefacaoDeFontes
  if (f.provasRetiradas) depois = desfazerRetiradaDeProvas(depois, hoje).estado
  const impacto = impactoDaAtualizacao(e, depois, hoje)
  return { estado: comEvento(depois, { tipo: 'fontes-refeitas', titulo: 'Refação das fontes desfeita', impacto: impacto.linhas }), impacto }
}
