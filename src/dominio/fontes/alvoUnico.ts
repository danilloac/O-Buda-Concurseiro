// Fonte de verdade ÚNICA do alvo da coleta (concurso, órgão, banca, cargo, área) e do contexto escolhido (plano agregado ou um concurso).
// Todas as telas e o planejamento leem DAQUI. Nada é inventado: sugestão não vira valor sem um clique da pessoa; confirmado nunca é
// sobrescrito por inferência; divergências entre origens aparecem. Só apresentação e pedidos: nenhuma conta estatística lê este módulo.
//
// PRECEDÊNCIA (do mais forte ao mais fraco), por campo:
//   1. confirmado por concurso (`fontes.alvoPorConcurso[id]`), só quando um concurso individual está selecionado
//   2. critério de provas do plano (`criterioProvas.alvo`), gravado e usado nas contas de semelhança
//   3. informado na Central (`fontes.alvoManual`)
//   4. derivado do cadastro/provas importadas (`alvoDoPlano`; a banca vem do concurso/prova selecionado)
//   5. sugerido (nome do concurso, provas do mesmo órgão): só aparece como opção, nunca vira valor sozinho
import { alvoDoPlano } from '../dpqProvas'
import type { EstadoApp } from '../tipos'
import { sugestoesDoAlvo } from './alvoDaColeta'
import { norm } from '../planejarFontesBase'

export type OrigemDoCampo = 'confirmado' | 'cadastro' | 'inferido' | 'desconhecido'
export interface CampoResolvido {
  valor: string
  origem: OrigemDoCampo
  /** Em palavras: de onde veio. */
  fonte: string
  /** Outros valores não vazios de origens mais fracas que diferem do escolhido. */
  divergentes: { valor: string; fonte: string }[]
  /** Opções para confirmar com um clique (só quando o valor é desconhecido). */
  sugestoes: { valor: string; origem: string }[]
}
export interface ConcursoDoPlano { id: string; nome: string; banca: string; data: string }
export type ContextoEscolhido = { tipo: 'plano' } | { tipo: 'concurso'; provaId: string }
export interface InfoDoContexto {
  escolhido: ContextoEscolhido
  /** O que de fato vale: se o concurso escolhido não existe mais, volta ao plano. */
  efetivo: ContextoEscolhido
  concursos: ConcursoDoPlano[]
  /** Há mais de um concurso no plano. */
  varios: boolean
  /** Os concursos têm bancas diferentes: o plano agregado não tem uma banca só e a tendência da banca (U3) não se aplica a ele. */
  bancasDiferentes: boolean
  /** Precisa de uma escolha da pessoa antes de planejar (vários concursos, bancas diferentes e nada escolhido). */
  precisaEscolher: boolean
  nome: string
}
export interface AlvoResolvido {
  contexto: InfoDoContexto
  concurso: CampoResolvido
  orgao: CampoResolvido
  banca: CampoResolvido
  cargo: CampoResolvido
  area: CampoResolvido
  /** Algum campo tem valores diferentes em origens diferentes. */
  divergente: boolean
}

const t = (s: string | null | undefined) => (s ?? '').trim()

export function concursosDoPlano(e: Partial<EstadoApp>): ConcursoDoPlano[] {
  return (e.provas ?? []).filter((p) => t(p.nome)).map((p) => ({ id: p.id, nome: t(p.nome), banca: t(p.banca), data: p.data }))
}

export function contextoDaColetaDoPlano(e: Partial<EstadoApp>): InfoDoContexto {
  const concursos = concursosDoPlano(e)
  const escolhido: ContextoEscolhido = e.fontes?.contextoColeta?.tipo === 'concurso' && e.fontes.contextoColeta.provaId ? { tipo: 'concurso', provaId: e.fontes.contextoColeta.provaId } : { tipo: 'plano' }
  const existe = escolhido.tipo === 'concurso' && concursos.some((c) => c.id === escolhido.provaId)
  const efetivo: ContextoEscolhido = existe ? escolhido : { tipo: 'plano' }
  const bancas = new Set(concursos.map((c) => norm(c.banca)).filter(Boolean))
  const varios = concursos.length > 1
  const bancasDiferentes = bancas.size > 1
  const jaEscolheu = e.fontes?.contextoColeta !== undefined
  const nome = efetivo.tipo === 'concurso' ? concursos.find((c) => c.id === efetivo.provaId)!.nome : t(e.parametros?.concurso) || 'Plano sem nome'
  return { escolhido, efetivo, concursos, varios, bancasDiferentes, precisaEscolher: varios && bancasDiferentes && !jaEscolheu, nome }
}

const campo = (valor: string, origem: OrigemDoCampo, fonte: string, divergentes: CampoResolvido['divergentes'] = [], sugestoes: CampoResolvido['sugestoes'] = []): CampoResolvido => ({ valor, origem, fonte, divergentes, sugestoes })

/** Escolhe o primeiro valor não vazio da lista (já em ordem de precedência) e junta os outros que divergem. */
function escolher(fontes: { valor: string; origem: OrigemDoCampo; fonte: string }[], sugestoes: CampoResolvido['sugestoes'] = []): CampoResolvido {
  const com = fontes.filter((f) => t(f.valor))
  if (!com.length) return campo('', 'desconhecido', 'desconhecido', [], sugestoes)
  const [a, ...resto] = com
  const divergentes = resto.filter((r) => norm(r.valor) !== norm(a.valor)).map((r) => ({ valor: t(r.valor), fonte: r.fonte }))
  return campo(t(a.valor), a.origem, a.fonte, divergentes)
}

export function resolverAlvo(e: Partial<EstadoApp>, hoje: string): AlvoResolvido {
  const ctx = contextoDaColetaDoPlano(e)
  const a = alvoDoPlano(e, hoje)
  const crit = e.criterioProvas?.alvo
  const man = e.fontes?.alvoManual
  const doConcurso = ctx.efetivo.tipo === 'concurso' ? e.fontes?.alvoPorConcurso?.[ctx.efetivo.provaId] : undefined
  const sel = ctx.efetivo.tipo === 'concurso' ? ctx.concursos.find((c) => c.id === (ctx.efetivo as { provaId: string }).provaId) : undefined
  const sug = sugestoesDoAlvo({ parametros: (sel ? { ...e.parametros, concurso: '' } : e.parametros) as never, provas: (sel ? e.provas?.filter((p) => p.id === sel.id) : e.provas) ?? [], provasAnteriores: e.provasAnteriores, criterioProvas: e.criterioProvas, editalItens: e.editalItens ?? [] }, '')
  // Plano agregado com várias bancas e sem escolha: o derivado do critério/provas pertence a "um" concurso; não vale para o agregado.
  const derivadoValeParaTodos = !!sel || !ctx.varios || !ctx.bancasDiferentes
  const orgao = escolher([
    { valor: t(doConcurso?.orgao), origem: 'confirmado', fonte: 'informado por você para este concurso' },
    ...(sel ? [] : [{ valor: t(crit?.orgao), origem: 'confirmado' as const, fonte: 'critério de provas do plano' }, { valor: t(man?.orgao), origem: 'confirmado' as const, fonte: 'informado por você na Central' }]),
    ...(derivadoValeParaTodos && !sel ? [{ valor: t(a.orgao), origem: 'inferido' as const, fonte: 'provas importadas' }] : []),
  ], sug.orgao)
  const cargo = escolher([
    { valor: t(doConcurso?.cargo), origem: 'confirmado', fonte: 'informado por você para este concurso' },
    ...(sel ? [] : [{ valor: t(crit?.cargo), origem: 'confirmado' as const, fonte: 'critério de provas do plano' }, { valor: t(man?.cargo), origem: 'confirmado' as const, fonte: 'informado por você na Central' }]),
    ...(derivadoValeParaTodos && !sel ? [{ valor: t(a.cargo), origem: 'inferido' as const, fonte: 'provas importadas' }] : []),
  ], sug.cargo)
  const area = escolher([
    { valor: t(doConcurso?.area), origem: 'confirmado', fonte: 'informado por você para este concurso' },
    ...(sel ? [] : [{ valor: t(man?.area), origem: 'confirmado' as const, fonte: 'informado por você na Central' }]),
  ])
  let banca: CampoResolvido
  if (sel) banca = t(sel.banca) ? campo(t(sel.banca), 'cadastro', 'cadastro do concurso selecionado') : campo('', 'desconhecido', 'desconhecido')
  else if (ctx.varios && ctx.bancasDiferentes) banca = campo('', 'desconhecido', 'os concursos do plano têm bancas diferentes: escolha um concurso', ctx.concursos.filter((c) => c.banca).map((c) => ({ valor: c.banca, fonte: c.nome })))
  else banca = escolher([{ valor: t(e.provas?.[0]?.banca), origem: 'cadastro', fonte: 'cadastro do concurso' }, { valor: t(a.banca), origem: 'inferido', fonte: 'provas importadas' }])
  const concurso = campo(ctx.nome, e.parametros?.concurso || sel ? 'cadastro' : 'desconhecido', e.parametros?.concurso || sel ? 'cadastro do concurso' : 'desconhecido')
  const todos = [orgao, banca, cargo, area]
  return { contexto: ctx, concurso, orgao, banca, cargo, area, divergente: todos.some((c) => c.divergentes.length > 0) }
}

/** Texto curto de onde veio cada campo, para o quadro "o que o app sabe". */
export const textoDaOrigem = (c: CampoResolvido) => (c.origem === 'desconhecido' ? 'desconhecido' : c.origem === 'confirmado' ? 'confirmado por você' : c.origem === 'cadastro' ? 'do cadastro' : 'inferido das provas importadas (confira)')
