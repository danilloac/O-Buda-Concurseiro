import { religar, type Cofre } from '../dominio/planos'
import { definirErros, somarMinutos } from '../dominio/giro'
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

/** A nuvem mudou depois da versão que este aparelho conhece? */
export const nuvemMudou = (carimboNuvem: string | null | undefined, base: string | null) => !!carimboNuvem && (!base || carimboNuvem > base)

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
