// Mapa de prioridades da Estratégia (redesign, etapa 4, seção 8).
//
// Não calcula nada novo do motor: o quadrante de cada assunto é o grupo que a Matriz de assuntos já decide
// (grupoDoAssunto). Aqui só se dão coordenadas para desenhar:
//  - horizontal = déficit de domínio (1 − domínio estimado), vertical = questões esperadas na prova;
//  - a linha que divide os quadrantes é a classificação do motor (domínio bom ou acima × abaixo; zona de pontos ×
//    fora dela), então a escala é por metade: dentro de cada metade, a posição é proporcional ao valor real.
// Assunto sem diagnóstico, sem incidência conhecida ou sem previsão de questões não tem posição honesta: vai para
// a lista "sem dados para posicionar", nunca para o canto do mapa.

import { grupoDoAssunto, type Assunto, type GrupoMatriz } from './dominioAssunto'

export type QuadranteId = 'prioridade-maxima' | 'manter-dominio' | 'se-compensar' | 'manutencao-leve'

export const QUADRANTES: { id: QuadranteId; grupo: GrupoMatriz; nome: string; dica: string }[] = [
  { id: 'prioridade-maxima', grupo: 'desenvolver', nome: 'Prioridade máxima', dica: 'Cai muito e você ainda erra: onde mais rende pontos.' },
  { id: 'manter-dominio', grupo: 'manter', nome: 'Manter domínio', dica: 'Cai muito e você já domina: só manter.' },
  { id: 'se-compensar', grupo: 'condicionada', nome: 'Estudar se compensar', dica: 'Cai pouco e você ainda erra: depois do que cai muito.' },
  { id: 'manutencao-leve', grupo: 'reduzida', nome: 'Manutenção leve', dica: 'Cai pouco e você domina: revisar só se sobrar tempo.' },
]

export const quadranteDoGrupo = (g: GrupoMatriz): QuadranteId | null => QUADRANTES.find((q) => q.grupo === g)?.id ?? null

export interface PontoDoMapa {
  assunto: Assunto
  quadrante: QuadranteId
  /** 0 (esquerda, déficit baixo) a 1 (direita, déficit alto). */
  x: number
  /** 0 (embaixo, importância baixa) a 1 (em cima, importância alta). */
  y: number
  deficit: number
  esperado: number
}

export interface MapaDePrioridades {
  pontos: PontoDoMapa[]
  /** Assuntos sem dado para posicionar (sem diagnóstico, sem incidência ou sem previsão de questões). */
  semDados: { assunto: Assunto; motivo: string }[]
}

const MARGEM = 0.1

/** Posição de cada valor dentro da metade [ini, ini + 0,5]: proporcional entre o menor e o maior da metade. */
function escalarMetade(valores: number[], ini: number): number[] {
  if (!valores.length) return []
  const min = Math.min(...valores)
  const max = Math.max(...valores)
  const largura = 0.5 - 2 * MARGEM * 0.5
  const base = ini + MARGEM * 0.5
  if (max - min < 1e-9) return valores.map(() => ini + 0.25)
  return valores.map((v) => base + ((v - min) / (max - min)) * largura)
}

export function mapaDePrioridades(assuntos: Assunto[]): MapaDePrioridades {
  const semDados: MapaDePrioridades['semDados'] = []
  const candidatos: { a: Assunto; q: QuadranteId; deficit: number; esperado: number }[] = []
  for (const a of assuntos) {
    const g = grupoDoAssunto(a)
    const q = quadranteDoGrupo(g)
    if (g === 'diagnosticar') semDados.push({ assunto: a, motivo: 'sem questões suficientes para diagnosticar o domínio' })
    else if (g === 'sem-incidencia' || !q) semDados.push({ assunto: a, motivo: 'incidência desconhecida' })
    else if (a.incidencia.esperado === null) semDados.push({ assunto: a, motivo: 'matéria fora da prova objetiva: sem previsão de questões' })
    else candidatos.push({ a, q, deficit: 1 - a.dominio.estimado, esperado: a.incidencia.esperado })
  }
  const pontos: PontoDoMapa[] = []
  for (const q of QUADRANTES) {
    const doQ = candidatos.filter((c) => c.q === q.id)
    const direita = q.id === 'prioridade-maxima' || q.id === 'se-compensar'
    const cima = q.id === 'prioridade-maxima' || q.id === 'manter-dominio'
    const xs = escalarMetade(doQ.map((c) => c.deficit), direita ? 0.5 : 0)
    const ys = escalarMetade(doQ.map((c) => c.esperado), cima ? 0.5 : 0)
    doQ.forEach((c, i) => pontos.push({ assunto: c.a, quadrante: c.q, x: xs[i], y: ys[i], deficit: c.deficit, esperado: c.esperado }))
  }
  return { pontos, semDados }
}
