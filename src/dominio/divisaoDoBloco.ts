// Divisão das questões de um bloco entre as matérias que o edital não numerou. Usada pelo assistente (quadro de provas) e
// pelo "Por concurso", para as duas telas darem o mesmo resultado.
//
// Por que não é só "a proporção das provas": as provas anteriores ligadas ao edital são, quase sempre, parciais (assunto que
// não casou pelo texto, prova de outra área). Uma matéria que casou fácil (Língua Portuguesa) parece enorme e outra que quase
// não casou parece zero. Por isso a divisão mistura a proporção das provas com a proporção dos itens do edital, e a parte que
// vem das provas cresce só com a quantidade de questões realmente ligadas. Além disso:
//  - a parte pelos itens usa a raiz do nº de itens (edital grande não domina o bloco);
//  - a parte das provas também cai quando elas só tocaram em poucas matérias do bloco;
//  - nenhuma matéria do edital fica com 0 sem prova que comprove isso (mínimo de 1 questão, se o bloco comporta);
//  - uma matéria não passa de uma parte razoável do bloco (40% com 4 ou mais matérias, 60% com 3);
//  - o resultado é inteiro e soma exatamente o que sobra do bloco.

/** Quanto da divisão pode vir das provas (o resto vem dos itens do edital). */
export const PESO_MAXIMO_DAS_PROVAS = 0.7
/** Abaixo disto a previsão é "fraca": poucos dados ligados ao edital. */
export const CONFIANCA_MINIMA = 0.35

/** Reparte `total` (inteiro) em partes inteiras proporcionais aos pesos, somando exatamente `total` (maiores restos). */
export function repartirInteiro(total: number, pesos: number[]): number[] {
  const t = Math.max(0, Math.round(total))
  const somaPesos = pesos.reduce((s, x) => s + x, 0)
  if (!pesos.length) return []
  if (!(somaPesos > 0)) return pesos.map((_, i) => (i === 0 ? t : 0))
  const exatos = pesos.map((p) => (t * p) / somaPesos)
  const base = exatos.map(Math.floor)
  let falta = t - base.reduce((s, x) => s + x, 0)
  const ordem = exatos.map((x, i) => ({ i, resto: x - Math.floor(x) })).sort((a, b) => b.resto - a.resto || a.i - b.i)
  for (const { i } of ordem) {
    if (falta <= 0) break
    base[i] += 1
    falta -= 1
  }
  return base
}

/**
 * Confiança (0 a 0,7) na previsão do bloco: quantas questões do bloco, em média por prova, estão ligadas ao edital, em relação
 * ao total do bloco. Bloco totalmente ligado = 0,7; um terço ligado = 0,23; nada ligado = 0.
 */
export function confiancaDoBloco(mediaLigadaPorProva: number, totalDoBloco: number): number {
  if (!(totalDoBloco > 0) || !(mediaLigadaPorProva > 0)) return 0
  return Math.min(PESO_MAXIMO_DAS_PROVAS, (PESO_MAXIMO_DAS_PROVAS * mediaLigadaPorProva) / totalDoBloco)
}

export interface LivreDoBloco {
  /** Itens do edital da matéria (peso da divisão sem provas). */
  itens: number
  /** Questões que as provas ligaram a esta matéria (0 = nenhuma prova comprova nada, o que NÃO é "zero questões"). */
  forca: number
}

/**
 * Confiança efetiva nas provas: a do bloco, reduzida quando as provas só tocaram em poucas matérias do bloco (por exemplo
 * 1 de 17), porque aí elas não sustentam a proporção.
 */
export function alfaEfetivo(alfa: number, livres: LivreDoBloco[]): number {
  if (!livres.length) return 0
  const comForca = livres.filter((l) => l.forca > 0).length
  return Math.max(0, Math.min(PESO_MAXIMO_DAS_PROVAS, alfa)) * Math.min(1, (2 * comForca) / livres.length)
}

const teto = (n: number) => (n >= 4 ? 0.4 : n === 3 ? 0.6 : 1)

/** Reparte `sobra` entre as matérias livres. `alfa` = confiança nas provas (0 a 0,7), ver `confiancaDoBloco`. */
export function dividirBloco(sobra: number, livres: LivreDoBloco[], alfa: number): number[] {
  const n = livres.length
  if (!n) return []
  const total = Math.max(0, Math.round(sobra))
  // raiz dos itens: matéria com edital enorme não leva o bloco inteiro (Português de 25 itens x Legislação de 5 não é 5 para 1)
  const itens = livres.map((l) => Math.sqrt(Math.max(1, l.itens)))
  const somaItens = itens.reduce((s, x) => s + x, 0)
  const somaForca = livres.reduce((s, l) => s + Math.max(0, l.forca), 0)
  const a = somaForca > 0 ? alfaEfetivo(alfa, livres) : 0
  let partes = livres.map((l, k) => a * (somaForca > 0 ? Math.max(0, l.forca) / somaForca : 0) + (1 - a) * (itens[k] / somaItens))

  // teto por matéria: o excesso vai, na proporção, para as que ainda cabem
  const limite = total >= 10 ? teto(n) : 1
  if (limite < 1 && limite * n > 1) {
    const presas = new Set<number>()
    for (let volta = 0; volta < n; volta++) {
      const acima = partes.map((p, k) => (!presas.has(k) && p > limite + 1e-9 ? k : -1)).filter((k) => k >= 0)
      if (!acima.length) break
      let excesso = 0
      for (const k of acima) {
        excesso += partes[k] - limite
        partes[k] = limite
        presas.add(k)
      }
      const livresK = partes.map((_, k) => k).filter((k) => !presas.has(k))
      const base = livresK.reduce((s, k) => s + partes[k], 0)
      if (!livresK.length || !(base > 0)) break
      for (const k of livresK) partes[k] += (excesso * partes[k]) / base
    }
  }

  const q = repartirInteiro(total, partes)
  // mínimo de 1 questão por matéria do edital quando o bloco comporta (ausência de prova não é zero)
  if (total >= n)
    for (let k = 0; k < n; k++) {
      if (q[k] > 0) continue
      const maior = q.reduce((m, v, i) => (v > q[m] ? i : m), 0)
      if (q[maior] > 1) {
        q[maior] -= 1
        q[k] += 1
      }
    }
  return q
}
