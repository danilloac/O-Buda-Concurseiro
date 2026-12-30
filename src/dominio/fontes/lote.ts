// Importação de vários anos de uma vez e assistente "Planejar filtros do Tec" (só checklist; nada é feito no Tec).
import { filtrosVazios, novaSerie } from './serie'
import type { EstadoFontes, SerieEstatistica } from './tipos'

export interface BlocoDoLote {
  rotulo: string
  inicio: string
  fim: string
  texto: string
}

const CABECALHO = /^\s*(?:(?:={2,}|#{1,3}|\*{2,})\s*)?(?:ano\s*[:=]?\s*)?((?:19|20)\d\d)(?:\s*(?:a|-|–|até)\s*((?:19|20)\d\d))?\s*(?:={2,}|\*{2,})?\s*$/i

/** Divide a colagem em blocos por ano. O cabeçalho precisa ter marca ("=== 2023 ===", "# 2023", "Ano: 2023"); número solto na linha é contagem. */
export function dividirEmBlocos(texto: string): BlocoDoLote[] {
  const blocos: BlocoDoLote[] = []
  let atual: { ini: string; fim: string; linhas: string[] } | null = null
  for (const l of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const m = l.match(CABECALHO)
    const marcado = m && /^\s*(?:={2,}|#{1,3}|\*{2,}|ano)/i.test(l)
    if (m && marcado) {
      if (atual) blocos.push(fecha(atual))
      atual = { ini: m[1], fim: m[2] ?? m[1], linhas: [] }
    } else if (atual) atual.linhas.push(l)
  }
  if (atual) blocos.push(fecha(atual))
  return blocos.filter((b) => b.texto.trim())
  function fecha(b: { ini: string; fim: string; linhas: string[] }): BlocoDoLote {
    return { rotulo: b.ini === b.fim ? b.ini : `${b.ini}–${b.fim}`, inicio: `${b.ini}-01-01`, fim: `${b.fim}-12-31`, texto: b.linhas.join('\n').trim() }
  }
}

export interface PedidoDeFiltros {
  concurso: string
  banca: string
  orgaos: string[]
  cargos: string[]
  area: string
  anos: number[]
}

export interface PlanoDeFiltros {
  nomeSerie: string
  checklist: string[]
  /** Anos do plano ainda sem árvore na série de mesmo nome. */
  anosFaltando: number[]
}

/** Checklist para montar o filtro no Tec. Parâmetros são seus; nada aqui afirma que o filtro foi criado no Tec. */
export function planoDeFiltros(p: PedidoDeFiltros, f: EstadoFontes): PlanoDeFiltros {
  const partes = [p.banca, p.orgaos.join(' + '), p.area || p.cargos.join(' + ')].map((x) => x.trim()).filter(Boolean)
  const nomeSerie = partes.join(' · ') || 'Filtro do Tec'
  const serie = f.series.find((s) => s.rotulo === nomeSerie)
  const feitos = new Set(f.instantaneos.filter((i) => serie && i.serieId === serie.id && !i.substituidoPor).map((i) => Number(i.periodoInicio.slice(0, 4))))
  const anos = [...new Set(p.anos)].sort()
  return {
    nomeSerie,
    anosFaltando: anos.filter((a) => !feitos.has(a)),
    checklist: [
      `No Tec, abra a busca de questões e salve o filtro com o nome "${nomeSerie}".`,
      p.banca.trim() ? `Banca: ${p.banca.trim()}.` : 'Banca: defina (ou deixe vazio para todas, sabendo que a série mistura bancas).',
      p.orgaos.length ? `Órgãos: ${p.orgaos.join(', ')}.` : 'Órgãos: sem restrição.',
      p.cargos.length || p.area.trim() ? `Cargo/área: ${[...p.cargos, p.area.trim()].filter(Boolean).join(', ')}.` : 'Cargo/área: defina o que corresponde ao seu concurso.',
      'Não marque "remover questões anuladas": anulada também mostra o interesse da banca.',
      'Não restrinja a erradas, resolvidas, favoritas, comentadas nem por dificuldade, e não limite o total do caderno.',
      'Para ter a incidência da prova completa, não limite a lista de disciplinas. Se escolher só TI ou alguns assuntos, o dado vale só nesse recorte.',
      `Use um ano por árvore${p.anos.length ? `: ${[...new Set(p.anos)].sort().join(', ')}` : ''}. Mantenha o mesmo filtro entre os anos; se mudar o universo, crie outra série.`,
      'Mostre a quantidade absoluta de questões por assunto, expanda os ramos e copie a árvore. Cole aqui sem editar.',
    ],
  }
}

export function serieDoPlano(f: EstadoFontes, p: PedidoDeFiltros, hoje: string): { fontes: EstadoFontes; serie: SerieEstatistica } {
  const { nomeSerie } = planoDeFiltros(p, f)
  const existente = f.series.find((s) => s.rotulo === nomeSerie)
  if (existente) return { fontes: f, serie: existente }
  const serie = novaSerie(nomeSerie, { ...filtrosVazios(), bancas: p.banca.trim() ? [p.banca.trim()] : [], orgaos: p.orgaos, cargos: p.cargos, area: p.area.trim(), anuladas: 'incluidas', amostragem: 'sem-corte' }, hoje)
  return { fontes: { ...f, series: [...f.series, serie] }, serie }
}

// ---------------------------------------------------------------- vários anos pareados de uma vez

export interface AnoPareado {
  rotulo: string
  inicio: string
  fim: string
  assuntos: string
  provas: string
  avisos: string[]
}

const MARCA_ASSUNTOS = /^\s*(?:={2,}|#{1,4}|-{3,}|\*{2,})?\s*mat[eé]ria\s+e\s+assuntos?\s*(?:={2,}|\*{2,}|-{3,})?\s*:?\s*$/i
const MARCA_PROVAS = /^\s*(?:={2,}|#{1,4}|-{3,}|\*{2,})?\s*concursos?\s+e\s+provas?\s*(?:={2,}|\*{2,}|-{3,})?\s*:?\s*$/i

/**
 * Divide uma colagem de vários anos em pares. Cada ano começa em "=== 2023 ===" e traz as duas árvores separadas pelas linhas
 * "Matéria e Assunto" e "Concursos e Provas" (com marca: ===, #, --- ou **). Sem marcas, o bloco inteiro vale como árvore de
 * assuntos (modalidade antiga) e o par fica incompleto. Anos nunca se misturam.
 */
export function dividirParesEmBlocos(texto: string): AnoPareado[] {
  return dividirEmBlocos(texto).map((b) => {
    const avisos: string[] = []
    const lados: Record<'assuntos' | 'provas', string[]> = { assuntos: [], provas: [] }
    let atual: 'assuntos' | 'provas' | null = null
    let marcas = 0
    for (const l of b.texto.split('\n')) {
      if (MARCA_ASSUNTOS.test(l)) {
        atual = 'assuntos'
        marcas++
      } else if (MARCA_PROVAS.test(l)) {
        atual = 'provas'
        marcas++
      } else if (atual) lados[atual].push(l)
      else lados.assuntos.push(l)
    }
    if (!marcas) avisos.push('Sem as marcas "Matéria e Assunto" e "Concursos e Provas": li tudo como árvore de assuntos.')
    else if (!lados.provas.join('').trim()) avisos.push('Faltou a árvore Concursos e Provas deste ano: o par fica incompleto.')
    else if (!lados.assuntos.join('').trim()) avisos.push('Faltou a árvore Matéria e Assunto deste ano: o par fica incompleto.')
    return { rotulo: b.rotulo, inicio: b.inicio, fim: b.fim, assuntos: lados.assuntos.join('\n').trim(), provas: lados.provas.join('\n').trim(), avisos }
  })
}
