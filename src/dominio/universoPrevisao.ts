// O universo de provas da PREVISÃO: o mesmo critério para a composição por matéria (DPQ) e para a distribuição por tópico.
//
// Três leituras ficam separadas (auditoria de 29/12, P1.8):
//  - observada: tudo o que as provas classificadas contaram, inclusive provas parciais (anuladas contam; nada é descartado);
//  - ponderada: a observada com o critério do plano (filtro, recência, semelhança);
//  - prevista: a ponderada restrita às provas que o motor DPQ aceita (cobertura real suficiente, não futura, dentro do filtro, sem caderno
//    repetido). Matéria e tópico leem DAQUI, então a expectativa por tópico soma a da matéria e nenhuma prova parcial enviesa uma só das contas.
// Provas somadas antes de existir ficha (sem dados) não têm como ser verificadas: entram com peso neutro, como sempre entraram.

import { usoDasProvasDpq } from './dpq'
import { alvoDoPlano, parametrosDoCriterio, provasParaDpq } from './dpqProvas'
import { provasDoEstado } from './importacao'
import { rotuloDaProva, semDadosDaProva, type CriterioProvas, type ProvaAnterior } from './provasAnteriores'
import type { EstadoApp } from './tipos'

export interface UniversoDaPrevisao {
  /** As provas que servem à previsão (por matéria e por tópico). */
  naPrevisao: ProvaAnterior[]
  /** As que só contam na incidência observada, com o motivo (cobertura real, data futura, filtro, caderno repetido...). */
  foraDaPrevisao: { prova: ProvaAnterior; rotulo: string; motivo: string }[]
}

type Base = Pick<EstadoApp, 'provasAnteriores' | 'editalItens'> & Partial<Pick<EstadoApp, 'materias' | 'criterioProvas' | 'provas'>>

/** `criterio` (opcional) sobrepõe o critério gravado no plano: serve para ver o universo de um critério ainda não aplicado. */
export function universoDaPrevisao(e0: Base, hoje: string, provas: ProvaAnterior[] = provasDoEstado(e0), criterio?: CriterioProvas): UniversoDaPrevisao {
  const e: Base = criterio ? { ...e0, criterioProvas: criterio } : e0
  const usos = new Map(
    usoDasProvasDpq({
      alvo: alvoDoPlano(e, hoje),
      hoje,
      materias: (e.materias ?? []).map((m) => ({ id: m.id, nome: m.nome })),
      provas: provasParaDpq(e, 'todos', hoje),
      parametros: parametrosDoCriterio(e),
    }).map((u) => [u.id, u]),
  )
  const naPrevisao: ProvaAnterior[] = []
  const foraDaPrevisao: UniversoDaPrevisao['foraDaPrevisao'] = []
  for (const p of provas) {
    const u = usos.get(p.id)
    if (semDadosDaProva(p) || (u && u.usada)) naPrevisao.push(p)
    else foraDaPrevisao.push({ prova: p, rotulo: rotuloDaProva(p), motivo: u?.motivo ?? 'fora do universo da previsão' })
  }
  return { naPrevisao, foraDaPrevisao }
}
