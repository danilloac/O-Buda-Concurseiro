import { assuntosDoEstado } from './dominioAssunto'
import { analiseDaIncidencia, criterioDoPlano } from './incidencia'
import { provasDoEstado } from './importacao'
import { pendenciasDoTec } from './pendenciasTec'
import { motivoDeFora, semDadosDaProva } from './provasAnteriores'
import { planosDeDiagnostico } from './recuperacao'
import { situacaoDaClassificacao } from './validacaoProva'
import type { EstadoApp } from './tipos'

/**
 * Fila de solicitações de dados (seção 4.1). O app diz o que falta, por que importa e onde conseguir, em ordem de impacto:
 *  1. impede um cálculo correto (edital, data, regras);
 *  2. pode mudar a ordem das atividades (provas, incidência, diagnóstico, equivalências);
 *  3. só refina.
 * Dentro do mesmo nível, o que afeta mais assuntos vem antes. Não há percentual inventado: o impacto é dito em palavras.
 * Resolvida = a condição deixou de existir (some sozinha). Adiada some até a data; indisponível some até a pessoa reabrir.
 */
export const VERSAO_FILA_DADOS = 1
export type NivelDaSolicitacao = 1 | 2 | 3
export type StatusDaSolicitacao = 'pendente' | 'adiada' | 'indisponivel'

export interface Solicitacao {
  id: string
  nivel: NivelDaSolicitacao
  /** Quantos assuntos/itens a falta afeta (desempate dentro do nível). */
  alcance: number
  texto: string
  /** Por que precisa e o que melhora ao obter. */
  porque: string
  /** Fonte recomendada. */
  fonte: string
  acao: string
  /** Rota (começa com /) ou nome de aba da Central. */
  para: string
  status: StatusDaSolicitacao
  ate?: string
}

export const IMPACTO_DO_NIVEL: Record<NivelDaSolicitacao, string> = {
  1: 'Sem isto a conta fica errada ou provisória',
  2: 'Isto pode mudar a ordem do que você estuda',
  3: 'Isto só deixa a estimativa mais precisa',
}

export function solicitacoesDeDados(e: EstadoApp, hoje: string): Solicitacao[] {
  const out: Omit<Solicitacao, 'status' | 'ate'>[] = []
  const provas = provasDoEstado(e)
  const criterio = criterioDoPlano(e, '', hoje)
  const ativas = provas.filter((p) => !motivoDeFora(p, criterio.filtro, hoje))
  const analise = analiseDaIncidencia(e, hoje)
  const itens = e.editalItens.length

  if (!itens) out.push({ id: 'edital', nivel: 1, alcance: 99, texto: 'Nenhum edital no plano.', porque: 'É dele que saem matérias, assuntos, pesos e escopo.', fonte: 'Edital oficial e retificações', acao: 'Montar o edital com uma IA', para: '/importar?ia=1' })
  if (!e.provas.some((p) => p.data)) out.push({ id: 'data-prova', nivel: 1, alcance: 50, texto: 'O concurso ainda não tem data de prova.', porque: 'Define urgência, tempo disponível e reta final.', fonte: 'Edital ou comunicado da banca', acao: 'Informar a data', para: '/configuracao' })
  if (!e.notaSimulada) out.push({ id: 'regras', nivel: 1, alcance: 40, texto: 'Sem regras de pontuação do edital: a Nota simulada usa o padrão.', porque: 'Pesos, penalização e mínimos mudam quanto vale cada acerto.', fonte: 'Edital: critérios de avaliação', acao: 'Informar as regras', para: '/nota-simulada' })

  if (itens && !ativas.length) out.push({ id: 'provas', nivel: 2, alcance: itens, texto: 'Sem provas anteriores: toda recomendação por incidência é provisória.', porque: 'Mostram o que a banca cobra e como isso muda.', fonte: 'Provas e gabaritos da mesma banca e cargo, dos anos mais recentes', acao: 'Adicionar provas', para: 'provas' })
  else if (itens && analise.cobertura < 0.6) out.push({ id: 'provas-mais', nivel: 2, alcance: Math.round(itens * (1 - analise.cobertura)), texto: `Só ${Math.round(analise.cobertura * 100)}% dos assuntos têm incidência medida: o resto é dividido por igual.`, porque: 'Mais provas medem mais assuntos e firmam a tendência.', fonte: 'Mais provas da mesma banca (cargo parecido, anos recentes)', acao: 'Adicionar mais provas', para: 'provas' })
  const semDados = ativas.filter((p) => semDadosDaProva(p)).length
  if (semDados) out.push({ id: 'ficha-provas', nivel: 2, alcance: semDados * 5, texto: `${semDados} ${semDados === 1 ? 'prova sem' : 'provas sem'} dados da prova (banca, cargo, data).`, porque: 'Sem eles os pesos de recência e semelhança não funcionam.', fonte: 'Caderno da prova', acao: 'Completar a ficha', para: 'provas' })
  const incompletas = ativas.filter((p) => situacaoDaClassificacao(p).reanalisar).length
  if (incompletas) out.push({ id: 'reanalise', nivel: 2, alcance: incompletas * 5, texto: `${incompletas} ${incompletas === 1 ? 'prova' : 'provas'} com classificação incompleta ou legada (anuladas ou questões sem assunto).`, porque: 'Questão sem classificação não entra na incidência.', fonte: 'Prompt de reanálise com o caderno e o gabarito', acao: 'Gerar o prompt de reanálise', para: 'provas' })
  const diag = planosDeDiagnostico(e, assuntosDoEstado(e, hoje)).length
  if (diag) out.push({ id: 'diagnostico', nivel: 2, alcance: diag, texto: `${diag} ${diag === 1 ? 'assunto que cai' : 'assuntos que caem'} na prova sem nenhuma questão registrada.`, porque: 'Descobrir o nível reduz a incerteza de onde estudar.', fonte: 'Questões inéditas do assunto (relatório do Tec ou registro)', acao: 'Ver diagnósticos', para: '/recuperacao' })
  const tec = pendenciasDoTec(e, hoje)
  if (tec.pendentes > 0) out.push({ id: 'equivalencias', nivel: 2, alcance: tec.pendentes, texto: `${tec.pendentes} ${tec.pendentes === 1 ? 'tópico do Tec' : 'tópicos do Tec'} sem equivalência confirmada com o edital.`, porque: 'Sem o vínculo, o desempenho não chega ao assunto certo.', fonte: 'Mapa da planilha ou prompt de equivalências', acao: 'Abrir Tec × edital', para: '/equivalencias' })
  if (itens && !e.central?.versoes?.length) out.push({ id: 'versao-edital', nivel: 3, alcance: 1, texto: 'A versão do edital ainda não está registrada.', porque: 'Uma retificação só pode ser comparada com uma versão registrada.', fonte: 'Edital vigente', acao: 'Registrar a versão', para: 'editais' })

  const marcas = e.solicitacoes ?? {}
  return out
    .map((s): Solicitacao => {
      const m = marcas[s.id]
      if (m?.status === 'indisponivel') return { ...s, status: 'indisponivel' }
      if (m?.status === 'adiada' && m.ate && m.ate > hoje) return { ...s, status: 'adiada', ate: m.ate }
      return { ...s, status: 'pendente' }
    })
    .sort((a, b) => a.nivel - b.nivel || b.alcance - a.alcance || a.id.localeCompare(b.id))
}

const comMarca = (e: EstadoApp, id: string, m: { status: 'adiada' | 'indisponivel'; ate?: string } | null): EstadoApp => {
  const resto = { ...(e.solicitacoes ?? {}) }
  if (m) resto[id] = m
  else delete resto[id]
  return { ...e, solicitacoes: Object.keys(resto).length ? resto : undefined }
}
export const adiarSolicitacao = (e: EstadoApp, id: string, ate: string) => comMarca(e, id, { status: 'adiada', ate })
export const marcarIndisponivel = (e: EstadoApp, id: string) => comMarca(e, id, { status: 'indisponivel' })
export const reabrirSolicitacao = (e: EstadoApp, id: string) => comMarca(e, id, null)
