// DPQ AGREGADA: questões por matéria estimadas a partir das árvores do Tec, sem criar ProvaDpq e sem média por prova.
// A participação observada é sobre QUESTÕES da amostra. Só vale com árvore de conteúdo completo, marcada completa e com todas as
// matérias ligadas ao edital (ou confirmadas fora). Número oficial/digitado nunca é reestimado. Expectativa fracionária à parte do inteiro.
import { calcularDpq, maioresRestos, PARAMETROS_DPQ, recenciaDpq, type EntradaDpq, type EstratoDpq, type LinhaDpq, type SaidaDpq } from '../dpq'
import type { EstadoApp } from '../tipos'
import { classificarInstantaneo } from './escopo'
import { provasParaDpq } from '../dpqProvas'
import { composicaoDosGrupos, similaridadeDoLote } from './provas'
import { instantaneosEfetivos } from './serie'
import { lotesAtivos } from './pareamento'
import type { EstadoFontes, PerfilAlvo } from './tipos'

export const VERSAO_DPQ_ARVORES = 'dpq-arvores-v1'
/** Quantas questões "pesa" o prior neutro na suavização. Heurístico e configurável; não é probabilidade comprovada. */
export const PRIOR_EM_QUESTOES = 30
const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)

const perfilDoLote = (f: EstadoFontes): PerfilAlvo => f.perfilAlvo ?? { cargos: [], orgaos: [], especialidades: [], areas: [] }

/** Um estrato por árvore ativa. Elegível só com conteúdo completo, árvore completa e nenhuma matéria pendente de ligação. */
export function estratosDoPlano(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'> & { fontes?: EstadoFontes }, hoje: string): EstratoDpq[] {
  const f = e.fontes
  if (!f) return []
  const { usados } = instantaneosEfetivos(f, hoje, [])
  const lotes = lotesAtivos(f)
  return usados.map((i): EstratoDpq => {
    const serie = f.series.find((s) => s.id === i.serieId)
    const lote = lotes.find((l) => l.instantaneoId === i.id && l.status === 'pareado' && l.grupos)
    const similaridade = lote?.grupos ? similaridadeDoLote(composicaoDosGrupos(lote.grupos, perfilDoLote(f))) : 0.5
    const base = { id: i.id, rotulo: `${serie?.rotulo ?? 'Série'} · ${i.periodoInicio.slice(0, 4) === i.periodoFim.slice(0, 4) ? i.periodoInicio.slice(0, 4) : `${i.periodoInicio} a ${i.periodoFim}`}`, data: i.periodoFim > hoje ? hoje : i.periodoFim, similaridade, parcial: i.parcial, pareado: !!lote, porMateria: {} as Record<string, number>, dentro: 0, foraDoEdital: 0, pendentes: 0 }
    if (serie?.filtros.escopo !== 'conteudo-completo') return { ...base, elegivel: false, motivo: 'A série não está marcada como conteúdo completo: vale como distribuição condicional (dentro do recorte), não como composição da prova.' }
    if (i.arvoreCompleta !== true) return { ...base, elegivel: false, motivo: 'Falta confirmar que a árvore está completa (todos os ramos e todas as disciplinas).' }
    const c = classificarInstantaneo(e, f, i)
    for (const m of c.materias.values()) if (!m.fora && !m.materiaPlanoId && !/sem classifica/i.test(m.nome)) return { ...base, elegivel: false, motivo: `A matéria "${m.nome}" ainda não foi ligada ao edital nem marcada como fora: o denominador seria incerto.`, pendentes: c.totais.pendente }
    const porMateria: Record<string, number> = {}
    let fora = 0
    let pend = 0
    for (const p of c.parcelas) {
      if (p.estado === 'fora') fora += p.contagem
      else if (p.materiaPlanoId) porMateria[p.materiaPlanoId] = (porMateria[p.materiaPlanoId] ?? 0) + p.contagem
      else pend += p.contagem
    }
    const dentro = soma(Object.values(porMateria))
    if (dentro <= 0) return { ...base, elegivel: false, motivo: 'Nenhuma questão da árvore caiu dentro do edital.', foraDoEdital: fora, pendentes: pend }
    return { ...base, porMateria, dentro, foraDoEdital: fora, pendentes: pend, elegivel: true, motivo: lote ? 'Árvore de um lote pareado.' : 'Árvore isolada (sem par): semelhança neutra.' }
  })
}

interface Cenario {
  recencia: boolean
  semelhanca: boolean
}

function participacoes(livres: string[], estratos: EstratoDpq[], hoje: string, meiaVida: number, c: Cenario) {
  const usados = estratos
    .filter((s) => s.elegivel)
    .map((s) => {
      const q = livres.map((id) => s.porMateria[id] ?? 0)
      return { s, q, S: soma(q), w: (c.recencia ? recenciaDpq(s.data, hoje, meiaVida).valor : 1) * (c.semelhanca ? s.similaridade : 1) }
    })
    .filter((x) => x.S > 0 && x.w > 0)
  const sw = soma(usados.map((x) => x.w))
  const emp = livres.map((_, k) => (sw > 0 ? soma(usados.map((x) => x.w * (x.q[k] / x.S))) / sw : 0))
  const evidencia = soma(usados.map((x) => x.w * x.S))
  return { usados, emp, evidencia, sw }
}

/** Calcula a DPQ pelas árvores. Devolve null quando nenhum estrato é elegível para as matérias livres do bloco. */
export function calcularDpqAgregado(e: EntradaDpq, estratos: EstratoDpq[]): SaidaDpq | null {
  const par = { ...PARAMETROS_DPQ, ...e.parametros }
  const livres = e.livres.map((m) => m.id)
  if (!livres.length) return null
  const base = participacoes(livres, estratos, e.hoje, par.meiaVidaAnos, { recencia: par.usarRecencia, semelhanca: par.usarSemelhanca })
  if (!base.usados.length) return null
  // esqueleto: fixas, conflitos e saldo vêm do motor único (sem provas); só as livres são trocadas
  const esq = calcularDpq({ ...e, provas: [], estratos: undefined, fonteDpq: undefined })
  const conflito = esq.estado === 'conflito'
  const neutro = 1 / livres.length
  const nEstratos = base.usados.length
  const semHist = new Set(livres.filter((_, k) => base.emp[k] <= 0 && nEstratos < par.minProvasParaZero))
  const idx = (id: string) => livres.indexOf(id)
  const massa = soma(livres.filter((id) => !semHist.has(id)).map((id) => base.emp[idx(id)]))
  const bruta = livres.map((id, k) => (semHist.has(id) ? neutro : massa > 0 ? (base.emp[k] / massa) * (1 - semHist.size * neutro) : neutro))
  const sb = soma(bruta)
  const E = base.evidencia
  const final = bruta.map((b) => ((E * b) / sb + PRIOR_EM_QUESTOES * neutro) / (E + PRIOR_EM_QUESTOES))
  const sf = soma(final)
  const p = final.map((x) => x / sf)
  // sensibilidade: o mesmo cálculo com outros pesos (sem recência, sem semelhança, ambos desligados)
  const alternativos = [{ recencia: false, semelhanca: true }, { recencia: true, semelhanca: false }, { recencia: false, semelhanca: false }].map((c) => {
    const x = participacoes(livres, estratos, e.hoje, par.meiaVidaAnos, c)
    return x.usados.length ? x.emp.map((v, k) => (semHist.has(livres[k]) ? neutro : v)) : null
  })
  const faixas = livres.map((_, k) => {
    const vals = [p[k], ...alternativos.filter((a): a is number[] => !!a).map((a) => a[k] / (soma(a) || 1))]
    return { min: Math.min(...vals), max: Math.max(...vals) }
  })
  const sensibilidade = Math.max(...livres.map((_, k) => faixas[k].max - faixas[k].min))
  const confianca: LinhaDpq['confianca'] = nEstratos >= 3 && E >= 300 ? 'media' : E >= 100 ? 'baixa' : 'provisoria'
  const total = esq.total
  const saldo = esq.saldo
  const inteiros = total !== null && saldo !== null && !conflito ? maioresRestos(saldo, p) : null
  const linhasLivres: LinhaDpq[] = e.livres.map((m, k) => {
    const tem = total !== null && saldo !== null && !conflito
    return {
      id: m.id,
      nome: m.nome,
      origem: conflito ? 'desconhecido' : 'previsto',
      inteiro: tem ? inteiros![k] : null,
      esperado: tem ? saldo! * p[k] : null,
      participacao: conflito ? null : tem ? (saldo! * p[k]) / total! : p[k],
      confianca: conflito ? 'nenhuma' : confianca,
      tendencia: 'inconclusiva',
      faixa: !conflito && tem ? { min: saldo! * faixas[k].min, max: saldo! * faixas[k].max, unidade: 'questoes' } : !conflito ? { min: faixas[k].min, max: faixas[k].max, unidade: 'participacao' } : null,
      semHistorico: semHist.has(m.id),
      porque: conflito
        ? 'Conflito no bloco: veja o aviso.'
        : `Previsto por ${nEstratos} árvore(s) do Tec (${Math.round(E)} questões ponderadas). É a participação entre as questões da amostra, não a média de provas. ${semHist.has(m.id) ? 'Sem registro nas árvores: recebe a parte neutra, não zero. ' : ''}Confiança limitada à ${confianca === 'media' ? 'média' : confianca}: não foi validada contra provas reais.`,
    }
  })
  const porId = new Map(linhasLivres.map((l) => [l.id, l]))
  const faltas = [...esq.faltas.filter((x) => !/Provas anteriores completas/.test(x))]
  if (confianca === 'provisoria') faltas.push('Mais árvores (outros anos do mesmo filtro) ou uma árvore com mais questões.')
  return {
    ...esq,
    versao: `${esq.versao}+${VERSAO_DPQ_ARVORES}`,
    linhas: esq.linhas.map((l) => porId.get(l.id) ?? l),
    provas: [],
    provasCompletas: 0,
    provasEfetivas: 0,
    confianca: conflito ? 'nenhuma' : confianca,
    tendenciaAplicada: false,
    faltas,
    validacao: undefined,
    fonte: 'arvores',
    estratos: estratos.map((s) => ({ id: s.id, rotulo: s.rotulo, data: s.data, usado: base.usados.some((x) => x.s.id === s.id), motivo: s.elegivel ? (base.usados.some((x) => x.s.id === s.id) ? s.motivo : 'Sem questões nas matérias livres deste bloco.') : s.motivo, peso: base.usados.find((x) => x.s.id === s.id)?.w ?? 0, questoes: soma(livres.map((id) => s.porMateria[id] ?? 0)) })),
    sensibilidade,
  }
}

/** Escolhe a fonte da DPQ. Provas individuais seguem como padrão; árvores só quando elegíveis; nada de foto antiga quando nada serve. */
export function calcularDpqComFonte(e: EntradaDpq): SaidaDpq {
  const fonte = e.fonteDpq ?? 'provas'
  const provas = calcularDpq({ ...e, estratos: undefined, fonteDpq: undefined })
  if (fonte === 'provas' || !e.estratos?.length) return { ...provas, fonte: 'provas', ...(fonte !== 'provas' && !e.estratos?.length ? { avisoDaFonte: 'Nenhuma árvore ativa para este plano: usei as provas individuais.' } : {}) }
  const arv = calcularDpqAgregado(e, e.estratos)
  if (fonte === 'comparar') return { ...provas, fonte: 'provas', ...(arv ? { alternativa: arv } : { avisoDaFonte: 'As árvores não são elegíveis para este bloco; só as provas aparecem.' }) }
  if (fonte === 'arvores') return arv ?? { ...provas, fonte: 'provas', avisoDaFonte: `As árvores não servem para este bloco (${e.estratos.filter((s) => !s.elegivel).map((s) => s.motivo)[0] ?? 'sem questões nas matérias livres'}). Usei as provas individuais.` }
  // automático: dados oficiais já ficam fixos nos dois; entre as fontes, a que tem base validada para o bloco, com recuo explicado
  const provasServem = provas.provasCompletas >= PARAMETROS_DPQ.minProvasParaZero
  if (provasServem || !arv) return { ...provas, fonte: 'provas', avisoDaFonte: provasServem ? undefined : 'Sem provas completas suficientes nem árvore elegível: previsão provisória.' }
  return { ...arv, avisoDaFonte: 'Poucas provas completas: usei as árvores do Tec (provisório).' }
}

const memo = new WeakMap<object, Map<string, EstratoDpq[]>>()
/** Contexto de fonte para colocar na EntradaDpq a partir do estado do app. */
export function contextoDpq(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias'> & { fontes?: EstadoFontes }, hoje: string): Pick<EntradaDpq, 'fonteDpq' | 'estratos'> {
  const fonte = e.fontes?.fonteDpq
  if (!e.fontes || !fonte || fonte === 'provas') return {}
  let m = memo.get(e.fontes)
  if (!m) memo.set(e.fontes, (m = new Map()))
  const chave = `${hoje}|${e.materias.length}|${e.editalItens.length}|${e.equivalencias?.length ?? 0}|${Object.keys(e.fontes.decisoes).length}`
  let est = m.get(chave)
  if (!est) m.set(chave, (est = estratosDoPlano(e, hoje)))
  return { fonteDpq: fonte, estratos: est }
}


// ---------------------------------------------------------------- insumos dos pedidos e da validação

/** Matérias do plano com o quanto pesam e o quanto a previsão varia entre períodos e contra as provas (insumo do próximo pedido). */
export function materiasParaPedido(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'equivalencias' | 'provasAnteriores'> & Partial<Pick<EstadoApp, 'criterioProvas'>> & { fontes?: EstadoFontes }, hoje: string): { id: string; nome: string; impacto: number; divergencia: number }[] {
  const estratos = estratosDoPlano(e, hoje).filter((s) => s.elegivel)
  if (!estratos.length) return []
  const ids = e.materias.map((m) => m.id)
  const partes = estratos.map((s) => {
    const t = soma(ids.map((i) => s.porMateria[i] ?? 0))
    return ids.map((i) => (t > 0 ? (s.porMateria[i] ?? 0) / t : 0))
  })
  const totalQ = soma(estratos.map((s) => soma(ids.map((i) => s.porMateria[i] ?? 0))))
  const agregada = ids.map((i) => (totalQ > 0 ? soma(estratos.map((s) => s.porMateria[i] ?? 0)) / totalQ : 0))
  const provas = provasParaDpq(e, 'todos', hoje).filter((p) => !p.excluidaPor && p.ativa !== false)
  const tp = soma(provas.map((p) => soma(ids.map((i) => p.porMateria[i] ?? 0))))
  return e.materias.map((m, k) => {
    const v = partes.map((x) => x[k])
    const instab = v.length > 1 ? Math.max(...v) - Math.min(...v) : 0
    const contraProvas = tp > 0 ? Math.abs(agregada[k] - soma(provas.map((p) => p.porMateria[m.id] ?? 0)) / tp) : 0
    return { id: m.id, nome: m.nome, impacto: e.editalItens.filter((i) => i.materiaId === m.id).length, divergencia: Math.max(instab, contraProvas) }
  })
}
