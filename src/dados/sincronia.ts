import { religar, type Cofre } from '../dominio/planos'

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
