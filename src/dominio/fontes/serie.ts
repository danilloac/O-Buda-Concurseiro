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

  const dups = duplicidadesDaImportacao(f, serie.id, p.periodoInicio, p.periodoFim, nos)
  // O id nasce do conteúdo + filtro; se OUTRA série já tem o mesmo (cópia de configuração com o mesmo texto), o id inclui a série: dois registros
  // com o mesmo id se confundiriam em tudo que é indexado por id (pesos, decisões, lotes).
  const idBase = `snap-${fp.slice(0, 10)}`
  const idLivre = f.instantaneos.some((i) => i.id === idBase) ? `snap-${hash(`${fp}#${serie.id}`).slice(0, 10)}` : idBase
  const inst: Instantaneo = {
    schemaVersion: SCHEMA_FONTES,
    id: idLivre,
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
    avisos: [...p.conferencia.alertas.map((a) => a.texto), ...dups.map((d) => d.texto)],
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
 * do futuro) e sem sobreposição dentro da mesma série (se houver, fica o de `periodoFim` mais recente e o outro é dito em `descartados`).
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
  const rotuloDe = (i: Instantaneo) => f.series.find((s) => s.id === i.serieId)?.rotulo ?? 'outra série'
  const chaveDe = (i: Instantaneo) => { const s = f.series.find((x) => x.id === i.serieId); return s ? chaveDosFiltros(s.filtros) : `?${i.serieId}` }
  // 1) Duplicata COMPROVADA: mesmo período e mesmo conteúdo, nó a nó (qualquer série). A primeira guardada vale; a repetida não conta.
  const ordemDeGuarda = [...validos].sort((a, b) => (a.capturadoEm === b.capturadoEm ? 0 : a.capturadoEm < b.capturadoEm ? -1 : 1))
  const vistos = new Map<string, Instantaneo>()
  const repetidos = new Set<Instantaneo>()
  for (const i of ordemDeGuarda) {
    const k = conteudoDoInstantaneo(i)
    const antes = vistos.get(k)
    if (antes && antes !== i) {
      repetidos.add(i)
      descartados.push({ instantaneo: i, motivo: `Duplicata comprovada: mesmo período e mesmo conteúdo, nó a nó, de “${rotuloDe(antes)}”. A mesma evidência conta uma vez só (o registro fica guardado).` })
    } else vistos.set(k, i)
  }
  const unicos = validos.filter((i) => !repetidos.has(i))
  // 2) Possível sobreposição: períodos que se cruzam na mesma série, ou em séries de filtros iguais (mesma população). Não há prova de que sejam
  //    independentes; por isso não se somam. Fica o de `periodoFim` mais recente; o outro é dito, com o motivo, e continua guardado.
  const usados: Instantaneo[] = []
  for (const i of [...unicos].sort((a, b) => (a.periodoFim === b.periodoFim ? (a.periodoInicio < b.periodoInicio ? 1 : -1) : a.periodoFim > b.periodoFim ? 1 : -1))) {
    const mesma = usados.find((u) => u.serieId === i.serieId && dentro(u, i))
    if (mesma) { descartados.push({ instantaneo: i, motivo: 'Sobrepõe outro período ativo da mesma série.' }); continue }
    const outra = usados.find((u) => u.serieId !== i.serieId && chaveDe(u) === chaveDe(i) && dentro(u, i))
    if (outra) { descartados.push({ instantaneo: i, motivo: `Possível sobreposição com “${rotuloDe(outra)}” (mesmo filtro e períodos que se cruzam). Não há prova de que sejam amostras independentes, então não foram somadas. Revise qual das duas usar.` }); continue }
    usados.push(i)
  }
  return { usados: usados.sort((a, b) => (a.periodoInicio < b.periodoInicio ? -1 : 1)), descartados }
}

/** Identidade do CONTEÚDO de um período: período + cada nó (id, contagem, percentual). Não depende da série nem do rótulo. */
export function conteudoDoInstantaneo(i: Pick<Instantaneo, 'periodoInicio' | 'periodoFim' | 'nos'>): string {
  return conteudoDosNos(i.periodoInicio, i.periodoFim, i.nos)
}
export function conteudoDosNos(inicio: string, fim: string, nos: { id: string; contagem: number | null; percentual: number | null }[]): string {
  return hash(`${inicio}#${fim}#${[...nos].sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => `${n.id}=${n.contagem ?? '?'}/${n.percentual ?? '?'}`).join(';')}`)
}
/** Só o conteúdo, sem o período: o mesmo texto guardado com outro ano é suspeito (provável ano trocado), mas não é duplicata provada. */
export function corpoDoInstantaneo(nos: { id: string; contagem: number | null; percentual: number | null }[]): string {
  return hash([...nos].sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => `${n.id}=${n.contagem ?? '?'}/${n.percentual ?? '?'}`).join(';'))
}

export interface AlertaDeDuplicidade { nivel: 'comprovada' | 'possivel'; texto: string; serieId: string; instantaneoId: string }
/** O que já existe em OUTRAS séries (ou na mesma, outro período) que repete ou pode repetir o que vai ser importado. Não grava nada. */
export function duplicidadesDaImportacao(f: EstadoFontes, serieId: string, inicio: string, fim: string, nos: { id: string; contagem: number | null; percentual: number | null }[]): AlertaDeDuplicidade[] {
  const out: AlertaDeDuplicidade[] = []
  const meu = conteudoDosNos(inicio, fim, nos)
  const corpo = corpoDoInstantaneo(nos)
  const filtros = f.series.find((s) => s.id === serieId)
  for (const i of f.instantaneos) {
    if (!i.ativo || i.substituidoPor) continue
    const s = f.series.find((x) => x.id === i.serieId)
    const rot = s?.rotulo ?? 'outra série'
    if (i.serieId !== serieId && conteudoDoInstantaneo(i) === meu) out.push({ nivel: 'comprovada', serieId: i.serieId, instantaneoId: i.id, texto: `Já existe em “${rot}” com o mesmo período e o mesmo conteúdo, nó a nó. Salvar guarda o registro, mas ele não será contado de novo.` })
    else if (i.serieId !== serieId && corpoDoInstantaneo(i.nos) === corpo && (i.periodoInicio !== inicio || i.periodoFim !== fim)) out.push({ nivel: 'possivel', serieId: i.serieId, instantaneoId: i.id, texto: `O conteúdo é igual ao de “${rot}” (${i.periodoInicio.slice(0, 4)}), mas o período é outro. Confira se o ano está certo.` })
    else if (i.serieId !== serieId && s && filtros && chaveDosFiltros(s.filtros) === chaveDosFiltros(filtros.filtros) && i.periodoInicio <= fim && inicio <= i.periodoFim) out.push({ nivel: 'possivel', serieId: i.serieId, instantaneoId: i.id, texto: `“${rot}” tem o mesmo filtro e um período que se cruza com este. Não dá para saber se as amostras são independentes: só uma será contada.` })
  }
  return out
}

/**
 * Nenhuma configuração ativa pode apontar para série que não existe mais. Devolve o estado coerente e, em palavras, o que foi ajustado:
 * escolhas dos universos e da fonte efetiva sem série saem da lista; sem nenhuma série restante o novo cálculo é desligado (preferências
 * de modelo e parâmetros ficam) e a fonte da incidência volta às provas, que é o comportamento de antes das árvores.
 */
export function sanearReferencias(f: EstadoFontes): { fontes: EstadoFontes; ajustes: string[] } {
  const ids = new Set(f.series.map((s) => s.id))
  const ajustes: string[] = []
  let r = f
  // Registros antigos de séries copiadas podem ter o MESMO id (o código antigo gerava assim). Cada um ganha um id próprio, para que ativar,
  // desativar, excluir ou substituir um nunca atinja o outro. Os vínculos (lotes, "substituído por") seguem a série do registro renomeado.
  const vistos = new Set<string>()
  const novoDe = new Map<Instantaneo, string>()
  for (const i of f.instantaneos) {
    if (!vistos.has(i.id)) { vistos.add(i.id); continue }
    let n = `${i.id}-${hash(`${i.serieId}#${i.id}`).slice(0, 6)}`
    while (vistos.has(n)) n += 'x'
    vistos.add(n)
    novoDe.set(i, n)
  }
  if (novoDe.size) {
    r = {
      ...r,
      instantaneos: f.instantaneos.map((i) => (novoDe.has(i) ? { ...i, id: novoDe.get(i)! } : i)),
      lotes: (f.lotes ?? []).map((l) => { const ren = [...novoDe.entries()].find(([i]) => i.serieId === l.serieId && i.id === l.instantaneoId); return ren ? { ...l, instantaneoId: ren[1] } : l }),
    }
    ajustes.push(`${novoDe.size} registro(s) de árvore tinham o mesmo código de outro (cópias antigas de séries) e receberam código próprio. Nada foi apagado.`)
  }
  const u = r.universos
  if (u) {
    const u2 = u.u2SerieIds.filter((x) => ids.has(x))
    const u3 = u.u3SerieIds.filter((x) => ids.has(x))
    const mudou = u2.length !== u.u2SerieIds.length || u3.length !== u.u3SerieIds.length
    // Só desliga quando a limpeza acima esvaziou as escolhas (nós quebramos a configuração). Ligado sem nenhuma escolha desde sempre é uma
    // configuração consistente (não calcula nada, a incidência continua a de antes) e não é alterada em silêncio.
    const semNada = mudou && u.ativo && !u2.length && !u3.length
    if (mudou || semNada) {
      if (mudou) ajustes.push('Séries que não existem mais saíram das escolhas de perfil histórico e tendência.')
      if (semNada) ajustes.push('O novo cálculo (histórico e tendência) foi desligado porque não resta nenhuma série escolhida: a incidência volta a vir da fonte efetiva.')
      r = { ...r, universos: { ...u, u2SerieIds: u2, u3SerieIds: u3, ativo: semNada ? false : u.ativo } }
    }
  }
  const e = r.efetiva
  if (e && e.modo !== 'provas') {
    const sids = e.serieIds.filter((x) => ids.has(x))
    if (!sids.length && e.serieIds.length) {
      ajustes.push('A incidência dos assuntos voltou a vir das provas individuais, porque as séries escolhidas não existem mais.')
      r = { ...r, efetiva: undefined }
    } else if (sids.length !== e.serieIds.length) {
      ajustes.push('Séries que não existem mais saíram da fonte efetiva da incidência.')
      r = { ...r, efetiva: { ...e, serieIds: sids } }
    }
  }
  return { fontes: r, ajustes }
}

/**
 * "Usar este" numa cópia: escolhe ESTE registro e desativa os ativos que o repetem ou se sobrepõem a ele (mesmo conteúdo e período, ou períodos que
 * se cruzam na mesma série ou em séries de filtros iguais). Nada é apagado. Devolve também o que foi desativado, para a tela dizer.
 */
export function preferirEste(f: EstadoFontes, alvo: Instantaneo): { fontes: EstadoFontes; desativados: Instantaneo[] } {
  const chave = (i: Instantaneo) => { const s = f.series.find((x) => x.id === i.serieId); return s ? chaveDosFiltros(s.filtros) : `?${i.serieId}` }
  const desativados = f.instantaneos.filter((o) => o !== alvo && o.ativo && !o.substituidoPor && (conteudoDoInstantaneo(o) === conteudoDoInstantaneo(alvo) || ((o.serieId === alvo.serieId || chave(o) === chave(alvo)) && dentro(o, alvo))))
  return { fontes: { ...f, instantaneos: f.instantaneos.map((o) => (o === alvo ? { ...o, ativo: true } : desativados.includes(o) ? { ...o, ativo: false } : o)) }, desativados }
}
