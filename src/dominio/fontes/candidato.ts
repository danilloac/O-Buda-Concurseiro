import type { EstadoApp } from '../tipos'
import { assuntosDoPlano, pontuacao, type Assunto } from '../dominioAssunto'
import { comIncidenciaVigente } from '../incidencia'
import { fontesVazias } from './serie'
import { gravarUniversos, universosSemEvidencia, type ConfigUniversos, type ModeloPrevisao } from './universos'

/**
 * Prévia do cálculo candidato: roda a MESMA conta do plano (assuntosDoPlano) duas vezes, uma com o estado de hoje e outra com o estado
 * que ficaria depois de ligar. Nada é gravado. Se não der para calcular, devolve o motivo em vez de um número inventado.
 */
export interface MudancaDeAssunto {
  materia: string
  item: string
  posAntes: number | null
  posDepois: number | null
  porHoraAntes: number | null
  porHoraDepois: number | null
  esperadoAntes: number | null
  esperadoDepois: number | null
}
export interface MudancaDeMateria { materia: string; horasAntes: number; horasDepois: number }
export type ImpactoDaAtivacao =
  | { calculavel: false; motivo: string }
  | { calculavel: true; topo: number; entraramNoTopo: MudancaDeAssunto[]; sairamDoTopo: MudancaDeAssunto[]; moveram: MudancaDeAssunto[]; materias: MudancaDeMateria[]; semMudanca: boolean }

export const TAMANHO_DO_TOPO = 10

const achatar = (e: EstadoApp, hoje: string) => {
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
  const todos: (Assunto & { materia: string })[] = []
  for (const d of assuntosDoPlano(e, hoje).values()) for (const a of d.assuntos) todos.push({ ...a, materia: nomes.get(a.materiaId) ?? a.materiaId })
  // Assunto sem retorno calculável (matéria sem total de questões) fica fora da ordem: não é "zero", é indisponível.
  const ordenados = todos.filter((a) => !a.indisponivel).sort((a, b) => pontuacao(b) - pontuacao(a))
  const pos = new Map(ordenados.map((a, i) => [`${a.materiaId}|${a.n}`, i + 1]))
  return { todos, pos }
}

export const estadoComCandidato = (e: EstadoApp, cfg: Omit<ConfigUniversos, 'anterior' | 'alteradoEm' | 'versao'>, hoje: string): EstadoApp => ({ ...e, fontes: gravarUniversos(e.fontes ?? fontesVazias(), { ...cfg, ativo: true }, hoje) })

export function impactoDaAtivacao(e: EstadoApp, cfg: Omit<ConfigUniversos, 'anterior' | 'alteradoEm' | 'versao'>, hoje: string): ImpactoDaAtivacao {
  try {
    const cand = estadoComCandidato(e, cfg, hoje)
    if (universosSemEvidencia(cand, hoje)) return { calculavel: false, motivo: 'Nenhuma taxa medida com as séries escolhidas (ausentes, inelegíveis ou sem árvores ligadas ao edital). Ligar não mudaria nada: a incidência de hoje continuaria valendo.' }
    const antes = achatar(e, hoje)
    const depois = achatar(cand, hoje)
    const idx = (l: (Assunto & { materia: string })[]) => new Map(l.map((a) => [`${a.materiaId}|${a.n}`, a]))
    const ia = idx(antes.todos)
    const id = idx(depois.todos)
    const mud = (k: string): MudancaDeAssunto => {
      const a = ia.get(k)
      const d = id.get(k)
      const ref = d ?? a!
      return { materia: ref.materia, item: ref.item, posAntes: antes.pos.get(k) ?? null, posDepois: depois.pos.get(k) ?? null, porHoraAntes: a && !a.indisponivel ? a.porHora : null, porHoraDepois: d && !d.indisponivel ? d.porHora : null, esperadoAntes: a?.incidencia.esperado ?? null, esperadoDepois: d?.incidencia.esperado ?? null }
    }
    const topoDe = (p: Map<string, number>) => new Set([...p.entries()].filter(([, v]) => v <= TAMANHO_DO_TOPO).map(([k]) => k))
    const ta = topoDe(antes.pos)
    const td = topoDe(depois.pos)
    const entraram = [...td].filter((k) => !ta.has(k)).map(mud)
    const sairam = [...ta].filter((k) => !td.has(k)).map(mud)
    const moveram = [...td].filter((k) => ta.has(k) && antes.pos.get(k) !== depois.pos.get(k)).map(mud)
    const horas = (l: (Assunto & { materia: string })[]) => { const m = new Map<string, number>(); for (const a of l) m.set(a.materia, (m.get(a.materia) ?? 0) + a.horas); return m }
    const ha = horas(antes.todos)
    const hd = horas(depois.todos)
    const materias = [...new Set([...ha.keys(), ...hd.keys()])].map((materia) => ({ materia, horasAntes: ha.get(materia) ?? 0, horasDepois: hd.get(materia) ?? 0 })).filter((m) => Math.abs(m.horasAntes - m.horasDepois) > 0.005)
    return { calculavel: true, topo: TAMANHO_DO_TOPO, entraramNoTopo: entraram, sairamDoTopo: sairam, moveram, materias, semMudanca: !entraram.length && !sairam.length && !moveram.length && !materias.length }
  } catch (err) {
    return { calculavel: false, motivo: `Não foi possível calcular o impacto (${err instanceof Error ? err.message : 'erro desconhecido'}). Seu cálculo atual não foi alterado.` }
  }
}

export interface ResumoEmUso { ligado: boolean; modelo: ModeloPrevisao | null; series: number; modo: string }
export function resumoEmUso(e: EstadoApp): ResumoEmUso {
  const u = e.fontes?.universos
  return { ligado: !!u?.ativo, modelo: u?.ativo ? u.modelo : null, series: u ? new Set([...u.u2SerieIds, ...u.u3SerieIds]).size : 0, modo: e.fontes?.efetiva?.modo ?? 'padrão' }
}

export type ResultadoDaAtivacao = { ok: true; fontes: NonNullable<EstadoApp['fontes']> } | { ok: false; erro: string }

/**
 * Liga ou desliga o novo cálculo só se o resultado for calculável. Qualquer falha devolve o motivo e NADA para gravar:
 * a configuração anterior continua exatamente como estava (nenhuma gravação parcial).
 */
export function aplicarAtivacao(e: EstadoApp, cfg: Omit<ConfigUniversos, 'anterior' | 'alteradoEm' | 'versao'>, ativo: boolean, hoje: string): ResultadoDaAtivacao {
  try {
    const fontes = gravarUniversos(e.fontes ?? fontesVazias(), { ...cfg, ativo }, hoje)
    const cand = { ...e, fontes }
    if (ativo && universosSemEvidencia(cand, hoje)) return { ok: false, erro: 'Nenhuma taxa medida com as séries escolhidas: o cálculo anterior foi mantido.' }
    comIncidenciaVigente(cand, hoje) // exercita a conta: se quebrar, cai no catch e nada é gravado
    return { ok: true, fontes }
  } catch (err) {
    return { ok: false, erro: `Não consegui ${ativo ? 'ligar' : 'desligar'} o novo cálculo (${err instanceof Error ? err.message : 'erro desconhecido'}). O cálculo anterior foi mantido.` }
  }
}
