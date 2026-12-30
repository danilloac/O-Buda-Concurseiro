import type { Parametros } from '../tipos'
import { metodoPorId, type PerfilAprendizagem } from './perfil'
import type { EtapaDeProtocolo, PapelDaEtapa, Protocolo, SinalDoProblema } from './tipos'

/**
 * Protocolos de fábrica (etapa 3): sequências de etapas que atacam um problema. Todos genéricos, sem relação com quem usa
 * o app. Um protocolo é do assunto, não de uma matéria: serve a qualquer edital. A pessoa pode arquivar ou criar outros no
 * futuro (campo `personalizado`); o motor trata todos igual.
 *
 * Etapas de questões trazem `questoes` (e minutos 0): o tempo sai do minutos-por-questão do plano de estudo da pessoa.
 */

const e = (metodoId: string, papel: PapelDaEtapa, minutos: number, questoes?: number): EtapaDeProtocolo => ({ metodoId, papel, minutos, ...(questoes ? { questoes } : {}) })
const NOVAS = (n = 10) => e('que-ineditas', 'avaliacao', 0, n)
const REAV = { ineditasMin: 10, retencaoDias: 7 }

function p(id: string, nome: string, objetivo: string, sinais: SinalDoProblema[], etapas: EtapaDeProtocolo[]): Protocolo {
  return { id, versao: 1, nome, objetivo, sinais, etapas, reavaliar: REAV }
}

export const PROTOCOLOS_BASE: Protocolo[] = [
  // Conteúdo ainda não dominado
  p('p-video-questoes', 'Videoaula curta + questões inéditas', 'Entender o assunto e medir com questões novas.', ['nao-dominado', 'chute'], [e('teo-video-curta', 'estudo', 20), NOVAS()]),
  p('p-audio-questoes', 'Aula em áudio + questões inéditas', 'Entender o assunto ouvindo e medir com questões novas.', ['nao-dominado', 'chute'], [e('aud-aula-audio', 'estudo', 20), NOVAS()]),
  p('p-exemplos-questoes', 'Exemplos resolvidos + questões inéditas', 'Aprender pelo exemplo e medir com questões novas.', ['nao-dominado', 'calculo', 'chute'], [e('teo-exemplos-resolvidos', 'estudo', 15), NOVAS()]),
  p('p-pdf-questoes', 'PDF curto + questões inéditas', 'Ler só o trecho do assunto e medir com questões novas.', ['nao-dominado', 'chute'], [e('teo-pdf-curto', 'estudo', 20), NOVAS()]),
  p('p-legislacao-questoes', 'Leitura da lei + questões inéditas', 'Ler o texto da lei e medir com questões novas.', ['nao-dominado'], [e('teo-legislacao', 'estudo', 20), NOVAS()]),
  // Esquecimento
  p('p-revisao-audio-recordacao', 'Revisão em áudio + recordação oral', 'Rever e testar a memória sem consultar; reavaliar em outro dia.', ['esquecimento'], [e('aud-revisao', 'estudo', 15), e('ati-recordacao-oral', 'pratica', 5), NOVAS()]),
  p('p-recordacao-erros', 'Recordação escrita + refazer erros', 'Lembrar sem consultar e refazer os erros do assunto.', ['esquecimento'], [e('ati-recordacao-escrita', 'estudo', 10), e('que-refazer-erros', 'pratica', 0, 8), NOVAS()]),
  p('p-flashcards-erros', 'Flashcards + refazer erros', 'Fixar com cartões e refazer os erros.', ['esquecimento'], [e('ati-flashcards', 'estudo', 10), e('que-refazer-erros', 'pratica', 0, 8), NOVAS()]),
  // Confusão de conceitos
  p('p-tabela-comentadas', 'Tabela comparativa + questões comentadas', 'Separar os conceitos que se misturam e testar a discriminação.', ['confusao'], [e('vis-tabela', 'estudo', 10), e('que-comentadas', 'pratica', 0, 6), NOVAS()]),
  p('p-diagrama-comentadas', 'Diagrama + questões comentadas', 'Ver a relação entre os conceitos e testar a discriminação.', ['confusao'], [e('vis-diagrama', 'estudo', 10), e('que-comentadas', 'pratica', 0, 6), NOVAS()]),
  p('p-explicacao-oral', 'Outra explicação em áudio + questões', 'Ouvir o assunto explicado de outro jeito e testar a discriminação.', ['confusao'], [e('aud-outra-explicacao', 'estudo', 15), NOVAS()]),
  p('p-montar-tabela', 'Montar tabela comparativa + questões', 'Produzir a própria tabela e testar a discriminação.', ['confusao'], [e('pro-tabela', 'estudo', 15), NOVAS()]),
  // Interpretação e desatenção
  p('p-interpretacao', 'Questões comentadas + análise de alternativas', 'Identificar o comando do enunciado e justificar cada alternativa.', ['interpretacao'], [e('que-comentadas', 'pratica', 0, 6), e('que-alternativas', 'pratica', 0, 4), NOVAS()]),
  p('p-desatencao', 'Resolução controlada', 'Resolver sem pressa conferindo cada alternativa.', ['desatencao'], [e('que-alternativas', 'pratica', 0, 8), NOVAS()]),
  // Cálculo, aplicação
  p('p-calculo', 'Exemplos resolvidos + exercícios passo a passo', 'Refazer as contas etapa por etapa.', ['calculo'], [e('teo-exemplos-resolvidos', 'estudo', 10), e('pra-exercicio', 'pratica', 15), NOVAS()]),
  p('p-pratica-lab', 'Laboratório curto + questões de aplicação', 'Aplicar o assunto na ferramenta e medir com questões.', ['aplicacao'], [e('pra-laboratorio', 'pratica', 20), NOVAS()]),
  p('p-pratica-exercicio', 'Demonstração + exercícios', 'Ver a aplicação e praticar do simples ao cobrado.', ['aplicacao'], [e('pra-demonstracao', 'estudo', 10), e('pra-exercicio', 'pratica', 20), NOVAS()]),
  // Tempo, chute, memorização
  p('p-tempo', 'Questões cronometradas', 'Resolver no tempo por questão da prova.', ['tempo'], [e('que-cronometradas', 'avaliacao', 0, 10)]),
  p('p-mini-simulado', 'Mini-simulado', 'Resolver um bloco curto em condição de prova.', ['tempo'], [e('que-mini-simulado', 'avaliacao', 0, 15)]),
  p('p-chute-justificar', 'Autoexplicação + questões justificadas', 'Só marcar quando souber justificar a alternativa.', ['chute'], [e('ati-autoexplicacao', 'pratica', 10), NOVAS()]),
  p('p-memorizacao', 'Autoexplicação + transferência a questões novas', 'Verificar se o acerto vem do entendimento, e não de ter visto a questão.', ['memorizacao'], [e('ati-autoexplicacao', 'estudo', 10), NOVAS(10)]),
  p('p-memorizacao-oral', 'Explicação oral + questões novas', 'Explicar em voz alta e transferir a questões novas.', ['memorizacao'], [e('ati-feynman-oral', 'estudo', 10), NOVAS(10)]),
  // Causa desconhecida
  p('p-diagnostico', 'Diagnóstico curto', 'Descobrir o nível e a causa dos erros com poucas questões.', ['desconhecida'], [e('que-diagnostico', 'diagnostico', 0, 10)]),
  // Estagnação: alternar o tipo de método (o motor escolhe entre estes e os do sinal de fundo)
  p('p-prerequisitos', 'Exemplos resolvidos + diagnóstico de pré-requisitos', 'Procurar o que falta por baixo do assunto antes de insistir nele.', ['estagnacao'], [e('teo-exemplos-resolvidos', 'estudo', 15), e('que-diagnostico', 'diagnostico', 0, 8)]),
  // Assunto dominado
  p('p-manutencao', 'Revisão espaçada + inéditas', 'Manter o que já está dominado.', ['dominado'], [e('ati-revisao-espacada', 'consolidacao', 5), NOVAS(8)]),
]

export const protocoloPorId = (id: string | null | undefined, extras: Protocolo[] = []): Protocolo | undefined => (id ? [...PROTOCOLOS_BASE, ...extras].find((x) => x.id === id) : undefined)

/** Etapa já dimensionada para os tempos da pessoa. */
export interface EtapaDimensionada {
  metodoId: string
  papel: PapelDaEtapa
  /** Minutos da etapa inteira. */
  minutos: number
  questoes?: number
}

/** Minutos de cada etapa: etapas de questões usam o minutos-por-questão do plano; as demais, o que o protocolo define (ao menos o mínimo do método). */
export function dimensionar(proto: Protocolo, params: Pick<Parametros, 'minPorInedita'>, perfil: PerfilAprendizagem): EtapaDimensionada[] {
  return proto.etapas.map((et) => {
    const m = metodoPorId(perfil, et.metodoId)
    if (et.questoes) return { metodoId: et.metodoId, papel: et.papel, questoes: et.questoes, minutos: Math.max(m?.minMin ? Math.min(m.minMin, 5) : 5, Math.round(et.questoes * Math.max(0.5, params.minPorInedita || 3))) }
    // Duração da pessoa para o método (sugerida) manda quando o protocolo não fixa nada; o protocolo fixa quando fixa.
    return { metodoId: et.metodoId, papel: et.papel, minutos: Math.max(m?.minMin ?? 1, et.minutos || m?.sugMin || 10) }
  })
}

export const custoDoProtocoloMin = (etapas: EtapaDimensionada[]): number => etapas.reduce((s, x) => s + x.minutos, 0)

/** Minutos do que a pessoa executa (estudo e prática). A avaliação com questões inéditas é a medida do resultado, não parte da execução. */
export const execucaoDoProtocoloMin = (etapas: EtapaDimensionada[]): number => etapas.filter((x) => x.papel !== 'avaliacao').reduce((s, x) => s + x.minutos, 0)

export interface PassoDaSessao {
  metodoId: string
  papel: PapelDaEtapa
  /** Minutos que cabem nesta sessão. */
  hoje: number
  total: number
  questoes?: number
  /** A etapa é maior que a sessão (ou que o limite de teoria): o resto fica para a próxima. */
  continua: boolean
}

/**
 * O que fazer numa sessão de `tempo` minutos, a partir de onde a pessoa parou (`jaFeitos` = minutos do protocolo já feitos).
 * Etapa maior que a janela é dividida e a continuidade é guardada (não recomeça da primeira). Teoria contínua respeita o
 * limite da pessoa, se ela tem um: o resto vira outra sessão. `cabeAgora` tira da sessão as etapas que o contexto não permite.
 */
export function sessaoDoProtocolo(etapas: EtapaDimensionada[], perfil: PerfilAprendizagem, tempo: number | null, jaFeitos = 0, cabeAgora: (metodoId: string) => boolean = () => true): PassoDaSessao[] {
  const out: PassoDaSessao[] = []
  let pulo = Math.max(0, jaFeitos)
  let sobra = tempo === null ? Infinity : Math.max(0, tempo)
  for (const et of etapas) {
    if (pulo >= et.minutos) {
      pulo -= et.minutos
      continue
    }
    const falta = et.minutos - pulo
    pulo = 0
    // Etapa que não cabe no contexto de agora (sem tela, por exemplo) fica para outro momento: a sessão termina aqui.
    if (!cabeAgora(et.metodoId)) break
    const m = metodoPorId(perfil, et.metodoId)
    const teto = m?.teoria && perfil.limiteTeoriaMin ? perfil.limiteTeoriaMin : Infinity
    const hoje = Math.min(falta, sobra, teto)
    if (hoje < 1) break
    const q = et.questoes ? Math.max(1, Math.round((et.questoes * hoje) / et.minutos)) : undefined
    out.push({ metodoId: et.metodoId, papel: et.papel, hoje: Math.round(hoje), total: et.minutos, ...(q ? { questoes: q } : {}), continua: hoje < falta })
    sobra -= hoje
    if (hoje < falta || sobra < 1) break
  }
  return out
}
