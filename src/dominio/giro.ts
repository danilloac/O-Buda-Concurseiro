import { hojeISO } from './datas'
import { pesosDasMaterias, retaFinalDe } from './retaFinal'
import type { BaseHistorica, EstadoApp, FaixaMeta, GiroAtual, GiroFechado, MarcacaoMateria, Materia, NivelMateria, Parametros, TopicoRevisao } from './tipos'

// Regras do Diário da planilha (versão de 27/11/2026): as metas de cada matéria
// são em MINUTOS por giro (um giro = uma semana), repartidos pelo peso no edital
// e pela dificuldade. Caderno de erros e revisão têm cota semanal própria.

/** Arredonda para o múltiplo mais próximo (MROUND do Sheets, metade para cima). */
export const arred = (v: number, multiplo = 5) => (multiplo <= 0 ? v : Math.round(v / multiplo) * multiplo)

/** Acerto a partir do qual a matéria vira "Facilidade" no nível automático. */
export const CORTE_FACILIDADE = 0.7

export interface Metas {
  minimo: number
  ideal: number
  maximo: number
  /** Parte de núcleo e de cauda dentro do mínimo e do máximo (só com temCauda). */
  nucleoMin: number
  nucleoIdeal: number
  nucleoMax: number
  caudaMin: number
  caudaIdeal: number
  caudaMax: number
}

const normal = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** Questões e acertos de uma matéria: o Log mais o histórico trazido de outro plano (pelo nome). */
export function acertoDaMateria(m: Materia, log: EstadoApp['log'], base: BaseHistorica[] = []): { resolvidas: number; acertos: number } {
  let r = 0
  let a = 0
  const b = base.find((x) => normal(x.materia) === normal(m.nome))
  if (b) {
    r += b.resolvidas
    a += b.acertos
  }
  for (const l of log) {
    if (l.materiaId !== m.id) continue
    r += l.resolvidas
    a += l.acertos
  }
  return { resolvidas: r, acertos: a }
}

/** Nível em uso: o manual, ou o automático pelo acerto no Log e no histórico (sem questões = Facilidade). */
export function nivelDaMateria(m: Materia, log: EstadoApp['log'], base: BaseHistorica[] = []): NivelMateria {
  if (!m.nivelAuto || m.nivel === 'Lei seca') return m.nivel
  const { resolvidas: r, acertos: a } = acertoDaMateria(m, log, base)
  if (!r) return 'Facilidade'
  return a / r >= CORTE_FACILIDADE ? 'Facilidade' : 'Dificuldade'
}

export function multiplicadorDoNivel(n: NivelMateria, p: Parametros): number {
  if (n === 'Facilidade') return p.multFacilidade
  if (n === 'Dificuldade') return p.multDificuldade
  return 1
}

/** Peso bruto: questões na prova (ou itens do edital) × peso do bloco. */
export const pesoBruto = (m: Materia) => (m.questoesProva ?? m.itensEdital) * m.pesoBloco

/** Tempo do giro e a divisão entre inéditas, revisão e caderno de erros (Formulário inicial). */
export interface TempoDoGiro {
  semanalAuto: number
  total: number
  ineditas: number
  revisao: number
  erros: number
}

export function tempoDoGiro(p: Parametros): TempoDoGiro {
  const semanalAuto = Math.round(p.horasSemana.reduce((s, h) => s + (h || 0), 0) * 60)
  const total = p.tempoGiroManual ?? semanalAuto
  return {
    semanalAuto,
    total,
    ineditas: Math.round(total * p.pctIneditas),
    revisao: Math.round(total * p.pctRevisao),
    erros: Math.round(total * p.pctErros),
  }
}

/** Faixa automática a partir do ideal: mínimo = 60% e máximo = 140%, como nas matérias. */
export function faixaAutomatica(ideal: number): FaixaMeta {
  return { minimo: arred(ideal * 0.6), ideal, maximo: arred(ideal * 1.4) }
}

/** Arruma uma faixa digitada: nada negativo e mínimo ≤ ideal ≤ máximo. */
export function faixaArrumada(f: FaixaMeta): FaixaMeta {
  const minimo = Math.max(0, Math.round(f.minimo || 0))
  const ideal = Math.max(minimo, Math.round(f.ideal || 0))
  const maximo = Math.max(ideal, Math.round(f.maximo || 0))
  return { minimo, ideal, maximo }
}

/** Mínimo, ideal e máximo da semana do caderno de erros (à mão ou pelo % do tempo do giro). */
export function faixaDeErros(p: Parametros): FaixaMeta {
  return p.metasErros ? faixaArrumada(p.metasErros) : faixaAutomatica(tempoDoGiro(p).erros)
}

/** Mínimo, ideal e máximo da semana da revisão (à mão ou pelo % do tempo do giro). */
export function faixaDeRevisao(p: Parametros): FaixaMeta {
  return p.metasRevisao ? faixaArrumada(p.metasRevisao) : faixaAutomatica(tempoDoGiro(p).revisao)
}

/** Há o que revisar? (tópico na fila de teoria ou revisão agendada pendente) */
export function temRevisaoPendente(estado: EstadoApp): boolean {
  return estado.revisao.some((t) => t.status !== 'Compreendido') || (estado.agendadas ?? []).some((r) => r.status === 'pendente')
}

export interface PesoMateria {
  bruto: number
  baseMin: number
  baseIdeal: number
  baseMax: number
  nivel: NivelMateria
  multiplicador: number
  ajustado: number
}

/**
 * Configuração inicial, colunas N a W: o peso bruto vira um peso base de 6 a 24
 * (escala entre a menor e a maior matéria do giro), com mínimo = 60% e máximo = 140%;
 * o peso ajustado é o base × o multiplicador da dificuldade.
 */
export function pesosDoGiro(estado: EstadoApp): Map<string, PesoMateria> {
  const doGiro = estado.materias.filter((m) => m.entraNoGiro)
  const brutos = doGiro.map(pesoBruto)
  const menor = Math.min(...brutos)
  const maior = Math.max(...brutos)
  const out = new Map<string, PesoMateria>()
  for (const m of doGiro) {
    const bruto = pesoBruto(m)
    const baseIdeal = maior > menor ? Math.round(6 + ((bruto - menor) / (maior - menor)) * 18) : 15
    const nivel = nivelDaMateria(m, estado.log, estado.historicoBase)
    const multiplicador = multiplicadorDoNivel(nivel, estado.parametros)
    out.set(m.id, {
      bruto,
      baseMin: Math.round(baseIdeal * 0.6),
      baseIdeal,
      baseMax: Math.round(baseIdeal * 1.4),
      nivel,
      multiplicador,
      ajustado: baseIdeal * multiplicador,
    })
  }
  return out
}

/** Metas de todas as matérias do giro, em minutos (Configuração inicial, colunas D a F). */
export function metasDoGiro(estado: EstadoApp, pesos = pesosDoGiro(estado)): Map<string, Metas> {
  const p = estado.parametros
  const tempo = tempoDoGiro(p)
  let soma = 0
  for (const w of pesos.values()) soma += w.ajustado
  const out = new Map<string, Metas>()
  for (const m of estado.materias) {
    const w = pesos.get(m.id)
    if (!w) continue
    const ideal = soma > 0 ? arred(tempo.ineditas * (w.ajustado / soma)) : 0
    const minimo = w.baseIdeal ? arred(ideal * (w.baseMin / w.baseIdeal)) : 0
    const maximo = w.baseIdeal ? arred(ideal * (w.baseMax / w.baseIdeal)) : 0
    out.set(m.id, metasComDivisao(minimo, ideal, maximo, m.temCauda, p.pctNucleo))
  }
  return out
}

export function metasComDivisao(minimo: number, ideal: number, maximo: number, temCauda: boolean, pctNucleo: number): Metas {
  const nucleoMin = temCauda ? arred(minimo * pctNucleo) : minimo
  const nucleoIdeal = temCauda ? arred(ideal * pctNucleo) : ideal
  const nucleoMax = temCauda ? arred(maximo * pctNucleo) : maximo
  return {
    minimo,
    ideal,
    maximo,
    nucleoMin,
    nucleoIdeal,
    nucleoMax,
    caudaMin: minimo - nucleoMin,
    caudaIdeal: ideal - nucleoIdeal,
    caudaMax: maximo - nucleoMax,
  }
}

export type StatusMateria = 'a-fazer' | 'andamento' | 'minimo' | 'ideal' | 'maximo'

/** Coluna Status do Diário. */
export function statusDaMateria(minutos: number, metas: Metas): StatusMateria {
  if (minutos <= 0) return 'a-fazer'
  if (minutos < metas.minimo) return 'andamento'
  if (minutos < metas.ideal) return 'minimo'
  if (minutos < metas.maximo) return 'ideal'
  return 'maximo'
}

export function rotuloStatus(status: StatusMateria, minutos: number, metas: Metas): string {
  switch (status) {
    case 'a-fazer':
      return 'A fazer'
    case 'andamento':
      return `${minutos} de ${metas.minimo} min`
    case 'minimo':
      return 'Concluída · mínimo'
    case 'ideal':
      return 'Concluída · ideal'
    case 'maximo':
      return 'Máximo · pare'
  }
}

export const concluida = (s: StatusMateria) => s === 'minimo' || s === 'ideal' || s === 'maximo'

export const marcacaoVazia = (): MarcacaoMateria => ({ nucleo: 0, cauda: 0, revisao: 0, aula: 0 })

export interface LinhaGiro {
  materia: Materia
  nivel: NivelMateria
  metas: Metas
  marcacao: MarcacaoMateria
  minutos: number // núcleo + cauda + aula/áudio
  status: StatusMateria
  /** A matéria tem tópicos na fila de revisão (só então conta minutos de revisão). */
  naFilaDeRevisao: boolean
}

export function linhasDoGiro(estado: EstadoApp): LinhaGiro[] {
  const { giro, materias } = estado
  const porId = new Map(materias.map((m) => [m.id, m]))
  const ordem = giro.ordem.filter((id) => porId.get(id)?.entraNoGiro)
  const pesos = pesosDoGiro(estado)
  const metas = metasDoGiro(estado, pesos)
  const naFila = new Set(estado.revisao.filter((t) => t.status !== 'Compreendido').map((t) => t.materia))
  return ordem.map((id) => {
    const materia = porId.get(id)!
    const m = metas.get(id)!
    const salvo = giro.marcacoes[id]
    const marcacao: MarcacaoMateria = {
      nucleo: salvo?.nucleo ?? 0,
      cauda: materia.temCauda ? (salvo?.cauda ?? 0) : 0,
      revisao: salvo?.revisao ?? 0,
      aula: salvo?.aula ?? 0,
    }
    // Aula/áudio conta no tempo da matéria (mín/ideal/máx), mas fica fora do núcleo e da cauda.
    const minutos = marcacao.nucleo + marcacao.cauda + (marcacao.aula ?? 0)
    return {
      materia,
      nivel: pesos.get(id)!.nivel,
      metas: m,
      marcacao,
      minutos,
      status: statusDaMateria(minutos, m),
      naFilaDeRevisao: naFila.has(materia.nome),
    }
  })
}

export interface ResumoGiro {
  numero: number
  inicio: string
  totalMaterias: number
  concluidas: number
  proxima: Materia | undefined
  minutos: number
  meta: number // soma dos ideais
  errosMin: number
  /** Ideal da semana do caderno de erros. */
  errosMeta: number
  errosFaixa: FaixaMeta
  revisaoMin: number
  /** Ideal da semana da revisão. */
  revisaoMeta: number
  revisaoFaixa: FaixaMeta
  podeFechar: boolean
}

export function resumoDoGiro(estado: EstadoApp, linhas = linhasDoGiro(estado)): ResumoGiro {
  const concluidas = linhas.filter((l) => concluida(l.status)).length
  const errosFaixa = faixaDeErros(estado.parametros)
  const revisaoFaixa = faixaDeRevisao(estado.parametros)
  return {
    numero: estado.giro.numero,
    inicio: estado.giro.inicio,
    totalMaterias: linhas.length,
    concluidas,
    proxima: linhas.find((l) => !concluida(l.status))?.materia,
    minutos: linhas.reduce((s, l) => s + l.minutos, 0),
    meta: linhas.reduce((s, l) => s + l.metas.ideal, 0),
    errosMin: estado.giro.errosMin ?? 0,
    errosMeta: errosFaixa.ideal,
    errosFaixa,
    revisaoMin: linhas.reduce((s, l) => s + l.marcacao.revisao, 0),
    revisaoMeta: revisaoFaixa.ideal,
    revisaoFaixa,
    podeFechar: linhas.length > 0 && concluidas === linhas.length,
  }
}

export type TipoUrgencia = 'nucleo' | 'cauda' | 'questoes' | 'erros' | 'revisao'
export interface ItemUrgencia {
  tipo: TipoUrgencia
  materia?: Materia
  rotulo: string
  faltam: number // minutos
  /** Mínimo, ideal e máximo da frente na semana. */
  faixa?: FaixaMinutos
  /** Para qual meta é a falta (mínimo, ideal ou máximo). */
  alvo?: QualMeta
}

/** Os três tempos de uma frente (matéria inteira, núcleo ou cauda) e o quanto já foi feito na semana. */
export interface FaixaMinutos {
  minimo: number
  ideal: number
  maximo: number
  feito: number
}

export type QualMeta = 'minimo' | 'ideal' | 'maximo'

/** O próximo alvo da frente: o mínimo até chegar nele, depois o ideal, depois o máximo. */
export function metaEmDestaque(feito: number, f: { minimo: number; ideal: number }): QualMeta {
  if (feito < f.minimo) return 'minimo'
  if (feito < f.ideal) return 'ideal'
  return 'maximo'
}

/** Faixa da matéria inteira ou de uma parte dela (núcleo, cauda). Sem cauda, núcleo é a matéria toda. */
export function faixaDaParte(l: LinhaGiro, parte?: 'nucleo' | 'cauda'): FaixaMinutos {
  const m = l.metas
  if (!l.materia.temCauda || !parte) return { minimo: m.minimo, ideal: m.ideal, maximo: m.maximo, feito: l.minutos }
  if (parte === 'cauda') return { minimo: m.caudaMin, ideal: m.caudaIdeal, maximo: m.caudaMax, feito: l.marcacao.cauda }
  return { minimo: m.nucleoMin, ideal: m.nucleoIdeal, maximo: m.nucleoMax, feito: l.marcacao.nucleo }
}

/** Em que faixa a semana está: a primeira meta (mín → ideal → máx) que alguma frente ainda não bateu. */
export type FaseDoGiro = QualMeta | 'descanso'

const METAS: QualMeta[] = ['minimo', 'ideal', 'maximo']

export const ROTULO_META: Record<QualMeta, string> = { minimo: 'mínimo', ideal: 'ideal', maximo: 'máximo' }

/**
 * Faixa da semana. Enquanto alguma frente (matéria do giro, caderno de erros, revisão)
 * não bateu o mínimo, a fase é 'minimo'; batidos todos os mínimos, 'ideal'; batidos
 * todos os ideais, 'maximo'; tudo no máximo, 'descanso'. A revisão só conta quando há
 * o que revisar, e uma frente com meta zero não segura a fase.
 */
export function faseDoGiro(estado: EstadoApp, linhas = linhasDoGiro(estado), resumo = resumoDoGiro(estado, linhas)): FaseDoGiro {
  if (!linhas.length) return 'minimo'
  const frentes: { feito: number; faixa: FaixaMeta }[] = linhas.map((l) => ({ feito: l.minutos, faixa: l.metas }))
  frentes.push({ feito: resumo.errosMin, faixa: resumo.errosFaixa })
  if (temRevisaoPendente(estado)) frentes.push({ feito: resumo.revisaoMin, faixa: resumo.revisaoFaixa })
  for (const q of METAS) if (frentes.some((x) => x.feito < x.faixa[q])) return q
  return 'descanso'
}

/**
 * Matérias da mais difícil para a mais fácil: primeiro as pesadas (Dificuldade e Lei
 * seca), depois as fáceis; dentro de cada grupo, a de menor acerto primeiro (sem
 * questões fica no meio); empate segue a ordem do giro.
 */
export function ordemPorDificuldade(estado: EstadoApp, linhas: LinhaGiro[]): LinhaGiro[] {
  const acerto = (l: LinhaGiro) => {
    const { resolvidas, acertos } = acertoDaMateria(l.materia, estado.log, estado.historicoBase)
    return resolvidas ? acertos / resolvidas : 0.5
  }
  return linhas
    .map((l, i) => ({ l, i, leve: ehLeve(l.nivel) ? 1 : 0, a: acerto(l) }))
    .sort((x, y) => x.leve - y.leve || x.a - y.a || x.i - y.i)
    .map((x) => x.l)
}

/** Uma matéria, um extra (erros ou revisão), outra matéria, outro extra… */
export function intercalarExtras<T>(base: T[], extras: T[]): T[] {
  const itens: T[] = []
  const resto = [...base]
  if (resto.length) itens.push(resto.shift()!)
  for (const x of extras) {
    itens.push(x)
    if (resto.length) itens.push(resto.shift()!)
  }
  itens.push(...resto)
  return itens
}

/**
 * "🎯 Maiores pendências do giro" do Diário: o que falta para a meta `alvo` de cada frente
 * (núcleo e cauda de cada matéria, caderno de erros e revisão da semana).
 * No mínimo, da maior falta para a menor (escolha pela energia do momento).
 * Batidos os mínimos (alvo ideal ou máximo), as matérias mais difíceis primeiro,
 * alternando com caderno de erros e revisão.
 */
export function oQueFazerAgora(
  estado: EstadoApp,
  linhas = linhasDoGiro(estado),
  resumo = resumoDoGiro(estado, linhas),
  alvo: QualMeta = 'minimo',
): ItemUrgencia[] {
  const ordem = alvo === 'minimo' ? linhas : ordemPorDificuldade(estado, linhas)
  const materias: ItemUrgencia[] = []
  for (const l of ordem) {
    if (alvo === 'minimo' ? concluida(l.status) : l.minutos >= l.metas[alvo]) continue
    if (l.materia.temCauda) {
      const fn = faixaDaParte(l, 'nucleo')
      const fc = faixaDaParte(l, 'cauda')
      materias.push({ tipo: 'nucleo', materia: l.materia, rotulo: `${l.materia.nome} — raiz`, faltam: Math.max(0, fn[alvo] - fn.feito), faixa: fn, alvo })
      materias.push({ tipo: 'cauda', materia: l.materia, rotulo: `${l.materia.nome} — ramos`, faltam: Math.max(0, fc[alvo] - fc.feito), faixa: fc, alvo })
    } else {
      const f = faixaDaParte(l)
      materias.push({ tipo: 'questoes', materia: l.materia, rotulo: `${l.materia.nome} — questões`, faltam: Math.max(0, f[alvo] - f.feito), faixa: f, alvo })
    }
  }
  const extras: ItemUrgencia[] = [
    { tipo: 'erros', rotulo: 'Caderno de erros', faltam: Math.max(0, resumo.errosFaixa[alvo] - resumo.errosMin), faixa: { ...resumo.errosFaixa, feito: resumo.errosMin }, alvo },
  ]
  if (alvo === 'minimo' || temRevisaoPendente(estado))
    extras.push({ tipo: 'revisao', rotulo: 'Revisão', faltam: Math.max(0, resumo.revisaoFaixa[alvo] - resumo.revisaoMin), faixa: { ...resumo.revisaoFaixa, feito: resumo.revisaoMin }, alvo })
  if (alvo !== 'minimo') {
    const com = (x: ItemUrgencia) => x.faltam > 0
    return intercalarExtras(materias.filter(com), extras.filter(com))
  }
  // Ordem estável: maior falta primeiro; empate fica na ordem do ciclo.
  return [...materias, ...extras]
    .map((x, i) => [x, i] as const)
    .filter(([x]) => x.faltam > 0)
    .sort((a, b) => b[0].faltam - a[0].faltam || a[1] - b[1])
    .map(([x]) => x)
}

export interface PlanoMateria {
  materia: Materia
  minutos: number
  nucleo: number
  cauda: number
}

/** Regras do balanceamento do dia (decididas com o Danillo em 21/12/2026). */
export const MAX_MATERIAS_POR_DIA = 5
export const MAX_PASSADA_MIN = 60
export const MIN_PASSADA_MIN = 15

export interface PlanoDoDia {
  horas: number
  minutosTotais: number
  erros: number // min
  revisao: number // min
  ineditas: number // min
  materias: PlanoMateria[]
  sobra: number // inéditas sem matéria para receber (giro todo no máximo)
  topicos: TopicoRevisao[]
  /** Faixa da semana que o plano persegue (ver faseDoGiro). */
  fase: FaseDoGiro
}

/** Horas do dia da semana no Formulário inicial (segunda = 0). */
export function horasDoDia(p: Parametros, iso: string): number {
  const [a, m, d] = iso.split('-').map(Number)
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay() // 0 = domingo
  return p.horasSemana[(dow + 6) % 7] ?? 0
}

/** Horas de um dia: a rotina da semana, ou o que foi ajustado hoje (tipo de dia ou horas só de hoje). Fonte única. */
export function horasDoDiaReal(e: Pick<EstadoApp, 'parametros' | 'horasHoje'>, iso: string, hoje: string): number {
  return iso === hoje && e.horasHoje?.data === hoje ? e.horasHoje.horas : horasDoDia(e.parametros, iso)
}

/** Horas de um dia comum da rotina (média dos dias com horas), usada quando hoje não tem horas. */
export function horasDeDiaComum(p: Pick<Parametros, 'horasSemana'>): number {
  const dias = p.horasSemana.filter((h) => h > 0)
  return dias.length ? dias.reduce((a, b) => a + b, 0) / dias.length : 0
}

/**
 * "Programe seu dia" do Diário: caderno de erros e revisão levam a % do tempo do
 * dia; o resto vai para inéditas.
 * - Fase mínimo (alguma frente abaixo do mínimo): inéditas na ordem do ciclo entre as
 *   matérias ainda não concluídas, primeiro até o mínimo, depois o ideal, depois o máximo.
 * - Fase ideal/máximo (todos os mínimos batidos): caderno de erros e revisão só entram
 *   até a meta da fase; inéditas vão primeiro para as matérias mais difíceis, até a meta
 *   da fase e depois até o máximo. A fila alterna essas matérias com erros e revisão.
 * - Descanso (tudo no máximo): nada a sugerir.
 * `feitoHoje` (erros e revisão já registrados hoje) mantém o tamanho do dia: a falta da
 * semana é contada desde o começo do dia, e a fila desconta o que já foi feito.
 */
export function planoDoDia(
  estado: EstadoApp,
  horas: number,
  linhas = linhasDoGiro(estado),
  ineditasFeitasHoje = 0,
  feitoHoje: { erros: number; revisao: number; porMateria?: Record<string, number> } = { erros: 0, revisao: 0 },
  hojeDia = hojeISO(),
  /** Pontos de nota por hora de cada matéria (ver dominioMateria.ts). Com isto, ela decide quem entra e a ordem do dia. */
  pontosPorHora?: Map<string, number>,
): PlanoDoDia {
  const p = estado.parametros
  const h = Math.max(0, horas)
  const total = h * 60
  const resumo = resumoDoGiro(estado, linhas)
  const fase = faseDoGiro(estado, linhas, resumo)
  // Reta final: erros e revisão levam mais do dia e não esperam as metas da semana.
  const reta = retaFinalDe(estado, hojeDia)
  let erros = Math.max(0, arred(total * (reta ? reta.pctErros : p.pctErros)))
  let revisao = Math.max(0, arred(total * (reta ? reta.pctRevisao : p.pctRevisao)))
  if (reta) {
    if (!temRevisaoPendente(estado)) revisao = 0
  } else if (fase === 'descanso') {
    erros = 0
    revisao = 0
  } else if (fase !== 'minimo') {
    const faltaErros = resumo.errosFaixa[fase] - (resumo.errosMin - feitoHoje.erros)
    erros = Math.min(erros, Math.max(0, faltaErros))
    const faltaRevisao = temRevisaoPendente(estado) ? resumo.revisaoFaixa[fase] - (resumo.revisaoMin - feitoHoje.revisao) : 0
    revisao = Math.min(revisao, Math.max(0, faltaRevisao))
  }
  // Para a fila do dia: o que já foi de inéditas hoje sai do tempo que ainda falta distribuir.
  const ineditas = Math.max(0, total - erros - revisao - Math.max(0, ineditasFeitasHoje))

  const alvos: QualMeta[] = fase === 'descanso' ? [] : METAS.slice(METAS.indexOf(fase))
  const hoje = feitoHoje.porMateria ?? {}
  const jaHoje = new Set(Object.keys(hoje).filter((id) => hoje[id] > 0))
  const meta0 = alvos[0] ?? 'minimo'
  // Matéria com ramos que já teve registro hoje: se a raiz passou do tempo (ou a conta do total já bateu a meta)
  // mas os ramos ainda não chegaram à meta da fase, ela continua no dia até fechar os ramos.
  const faltaRamos = (l: LinhaGiro): number => {
    if (!l.materia.temCauda || !jaHoje.has(l.materia.id) || fase === 'descanso') return 0
    const alvoCauda = meta0 === 'minimo' ? l.metas.caudaMin : meta0 === 'ideal' ? l.metas.caudaIdeal : l.metas.caudaMax
    const alvoRaiz = meta0 === 'minimo' ? l.metas.nucleoMin : meta0 === 'ideal' ? l.metas.nucleoIdeal : l.metas.nucleoMax
    if (l.marcacao.nucleo < alvoRaiz) return 0 // a raiz ainda não chegou na meta: a divisão normal já cuida dos dois
    return Math.max(0, alvoCauda - l.marcacao.cauda)
  }
  const abertas =
    fase === 'minimo'
      ? linhas.filter((l) => !concluida(l.status) || faltaRamos(l) > 0)
      : ordemPorDificuldade(estado, linhas.filter((l) => l.minutos < l.metas.maximo || faltaRamos(l) > 0))
  // Balanceamento do dia: até 5 matérias diferentes (as que já tiveram registro hoje contam
  // e não voltam a aparecer), uma passada por matéria de até 60 min, as mais longe da meta
  // da fase primeiro e depois alternando fáceis e difíceis. O que passar de 60 min fica
  // para os próximos dias. Passada mínima de 15 min.
  const vagas = Math.max(0, MAX_MATERIAS_POR_DIA - jaHoje.size)
  // Quem já teve registro hoje segue na lista só até fechar a passada de hoje (a meta da fase);
  // as vagas que sobram vão para as matérias mais longe da meta.
  const continuam = abertas.filter((l) => jaHoje.has(l.materia.id) && (l.metas[meta0] > l.minutos || faltaRamos(l) > 0) && hoje[l.materia.id] < MAX_PASSADA_MIN)
  const pesos = reta ? pesosDasMaterias(estado, hojeDia) : null
  const novas = abertas
    .filter((l) => !jaHoje.has(l.materia.id))
    .map((l, i) => ({ l, i, longe: Math.max(0, l.metas[meta0] - l.minutos), peso: pesos?.get(l.materia.id) }))
    // Na reta final: primeiro as matérias de blocos abaixo da nota mínima (eliminatório), depois o maior
    // ganho de nota por hora (conteúdo novo entra se esse retorno compensar); Zona de pontos só desempata.
    // Fora da reta final: o maior ganho por hora, e sem ele a mais longe da meta.
    .sort(
      (a, b) =>
        Number(!!reta?.emRisco[b.l.materia.id]) - Number(!!reta?.emRisco[a.l.materia.id]) ||
        // Com os pontos por hora, o maior ganho de nota por tempo vem antes; sem eles, a mais longe da meta.
        (pontosPorHora ? (pontosPorHora.get(b.l.materia.id) ?? 0) - (pontosPorHora.get(a.l.materia.id) ?? 0) : 0) ||
        Number(!!b.peso?.dinheiro) - Number(!!a.peso?.dinheiro) ||
        (b.peso?.parte ?? 0) - (a.peso?.parte ?? 0) ||
        b.longe - a.longe ||
        a.i - b.i,
    )
    .slice(0, vagas)
    .map((x) => x.l)
  const escolhidas = [...continuam, ...novas]
  const nivelDe = new Map(escolhidas.map((l) => [l.materia.id, l.nivel]))
  // Com os pontos por hora, quem tem mais ganho vem primeiro dentro de cada nível (fácil e difícil);
  // depois o dia alterna fáceis e difíceis, como na regra de 21/12.
  const porGanho = pontosPorHora
    ? escolhidas
        .map((l, i) => ({ id: l.materia.id, i, p: pontosPorHora.get(l.materia.id) ?? 0 }))
        .sort((a, b) => b.p - a.p || a.i - b.i)
        .map((x) => x.id)
    : escolhidas.map((l) => l.materia.id)
  const ordemDoDia = intercalarPorNivel(porGanho, (id) => ehLeve(nivelDe.get(id)!))
  const ordenadas = ordemDoDia.map((id) => escolhidas.find((l) => l.materia.id === id)!)
  const dado = new Map<string, number>()
  let resta = fase === 'descanso' ? 0 : ineditas
  alvos.forEach((q, k) => {
    for (const l of ordenadas) {
      if (resta <= 0) break
      const id = l.materia.id
      const continua = jaHoje.has(id)
      if (continua && k > 0) continue // passada de hoje dela já fechou na meta da fase
      const ja = dado.get(id) ?? 0
      const fr = continua ? faltaRamos(l) : 0
      const espaco = Math.min(MAX_PASSADA_MIN - (hoje[id] ?? 0) - ja, Math.max(l.metas.maximo - l.minutos, fr) - ja)
      let quer = Math.min(Math.max(0, l.metas[q] - l.minutos, fr) - ja, espaco)
      quer = Math.max(0, quer)
      // Passada de menos de 15 min não vale: vai até 15 (a meta já foi, segue rumo ao máximo).
      if (!continua && quer > 0 && ja === 0 && quer < MIN_PASSADA_MIN) quer = Math.min(MIN_PASSADA_MIN, espaco)
      const v = Math.min(quer, resta)
      if (v <= 0) continue
      if (!continua && ja === 0 && v < MIN_PASSADA_MIN && v < espaco) continue // sobrou pouco tempo no dia
      dado.set(id, ja + v)
      resta -= v
    }
  })

  const materias: PlanoMateria[] = ordenadas
    .filter((l) => (dado.get(l.materia.id) ?? 0) > 0)
    .map((l) => {
      const minutos = dado.get(l.materia.id)!
      // A divisão vale para o total da matéria no giro (o já registrado + o de hoje):
      // o que já foi feito de núcleo sai da parte de núcleo, e o resto vai para a cauda.
      // Aula/áudio fica fora dessa conta: só questões entram na divisão.
      const alvoNucleo = arred((l.marcacao.nucleo + l.marcacao.cauda + minutos) * p.pctNucleo)
      let nucleo = l.materia.temCauda ? Math.min(minutos, Math.max(0, alvoNucleo - l.marcacao.nucleo)) : minutos
      // Ramos ainda abaixo da meta depois de uma raiz longa: o tempo que falta dos ramos sai da parte da raiz.
      const fr = faltaRamos(l)
      if (fr > 0) nucleo = Math.min(nucleo, Math.max(0, minutos - fr))
      return {
        materia: l.materia,
        minutos,
        nucleo,
        cauda: minutos - nucleo,
      }
    })

  const sessoes = revisao > 0 ? Math.max(1, Math.floor(revisao / Math.max(1, p.minPorRevisao))) : 0
  return {
    horas: h,
    minutosTotais: total,
    erros,
    revisao,
    ineditas,
    materias,
    sobra: fase === 'descanso' ? ineditas : Math.max(0, resta),
    topicos: estado.revisao.filter((t) => t.status !== 'Compreendido').slice(0, sessoes),
    fase,
  }
}

export function fecharGiro(estado: EstadoApp, hoje: string): EstadoApp {
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const fechado: GiroFechado = {
    numero: resumo.numero,
    inicio: resumo.inicio,
    fechamento: hoje,
    totalMaterias: resumo.totalMaterias,
    concluidas: resumo.concluidas,
    minutos: resumo.minutos,
    metaMinutos: resumo.meta,
    errosMin: resumo.errosMin,
    revisaoMin: resumo.revisaoMin,
  }
  const novo: GiroAtual = {
    numero: resumo.numero + 1,
    inicio: hoje,
    // Como no Diário da planilha: a cada giro novo a ordem é refeita intercalando
    // fáceis e difíceis (o nível pode ter mudado com o acerto do giro que fechou).
    ordem: estado.parametros.intercalarNoGiro === false ? estado.giro.ordem : ordemIntercalada(estado),
    marcacoes: {},
    errosMin: 0,
  }
  return { ...estado, giro: novo, historico: [...estado.historico, fechado] }
}

/** Grava os minutos de núcleo, cauda, revisão ou aula/áudio de uma matéria (de 5 em 5, nunca negativo). */
export function definirMinutos(estado: EstadoApp, materiaId: string, campo: keyof MarcacaoMateria, minutos: number): EstadoApp {
  const atual = estado.giro.marcacoes[materiaId] ?? marcacaoVazia()
  const marc = { ...marcacaoVazia(), ...atual, [campo]: Math.max(0, Math.round(minutos)) }
  return { ...estado, giro: { ...estado.giro, marcacoes: { ...estado.giro.marcacoes, [materiaId]: marc } } }
}

export function somarMinutos(estado: EstadoApp, materiaId: string, campo: keyof MarcacaoMateria, delta: number): EstadoApp {
  const atual = estado.giro.marcacoes[materiaId]?.[campo] ?? 0
  return definirMinutos(estado, materiaId, campo, atual + delta)
}

export function definirErros(estado: EstadoApp, minutos: number): EstadoApp {
  return { ...estado, giro: { ...estado.giro, errosMin: Math.max(0, Math.round(minutos)) } }
}

/** Grava a ordem arrastada; matérias fora da lista (fora do giro) vão para o fim, como estavam. */
export function definirOrdem(estado: EstadoApp, ids: string[]): EstadoApp {
  const resto = estado.giro.ordem.filter((id) => !ids.includes(id))
  return { ...estado, giro: { ...estado.giro, ordem: [...ids, ...resto] } }
}

export function moverNaOrdem(estado: EstadoApp, materiaId: string, delta: -1 | 1): EstadoApp {
  const ordem = [...estado.giro.ordem]
  const i = ordem.indexOf(materiaId)
  const j = i + delta
  if (i < 0 || j < 0 || j >= ordem.length) return estado
  ;[ordem[i], ordem[j]] = [ordem[j], ordem[i]]
  return { ...estado, giro: { ...estado.giro, ordem } }
}

/** Fácil (Facilidade) ou pesada (Dificuldade e Lei seca), para intercalar. */
export const ehLeve = (n: NivelMateria) => n === 'Facilidade'

/**
 * Intercala leves e pesadas para não cair em duas ou três pesadas seguidas,
 * como a coluna "Ordem" do Diário ("Dificuldade alternando com facilidade").
 * O grupo menor é espalhado por igual entre o maior; dentro de cada grupo a
 * ordem anterior é mantida (o que você ajustou à mão continua valendo).
 * Com mais pesadas, a lista começa e termina numa leve (como na planilha:
 * F D D F D D … F), assim a volta do ciclo também não junta pesadas.
 */
export function intercalarPorNivel(ids: string[], leve: (id: string) => boolean): string[] {
  const leves = ids.filter(leve)
  const pesadas = ids.filter((id) => !leve(id))
  const n = ids.length
  if (!leves.length || !pesadas.length) return [...ids]
  const posicoes = new Set<number>()
  let menor: string[]
  let maior: string[]
  if (leves.length === pesadas.length) {
    menor = leves
    maior = pesadas
    for (let i = 0; i < menor.length; i++) posicoes.add(i * 2)
  } else if (leves.length < pesadas.length) {
    // Leves nas pontas e espalhadas entre as pesadas.
    menor = leves
    maior = pesadas
    const m = leves.length
    if (m === 1) posicoes.add(0)
    else for (let i = 0; i < m; i++) posicoes.add(Math.round((i * (n - 1)) / (m - 1)))
  } else {
    // Poucas pesadas: uma a cada tantas leves, com espaço igual também na volta.
    menor = pesadas
    maior = leves
    const m = pesadas.length
    for (let i = 0; i < m; i++) posicoes.add(Math.floor((i * n) / m))
  }
  const out: string[] = []
  let a = 0
  let b = 0
  for (let k = 0; k < n; k++) out.push(posicoes.has(k) ? menor[a++] : maior[b++])
  return out
}

/** A ordem do ciclo refeita intercalando fáceis e difíceis pelo nível em uso. */
export function ordemIntercalada(estado: EstadoApp): string[] {
  const porId = new Map(estado.materias.map((m) => [m.id, m]))
  const pesos = pesosDoGiro(estado)
  const noGiro = estado.giro.ordem.filter((id) => porId.get(id)?.entraNoGiro)
  const fora = estado.giro.ordem.filter((id) => !porId.get(id)?.entraNoGiro)
  const nivel = (id: string) => pesos.get(id)?.nivel ?? nivelDaMateria(porId.get(id)!, estado.log, estado.historicoBase)
  return [...intercalarPorNivel(noGiro, (id) => ehLeve(nivel(id))), ...fora]
}

/** Botão "Intercalar fáceis e difíceis" do Giro. */
export function intercalarOrdem(estado: EstadoApp): EstadoApp {
  return { ...estado, giro: { ...estado.giro, ordem: ordemIntercalada(estado) } }
}

/** "1 giro = 1 semana — 15h (900 min totais) — …" do Formulário inicial. */
export function ritmoEstimado(estado: EstadoApp): string {
  const t = tempoDoGiro(estado.parametros)
  const n = estado.materias.filter((m) => m.entraNoGiro).length
  const horas = String(Math.round((t.total / 60) * 10) / 10).replace('.', ',')
  return `1 ciclo = 1 semana · ${horas}h (${t.total} min): ${t.ineditas} min de inéditas entre ${n} matérias, ${t.revisao} min de revisão e ${t.erros} min de caderno de erros`
}
