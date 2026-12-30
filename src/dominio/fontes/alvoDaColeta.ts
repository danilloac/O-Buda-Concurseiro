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

const SIGLA_COM_NUMERO = /^[A-Za-zÀ-ú]{2,}[\s-]*\d{1,3}(?:ª|º|a)?$/
const SIGLA_SOZINHA = /^[A-ZÀ-Ú]{3,}$/

/** Sugestões que dá para tirar do cadastro; nunca grava. Nome tipo "TRT 8" sugere o órgão; cargos vêm das provas já importadas do mesmo órgão. */
export function sugestoesDoAlvo(e: Pick<EstadoApp, 'parametros' | 'provas' | 'provasAnteriores' | 'criterioProvas' | 'editalItens'>, orgaoAtual = ''): SugestoesDoAlvo {
  const orgao: SugestaoDoCampo[] = []
  const nomes = [e.parametros?.concurso, ...(e.provas ?? []).map((p) => p.nome)].map((s) => (s ?? '').trim()).filter(Boolean)
  for (const n of nomes) {
    if ((SIGLA_COM_NUMERO.test(n) || SIGLA_SOZINHA.test(n)) && !orgao.some((o) => norm(o.valor) === norm(n))) orgao.push({ valor: n, origem: 'nome do concurso' })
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
export function gravarAlvoDaColeta(e: EstadoApp, campos: { orgao?: string; cargo?: string }, hoje: string): EstadoApp {
  const novo = (a: { orgao?: string; cargo?: string }) => ({ ...a, ...(campos.orgao !== undefined ? { orgao: campos.orgao.trim() } : {}), ...(campos.cargo !== undefined ? { cargo: campos.cargo.trim() } : {}) })
  const c = e.criterioProvas
  if (!c) return { ...e, fontes: { ...(e.fontes ?? fontesVazias()), alvoManual: novo(e.fontes?.alvoManual ?? {}) } }
  const criterio = { ...c, alvo: { ...c.alvo, ...novo({ orgao: c.alvo.orgao, cargo: c.alvo.cargo }) } }
  const { alvoManual: _m, ...resto } = e.fontes ?? fontesVazias()
  void _m
  const base = e.fontes?.alvoManual ? { ...e, fontes: resto } : e // um lugar só: o antigo some quando o critério passa a valer
  if (c.semelhanca) return aplicarCriterioDasProvas(base, criterio, hoje)
  return { ...base, criterioProvas: criterio }
}
