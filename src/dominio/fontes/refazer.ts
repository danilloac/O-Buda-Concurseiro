// "Refazer as fontes": recomeça a coleta do plano ativo (roteiro, tarefas, séries e árvores importadas) sem tocar nos outros planos,
// nos registros de estudo nem, por padrão, nas provas importadas. Mostra antes o que sai e guarda uma foto para desfazer por 7 dias.
import { comEvento, impactoDaAtualizacao, type ImpactoDaAtualizacao } from '../central'
import { desfazerRetiradaDeProvas, resumoDeRetirarTodas, retirarTodasAsProvas } from '../centralProvas'
import type { EstadoApp } from '../tipos'
import { fontesVazias } from './serie'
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
  /** Nada para refazer (nenhuma fonte, roteiro ou escolha guardada). */
  vazio: boolean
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
  }
  const algo = r.series + r.instantaneos + r.lotes + r.complementos + r.decisoes > 0 || r.roteiro || !!f?.efetiva || !!f?.fonteDpq || (f?.pedidosDecididos?.length ?? 0) > 0
  return { ...r, vazio: !algo }
}

/** O que fica: o alvo informado e os ajustes de esforço/universos (são preferências, não fontes). */
function fontesRefeitas(f: EstadoFontes | undefined): EstadoFontes {
  const novo = fontesVazias()
  if (!f) return novo
  return {
    ...novo,
    ...(f.alvoManual ? { alvoManual: f.alvoManual } : {}),
    ...(f.esforco ? { esforco: f.esforco } : {}),
    ...(f.limiteDeFiltros !== undefined ? { limiteDeFiltros: f.limiteDeFiltros } : {}),
    ...(f.perfilAlvo ? { perfilAlvo: f.perfilAlvo } : {}),
    ...(f.universos ? { universos: f.universos } : {}),
  }
}

export const refacaoDesfazivel = (e: EstadoApp, hoje: string): FotoDeRefazerFontes | null => {
  const f = e.ultimaRefacaoDeFontes
  return f && hoje <= f.ate ? f : null
}

/** Refaz as fontes do plano. Com `retirarProvas`, as provas importadas saem também (continua valendo o Desfazer delas). */
export function refazerFontes(e: EstadoApp, o: { retirarProvas: boolean }, hoje: string): { estado: EstadoApp; impacto: ImpactoDaAtualizacao } {
  const r = resumoDeRefazerFontes(e)
  const partes = [
    r.series ? `${r.series} série(s)` : '', r.instantaneos ? `${r.instantaneos} árvore(s)` : '', r.roteiro ? 'o roteiro de coleta' : '',
    o.retirarProvas && r.provas ? `${r.provas} prova(s)` : '',
  ].filter(Boolean)
  const foto: FotoDeRefazerFontes = { em: new Date().toISOString(), ate: maisDias(hoje, DIAS_PARA_DESFAZER_REFACAO), resumo: partes.join(', ') || 'nada guardado', fontes: e.fontes ?? null, provasRetiradas: o.retirarProvas && r.provas > 0 }
  let depois: EstadoApp = { ...e, fontes: fontesRefeitas(e.fontes), ultimaRefacaoDeFontes: foto }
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
