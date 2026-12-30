// Conferência da hierarquia: contagem inclusiva × exclusiva, residual do pai, sobreposição e totais. Nunca soma pai + filhos.
import type { ArvoreLida, NoLido } from './leitor'

export type EstadoDoNo = 'ok' | 'residual' | 'excede' | 'filho-sem-contagem' | 'sem-contagem'

export interface NoConferido extends NoLido {
  folha: boolean
  /** Soma dos filhos diretos (null quando algum filho não tem contagem). */
  somaFilhos: number | null
  /** Parte que pertence só a este nó: folha = a contagem; pai = contagem − soma dos filhos (residual). null = indeterminada. */
  exclusiva: number | null
  estado: EstadoDoNo
}

/** Pedaço exclusivo de questões: a unidade que se liga ao edital. As parcelas de uma matéria somam o total dela, sem repetição. */
export interface Parcela {
  noId: string
  nome: string
  caminho: string[]
  materia: string
  materiaId: string
  contagem: number
  /** folha; residual do pai (abrangência do próprio agrupador); agregado (filhos inconsistentes ou incompletos: só o total do pai vale). */
  tipo: 'folha' | 'residual' | 'agregado'
  semClassificacao: boolean
}

export interface Metricas {
  nos: number
  materias: number
  intermediarios: number
  folhas: number
  profundidadeMax: number
  somaRaizes: number
  somaFolhas: number
  /** A soma indevida de todas as linhas com contagem (só para mostrar que NÃO é usada). */
  somaDeTodasAsLinhas: number
  paisDivergentes: number
  paisComResidual: number
  paisQueExcedem: number
  percentuaisCoerentes: number
  percentuaisComparaveis: number
  somaPercentuaisRaizes: number
  folhasSemClassificacao: number
  questoesSemClassificacao: number
  questoesEmFolhasNomeadas: number
}

export interface AlertaConferencia {
  codigo: 'excede' | 'residual' | 'filho-sem-contagem' | 'total-diverge' | 'raiz-sem-contagem'
  texto: string
  noId?: string
}

export interface Conferencia {
  nos: NoConferido[]
  parcelas: Parcela[]
  /** Soma das matérias (nível zero): é o total reconstruído da colagem, não declarado pelo Tec. */
  totalReconstruido: number
  /** O que a colagem declarou (ou null). */
  totalDeclarado: number | null
  metricas: Metricas
  alertas: AlertaConferencia[]
}

export function conferir(arvore: ArvoreLida): Conferencia {
  const porId = new Map(arvore.nos.map((n) => [n.id, n]))
  const alertas: AlertaConferencia[] = []
  const nos: NoConferido[] = arvore.nos.map((n) => {
    const folha = n.filhos.length === 0
    const filhos = n.filhos.map((f) => porId.get(f)!)
    const soma = folha ? null : filhos.every((f) => f.contagem !== null) ? filhos.reduce((s, f) => s + (f.contagem ?? 0), 0) : null
    let estado: EstadoDoNo = 'ok'
    let exclusiva: number | null = n.contagem
    if (n.contagem === null) {
      estado = 'sem-contagem'
      exclusiva = null
    } else if (!folha) {
      if (soma === null) {
        estado = 'filho-sem-contagem'
        exclusiva = null
        alertas.push({ codigo: 'filho-sem-contagem', texto: `"${n.nome}": algum filho veio sem contagem; uso só o total do próprio assunto, sem detalhar.`, noId: n.id })
      } else if (soma > n.contagem) {
        estado = 'excede'
        exclusiva = null
        alertas.push({ codigo: 'excede', texto: `"${n.nome}" tem ${n.contagem} e os filhos somam ${soma}: pode haver questão em mais de um assunto. Não normalizei; uso só o total do pai.`, noId: n.id })
      } else if (soma < n.contagem) {
        estado = 'residual'
        exclusiva = n.contagem - soma
        alertas.push({ codigo: 'residual', texto: `"${n.nome}": ${n.contagem - soma} questões ficam no próprio assunto, sem detalhamento nos filhos.`, noId: n.id })
      } else exclusiva = 0
    }
    return { ...n, folha, somaFilhos: soma, exclusiva, estado }
  })
  const conf = new Map(nos.map((n) => [n.id, n]))

  const parcelas: Parcela[] = []
  const descer = (n: NoConferido, materia: string, materiaId: string) => {
    if (n.contagem === null) return
    const base = { noId: n.id, nome: n.nome, caminho: n.caminho, materia, materiaId, semClassificacao: n.semClassificacao }
    if (n.folha) {
      parcelas.push({ ...base, contagem: n.contagem, tipo: 'folha' })
      return
    }
    if (n.estado === 'excede' || n.estado === 'filho-sem-contagem') {
      parcelas.push({ ...base, contagem: n.contagem, tipo: 'agregado' })
      return
    }
    if (n.estado === 'residual' && n.exclusiva) parcelas.push({ ...base, contagem: n.exclusiva, tipo: 'residual' })
    for (const f of n.filhos) descer(conf.get(f)!, materia, materiaId)
  }
  for (const r of arvore.raizes) {
    const n = conf.get(r)!
    if (n.contagem === null) alertas.push({ codigo: 'raiz-sem-contagem', texto: `A matéria "${n.nome}" não tem contagem na colagem; ficou de fora do total.`, noId: n.id })
    else descer(n, n.nome, n.id)
  }

  const raizes = nos.filter((n) => !n.paiId)
  const totalReconstruido = raizes.reduce((s, n) => s + (n.contagem ?? 0), 0)
  if (arvore.totalDeclarado !== null && arvore.totalDeclarado !== totalReconstruido) {
    alertas.push({ codigo: 'total-diverge', texto: `A colagem declara ${arvore.totalDeclarado} questões e as matérias somam ${totalReconstruido}. Usei a soma das matérias; confira o filtro.` })
  }

  const folhas = nos.filter((n) => n.folha)
  const semClass = folhas.filter((n) => n.semClassificacao)
  const comPct = nos.filter((n) => n.contagem !== null && n.percentual !== null)
  const coerentes = totalReconstruido > 0 ? comPct.filter((n) => Math.abs((n.contagem! / totalReconstruido) * 100 - n.percentual!) <= 0.0051).length : 0
  const metricas: Metricas = {
    nos: nos.length,
    materias: raizes.length,
    intermediarios: nos.filter((n) => !n.folha).length,
    folhas: folhas.length,
    profundidadeMax: nos.reduce((m, n) => Math.max(m, n.nivel), 0),
    somaRaizes: totalReconstruido,
    somaFolhas: folhas.reduce((s, n) => s + (n.contagem ?? 0), 0),
    somaDeTodasAsLinhas: nos.reduce((s, n) => s + (n.contagem ?? 0), 0),
    paisDivergentes: nos.filter((n) => n.estado === 'residual' || n.estado === 'excede').length,
    paisComResidual: nos.filter((n) => n.estado === 'residual').length,
    paisQueExcedem: nos.filter((n) => n.estado === 'excede').length,
    percentuaisCoerentes: coerentes,
    percentuaisComparaveis: comPct.length,
    somaPercentuaisRaizes: Math.round(raizes.reduce((s, n) => s + (n.percentual ?? 0), 0) * 100) / 100,
    folhasSemClassificacao: semClass.length,
    questoesSemClassificacao: semClass.reduce((s, n) => s + (n.contagem ?? 0), 0),
    questoesEmFolhasNomeadas: folhas.filter((n) => !n.semClassificacao).reduce((s, n) => s + (n.contagem ?? 0), 0),
  }
  return { nos, parcelas, totalReconstruido, totalDeclarado: arvore.totalDeclarado, metricas, alertas }
}
