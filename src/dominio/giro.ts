import type { BaseHistorica, EstadoApp, GiroAtual, GiroFechado, MarcacaoMateria, Materia, NivelMateria, Parametros, TopicoRevisao } from './tipos'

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

/** Matéria a revisar: a que está N posições antes no ciclo (com volta). */
export function materiaDaRevisao(ordem: string[], indice: number, espacamento: number): string | undefined {
  const n = ordem.length
  if (n === 0) return undefined
  return ordem[(((indice - espacamento) % n) + n) % n]
}

export const marcacaoVazia = (): MarcacaoMateria => ({ nucleo: 0, cauda: 0, revisao: 0 })

export interface LinhaGiro {
  materia: Materia
  nivel: NivelMateria
  metas: Metas
  marcacao: MarcacaoMateria
  minutos: number // núcleo + cauda
  status: StatusMateria
  revisarMateria: Materia | undefined
  /** A matéria tem tópicos na fila de revisão (só então conta minutos de revisão). */
  naFilaDeRevisao: boolean
}

export function linhasDoGiro(estado: EstadoApp): LinhaGiro[] {
  const { giro, materias, parametros: p } = estado
  const porId = new Map(materias.map((m) => [m.id, m]))
  const ordem = giro.ordem.filter((id) => porId.get(id)?.entraNoGiro)
  const pesos = pesosDoGiro(estado)
  const metas = metasDoGiro(estado, pesos)
  const naFila = new Set(estado.revisao.filter((t) => t.status !== 'Compreendido').map((t) => t.materia))
  return ordem.map((id, i) => {
    const materia = porId.get(id)!
    const m = metas.get(id)!
    const salvo = giro.marcacoes[id]
    const marcacao: MarcacaoMateria = {
      nucleo: salvo?.nucleo ?? 0,
      cauda: materia.temCauda ? (salvo?.cauda ?? 0) : 0,
      revisao: salvo?.revisao ?? 0,
    }
    const minutos = marcacao.nucleo + marcacao.cauda
    const revisarId = materiaDaRevisao(ordem, i, p.espacamentoRevisao)
    return {
      materia,
      nivel: pesos.get(id)!.nivel,
      metas: m,
      marcacao,
      minutos,
      status: statusDaMateria(minutos, m),
      revisarMateria: revisarId ? porId.get(revisarId) : undefined,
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
  errosMeta: number
  revisaoMin: number
  revisaoMeta: number
  podeFechar: boolean
}

export function resumoDoGiro(estado: EstadoApp, linhas = linhasDoGiro(estado)): ResumoGiro {
  const concluidas = linhas.filter((l) => concluida(l.status)).length
  const tempo = tempoDoGiro(estado.parametros)
  return {
    numero: estado.giro.numero,
    inicio: estado.giro.inicio,
    totalMaterias: linhas.length,
    concluidas,
    proxima: linhas.find((l) => !concluida(l.status))?.materia,
    minutos: linhas.reduce((s, l) => s + l.minutos, 0),
    meta: linhas.reduce((s, l) => s + l.metas.ideal, 0),
    errosMin: estado.giro.errosMin ?? 0,
    errosMeta: tempo.erros,
    revisaoMin: linhas.reduce((s, l) => s + l.marcacao.revisao, 0),
    revisaoMeta: tempo.revisao,
    podeFechar: linhas.length > 0 && concluidas === linhas.length,
  }
}

export type TipoUrgencia = 'nucleo' | 'cauda' | 'questoes' | 'erros' | 'revisao'
export interface ItemUrgencia {
  tipo: TipoUrgencia
  materia?: Materia
  rotulo: string
  faltam: number // minutos
  /** Mínimo, ideal e máximo da frente na semana (só nas frentes de matéria). */
  faixa?: FaixaMinutos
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

/**
 * "🎯 O que fazer agora" do Diário: o que falta para o mínimo de cada frente
 * (núcleo e cauda de cada matéria, caderno de erros e revisão da semana),
 * da maior falta para a menor. Sem ordem fixa: escolha pela energia do momento.
 */
export function oQueFazerAgora(estado: EstadoApp, linhas = linhasDoGiro(estado), resumo = resumoDoGiro(estado, linhas)): ItemUrgencia[] {
  const itens: ItemUrgencia[] = []
  for (const l of linhas) {
    if (concluida(l.status)) continue
    if (l.materia.temCauda) {
      itens.push({ tipo: 'nucleo', materia: l.materia, rotulo: `${l.materia.nome} — núcleo`, faltam: Math.max(0, l.metas.nucleoMin - l.marcacao.nucleo), faixa: faixaDaParte(l, 'nucleo') })
      itens.push({ tipo: 'cauda', materia: l.materia, rotulo: `${l.materia.nome} — cauda`, faltam: Math.max(0, l.metas.caudaMin - l.marcacao.cauda), faixa: faixaDaParte(l, 'cauda') })
    } else {
      itens.push({ tipo: 'questoes', materia: l.materia, rotulo: `${l.materia.nome} — questões`, faltam: Math.max(0, l.metas.minimo - l.minutos), faixa: faixaDaParte(l) })
    }
  }
  itens.push({ tipo: 'erros', rotulo: 'Caderno de erros', faltam: Math.max(0, resumo.errosMeta - resumo.errosMin) })
  itens.push({ tipo: 'revisao', rotulo: 'Revisão', faltam: Math.max(0, resumo.revisaoMeta - resumo.revisaoMin) })
  // Ordem estável: maior falta primeiro; empate fica na ordem do ciclo.
  return itens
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
  questoes: number // estimativa: minutos ÷ tempo por inédita
}

export interface PlanoDoDia {
  horas: number
  minutosTotais: number
  erros: number // min
  questoesErros: number
  revisao: number // min
  ineditas: number // min
  materias: PlanoMateria[]
  sobra: number // inéditas sem matéria para receber (giro todo no máximo)
  topicos: TopicoRevisao[]
}

/** Horas do dia da semana no Formulário inicial (segunda = 0). */
export function horasDoDia(p: Parametros, iso: string): number {
  const [a, m, d] = iso.split('-').map(Number)
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay() // 0 = domingo
  return p.horasSemana[(dow + 6) % 7] ?? 0
}

/**
 * "Programe seu dia" do Diário: caderno de erros e revisão levam a % do tempo do
 * dia; o resto vai para inéditas, distribuídas na ordem do ciclo entre as matérias
 * ainda não concluídas: primeiro até o mínimo, depois até o ideal, depois até o máximo.
 */
export function planoDoDia(estado: EstadoApp, horas: number, linhas = linhasDoGiro(estado), ineditasFeitasHoje = 0): PlanoDoDia {
  const p = estado.parametros
  const h = Math.max(0, horas)
  const total = h * 60
  const erros = Math.max(0, arred(total * p.pctErros))
  const revisao = Math.max(0, arred(total * p.pctRevisao))
  // Para a fila do dia: o que já foi de inéditas hoje sai do tempo que ainda falta distribuir.
  const ineditas = Math.max(0, total - erros - revisao - Math.max(0, ineditasFeitasHoje))

  const abertas = linhas.filter((l) => !concluida(l.status))
  const dado = new Map<string, number>()
  let resta = ineditas
  const passo = (alvo: (l: LinhaGiro) => number) => {
    for (const l of abertas) {
      if (resta <= 0) return
      const ja = dado.get(l.materia.id) ?? 0
      const falta = Math.max(0, alvo(l) - l.minutos - ja)
      const v = Math.min(falta, resta)
      if (v > 0) {
        dado.set(l.materia.id, ja + v)
        resta -= v
      }
    }
  }
  passo((l) => l.metas.minimo)
  passo((l) => l.metas.ideal)
  passo((l) => l.metas.maximo)

  const materias: PlanoMateria[] = abertas
    .filter((l) => (dado.get(l.materia.id) ?? 0) > 0)
    .map((l) => {
      const minutos = dado.get(l.materia.id)!
      const nucleo = l.materia.temCauda ? Math.min(minutos, arred(minutos * p.pctNucleo)) : minutos
      return {
        materia: l.materia,
        minutos,
        nucleo,
        cauda: minutos - nucleo,
        questoes: Math.max(1, Math.round(minutos / p.minPorInedita)),
      }
    })

  const sessoes = revisao > 0 ? Math.max(1, Math.floor(revisao / Math.max(1, p.minPorRevisao))) : 0
  return {
    horas: h,
    minutosTotais: total,
    erros,
    questoesErros: p.minPorErro > 0 ? Math.round(erros / p.minPorErro) : 0,
    revisao,
    ineditas,
    materias,
    sobra: Math.max(0, resta),
    topicos: estado.revisao.filter((t) => t.status !== 'Compreendido').slice(0, sessoes),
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

/** Grava os minutos de núcleo, cauda ou revisão de uma matéria (de 5 em 5, nunca negativo). */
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
  return `1 giro = 1 semana · ${horas}h (${t.total} min): ${t.ineditas} min de inéditas entre ${n} matérias, ${t.revisao} min de revisão e ${t.erros} min de caderno de erros`
}
