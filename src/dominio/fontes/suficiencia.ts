// Suficiência dos dados e pedidos inteligentes: um indicador em várias dimensões (não um número só) e, no máximo, UM pedido de
// filtro complementar por vez, só quando há ganho plausível. Limiares são heurísticos e configuráveis; nada bloqueia o estudo.
import { instantaneosEfetivos } from './serie'
import { composicaoDosGrupos } from './provas'
import { lotesAtivos } from './pareamento'
import type { ComplementoTec, EstadoFontes, LoteTec, PerfilAlvo } from './tipos'

export const PARAMETROS_SUFICIENCIA = {
  /** Questões mínimas de um lote para valer como "adequado" na incidência agregada. */
  questoesMinimas: 300,
  periodosMinimos: 3,
  /** Diferença entre fontes (em participação 0 a 1) que justifica pedir mais dados. */
  divergenciaQueJustifica: 0.05,
  /** Participação de grupos pouco parecidos acima da qual vale pedir uma coorte mais homogênea. */
  contaminacaoQueJustifica: 0.25,
} as const

export type EstadoDaDimensao = 'ok' | 'parcial' | 'falta' | 'nao-medida'
export interface Dimensao {
  chave: string
  rotulo: string
  estado: EstadoDaDimensao
  texto: string
}

export type RotuloDeSuficiencia = 'insuficiente' | 'provisorio' | 'adequado-incidencia' | 'parcial-composicao'

export interface Suficiencia {
  dimensoes: Dimensao[]
  /** Para incidência agregada por assunto. */
  incidencia: RotuloDeSuficiencia
  /** Para composição por matéria (DPQ). */
  composicao: RotuloDeSuficiencia
  resumo: string
}

export interface EntradaDeSuficiencia {
  /** Cobertura do mapeamento ao edital (mapeado ÷ elegível), 0 a 1. null = sem dados. */
  coberturaDoEdital: number | null
  /** Diferença máxima entre previsões por matéria quando se muda o peso/fonte (0 a 1). null = não medida. */
  sensibilidade: number | null
  /** Validação empírica feita? */
  validado: boolean | null
  perfil: PerfilAlvo
  hoje: string
}

export function avaliarSuficiencia(f: EstadoFontes, p: EntradaDeSuficiencia): Suficiencia {
  const par = PARAMETROS_SUFICIENCIA
  const lotes = lotesAtivos(f)
  const pareados = lotes.filter((l) => l.status === 'pareado')
  const { usados } = instantaneosEfetivos(f, p.hoje, [])
  const questoes = usados.reduce((s, i) => s + (i.totalDeclarado ?? i.totalReconstruido), 0)
  const completas = usados.filter((i) => f.series.find((s) => s.id === i.serieId)?.filtros.escopo === 'conteudo-completo' && i.arvoreCompleta === true)
  const periodos = new Set(usados.map((i) => i.periodoInicio.slice(0, 4))).size
  const comp = pareados.flatMap((l) => (l.grupos ? [composicaoDosGrupos(l.grupos, p.perfil)] : []))
  const contaminacao = comp.length ? comp.reduce((s, c) => s + c.porPerfil.baixa.questoes, 0) / Math.max(1, comp.reduce((s, c) => s + c.total, 0)) : null
  const conhecidos = comp.length ? comp.reduce((s, c) => s + c.total - c.porPerfil.desconhecida.questoes, 0) : 0
  const comps = f.complementos?.filter((c) => c.status === 'aplicado') ?? []
  const D: Dimensao[] = [
    { chave: 'pareamento', rotulo: 'Marginais pareadas e verificadas', estado: !lotes.length ? 'falta' : pareados.length === lotes.length ? 'ok' : 'parcial', texto: !lotes.length ? 'Nenhum lote: só árvores isoladas (válidas para assuntos).' : `${pareados.length} de ${lotes.length} lote(s) pareado(s).` },
    { chave: 'cobertura', rotulo: 'Cobertura do edital', estado: p.coberturaDoEdital === null ? 'nao-medida' : p.coberturaDoEdital >= 0.9 ? 'ok' : p.coberturaDoEdital >= 0.6 ? 'parcial' : 'falta', texto: p.coberturaDoEdital === null ? 'Sem árvore mapeada.' : `${Math.round(p.coberturaDoEdital * 100)}% do que está no escopo já tem destino no edital.` },
    { chave: 'semelhanca', rotulo: 'Semelhança e homogeneidade', estado: contaminacao === null ? 'nao-medida' : conhecidos === 0 ? 'nao-medida' : contaminacao <= 0.1 ? 'ok' : contaminacao <= par.contaminacaoQueJustifica ? 'parcial' : 'falta', texto: contaminacao === null ? 'Sem árvore de provas: a homogeneidade não é medida.' : conhecidos === 0 ? 'Defina o perfil do alvo para medir a semelhança.' : `${Math.round(contaminacao * 100)}% das questões estão em grupos pouco parecidos com o alvo.` },
    { chave: 'volume', rotulo: 'Quantidade e períodos', estado: questoes >= par.questoesMinimas && periodos >= par.periodosMinimos ? 'ok' : questoes > 0 ? 'parcial' : 'falta', texto: `${questoes} questão(ões) em ${periodos} período(s) comparável(is). Grupos não são provas únicas.` },
    { chave: 'estabilidade', rotulo: 'Estabilidade entre fontes e pesos', estado: p.sensibilidade === null ? 'nao-medida' : p.sensibilidade <= par.divergenciaQueJustifica ? 'ok' : 'parcial', texto: p.sensibilidade === null ? 'Ainda não medida.' : `A previsão muda até ${Math.round(p.sensibilidade * 1000) / 10} ponto(s) de participação com outros pesos.` },
    { chave: 'recorte', rotulo: 'Prova completa ou recorte', estado: !usados.length ? 'falta' : completas.length === usados.length ? 'ok' : 'parcial', texto: !usados.length ? 'Sem árvore ativa.' : completas.length === usados.length ? 'Conteúdo completo confirmado.' : 'Parte das árvores é recorte (distribuição condicional, não composição).' },
    { chave: 'cruzamentos', rotulo: 'Cruzamentos assunto × prova', estado: comps.length ? 'parcial' : 'nao-medida', texto: comps.length ? `${comps.length} complemento(s) aplicado(s). A matriz continua parcial.` : 'Opcional, nada a fazer agora. Sem complementos: duas marginais não dizem qual assunto está em qual grupo (e não é preciso, para a maioria das decisões).' },
    { chave: 'validacao', rotulo: 'Validação empírica', estado: p.validado === null ? 'nao-medida' : p.validado ? 'ok' : 'falta', texto: p.validado === null ? 'Não calibrado: faltam observações para testar.' : p.validado ? 'Backtest cronológico aprovado.' : 'Backtest não aprovou (ou foi inconclusivo).' },
  ]
  const volumeOk = questoes >= par.questoesMinimas && periodos >= par.periodosMinimos
  const incidencia: RotuloDeSuficiencia = !usados.length ? 'insuficiente' : volumeOk && (p.coberturaDoEdital ?? 0) >= 0.6 ? 'adequado-incidencia' : 'provisorio'
  const composicao: RotuloDeSuficiencia = !completas.length ? 'insuficiente' : volumeOk && p.validado ? 'adequado-incidencia' : completas.length ? 'parcial-composicao' : 'provisorio'
  const nome: Record<RotuloDeSuficiencia, string> = { insuficiente: 'insuficiente', provisorio: 'provisório', 'adequado-incidencia': 'adequado para incidência agregada', 'parcial-composicao': 'parcial para composição' }
  return { dimensoes: D, incidencia, composicao, resumo: `Incidência por assunto: ${nome[incidencia]}. Composição por matéria: ${nome[composicao]}. Nenhuma quantidade de questões garante precisão; os limiares são heurísticos e configuráveis.` }
}

// ---------------------------------------------------------------- pedidos de complemento

export interface MateriaParaPedido {
  id: string
  nome: string
  /** Quanto a decisão de estudo depende dela (pontos potenciais, minutos ou peso). Maior = mais importante. */
  impacto: number
  /** Diferença entre as previsões desta matéria entre fontes/pesos (0 a 1). */
  divergencia: number
}

export interface Pedido {
  chave: string
  tipo: 'materia' | 'estrato' | 'periodo' | 'prova'
  titulo: string
  porque: string
  /** Filtro exato sugerido, em passos. */
  passos: string[]
  /** Qual árvore copiar. */
  copiar: string
  loteId?: string
  alvo?: string
  beneficio: string
  /** Número de filtros novos que isto custa. */
  custo: number
}

export function proximoPedido(f: EstadoFontes, e: { materias: MateriaParaPedido[]; perfil: PerfilAlvo; hoje: string; anosEsperados?: number[] }): Pedido | null {
  const esforco = f.esforco ?? 'pareado'
  if (esforco === 'basico') return null
  const par = PARAMETROS_SUFICIENCIA
  const decididos = new Set((f.pedidosDecididos ?? []).map((d) => d.chave))
  const usados = (f.complementos ?? []).length
  if (f.limiteDeFiltros != null && usados >= f.limiteDeFiltros) return null
  const lotes = lotesAtivos(f).filter((l) => l.status === 'pareado' && l.grupos && l.instantaneoId)
  const candidatos: (Pedido & { valor: number })[] = []

  // 1) um período a mais do mesmo filtro (série curta demais para ver tendência)
  const periodos = new Set(lotesAtivos(f).map((l) => l.periodoInicio.slice(0, 4)))
  const faltando = (e.anosEsperados ?? []).filter((a) => !periodos.has(String(a)))
  if (lotes.length && periodos.size < par.periodosMinimos && faltando.length) {
    const a = faltando[faltando.length - 1]
    candidatos.push({ chave: `periodo:${a}`, tipo: 'periodo', titulo: `Importar o ano ${a} do mesmo filtro`, porque: `A série tem só ${periodos.size} período(s); tendência e recência precisam de pelo menos ${par.periodosMinimos}.`, passos: ['Use o mesmo filtro salvo da série e troque apenas o ano.', 'Copie as duas árvores sem editar.'], copiar: 'Matéria e Assunto e Concursos e Provas (as duas)', beneficio: 'Libera tendência e reduz o peso de um único ano.', custo: 1, valor: 0.5 })
  }
  for (const l of lotes) {
    const inst = f.instantaneos.find((i) => i.id === l.instantaneoId)
    const comp = composicaoDosGrupos(l.grupos!, e.perfil)
    const doLote = (f.complementos ?? []).filter((c) => c.loteId === l.id && c.status === 'aplicado')
    // 2) matéria importante com previsões divergentes
    for (const m of [...e.materias].sort((a, b) => b.impacto * b.divergencia - a.impacto * a.divergencia)) {
      if (m.divergencia < par.divergenciaQueJustifica || m.impacto <= 0) continue
      if (doLote.some((c) => c.tipo === 'materia' && c.alvo === m.nome)) continue
      const chave = `materia:${l.id}:${m.id}`
      candidatos.push({
        chave, tipo: 'materia', titulo: `Complementar com a matéria ${m.nome}`,
        porque: `A previsão de ${m.nome} muda conforme a fonte ou o peso (até ${Math.round(m.divergencia * 1000) / 10} pontos) e ela pesa na sua estratégia.`,
        passos: ['Mantenha exatamente o filtro do lote (mesma banca, órgãos, cargos, período e anuladas).', `Selecione só a matéria ${m.nome}.`, 'Abra Concursos e Provas e copie sem editar.'],
        copiar: 'Concursos e Provas', loteId: l.id, alvo: m.nome,
        beneficio: `Mostra em quais grupos de provas ${m.nome} aparece, sem importar cada prova.`, custo: 1, valor: m.impacto * m.divergencia,
      })
      break
    }
    // 3) coorte contaminada por grupos pouco parecidos
    if (comp.total && comp.porPerfil.baixa.participacao >= par.contaminacaoQueJustifica && !doLote.some((c) => c.tipo === 'estrato')) {
      candidatos.push({
        chave: `estrato:${l.id}`, tipo: 'estrato', titulo: 'Copiar uma coorte mais homogênea',
        porque: `${Math.round(comp.porPerfil.baixa.participacao * 100)}% das questões do lote estão em grupos pouco parecidos com o seu alvo e as árvores não permitem tirá-las.`,
        passos: ['Duplique o filtro do lote restringindo os cargos/órgãos ao perfil do alvo.', 'Copie Matéria e Assunto (e Concursos e Provas) dessa coorte.', 'Registre como complemento do lote.'],
        copiar: 'Matéria e Assunto', loteId: l.id, beneficio: 'A estimativa passa a vir de um estrato homogêneo, sem corrigir contagens à mão.', custo: 1, valor: comp.porPerfil.baixa.participacao,
      })
    }
    // 4) prova específica, só no esforço aprofundado
    if (esforco === 'aprofundado' && inst) {
      const alvo = [...(l.grupos ?? [])].filter((g) => (g.perfilManual ?? 'x') !== 'baixa').sort((a, b) => b.contagem - a.contagem)[0]
      if (alvo && !doLote.some((c) => c.tipo === 'prova')) candidatos.push({ chave: `prova:${l.id}:${alvo.id}`, tipo: 'prova', titulo: `Validar um grupo: ${alvo.rotuloOriginal}`, porque: 'Para conferir de perto um concurso muito parecido, sem precisar do PDF.', passos: ['Mantenha o filtro e selecione só esse concurso/cargo.', 'Copie Matéria e Assunto.'], copiar: 'Matéria e Assunto', loteId: l.id, alvo: alvo.rotuloOriginal, beneficio: 'Valida a composição em um caso concreto.', custo: 1, valor: 0.1 })
    }
  }
  const aberto = candidatos.filter((c) => !decididos.has(c.chave)).sort((a, b) => b.valor / b.custo - a.valor / a.custo)
  const { valor: _v, ...pedido } = aberto[0] ?? ({} as never)
  void _v
  return aberto.length ? pedido : null
}

export function decidirPedido(f: EstadoFontes, chave: string, estado: 'adiado' | 'ignorado', em: string): EstadoFontes {
  return { ...f, pedidosDecididos: [...(f.pedidosDecididos ?? []).filter((d) => d.chave !== chave), { chave, estado, em }] }
}

export type { ComplementoTec, LoteTec }
