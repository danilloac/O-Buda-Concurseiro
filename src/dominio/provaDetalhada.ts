// Contrato detalhado e versionado de prova ("detalhado-v1"): uma linha por questão, para a IA externa
// devolver cada questão com o número, o status, o ÚNICO item primário, a confiança, uma justificativa breve
// e a fonte. Com o número de cada questão o app consegue reconhecer o mesmo caderno em outra importação.
//
// Linha:   Q<nº> | status | código | confiança (0 a 1) | justificativa | fonte
// Status:  classificada | anulada | ambigua | fora | nao-classificada
//   - anulada com código CONTA no assunto dela (a banca a cobrou); anulada sem código fica sem classificação;
//   - ambigua, fora (do edital) e nao-classificada não entram em assunto nenhum e não viram zero de tópico.
// O contrato agregado antigo ("código: quantidade") continua valendo e não dá rastro por questão.

import { hashDoTexto } from './central'
import type { QuestaoDetalhada, StatusDaQuestao } from './provasAnteriores'

export const VERSAO_CONTRATO_DETALHADO = 'detalhado-v1'

const STATUS: Record<string, StatusDaQuestao> = {
  classificada: 'classificada',
  classificado: 'classificada',
  anulada: 'anulada',
  anulado: 'anulada',
  ambigua: 'ambigua',
  ambiguo: 'ambigua',
  fora: 'fora',
  'fora do escopo': 'fora',
  'fora do edital': 'fora',
  'nao-classificada': 'nao-classificada',
  'nao classificada': 'nao-classificada',
  'sem classificacao': 'nao-classificada',
}

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

const LINHA = /^\s*[*_>\-\s]*q?\s*(\d+)\s*\|(.*)$/i

export interface LeituraDetalhada {
  /** O texto traz linhas no contrato detalhado. */
  detectado: boolean
  questoes: QuestaoDetalhada[]
  erros: string[]
  /** As mesmas questões como "código: quantidade", para passar pela mesma ligação aos itens do edital. */
  texto: string
  /** Confiança informada por código (menor valor entre as questões do código); ausente = não informada. */
  confiancaPorCodigo: Map<string, number>
  /** Contagem por status que não entrou em assunto. */
  semAssunto: { ignoradas: number; foraEscopo: number; ambiguas: number }
}

export function lerDetalhado(bruto: string): LeituraDetalhada {
  const questoes: QuestaoDetalhada[] = []
  const erros: string[] = []
  const vistos = new Set<number>()
  for (const linha of bruto.replace(/\r/g, '').split('\n')) {
    const m = linha.replace(/\*\*/g, '').match(LINHA)
    if (!m) continue
    const num = Number(m[1])
    const campos = m[2].split('|').map((c) => c.trim())
    const [statusTxt = '', codigo = '', confTxt = '', justificativa = '', fonte = ''] = campos
    if (!Number.isInteger(num) || num <= 0) {
      erros.push(`Questão “${m[1]}” com número inválido.`)
      continue
    }
    if (vistos.has(num)) {
      erros.push(`A questão ${num} aparece mais de uma vez: cada questão tem um único item primário.`)
      continue
    }
    vistos.add(num)
    const status = STATUS[semAcento(statusTxt)]
    if (!status) {
      erros.push(`Questão ${num}: status “${statusTxt}” desconhecido (use classificada, anulada, ambigua, fora ou nao-classificada).`)
      continue
    }
    if (/[;,/]|\be\b/.test(codigo) && /\d\.\d+.*\d\.\d+/.test(codigo)) {
      erros.push(`Questão ${num}: mais de um código (“${codigo}”). Cada questão vai em um único item primário.`)
      continue
    }
    if (codigo && !/^\[?\d{1,3}\.\d{1,3}\]?$/.test(codigo)) {
      erros.push(`Questão ${num}: código “${codigo}” fora do formato 3.12.`)
      continue
    }
    let confianca: number | null = null
    if (confTxt) {
      const v = Number(confTxt.replace(',', '.'))
      if (!Number.isFinite(v) || v < 0 || v > 1) {
        erros.push(`Questão ${num}: confiança “${confTxt}” precisa estar entre 0 e 1.`)
        continue
      }
      confianca = v
    }
    const cod = codigo.replace(/[[\]]/g, '')
    if ((status === 'classificada') && !cod) {
      erros.push(`Questão ${num}: marcada como classificada, mas sem o código do item.`)
      continue
    }
    questoes.push({ num, status, codigo: status === 'classificada' || status === 'anulada' ? cod : '', confianca, justificativa, fonte })
  }
  const porCodigo = new Map<string, number>()
  const confiancaPorCodigo = new Map<string, number>()
  const semAssunto = { ignoradas: 0, foraEscopo: 0, ambiguas: 0 }
  for (const q of questoes) {
    if (q.codigo) {
      porCodigo.set(q.codigo, (porCodigo.get(q.codigo) ?? 0) + 1)
      if (q.confianca !== null) confiancaPorCodigo.set(q.codigo, Math.min(confiancaPorCodigo.get(q.codigo) ?? 1, q.confianca))
    } else if (q.status === 'fora') semAssunto.foraEscopo++
    else if (q.status === 'ambigua') semAssunto.ambiguas++
    else semAssunto.ignoradas++
  }
  const texto = [...porCodigo].map(([c, n]) => `${c}: ${n}`).join('\n')
  return { detectado: questoes.length > 0 || erros.length > 0, questoes, erros, texto, confiancaPorCodigo, semAssunto }
}

/** Impressão digital do conjunto de questões (número → item). A mesma prova ou outro caderno com as mesmas questões repete. */
export function impressaoDasQuestoes(questoes: Pick<QuestaoDetalhada, 'num' | 'status' | 'codigo'>[]): string {
  const base = [...questoes]
    .sort((a, b) => a.num - b.num)
    .map((q) => `${q.num}>${q.codigo || q.status}`)
    .join('|')
  return base ? hashDoTexto(base) : ''
}

/** Instrução extra do prompt de provas para o contrato detalhado. */
export const PROMPT_DETALHADO = `
Se eu pedir o FORMATO DETALHADO (versão ${VERSAO_CONTRATO_DETALHADO}), depois da linha PROVA devolva UMA linha por questão da prova objetiva, sem pular nenhuma:
Q<número> | status | código | confiança | justificativa | fonte
- status: classificada, anulada, ambigua, fora (fora do edital) ou nao-classificada.
- código: UM só item do edital, o primário (por exemplo 3.12). Questão anulada continua no assunto dela, com o código. Em ambigua, fora e nao-classificada deixe o código vazio.
- confiança: de 0 a 1. justificativa: uma frase curta. fonte: página ou identificador do arquivo, se houver.
Nunca invente número de questão. Se não conseguir ler a questão, use nao-classificada em vez de chutar.`
