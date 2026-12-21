import type { EstadoApp, Materia, NivelMateria } from './tipos'
import { acertoDaMateria, metasDoGiro, ordemIntercalada, pesosDoGiro, resumoDoGiro, linhasDoGiro } from './giro'

export interface MudancaMateria {
  materia: Materia
  nivelAntes: NivelMateria
  nivelDepois: NivelMateria
  /** Acerto acumulado (Log + histórico) no início do giro e agora; null sem questões. */
  acertoAntes: number | null
  acertoDepois: number | null
  /** Questões e acerto só deste giro. */
  questoesNoGiro: number
  acertoNoGiro: number | null
  antes: { minimo: number; ideal: number; maximo: number }
  depois: { minimo: number; ideal: number; maximo: number }
}

export interface MudancasDoGiro {
  numero: number
  proximo: number
  minutos: number
  meta: number
  concluidas: number
  totalMaterias: number
  /** Matérias que trocaram de Facilidade para Dificuldade ou o contrário. */
  trocaramNivel: MudancaMateria[]
  /** Matérias cujo tempo mudou (ideal, mínimo ou máximo), da maior diferença para a menor. */
  tempos: MudancaMateria[]
  semMudanca: number
  ordemRefeita: boolean
}

const pct = (r: number, a: number) => (r ? a / r : null)

/**
 * O que o fechamento do giro muda para o próximo: o nível automático de cada matéria
 * (Facilidade ≥ 70% de acerto) é refeito com as questões do giro, e como o ideal é
 * proporcional à soma dos pesos, mudar uma matéria mexe no tempo de todas.
 * "Antes" = as contas com o Log até a véspera do início do giro; "depois" = com o Log todo.
 */
export function mudancasDoGiro(estado: EstadoApp): MudancasDoGiro {
  const inicio = estado.giro.inicio
  // Sem data de início (giro 1 trazido da planilha) não há como separar: nada é dado como mudado.
  const logAntes = inicio ? estado.log.filter((l) => l.data < inicio) : estado.log
  const estadoAntes: EstadoApp = { ...estado, log: logAntes }
  const pesosAntes = pesosDoGiro(estadoAntes)
  const pesosDepois = pesosDoGiro(estado)
  const metasAntes = metasDoGiro(estadoAntes, pesosAntes)
  const metasDepois = metasDoGiro(estado, pesosDepois)
  const resumo = resumoDoGiro(estado, linhasDoGiro(estado))

  const todas: MudancaMateria[] = []
  for (const m of estado.materias) {
    const wa = pesosAntes.get(m.id)
    const wd = pesosDepois.get(m.id)
    const ma = metasAntes.get(m.id)
    const md = metasDepois.get(m.id)
    if (!wa || !wd || !ma || !md) continue
    const a = acertoDaMateria(m, logAntes, estado.historicoBase)
    const d = acertoDaMateria(m, estado.log, estado.historicoBase)
    todas.push({
      materia: m,
      nivelAntes: wa.nivel,
      nivelDepois: wd.nivel,
      acertoAntes: pct(a.resolvidas, a.acertos),
      acertoDepois: pct(d.resolvidas, d.acertos),
      questoesNoGiro: d.resolvidas - a.resolvidas,
      acertoNoGiro: pct(d.resolvidas - a.resolvidas, d.acertos - a.acertos),
      antes: { minimo: ma.minimo, ideal: ma.ideal, maximo: ma.maximo },
      depois: { minimo: md.minimo, ideal: md.ideal, maximo: md.maximo },
    })
  }
  const mudou = (x: MudancaMateria) =>
    x.antes.minimo !== x.depois.minimo || x.antes.ideal !== x.depois.ideal || x.antes.maximo !== x.depois.maximo
  const tempos = todas
    .filter(mudou)
    .sort((x, y) => Math.abs(y.depois.ideal - y.antes.ideal) - Math.abs(x.depois.ideal - x.antes.ideal))
  const novaOrdem = estado.parametros.intercalarNoGiro === false ? estado.giro.ordem : ordemIntercalada(estado)

  return {
    numero: resumo.numero,
    proximo: resumo.numero + 1,
    minutos: resumo.minutos,
    meta: resumo.meta,
    concluidas: resumo.concluidas,
    totalMaterias: resumo.totalMaterias,
    trocaramNivel: todas.filter((x) => x.nivelAntes !== x.nivelDepois),
    tempos,
    semMudanca: todas.length - tempos.length,
    ordemRefeita: novaOrdem.join('|') !== estado.giro.ordem.join('|'),
  }
}
