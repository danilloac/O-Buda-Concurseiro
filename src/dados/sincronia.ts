import { religar, type Cofre } from '../dominio/planos'
import { definirErros, somarMinutos } from '../dominio/giro'
import { removerSessao } from '../dominio/sessoes'
import type { EstadoApp, LogQuestao, SessaoEstudo } from '../dominio/tipos'

// Sincronia entre aparelhos. A nuvem guarda um documento só (todos os planos), e antes
// valia "o mais novo ganha": uma aba aberta desde ontem no computador, ao registrar algo,
// gravava por cima do que o celular tinha mandado no meio tempo (e o registro do celular
// sumia do Histórico). Agora cada mudança feita no aparelho fica guardada como uma
// operação até a nuvem confirmar; se a nuvem mudou desde a última vez que este aparelho
// a viu, ele baixa a versão nova e refaz as próprias mudanças em cima dela.

export type Mudanca = (c: Cofre) => Cofre

/** Marca o plano ativo como mudado agora (é por ele que nuvem e aparelho se comparam). */
export function carimbar(c: Cofre, agora = new Date()): Cofre {
  return { ...c, atual: { ...religar(c.atual), atualizadoEm: agora.toISOString() } }
}

/**
 * A nuvem mudou desde a versão que este aparelho conhece? Qualquer carimbo diferente conta.
 * Antes só contava um carimbo "mais novo", e o carimbo vem do relógio de cada aparelho: se
 * o relógio do celular estava atrás do computador, o que o celular gravava (zerar questões,
 * por exemplo) parecia "mais velho" e o computador nunca baixava.
 */
export const nuvemMudou = (carimboNuvem: string | null | undefined, base: string | null) => !!carimboNuvem && carimboNuvem !== base

/**
 * Refaz em cima da versão da nuvem as mudanças deste aparelho que ela ainda não tem.
 * Sem mudanças pendentes, fica a versão da nuvem como veio.
 */
export function reaplicar(nuvem: Cofre, pendentes: Mudanca[], agora = new Date()): Cofre {
  let c = nuvem
  for (const f of pendentes) {
    const n = f(c)
    if (n !== c) c = n
  }
  return c === nuvem ? nuvem : carimbar(c, agora)
}

/** Ids das sessões e linhas do Log de todos os planos (o que a nuvem tinha na última vez que este aparelho a viu). */
export function idsRegistros(c: Cofre): string[] {
  return [c.atual, ...c.outros].flatMap((p) => [...(p.sessoes ?? []).map((s) => s.id), ...p.log.map((l) => l.id)])
}

/**
 * Sessões e Log do plano ativo daqui que só existem neste aparelho: não estão na nuvem e
 * também não estavam nela da última vez que este aparelho a viu. O que a nuvem tinha e
 * agora não tem foi apagado em outro aparelho (zerar, excluir) e não volta. Antes tudo o
 * que faltava na nuvem era oferecido para "Recuperar", e o que foi zerado num aparelho
 * voltava pelo outro. Sem mudanças não enviadas, ou sem saber o que a nuvem tinha, nada
 * aqui conta como só daqui.
 */
export function soDesteAparelho(local: Cofre, nuvem: Cofre, naoEnviado: boolean, conhecidos: Set<string> | null): { sessoes: SessaoEstudo[]; log: LogQuestao[] } {
  if (!naoEnviado || !conhecidos) return { sessoes: [], log: [] }
  const naNuvem = new Set(idsRegistros(nuvem))
  const novo = (id: string) => !naNuvem.has(id) && !conhecidos.has(id)
  return { sessoes: (local.atual.sessoes ?? []).filter((s) => novo(s.id)), log: local.atual.log.filter((l) => novo(l.id)) }
}

/**
 * Desfazer um registro sem levar junto o que chegou de outro aparelho depois dele.
 * Antes o Desfazer trocava o estado inteiro pelo de antes, e refeito sobre a nuvem apagava
 * o que os outros aparelhos tinham gravado. Agora tira só o que o registro pôs (sessões,
 * Log, revisões agendadas) e volta só o que ele mudou e ninguém mudou de novo.
 */
export function desfazer(anterior: EstadoApp, depois: EstadoApp): (e: EstadoApp) => EstadoApp {
  return (e) => {
    if (e === depois) return anterior
    let n: EstadoApp = { ...e }
    const ids = <T extends { id: string }>(xs: T[] | undefined) => new Set((xs ?? []).map((x) => x.id))
    // Sessões: tira as que o registro criou (descontando do giro) e devolve as que ele tirou.
    const antesS = ids(anterior.sessoes)
    for (const s of depois.sessoes ?? []) if (!antesS.has(s.id)) n = removerSessao(n, s.id)
    const depoisS = ids(depois.sessoes)
    const agoraS = ids(n.sessoes)
    const voltam = (anterior.sessoes ?? []).filter((s) => !depoisS.has(s.id) && !agoraS.has(s.id))
    if (voltam.length) n = { ...n, sessoes: [...n.sessoes, ...voltam].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)) }
    // Log e revisões agendadas: o mesmo, sem mexer no giro.
    for (const k of ['log', 'agendadas'] as const) {
      const a = (anterior[k] ?? []) as { id: string }[]
      const d = (depois[k] ?? []) as { id: string }[]
      const ia = ids(a)
      const id = ids(d)
      const criados = new Set(d.filter((x) => !ia.has(x.id)).map((x) => x.id))
      const atual = ((n[k] ?? []) as { id: string }[]).filter((x) => !criados.has(x.id))
      const ja = ids(atual)
      const devolver = a.filter((x) => !id.has(x.id) && !ja.has(x.id))
      if (criados.size || devolver.length) n = { ...n, [k]: [...atual, ...devolver] }
    }
    // O resto: volta o que o registro mudou, se ninguém mudou de novo depois.
    const fora = new Set(['sessoes', 'log', 'agendadas', 'giro', 'atualizadoEm'])
    for (const k of Object.keys({ ...anterior, ...depois }) as (keyof EstadoApp)[]) {
      if (fora.has(k)) continue
      if (depois[k] !== anterior[k] && e[k] === depois[k]) n = { ...n, [k]: anterior[k] }
    }
    return n
  }
}

/** Sessões e linhas do Log que só existiam neste aparelho quando ele trocou sua cópia pela da nuvem. */
export interface CopiaLocal {
  em: string
  planoId?: string
  sessoes: SessaoEstudo[]
  log: LogQuestao[]
}

/** O que da cópia ainda falta no plano (ignora o que já voltou por outro caminho). */
export function faltandoDaCopia(e: EstadoApp, c: CopiaLocal | null): CopiaLocal | null {
  if (!c || (c.planoId && e.planoId && c.planoId !== e.planoId)) return null
  const ids = new Set((e.sessoes ?? []).map((s) => s.id))
  const logIds = new Set(e.log.map((l) => l.id))
  const sessoes = c.sessoes.filter((s) => !ids.has(s.id))
  const log = c.log.filter((l) => !logIds.has(l.id))
  return sessoes.length || log.length ? { ...c, sessoes, log } : null
}

/**
 * Devolve ao plano as sessões e o Log da cópia, com os mesmos ids. Sessão do giro atual
 * volta a somar no giro (a versão da nuvem não tinha esses minutos).
 */
export function recuperarCopia(e: EstadoApp, c: CopiaLocal): EstadoApp {
  const falta = faltandoDaCopia(e, c)
  if (!falta) return e
  let n: EstadoApp = { ...e, sessoes: [...(e.sessoes ?? []), ...falta.sessoes].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)), log: [...e.log, ...falta.log] }
  for (const s of falta.sessoes) {
    if (s.giro !== e.giro.numero) continue
    if (s.frente === 'erros') n = definirErros(n, (n.giro.errosMin ?? 0) + s.minutos)
    else if (s.materiaId && n.materias.some((m) => m.id === s.materiaId)) n = somarMinutos(n, s.materiaId, s.frente, s.minutos)
  }
  return n
}

/**
 * Ao entrar, qual cópia fica. A daqui só fica se tem mudanças que não foram enviadas e a
 * nuvem não mudou desde que ela foi baixada; em qualquer outro caso fica a nuvem (com as
 * mudanças desta abertura refeitas em cima). Antes valia o carimbo mais novo, e o app
 * mexer no estado ao abrir bastava para a cópia velha ir por cima da nuvem.
 */
export const ficaALocal = (naoEnviado: boolean, baseLocal: string | null, carimboNuvem: string) => naoEnviado && baseLocal === carimboNuvem
