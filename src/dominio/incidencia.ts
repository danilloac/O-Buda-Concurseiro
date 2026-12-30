// Serviço único de incidência. Tudo que o app mostra ou calcula a partir de "quanto cai cada assunto"
// passa por aqui, para o mesmo assunto ter a mesma base em Hoje, Matriz, Edital, Pontos da prova e Nota simulada.
//
// Medidas que NÃO se misturam (cada uma com seu nome):
//  - observada: questões contadas nas provas anteriores ativas, sem peso (provasAnteriores.incidenciaDasProvas);
//  - ponderada: a observada com os pesos de recência e semelhança do critério do plano (é o ItemEdital.incid gravado);
//  - previsão: a ponderada repartida nas questões do quadro de provas (mapaPontos);
//  - relevância: nota 0 a 5 dada ao item (estimativa, não é contagem);
//  - peso oficial: questões × peso do bloco no edital (notaSimulada.estruturaDaProva);
//  - praticadas: questões que a pessoa resolveu (Log). Nunca entram na incidência.
//
// Ausência de informação não é incidência zero: matéria sem nenhuma prova contada fica "sem dados" (ou
// "provisória", se só tem relevância) e as partes dos assuntos são iguais, marcadas como provisórias.

import { emprestimosValidos } from './emprestimos'
import { aplicarFontesNosItens, usaArvores } from './fontes/incidencia'
import { universosSemEvidencia } from './fontes/universos'
import { pctDosItens, provasBancaDe, provasDoEstado } from './importacao'
import { criterioEfetivo, incidenciaPrevista } from './tendencia'
import { itensNovos, materiaDosItens } from './itensNovos'
import { universoDaPrevisao } from './universoPrevisao'
import {
  filtroAtivo,
  incidenciaDasProvas,
  rotuloDaProva,
  semDadosDaProva,
  type CriterioProvas,
  type IncidenciaDasProvas,
  type ProvaAnterior,
} from './provasAnteriores'
import type { EstadoApp, ItemEdital } from './tipos'

export type FonteIncidencia = 'incidencia' | 'relevancia' | 'igual'

/** Versão do cálculo de incidência (aparece no escopo da análise e nas explicações, para auditar). */
export const VERSAO_INCIDENCIA = 'incidencia-v2'

/**
 * As medidas que o app mostra, com o nome fixo de cada uma. Nenhuma tela chama uma de outra: uma "previsão
 * provisória" (divisão igual ou relevância) nunca é chamada de incidência medida, e "praticadas" nunca prevê nada.
 */
export const MEDIDAS = {
  observada: { nome: 'Incidência observada', texto: 'Questões contadas nas provas anteriores ativas, sem peso.' },
  ponderada: { nome: 'Incidência ponderada', texto: 'A observada com os pesos de recência e semelhança do critério aplicado ao plano.' },
  previsao: { nome: 'Previsão', texto: 'A ponderada repartida nas questões do quadro de provas; é uma expectativa, não uma certeza.' },
  provisoria: { nome: 'Divisão provisória', texto: 'Sem prova contada: partes iguais ou pela relevância. Não é incidência medida.' },
  relevancia: { nome: 'Relevância manual', texto: 'Nota de 0 a 5 que você deu ao item; estimativa sua, não contagem.' },
  praticadas: { nome: 'Praticadas', texto: 'Questões que você resolveu. Medem o seu estudo e nunca entram na incidência da banca.' },
} as const

export interface PartesDosItens {
  fonte: FonteIncidencia
  /** Soma das questões contadas nos itens (0 quando a matéria não tem contagem). */
  contadas: number
  /** Parte de cada item dentro da matéria (soma 1). Sem dado, todos iguais. */
  partes: number[]
  /** Sem contagem de provas: a divisão é estimativa (relevância ou por igual). */
  provisoria: boolean
}

/**
 * A parte de cada item dentro da matéria: pela incidência contada, senão pela relevância, senão por igual.
 * É a ÚNICA regra: dominioAssunto, mapaPontos e pontos usam esta função.
 */
export function partesDosItens(itens: { incid?: number | null; relev?: number | null }[]): PartesDosItens {
  const lista = itens.map((i) => ({ incid: i.incid ?? 0, relev: i.relev ?? null }))
  const contadas = lista.reduce((s, i) => s + i.incid, 0)
  const temRelev = lista.some((i) => (i.relev ?? 0) > 0)
  const fonte: FonteIncidencia = contadas > 0 ? 'incidencia' : temRelev ? 'relevancia' : 'igual'
  const partes = fonte === 'igual' ? lista.map(() => (lista.length ? 1 / lista.length : 0)) : pctDosItens({ itens: lista })
  return { fonte, contadas, partes, provisoria: fonte !== 'incidencia' }
}

/** Critério do plano (ou o padrão, com a banca do concurso). */
export const criterioDoPlano = (e: Pick<EstadoApp, 'criterioProvas' | 'provasAnteriores' | 'editalItens'>, banca: string, hoje: string): CriterioProvas => criterioEfetivo(e.criterioProvas, provasDoEstado(e), banca, hoje).criterio

/**
 * FONTE ÚNICA da incidência por assunto que os cálculos usam (mapa de pontos, matriz de assuntos, ranking). Com provas no plano, vem
 * SEMPRE das provas pelo critério do plano e pela data de referência recebida; o número gravado em `ItemEdital.incid`/`pct` (foto do
 * último "aplicar critério") só vale quando não há provas (incidência trazida pelo edital ou digitada) e nunca compete com a conta viva.
 * Assim, passar o tempo (a recência cai), reativar uma prova ou trocar o filtro muda todas as telas ao mesmo tempo, sem depender de alguém
 * ter pedido o recálculo. Mesma conta de `aplicarCriterioDasProvas`; a diferença é que aqui, sem prova elegível, a foto derivada some da leitura (lá, o critério que deixaria o plano sem contagem é recusado e o estado fica como estava, política explícita).
 */
export function comIncidenciaVigente<T extends Pick<EstadoApp, 'editalItens'> & Partial<Pick<EstadoApp, 'provasAnteriores' | 'criterioProvas' | 'provas' | 'materias' | 'central' | 'incidenciaEmprestada' | 'parametros' | 'fontes' | 'equivalencias'>>>(e: T, hoje: string): T {
  // Fonte efetiva = árvores do Tec: a incidência vem só delas (condicional ao edital). Não soma com as provas (a mesma questão pode estar nas duas).
  // Com o novo cálculo ligado mas sem taxa nenhuma, nada é apagado: segue a leitura anterior até haver fonte.
  if (usaArvores(e) && !universosSemEvidencia(e as never, hoje)) return aplicarFontesNosItens(e as never, hoje) as T
  const provas = provasDoEstado(e)
  if (!provas.length) return e
  const criterio = criterioDoPlano(e, provasBancaDe(e as never), hoje)
  const inc = incidenciaPrevista(provas, criterio, hoje, { novos: itensNovos(e as never), itensDaMateria: materiaDosItens(e as never), emprestimos: emprestimosValidos(e) })
  // Há provas no plano, mas nenhuma entra (filtro sem amostra, todas desativadas, data de corte anterior ao histórico): a foto gravada nos
  // itens é derivada dessas provas e NÃO pode voltar como se fosse medida. Sem evidência elegível a incidência é desconhecida (provisória no
  // mapa), as provas e o Log continuam intactos e reativar a prova ou o filtro devolve o número. A incidência trazida só pelo edital, sem
  // nenhuma prova registrada, é o caso de cima (retorno antecipado) e continua valendo.
  if (!inc.porItem.size) return { ...e, editalItens: e.editalItens.map((i) => (i.incid === undefined && i.pct === undefined ? i : { ...i, incid: undefined, pct: undefined })) }
  const soma = new Map<string, number>()
  // Assunto novo sem prova que o cobrasse tem previsão PROVISÓRIA: não é incidência medida, então não entra na foto de incidência.
  const medido = (n: number) => (inc.provisorios.has(n) ? 0 : inc.porItem.get(n) ?? 0)
  for (const i of e.editalItens) soma.set(i.materiaId, (soma.get(i.materiaId) ?? 0) + medido(i.n))
  const editalItens = e.editalItens.map((i) => {
    if (inc.provisorios.has(i.n)) return i
    const v = medido(i.n)
    const total = soma.get(i.materiaId) ?? 0
    return { ...i, incid: v, pct: total > 0 ? v / total : i.pct }
  })
  return { ...e, editalItens }
}

export type EstadoDaIncidencia = 'medida' | 'provisoria' | 'sem-dados'

export interface IncidenciaDoAssunto {
  n: number
  materiaId: string
  item: string
  /** Estado da informação: medida pelas provas, só relevância (provisória) ou nada (sem dados). */
  estado: EstadoDaIncidencia
  /** Questões contadas nas provas ativas, sem peso. null = sem medida (não é zero). */
  observada: number | null
  /** Contadas com os pesos do critério (o que o plano usa). null = sem medida. */
  ponderada: number | null
  relevancia: number | null
  /** Parte do assunto na matéria (0 a 1), pela fonte do estado. */
  parte: number
  provas: { id: string; rotulo: string; questoes: number; peso: number }[]
  /** Média da confiança da classificação das contagens (0 a 1); null = não registrada (provas antigas). */
  confianca: number | null
}

export interface RastroDaIncidencia {
  provasConsideradas: number
  provasForaDaConta: { id: string; rotulo: string; motivo: string }[]
  questoesAnalisadas: number
  /** Período das provas contadas (datas que elas têm); null = nenhuma tem data. */
  periodo: { de: string; ate: string } | null
  bancas: string[]
  pesos: { id: string; rotulo: string; peso: number; notas: string[] }[]
  semDados: number
  /** Última vez que uma prova entrou ou foi corrigida (AAAA-MM-DD); '' = nunca registrada. */
  ultimaAtualizacao: string
  criterio: CriterioProvas
  /** Provas com contagens acima do total: questão ligada a mais de um assunto (reduzidas na mesma proporção). */
  reduzidas: { id: string; rotulo: string; escala: number }[]
}

export interface AnaliseDaIncidencia {
  assuntos: Map<number, IncidenciaDoAssunto>
  rastro: RastroDaIncidencia
  /** Parte dos assuntos com incidência medida (0 a 1); matérias sem edital ficam fora. */
  cobertura: number
  /** Há provas contadas? Sem elas toda recomendação por incidência é provisória. */
  temProvas: boolean
  /** Escopo do cálculo: de onde, quando e com que critério. Todas as telas que citam incidência leem o mesmo. */
  escopo: EscopoDaIncidencia
}

export interface EscopoDaIncidencia {
  versao: string
  /** Data de corte do cálculo (hoje): a recência é medida até ela. */
  dataDeCorte: string
  /** Provas no plano (ativas ou não) e quantas entram na conta com o critério aplicado. */
  provasNoPlano: number
  provasNaConta: number
  /**
   * Provas que servem à PREVISÃO (por matéria e por tópico): as mesmas que o motor de questões aceita. A incidência OBSERVADA (`provasNaConta`)
   * aproveita toda questão classificada, inclusive de prova parcial; a previsão só usa as de cobertura real suficiente. É legítimo serem menos.
   */
  provasNaPrevisao: number
  /** As provas que ficaram só na observada, com o motivo. */
  provasForaDaPrevisao: { id: string; rotulo: string; motivo: string }[]
  /** Frase pronta para a tela explicar a diferença entre as duas contagens. */
  explicacao: string
  /** O critério aplicado ao plano tem filtro, recência ou semelhança ligados. */
  filtroAplicado: boolean
}

/**
 * Lê a incidência de cada assunto do plano. Não grava nada: a incidência gravada nos itens (ItemEdital.incid)
 * é a ponderada, derivada das mesmas provas pelo mesmo critério.
 */
export function analiseDaIncidencia(e: Pick<EstadoApp, 'provasAnteriores' | 'editalItens' | 'criterioProvas' | 'provas' | 'parametros' | 'materias'>, hoje: string, provas: ProvaAnterior[] = e.provasAnteriores ?? []): AnaliseDaIncidencia {
  const criterio = criterioDoPlano(e, provasBancaDe(e), hoje)
  const universo = universoDaPrevisao(e, hoje, provas, criterio)
  const calculada = incidenciaPrevista(provas, criterio, hoje, { novos: itensNovos(e), itensDaMateria: materiaDosItens(e), emprestimos: emprestimosValidos(e) })
  const semFiltro = incidenciaDasProvas(provas, { ...criterio, recencia: false, semelhanca: false }, hoje)

  const porMateria = new Map<string, ItemEdital[]>()
  for (const i of e.editalItens) porMateria.set(i.materiaId, [...(porMateria.get(i.materiaId) ?? []), i])

  const assuntos = new Map<number, IncidenciaDoAssunto>()
  let medidos = 0
  for (const lista of porMateria.values()) {
    const temContagem = lista.some((i) => (calculada.porItem.get(i.n) ?? 0) > 0 && !calculada.provisorios.has(i.n))
    const partes = partesDosItens(lista.map((i) => ({ incid: calculada.porItem.get(i.n) ?? 0, relev: i.relev })))
    lista.forEach((i, k) => {
      const dele = calculada.usadas.flatMap((u) => {
        const q = (u.prova.contagens[i.n] ?? 0) * u.escala
        return q > 0 ? [{ id: u.prova.id, rotulo: rotuloDaProva(u.prova), questoes: q, peso: u.peso.peso, conf: u.prova.confianca?.[i.n] }] : []
      })
      const confs = dele.map((d) => d.conf).filter((c): c is number => typeof c === 'number')
      const medido = temContagem && !calculada.provisorios.has(i.n)
      const estado: EstadoDaIncidencia = medido ? 'medida' : calculada.provisorios.has(i.n) ? 'provisoria' : (i.relev ?? 0) > 0 || lista.some((x) => (x.relev ?? 0) > 0) ? 'provisoria' : 'sem-dados'
      if (estado === 'medida') medidos++
      assuntos.set(i.n, {
        n: i.n,
        materiaId: i.materiaId,
        item: i.item,
        estado,
        observada: medido ? Math.round((semFiltro.porItem.get(i.n) ?? 0) * 100) / 100 : null,
        ponderada: medido ? (calculada.porItem.get(i.n) ?? 0) : null,
        relevancia: i.relev ?? null,
        parte: partes.partes[k] ?? 0,
        provas: dele.map(({ conf: _c, ...d }) => d),
        confianca: confs.length ? confs.reduce((s, c) => s + c, 0) / confs.length : null,
      })
    })
  }

  const filtroAplicado = filtroAtivo(criterio.filtro) || criterio.recencia || criterio.semelhanca
  return {
    assuntos,
    rastro: rastroDe(calculada, criterio, provas),
    cobertura: e.editalItens.length ? medidos / e.editalItens.length : 0,
    temProvas: calculada.usadas.length > 0,
    escopo: {
      versao: VERSAO_INCIDENCIA,
      dataDeCorte: hoje,
      provasNoPlano: provas.length,
      provasNaConta: calculada.usadas.length,
      provasNaPrevisao: universo.naPrevisao.length,
      provasForaDaPrevisao: universo.foraDaPrevisao.map((f) => ({ id: f.prova.id, rotulo: f.rotulo, motivo: f.motivo })),
      explicacao: explicarUniversos(calculada.usadas.length, universo.naPrevisao.length, universo.foraDaPrevisao.length),
      filtroAplicado,
    },
  }
}

function explicarUniversos(observadas: number, naPrevisao: number, fora: number): string {
  if (!fora) return `As ${observadas} provas servem à incidência observada e à previsão.`
  return `A incidência observada usa ${observadas} provas: aproveita toda questão já classificada, inclusive de prova parcial, e as anuladas contam. A composição por matéria (quantas questões cada matéria tem na prova) usa só as ${naPrevisao} provas de cobertura real suficiente, porque numa prova parcial as questões sem classificação poderiam ser justamente de outra matéria. Dentro de cada matéria, a parte de cada tópico usa as ${observadas}, pois é uma proporção entre as questões classificadas da própria matéria. A expectativa do tópico é a da matéria vezes essa parte: a soma dos tópicos fecha com a matéria. ${fora === 1 ? 'A prova que ficou fora da composição volta' : `As ${fora} provas que ficaram fora da composição voltam`} quando reclassificadas.`
}

function rastroDe(r: IncidenciaDasProvas, criterio: CriterioProvas, todas: ProvaAnterior[]): RastroDaIncidencia {
  const datas = r.usadas.map((u) => u.prova.data).filter(Boolean).sort()
  const bancas = [...new Set(r.usadas.map((u) => u.prova.banca.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const atualizacoes = todas.map((p) => p.adicionadaEm ?? '').filter(Boolean).sort()
  return {
    provasConsideradas: r.usadas.length,
    provasForaDaConta: r.fora.map((f) => ({ id: f.prova.id, rotulo: rotuloDaProva(f.prova), motivo: f.motivo })),
    questoesAnalisadas: r.amostra.questoes,
    periodo: datas.length ? { de: datas[0], ate: datas[datas.length - 1] } : null,
    bancas,
    pesos: r.usadas.map((u) => ({ id: u.prova.id, rotulo: rotuloDaProva(u.prova), peso: u.peso.peso, notas: u.peso.notas })),
    semDados: r.usadas.filter((u) => semDadosDaProva(u.prova)).length,
    ultimaAtualizacao: atualizacoes.length ? atualizacoes[atualizacoes.length - 1] : '',
    criterio,
    reduzidas: r.usadas.filter((u) => u.escala < 1).map((u) => ({ id: u.prova.id, rotulo: rotuloDaProva(u.prova), escala: u.escala })),
  }
}

