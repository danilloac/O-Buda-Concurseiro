import { assuntosDoEstado, type Assunto } from './dominioAssunto'
import { dominioDeContagens, PRIOR_PESO, type Dominio } from './dominioMateria'
import { calcularNota, type ResultadoNota } from './notaSimulada'
import type { EstadoApp } from './tipos'

/**
 * Projeção da nota em três cenários (conservador, intermediário e otimista).
 *
 * Reaproveita a Nota simulada: cada cenário é a mesma conta (blocos, pesos, anula errada, nota mínima por
 * bloco, cota) com o acerto de cada matéria trocado por um valor do cenário. Assim os critérios eliminatórios
 * valem em cada cenário sem regra paralela.
 *
 * Acerto da matéria no cenário (só matérias com questões; as sem dados ficam fora, como na projeção parcial):
 *  - intermediário = acerto estimado (o mesmo domínio estimado das matérias e assuntos: puxado para 50%
 *    quando há poucas questões);
 *  - conservador / otimista = estimado − / + Z × erro padrão, com erro padrão = √(p(1−p) ÷ (questões + PRIOR_PESO)).
 *    Poucas questões deixam a faixa mais larga. É um intervalo de ~80% do acerto, não uma probabilidade de aprovação.
 *
 * Melhorias de domínio ("e se"): levam à meta de acerto os N assuntos de maior ganho; a parte do assunto na
 * matéria × o que falta até a meta soma no acerto da matéria, em cada cenário.
 */

export const Z_CENARIO = 1.28

export type IdCenario = 'conservador' | 'intermediario' | 'otimista'
export const NOMES_CENARIO: Record<IdCenario, string> = { conservador: 'Conservador', intermediario: 'Intermediário', otimista: 'Otimista' }

export interface Cenario {
  id: IdCenario
  nome: string
  res: ResultadoNota
  nota: number | null
  /** Blocos abaixo da nota mínima neste cenário (eliminatório). */
  blocosAbaixo: string[]
}

export interface MateriaProjetada {
  materiaId: string
  nome: string
  resolvidas: number
  dominio: Dominio
  /** Acerto por cenário, já com as melhorias simuladas. */
  pct: Record<IdCenario, number>
}

export type ConfiancaProjecao = 'sem dados' | 'baixa' | 'média' | 'alta'

export interface Projecao {
  cenarios: Cenario[]
  materias: MateriaProjetada[]
  resolvidas: number
  /** Parte das questões da prova com desempenho medido (0 a 1). */
  cobertura: number
  confianca: ConfiancaProjecao
  /** Poucos dados: os cenários são só uma ideia aproximada. */
  provisoria: boolean
  semDados: string[]
  /** Quantos assuntos foram levados à meta na simulação. */
  melhorias: Assunto[]
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Assuntos que mais elevam a nota (maior ganho), os n primeiros. */
export function assuntosQueMaisElevam(e: EstadoApp, hoje: string, n: number): Assunto[] {
  if (n <= 0) return []
  return [...assuntosDoEstado(e, hoje).values()]
    .flatMap((d) => d.assuntos)
    .filter((a) => a.ganho > 0.0005 && a.incidencia.esperado !== null)
    .sort((a, b) => b.ganho - a.ganho || a.dominio.estimado - b.dominio.estimado || a.n - b.n)
    .slice(0, n)
}

export function confiancaDaProjecao(resolvidas: number, cobertura: number): ConfiancaProjecao {
  if (resolvidas <= 0 || cobertura <= 0) return 'sem dados'
  if (resolvidas < 50 || cobertura < 0.5) return 'baixa'
  if (resolvidas < 200 || cobertura < 0.8) return 'média'
  return 'alta'
}

export function projetarNota(e: EstadoApp, hoje: string, melhorias: Assunto[] = []): Projecao | null {
  const base = calcularNota(e, hoje)
  if (!base.blocos.length) return null
  const meta = e.parametros.metaAcerto

  // O quanto cada matéria sobe se os assuntos escolhidos chegarem à meta.
  const bonus = new Map<string, number>()
  for (const a of melhorias) bonus.set(a.materiaId, (bonus.get(a.materiaId) ?? 0) + a.incidencia.parte * Math.max(0, meta - a.dominio.estimado))

  const materias: MateriaProjetada[] = []
  for (const l of base.blocos.flatMap((b) => b.linhas)) {
    if (l.pctMedido === null || l.resolvidas <= 0) continue
    const acertos = Math.round(l.pctMedido * l.resolvidas)
    const dominio = dominioDeContagens({ resolvidas: l.resolvidas, acertos, rec: 0, acRec: 0, ultimo: null }, meta, hoje)
    const p = dominio.estimado
    const erro = Math.sqrt((p * (1 - p)) / (l.resolvidas + PRIOR_PESO))
    const extra = bonus.get(l.materia.id) ?? 0
    materias.push({
      materiaId: l.materia.id,
      nome: l.materia.nome,
      resolvidas: l.resolvidas,
      dominio,
      pct: { conservador: clamp01(p - Z_CENARIO * erro + extra), intermediario: clamp01(p + extra), otimista: clamp01(p + Z_CENARIO * erro + extra) },
    })
  }

  const cenarios: Cenario[] = (['conservador', 'intermediario', 'otimista'] as const).map((id) => {
    const eSe: Record<string, number> = {}
    for (const m of materias) eSe[m.materiaId] = m.pct[id]
    const res = calcularNota(e, hoje, eSe)
    return { id, nome: NOMES_CENARIO[id], res, nota: res.nota, blocosAbaixo: res.blocos.filter((b) => b.abaixoDoMinimo).map((b) => b.nome) }
  })

  const resolvidas = materias.reduce((s, m) => s + m.resolvidas, 0)
  const cobertura = base.questoes ? base.cobertas / base.questoes : 0
  const confianca = confiancaDaProjecao(resolvidas, cobertura)
  return {
    cenarios,
    materias,
    resolvidas,
    cobertura,
    confianca,
    provisoria: confianca === 'sem dados' || confianca === 'baixa',
    semDados: base.semDados.map((m) => m.nome),
    melhorias,
  }
}
