import { rascunhoDoEstado, type MateriaRascunho } from './importacao'
import { comIncidenciaVigente } from './incidencia'
import { partesDosItens, type FonteIncidencia } from './incidencia'
import { maioresRestos } from './dpq'
import { estruturaDaProva, type EstruturaProva } from './notaSimulada'
import type { EstadoApp } from './tipos'

// "Onde estão os pontos": a partir do edital (quadro de provas: questões × peso) e da
// incidência das provas anteriores, mostra quais matérias e tópicos concentram a nota
// e prevê quantas questões cada tópico deve ter na próxima prova.

/** Parte dos pontos que define a Zona de pontos: as matérias e os tópicos que, juntos, valem metade da prova. */
export const LIMIAR_DINHEIRO = 0.5

export type FonteTopicos = FonteIncidencia

export interface TopicoPrevisto {
  materia: string
  texto: string
  nivel: number
  /** Parte do tópico dentro da matéria (0 a 1). */
  parte: number
  /** Questões contadas nas provas anteriores. */
  contadas: number
  /** Questões esperadas na prova (fração), null sem o quadro de provas. */
  esperado: number | null
  /** Questões previstas, inteiras, somando o total da matéria. null sem o quadro de provas. */
  previstas: number | null
  /** Parte dos pontos da prova inteira (0 a 1). */
  partePontos: number
  dinheiro: boolean
}

export interface MateriaPontos {
  nome: string
  bloco: string
  /** null = desconhecido (sem total oficial nem previsão) ou em conflito: nunca vira zero. */
  questoes: number | null
  peso: number
  /** Questões × peso. 0 quando as questões são desconhecidas ou o bloco está em conflito (veja `indisponivel`): isso NÃO é "vale zero". */
  pontos: number
  /** Por que não há número de questões: 'conflito' (o quadro contradiz o total oficial do bloco) ou 'sem-total' (nada oficial nem previsto). */
  indisponivel: 'conflito' | 'sem-total' | null
  /** Itens do edital: só granularidade e peso de agenda (tempo de estudo), nunca questões nem pontos. */
  itens: number
  parte: number
  dinheiro: boolean
  fonte: FonteTopicos
  contadas: number
  topicos: TopicoPrevisto[]
}

export interface MapaPontos {
  materias: MateriaPontos[]
  totalQuestoes: number
  totalPontos: number
  /** Todas as matérias têm número de questões confiável e nenhum bloco está em conflito. */
  quadroCompleto: boolean
  /** Blocos cujo quadro contradiz o total oficial: nenhum ponto é atribuído às matérias deles. */
  conflitos: string[]
  /** Matérias sem número de questões (sem total oficial nem previsão): fora da conta, sem pontos. */
  semNumero: number
  materiasDinheiro: number
  /** Tópicos que, somados, valem metade dos pontos (só com incidência ou relevância). */
  topicosDinheiro: TopicoPrevisto[]
  parteTopicosDinheiro: number
  totalTopicos: number
  /** Questões contadas nas provas anteriores (todas as matérias). */
  contadas: number
  /** Matérias sem incidência nem relevância: a previsão por tópico é por igual. */
  semDados: number
  /** Questões informadas em "Questões na prova" (parte do total; o resto é estimado pelos itens do edital ou vem das regras do bloco). */
  informadas: number
  /** Veio da estrutura única da prova (a mesma da Nota simulada). Só o assistente de importação, antes de existir plano, calcula sozinho. */
  daEstrutura: boolean
  /** Data de referência dos cálculos (a mesma da nota, da prioridade e do ranking). */
  hoje: string | null
}

/**
 * Arredonda frações para inteiros que somam `total` (maiores restos ficam com a sobra).
 * O alvo é sempre um INTEIRO: um total fracionário (0,2786 questão) vira o inteiro mais próximo (0), nunca "sobra" que cria uma
 * questão do nada (auditoria de 29/12, achado E). Quem precisa fechar a soma entre matérias decide o inteiro de cada uma antes,
 * pelo maior resto global do bloco (ver `mapaDePontos`), e guarda a expectativa fracionária à parte.
 */
export function repartirInteiros(fracoes: number[], totalBruto: number): number[] {
  const total = Math.round(totalBruto + 1e-9)
  const soma = fracoes.reduce((s, f) => s + f, 0)
  if (!fracoes.length || total <= 0 || soma <= 0) return fracoes.map(() => 0)
  const exatos = fracoes.map((f) => (f / soma) * total)
  const out = exatos.map(Math.floor)
  let sobra = total - out.reduce((s, v) => s + v, 0)
  const ordem = exatos.map((v, k) => ({ k, resto: v - Math.floor(v) })).sort((a, b) => b.resto - a.resto || a.k - b.k)
  for (const { k } of ordem) {
    if (sobra <= 0) break
    out[k]++
    sobra--
  }
  return out
}

/** Mapa de pontos do plano, sobre a estrutura única da prova (mesmas questões, pesos e blocos da Nota simulada). */
export function mapaDoEstado(e: Pick<EstadoApp, 'materias' | 'editalItens' | 'notaSimulada' | 'provas' | 'parametros'> & Partial<EstadoApp>, hoje: string): MapaPontos {
  const est = estruturaDaProva(e, hoje)
  const materias = rascunhoDoEstado(comIncidenciaVigente(e, hoje) as EstadoApp).materias
  // Matéria com questões na prova mas sem itens do edital não vem no rascunho; entra aqui para o total bater com a Nota simulada.
  for (const x of est.materias.values()) {
    if (x.questoes > 0 && !materias.some((m) => m.nome === x.materia.nome)) materias.push({ nome: x.materia.nome, bloco: x.bloco, itens: [], questoes: x.questoes, peso: x.peso })
  }
  return { ...mapaDePontos(materias, est), hoje }
}

/**
 * Sem `estrutura` (assistente de importação, ainda sem plano): questões = o quadro informado, peso = peso do bloco.
 * Com `estrutura`: questões e valor de cada questão vêm dela; discursiva e redação ficam fora, como na Nota simulada.
 */
export function mapaDePontos(materiasRascunho: MateriaRascunho[], estrutura?: EstruturaProva): MapaPontos {
  const porNome = new Map<string, { questoes: number; valor: number; informada: boolean; indisponivel: MateriaPontos['indisponivel'] }>()
  if (estrutura) for (const x of estrutura.materias.values()) porNome.set(x.materia.nome, { questoes: x.questoes, valor: x.valorQuestao, informada: !x.baseEhItens, indisponivel: x.indisponivel })
  const doRascunho = estrutura ? materiasRascunho.filter((m) => porNome.has(m.nome)) : materiasRascunho
  // Com a estrutura da prova, matéria sem itens do edital mas com questões na prova também entra (senão o total
  // ficaria menor que o da Nota simulada); ela só não tem tópicos para repartir.
  const comItens = doRascunho.filter((m) => m.itens.length || (estrutura && (porNome.get(m.nome)?.questoes ?? 0) > 0))
  // A quantidade de ITENS do edital nunca vira questão nem ponto (auditoria de 29/12, achados C e P0.3): matéria sem número de questões
  // fica "sem-total", fora da conta, com os itens só como peso de agenda. O mesmo vale no assistente de importação, antes de existir plano.
  const base = comItens.map((m) => {
    const { contadas, fonte, partes: pct } = partesDosItens(m.itens)
    const est = porNome.get(m.nome)
    const indisponivel: MateriaPontos['indisponivel'] = est ? est.indisponivel : m.questoes === null ? 'sem-total' : null
    const questoes = indisponivel ? null : est ? est.questoes : m.questoes
    const pontos = indisponivel ? 0 : est ? est.questoes * est.valor : (m.questoes ?? 0) * (m.peso || 1)
    return { m: { ...m, questoes }, contadas, fonte, pct, pontos, indisponivel }
  })
  const totalPontos = base.reduce((s, b) => s + b.pontos, 0)
  // Inteiro de cada matéria = maior resto GLOBAL do bloco (as inteiras fecham o total do bloco); a expectativa fracionária segue à parte.
  const inteiroDaMateria = new Map<string, number>()
  for (const bloco of new Set(base.map((b) => b.m.bloco))) {
    const doBloco = base.filter((b) => b.m.bloco === bloco && b.m.questoes !== null)
    const alvo = Math.round(doBloco.reduce((s, b) => s + (b.m.questoes ?? 0), 0) + 1e-9)
    const reparto = maioresRestos(alvo, doBloco.map((b) => Math.max(0, b.m.questoes ?? 0)))
    doBloco.forEach((b, k) => inteiroDaMateria.set(b.m.nome, reparto[k]))
  }

  const materias: MateriaPontos[] = base.map(({ m, contadas, fonte, pct, pontos, indisponivel }) => {
    const previstas = m.questoes !== null ? repartirInteiros(pct, inteiroDaMateria.get(m.nome) ?? m.questoes) : null
    const topicos = m.itens
      .map((i, k) => ({
        materia: m.nome,
        texto: i.texto,
        nivel: i.nivel,
        parte: pct[k],
        contadas: i.incid,
        esperado: m.questoes !== null ? pct[k] * m.questoes : null,
        previstas: previstas ? previstas[k] : null,
        partePontos: totalPontos ? (pct[k] * pontos) / totalPontos : 0,
        dinheiro: false,
      }))
      .sort((a, b) => b.parte - a.parte)
    return { nome: m.nome, bloco: m.bloco, questoes: m.questoes, peso: m.peso || 1, pontos, indisponivel, itens: m.itens.length, parte: totalPontos ? pontos / totalPontos : 0, dinheiro: false, fonte, contadas, topicos }
  })
  materias.sort((a, b) => b.pontos - a.pontos)

  // Zona de pontos nas matérias: as maiores até juntar metade dos pontos.
  let acumulado = 0
  let materiasDinheiro = 0
  for (const m of materias) {
    if (acumulado >= LIMIAR_DINHEIRO || m.pontos <= 0) break
    m.dinheiro = true
    acumulado += m.parte
    materiasDinheiro++
  }

  // E nos tópicos: só onde há dado de verdade (incidência ou relevância), do mais valioso para o menos.
  const ranking = materias
    .filter((m) => m.fonte !== 'igual')
    .flatMap((m) => m.topicos)
    .filter((t) => t.partePontos > 0)
    .sort((a, b) => b.partePontos - a.partePontos)
  const topicosDinheiro: TopicoPrevisto[] = []
  let parteTopicos = 0
  for (const t of ranking) {
    if (parteTopicos >= LIMIAR_DINHEIRO) break
    t.dinheiro = true
    topicosDinheiro.push(t)
    parteTopicos += t.partePontos
  }

  return {
    materias,
    totalQuestoes: materias.reduce((s, m) => s + (m.questoes ?? 0), 0),
    totalPontos,
    quadroCompleto: materias.length > 0 && materias.every((m) => m.questoes !== null && !m.indisponivel) && !(estrutura?.conflitos.length ?? 0),
    conflitos: estrutura?.conflitos ?? [],
    semNumero: materias.filter((m) => m.indisponivel === 'sem-total').length,
    materiasDinheiro,
    topicosDinheiro,
    parteTopicosDinheiro: parteTopicos,
    totalTopicos: materias.reduce((s, m) => s + m.topicos.length, 0),
    contadas: materias.reduce((s, m) => s + m.contadas, 0),
    semDados: materias.filter((m) => m.fonte === 'igual').length,
    informadas: estrutura ? estrutura.informadas : materias.reduce((s, m) => s + (m.questoes ?? 0), 0),
    daEstrutura: !!estrutura,
    hoje: null,
  }
}
