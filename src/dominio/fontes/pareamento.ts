// Lote pareado: duas árvores (Matéria e Assunto + Concursos e Provas) de UMA população de questões, e complementos filhos.
// Regras: totais iguais são condição necessária e não suficiente; N questões nunca viram 2N; nada é apagado (versões);
// duas marginais não dão o cruzamento assunto × prova, então nenhuma célula é preenchida sem observação.
import { lerArvore, normChave } from './leitor'
import { dividirParesEmBlocos } from './lote'
import { composicaoDosGrupos, lerProvas } from './provas'
import { conferir } from './reconciliar'
import { hash, importar, periodosSobrepostos } from './serie'
import type { ComplementoTec, EstadoFontes, GrupoDeProva, Instantaneo, LoteTec, StatusDoLote } from './tipos'

export interface EntradaDoPar {
  totalAssuntos: number | null
  totalProvas: number | null
  periodoInicio: string
  periodoFim: string
  anosDosGrupos: number[]
  confirmouMesmoCaderno: boolean
}

/** Decide o status do par. Total igual é necessário, não suficiente: sem confirmação da origem fica "não confirmado". */
export function validarPar(p: EntradaDoPar): { status: StatusDoLote; motivo: string } {
  if (p.totalAssuntos === null && p.totalProvas === null) return { status: 'incompleto', motivo: 'Nenhuma das duas árvores foi colada ainda.' }
  if (p.totalAssuntos === null) return { status: 'incompleto', motivo: 'Falta a árvore Matéria e Assunto. Rascunho: nada foi presumido.' }
  if (p.totalProvas === null) return { status: 'incompleto', motivo: 'Falta a árvore Concursos e Provas. Vale como importação só de assuntos até você colar a outra.' }
  if (p.totalAssuntos !== p.totalProvas) return { status: 'incompativel', motivo: `Assuntos somam ${p.totalAssuntos} e provas somam ${p.totalProvas}: são populações diferentes até prova em contrário. Nada foi arredondado nem somado (${p.totalAssuntos + p.totalProvas} não seria um total real). Mantenha separadas ou copie de novo do mesmo caderno.` }
  const anoIni = Number(p.periodoInicio.slice(0, 4))
  const anoFim = Number(p.periodoFim.slice(0, 4))
  const fora = p.anosDosGrupos.filter((a) => a < anoIni || a > anoFim)
  if (fora.length) return { status: 'incompativel', motivo: `Os grupos de provas trazem o ano ${fora.join(', ')}, fora do período ${p.periodoInicio} a ${p.periodoFim}. Mesmo total em anos ou filtros diferentes não forma um par.` }
  if (!p.confirmouMesmoCaderno) return { status: 'nao-confirmado', motivo: `Os dois totais são ${p.totalAssuntos}, mas total igual não prova que vieram do mesmo caderno. Confirme que o filtro, o período e a seleção são os mesmos.` }
  return { status: 'pareado', motivo: `Duas visões da mesma população de ${p.totalAssuntos} questões (não ${2 * p.totalAssuntos}).` }
}

export interface PedidoDeLote {
  serieId: string
  periodoInicio: string
  periodoFim: string
  hoje: string
  capturadoEm: string
  textoAssuntos?: string
  textoProvas?: string
  confirmouMesmoCaderno: boolean
  rotuloCaderno?: string
  arvoreCompleta?: boolean | null
}

export type ResultadoDoLote =
  | { tipo: 'erro'; texto: string }
  | { tipo: 'novo' | 'atualizado' | 'identico'; lote: LoteTec }

export const loteId = (serieId: string, ini: string, fim: string) => `lote-${hash(`${serieId}|${ini}|${fim}`).slice(0, 10)}`

/** Registra (ou atualiza) um lote. Reimportar o mesmo conteúdo não muda nada; conteúdo novo gera nova versão e guarda a anterior. */
export function registrarLote(f: EstadoFontes, p: PedidoDeLote): { fontes: EstadoFontes; resultado: ResultadoDoLote } {
  const serie = f.series.find((s) => s.id === p.serieId)
  if (!serie) return { fontes: f, resultado: { tipo: 'erro', texto: 'Série não encontrada.' } }
  if (p.periodoFim < p.periodoInicio) return { fontes: f, resultado: { tipo: 'erro', texto: 'O período termina antes de começar.' } }
  const id = loteId(p.serieId, p.periodoInicio, p.periodoFim)
  const lotes = f.lotes ?? []
  const ativos = lotes.filter((l) => l.ativo && !l.substituidoPor && l.serieId === p.serieId)
  const mesmoPeriodo = (l: LoteTec) => l.periodoInicio === p.periodoInicio && l.periodoFim === p.periodoFim
  const anterior = ativos.find(mesmoPeriodo) ?? null
  const sobrepoe = ativos.find((l) => !mesmoPeriodo(l) && periodosSobrepostos({ periodoInicio: l.periodoInicio, periodoFim: l.periodoFim } as Instantaneo, { periodoInicio: p.periodoInicio, periodoFim: p.periodoFim } as Instantaneo))
  if (sobrepoe) return { fontes: f, resultado: { tipo: 'erro', texto: `O período se sobrepõe ao lote de ${sobrepoe.periodoInicio} a ${sobrepoe.periodoFim} da mesma série. Dois lotes juntos contariam a mesma questão duas vezes: use períodos separados.` } }

  let fontes = f
  let instantaneoId = anterior?.instantaneoId
  let totalAssuntos = anterior?.totalAssuntos ?? null
  if (p.textoAssuntos?.trim()) {
    const arvore = lerArvore(p.textoAssuntos)
    const conferencia = conferir(arvore)
    const r = importar(fontes, { serieId: p.serieId, periodoInicio: p.periodoInicio, periodoFim: p.periodoFim, capturadoEm: p.capturadoEm, hoje: p.hoje, arvore, conferencia, texto: p.textoAssuntos, arvoreCompleta: p.arvoreCompleta ?? null })
    fontes = r.fontes
    instantaneoId = r.resultado.tipo === 'identico' ? r.resultado.existente.id : r.resultado.instantaneo.id
    totalAssuntos = conferencia.totalReconstruido
  }
  let grupos = anterior?.grupos
  let textoProvas = anterior?.textoProvas
  let totalProvas = anterior?.totalProvas ?? null
  if (p.textoProvas?.trim()) {
    const lida = lerProvas(p.textoProvas)
    grupos = lida.grupos
    textoProvas = p.textoProvas
    totalProvas = lida.grupos.length ? lida.total : null
  }
  const conf = p.confirmouMesmoCaderno
  const { status, motivo } = validarPar({ totalAssuntos, totalProvas, periodoInicio: p.periodoInicio, periodoFim: p.periodoFim, anosDosGrupos: [...new Set((grupos ?? []).map((g) => g.ano).filter((x): x is number => x !== null))], confirmouMesmoCaderno: conf })
  const fingerprint = hash(`${instantaneoId ?? '-'}#${(grupos ?? []).map((g) => `${normChave(g.rotuloOriginal)}=${g.contagem}`).sort().join(';')}#${conf}#${p.rotuloCaderno ?? ''}`)
  if (anterior && anterior.fingerprint === fingerprint) return { fontes, resultado: { tipo: 'identico', lote: anterior } }
  const lote: LoteTec = {
    id: anterior ? `${id}-v${anterior.versao + 1}` : id,
    serieId: p.serieId,
    periodoInicio: p.periodoInicio,
    periodoFim: p.periodoFim,
    ...(p.rotuloCaderno?.trim() ? { rotuloCaderno: p.rotuloCaderno.trim() } : anterior?.rotuloCaderno ? { rotuloCaderno: anterior.rotuloCaderno } : {}),
    capturadoEm: p.capturadoEm,
    versao: (anterior?.versao ?? 0) + 1,
    ...(instantaneoId ? { instantaneoId } : {}),
    ...(grupos ? { grupos } : {}),
    ...(textoProvas ? { textoProvas } : {}),
    ...(totalProvas !== null ? { totalProvas } : {}),
    ...(totalAssuntos !== null ? { totalAssuntos } : {}),
    status,
    motivo,
    confirmouMesmoCaderno: conf,
    ativo: true,
    fingerprint,
  }
  const lista = lotes.map((l) => (anterior && l.id === anterior.id ? { ...l, ativo: false, substituidoPor: lote.id } : l))
  return { fontes: { ...fontes, lotes: [...lista, lote] }, resultado: { tipo: anterior ? 'atualizado' : 'novo', lote } }
}

/** Lotes que valem agora (ativos e não substituídos). */
export const lotesAtivos = (f: EstadoFontes) => (f.lotes ?? []).filter((l) => l.ativo && !l.substituidoPor)

/** Soma das questões distintas dos lotes: N por lote pareado, nunca 2N. */
export const questoesDistintasDosLotes = (f: EstadoFontes) => lotesAtivos(f).reduce((s, l) => s + (l.totalAssuntos ?? l.totalProvas ?? 0), 0)

export function descartarLote(f: EstadoFontes, id: string): EstadoFontes {
  return { ...f, lotes: (f.lotes ?? []).map((l) => (l.id === id ? { ...l, ativo: false } : l)), complementos: (f.complementos ?? []).filter((c) => c.loteId !== id) }
}

// ---------------------------------------------------------------- complementos (recortes filhos)

export interface PedidoDeComplemento {
  loteId: string
  tipo: ComplementoTec['tipo']
  alvo: string
  grupos: { rotulo: string; contagem: number }[]
  total: number
  /** A pessoa afirma que manteve exatamente o filtro do lote pai e mudou só a dimensão. */
  mesmoFiltroDoPai: boolean
  visaoCompleta: boolean
  capturadoEm: string
  materiaId?: string
  /** Estrato/prova: questões por matéria do recorte (árvore de assuntos do recorte). */
  porMateria?: Record<string, number>
}

/** Total da matéria no lote pai (árvore de assuntos), pelo nome da matéria. null = matéria não encontrada. */
export function totalDaMateriaNoLote(i: Instantaneo, nomeMateria: string): number | null {
  const raiz = i.nos.find((n) => n.paiId === null && normChave(n.nome) === normChave(nomeMateria))
  return raiz ? raiz.contagem : null
}

export function registrarComplemento(f: EstadoFontes, p: PedidoDeComplemento): { fontes: EstadoFontes; complemento: ComplementoTec } {
  const pai = lotesAtivos(f).find((l) => l.id === p.loteId)
  const motivos: string[] = []
  if (!pai) motivos.push('O lote pai não existe ou não está ativo.')
  else {
    if (pai.status !== 'pareado') motivos.push(`O lote pai está "${pai.status}": só um lote pareado serve de base para complemento.`)
    if (!p.mesmoFiltroDoPai) motivos.push('O filtro/ano do complemento não é o do lote pai (só a dimensão pode mudar).')
    const soma = p.grupos.reduce((s, g) => s + g.contagem, 0)
    if (p.tipo !== 'estrato' && p.tipo !== 'prova' && soma !== p.total) motivos.push(`Os grupos somam ${soma}, mas o total declarado é ${p.total}.`)
    if (p.tipo === 'materia') {
      const inst = f.instantaneos.find((i) => i.id === pai.instantaneoId)
      const marginal = inst ? totalDaMateriaNoLote(inst, p.alvo) : null
      if (marginal === null) motivos.push(`Não achei a matéria "${p.alvo}" na árvore de assuntos do lote pai para conferir o total.`)
      else if (marginal !== p.total) motivos.push(`O total do complemento (${p.total}) não bate com a marginal da matéria no lote pai (${marginal}): universo ou classificação diferentes.`)
      const porRotulo = new Map((pai.grupos ?? []).map((g) => [normChave(g.rotuloOriginal), g]))
      for (const g of p.grupos) {
        const o = porRotulo.get(normChave(g.rotulo))
        if (!o) motivos.push(`O grupo "${g.rotulo}" não existe no lote pai.`)
        else if (g.contagem > o.contagem) motivos.push(`O grupo "${g.rotulo}" tem ${g.contagem} questões da matéria, mais que as ${o.contagem} do grupo inteiro.`)
      }
    }
    if (p.porMateria && (p.tipo === 'estrato' || p.tipo === 'prova')) {
      const inst = f.instantaneos.find((i) => i.id === pai.instantaneoId)
      const somaM = Object.values(p.porMateria).reduce((s, v) => s + v, 0)
      if (somaM !== p.total) motivos.push(`As matérias do recorte somam ${somaM}, mas o total do recorte é ${p.total}.`)
      for (const [nome, q] of Object.entries(p.porMateria)) {
        const marginal = inst ? totalDaMateriaNoLote(inst, nome) : null
        if (marginal === null) motivos.push(`A matéria "${nome}" do recorte não existe na árvore de assuntos do lote pai.`)
        else if (q > marginal) motivos.push(`A matéria "${nome}" tem ${q} questões no recorte, mais que as ${marginal} do lote pai inteiro.`)
      }
    }
    if (p.tipo === 'estrato') {
      const porRotulo = new Map((pai.grupos ?? []).map((g) => [normChave(g.rotuloOriginal), g]))
      const esperado = p.grupos.reduce((s, g) => s + (porRotulo.get(normChave(g.rotulo))?.contagem ?? NaN), 0)
      if (p.grupos.some((g) => !porRotulo.has(normChave(g.rotulo)))) motivos.push('Há grupo do estrato que não existe no lote pai.')
      else if (esperado !== p.total) motivos.push(`O estrato tem ${p.total} questões, mas os grupos escolhidos somam ${esperado} no lote pai.`)
    }
    if (p.tipo === 'prova') {
      const g = (pai.grupos ?? []).find((x) => normChave(x.rotuloOriginal) === normChave(p.alvo))
      if (!g) motivos.push(`O grupo/prova "${p.alvo}" não existe no lote pai.`)
      else if (p.total > g.contagem) motivos.push(`O recorte tem ${p.total} questões, mais que as ${g.contagem} do grupo no lote pai.`)
    }
  }
  const complemento: ComplementoTec = {
    id: `comp-${hash(`${p.loteId}|${p.tipo}|${p.alvo}|${p.total}`).slice(0, 10)}`,
    loteId: p.loteId,
    tipo: p.tipo,
    alvo: p.alvo,
    capturadoEm: p.capturadoEm,
    grupos: p.grupos,
    total: p.total,
    visaoCompleta: p.visaoCompleta,
    status: motivos.length ? 'bloqueado' : 'aplicado',
    motivo: motivos.length ? motivos.join(' ') : p.tipo === 'prova' ? 'Recorte de um grupo/prova do lote pai. Não declarado como prova completa sem o total oficial.' : 'Conferido com o lote pai.',
    ...(p.materiaId ? { materiaId: p.materiaId } : {}),
    ...(p.porMateria && !motivos.length ? { porMateria: p.porMateria } : {}),
  }
  const resto = (f.complementos ?? []).filter((c) => c.id !== complemento.id)
  return { fontes: { ...f, complementos: [...resto, complemento] }, complemento }
}

export type CelulaDaMatriz =
  | { estado: 'observada'; contagem: number }
  | { estado: 'zero-confirmado' }
  | { estado: 'desconhecida' }
  | { estado: 'derivada'; contagem: number }

export interface MatrizParcial {
  grupos: GrupoDeProva[]
  linhas: { materia: string; celulas: CelulaDaMatriz[] }[]
  /** Quanto de cada grupo ainda não tem matéria observada (derivado só quando as matérias observadas são distintas = disjuntas). */
  restante: (number | null)[]
}

/** Matéria × grupo: só células observadas por complemento aplicado. Ausência vira zero SÓ com visão completa confirmada. Nunca hipótese invisível. */
export function matrizParcial(f: EstadoFontes, loteId: string): MatrizParcial | null {
  const lote = lotesAtivos(f).find((l) => l.id === loteId)
  if (!lote?.grupos) return null
  const comps = (f.complementos ?? []).filter((c) => c.loteId === loteId && c.status === 'aplicado' && c.tipo === 'materia')
  const porMateria = new Map<string, ComplementoTec>()
  for (const c of comps) porMateria.set(normChave(c.alvo), c)
  const linhas = [...porMateria.values()].map((c) => {
    const obs = new Map(c.grupos.map((g) => [normChave(g.rotulo), g.contagem]))
    return {
      materia: c.alvo,
      celulas: lote.grupos!.map((g): CelulaDaMatriz => {
        const v = obs.get(normChave(g.rotuloOriginal))
        if (v !== undefined) return { estado: 'observada', contagem: v }
        return c.visaoCompleta ? { estado: 'zero-confirmado' } : { estado: 'desconhecida' }
      }),
    }
  })
  const restante = lote.grupos.map((g, k) => {
    if (!linhas.length) return null
    if (linhas.some((l) => l.celulas[k].estado === 'desconhecida')) return null
    return g.contagem - linhas.reduce((s, l) => s + (l.celulas[k].estado === 'observada' ? (l.celulas[k] as { contagem: number }).contagem : 0), 0)
  })
  return { grupos: lote.grupos, linhas, restante }
}

export interface RecorteDaMatriz {
  rotulo: string
  tipo: 'estrato' | 'prova' | 'restante-derivado'
  total: number
  grupos: string[]
  porMateria: Record<string, number>
  /** O restante só é derivado quando os estratos aplicados são disjuntos entre si e cada soma bate com a marginal. */
  derivado: boolean
}

/**
 * Recortes de um lote: estratos e provas observados e, quando os estratos aplicados são disjuntos, o RESTANTE do lote por matéria
 * (marginal da matéria − soma dos estratos). Sem estratos disjuntos e verificados, não há restante: nada é derivado por hipótese.
 */
export function recortesDoLote(f: EstadoFontes, loteId: string): RecorteDaMatriz[] {
  const lote = lotesAtivos(f).find((l) => l.id === loteId)
  if (!lote?.grupos) return []
  const inst = f.instantaneos.find((i) => i.id === lote.instantaneoId)
  const comps = (f.complementos ?? []).filter((c) => c.loteId === loteId && c.status === 'aplicado' && (c.tipo === 'estrato' || c.tipo === 'prova'))
  const r: RecorteDaMatriz[] = comps.map((c) => ({ rotulo: c.alvo, tipo: c.tipo as 'estrato' | 'prova', total: c.total, grupos: c.tipo === 'estrato' ? c.grupos.map((g) => g.rotulo) : [c.alvo], porMateria: c.porMateria ?? {}, derivado: false }))
  const estratos = r.filter((x) => x.tipo === 'estrato' && Object.keys(x.porMateria).length)
  if (!inst || !estratos.length) return r
  const usados = estratos.flatMap((e) => e.grupos.map((g) => normChave(g)))
  if (new Set(usados).size !== usados.length) return r // grupos repetidos entre estratos: não são disjuntos
  const restantes = lote.grupos.filter((g) => !usados.includes(normChave(g.rotuloOriginal)))
  const totalRestante = restantes.reduce((s, g) => s + g.contagem, 0)
  const nomes = new Set(estratos.flatMap((e) => Object.keys(e.porMateria)))
  for (const n of inst.nos.filter((x) => x.paiId === null && x.contagem !== null)) nomes.add(n.nome)
  const porMateria: Record<string, number> = {}
  for (const nome of nomes) {
    const marginal = totalDaMateriaNoLote(inst, nome)
    if (marginal === null) continue
    const v = marginal - estratos.reduce((s, e) => s + (e.porMateria[nome] ?? 0), 0)
    if (v < 0) return r // inconsistente: não deriva
    if (v > 0) porMateria[nome] = v
  }
  if (Object.values(porMateria).reduce((s, v) => s + v, 0) !== totalRestante) return r // não exaustivo/verificado
  return [...r, { rotulo: 'Restante do lote (derivado)', tipo: 'restante-derivado', total: totalRestante, grupos: restantes.map((g) => g.rotuloOriginal), porMateria, derivado: true }]
}

/** Registra vários anos pareados de uma vez (um lote por ano; períodos nunca se misturam). */
export function registrarVariosAnos(f: EstadoFontes, p: { serieId: string; texto: string; hoje: string; capturadoEm: string; confirmouMesmoCaderno: boolean; arvoreCompleta?: boolean | null }): { fontes: EstadoFontes; linhas: { rotulo: string; resultado: string; status?: StatusDoLote }[] } {
  let fontes = f
  const linhas: { rotulo: string; resultado: string; status?: StatusDoLote }[] = []
  const anos = dividirParesEmBlocos(p.texto)
  if (!anos.length) return { fontes, linhas: [{ rotulo: '—', resultado: 'Não achei nenhum ano. Separe com "=== 2023 ===" e use as marcas "Matéria e Assunto" e "Concursos e Provas".' }] }
  for (const a of anos) {
    if (a.incerteza) { linhas.push({ rotulo: a.rotulo, resultado: `Não gravado: ${a.avisos.join(' ')} Cole cada árvore sob a sua marca (“Matéria e Assunto”, “Concursos e Provas”).` }); continue }
    const r = registrarLote(fontes, { serieId: p.serieId, periodoInicio: a.inicio, periodoFim: a.fim, hoje: p.hoje, capturadoEm: p.capturadoEm, textoAssuntos: a.assuntos, textoProvas: a.provas || undefined, confirmouMesmoCaderno: p.confirmouMesmoCaderno, arvoreCompleta: p.arvoreCompleta })
    fontes = r.fontes
    linhas.push(r.resultado.tipo === 'erro' ? { rotulo: a.rotulo, resultado: r.resultado.texto } : { rotulo: a.rotulo, status: r.resultado.lote.status, resultado: `${r.resultado.tipo}: ${r.resultado.lote.motivo} ${a.avisos.join(' ')}`.trim() })
  }
  return { fontes, linhas }
}

export { composicaoDosGrupos }
