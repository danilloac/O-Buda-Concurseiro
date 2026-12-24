import type { EstadoApp, LogQuestao, MarcoBatido, Materia, ParteCaderno, ProgressoCaderno } from './tipos'

// Etapas e marcos dos cadernos de questões: o caderno de 300 questões vira etapas curtas e
// quatro marcos (25, 50, 75 e 100%) com recompensa. O avanço sai das questões já registradas
// (Log) e, quando existe, do número lido do Tec, que acerta a conta.

export const PCTS_MARCO = [25, 50, 75, 100] as const
export const ETAPA_PADRAO = 30
export const RECOMPENSAS_SUGERIDAS = ['Um café especial', 'Um episódio de série', 'Um lanche de que você gosta', 'Uma recompensa grande, a sua escolha']
export const PORTE_MARCO = ['Pequena', 'Média', 'Média', 'Grande']

export const nomeDaParte = (m: Materia, parte: ParteCaderno) => (!m.temCauda ? 'Caderno' : parte === 'nucleo' ? 'Raiz' : 'Ramos')

/** As partes que a matéria tem: só a raiz (caderno único) ou raiz e ramos. */
export const partesDaMateria = (m: Materia): ParteCaderno[] => (m.temCauda ? ['nucleo', 'cauda'] : ['nucleo'])

/** A parte de uma linha do Log. Sem marca, vale a raiz (ou o caderno único). */
export const parteDaLinha = (l: Pick<LogQuestao, 'parte'>): ParteCaderno => l.parte ?? 'nucleo'

/** Quantas questões o caderno já tem feitas e quantas delas acertou. */
export function acumuladoDoCaderno(m: Materia, parte: ParteCaderno, log: LogQuestao[]): { feitas: number; acertos: number } {
  const p = m.progresso?.[parte]
  const lido = p?.tecEm !== undefined
  let feitas = lido ? (p?.tecResolvidas ?? 0) : 0
  let acertos = lido ? (p?.tecAcertos ?? 0) : 0
  for (const l of log) {
    if (l.materiaId !== m.id || (m.temCauda ? parteDaLinha(l) : 'nucleo') !== parte) continue
    // O que veio do Tec já está no número lido; só soma o que foi lançado depois dele.
    if (l.obs === 'Tec') continue
    if (lido && l.data <= (p?.tecEm ?? '')) continue
    feitas += l.resolvidas
    acertos += l.acertos
  }
  return { feitas, acertos }
}

export interface MarcoDoCaderno {
  pct: 25 | 50 | 75 | 100
  questoes: number
  alcancado: boolean
  /** Já registrado como batido (com a recompensa resgatada ou não). */
  batido?: MarcoBatido
  recompensa: string
}

export interface EtapasDoCaderno {
  parte: ParteCaderno
  total: number
  feitas: number
  acertos: number
  tamanho: number
  nEtapas: number
  etapaAtual: number
  feitasNaEtapa: number
  faltamNaEtapa: number
  tamanhoDaEtapaAtual: number
  concluido: boolean
  pct: number
  marcos: MarcoDoCaderno[]
  proximo: MarcoDoCaderno | null
}

const inteiroPositivo = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 1

export function recompensaDoMarco(p: ProgressoCaderno | undefined, i: number): string {
  return p?.recompensas?.[i]?.trim() || RECOMPENSAS_SUGERIDAS[i]
}

/** Etapas e marcos de um caderno, ou null se o total ainda não foi informado. */
export function etapasDoCaderno(m: Materia, parte: ParteCaderno, log: LogQuestao[]): EtapasDoCaderno | null {
  const p = m.progresso?.[parte]
  const total = p?.total ?? 0
  if (!inteiroPositivo(total)) return null
  const tamanho = Math.max(1, Math.round(inteiroPositivo(p?.etapa) ? (p?.etapa as number) : ETAPA_PADRAO))
  const { feitas: bruto, acertos } = acumuladoDoCaderno(m, parte, log)
  const feitas = Math.min(bruto, total)
  const nEtapas = Math.max(1, Math.ceil(total / tamanho))
  const concluido = feitas >= total
  const etapaAtual = concluido ? nEtapas : Math.min(nEtapas, Math.floor(feitas / tamanho) + 1)
  const inicio = (etapaAtual - 1) * tamanho
  const tamanhoDaEtapaAtual = Math.min(tamanho, total - inicio)
  const feitasNaEtapa = concluido ? tamanhoDaEtapaAtual : feitas - inicio
  const marcos: MarcoDoCaderno[] = PCTS_MARCO.map((pct, i) => {
    const questoes = Math.ceil((total * pct) / 100)
    return { pct, questoes, alcancado: feitas >= questoes, batido: p?.marcos?.find((x) => x.pct === pct), recompensa: recompensaDoMarco(p, i) }
  })
  return {
    parte,
    total,
    feitas,
    acertos,
    tamanho,
    nEtapas,
    etapaAtual,
    feitasNaEtapa,
    faltamNaEtapa: tamanhoDaEtapaAtual - feitasNaEtapa,
    tamanhoDaEtapaAtual,
    concluido,
    pct: total ? feitas / total : 0,
    marcos,
    proximo: marcos.find((x) => !x.alcancado) ?? null,
  }
}

export interface EtapaSemTotal {
  parte: ParteCaderno
  feitas: number
  tamanho: number
  etapaAtual: number
  feitasNaEtapa: number
  faltamNaEtapa: number
}

/** Sem total informado: só etapas de 30 sobre o que já foi registrado, sem porcentagem nem marcos. */
export function etapaSemTotal(m: Materia, parte: ParteCaderno, log: LogQuestao[]): EtapaSemTotal | null {
  if (inteiroPositivo(m.progresso?.[parte]?.total)) return null
  const p = m.progresso?.[parte]
  const tamanho = Math.max(1, Math.round(inteiroPositivo(p?.etapa) ? (p?.etapa as number) : ETAPA_PADRAO))
  const { feitas } = acumuladoDoCaderno(m, parte, log)
  const feitasNaEtapa = feitas % tamanho
  return { parte, feitas, tamanho, etapaAtual: Math.floor(feitas / tamanho) + 1, feitasNaEtapa, faltamNaEtapa: tamanho - feitasNaEtapa }
}

/** Os cadernos da matéria que têm total informado. */
export function cadernosComEtapas(m: Materia, log: LogQuestao[]): EtapasDoCaderno[] {
  return partesDaMateria(m)
    .map((parte) => etapasDoCaderno(m, parte, log))
    .filter((x): x is EtapasDoCaderno => x !== null)
}

export interface MarcoPendente {
  materia: Materia
  parte: ParteCaderno
  /** Todos os marcos alcançados que ainda não foram registrados (o último é o que aparece no aviso). */
  pcts: (25 | 50 | 75 | 100)[]
  feitas: number
  acertos: number
  /** Acerto do trecho que acabou e o do trecho anterior (null sem questões suficientes). */
  acertoTrecho: number | null
  acertoAnterior: number | null
  recompensa: string
}

const MIN_TRECHO = 10

/** O primeiro caderno com marco batido e ainda não visto (considera só as matérias do ciclo). */
export function marcoPendente(e: EstadoApp): MarcoPendente | null {
  for (const m of e.materias) {
    if (!m.entraNoGiro) continue
    for (const c of cadernosComEtapas(m, e.log)) {
      const novos = c.marcos.filter((x) => x.alcancado && !x.batido)
      if (!novos.length) continue
      const ultimo = novos[novos.length - 1]
      const vistos = [...(m.progresso?.[c.parte]?.marcos ?? [])].sort((a, b) => a.pct - b.pct)
      const anterior = vistos[vistos.length - 1]
      const antes2 = vistos[vistos.length - 2]
      const taxa = (de: { feitas: number; acertos: number } | undefined, ate: { feitas: number; acertos: number }) => {
        const n = ate.feitas - (de?.feitas ?? 0)
        return n >= MIN_TRECHO ? (ate.acertos - (de?.acertos ?? 0)) / n : null
      }
      const agora = { feitas: c.feitas, acertos: c.acertos }
      return {
        materia: m,
        parte: c.parte,
        pcts: novos.map((x) => x.pct),
        feitas: c.feitas,
        acertos: c.acertos,
        acertoTrecho: taxa(anterior, agora),
        acertoAnterior: anterior ? taxa(antes2, anterior) : null,
        recompensa: ultimo.recompensa,
      }
    }
  }
  return null
}

const mudarProgresso = (e: EstadoApp, materiaId: string, parte: ParteCaderno, f: (p: ProgressoCaderno) => ProgressoCaderno): EstadoApp => ({
  ...e,
  materias: e.materias.map((m) => {
    if (m.id !== materiaId) return m
    const novo = f({ ...(m.progresso?.[parte] ?? {}) })
    const vazio = Object.keys(novo).length === 0
    const progresso = { ...m.progresso }
    if (vazio) delete progresso[parte]
    else progresso[parte] = novo
    const { progresso: _, ...resto } = m
    return Object.keys(progresso).length ? { ...resto, progresso } : resto
  }),
})

/** Muda o total, o tamanho da etapa ou as recompensas. Valores vazios ou inválidos tiram o campo. */
export function alterarProgresso(
  e: EstadoApp,
  materiaId: string,
  parte: ParteCaderno,
  patch: { total?: number | null; etapa?: number | null; recompensas?: string[] },
): EstadoApp {
  return mudarProgresso(e, materiaId, parte, (p) => {
    const n = { ...p }
    if ('total' in patch) {
      if (patch.total && patch.total >= 1) n.total = Math.round(patch.total)
      else delete n.total
    }
    if ('etapa' in patch) {
      if (patch.etapa && patch.etapa >= 1) n.etapa = Math.round(patch.etapa)
      else delete n.etapa
    }
    if (patch.recompensas) {
      const r = patch.recompensas.map((x) => x.trim())
      if (r.some(Boolean)) n.recompensas = r
      else delete n.recompensas
    }
    return n
  })
}

/** Registra os marcos vistos. O último dos novos é o que o aviso mostrou; só ele conta como resgatado se resgatou. */
export function registrarMarcosVistos(e: EstadoApp, p: MarcoPendente, resgatou: boolean, hoje: string): EstadoApp {
  return mudarProgresso(e, p.materia.id, p.parte, (antes) => {
    const marcos = [...(antes.marcos ?? [])]
    p.pcts.forEach((pct, i) => {
      if (marcos.some((x) => x.pct === pct)) return
      marcos.push({ pct, feitas: p.feitas, acertos: p.acertos, em: hoje, resgatado: resgatou && i === p.pcts.length - 1 })
    })
    return { ...antes, marcos }
  })
}

export function resgatarMarco(e: EstadoApp, materiaId: string, parte: ParteCaderno, pct: number): EstadoApp {
  return mudarProgresso(e, materiaId, parte, (p) => ({ ...p, marcos: (p.marcos ?? []).map((x) => (x.pct === pct ? { ...x, resgatado: true } : x)) }))
}

/** Quantos cadernos (de todas as matérias) já foram terminados. */
export function cadernosTerminados(e: EstadoApp): number {
  return e.materias.reduce((s, m) => s + cadernosComEtapas(m, e.log).filter((c) => c.concluido).length, 0)
}

/** Aceita "https://…/cadernos/12345" ou "12345" e devolve só o número do caderno do Tec. */
export function idDoCaderno(texto: string | undefined): string | undefined {
  const t = (texto ?? '').trim()
  if (/^\d{4,}$/.test(t)) return t
  return t.match(/\/cadernos\/(\d+)/)?.[1]
}
