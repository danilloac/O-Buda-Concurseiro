import { sinaisDoAssunto } from '../aprendizagem'
import { intervencaoDaTag } from '../causasErros'
import type { PlanoDiagnostico, PlanoRecuperacao } from '../recuperacao'
import type { EstadoApp } from '../tipos'
import { escolherProtocolo, replanejar, sinalDaIntervencao, type Escolha, type EntradaDeEscolha, type Replanejamento } from './escolha'
import { proximaProvaApos } from './intervencoes'
import type { ContextoExecucao } from './metodos'
import { estadoDoMetodo, type PerfilAprendizagem } from './perfil'
import type { CandidatoAvaliado } from './escolha'

export interface DadosDaRecomendacao {
  entrada: EntradaDeEscolha
  escolha: Escolha
  proximo: Replanejamento
  causaId: string | null
  statusCausa: EntradaDeEscolha['causa']
}

/**
 * Monta a entrada do motor para um assunto com plano de recuperação ou de diagnóstico e devolve a escolha e o próximo passo.
 * É o único lugar que faz essa montagem: a tela Hoje e a exportação de auditoria usam esta mesma função.
 */
export function recomendacaoDoAlvo(
  estado: EstadoApp,
  perfil: PerfilAprendizagem,
  alvo: PlanoRecuperacao | PlanoDiagnostico,
  plano: PlanoRecuperacao | null,
  ctx: { hoje: string; tempo: number | null; contexto: ContextoExecucao },
): DadosDaRecomendacao {
  const causaId = plano?.causa ?? null
  let sinal = sinalDaIntervencao(causaId ? intervencaoDaTag(estado, causaId) : null)
  // Possível memorização sem causa confirmada: o app não afirma, mas manda medir com questões novas.
  if (!causaId && sinaisDoAssunto(estado, alvo.materiaId, alvo.n).mem.estado === 'possivel') sinal = 'memorizacao'
  const statusCausa: EntradaDeEscolha['causa'] = causaId ? 'confirmada' : plano?.causaProvavel ? 'hipotese' : 'desconhecida'
  const entrada: EntradaDeEscolha = {
    perfil,
    estado,
    materiaId: alvo.materiaId,
    n: alvo.n,
    sinal,
    causa: statusCausa,
    hoje: ctx.hoje,
    tempo: ctx.tempo,
    contexto: ctx.contexto,
    potencial: alvo.ganho,
    proximaProva: proximaProvaApos(estado, ctx.hoje),
    critico: plano?.prioridade === 'alta',
  }
  return { entrada, escolha: escolherProtocolo(entrada), proximo: replanejar(entrada), causaId, statusCausa }
}

/** Frase do "Por quê" de uma recomendação: causa, preferência e dados da própria pessoa. A mesma na tela Hoje e na auditoria. */
export function porQueDaEscolha(perfil: PerfilAprendizagem, atual: CandidatoAvaliado, statusCausa: EntradaDeEscolha['causa'], alvo: { materiaId: string; n: number }): string {
  const pref = estadoDoMetodo(perfil, atual.protocolo.etapas[0].metodoId, { materiaId: alvo.materiaId, n: alvo.n }).estado
  return [
    statusCausa === 'confirmada' ? 'a causa dos seus erros foi confirmada' : statusCausa === 'hipotese' ? 'a causa é só uma hipótese, confirme nos erros' : 'a causa dos erros ainda é desconhecida',
    pref === 'preferencial' ? 'combina com o que você prefere' : null,
    atual.evidencia.captura !== null ? `${atual.evidencia.validas} tentativas suas com este método` : 'ainda sem dados seus sobre este método (recomendação provisória)',
  ]
    .filter(Boolean)
    .join('; ')
}
