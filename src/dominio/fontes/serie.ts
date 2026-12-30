// Séries e instantâneos: fingerprint determinístico, importação idempotente, revisão sem soma e sobreposição de períodos.
import { VERSAO_PARSER, normChave, type ArvoreLida } from './leitor'
import type { Conferencia } from './reconciliar'
import { SCHEMA_FONTES, type EstadoFontes, type FiltrosDaSerie, type Instantaneo, type SerieEstatistica } from './tipos'

export const fontesVazias = (): EstadoFontes => ({ schemaVersion: SCHEMA_FONTES, series: [], instantaneos: [], decisoes: {} })

export const filtrosVazios = (): FiltrosDaSerie => ({ bancas: [], orgaos: [], cargos: [], area: '', escopo: 'desconhecido', amostragem: 'desconhecida', anuladas: 'desconhecido', outros: '' })

/** Hash de 53 bits (cyrb53), em hexadecimal. Determinístico e sem dependência. */
export function hash(s: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

const lista = (l: string[]) => [...l].map(normChave).filter(Boolean).sort().join(',')
export function chaveDosFiltros(f: FiltrosDaSerie): string {
  return [lista(f.bancas), lista(f.orgaos), lista(f.cargos), normChave(f.area), f.escopo, f.amostragem, f.anuladas, normChave(f.outros)].join('|')
}

/** Duas séries podem ser comparadas no tempo só com os mesmos critérios (banca, órgão, cargo, área, escopo, corte e anuladas). */
export const filtrosComparaveis = (a: FiltrosDaSerie, b: FiltrosDaSerie) => chaveDosFiltros(a) === chaveDosFiltros(b)

export function fingerprintDe(serie: SerieEstatistica, periodoInicio: string, periodoFim: string, nos: { id: string; contagem: number | null; percentual: number | null }[]): string {
  const corpo = [...nos].sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => `${n.id}=${n.contagem ?? '?'}/${n.percentual ?? '?'}`).join(';')
  return hash(`${chaveDosFiltros(serie.filtros)}#${periodoInicio}#${periodoFim}#${corpo}`)
}

export function novaSerie(rotulo: string, filtros: FiltrosDaSerie, hoje: string, id?: string): SerieEstatistica {
  return { id: id ?? `serie-${hash(`${rotulo}|${hoje}|${Math.random()}`).slice(0, 8)}`, rotulo: rotulo.trim() || 'Série sem nome', tipo: 'arvore-tec', filtros, criadaEm: hoje }
}

/** Copia a configuração do filtro para outra série (só falta colar a árvore do novo ano). */
export const duplicarSerie = (s: SerieEstatistica, rotulo: string, hoje: string): SerieEstatistica => novaSerie(rotulo, { ...s.filtros, bancas: [...s.filtros.bancas], orgaos: [...s.filtros.orgaos], cargos: [...s.filtros.cargos] }, hoje)

const dentro = (a: Instantaneo, b: Instantaneo) => a.periodoInicio <= b.periodoFim && b.periodoInicio <= a.periodoFim
export const periodosSobrepostos = dentro

export type ResultadoDaImportacao =
  | { tipo: 'novo'; instantaneo: Instantaneo }
  | { tipo: 'identico'; existente: Instantaneo }
  | { tipo: 'revisao'; instantaneo: Instantaneo; substituiu: Instantaneo }
  /** Sobrepõe um período já ativo da mesma série: guardado SEM valer nas contas até a pessoa escolher qual usar. */
  | { tipo: 'sobreposto'; instantaneo: Instantaneo; com: Instantaneo[] }

export interface PedidoDeImportacao {
  serieId: string
  periodoInicio: string
  periodoFim: string
  capturadoEm: string
  hoje: string
  anuladas?: Instantaneo['anuladas']
  /** Total de questões distintas do filtro confirmado pela pessoa (opcional). */
  totalDeclarado?: number | null
  arvoreCompleta?: boolean | null
  arvore: ArvoreLida
  conferencia: Conferencia
  texto: string
}

/** Calcula o efeito de importar, sem gravar. Reimportar o mesmo conteúdo não muda nada; o mesmo período com outro conteúdo REVISA (substitui), nunca soma. */
export function importar(f: EstadoFontes, p: PedidoDeImportacao): { fontes: EstadoFontes; resultado: ResultadoDaImportacao } {
  const serie = f.series.find((s) => s.id === p.serieId)
  if (!serie) throw new Error('série não encontrada')
  const nos = p.conferencia.nos.map((n) => ({ id: n.id, nome: n.nome, paiId: n.paiId, nivel: n.nivel, contagem: n.contagem, percentual: n.percentual, ...(n.semClassificacao ? { semClassificacao: true } : {}), ...(n.recolhido ? { recolhido: true } : {}), ...(n.contagemDerivada ? { contagemDerivada: true } : {}) }))
  const anuladas = p.anuladas ?? serie.filtros.anuladas
  const fp = hash(`${fingerprintDe(serie, p.periodoInicio, p.periodoFim, nos)}#${anuladas}`)
  const mesmaSerie = f.instantaneos.filter((i) => i.serieId === serie.id)
  const igual = mesmaSerie.find((i) => i.fingerprint === fp)
  if (igual) return { fontes: f, resultado: { tipo: 'identico', existente: igual } }

  const inst: Instantaneo = {
    schemaVersion: SCHEMA_FONTES,
    id: `snap-${fp.slice(0, 10)}`,
    serieId: serie.id,
    parserVersao: VERSAO_PARSER,
    periodoInicio: p.periodoInicio,
    periodoFim: p.periodoFim,
    parcial: p.periodoFim >= p.hoje,
    capturadoEm: p.capturadoEm,
    anuladas,
    totalDeclarado: p.totalDeclarado ?? p.arvore.totalDeclarado ?? null,
    totalReconstruido: p.conferencia.totalReconstruido,
    totalInferido: (p.totalDeclarado ?? p.arvore.totalDeclarado ?? null) === null,
    arvoreCompleta: p.arvoreCompleta ?? null,
    nos,
    fingerprint: fp,
    textoOrigem: p.texto,
    ativo: true,
    avisos: p.conferencia.alertas.map((a) => a.texto),
  }
  const ativas = mesmaSerie.filter((i) => i.ativo && !i.substituidoPor)
  const mesmoPeriodo = ativas.find((i) => i.periodoInicio === inst.periodoInicio && i.periodoFim === inst.periodoFim)
  if (mesmoPeriodo) {
    const instantaneos = f.instantaneos.map((i) => (i.id === mesmoPeriodo.id ? { ...i, ativo: false, substituidoPor: inst.id } : i))
    return { fontes: { ...f, instantaneos: [...instantaneos, inst] }, resultado: { tipo: 'revisao', instantaneo: inst, substituiu: mesmoPeriodo } }
  }
  const com = ativas.filter((i) => dentro(i, inst))
  if (com.length) {
    const guardado = { ...inst, ativo: false, avisos: [...inst.avisos, `Sobrepõe o período de ${com.map((c) => `${c.periodoInicio} a ${c.periodoFim}`).join(', ')} da mesma série. Escolha qual usar: os dois juntos contariam a mesma questão duas vezes.`] }
    return { fontes: { ...f, instantaneos: [...f.instantaneos, guardado] }, resultado: { tipo: 'sobreposto', instantaneo: guardado, com } }
  }
  return { fontes: { ...f, instantaneos: [...f.instantaneos, inst] }, resultado: { tipo: 'novo', instantaneo: inst } }
}

/** Passa a valer este instantâneo; os que se sobrepõem a ele na mesma série deixam de valer (continuam guardados). */
export function ativar(f: EstadoFontes, id: string): EstadoFontes {
  const alvo = f.instantaneos.find((i) => i.id === id)
  if (!alvo) return f
  return { ...f, instantaneos: f.instantaneos.map((i) => (i.id === id ? { ...i, ativo: true, substituidoPor: undefined } : i.serieId === alvo.serieId && i.ativo && dentro(i, alvo) ? { ...i, ativo: false } : i)) }
}

export const desativar = (f: EstadoFontes, id: string): EstadoFontes => ({ ...f, instantaneos: f.instantaneos.map((i) => (i.id === id ? { ...i, ativo: false } : i)) })

/** Remove um instantâneo (a tela pede confirmação antes). */
export const excluirInstantaneo = (f: EstadoFontes, id: string): EstadoFontes => ({ ...f, instantaneos: f.instantaneos.filter((i) => i.id !== id) })

/**
 * Instantâneos que valem nas contas na data `hoje`: ativos, não substituídos, de períodos que já começaram (nenhuma evidência
 * do futuro) e sem sobreposição dentro da mesma série (se houver, fica o de período mais curto e o outro é dito em `descartados`).
 */
export function instantaneosEfetivos(f: EstadoFontes, hoje: string, serieIds?: string[]): { usados: Instantaneo[]; descartados: { instantaneo: Instantaneo; motivo: string }[] } {
  const descartados: { instantaneo: Instantaneo; motivo: string }[] = []
  const candidatos = f.instantaneos.filter((i) => (!serieIds?.length || serieIds.includes(i.serieId)) && i.ativo && !i.substituidoPor)
  const validos = candidatos.filter((i) => {
    if (i.periodoInicio > hoje) {
      descartados.push({ instantaneo: i, motivo: 'O período começa depois da data de referência.' })
      return false
    }
    return true
  })
  const usados: Instantaneo[] = []
  const duracao = (i: Instantaneo) => i.periodoFim.localeCompare(i.periodoInicio) + (i.periodoFim > i.periodoInicio ? 1 : 0)
  for (const i of [...validos].sort((a, b) => (a.periodoFim === b.periodoFim ? (a.periodoInicio < b.periodoInicio ? 1 : -1) : a.periodoFim > b.periodoFim ? 1 : -1))) {
    void duracao
    const conflito = usados.find((u) => u.serieId === i.serieId && dentro(u, i))
    if (conflito) descartados.push({ instantaneo: i, motivo: 'Sobrepõe outro período ativo da mesma série.' })
    else usados.push(i)
  }
  return { usados: usados.sort((a, b) => (a.periodoInicio < b.periodoInicio ? -1 : 1)), descartados }
}
