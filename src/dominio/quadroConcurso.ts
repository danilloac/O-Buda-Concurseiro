// Quadro de prova, regras de pontuação, data e nota de CADA concurso dentro do mesmo plano.
//
// O plano que reúne dois concursos (por exemplo TRT 8 e TRT 4) tem um edital só, com cada item marcado como "Ambos" ou
// "Só <concurso>" (ver edital.ts). Aqui cada concurso ganha o que é só dele, num campo opcional do plano:
//
//   EstadoApp.quadros = { "<concurso>": QuadroConcurso }
//
// Nada do plano muda de forma: o Ciclo, o tempo, o Log e as sessões continuam únicos (estudar um assunto comum serve
// aos dois sem contar duas vezes). O que se separa é o que a prova de cada um cobra: quantas questões por matéria e por
// bloco, a fórmula e o corte da nota, a versão do edital, a data e se a prova já foi feita.
//
// Reversível: apagar `quadros` devolve o plano ao que era. Quem não preencheu nenhum quadro não vê mudança nas
// prioridades (ver `concursosVivos`).
//
// Regra de honestidade: o que não foi informado para o concurso NÃO é inventado nem copiado como se fosse oficial.
// Fica marcado como estimado (pelos itens do edital), herdado do plano ou não informado, com o atalho para informar.

import { provaDoPlano } from './cartaoProva'
import { diasEntre } from './datas'
import { concursosDoEdital, noRecorte } from './edital'
import { calcularNota, materiasDaObjetiva, regrasDe, type ResultadoNota } from './notaSimulada'
import { criterioDoPlano } from './incidencia'
import { provasDoEstado } from './importacao'
import { repartirInteiro } from './divisaoDoBloco'
import { calcularDpqComFonte, contextoDpq } from './fontes/dpqArvores'
import { type ConfiancaDpq, type LinhaDpq, type SaidaDpq } from './dpq'
import { alvoDoConcurso, parametrosDoCriterio, provasParaDpq } from './dpqProvas'
import { incidenciaDasProvas } from './provasAnteriores'
import { FATOR_PRIORIDADE, fatorUrgencia } from './pesoConcurso'
import type { EstadoApp, Materia, PrioridadeConcurso, Prova, RegraBloco, RegrasNota } from './tipos'

export const VERSAO_QUADRO = 1
const MAX_HISTORICO = 30

/** De onde vem o número de questões de uma matéria no quadro de um concurso. */
export type OrigemQuestoes =
  | 'oficial' // informado pela pessoa como o do edital
  | 'estimado' // informado pela pessoa como estimativa
  | 'plano' // herdado do plano (ninguém confirmou para este concurso)
  | 'provas' // previsão do app (DPQ): o que sobra do total oficial do bloco, repartido pela proporção das provas completas
  | 'restante' // divisão provisória (DPQ): o que sobra do total oficial do bloco, dividido por igual, sem prova completa que comprove
  | 'desconhecido' // sem total oficial do bloco: nenhuma quantidade é inventada
  | 'itens' // (legado, não é mais produzido) pela quantidade de itens do edital: a granularidade do edital não mede incidência

export interface QuadroMateria {
  questoes: number
  /**
   * 'oficial' = conferido no edital (congela). 'manual' = ajuste que a pessoa TRAVOU de propósito (congela, nunca vira oficial).
   * 'estimado' = hipótese ou número antigo: NÃO congela. Havendo total oficial no bloco, o motor recalcula a matéria e o número
   * antigo fica guardado só como referência (nada é apagado).
   */
  origem: 'oficial' | 'estimado' | 'manual'
}

/** Regras próprias do concurso: o que vier aqui vale no lugar do que o plano tem; o resto continua o do plano. */
export interface RegrasDoConcurso {
  formula?: RegrasNota['formula']
  anulaErrada?: boolean
  notaMinima?: number | null
  cota?: RegrasNota['cota']
  blocos?: Record<string, Partial<RegraBloco>>
}

export interface EntradaDoQuadro {
  versao: number
  /** ISO. */
  em: string
  resumo: string
}

export interface QuadroConcurso {
  v: 1
  /** Sobe a cada mudança do quadro ou das regras: as notas por ciclo dizem com qual versão foram calculadas. */
  versao: number
  /** Versão do edital que vale para este concurso ("Edital original", "Retificação 2"…). */
  versaoEdital?: string
  /** Questões por matéria (id da matéria). Ausente = não informado para este concurso. */
  materias: Record<string, QuadroMateria>
  regras?: RegrasDoConcurso
  /** As regras foram conferidas no edital. Sem isso são hipótese e a nota nunca fala em habilitação. */
  regrasConfirmadas?: boolean
  /** Importância pessoal deste concurso (ausente = normal). */
  prioridade?: PrioridadeConcurso
  /** Prova marcada como concluída à mão (AAAA-MM-DD). A data da prova que já passou também encerra o concurso. */
  concluidoEm?: string
  historico: EntradaDoQuadro[]
}

/**
 * Quadro "preenchido" = a pessoa informou algo que muda a conta: questões por matéria, regras, importância ou conclusão.
 * Um quadro que só guarda a versão do edital (criado por retificações antigas) não conta e não liga o cálculo por concurso.
 * Nada é apagado: o quadro continua salvo.
 */
export const quadroPreenchido = (q: QuadroConcurso | undefined): boolean =>
  !!q && (Object.keys(q.materias).length > 0 || (!!q.regras && Object.keys(q.regras).length > 0) || q.prioridade !== undefined || !!q.concluidoEm)

export const quadroVazio = (): QuadroConcurso => ({ v: 1, versao: 0, materias: {}, historico: [] })
export const quadroDe = (e: Pick<EstadoApp, 'quadros'>, concurso: string): QuadroConcurso | undefined => e.quadros?.[concurso]

// ---------------------------------------------------------------- quais concursos o plano tem

/** Concursos do plano: só há "vários" quando o edital marca itens de pelo menos dois. Com um só, devolve [] e nada muda. */
export function concursosDoPlano(e: Pick<EstadoApp, 'editalItens'>): string[] {
  const nomes = concursosDoEdital(e.editalItens)
  return nomes.length >= 2 ? nomes : []
}

/** A prova cadastrada do concurso: a próxima que ainda vai acontecer; sem nenhuma futura, a mais recente. */
export function provaDoConcurso(e: Pick<EstadoApp, 'provas'>, concurso: string, hoje: string): Prova | undefined {
  const dela = e.provas.filter((p) => provaDoPlano(p, concurso))
  const futuras = dela.filter((p) => p.data && p.data >= hoje).sort((a, b) => a.data.localeCompare(b.data))
  if (futuras[0]) return futuras[0]
  return [...dela].sort((a, b) => b.data.localeCompare(a.data))[0]
}

export interface SituacaoDaProva {
  data: string | null
  dias: number | null
  encerrado: boolean
  /** Por que está encerrado: a data já passou ou a pessoa marcou. */
  por: 'data' | 'manual' | null
}

export function situacaoDaProva(e: Pick<EstadoApp, 'provas' | 'quadros'>, concurso: string, hoje: string): SituacaoDaProva {
  const p = provaDoConcurso(e, concurso, hoje)
  const data = p?.data || null
  const dias = data ? diasEntre(hoje, data) : null
  if (e.quadros?.[concurso]?.concluidoEm) return { data, dias, encerrado: true, por: 'manual' }
  if (dias !== null && dias < 0) return { data, dias, encerrado: true, por: 'data' }
  return { data, dias, encerrado: false, por: null }
}

/** Quanto este concurso pesa nas prioridades: importância × urgência pela data. Prova concluída pesa 0. */
export function pesoDoConcurso(e: Pick<EstadoApp, 'provas' | 'quadros'>, concurso: string, hoje: string): number {
  const s = situacaoDaProva(e, concurso, hoje)
  if (s.encerrado) return 0
  return FATOR_PRIORIDADE[e.quadros?.[concurso]?.prioridade ?? 'normal'] * fatorUrgencia(s.dias)
}

export interface ConcursoVivo {
  nome: string
  peso: number
}

/**
 * Os concursos que valem nas prioridades do plano, com o peso de cada um. Só devolve algo quando o plano tem 2 ou mais
 * concursos E a pessoa já preencheu o quadro de algum (ver `quadroPreenchido`; quadro só com a versão do edital não vale): sem isso, a conta é a de sempre (um quadro só para o plano).
 */
export function concursosVivos(e: Pick<EstadoApp, 'editalItens' | 'provas' | 'quadros'>, hoje: string): ConcursoVivo[] | null {
  const nomes = concursosDoPlano(e)
  if (!nomes.length || !e.quadros || !Object.values(e.quadros).some(quadroPreenchido)) return null
  return nomes.map((nome) => ({ nome, peso: pesoDoConcurso(e, nome, hoje) }))
}

// ---------------------------------------------------------------- quadro resolvido

export interface MateriaDoQuadro {
  materia: Materia
  itens: number
  /** Quantidade inteira usada na conta (0 quando a origem é 'desconhecido': sem total oficial, nada é inventado). */
  questoes: number
  origem: OrigemQuestoes
  /** Expectativa fracionária do motor DPQ (null = sem total oficial do bloco). Guardada separada do inteiro. */
  esperado?: number | null
  /** Participação no bloco (0 a 1), quando há base. */
  participacao?: number | null
  confianca?: ConfiancaDpq
  linha?: LinhaDpq
  /** Número que a pessoa (ou a importação) tinha guardado como estimativa e que o motor soltou para recalcular. Só referência. */
  estimativaAnterior?: number
}

export interface BlocoDoQuadro {
  nome: string
  /** Total oficial do bloco (null = não informado: vale a soma das matérias). */
  total: number | null
  totalOrigem: 'informado' | 'plano' | 'soma'
  /** Soma das matérias com número informado (oficial, estimado ou herdado). */
  somaInformada: number
  /** Soma de todas as matérias do bloco, como entram na conta. */
  somaTudo: number
  /** Avisa quando o total oficial e as matérias não batem. Nunca é "corrigido" em silêncio. */
  conflito: string | null
  materias: MateriaDoQuadro[]
  /** Resultado completo do motor para o bloco (provas usadas, pesos, confiança). Ausente quando todas as matérias têm número. */
  dpq?: SaidaDpq
}

export type OrigemDasRegras = 'informadas' | 'hipotese' | 'plano'

export interface PendenciaDoConcurso {
  texto: string
  /** Onde resolver: o quadro, as regras (com o atalho do prompt) ou a data. */
  acao: 'quadro' | 'regras' | 'data' | 'edital'
}

export interface QuadroResolvido {
  concurso: string
  quadro: QuadroConcurso | undefined
  blocos: BlocoDoQuadro[]
  regras: RegrasNota
  regrasOrigem: OrigemDasRegras
  conflitos: string[]
  pendencias: PendenciaDoConcurso[]
  /** Itens do edital que valem para este concurso (comuns + só dele). */
  itens: number
  /** Itens só deste concurso. */
  exclusivos: number
}

const ARRED = 1e-6

const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)

/**
 * Questões que as provas anteriores importadas cobraram em cada matéria (só os itens do recorte do concurso), com mais peso
 * para as do mesmo órgão, banca e cargo e as mais recentes, pelo critério do plano. `provas` é o nº efetivo de provas (soma dos
 * pesos), para saber quantas questões foram ligadas por prova. null = nenhuma prova contada. Atualiza sozinho a cada prova importada.
 * São contagens PARCIAIS (só o que casou com o edital): nunca valem como a prova inteira; quem as usa passa por `dividirBloco`.
 */
export function previsaoDasProvas(e: EstadoApp, concurso: string, hoje: string): { porMateria: Map<string, number>; provas: number } | null {
  const provas = provasDoEstado(e)
  if (!provas.length) return null
  const banca = provaDoConcurso(e, concurso, hoje)?.banca ?? ''
  const base = criterioDoPlano(e, banca, hoje)
  const criterio = { ...base, semelhanca: true, alvo: { ...base.alvo, banca: banca || base.alvo.banca } }
  const r = incidenciaDasProvas(provas, criterio, hoje)
  if (!r.usadas.length) return null
  const porMateria = new Map<string, number>()
  for (const i of noRecorte(e.editalItens, concurso)) {
    const v = r.porItem.get(i.n) ?? 0
    if (v > 0) porMateria.set(i.materiaId, (porMateria.get(i.materiaId) ?? 0) + v)
  }
  return porMateria.size ? { porMateria, provas: r.usadas.reduce((s, u) => s + u.peso.peso, 0) || r.usadas.length } : null
}

export const previsaoPorMateria = (e: EstadoApp, concurso: string, hoje: string): Map<string, number> | null => previsaoDasProvas(e, concurso, hoje)?.porMateria ?? null

export { repartirInteiro }

/** Regras do plano com as do concurso por cima, campo a campo. */
export function regrasEfetivas(e: Pick<EstadoApp, 'notaSimulada' | 'quadros'>, concurso: string): RegrasNota {
  const base = regrasDe(e)
  const r = e.quadros?.[concurso]?.regras
  if (!r) return base
  const blocos: Record<string, RegraBloco> = { ...base.blocos }
  for (const [nome, b] of Object.entries(r.blocos ?? {})) blocos[nome] = { ...(blocos[nome] ?? { questoes: null, peso: null, minimo: null }), ...b }
  return {
    ...base,
    ...(r.formula !== undefined ? { formula: r.formula } : {}),
    ...(r.anulaErrada !== undefined ? { anulaErrada: r.anulaErrada } : {}),
    ...(r.notaMinima !== undefined ? { notaMinima: r.notaMinima } : {}),
    ...(r.cota !== undefined ? { cota: r.cota } : {}),
    blocos,
  }
}

/**
 * O quadro do concurso como a conta o usa, com a origem de cada número. Por bloco:
 *  - total oficial informado: as matérias informadas ficam como estão e o que sobra do total é repartido, em números
 *    inteiros, entre as que não foram informadas: pela proporção das provas anteriores (incidência do plano) e, sem
 *    provas, pelos itens do edital. O total do bloco nunca muda e uma estimativa do app nunca vira conflito;
 *  - sem total: as matérias não informadas valem a quantidade de itens do edital (estimativa, marcada);
 *  - soma das matérias diferente do total oficial: vira conflito apontado, não é escondido.
 */
export function quadroResolvido(e: EstadoApp, concurso: string, hoje: string): QuadroResolvido {
  const q = e.quadros?.[concurso]
  const itens = noRecorte(e.editalItens, concurso)
  const itensPorMateria = new Map<string, number>()
  for (const i of itens) itensPorMateria.set(i.materiaId, (itensPorMateria.get(i.materiaId) ?? 0) + 1)
  const materiasDoRecorte = e.materias.filter((m) => itensPorMateria.has(m.id))
  const regras = regrasEfetivas(e, concurso)
  const planoRegras = regrasDe(e)
  const objetiva = materiasDaObjetiva({ materias: materiasDoRecorte, editalItens: itens })
  const grupos = new Map<string, Materia[]>()
  for (const { m, bloco } of objetiva) grupos.set(bloco, [...(grupos.get(bloco) ?? []), m])

  const conflitos: string[] = []
  const blocos: BlocoDoQuadro[] = []
  for (const [nome, ms] of grupos) {
    const doConcurso = q?.regras?.blocos?.[nome]?.questoes ?? null
    const doPlano = planoRegras.blocos[nome]?.questoes ?? null
    const total = doConcurso ?? doPlano
    const totalOrigem: BlocoDoQuadro['totalOrigem'] = doConcurso ? 'informado' : doPlano ? 'plano' : 'soma'
    const informadas = new Map<string, { questoes: number; origem: OrigemQuestoes }>()
    const soltas = new Map<string, number>()
    for (const m of ms) {
      const dele = q?.materias[m.id]
      // Estimativa (hipótese ou número antigo) só congela quando NÃO há total oficial para recalcular. Com total, o motor assume.
      if (dele && dele.origem === 'estimado' && total !== null) soltas.set(m.id, dele.questoes)
      else if (dele) informadas.set(m.id, { questoes: dele.questoes, origem: dele.origem === 'manual' ? 'estimado' : dele.origem })
      else if (!q && m.questoesProva !== null) {
        if (m.questoesOrigem === 'estimado' && total !== null) soltas.set(m.id, m.questoesProva)
        else informadas.set(m.id, { questoes: m.questoesProva, origem: 'plano' })
      }
    }
    const somaInformada = soma([...informadas.values()].map((x) => x.questoes))
    const restantes = ms.filter((m) => !informadas.has(m.id))
    let conflito: string | null = null
    const resolvidas: MateriaDoQuadro[] = ms.map((m) => ({ materia: m, itens: itensPorMateria.get(m.id) ?? 0, questoes: 0, origem: 'desconhecido' }))
    for (const r of resolvidas) {
      const inf = informadas.get(r.materia.id)
      if (inf) {
        r.questoes = inf.questoes
        r.origem = inf.origem
      }
    }
    let dpq: SaidaDpq | undefined
    if (restantes.length) {
      // Motor único (dpq.ts): oficial > manual confirmado > previsão pelas provas completas > divisão neutra provisória.
      // Sem total oficial do bloco nada é inventado: a matéria fica 'desconhecido' (e a conta cai nos itens só como peso de estudo).
      const fixas: Record<string, { valor: number; origem: 'oficial' | 'manual' | 'legado' }> = {}
      for (const [id, x] of informadas) fixas[id] = { valor: x.questoes, origem: x.origem === 'oficial' ? 'oficial' : x.origem === 'estimado' ? 'manual' : 'legado' }
      const alvoCriterio = criterioDoPlano(e, provaDoConcurso(e, concurso, hoje)?.banca ?? '', hoje).alvo
      dpq = calcularDpqComFonte({
        alvo: alvoDoConcurso(alvoCriterio),
        hoje,
        total,
        fixas,
        livres: restantes.map((m) => ({ id: m.id, nome: m.nome })),
        materias: ms.map((m) => ({ id: m.id, nome: m.nome })),
        provas: provasParaDpq(e, concurso, hoje),
        parametros: parametrosDoCriterio(e),
        ...contextoDpq(e, hoje),
      })
      for (const c of dpq.conflitos) conflito = conflito ? `${conflito} ${c}` : c
      for (const r of resolvidas) {
        if (informadas.has(r.materia.id)) continue
        const l = dpq.linhas.find((x) => x.id === r.materia.id)
        r.linha = l
        r.esperado = l?.esperado ?? null
        r.participacao = l?.participacao ?? null
        r.confianca = l?.confianca
        r.questoes = l?.inteiro ?? 0
        r.origem = l?.origem === 'previsto' ? 'provas' : l?.origem === 'provisorio' ? 'restante' : 'desconhecido'
        if (soltas.has(r.materia.id)) r.estimativaAnterior = soltas.get(r.materia.id)
      }
    } else {
      if (total !== null && Math.abs(somaInformada - total) > ARRED) conflito = `As matérias somam ${fmt(somaInformada)} e o total do bloco ${nome} é ${fmt(total)}: confira o quadro.`
    }
    if (conflito) conflitos.push(conflito)
    blocos.push({ nome, total, totalOrigem, somaInformada, somaTudo: soma(resolvidas.map((r) => r.questoes)), conflito, materias: resolvidas, dpq })
  }

  const regrasOrigem: OrigemDasRegras = q?.regras ? (q.regrasConfirmadas ? 'informadas' : 'hipotese') : 'plano'
  const pendencias: PendenciaDoConcurso[] = []
  const semNumero = blocos.flatMap((b) => b.materias).filter((m) => m.origem === 'desconhecido' || m.origem === 'restante' || m.origem === 'provas' || m.origem === 'plano')
  if (semNumero.length)
    pendencias.push({
      acao: 'quadro',
      texto: `Questões por matéria são opcionais: o edital pode trazer só o total do bloco. ${semNumero.length} ${semNumero.length === 1 ? 'matéria está' : 'matérias estão'} com divisão estimada pelo app em ${concurso}, e a nota diz isso.`,
    })
  const soltasNomes = blocos.flatMap((b) => b.materias).filter((m) => m.estimativaAnterior !== undefined)
  if (soltasNomes.length)
    pendencias.push({
      acao: 'quadro',
      texto: `${soltasNomes.length} ${soltasNomes.length === 1 ? 'número antigo estava' : 'números antigos estavam'} guardado${soltasNomes.length === 1 ? '' : 's'} como estimativa (${soltasNomes.map((m) => `${m.materia.nome} ${fmt(m.estimativaAnterior!)}`).join(', ')}). Com o total oficial do bloco, o app recalcula essas matérias; o número antigo fica só como referência. Para fixar um, confirme-o como oficial.`,
    })
  for (const b of blocos) if (b.totalOrigem !== 'informado') pendencias.push({ acao: 'quadro', texto: b.totalOrigem === 'plano' ? `Total do bloco ${b.nome} vem do plano, não foi confirmado para ${concurso}.` : `Total de questões do bloco ${b.nome} não informado: vale a soma das matérias.` })
  if (regrasOrigem !== 'informadas') pendencias.push({ acao: 'regras', texto: regrasOrigem === 'hipotese' ? `As regras de pontuação de ${concurso} estão como hipótese, ainda não conferidas no edital.` : `As regras de pontuação de ${concurso} ainda não foram informadas: vale a regra do plano.` })
  if (!provaDoConcurso(e, concurso, hoje)?.data) pendencias.push({ acao: 'data', texto: `Data da prova de ${concurso} não informada.` })
  if (!q?.versaoEdital) pendencias.push({ acao: 'edital', texto: `Versão do edital de ${concurso} não registrada.` })

  return { concurso, quadro: q, blocos, regras, regrasOrigem, conflitos, pendencias, itens: itens.length, exclusivos: itens.filter((i) => i.edital.trim() && !/^(ambos|todos|comum)$/i.test(i.edital.trim())).length }
}

const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace('.', ','))

// ---------------------------------------------------------------- o estado visto por um concurso

/**
 * O plano como um concurso o vê: só os itens do edital que valem para ele, as matérias com o número de questões do
 * quadro dele e as regras dele. O Log, as sessões e as equivalências continuam os mesmos (conhecimento compartilhado).
 * É esse estado que as contas de nota e de prioridade recebem; ele nunca é gravado.
 */
export function estadoDoConcurso(e: EstadoApp, concurso: string, hoje: string): EstadoApp {
  const r = quadroResolvido(e, concurso, hoje)
  const itens = noRecorte(e.editalItens, concurso)
  const porId = new Map(r.blocos.flatMap((b) => b.materias).map((m) => [m.materia.id, m]))
  const itensPorMateria = new Map<string, number>()
  for (const i of itens) itensPorMateria.set(i.materiaId, (itensPorMateria.get(i.materiaId) ?? 0) + 1)
  const materias = e.materias
    .filter((m) => itensPorMateria.has(m.id))
    .map((m) => {
      const x = porId.get(m.id)
      // sem total oficial do bloco, a matéria fica SEM número (null): o peso de estudo cai nos itens, mas nenhuma questão é inventada
      // A expectativa fracionária do motor é o que alimenta nota, mapa e prioridade; o inteiro é só apresentação (ver docs/auditoria-2026-12-29.md).
      // Linha calculada pelo motor sem expectativa (sem total do bloco) = desconhecida: null, nunca o inteiro 0 (auditoria de 29/12, P0.2).
      const q = x ? (x.origem === 'desconhecido' || (x.linha && x.esperado == null) ? null : (x.esperado ?? x.questoes)) : m.questoesProva
      // Número que já saiu da estrutura resolvida: a origem 'estimado' (livre para recalcular no plano) é retirada nesta visão (vale como número legado, fixo), para a
      // estrutura da prova não refazer a previsão sobre um número que já é a previsão deste concurso (nem soltar um número travado).
      return { ...m, itensEdital: itensPorMateria.get(m.id) ?? 0, questoesProva: q, ...(m.questoesOrigem === 'estimado' ? { questoesOrigem: undefined } : {}) }
    })
  const blocos: Record<string, RegraBloco> = { ...r.regras.blocos }
  for (const b of r.blocos) if (b.total !== null) blocos[b.nome] = { ...(blocos[b.nome] ?? { questoes: null, peso: null, minimo: null }), questoes: b.total }
  return { ...e, quadros: undefined, editalItens: itens, materias, notaSimulada: { ...r.regras, blocos } }
}

export interface NotaDoConcurso {
  concurso: string
  quadro: QuadroResolvido
  res: ResultadoNota
  prova: SituacaoDaProva
  peso: number
  /**
   * O que se pode dizer da situação. 'parcial' = faltam dados ou regra confirmada: nada de "apto" nem "abaixo".
   * 'sem-dados' = nenhuma matéria medida.
   */
  leitura: 'conclusiva' | 'parcial' | 'sem-dados' | 'conflito'
  motivoParcial: string[]
}

/** Nota projetada de um concurso, com o quadro, a regra e o acerto dele (o Log é o mesmo). */
export function notaDoConcurso(e: EstadoApp, concurso: string, hoje: string, eSe: Record<string, number> = {}): NotaDoConcurso {
  const quadro = quadroResolvido(e, concurso, hoje)
  const res = calcularNota(estadoDoConcurso(e, concurso, hoje), hoje, eSe)
  const motivoParcial: string[] = []
  // Conflito entre os totais oficiais e o quadro: nenhuma nota, nenhum ganho. A tela diz o que corrigir; nada é redistribuído em silêncio.
  const conflitos = [...new Set([...quadro.conflitos, ...res.conflitos])]
  if (conflitos.length) return { concurso, quadro, res, prova: situacaoDaProva(e, concurso, hoje), peso: pesoDoConcurso(e, concurso, hoje), leitura: 'conflito', motivoParcial: conflitos }
  if (res.nota === null) return { concurso, quadro, res, prova: situacaoDaProva(e, concurso, hoje), peso: pesoDoConcurso(e, concurso, hoje), leitura: 'sem-dados', motivoParcial: ['Nenhuma matéria com desempenho medido.'] }
  if (!res.conclusiva) motivoParcial.push(`Só ${Math.round(res.cobertura * 100)}% das questões da prova têm desempenho medido (precisa de ${Math.round(0.8 * 100)}%).`)
  if (quadro.regrasOrigem !== 'informadas') motivoParcial.push('As regras de pontuação deste concurso não foram conferidas no edital.')
  if (quadro.conflitos.length) motivoParcial.push('O quadro de questões tem conflito a corrigir.')
  const semOficial = quadro.blocos.some((b) => b.totalOrigem !== 'informado')
  if (semOficial) motivoParcial.push('O total de questões de algum bloco não é o oficial deste concurso.')
  return {
    concurso,
    quadro,
    res,
    prova: situacaoDaProva(e, concurso, hoje),
    peso: pesoDoConcurso(e, concurso, hoje),
    leitura: motivoParcial.length ? 'parcial' : 'conclusiva',
    motivoParcial,
  }
}

// ---------------------------------------------------------------- alterações

const agoraISO = () => new Date().toISOString()

function comEntrada(q: QuadroConcurso, resumo: string, agora: string): QuadroConcurso {
  const versao = q.versao + 1
  return { ...q, versao, historico: [{ versao, em: agora, resumo }, ...q.historico].slice(0, MAX_HISTORICO) }
}

/** Grava uma mudança no quadro de um concurso e sobe a versão (com o motivo, para o histórico). */
export function salvarQuadro(e: EstadoApp, concurso: string, patch: Partial<Omit<QuadroConcurso, 'v' | 'versao' | 'historico'>>, resumo: string, agora = agoraISO()): EstadoApp {
  const atual = e.quadros?.[concurso] ?? quadroVazio()
  const novo = comEntrada({ ...atual, ...patch, materias: patch.materias ?? atual.materias }, resumo, agora)
  return { ...e, quadros: { ...(e.quadros ?? {}), [concurso]: novo } }
}

/** Número de questões de uma matéria no quadro do concurso. `questoes` null tira o número (volta a ser estimado). */
export function definirQuestoesDaMateria(e: EstadoApp, concurso: string, materiaId: string, questoes: number | null, origem: 'oficial' | 'estimado' | 'manual' = 'oficial', agora = agoraISO()): EstadoApp {
  const atual = e.quadros?.[concurso]?.materias ?? {}
  const materias = { ...atual }
  const nome = e.materias.find((m) => m.id === materiaId)?.nome ?? materiaId
  if (questoes === null) delete materias[materiaId]
  else materias[materiaId] = { questoes, origem }
  return salvarQuadro(e, concurso, { materias }, questoes === null ? `${nome}: número de questões retirado` : `${nome}: ${questoes} questões (${origem})`, agora)
}

/** Regras de pontuação do concurso: só o que vier no patch muda (como no "Preencher por prompt"). */
export function definirRegrasDoConcurso(e: EstadoApp, concurso: string, patch: Partial<RegrasNota>, confirmadas: boolean, resumo: string, agora = agoraISO()): EstadoApp {
  const atual = e.quadros?.[concurso]?.regras ?? {}
  const { acertoDe: _acerto, blocos, ...resto } = patch
  const regras: RegrasDoConcurso = { ...atual, ...resto }
  if (blocos) {
    const mesclados = { ...(atual.blocos ?? {}) }
    for (const [nome, b] of Object.entries(blocos)) mesclados[nome] = { ...mesclados[nome], ...b }
    regras.blocos = mesclados
  }
  return salvarQuadro(e, concurso, { regras, regrasConfirmadas: confirmadas }, resumo, agora)
}

/** Marca a prova como concluída (ou desfaz com null). A data que já passou também encerra, sem marcar nada. */
export function concluirConcurso(e: EstadoApp, concurso: string, hoje: string | null, agora = agoraISO()): EstadoApp {
  const atual = e.quadros?.[concurso] ?? quadroVazio()
  const { concluidoEm: _c, ...resto } = atual
  const novo = comEntrada(hoje ? { ...resto, concluidoEm: hoje } : resto, hoje ? 'Prova marcada como concluída' : 'Prova reaberta', agora)
  return { ...e, quadros: { ...(e.quadros ?? {}), [concurso]: novo } }
}

/** Data da prova do concurso (cria a prova se ainda não existe). Data vazia deixa o concurso como pré-edital. */
export function definirDataDoConcurso(e: EstadoApp, concurso: string, data: string): EstadoApp {
  const existe = e.provas.find((p) => provaDoPlano(p, concurso))
  if (existe) return { ...e, provas: e.provas.map((p) => (p.id === existe.id ? { ...p, data } : p)) }
  const id = `${concurso}`.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'prova'
  return { ...e, provas: [...e.provas, { id, nome: concurso, banca: '', data }].sort((a, b) => (a.data || '9').localeCompare(b.data || '9')) }
}

/** Itens do edital que saem das prioridades porque só valem para concursos já concluídos. */
export function itensDeConcursosEncerrados(e: Pick<EstadoApp, 'editalItens' | 'provas' | 'quadros'>, hoje: string): Set<number> {
  const vivos = concursosVivos(e, hoje)
  const fora = new Set<number>()
  if (!vivos) return fora
  const vivosNomes = new Set(vivos.filter((c) => c.peso > 0).map((c) => c.nome))
  for (const i of e.editalItens) {
    const c = i.edital.trim() && !/^(ambos|todos|comum)$/i.test(i.edital.trim()) ? i.edital.trim().replace(/^s[oó]\s+/i, '') : null
    if (c !== null && !vivosNomes.has(c)) fora.add(i.n)
  }
  return fora
}


/**
 * Leva para o concurso o que o plano já tem do edital importado (totais, peso e mínimo dos blocos, regras e questões por
 * matéria), sem sobrescrever o que o quadro do concurso já tem. Entra como hipótese: a pessoa escolhe o concurso e confirma.
 * Devolve o estado e o que foi trazido (para a tela dizer). Nada é apagado do plano.
 */
export function trazerDoPlano(e: EstadoApp, concurso: string, agora = agoraISO()): { estado: EstadoApp; trouxe: string[] } {
  const plano = regrasDe(e)
  const q = e.quadros?.[concurso]
  const trouxe: string[] = []
  const blocos: Record<string, Partial<RegraBloco>> = {}
  for (const [nome, b] of Object.entries(plano.blocos)) {
    const proprio = q?.regras?.blocos?.[nome]
    const novo: Partial<RegraBloco> = {}
    if (b.questoes && !proprio?.questoes) novo.questoes = b.questoes
    if (b.peso && !proprio?.peso) novo.peso = b.peso
    if (b.minimo !== null && b.minimo !== undefined && proprio?.minimo == null) novo.minimo = b.minimo
    if (Object.keys(novo).length) {
      blocos[nome] = novo
      trouxe.push(`bloco ${nome}`)
    }
  }
  const regras: RegrasDoConcurso = {}
  if (!q?.regras?.formula) regras.formula = plano.formula
  if (q?.regras?.anulaErrada === undefined) regras.anulaErrada = plano.anulaErrada
  if (q?.regras?.notaMinima === undefined && plano.notaMinima !== null) regras.notaMinima = plano.notaMinima
  if (!q?.regras?.cota && plano.cota) regras.cota = plano.cota
  if (Object.keys(blocos).length) regras.blocos = blocos
  const temRegras = Object.keys(blocos).length > 0 || regras.notaMinima !== undefined || regras.cota !== undefined
  let x = e
  if (temRegras) {
    const atual = q?.regras ?? {}
    const mesclados = { ...(atual.blocos ?? {}) }
    for (const [nome, b] of Object.entries(blocos)) mesclados[nome] = { ...mesclados[nome], ...b }
    x = salvarQuadro(x, concurso, { regras: { ...atual, ...regras, blocos: mesclados }, regrasConfirmadas: q?.regrasConfirmadas ?? false }, 'Regras trazidas do edital importado no plano (hipótese, a conferir)', agora)
    if (regras.notaMinima !== undefined) trouxe.push('nota mínima')
  }
  const recorte = new Set(noRecorte(e.editalItens, concurso).map((i) => i.materiaId))
  for (const m of e.materias) {
    if (m.questoesProva !== null && recorte.has(m.id) && !x.quadros?.[concurso]?.materias[m.id]) {
      x = definirQuestoesDaMateria(x, concurso, m.id, m.questoesProva, 'estimado', agora)
      trouxe.push(`questões de ${m.nome}`)
    }
  }
  return { estado: x, trouxe }
}
