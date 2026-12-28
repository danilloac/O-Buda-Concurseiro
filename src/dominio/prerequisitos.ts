/**
 * Mapa de pré-requisitos (seção 10.2, T39). Relações vêm da pessoa ou de resposta de prompt externo, já validadas aqui.
 * `obrigatorio` = sem isto o assunto não anda; `recomendado` = ajuda, mas não bloqueia.
 */
export type TipoRelacao = 'obrigatorio' | 'recomendado'

export interface Relacao {
  /** Fundamento (vem antes). */
  de: string
  /** Assunto que depende dele. */
  para: string
  tipo: TipoRelacao
}

export interface ValidacaoRelacoes {
  validas: Relacao[]
  /** Descartadas, com o motivo: auto-referência, duplicada ou que fecharia um ciclo. */
  recusadas: { relacao: Relacao; motivo: string }[]
}

/** Aceita as relações em ordem; recusa a que fecha ciclo (a anterior já aceita vale). */
export function validarRelacoes(relacoes: Relacao[]): ValidacaoRelacoes {
  const validas: Relacao[] = []
  const recusadas: ValidacaoRelacoes['recusadas'] = []
  const alcanca = (origem: string, alvo: string): boolean => {
    const visto = new Set<string>()
    const pilha = [origem]
    while (pilha.length) {
      const x = pilha.pop() as string
      if (x === alvo) return true
      if (visto.has(x)) continue
      visto.add(x)
      for (const r of validas) if (r.de === x) pilha.push(r.para)
    }
    return false
  }
  for (const r of relacoes) {
    if (r.de === r.para) recusadas.push({ relacao: r, motivo: 'um assunto não pode ser pré-requisito dele mesmo' })
    else if (validas.some((v) => v.de === r.de && v.para === r.para)) recusadas.push({ relacao: r, motivo: 'relação repetida' })
    else if (alcanca(r.para, r.de)) recusadas.push({ relacao: r, motivo: 'fecharia um ciclo' })
    else validas.push(r)
  }
  return { validas, recusadas }
}

export interface AssuntoParaPrerequisito {
  id: string
  /** Ganho de pontos do assunto (já calculado pelo motor). */
  ganho: number
  /** Domínio estimado de 0 a 1; null = desconhecido. */
  dominio: number | null
}

export interface BeneficioIndireto {
  fundamento: string
  /** Pontos do próprio fundamento (não muda). */
  ganhoProprio: number
  /** Pontos dos dependentes que ficam travados por ele. NÃO se soma ao ganho do fundamento. */
  ganhoDestravado: number
  dependentes: string[]
  frase: string
}

export const DOMINIO_MIN_FUNDAMENTO = 0.5

/**
 * Fundamentos obrigatórios fracos (ou desconhecidos) de assuntos de alto ganho. O ganho destravado é só informativo e
 * serve para PRIORIZAR; os pontos dos dependentes não são somados de novo aos do fundamento (sem dupla contagem).
 */
export function beneficiosIndiretos(relacoes: Relacao[], assuntos: AssuntoParaPrerequisito[], minimoGanho = 0): BeneficioIndireto[] {
  const { validas } = validarRelacoes(relacoes)
  const por = new Map(assuntos.map((a) => [a.id, a]))
  const out: BeneficioIndireto[] = []
  for (const f of new Set(validas.filter((r) => r.tipo === 'obrigatorio').map((r) => r.de))) {
    const fund = por.get(f)
    if (!fund || (fund.dominio !== null && fund.dominio >= DOMINIO_MIN_FUNDAMENTO)) continue
    const deps = validas
      .filter((r) => r.de === f && r.tipo === 'obrigatorio')
      .map((r) => por.get(r.para))
      .filter((a): a is AssuntoParaPrerequisito => !!a && a.ganho > minimoGanho)
    if (!deps.length) continue
    const total = deps.reduce((s, a) => s + a.ganho, 0)
    out.push({
      fundamento: f,
      ganhoProprio: fund.ganho,
      ganhoDestravado: total,
      dependentes: deps.map((a) => a.id),
      frase: `${f} é base de ${deps.length} assunto(s) que valem ${total.toFixed(2)} ponto(s). Fortalecê-lo primeiro destrava esse ganho, sem somá-lo ao dele.`,
    })
  }
  return out.sort((a, b) => b.ganhoDestravado - a.ganhoDestravado)
}
