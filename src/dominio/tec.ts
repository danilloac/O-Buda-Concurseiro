import { idDoNome, materiaNova } from './config'
import { materiaPeloNome } from './edital'
import { descontarManuais, somarNaBase } from './tecPlanilha'
import { idDoCaderno } from './marcos'
import { acharTag, adicionarTag, aplicarCadernoDaTag, tagsDe, type LinhaCadernoTag } from './causasErros'
import type { ErrosTec, EstadoApp, LogQuestao, Materia, ParteCaderno } from './tipos'

/**
 * O que a leitura do Tec manda para o app (mesmos números que ela grava na planilha).
 * - questoes: o que foi feito desde a última leitura, como no Logs Questões.
 * - erros: fotografia do caderno de erros e dos recorrentes, como na aba Erros Tec.
 *   Pode vir em partes: a primeira com substituir: true, as seguintes com false.
 */
export interface LeituraTec {
  lote: string // identifica a leitura; repetir o mesmo lote não duplica nada
  leitura: string // AAAA-MM-DD
  questoes?: ([string, string, number, number] | { data?: string; materia: string; topico: string; resolvidas: number; acertos: number })[]
  /**
   * Totais de cada caderno de questões (raiz ou ramos): alimentam as etapas e os marcos.
   * `resolvidas` e `acertos` são do caderno inteiro (não o que mudou). A parte vem do próprio envio
   * ou, sem ela, do número do caderno cadastrado no link da matéria.
   */
  cadernos?: CadernoTec[]
  erros?: { linhas: [string, string, number, number, number, number][]; substituir?: boolean }
  /**
   * Cadernos de erros por tag (Teoria, Esqueci, Interpretação, Desatenção, Decoreba, ou tags novas): dizem em que tópico
   * e por que ele errou. Cada item é a leitura de UM caderno de tag, com as linhas
   * [matéria, tópico, questões no caderno, refeitas acertos, refeitas erros] (como as de `erros`).
   * Só grava a causa: não soma questões no Log nem muda o acerto. Ler de novo troca a leitura anterior da tag.
   * `tag` é o nome ou o id da tag; nome que o app não conhece cria uma tag nova (intervenção: diagnóstico).
   * Em partes: a primeira com substituir: true (o padrão), as seguintes com false.
   */
  causas?: { tag: string; linhas: [string, string, number, number, number][]; substituir?: boolean }[]
}

export interface CadernoTec {
  id: string | number // número do caderno no Tec
  materia: string
  parte?: ParteCaderno
  total: number // questões do caderno
  resolvidas: number // já resolvidas no caderno
  acertos: number
  erros?: number
}

export interface ResumoImportacao {
  ok: boolean
  repetido?: boolean
  erro?: string
  questoes: number
  resolvidas: number
  acertos: number
  /** Questões que a leitura trouxe mas você já tinha lançado à mão: não entraram de novo. */
  descontadas?: number
  topicosErros: number
  materiasNovas: string[]
  /** Cadernos atualizados e os que ficaram sem saber se são raiz ou ramos (cadastre o link na tela Matérias). */
  cadernos?: number
  cadernosSemParte?: { id: string; materia: string }[]
  /** Cadernos de tag lidos (a causa dos erros) e as tags novas que a leitura criou. */
  causasTags?: { tag: string; topicos: number; erros: number }[]
  tagsNovas?: string[]
}

const DATA = /^\d{4}-\d{2}-\d{2}$/
const inteiro = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null)

/** Confere o formato antes de mexer no estado. Devolve a mensagem do primeiro problema. */
export function validarLeituraTec(d: unknown): string | null {
  if (!d || typeof d !== 'object') return 'Envie um objeto com lote e leitura.'
  const x = d as Partial<LeituraTec>
  if (!x.lote || typeof x.lote !== 'string') return 'Falta o lote (um texto que identifica a leitura).'
  if (!x.leitura || !DATA.test(x.leitura)) return 'A leitura precisa ser uma data AAAA-MM-DD.'
  for (const [i, q] of (x.questoes ?? []).entries()) {
    const [materia, topico, resolvidas, acertos] = Array.isArray(q) ? q : [q.materia, q.topico, q.resolvidas, q.acertos]
    if (!materia || typeof materia !== 'string' || typeof topico !== 'string') return `Questão ${i + 1}: falta matéria ou tópico.`
    const r = inteiro(resolvidas)
    const a = inteiro(acertos)
    if (r === null || a === null || r === 0 || a > r) return `Questão ${i + 1}: resolvidas e acertos inválidos.`
    if (!Array.isArray(q) && q.data && !DATA.test(q.data)) return `Questão ${i + 1}: data inválida.`
  }
  for (const [i, c] of (x.cadernos ?? []).entries()) {
    if (!c || typeof c.materia !== 'string' || !c.materia || (typeof c.id !== 'string' && typeof c.id !== 'number'))
      return `Caderno ${i + 1}: falta o id ou a matéria.`
    const [t, r, a] = [inteiro(c.total), inteiro(c.resolvidas), inteiro(c.acertos)]
    if (t === null || t === 0 || r === null || a === null || a > r || r > t) return `Caderno ${i + 1}: total, resolvidas e acertos inválidos.`
    if (c.parte && c.parte !== 'nucleo' && c.parte !== 'cauda') return `Caderno ${i + 1}: parte deve ser nucleo ou cauda.`
  }
  for (const [i, l] of (x.erros?.linhas ?? []).entries()) {
    if (!Array.isArray(l) || l.length < 6 || typeof l[0] !== 'string' || typeof l[1] !== 'string' || l.slice(2, 6).some((v) => inteiro(v) === null))
      return `Linha ${i + 1} dos erros: use [matéria, tópico, no caderno, refeitas acertos, refeitas erros, recorrentes].`
  }
  for (const [i, c] of (x.causas ?? []).entries()) {
    if (!c || typeof c.tag !== 'string' || !c.tag.trim() || !Array.isArray(c.linhas)) return `Causa ${i + 1}: falta o nome da tag ou as linhas.`
    for (const [j, l] of c.linhas.entries()) {
      if (!Array.isArray(l) || l.length < 5 || typeof l[0] !== 'string' || typeof l[1] !== 'string' || l.slice(2, 5).some((v) => inteiro(v) === null))
        return `Tag ${c.tag}, linha ${j + 1}: use [matéria, tópico, no caderno, refeitas acertos, refeitas erros].`
    }
  }
  return null
}

/** Soma os tópicos por matéria, mantendo o peso na prova que já estava cadastrado. */
function materiasDosErros(topicos: ErrosTec['topicos'], antes: ErrosTec['materias']): ErrosTec['materias'] {
  const m = new Map<string, { noCaderno: number; recorrentes: number; ra: number; re: number }>()
  for (const t of topicos) {
    const g = m.get(t.materiaId) ?? { noCaderno: 0, recorrentes: 0, ra: 0, re: 0 }
    g.noCaderno += t.noCaderno
    g.recorrentes += t.recorrentes
    g.ra += t.refeitasAcertos
    g.re += t.refeitasErros
    m.set(t.materiaId, g)
  }
  return [...m].map(([materiaId, g]) => ({
    materiaId,
    noCaderno: g.noCaderno,
    pctProva: antes.find((x) => x.materiaId === materiaId)?.pctProva ?? null,
    recorrentes: g.recorrentes,
    acertoRefazer: g.ra + g.re ? g.ra / (g.ra + g.re) : null,
  }))
}

/**
 * Aplica a leitura no plano. Com criarMaterias false (os outros planos), linhas de matérias
 * que o plano não tem ficam de fora, em vez de criar matérias fora do giro.
 */
export function aplicarLeituraTec(e: EstadoApp, d: LeituraTec, criarMaterias = true): { estado: EstadoApp; resumo: ResumoImportacao } {
  const vazio: ResumoImportacao = { ok: false, questoes: 0, resolvidas: 0, acertos: 0, topicosErros: 0, materiasNovas: [] }
  const erro = validarLeituraTec(d)
  if (erro) return { estado: e, resumo: { ...vazio, erro } }
  // Uma leitura em partes usa lotes "x#1", "x#2"...: cada parte conta uma vez.
  if (e.importacoes.includes(d.lote)) return { estado: e, resumo: { ...vazio, ok: true, repetido: true } }

  const materias: Materia[] = [...e.materias]
  const novas: string[] = []
  const idDe = (nome: string): string | null => {
    const m = materiaPeloNome(materias, nome)
    if (m) return m.id
    if (!criarMaterias) return null
    const id = idDoNome(nome, materias.map((x) => x.id))
    // Matéria que só existe no Tec: entra fora do giro, para não perder o registro.
    materias.push(materiaNova(id, nome.trim(), false))
    novas.push(nome.trim())
    return id
  }

  const linhas: LogQuestao[] = []
  for (const [i, q] of (d.questoes ?? []).entries()) {
    const o = Array.isArray(q) ? { materia: q[0], topico: q[1], resolvidas: q[2], acertos: q[3] } : q
    const materiaId = idDe(o.materia)
    if (!materiaId) continue
    linhas.push({
      id: `tec-${d.lote}-${i + 1}`,
      data: ('data' in o && o.data) || d.leitura,
      materiaId,
      topico: o.topico.trim(),
      resolvidas: o.resolvidas,
      acertos: o.acertos,
      obs: 'Tec',
    })
  }

  let errosTec = e.errosTec
  if (d.erros) {
    const incidencia = new Map(e.errosTec.topicos.map((t) => [`${t.materiaId}|${t.topico}`, t.incidencia]))
    const novos: ErrosTec['topicos'] = []
    for (const [materia, topico, noCaderno, refeitasAcertos, refeitasErros, recorrentes] of d.erros.linhas) {
      const materiaId = idDe(materia)
      if (!materiaId) continue
      const nome = topico.replace(/\s+/g, ' ').trim()
      novos.push({ materiaId, topico: nome, noCaderno, refeitasAcertos, refeitasErros, recorrentes, incidencia: incidencia.get(`${materiaId}|${nome}`) ?? '' })
    }
    const topicos = d.erros.substituir === false && e.errosTec.origem !== 'planilha' ? [...e.errosTec.topicos, ...novos] : novos
    errosTec = { leitura: d.leitura, topicos, materias: materiasDosErros(topicos, e.errosTec.materias) }
  }

  // Cadernos de erros por tag: só a causa (onde e por que errou). Não entra no Log.
  let estadoCausas = e
  const causasTags: { tag: string; topicos: number; erros: number }[] = []
  const tagsNovas: string[] = []
  for (const c of d.causas ?? []) {
    let tag = acharTag(tagsDe(estadoCausas), c.tag)
    if (!tag) {
      const r = adicionarTag(estadoCausas, c.tag)
      estadoCausas = r.estado
      tag = r.tag!
      tagsNovas.push(tag.nome)
    }
    const linhasTag: LinhaCadernoTag[] = []
    for (const [materia, topico, noCaderno, refeitasAcertos, refeitasErros] of c.linhas) {
      const materiaId = idDe(materia)
      if (materiaId) linhasTag.push({ materiaId, topico, noCaderno, refeitasAcertos, refeitasErros })
    }
    estadoCausas = aplicarCadernoDaTag(estadoCausas, tag.id, linhasTag, d.leitura, c.substituir !== false)
    causasTags.push({ tag: tag.nome, topicos: linhasTag.length, erros: linhasTag.reduce((s, l) => s + l.noCaderno, 0) })
  }

  // Totais dos cadernos: guardam o número lido e o total em cada matéria.
  const semParte: { id: string; materia: string }[] = []
  let cadernosOk = 0
  for (const c of d.cadernos ?? []) {
    const materiaId = idDe(c.materia)
    if (!materiaId) continue
    const i = materias.findIndex((m) => m.id === materiaId)
    const m = materias[i]
    const id = String(c.id)
    const parte: ParteCaderno | undefined =
      c.parte ??
      (idDoCaderno(m.cadernos?.nucleo) === id ? 'nucleo' : idDoCaderno(m.cadernos?.cauda) === id ? 'cauda' : !m.temCauda && !m.cadernos?.nucleo ? 'nucleo' : undefined)
    if (!parte) {
      semParte.push({ id, materia: m.nome })
      continue
    }
    const antes = m.progresso?.[parte] ?? {}
    materias[i] = {
      ...m,
      progresso: {
        ...m.progresso,
        [parte]: { ...antes, total: c.total, tecId: id, tecResolvidas: c.resolvidas, tecAcertos: c.acertos, tecEm: d.leitura },
      },
    }
    cadernosOk++
  }

  // O Tec soma tudo o que foi feito nele, inclusive o que você já lançou à mão: desconta uma vez só.
  const { descontos, log: logMarcado } = descontarManuais(
    e,
    linhas.map((l) => ({ materiaId: l.materiaId, topico: l.topico, acertos: l.acertos, erros: l.resolvidas - l.acertos })),
  )
  const liquidas: LogQuestao[] = []
  let descontadas = 0
  linhas.forEach((l, i) => {
    const [da, de] = descontos[i]
    descontadas += da + de
    const resolvidas = l.resolvidas - da - de
    if (resolvidas > 0) liquidas.push({ ...l, resolvidas, acertos: l.acertos - da })
  })

  const estado: EstadoApp = {
    ...estadoCausas,
    materias,
    log: [...logMarcado, ...liquidas],
    // A base guarda o total real do Tec, com o que foi lançado à mão.
    tecBase: somarNaBase(e.tecBase, linhas),
    errosTec,
    importacoes: [...e.importacoes, d.lote].slice(-100),
  }
  return {
    estado,
    resumo: {
      ok: true,
      questoes: liquidas.length,
      resolvidas: liquidas.reduce((s, l) => s + l.resolvidas, 0),
      acertos: liquidas.reduce((s, l) => s + l.acertos, 0),
      ...(descontadas ? { descontadas } : {}),
      topicosErros: d.erros?.linhas.length ?? 0,
      materiasNovas: novas,
      ...(d.cadernos ? { cadernos: cadernosOk, cadernosSemParte: semParte } : {}),
      ...(d.causas ? { causasTags, tagsNovas } : {}),
    },
  }
}
