import { desafiosCumpridos } from './desafio'
import { sequencias } from './evolucao'
import { acertoDaMateria, CORTE_FACILIDADE } from './giro'
import { totais } from './log'
import { cadernosTerminados } from './marcos'
import type { EstadoApp } from './tipos'

// Conquistas: marcos sóbrios, calculados do que já está registrado (não há nada a guardar).

export type GrupoConquista = 'Ciclos' | 'Constância' | 'Questões' | 'Cadernos' | 'Horas' | 'Acerto' | 'Desafios'
export const GRUPOS: GrupoConquista[] = ['Ciclos', 'Constância', 'Questões', 'Cadernos', 'Horas', 'Acerto', 'Desafios']

export interface Conquista {
  id: string
  grupo: GrupoConquista
  titulo: string
  /** Quanto falta, em palavras ("faltam 3 ciclos"). */
  descricao: string
  atual: number
  meta: number
  alcancada: boolean
}

/** Mínimo de questões para a matéria contar como "acima de 70%" (evita 1 de 1). */
export const MIN_QUESTOES_ACERTO = 30

const faz = (grupo: GrupoConquista, id: string, titulo: string, descricao: string, atual: number, meta: number): Conquista => ({
  id,
  grupo,
  titulo,
  descricao,
  atual: Math.min(atual, meta),
  meta,
  alcancada: atual >= meta,
})

const plural = (n: number, um: string, varios: string) => (n === 1 ? `${n} ${um}` : `${n} ${varios}`)

export function conquistas(e: EstadoApp, hoje: string): Conquista[] {
  const lista: Conquista[] = []

  const ciclos = Math.max(0, e.giro.numero - 1)
  for (const n of [1, 3, 10]) lista.push(faz('Ciclos', `ciclos-${n}`, n === 1 ? 'Primeiro ciclo fechado' : `${n} ciclos fechados`, `Feche ${plural(n, 'ciclo', 'ciclos')}`, ciclos, n))

  const recorde = sequencias(e, hoje).recorde
  for (const n of [7, 30, 100]) lista.push(faz('Constância', `constancia-${n}`, `${n} dias seguidos`, `Estude ${n} dias seguidos (pausas não quebram)`, recorde, n))

  const resolvidas = totais(e.log).resolvidas
  const nomeQ = (n: number) => `${n.toLocaleString('pt-BR')} questões`
  for (const n of [100, 500, 1000, 5000]) lista.push(faz('Questões', `questoes-${n}`, nomeQ(n), `Resolva ${nomeQ(n)} no total`, resolvidas, n))

  const cadernos = cadernosTerminados(e)
  for (const n of [1, 3, 5]) lista.push(faz('Cadernos', `cadernos-${n}`, n === 1 ? 'Primeiro caderno terminado' : `${n} cadernos terminados`, `Termine ${plural(n, 'caderno', 'cadernos')} de questões`, cadernos, n))

  const horas = Math.floor((e.sessoes ?? []).reduce((s, x) => s + x.minutos, 0) / 60)
  for (const n of [10, 50, 200, 500]) lista.push(faz('Horas', `horas-${n}`, `${n} horas de estudo`, `Registre ${n} horas de estudo`, horas, n))

  const doCiclo = e.materias.filter((m) => m.entraNoGiro)
  const acima = doCiclo.filter((m) => {
    const { resolvidas: r, acertos } = acertoDaMateria(m, e.log, e.historicoBase)
    return r >= MIN_QUESTOES_ACERTO && acertos / r >= CORTE_FACILIDADE
  }).length
  const corte = Math.round(CORTE_FACILIDADE * 100)
  lista.push(faz('Acerto', 'acerto-1', `Uma matéria acima de ${corte}%`, `Passe de ${corte}% em uma matéria (com ${MIN_QUESTOES_ACERTO}+ questões)`, acima, 1))
  if (doCiclo.length >= 3) lista.push(faz('Acerto', 'acerto-3', `Três matérias acima de ${corte}%`, `Passe de ${corte}% em três matérias`, acima, 3))
  if (doCiclo.length >= 2) lista.push(faz('Acerto', 'acerto-todas', `Todas as matérias acima de ${corte}%`, `Passe de ${corte}% em todas as ${doCiclo.length} matérias do ciclo`, acima, doCiclo.length))

  const cumpridos = desafiosCumpridos(e)
  for (const n of [1, 5, 10]) lista.push(faz('Desafios', `desafios-${n}`, n === 1 ? 'Primeiro desafio cumprido' : `${n} desafios cumpridos`, `Cumpra ${plural(n, 'desafio', 'desafios')} do ciclo`, cumpridos, n))

  return lista
}

/** As próximas a conquistar: a mais adiantada de cada grupo, da mais perto para a mais longe. */
export function proximasConquistas(lista: Conquista[], quantas = 3): Conquista[] {
  const melhores = new Map<GrupoConquista, Conquista>()
  for (const c of lista) {
    if (c.alcancada) continue
    const atual = melhores.get(c.grupo)
    // Dentro do grupo vale a primeira ainda não alcançada (as metas crescem na ordem).
    if (!atual) melhores.set(c.grupo, c)
  }
  return [...melhores.values()].sort((a, b) => b.atual / b.meta - a.atual / a.meta).slice(0, quantas)
}
