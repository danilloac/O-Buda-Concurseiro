import { diasEntre } from './datas'
import { somarDias } from './evolucao'
import { proximaProva } from './retaFinal'
import type { EstadoApp, Incidencia, RevisaoAgendada } from './tipos'

/**
 * Prazos adaptativos das revisões agendadas (1, 7, 30, 60 dias).
 *
 * As revisões continuam nascendo nos intervalos escolhidos ao registrar o estudo. Quando uma é feita, as seguintes
 * da mesma cadeia (mesmo tópico, mesmo estudo) são refeitas a partir de hoje: o espaço entre elas é multiplicado por
 * um fator que depende de como você foi nas questões do tópico depois do estudo, dos erros recorrentes, da incidência
 * e da prova. É regra fixa (sem IA) e cada prazo guarda o motivo. Revisões já agendadas só mudam quando a anterior da
 * cadeia é feita; nada é apagado nem tem a data original perdida (dataOriginal).
 *
 * A fila de teoria que sai aos 70% (revisao.ts) é outra lista e não é tocada: sair dela não cancela nem adianta
 * nenhuma revisão com data.
 */
export const REGRAS_ADAPTATIVAS = {
  minimoQuestoes: 5, // abaixo disso o desempenho é provisório e o prazo padrão é mantido
  janelaDias: 45, // questões consideradas: depois do estudo e até 45 dias atrás
  faixas: [
    { de: 0.85, fator: 1.5 },
    { de: 0.7, fator: 1.25 },
    { de: 0.55, fator: 1 },
    { de: 0.4, fator: 0.75 },
    { de: 0, fator: 0.5 },
  ],
  fatorRecorrente: 0.8,
  fatorIncidenciaAlta: 0.9,
  fatorIncidenciaBaixa: 1.15,
  fatorMin: 0.4,
  fatorMax: 2,
  folgaProvaDias: 2, // a última revisão cai até 2 dias antes da prova
}

const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const pct = (v: number) => `${Math.round(v * 100)}%`

export interface FatorRevisao {
  fator: number
  provisorio: boolean
  motivos: string[]
}

/** Quanto esticar ou encurtar o espaço entre as próximas revisões desta cadeia. */
export function fatorDaRevisao(e: EstadoApp, r: Pick<RevisaoAgendada, 'materiaId' | 'topico' | 'estudadoEm'>, hoje: string): FatorRevisao {
  const R = REGRAS_ADAPTATIVAS
  const t = sem(r.topico)
  const desde = somarDias(hoje, -R.janelaDias)
  let n = 0
  let ac = 0
  for (const l of e.log) {
    if (l.materiaId !== r.materiaId || sem(l.topico) !== t || l.data <= r.estudadoEm || l.data < desde || l.data > hoje) continue
    n += l.resolvidas
    ac += Math.min(l.acertos, l.resolvidas)
  }
  const motivos: string[] = []
  let fator = 1
  let provisorio = false
  if (n < R.minimoQuestoes) {
    provisorio = true
    motivos.push(`Só ${n} ${n === 1 ? 'questão' : 'questões'} depois do estudo (mínimo ${R.minimoQuestoes}): prazo padrão, provisório.`)
  } else {
    const p = ac / n
    fator = R.faixas.find((f) => p >= f.de)!.fator
    motivos.push(`${pct(p)} de acerto em ${n} questões depois do estudo: ${fator > 1 ? 'prazo maior' : fator < 1 ? 'prazo menor' : 'prazo mantido'} (x${fator}).`)
  }
  const erro = e.errosTec?.topicos.find((x) => x.materiaId === r.materiaId && sem(x.topico) === t)
  if (erro && erro.recorrentes > 0) {
    fator *= R.fatorRecorrente
    motivos.push(`${erro.recorrentes} ${erro.recorrentes === 1 ? 'erro recorrente' : 'erros recorrentes'} no caderno: prazo menor (x${R.fatorRecorrente}).`)
  }
  const inc: Incidencia | undefined = erro?.incidencia
  if (inc === 'Alta' || inc === 'Altíssima') {
    fator *= R.fatorIncidenciaAlta
    motivos.push(`Incidência ${inc.toLowerCase()} na prova: revisão um pouco mais perto (x${R.fatorIncidenciaAlta}).`)
  } else if (inc === 'Baixa' || inc === 'Baixíssima') {
    fator *= R.fatorIncidenciaBaixa
    motivos.push(`Incidência ${inc.toLowerCase()} na prova: revisão um pouco mais longe (x${R.fatorIncidenciaBaixa}).`)
  }
  fator = Math.min(R.fatorMax, Math.max(R.fatorMin, fator))
  return { fator, provisorio, motivos }
}

/**
 * Chamada quando a revisão `id` é feita: reagenda as pendentes seguintes da mesma cadeia a partir de `hoje`.
 * Só mexe em pendentes com intervalo maior que o da feita; guarda a data original e o motivo.
 */
export function reajustarSeguintes(e: EstadoApp, id: string, hoje: string): EstadoApp {
  const feita = (e.agendadas ?? []).find((r) => r.id === id)
  if (!feita) return e
  const mesma = (r: RevisaoAgendada) => r.materiaId === feita.materiaId && sem(r.topico) === sem(feita.topico) && r.estudadoEm === feita.estudadoEm
  const seguintes = (e.agendadas ?? []).filter((r) => mesma(r) && r.status === 'pendente' && r.intervalo > feita.intervalo).sort((a, b) => a.intervalo - b.intervalo)
  if (!seguintes.length) return e
  const f = fatorDaRevisao(e, feita, hoje)
  const prova = proximaProva(e, hoje)
  const limite = prova ? somarDias(prova.prova.data!, -REGRAS_ADAPTATIVAS.folgaProvaDias) : null
  const novas = new Map<string, Partial<RevisaoAgendada>>()
  let anterior = hoje
  for (const r of seguintes) {
    let data = somarDias(hoje, Math.max(1, Math.round((r.intervalo - feita.intervalo) * f.fator)))
    if (data <= anterior) data = somarDias(anterior, 1)
    const motivos = [...f.motivos]
    if (limite && data > limite) {
      if (limite > anterior) {
        data = limite
        motivos.push(`Encaixada antes da prova (${REGRAS_ADAPTATIVAS.folgaProvaDias} dias de folga).`)
      } else if (limite > hoje) {
        // Já não cabe outra antes da prova: fica como ignorada (dá para Desfazer na tela Revisão).
        novas.set(r.id, { status: 'ignorada', resolvidaEm: hoje, dataOriginal: r.dataOriginal ?? r.data, motivo: 'Não cabe mais outra revisão antes da prova.' })
        continue
      } else data = r.data // prova encostando: não mexe
    }
    anterior = data
    if (data === r.data) continue
    novas.set(r.id, { data, intervalo: diasEntre(r.estudadoEm, data), dataOriginal: r.dataOriginal ?? r.data, motivo: motivos.join(' ') })
  }
  if (!novas.size) return e
  return { ...e, agendadas: (e.agendadas ?? []).map((r) => (novas.has(r.id) ? { ...r, ...novas.get(r.id) } : r)) }
}
