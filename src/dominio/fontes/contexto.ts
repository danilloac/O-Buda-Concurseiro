import type { Cofre } from '../planos'
import { todosOsPlanos } from '../planos'
import { alvoSugerido } from '../planejarFontes'
import type { EstadoApp } from '../tipos'

export interface PlanoDoContexto { id: string; nome: string; banca: string | null; orgao: string; cargo: string; ativo: boolean; emFoco: boolean; emEspera: boolean }
export interface ContextoDaColeta {
  /** 'unico' = só um plano; 'por-plano' = vários planos, e a Central trabalha sempre com um por vez (o ativo). */
  escopo: 'unico' | 'por-plano'
  planos: PlanoDoContexto[]
  ativo: PlanoDoContexto
}

/**
 * Contexto inequívoco da Central de Fontes: as fontes, o plano de coleta e o cálculo pertencem ao plano ativo.
 * Banca, órgão e cargo vêm de cada plano e nunca são misturados ou deduzidos de outro. Estudar vários concursos juntos só afeta o ciclo.
 */
export function contextoDaColeta(c: Pick<Cofre, 'atual' | 'outros' | 'concursos'>, hoje: string): ContextoDaColeta {
  const foco = new Set(c.concursos?.emFoco ?? [])
  const de = (e: EstadoApp, ativo: boolean): PlanoDoContexto => {
    // descreve o PLANO inteiro, sem o recorte escolhido (o recorte aparece separado no seletor)
    const a = alvoSugerido({ ...e, fontes: e.fontes ? { ...e.fontes, contextoColeta: undefined } : e.fontes }, hoje)
    return { id: e.planoId ?? '', nome: e.parametros?.concurso?.trim() || 'Plano sem nome', banca: a.banca, orgao: a.orgao, cargo: a.cargo, ativo, emFoco: foco.has(e.planoId ?? ''), emEspera: !!e.emEspera }
  }
  const planos = todosOsPlanos(c as Cofre).map((e) => de(e, e.planoId === c.atual.planoId))
  return { escopo: planos.length > 1 ? 'por-plano' : 'unico', planos, ativo: planos.find((p) => p.ativo)! }
}
