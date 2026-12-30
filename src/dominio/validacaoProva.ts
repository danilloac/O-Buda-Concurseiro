// Validação e cobertura de uma prova anterior. Regra única da Central: contagem inválida NÃO é consertada
// em silêncio (nada de reduzir na mesma proporção): a prova só é salva depois de corrigida.
//
// Total da prova = questões da prova objetiva. Questão anulada CONTA no assunto dela (a banca a cobrou),
// então o total elegível é o total da prova. As que ficaram fora de qualquer assunto (linha ignorada,
// fora do edital, ambígua ou simplesmente não listada) são "sem classificação": aparecem à parte e
// nunca viram zero de um tópico.

import { escalaDaProva, normalizarData, somaDaProva, type FichaProva, type ProvaAnterior } from './provasAnteriores'

export interface CoberturaDaProva {
  /** Questões da prova objetiva; null = não informado. */
  total: number | null
  /** Questões anuladas (só informação: contam no assunto delas). */
  anuladas: number
  /** Questões ligadas a algum assunto do edital. */
  classificadas: number
  /** Total − classificadas (null sem o total). */
  semClassificacao: number | null
  /** Parte do que ficou sem classificação, por motivo. O resto são questões que a resposta não listou. */
  ignoradas: number
  foraEscopo: number
  ambiguas: number
  naoListadas: number | null
  /**
   * Das questões sem classificação, as que a pessoa já resolveu: “Não está no meu edital”, assuntos ignorados e, se ela aceitou,
   * as sem nome. Só muda o aviso: classificadas, proporção e a confiança da incidência seguem pela cobertura real.
   */
  aceitas: number
  /** Questões sem classificação que ainda pedem uma decisão (sem classificação − aceitas); null sem o total. O aviso de prova incompleta só vale se for maior que zero. */
  pendentes: number | null
  /** classificadas ÷ total (0 a 1); null sem o total. */
  proporcao: number | null
}

export function coberturaDaProva(p: Pick<ProvaAnterior, 'total' | 'anuladas' | 'contagens' | 'semClassificacao'> & Partial<Pick<ProvaAnterior, 'naoMapeadas' | 'semNomeAceito'>>): CoberturaDaProva {
  const classificadas = Math.round(somaDaProva(p))
  const sem = p.semClassificacao ?? { ignoradas: 0, foraEscopo: 0, ambiguas: 0 }
  const total = p.total
  const semClassificacao = total === null ? null : Math.max(0, total - classificadas)
  const conhecidas = sem.ignoradas + sem.foraEscopo + sem.ambiguas
  const nomeadas = p.naoMapeadas ?? []
  const nomeadasIgnoradas = nomeadas.filter((r) => r.estado?.tipo === 'ignorada').reduce((t, r) => t + r.questoes, 0)
  const nomeadasPendentes = nomeadas.filter((r) => !r.estado).reduce((t, r) => t + r.questoes, 0)
  const semNomeResto = semClassificacao === null ? 0 : Math.max(0, semClassificacao - sem.foraEscopo - sem.ambiguas - nomeadasIgnoradas - nomeadasPendentes)
  const aceitas = sem.foraEscopo + nomeadasIgnoradas + (p.semNomeAceito ? semNomeResto : 0)
  return {
    total,
    anuladas: p.anuladas,
    classificadas,
    semClassificacao,
    ignoradas: sem.ignoradas,
    foraEscopo: sem.foraEscopo,
    ambiguas: sem.ambiguas,
    naoListadas: semClassificacao === null ? null : Math.max(0, semClassificacao - conhecidas),
    aceitas: semClassificacao === null ? 0 : Math.min(semClassificacao, aceitas),
    pendentes: semClassificacao === null ? null : Math.max(0, semClassificacao - aceitas),
    proporcao: total ? Math.min(1, classificadas / total) : null,
  }
}

/** Frase curta: "55 de 60 classificadas; 5 sem classificação (2 linhas ignoradas, 3 não listadas)". */
export function textoDaCobertura(c: CoberturaDaProva): string {
  if (c.total === null) return `${c.classificadas} questões classificadas (sem o total da prova não dá para saber quantas ficaram de fora).`
  if (c.semClassificacao === 0) return `${c.classificadas} de ${c.total} questões classificadas.`
  if (c.pendentes === 0) return `${c.classificadas} de ${c.total} questões classificadas; ${c.aceitas} aceitas sem item. Nada pendente: elas não contam como zero em nenhum assunto.`
  if (c.aceitas > 0) return `${c.classificadas} de ${c.total} questões classificadas; ${c.pendentes} sem classificação ainda pendentes, além de ${c.aceitas} aceitas sem item. Elas não contam como zero em nenhum assunto.`
  const partes: string[] = []
  if (c.ignoradas) partes.push(`${c.ignoradas} em linhas ignoradas`)
  if (c.foraEscopo) partes.push(`${c.foraEscopo} fora do edital`)
  if (c.ambiguas) partes.push(`${c.ambiguas} ambíguas`)
  if (c.naoListadas) partes.push(`${c.naoListadas} que a resposta não listou`)
  return `${c.classificadas} de ${c.total} questões classificadas; ${c.semClassificacao} sem classificação${partes.length ? ` (${partes.join(', ')})` : ''}. Elas não contam como zero em nenhum assunto.`
}

type Ficha = Pick<FichaProva, 'total' | 'anuladas' | 'data'>

/** Erros de metadados: total, anuladas e data. Não mexe em nada, só diz. */
export function errosDaFicha(f: Ficha): string[] {
  const erros: string[] = []
  if (f.total !== null) {
    if (!Number.isFinite(f.total) || !Number.isInteger(f.total) || f.total <= 0) erros.push(`O total da prova (${f.total}) precisa ser um número inteiro maior que zero.`)
  }
  if (!Number.isFinite(f.anuladas) || !Number.isInteger(f.anuladas) || f.anuladas < 0) erros.push(`O número de anuladas (${f.anuladas}) precisa ser um inteiro, zero ou mais.`)
  else if (f.total !== null && Number.isInteger(f.total) && f.total > 0 && f.anuladas > f.total) erros.push(`A prova tem ${f.anuladas} anuladas e só ${f.total} questões.`)
  if (f.data.trim() && !normalizarData(f.data)) erros.push(`Data “${f.data}” inválida. Use AAAA-MM-DD, DD/MM/AAAA ou só o ano.`)
  return erros
}

/** Erros nas contagens: valores que não são inteiros positivos e soma acima do total da prova. */
export function errosDasContagens(contagens: Record<string | number, number>, total: number | null): string[] {
  const erros: string[] = []
  for (const [k, q] of Object.entries(contagens)) {
    if (!Number.isFinite(q) || !Number.isInteger(q) || q < 0) erros.push(`Contagem inválida no item ${k}: ${q}. Use números inteiros, zero ou mais.`)
  }
  const soma = Object.values(contagens).reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0)
  if (total !== null && Number.isInteger(total) && total > 0 && soma > total) {
    erros.push(
      `As contagens somam ${Math.round(soma)} questões e a prova tem ${total}: alguma questão foi ligada a mais de um assunto (ou há linha repetida). O app não reduz isso sozinho: corrija as contagens ou o total.`,
    )
  }
  return erros
}

/**
 * Linhas da entrada com quantidade negativa ou fracionária ("1.3: -2", "Crase (2,5)"). O leitor de texto só entende
 * inteiros e os leria errado (o sinal some), então a linha inteira é apontada para correção.
 */
export function quantidadesInvalidas(texto: string): string[] {
  const out: string[] = []
  for (const bruta of texto.replace(/\r/g, '').split('\n')) {
    const t = bruta.trim()
    if (!t || t.startsWith('#') || /^[*_>\s-]*prova\s*\d*\s*[:|]/i.test(t)) continue
    if (/^q?\s*\d+\s*\|/i.test(t)) continue // linha do contrato detalhado: validada à parte
    const codigo = /^\[?\d{1,3}\.\d{1,3}\]?\s*[:;=>]\s*(-\s*\d|\d+[.,]\d)/.test(t)
    const parenteses = /\(\s*(-\s*\d+|\d+[.,]\d+)\s*\)\s*$/.test(t)
    if (codigo || parenteses) out.push(t.length > 70 ? `${t.slice(0, 67)}…` : t)
  }
  return out
}

export interface SituacaoDaProva {
  erros: string[]
  avisos: string[]
  cobertura: CoberturaDaProva
  /** A prova já está salva com contagem inválida (de antes desta regra): continua valendo, reduzida, até ser corrigida. */
  precisaCorrecao: boolean
}

/** Situação de uma prova já guardada: o que precisa de correção e o quanto ela cobre. Nunca esconde nem trava a prova. */
export function situacaoDaProva(p: ProvaAnterior): SituacaoDaProva {
  const erros = [...errosDaFicha(p), ...errosDasContagens(p.contagens, p.total)]
  const avisos: string[] = []
  const escala = escalaDaProva(p)
  if (erros.length && escala < 1) avisos.push(`Enquanto isso, esta prova entra na incidência reduzida a ${Math.round(escala * 100)}%, para valer no máximo o total dela.`)
  if (p.total === null && !p.semDados) avisos.push('Sem o total de questões da prova não dá para conferir a soma nem a cobertura.')
  return { erros, avisos, cobertura: coberturaDaProva(p), precisaCorrecao: erros.length > 0 }
}

/** Provas do plano com erro de contagem ou de metadados, para a Central mostrar o que precisa de correção. */
export function provasQuePrecisamDeCorrecao(provas: ProvaAnterior[]): { prova: ProvaAnterior; erros: string[] }[] {
  return provas.flatMap((prova) => {
    if (prova.semDados) return []
    const { erros } = situacaoDaProva(prova)
    return erros.length ? [{ prova, erros }] : []
  })
}

export type EstadoDaClassificacao = 'completa' | 'incompleta' | 'legado'

export interface SituacaoDaClassificacao {
  estado: EstadoDaClassificacao
  motivos: string[]
  /** Vale oferecer o prompt de reanálise: há questão sem classificação ou a convenção das anuladas não é conhecida/é "de fora". */
  reanalisar: boolean
}

/**
 * Classificação completa, incompleta ou legada, sem inventar nada:
 *  - incompleta: há questão sem classificação, ou a pessoa declarou que as anuladas ficaram fora das contagens;
 *  - legado: há anuladas e ninguém disse se estão nas contagens (prova importada antes do campo): nada é assumido;
 *  - completa: o resto.
 */
export function situacaoDaClassificacao(p: Pick<ProvaAnterior, 'total' | 'anuladas' | 'contagens' | 'semClassificacao' | 'anuladasNasContagens' | 'semDados'> & Partial<Pick<ProvaAnterior, 'naoMapeadas' | 'semNomeAceito'>>): SituacaoDaClassificacao {
  if (p.semDados) return { estado: 'legado', motivos: ['Contagens somadas antes de existir a ficha da prova: sem total, sem anuladas, sem convenção.'], reanalisar: false }
  const c = coberturaDaProva(p)
  const motivos: string[] = []
  let estado: EstadoDaClassificacao = 'completa'
  // Só o que ainda pede decisão deixa a prova incompleta: o que a pessoa aceitou sem item não conta como pendência.
  if (c.pendentes && c.pendentes > 0) {
    estado = 'incompleta'
    motivos.push(`${c.pendentes} de ${c.total} questões sem classificação (${c.classificadas} classificadas${c.aceitas ? `; mais ${c.aceitas} aceitas sem item` : ''}).`)
  }
  if (p.anuladas > 0 && p.anuladasNasContagens === 'nao') {
    estado = 'incompleta'
    motivos.push(`${p.anuladas} anulada(s) ficaram de fora das contagens (declarado): anulada conta na incidência, então falta classificá-la${c.total !== null ? `; as contagens cobrem no máximo ${c.total - p.anuladas} de ${c.total}` : ''}.`)
  }
  if (estado === 'completa' && p.anuladas > 0 && (p.anuladasNasContagens === undefined || p.anuladasNasContagens === 'nao-sei')) {
    estado = 'legado'
    motivos.push(`Há ${p.anuladas} anulada(s) e não se sabe se estão nas contagens (prova de antes do campo ou “não sei”): o app não assume nem soma nada.`)
  }
  return { estado, motivos, reanalisar: estado !== 'completa' }
}
