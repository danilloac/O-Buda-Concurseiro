import { diasEntre } from './datas'
import { centralDe } from './central'
import { resumoDasCausas } from './causasErros'
import { assuntosDoEstado } from './dominioAssunto'
import { pendenciasDoTec } from './pendenciasTec'
import { projetarNota } from './projecaoNota'
import type { EstadoApp } from './tipos'

/**
 * Qualidade dos dados (seção 26 da auditoria de 28/12): o que mais limita a confiança das recomendações.
 * Só mede o que existe no app; ausência não vira 100% nem 0% inventado: sem base (ex.: sem edital) a medida fica
 * "sem base" e não entra na confiança. Cada pendência diz a tela que resolve e é ordenada pelo impacto
 * (peso da medida × o que falta para 100%), que é o quanto resolvê-la melhora o motor de decisão.
 */

export const CRITERIOS_QUALIDADE = {
  /** Peso de cada medida na confiança geral e no impacto das pendências (somam 1). */
  pesos: { incidencia: 0.25, vinculo: 0.2, diagnostico: 0.2, cobertura: 0.2, erros: 0.1, provas: 0.05 },
  /** Provas anteriores ativas para a incidência ficar sólida. */
  provasSolidas: 3,
  /** Fontes sem atualização há mais que isso (dias) pedem conferência. */
  fonteVelhaDias: 60,
  /** Confiança geral: a partir desses valores (0 a 1). */
  confiancaAlta: 0.75,
  confiancaMedia: 0.45,
} as const

export type IdMedida = keyof typeof CRITERIOS_QUALIDADE.pesos | 'fontes'
export type ConfiancaGeral = 'alta' | 'média' | 'baixa' | 'sem base'

export interface Medida {
  id: IdMedida
  nome: string
  /** 0 a 1; null = sem base para medir. */
  valor: number | null
  /** Texto com os números que sustentam a medida. */
  texto: string
  acao: { texto: string; rota: string }
}

export interface PendenciaDados {
  id: IdMedida
  texto: string
  /** Quanto resolver melhora a confiança geral (0 a 1). */
  impacto: number
  acao: { texto: string; rota: string }
}

export interface QualidadeDados {
  medidas: Medida[]
  pendencias: PendenciaDados[]
  confianca: ConfiancaGeral
  /** 0 a 1; null sem base. */
  indice: number | null
  /** Dias desde a última atualização de edital ou prova na Central (null = nunca). */
  diasDasFontes: number | null
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Data (AAAA-MM-DD) da última coisa que mexeu nas fontes: evento da Central ou prova adicionada. */
export function ultimaAtualizacaoDasFontes(e: EstadoApp): string | null {
  const datas = [...centralDe(e).eventos.map((x) => x.em.slice(0, 10)), ...(e.provasAnteriores ?? []).map((p) => p.adicionadaEm ?? '')].filter(Boolean)
  return datas.length ? datas.sort().at(-1)! : null
}

export function qualidadeDosDados(e: EstadoApp, hoje: string): QualidadeDados {
  const { pesos, provasSolidas, fonteVelhaDias } = CRITERIOS_QUALIDADE
  const mapa = [...assuntosDoEstado(e, hoje).values()]
  const assuntos = mapa.flatMap((d) => d.assuntos)
  const vinculo = pendenciasDoTec(e, hoje)
  const noEscopo = vinculo.totalQuestoes - vinculo.foraDoEscopo
  const totalQ = e.log.reduce((s, l) => s + Math.max(0, l.resolvidas), 0)
  const medidas: Medida[] = []

  const comIncid = assuntos.filter((a) => !a.incidencia.desconhecida).length
  medidas.push({
    id: 'incidencia',
    nome: 'Assuntos com incidência conhecida',
    valor: assuntos.length ? comIncid / assuntos.length : null,
    texto: assuntos.length ? `${comIncid} de ${assuntos.length} assuntos têm incidência vinda de provas ou do peso do edital.` : 'O plano ainda não tem itens de edital.',
    acao: assuntos.length ? { texto: 'Importar provas anteriores', rota: '/central' } : { texto: 'Montar o edital com uma IA', rota: '/importar?ia=1' },
  })
  medidas.push({
    id: 'vinculo',
    nome: 'Questões ligadas ao edital',
    valor: noEscopo > 0 && assuntos.length ? vinculo.vinculadas / noEscopo : null,
    texto: noEscopo > 0 ? `${vinculo.vinculadas} de ${noEscopo} questões no escopo do edital estão em tópicos ligados a um item (${vinculo.confirmadas} confirmados, ${vinculo.sugeridas} só sugeridos)${vinculo.foraDoEscopo ? ` (${vinculo.foraDoEscopo} marcadas fora do escopo não contam)` : ''}. Mesmo cálculo da tela Tec × edital.` : totalQ > 0 ? 'Nenhuma questão do Log está em matéria com edital ainda.' : 'Nenhuma questão registrada ainda.',
    acao: totalQ > 0 ? { texto: 'Ligar tópicos em Tec × edital', rota: '/equivalencias' } : { texto: 'Lançar as questões feitas', rota: '/registrar' },
  })
  const diag = assuntos.filter((a) => a.dominio.estado !== 'Não diagnosticado').length
  medidas.push({
    id: 'diagnostico',
    nome: 'Assuntos diagnosticados',
    valor: assuntos.length ? diag / assuntos.length : null,
    texto: assuntos.length ? `${diag} de ${assuntos.length} assuntos já têm questões suficientes para diagnóstico.` : 'O plano ainda não tem itens de edital.',
    acao: { texto: 'Descobrir o nível dos assuntos', rota: '/recuperacao' },
  })
  const causas = resumoDasCausas(e)
  medidas.push({
    id: 'erros',
    nome: 'Erros com causa classificada',
    valor: causas.erros > 0 ? causas.marcados / causas.erros : null,
    texto: causas.erros > 0 ? `${causas.marcados} de ${causas.erros} erros do Log têm a causa marcada.` : 'Nenhum erro no Log ainda.',
    acao: { texto: 'Marcar a causa dos erros', rota: '/erros' },
  })
  const proj = projetarNota(e, hoje)
  medidas.push({
    id: 'cobertura',
    nome: 'Desempenho medido na prova',
    valor: proj ? proj.cobertura : null,
    texto: proj ? `${pct(proj.cobertura)} da estrutura da prova tem desempenho medido (${plural(proj.resolvidas, 'questão', 'questões')}).` : 'Sem quadro de prova para medir a cobertura.',
    acao: { texto: 'Registrar questões das matérias sem medida', rota: '/nota-simulada' },
  })
  const ativas = (e.provasAnteriores ?? []).filter((p) => p.ativa !== false)
  medidas.push({
    id: 'provas',
    nome: 'Provas anteriores analisadas',
    valor: e.editalItens.length ? Math.min(1, ativas.length / provasSolidas) : null,
    texto: `${plural(ativas.length, 'prova ativa', 'provas ativas')} na Central (a partir de ${provasSolidas} provas ativas o app começa a estimar a incidência por assunto; isso é o mínimo para estimar, não prova de solidez: a cobertura e a representatividade das provas também contam).`,
    acao: { texto: 'Adicionar provas na Central', rota: '/central' },
  })
  const ultima = ultimaAtualizacaoDasFontes(e)
  const diasDasFontes = ultima ? Math.max(0, diasEntre(ultima, hoje)) : null
  medidas.push({
    id: 'fontes',
    nome: 'Atualização das fontes',
    valor: null,
    texto: ultima ? `Última atualização de edital ou prova há ${plural(diasDasFontes!, 'dia', 'dias')} (${ultima.slice(8)}/${ultima.slice(5, 7)}).` : 'Nenhum edital ou prova registrado na Central ainda.',
    acao: { texto: 'Abrir a Central', rota: '/central' },
  })

  const medidosPeso = medidas.filter((m) => m.valor !== null && m.id in pesos)
  const somaPesos = medidosPeso.reduce((s, m) => s + pesos[m.id as keyof typeof pesos], 0)
  const indice = somaPesos > 0 ? medidosPeso.reduce((s, m) => s + (m.valor as number) * pesos[m.id as keyof typeof pesos], 0) / somaPesos : null
  const confianca: ConfiancaGeral = indice === null ? 'sem base' : indice >= CRITERIOS_QUALIDADE.confiancaAlta ? 'alta' : indice >= CRITERIOS_QUALIDADE.confiancaMedia ? 'média' : 'baixa'

  const pendencias: PendenciaDados[] = medidas
    .filter((m) => m.id in pesos && (m.valor === null ? m.id === 'incidencia' || m.id === 'vinculo' : m.valor < 0.9))
    .map((m) => ({ id: m.id, texto: m.valor === null ? m.texto : `${m.nome}: ${pct(m.valor)}. ${m.texto}`, impacto: pesos[m.id as keyof typeof pesos] * (m.valor === null ? 1 : 1 - m.valor), acao: m.acao }))
  if (ultima && diasDasFontes! > fonteVelhaDias)
    pendencias.push({ id: 'fontes', texto: `As fontes não são atualizadas há ${diasDasFontes} dias: confira se saiu retificação ou prova nova.`, impacto: 0.05, acao: medidas.at(-1)!.acao })
  pendencias.sort((a, b) => b.impacto - a.impacto)
  return { medidas, pendencias, confianca, indice, diasDasFontes }
}
