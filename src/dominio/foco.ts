// Relógio do modo foco: cronômetro (conta para cima), timer (conta até a meta da
// sessão) e pomodoro (blocos de foco e pausa; só o foco conta como estudo).
// Tudo calculado a partir de marcas de tempo, para continuar certo com a aba em
// segundo plano ou depois de recarregar a página.

export type ModoFoco = 'cronometro' | 'timer' | 'pomodoro'
export type EventoFoco = 'fim-timer' | 'fim-foco' | 'fim-pausa'

export interface Relogio {
  modo: ModoFoco
  rodando: boolean
  ultimoTick: number // ms (Date.now) da última vez que o relógio andou
  estudoMs: number // tempo que conta como estudo
  fase: 'foco' | 'pausa'
  faseMs: number // tempo dentro da fase atual do pomodoro
  ciclos: number // pomodoros de foco completos
  alvoMin: number // meta do timer
  focoMin: number
  pausaMin: number
  avisouFim: boolean // o timer já tocou
}

export function novoRelogio(alvoMin: number, focoMin = 25, pausaMin = 5, modo: ModoFoco = 'timer'): Relogio {
  return {
    modo,
    rodando: false,
    ultimoTick: 0,
    estudoMs: 0,
    fase: 'foco',
    faseMs: 0,
    ciclos: 0,
    alvoMin: Math.max(1, Math.round(alvoMin)),
    focoMin: Math.max(1, focoMin),
    pausaMin: Math.max(1, pausaMin),
    avisouFim: false,
  }
}

export function iniciar(r: Relogio, agora: number): Relogio {
  return r.rodando ? r : { ...r, rodando: true, ultimoTick: agora }
}

export function pausar(r: Relogio, agora: number): Relogio {
  if (!r.rodando) return r
  return { ...avancar(r, agora).relogio, rodando: false }
}

export function zerar(r: Relogio): Relogio {
  return { ...r, rodando: false, estudoMs: 0, fase: 'foco', faseMs: 0, ciclos: 0, avisouFim: false }
}

/** Troca o modo mantendo o tempo já estudado. */
export function trocarModo(r: Relogio, modo: ModoFoco, agora: number): Relogio {
  const p = avancar(r, agora).relogio
  return { ...p, modo, fase: 'foco', faseMs: 0, avisouFim: modo === 'timer' ? p.estudoMs >= p.alvoMin * 60000 : false }
}

/** Faz o relógio andar até `agora`, devolvendo o que aconteceu no caminho. */
export function avancar(r: Relogio, agora: number): { relogio: Relogio; eventos: EventoFoco[] } {
  if (!r.rodando) return { relogio: r, eventos: [] }
  let resta = Math.max(0, agora - r.ultimoTick)
  const eventos: EventoFoco[] = []
  const n = { ...r, ultimoTick: agora }
  if (n.modo !== 'pomodoro') {
    n.estudoMs += resta
    if (n.modo === 'timer' && !n.avisouFim && n.estudoMs >= n.alvoMin * 60000) {
      n.avisouFim = true
      eventos.push('fim-timer')
    }
    return { relogio: n, eventos }
  }
  // Pomodoro: pode atravessar várias fases se a aba ficou fechada muito tempo.
  while (resta > 0) {
    const dur = (n.fase === 'foco' ? n.focoMin : n.pausaMin) * 60000
    const passo = Math.min(resta, dur - n.faseMs)
    n.faseMs += passo
    if (n.fase === 'foco') n.estudoMs += passo
    resta -= passo
    if (n.faseMs >= dur) {
      if (n.fase === 'foco') {
        n.ciclos += 1
        n.fase = 'pausa'
        eventos.push('fim-foco')
      } else {
        n.fase = 'foco'
        eventos.push('fim-pausa')
      }
      n.faseMs = 0
    }
  }
  return { relogio: n, eventos }
}

/** Milissegundos até o próximo aviso do relógio (fim do timer ou da fase do pomodoro), ou null se não há. */
export function msAteProximoEvento(r: Relogio): number | null {
  if (!r.rodando) return null
  if (r.modo === 'cronometro') return null
  if (r.modo === 'timer') return r.avisouFim ? null : Math.max(0, r.alvoMin * 60000 - r.estudoMs)
  const dur = (r.fase === 'foco' ? r.focoMin : r.pausaMin) * 60000
  return Math.max(0, dur - r.faseMs)
}

/** O que o mostrador exibe, em ms, e se é tempo extra (timer passou da meta). */
export function mostrador(r: Relogio): { ms: number; extra: boolean; total: number } {
  if (r.modo === 'cronometro') return { ms: r.estudoMs, extra: false, total: 0 }
  if (r.modo === 'timer') {
    const alvo = r.alvoMin * 60000
    return r.estudoMs > alvo ? { ms: r.estudoMs - alvo, extra: true, total: alvo } : { ms: alvo - r.estudoMs, extra: false, total: alvo }
  }
  const dur = (r.fase === 'foco' ? r.focoMin : r.pausaMin) * 60000
  return { ms: Math.max(0, dur - r.faseMs), extra: false, total: dur }
}

/** Fração do anel (0 a 1). */
export function progresso(r: Relogio): number {
  if (r.modo === 'cronometro') return r.alvoMin > 0 ? Math.min(1, r.estudoMs / (r.alvoMin * 60000)) : 0
  if (r.modo === 'timer') return Math.min(1, r.estudoMs / (r.alvoMin * 60000))
  const dur = (r.fase === 'foco' ? r.focoMin : r.pausaMin) * 60000
  return Math.min(1, r.faseMs / dur)
}

export function fmtRelogio(ms: number): string {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  const dd = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${dd(m)}:${dd(ss)}` : `${dd(m)}:${dd(ss)}`
}

/** Minutos de estudo para salvar (arredonda; menos de 30 s = 0). */
export const minutosEstudados = (r: Relogio) => Math.round(r.estudoMs / 60000)
