// Fixtures compartilhadas dos testes de aceite do gestor autônomo (copiadas de auditoriaRegressao2.test.ts, que continua com as suas).
import { expect } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import {
  incorporarProva,
  previaDaProva,
  provaDaPrevia,
} from './centralProvas'
import { fichaVazia, type ProvaAnterior } from './provasAnteriores'
import { aplicarCriterioDasProvas, provasDoEstado } from './importacao'
import { assuntoSugerido, assuntosDoEstado } from './dominioAssunto'
import { pontosPorHora, prioridadesDasMaterias } from './dominioMateria'
import { feitoHoje, } from './blocosDoDia'
import { linhasDoGiro, planoDoDia } from './giro'
import { filaDoDia } from './sessoes'
import { porQueDoItem } from './tenhoMinutos'
import { ritmoDasMaterias } from './ritmoMaterias'
import { mapaDoEstado } from './mapaPontos'
import { criterioEfetivo } from './tendencia'
import type { EstadoApp, ItemEdital } from './tipos'
export const HOJE = '2026-12-28'

export function planoSimples(nItens = 70): EstadoApp {
  const e0 = estadoInicial()
  const m = e0.materias[0]
  const itens: ItemEdital[] = Array.from({ length: nItens }, (_, k) => ({ n: k + 1, bloco: '', materiaId: m.id, item: `Assunto número ${k + 1}`, edital: '', nivel: 1 }))
  return { ...e0, provasAnteriores: undefined, editalItens: itens, log: [], equivalencias: {} }
}
export const cod = (k: number) => `${1}.${k}`
export const fichaP = (o: Partial<ReturnType<typeof fichaVazia>> = {}) => ({ ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', data: '2023-03-12', total: 60, ...o })
export const linhasDe = (qtds: number[]) => qtds.map((q, k) => `${cod(k + 1)}: ${q}`).join('\n')
export const incluir = (e: EstadoApp, f: ReturnType<typeof fichaP>, texto: string) => {
  const previa = previaDaProva(e, f, texto, 'IA')
  return { previa, prova: previa.erros.length ? null : provaDaPrevia(e, previa, {}, HOJE) }
}


export const prova = (id: string, data: string, total: number, contagens: Record<number, number>, o: Partial<ProvaAnterior> = {}): ProvaAnterior => ({
  ...fichaVazia(),
  semClassificacao: { ignoradas: 0, foraEscopo: Math.max(0, total - Object.values(contagens).reduce((s, v) => s + v, 0)), ambiguas: 0 },
  id,
  concurso: `Concurso ${id}`,
  cargo: 'Analista TI',
  banca: 'FCC',
  data,
  total,
  contagens,
  ...o,
})

// A (Alfa, n=1): antiga alta, recente baixa. B (Beta, n=2): antiga baixa, recente alta. Mesma incidência histórica.
export const PROVAS_AB = () => [
  prova('o1', '2022-06-01', 50, { 1: 5, 2: 0, 3: 10 }),
  prova('o2', '2022-11-01', 50, { 1: 5, 2: 1, 3: 10 }),
  prova('r1', '2026-03-01', 50, { 1: 0, 2: 5, 3: 10 }),
  prova('r2', '2026-09-01', 50, { 1: 1, 2: 5, 3: 10 }),
]
export const log = (id: string, topico: string, resolvidas: number, acertos: number, data = '2026-12-20') => ({ id: `l-${topico}-${data}`, data, materiaId: id, topico, resolvidas, acertos, obs: '' })

export function planoDeTendencia(): { e: EstadoApp; id: string; nome: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1 })
  const base: EstadoApp = {
    ...e0,
    materias: e0.materias.map((x) => ({ ...x, entraNoGiro: x.id === m.id })),
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [], agendadas: [], revisao: [], historicoBase: [], edital: {}, equivalencias: {}, criterioProvas: undefined, central: undefined,
    provasAnteriores: PROVAS_AB(),
    editalItens: [item(1, 'Alfa'), item(2, 'Beta'), item(3, 'Gama'), item(4, 'Delta')],
    log: [log(m.id, 'Alfa', 20, 10), log(m.id, 'Beta', 20, 10), log(m.id, 'Gama', 60, 58), log(m.id, 'Delta', 60, 58)],
  }
  const e: EstadoApp = { ...base, equivalencias: Object.fromEntries(['alfa', 'beta', 'gama', 'delta'].map((t, k) => [`${m.id}|${t}`, { n: k + 1, item: t, origem: 'manual' as const }])) }
  return { e: aplicarCriterioDasProvas(e, criterioEfetivo(undefined, e.provasAnteriores!, '', HOJE).criterio, HOJE), id: m.id, nome: m.nome }
}

/** A mesma cadeia que a tela Hoje percorre: prioridades → plano do dia → fila → motivos do item → assunto sugerido. */
export function hoje(e: EstadoApp, id: string) {
  const linhas = linhasDoGiro(e)
  const prior = prioridadesDasMaterias(e, linhas, HOJE)
  const assuntos = assuntosDoEstado(e, HOJE)
  const feito = feitoHoje(e.sessoes, HOJE)
  const plano = planoDoDia(e, 8, linhas, feito.ineditas, feito, HOJE, pontosPorHora(prior))
  const fila = filaDoDia(plano, [], undefined, [])
  const item = fila.find((x) => x.materiaId === id)
  const motivos = item ? porQueDoItem(item, linhas, plano.fase, ritmoDasMaterias(e, linhas, HOJE), prior, assuntos).join(' | ') : ''
  const d = assuntos.get(id)!
  const parte = linhas.find((l) => l.materia.id === id)!.materia.temCauda ? 'nucleo' : undefined
  const por = (n: number) => d.assuntos.find((a) => a.n === n)!
  const mapa = (texto: string) => mapaDoEstado(e, HOJE).materias.flatMap((m) => m.topicos).find((t) => t.texto === texto)?.esperado ?? 0
  const esperado = (n: number) => por(n).incidencia.esperado ?? 0
  expect(item).toBeTruthy() // a matéria está mesmo na fila de hoje: o teste não é vazio
  return { item, motivos, sugerido: assuntoSugerido(d, parte)?.n, alfa: por(1), beta: por(2), esperadoA: esperado(1), esperadoB: esperado(2), mapaA: mapa('Alfa'), mapaB: mapa('Beta') }
}

export const incorporarNovas = (e: EstadoApp, so: 'ambas' | 'primeira' = 'ambas') => {
  const f = { ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', total: 50 }
  let x = e
  const ids: string[] = []
  const novas = [['2026-11-01', 'Alfa (1)\nBeta (12)\nGama (10)'], ['2026-12-01', 'Alfa (0)\nBeta (13)\nGama (10)']] as const
  for (const [data, texto] of so === 'ambas' ? novas : novas.slice(0, 1)) {
    const previa = previaDaProva(x, { ...f, data, concurso: `TRT 4 ${data}` }, texto, 'colada')
    const r = incorporarProva(x, provaDaPrevia(x, previa, {}, HOJE)!, { hoje: HOJE, agora: '2026-12-28T12:00:00.000Z' })
    x = r.estado
    ids.push(provasDoEstado(x).at(-1)!.id)
  }
  return { e: x, ids }
}

