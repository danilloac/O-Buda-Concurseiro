import { assuntoSugerido, grupoDoAssunto, type Assunto, type AssuntosDaMateria, type GrupoMatriz } from './dominioAssunto'
import { chavePlano, planosDeDiagnostico, planosDeRecuperacao } from './recuperacao'
import type { EstadoApp } from './tipos'

/**
 * Próxima ação, tempo necessário e ligação com a trilha de cada assunto da matriz (seção 19).
 *
 * Nada é calculado de novo: o grupo vem da matriz, o tempo vem do plano de recuperação ou de diagnóstico quando existe,
 * e a trilha é o assunto que o Próximo sugere para a matéria (assuntoSugerido).
 */

export interface AcaoDoAssunto {
  grupo: GrupoMatriz
  /** O que fazer agora, em uma frase. */
  acao: string
  /** Minutos estimados para a intervenção (null = sem estimativa por falta de dado). */
  minutos: number | null
  /** De onde vem o tempo, para não parecer mais certo do que é. */
  fonteTempo: string
  /** É o assunto que o Próximo sugere para a matéria (raiz ou ramos): a ação já está na trilha de estudo. */
  naTrilha: boolean
}

export function acoesDosAssuntos(e: EstadoApp, porMateria: Map<string, AssuntosDaMateria>, hoje: string): Map<string, AcaoDoAssunto> {
  const planos = new Map(planosDeRecuperacao(e, hoje, porMateria).map((p) => [p.chave, p]))
  const diag = new Map(planosDeDiagnostico(e, porMateria).map((p) => [p.chave, p]))
  const revisao = Math.max(5, e.parametros.minPorRevisao || 30)
  const out = new Map<string, AcaoDoAssunto>()
  for (const d of porMateria.values()) {
    const trilha = new Set([assuntoSugerido(d, 'nucleo')?.n, assuntoSugerido(d, 'cauda')?.n].filter((n): n is number => n !== undefined))
    for (const a of d.assuntos) {
      const grupo = grupoDoAssunto(a)
      const chave = chavePlano(a.materiaId, a.n)
      const plano = planos.get(chave)
      const dg = diag.get(chave)
      const horasMin = Math.round(a.horas * 60)
      let acao: string
      let minutos: number | null
      let fonteTempo: string
      switch (grupo) {
        case 'desenvolver':
          acao = plano ? `Seguir o plano de recuperação: ${plano.atividades[0].titulo.toLowerCase()}.` : 'Estudar o assunto e resolver questões inéditas até chegar à meta.'
          minutos = plano ? plano.minutos : horasMin
          fonteTempo = plano ? 'soma das atividades do plano de recuperação' : 'parte do tempo ideal da matéria no ciclo'
          break
        case 'diagnosticar':
          acao = dg ? `Resolver ${dg.questoes} questões inéditas para descobrir o nível.` : 'Resolver questões inéditas para descobrir o nível.'
          minutos = dg ? dg.minutos : null
          fonteTempo = dg ? 'plano de diagnóstico (tempo por questão do plano de estudo)' : 'sem plano de diagnóstico: o assunto não tem ganho de pontos calculado'
          break
        case 'manter':
          acao = 'Só manter: uma revisão agendada e questões de vez em quando.'
          minutos = revisao
          fonteTempo = 'duração de uma revisão do plano'
          break
        case 'reduzida':
          acao = 'Manutenção leve: revisar só se sobrar tempo.'
          minutos = Math.round(revisao / 2)
          fonteTempo = 'metade de uma revisão do plano'
          break
        case 'condicionada':
          acao = 'Deixar para depois do que tem alta incidência; entra se sobrar tempo.'
          minutos = horasMin
          fonteTempo = 'parte do tempo ideal da matéria no ciclo'
          break
        default:
          acao = 'Informar a incidência (importar provas ou relevância no edital) para classificar.'
          minutos = null
          fonteTempo = 'sem incidência conhecida'
      }
      out.set(`${a.materiaId}-${a.n}`, { grupo, acao, minutos, fonteTempo, naTrilha: trilha.has(a.n) && (grupo === 'desenvolver' || grupo === 'diagnosticar' || grupo === 'condicionada') })
    }
  }
  return out
}

export const chaveDoAssunto = (a: Pick<Assunto, 'materiaId' | 'n'>) => `${a.materiaId}-${a.n}`
