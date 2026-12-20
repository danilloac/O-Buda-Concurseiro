import { diasEntre } from './datas'
import { arred, type LinhaGiro } from './giro'
import type { EstadoApp, Parametros } from './tipos'

/**
 * Ritmo de cada matéria no giro: quanto falta para o ideal, se ela está atrás do ritmo da
 * semana (déficit) e há quantos dias não é estudada (matéria parada).
 */

export const DIAS_PARADA_PADRAO = 7
/** Déficit abaixo disso não vira aviso (meia passada de estudo não é atraso). */
export const ATRASO_MINIMO = 15

export const diasParada = (p: Pick<Parametros, 'diasMateriaParada'>): number => {
  const v = p.diasMateriaParada
  return typeof v === 'number' && v >= 1 ? Math.round(v) : DIAS_PARADA_PADRAO
}

export interface RitmoMateria {
  materiaId: string
  nome: string
  feito: number
  ideal: number
  /** Minutos que faltam para o ideal do giro (0 quando já passou). */
  faltaIdeal: number
  /** Quanto a matéria está atrás do ritmo: o ideal proporcional aos dias do giro menos o feito. */
  atraso: number
  atrasada: boolean
  /** Último estudo da matéria (sessão ou questões no Log); null = nunca. */
  ultimo: string | null
  /** Dias desde o último estudo; null = nunca estudada. */
  dias: number | null
  parada: boolean
}

/** Parte da semana do giro que já passou (o giro tem 7 dias de referência). Dia 1 = 1/7. */
export function fracaoDoGiro(inicio: string, hoje: string): number {
  if (!inicio) return 1
  return Math.min(1, Math.max(0, (diasEntre(inicio, hoje) + 1) / 7))
}

/** Último dia em que cada matéria foi estudada: sessões (menos caderno de erros) e Log. */
export function ultimoEstudo(e: Pick<EstadoApp, 'sessoes' | 'log'>): Map<string, string> {
  const out = new Map<string, string>()
  const ver = (id: string | null, data: string) => {
    if (!id || !data) return
    const ja = out.get(id)
    if (!ja || data > ja) out.set(id, data)
  }
  for (const s of e.sessoes ?? []) if (s.frente !== 'erros' && s.minutos > 0) ver(s.materiaId, s.data)
  for (const l of e.log) if (l.resolvidas > 0) ver(l.materiaId, l.data)
  return out
}

export function ritmoDasMaterias(e: Pick<EstadoApp, 'sessoes' | 'log' | 'giro' | 'parametros'>, linhas: LinhaGiro[], hoje: string): RitmoMateria[] {
  const frac = fracaoDoGiro(e.giro.inicio, hoje)
  const ultimos = ultimoEstudo(e)
  const limite = diasParada(e.parametros)
  const diasDoGiro = e.giro.inicio ? diasEntre(e.giro.inicio, hoje) : 0
  return linhas.map((l) => {
    const ideal = l.metas.ideal
    const feito = l.minutos
    const atraso = Math.max(0, arred(ideal * frac - feito))
    const ultimo = ultimos.get(l.materia.id) ?? null
    const dias = ultimo ? Math.max(0, diasEntre(ultimo, hoje)) : null
    return {
      materiaId: l.materia.id,
      nome: l.materia.nome,
      feito,
      ideal,
      faltaIdeal: Math.max(0, ideal - feito),
      atraso,
      atrasada: atraso >= ATRASO_MINIMO && feito < ideal,
      ultimo,
      dias,
      // Nunca estudada só conta como parada quando o giro já tem a idade do limite.
      parada: dias !== null ? dias >= limite : diasDoGiro >= limite,
    }
  })
}

/** Matérias que pedem atenção: paradas primeiro (as mais antigas), depois as mais atrasadas. */
export function materiasEmAtencao(ritmos: RitmoMateria[]): RitmoMateria[] {
  const paradas = ritmos.filter((r) => r.parada).sort((a, b) => (b.dias ?? 999) - (a.dias ?? 999))
  const atrasadas = ritmos.filter((r) => !r.parada && r.atrasada).sort((a, b) => b.atraso - a.atraso)
  return [...paradas, ...atrasadas]
}

export const textoParada = (r: Pick<RitmoMateria, 'dias'>): string =>
  r.dias === null ? 'sem estudo registrado' : r.dias === 1 ? 'parada há 1 dia' : `parada há ${r.dias} dias`
