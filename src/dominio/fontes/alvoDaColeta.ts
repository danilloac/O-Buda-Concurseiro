import { aplicarCriterioDasProvas } from '../importacao'
import { fontesVazias } from './serie'
import { norm, provasDoEstadoSeguro } from '../planejarFontesBase'
import type { EstadoApp } from '../tipos'

/**
 * Órgão e cargo do concurso-alvo. Fica gravado num lugar só, `criterioProvas.alvo` do plano (o mesmo que Pontos da Prova e a
 * semelhança das provas leem). Com "Dar mais peso às provas parecidas" desligado, esses dois campos não entram em nenhuma conta;
 * ligado, eles mudam os pesos das provas e a gravação refaz a previsão pelo caminho normal (`aplicarCriterioDasProvas`).
 */
export interface SugestaoDoCampo { valor: string; origem: string }
export interface SugestoesDoAlvo { orgao: SugestaoDoCampo[]; cargo: SugestaoDoCampo[] }

// Siglas de órgão: TRT 8, TRF 4, TRE-PB, TJPB, TJ-SP, TCU. Só uma sugestão (o cadastro não diz isso), nunca um fato confirmado.
const SIGLA = /^[A-ZÀ-Ú]{2,7}(?:[\s-]*(?:\d{1,3}(?:ª|º)?|[A-Z]{2}))?$/
const SIGLA_COM_NUMERO = /^[A-Za-zÀ-ú]{2,}[\s-]*\d{1,3}(?:ª|º|a)?$/
/** Primeira parte do nome, antes de " – ", " - " ou "/" ("TJPB – Analista Judiciário" → "TJPB"). */
const parteInicial = (n: string) => n.split(/\s+[–—-]\s+|\s*\/\s*/)[0].trim()

/** Sugestões que dá para tirar do cadastro; nunca grava. Nome tipo "TRT 8" sugere o órgão; cargos vêm das provas já importadas do mesmo órgão. */
export function sugestoesDoAlvo(e0: Pick<EstadoApp, 'parametros' | 'provas' | 'provasAnteriores' | 'criterioProvas' | 'editalItens'> & { fontes?: EstadoApp['fontes'] }, orgaoAtual = ''): SugestoesDoAlvo {
  // Com um concurso escolhido, só as sugestões dele (nunca as do nome do plano nem dos outros concursos).
  const ctx = e0.fontes?.contextoColeta
  const sel = ctx?.tipo === 'concurso' ? (e0.provas ?? []).find((p) => p.id === ctx.provaId) : undefined
  const e = sel ? { ...e0, parametros: { ...e0.parametros, concurso: '' }, provas: [sel] } : e0
  const orgao: SugestaoDoCampo[] = []
  const nomes = [e.parametros?.concurso, ...(e.provas ?? []).map((p) => p.nome)].map((s) => (s ?? '').trim()).filter(Boolean)
  for (const n of nomes) {
    const ini = parteInicial(n)
    if ((SIGLA_COM_NUMERO.test(ini) || SIGLA.test(ini)) && !orgao.some((o) => norm(o.valor) === norm(ini))) orgao.push({ valor: ini, origem: 'nome do concurso' })
  }
  const provas = provasDoEstadoSeguro(e as never)
  const doOrgao = (orgaoAtual || orgao[0]?.valor || '').trim()
  const cont = new Map<string, { valor: string; n: number }>()
  for (const p of provas) {
    if (!p.cargo?.trim()) continue
    if (doOrgao && norm(p.orgao ?? '') !== norm(doOrgao)) continue
    const k = norm(p.cargo)
    const x = cont.get(k) ?? { valor: p.cargo.trim(), n: 0 }
    x.n++
    cont.set(k, x)
  }
  const cargo = [...cont.values()].sort((a, b) => b.n - a.n).slice(0, 3).map((x) => ({ valor: x.valor, origem: `${x.n} prova(s) importada(s) do seu órgão` }))
  return { orgao, cargo }
}

export const semelhancaLigada = (e: Pick<EstadoApp, 'criterioProvas'>) => !!e.criterioProvas?.semelhanca

/**
 * Grava órgão e/ou cargo num lugar só. Com critério de provas gravado no plano, é `criterioProvas.alvo` (desligada a semelhança, não
 * entra em nenhuma conta; ligada, refaz a previsão pelo caminho normal). Sem critério gravado não se cria um (isso mudaria contas
 * em alguns planos): o valor vai para `fontes.alvoManual`, que só aparece nas telas.
 */
export function gravarAlvoDaColeta(e: EstadoApp, campos: { orgao?: string; cargo?: string; area?: string }, hoje: string): EstadoApp {
  // Concurso individual escolhido: o valor é só dele (nunca mistura com os outros concursos do plano) e não entra em nenhuma conta.
  const ctx = e.fontes?.contextoColeta
  if (ctx?.tipo === 'concurso' && ctx.provaId && (e.provas ?? []).some((p) => p.id === ctx.provaId)) {
    const antes = e.fontes?.alvoPorConcurso?.[ctx.provaId] ?? {}
    const novoC = { ...antes, ...(campos.orgao !== undefined ? { orgao: campos.orgao.trim() } : {}), ...(campos.cargo !== undefined ? { cargo: campos.cargo.trim() } : {}), ...(campos.area !== undefined ? { area: campos.area.trim() } : {}) }
    const f = e.fontes ?? fontesVazias()
    return { ...e, fontes: { ...f, alvoPorConcurso: { ...(f.alvoPorConcurso ?? {}), [ctx.provaId]: novoC } } }
  }
  const area = campos.area !== undefined ? { area: campos.area.trim() } : {}
  const novo = (a: { orgao?: string; cargo?: string }) => ({ ...a, ...(campos.orgao !== undefined ? { orgao: campos.orgao.trim() } : {}), ...(campos.cargo !== undefined ? { cargo: campos.cargo.trim() } : {}) })
  const c = e.criterioProvas
  if (!c) return { ...e, fontes: { ...(e.fontes ?? fontesVazias()), alvoManual: { ...novo(e.fontes?.alvoManual ?? {}), ...area } } }
  const criterio = { ...c, alvo: { ...c.alvo, ...novo({ orgao: c.alvo.orgao, cargo: c.alvo.cargo }) } }
  const { alvoManual: _m, ...resto } = e.fontes ?? fontesVazias()
  void _m
  const areaGuardada = { ...(e.fontes?.alvoManual?.area ? { area: e.fontes.alvoManual.area } : {}), ...area }
  // um lugar só: órgão e cargo antigos de alvoManual somem quando o critério passa a valer; a área não tem lugar no critério e fica aqui
  const base = e.fontes?.alvoManual || Object.keys(area).length ? { ...e, fontes: { ...resto, ...(Object.keys(areaGuardada).length ? { alvoManual: areaGuardada } : {}) } } : e
  if (c.semelhanca) return aplicarCriterioDasProvas(base, criterio, hoje)
  return { ...base, criterioProvas: criterio }
}

/** Preenche só o que ainda está vazio (ex.: dados que vieram do edital por IA). Nunca sobrescreve o que a pessoa já informou; com a semelhança ligada não mexe (mudaria pesos). */
export function preencherAlvoSeVazio(e: EstadoApp, achados: { orgao?: string; cargo?: string; area?: string }, hoje: string): EstadoApp {
  if (semelhancaLigada(e)) return e
  const atual = { orgao: e.criterioProvas?.alvo.orgao || e.fontes?.alvoManual?.orgao || '', cargo: e.criterioProvas?.alvo.cargo || e.fontes?.alvoManual?.cargo || '', area: e.fontes?.alvoManual?.area || '' }
  const campos: { orgao?: string; cargo?: string; area?: string } = {}
  for (const k of ['orgao', 'cargo', 'area'] as const) if (!atual[k] && achados[k]?.trim()) campos[k] = achados[k]
  return Object.keys(campos).length ? gravarAlvoDaColeta(e, campos, hoje) : e
}

/** Escolhe para qual contexto a coleta vale: o plano agregado ou um concurso individual. Só orienta planejamento, importação e telas; nenhuma conta muda. */
export function gravarContextoDaColeta(e: EstadoApp, ctx: { tipo: 'plano' } | { tipo: 'concurso'; provaId: string }): EstadoApp {
  const f = e.fontes ?? fontesVazias()
  return { ...e, fontes: { ...f, contextoColeta: ctx.tipo === 'plano' ? { tipo: 'plano' } : { tipo: 'concurso', provaId: ctx.provaId } } }
}
