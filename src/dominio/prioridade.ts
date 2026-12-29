import { diasEntre } from './datas'
import { QUESTOES_CONFIANCA_MEDIA, type Dominio } from './dominioMateria'
import { provasDoPlano } from './cartaoProva'
import type { EstadoApp } from './tipos'

/**
 * Critérios do motor de priorização (seção 11 do prompt de auditoria).
 *
 * A base da prioridade é o ganho de pontos por hora (incidência × peso × quanto falta para a meta ÷ esforço).
 * Os critérios abaixo ajustam essa base com um multiplicador: fator = 1 + soma(peso × situação × importância).
 *  - situação (0 a 1): quanto o critério vale para aquele assunto ou matéria (ex.: erros recorrentes);
 *  - importância (0 a 1): assunto na Zona de pontos vale 1, os demais 0,5, para o ajuste ser proporcional ao que está em jogo;
 *  - peso (0 a 1): escolhido em Ajustes. O padrão é 0 em todos, então o plano não muda só por esta atualização.
 * Tudo é conta fixa, sem IA, e cada parcela fica guardada para o "Por que esta?" mostrar.
 * O critério 'fundamento' (pré-requisitos) só age com relações informadas (Recuperação > Pré-requisitos): sobe o assunto que é base
 * fraca de assuntos valiosos. Ele só MULTIPLICA o retorno do fundamento; os pontos dos dependentes não são somados aos dele.
 */

/** Versão do cálculo de prioridade por assunto: muda quando a fórmula muda, para auditar recomendações antigas. */
export const VERSAO_PRIORIDADE = 'prioridade-v3'

export type CriterioId = 'confianca' | 'recorrentes' | 'semEstudar' | 'proximidade' | 'deficit' | 'fundamento'

export interface InfoCriterio {
  id: CriterioId
  nome: string
  ajuda: string
}

export const CRITERIOS: InfoCriterio[] = [
  { id: 'confianca', nome: 'Pouca confiança no diagnóstico', ajuda: 'Sobe quem tem poucas questões registradas, proporcional à importância do assunto, para diagnosticar antes.' },
  { id: 'recorrentes', nome: 'Erros recorrentes', ajuda: 'Sobe quem tem erros que se repetem no caderno de erros (5 ou mais valem o máximo).' },
  { id: 'semEstudar', nome: 'Tempo sem estudar', ajuda: 'Sobe quem está parado: 30 dias sem questões valem o máximo; nunca estudado vale a metade.' },
  { id: 'proximidade', nome: 'Proximidade da prova', ajuda: 'Perto da prova (90 dias ou menos), sobe o que está na Zona de pontos.' },
  { id: 'deficit', nome: 'Déficit de tempo no ciclo', ajuda: 'Sobe a matéria que está mais longe do tempo ideal do ciclo.' },
  { id: 'fundamento', nome: 'Base de assuntos valiosos', ajuda: 'Sobe o assunto fraco que é pré-requisito de assuntos que rendem muitos pontos (precisa das relações em Recuperação). Não soma os pontos deles ao dele.' },
]

export type PesosCriterios = Partial<Record<CriterioId, number>>
export const PESOS_PADRAO: Record<CriterioId, number> = { confianca: 0, recorrentes: 0, semEstudar: 0, proximidade: 0, deficit: 0, fundamento: 0 }

export const pesosDe = (e: Pick<EstadoApp, 'parametros'>): Record<CriterioId, number> => {
  const c = e.parametros.criteriosPrioridade ?? {}
  const out = { ...PESOS_PADRAO }
  for (const k of Object.keys(out) as CriterioId[]) {
    const v = c[k]
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(1, Math.max(0, v))
  }
  return out
}
export const temCriterioAtivo = (e: Pick<EstadoApp, 'parametros'>) => Object.values(pesosDe(e)).some((v) => v > 0)

export interface Situacao {
  dominio: Dominio
  /** Erros recorrentes no caderno de erros. */
  recorrentes: number
  /** Quanto falta do tempo ideal do ciclo (0 a 1); null = matéria fora do ciclo. */
  deficit: number | null
  /** Está na Zona de pontos (1) ou não (0,5). */
  importancia: number
  /** Quanto o assunto destrava de ganho de outros (0 a 1); ausente = sem pré-requisitos informados. */
  fundamento?: number
}

export interface ParcelaPrioridade {
  id: CriterioId
  nome: string
  situacao: number
  peso: number
  efeito: number
}

export interface FatorPrioridade {
  fator: number
  parcelas: ParcelaPrioridade[]
}

/** Dias até a próxima prova do plano (null sem prova com data). */
export function diasAteProva(e: Pick<EstadoApp, 'provas' | 'parametros'>, hoje: string): number | null {
  let melhor: number | null = null
  for (const p of provasDoPlano(e.provas, e.parametros.concurso)) {
    if (!p.data) continue
    const d = diasEntre(hoje, p.data)
    if (d >= 0 && (melhor === null || d < melhor)) melhor = d
  }
  return melhor
}

export function fatorDePrioridade(pesos: Record<CriterioId, number>, s: Situacao, hoje: string, diasProva: number | null): FatorPrioridade {
  const situacao: Record<CriterioId, number> = {
    confianca: 1 - Math.min(1, s.dominio.resolvidas / QUESTOES_CONFIANCA_MEDIA),
    recorrentes: Math.min(1, s.recorrentes / 5),
    semEstudar: s.dominio.ultimo ? Math.min(1, diasEntre(s.dominio.ultimo, hoje) / 30) : 0.5,
    proximidade: diasProva === null ? 0 : 1 - Math.min(1, diasProva / 90),
    deficit: s.deficit ?? 0,
    fundamento: s.fundamento ?? 0,
  }
  const parcelas: ParcelaPrioridade[] = []
  let fator = 1
  for (const c of CRITERIOS) {
    const peso = pesos[c.id]
    if (peso <= 0) continue
    const sit = situacao[c.id]
    const efeito = peso * sit * s.importancia
    fator += efeito
    parcelas.push({ id: c.id, nome: c.nome, situacao: sit, peso, efeito })
  }
  return { fator, parcelas }
}

/** Frases do "Por que esta?" sobre os critérios que mexeram na prioridade (só os de efeito visível). */
export function frasesDosCriterios(f: FatorPrioridade | undefined): string[] {
  if (!f) return []
  const vis = f.parcelas.filter((p) => p.efeito >= 0.01)
  if (!vis.length) return []
  return [`Critérios de prioridade que ajustaram a ordem (x${f.fator.toFixed(2).replace('.', ',')}): ${vis.map((p) => `${p.nome.toLowerCase()} (+${Math.round(p.efeito * 100)}%)`).join(', ')}.`]
}
