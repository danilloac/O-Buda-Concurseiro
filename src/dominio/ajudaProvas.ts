// Texto de ajuda de "quais provas importar e quantas". Um só lugar: a Central de Inteligência e o assistente de importar edital leem daqui.
// Os números vêm do cálculo (tendencia.ts e provasAnteriores.ts), não de palpite: se um parâmetro mudar lá, o texto muda junto.
import { dias } from './provasAnteriores'
import { PARAMETROS_TENDENCIA as P } from './tendencia'

const pct = (v: number) => `${Math.round(v * 100)}%`
/** Peso de recência de uma prova com tantos anos (meia-vida do cálculo). */
const pesoDeIdade = (anos: number) => Math.pow(0.5, anos / P.meiaVidaAnos)

/** Provas mínimas para a tendência aparecer, e para testar a previsão (3 de treino + 3 de teste). */
export const MINIMO_TENDENCIA = P.provasMinimas
export const MINIMO_PREVISAO = P.backtest.treinoMinimo + P.backtest.testesMinimos
/** Recomendado: 3 dentro da janela recente e 3 mais antigas, o que dá confiança alta na tendência. */
export const RECOMENDADO = 6

export const AJUDA_PROVAS = {
  titulo: 'Quais provas importar, e quantas',
  essencial: [
    `Passo 1: escolha provas da mesma banca e, de preferência, do mesmo cargo. Com ${MINIMO_TENDENCIA} provas com data e total a tendência já pode aparecer; o ideal são ${RECOMENDADO}.`,
    'Passo 2: separe a prova completa, a data e o total de questões. As anuladas contam: não tire nenhuma.',
  ],
  quais: {
    titulo: 'Quais escolher, da mais útil para a menos útil',
    itens: [
      'Mesma banca, mesmo órgão e mesmo cargo ou especialidade, de ano recente.',
      'Mesma banca e mesmo cargo, de anos mais antigos.',
      'Mesma banca em outro cargo ou órgão (a banca pesa mais que os outros dois na semelhança).',
      'Outra banca: ainda ajuda, mas vale pouco.',
    ],
    pesos: `A semelhança com o seu concurso usa uma tabela só, a mesma da previsão por matéria: mesma banca, cargo e órgão pesa 1; órgão parecido, 0,8; outra instituição ou ficha incompleta, 0,6; outra banca, 0,3. Cargo incompatível tira a prova da conta.`,
    recencia: `Prova nova pesa mais: o peso cai pela metade a cada ${P.meiaVidaAnos} anos (2 anos de idade pesam ${pct(pesoDeIdade(2))}, 4 anos ${pct(pesoDeIdade(4))}, 6 anos ${pct(pesoDeIdade(6))}).`,
    evitar: [
      'A mesma prova importada duas vezes: a repetida não soma de novo, então só ocupa espaço.',
      'Prova sem data: entra na incidência com peso neutro, mas não conta para a tendência.',
      'Prova sem o total de questões: fica fora da taxa por oportunidade.',
      'Prova de outra área ou nível, com assuntos que o seu edital não tem.',
      'Prova só pela metade ou com questões cortadas: a contagem sai torta.',
    ],
  },
  quantas: {
    titulo: 'Quantas provas',
    itens: [
      `Com 1 ou 2 provas já dá para ver o que mais cai, mas ainda sem tendência.`,
      `Com ${MINIMO_TENDENCIA}, a tendência pode aparecer. A confiança nela ainda é baixa: três provas não provam nada sozinhas.`,
      `Com ${RECOMENDADO}, sendo 3 dos últimos ${P.janelaRecenteAnos} anos e 3 mais antigas, de anos diferentes, a confiança pode chegar a alta, e o app consegue testar a própria previsão (precisa de ${MINIMO_PREVISAO} provas com data).`,
      `Depois disso, importar mais ajuda pouco: as provas com 6 anos ou mais já pesam ${pct(pesoDeIdade(6))} ou menos. Prefira uma prova nova que sair a mais uma antiga.`,
    ],
  },
  ter: {
    titulo: 'O que ter em mãos',
    itens: [
      'A prova completa, com todas as questões, do jeito que foi aplicada.',
      'A data da prova (o dia, ou pelo menos o ano).',
      'O total de questões. Sem ele, a prova não entra na taxa.',
      'As anuladas contam na incidência: não tire nenhuma. Se souber quantas foram, informe.',
    ],
  },
} as const

export interface FichaContavel {
  data: string
  total: number | null
  semDados?: boolean
}

export interface SituacaoDasProvas {
  total: number
  /** Com data e total: as que contam para a tendência. */
  validas: number
  semData: number
  semTotal: number
  frase: string
}

/** Em que ponto a pessoa está, com as provas do plano ativo: "você tem 2 provas; com mais 1 a tendência pode aparecer". */
export function situacaoDasProvas(provas: FichaContavel[]): SituacaoDasProvas {
  const reais = provas.filter((p) => !p.semDados)
  const validas = reais.filter((p) => dias(p.data) !== null && !!p.total && p.total > 0).length
  const semData = reais.filter((p) => dias(p.data) === null).length
  const semTotal = reais.filter((p) => !p.total || p.total <= 0).length
  const n = reais.length
  const plural = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`
  let frase: string
  if (n === 0) frase = `Você ainda não tem provas. Com ${plural(MINIMO_TENDENCIA, 'prova', 'provas')} com data e total a tendência pode aparecer.`
  else {
    const tem = `Você tem ${plural(n, 'prova', 'provas')}${validas < n ? `, ${validas} com data e total` : ''}`
    if (validas < MINIMO_TENDENCIA) {
      const falta = MINIMO_TENDENCIA - validas
      frase = `${tem}; com mais ${falta} a tendência pode aparecer.`
    } else if (validas < RECOMENDADO) {
      frase = `${tem}. A tendência já pode aparecer, mas com confiança baixa; com mais ${RECOMENDADO - validas} fica mais sólida.`
    } else {
      frase = `${tem}. Já dá para o app testar a própria previsão; mais provas antigas pouco mudam.`
    }
  }
  return { total: n, validas, semData, semTotal, frase }
}
