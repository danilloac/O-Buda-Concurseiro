// Assuntos de prova que ficaram sem item do edital, COM o nome. A resposta da IA traz, além de "código: quantidade",
// uma linha "SEM ITEM: matéria | assunto | quantidade | motivo" para cada questão que ela não encaixou. Aqui o app:
//  - lê essas linhas (e as que sobram ao aproveitar provas de outro plano);
//  - junta tudo numa lista única por plano, sem repetição, começando pelo que tem mais questões;
//  - deixa a pessoa LIGAR cada assunto a um item do edital ou marcar “Não está no meu edital”, e lembra a escolha;
//  - gera um prompt para a IA resolver a lista inteira e confere a resposta antes de aplicar;
//  - ignora todos os que restaram (com desfazer).
// O app não chama IA e nunca inventa um mapeamento: tudo que ele sugere só vale depois da escolha da pessoa.
//
// Efeito nas contas (questão sem item nunca vira zero de assunto):
//  - ligada: soma no item escolhido, como se a IA tivesse acertado de primeira;
//  - “Não está no meu edital” (foraEscopo): não soma em item nenhum, mas conta como oportunidade da prova (denominador da
//    taxa na tendência), então os assuntos que caem deixam de parecer mais raros do que são;
//  - pendente ou ignorada: segue “sem classificação”, fora do denominador (destino desconhecido).

import { comEvento } from './central'
import { citamVersoesDiferentes, indiceDoEdital, recalcular } from './centralProvas'
import { parecenca, provasDoEstado } from './importacao'
import { coberturaDaProva } from './validacaoProva'
import { norm, rotuloDaProva, type ProvaAnterior, type RestanteNomeado } from './provasAnteriores'
import type { EstadoApp } from './tipos'

export type DecisaoDeAssunto = { tipo: 'ligar'; n: number; textoItem: string; em: string } | { tipo: 'fora'; em: string }

export const chaveDoAssunto = (assunto: string) => norm(assunto).replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------- ler as linhas "SEM ITEM"

export const limparLinha = (l: string) =>
  l
    .replace(/\*\*|__|`/g, '')
    .replace(/^[\s>*•\-–—]+(?=\S)/, '')
    .replace(/^\|\s*/, '')
    .replace(/\s*\|\s*$/, '')
    .trim()

const CAB_RESTANTE = /^(?:sem\s*[-_]?\s*item|sem\s*c[oó]digo|n[aã]o\s*[-_]?\s*mapead[ao]s?|restantes?)\s*[:|]\s*(.+)$/i

export interface LeituraDeRestantes {
  restantes: RestanteNomeado[]
  /** O texto sem as linhas de restantes (o que vai para a leitura de “código: quantidade”). */
  resto: string
  /** Linhas que começam como restante mas não têm assunto e quantidade. */
  invalidas: string[]
}

export function lerRestantes(texto: string): LeituraDeRestantes {
  const restantes: RestanteNomeado[] = []
  const invalidas: string[] = []
  const resto: string[] = []
  for (const bruta of texto.replace(/\r/g, '').split('\n')) {
    const t = limparLinha(bruta)
    const m = t.match(CAB_RESTANTE)
    if (!m) {
      resto.push(bruta)
      continue
    }
    const campos = m[1].split('|').map((c) => c.replace(/\s+/g, ' ').trim())
    const iq = campos.findIndex((c, i) => i >= 1 && /^\d{1,4}(?:\s*quest(?:ão|ões|oes|ao))?$/i.test(c))
    if (iq < 1) {
      invalidas.push(t)
      continue
    }
    const questoes = Number(campos[iq].match(/\d+/)![0])
    const materia = iq >= 2 ? campos[0] : ''
    const assunto = iq >= 2 ? campos[1] : campos[0]
    const motivo = campos.slice(iq + 1).join(' | ').trim()
    if (!assunto || questoes <= 0) {
      invalidas.push(t)
      continue
    }
    restantes.push({ materia, assunto, questoes, ...(motivo ? { motivo } : {}) })
  }
  return { restantes, resto: resto.join('\n'), invalidas }
}

// ---------------------------------------------------------------- aplicar e desfazer em uma prova

type Sem = NonNullable<ProvaAnterior['semClassificacao']>
const semDe = (p: Pick<ProvaAnterior, 'semClassificacao'>): Sem => ({ ...(p.semClassificacao ?? { ignoradas: 0, foraEscopo: 0, ambiguas: 0 }) })

const pendente = (r: RestanteNomeado) => !r.estado
const contaComoIgnorada = (r: RestanteNomeado) => !r.estado || r.estado.tipo === 'ignorada'

/**
 * Entra com as contagens/semClassificacao SEM os restantes e devolve os dois já com eles, usando as decisões lembradas.
 * Pendente e ignorada somam em “ignoradas” (sem classificação); fora em foraEscopo; ligada soma no item.
 */
export function juntarRestantes(
  contagens: Record<number, number>,
  confianca: Record<number, number>,
  sem: Sem,
  restantes: RestanteNomeado[],
  decisoes: Record<string, DecisaoDeAssunto> | undefined,
  itensExistentes: Set<number>,
): { contagens: Record<number, number>; confianca: Record<number, number>; sem: Sem; restantes: RestanteNomeado[] } {
  const c = { ...contagens }
  const conf = { ...confianca }
  const s = { ...sem }
  const out = restantes.map((r) => {
    const d = r.estado ? undefined : decisoes?.[chaveDoAssunto(r.assunto)]
    if (d?.tipo === 'ligar' && itensExistentes.has(d.n)) {
      c[d.n] = (c[d.n] ?? 0) + r.questoes
      conf[d.n] = conf[d.n] === undefined ? 1 : Math.min(conf[d.n], 1)
      return { ...r, estado: { tipo: 'ligada' as const, n: d.n } }
    }
    if (d?.tipo === 'fora') {
      s.foraEscopo += r.questoes
      return { ...r, estado: { tipo: 'fora' as const } }
    }
    if (r.estado?.tipo === 'fora') s.foraEscopo += r.questoes
    else if (r.estado?.tipo === 'ligada') c[r.estado.n] = (c[r.estado.n] ?? 0) + r.questoes
    else s.ignoradas += r.questoes
    return r
  })
  return { contagens: c, confianca: conf, sem: s, restantes: out }
}

function mudarEstado(p: ProvaAnterior, i: number, novo: RestanteNomeado['estado']): ProvaAnterior {
  const lista = [...(p.naoMapeadas ?? [])]
  const r = lista[i]
  const contagens = { ...p.contagens }
  const sem = semDe(p)
  // tira o efeito do estado de antes
  if (r.estado?.tipo === 'ligada') {
    const v = (contagens[r.estado.n] ?? 0) - r.questoes
    if (v > 0) contagens[r.estado.n] = v
    else delete contagens[r.estado.n]
  } else if (r.estado?.tipo === 'fora') sem.foraEscopo = Math.max(0, sem.foraEscopo - r.questoes)
  else sem.ignoradas = Math.max(0, sem.ignoradas - r.questoes)
  // põe o efeito do estado novo
  if (novo?.tipo === 'ligada') contagens[novo.n] = (contagens[novo.n] ?? 0) + r.questoes
  else if (novo?.tipo === 'fora') sem.foraEscopo += r.questoes
  else sem.ignoradas += r.questoes
  lista[i] = { ...r, estado: novo }
  const confianca = p.confianca && novo?.tipo === 'ligada' ? { ...p.confianca, [novo.n]: p.confianca[novo.n] === undefined ? 1 : Math.min(p.confianca[novo.n], 1) } : p.confianca
  return { ...p, contagens, confianca, semClassificacao: sem, naoMapeadas: lista }
}

// ---------------------------------------------------------------- a lista única do plano

export interface SugestaoDeItem {
  n: number
  codigo: string
  texto: string
  materia: string
  confianca: number
  versaoDiferente: boolean
  outraMateria: boolean
}

export interface AssuntoNaoMapeado {
  chave: string
  assunto: string
  materias: string[]
  questoes: number
  provas: number
  motivos: string[]
  /** Melhor item do edital pelo texto: só sugestão, nunca aplicada sozinha. */
  sugestao: SugestaoDeItem | null
  /** Já há uma escolha lembrada (vale para as próximas provas), mas ainda restam questões pendentes? Não deveria acontecer; fica para o teste. */
  lembrada?: DecisaoDeAssunto
}

const PARECIDO_MINIMO = 0.34

export function sugerirItem(e: EstadoApp, materia: string, assunto: string): SugestaoDeItem | null {
  const indice = indiceDoEdital(e)
  const mesma = materia ? indice.itens.filter((x) => parecenca(x.materia, materia) >= 0.5) : []
  const universo = mesma.length ? mesma : indice.itens
  let melhor: { x: (typeof universo)[number]; nota: number } | null = null
  for (const x of universo) {
    const nota = parecenca(assunto, x.item.item)
    if (!melhor || nota > melhor.nota) melhor = { x, nota }
  }
  if (!melhor || melhor.nota < PARECIDO_MINIMO) return null
  const versaoDiferente = citamVersoesDiferentes(assunto, melhor.x.item.item)
  return {
    n: melhor.x.item.n,
    codigo: melhor.x.codigo,
    texto: melhor.x.item.item,
    materia: melhor.x.materia,
    confianca: Math.max(0, Math.min(versaoDiferente ? 0.4 : 1, melhor.nota)),
    versaoDiferente,
    outraMateria: !mesma.some((x) => x.item.n === melhor!.x.item.n),
  }
}

/** Assuntos pendentes de todas as provas do plano, sem repetição, os de mais questões primeiro. */
export function assuntosNaoMapeados(e: EstadoApp): AssuntoNaoMapeado[] {
  const grupos = new Map<string, AssuntoNaoMapeado & { _provas: Set<string>; _m: Set<string>; _mot: Set<string> }>()
  for (const p of provasDoEstado(e)) {
    for (const r of p.naoMapeadas ?? []) {
      if (!pendente(r)) continue
      const chave = chaveDoAssunto(r.assunto)
      if (!chave) continue
      let g = grupos.get(chave)
      if (!g) {
        g = { chave, assunto: r.assunto, materias: [], questoes: 0, provas: 0, motivos: [], sugestao: null, _provas: new Set(), _m: new Set(), _mot: new Set() }
        grupos.set(chave, g)
      }
      g.questoes += r.questoes
      g._provas.add(p.id)
      if (r.materia) g._m.add(r.materia)
      if (r.motivo) g._mot.add(r.motivo)
    }
  }
  return [...grupos.values()]
    .map(({ _provas, _m, _mot, ...g }) => {
      const materias = [..._m]
      return { ...g, materias, provas: _provas.size, motivos: [..._mot].slice(0, 3), sugestao: sugerirItem(e, materias[0] ?? '', g.assunto), lembrada: e.decisoesAssuntos?.[g.chave] }
    })
    .sort((a, b) => b.questoes - a.questoes || a.assunto.localeCompare(b.assunto))
}

export interface ProvaSemNome {
  prova: ProvaAnterior
  rotulo: string
  /** Questões sem classificação cujo assunto o app não guardou (importação antiga, sem “SEM ITEM”). */
  questoes: number
}

/** Provas com questões sem classificação cujo nome se perdeu. A saída é reanalisar a prova (prompt) ou aceitar como não identificadas. */
export function provasSemNome(e: EstadoApp): ProvaSemNome[] {
  const out: ProvaSemNome[] = []
  for (const p of provasDoEstado(e)) {
    if (p.semDados || p.semNomeAceito || p.total === null) continue
    const c = coberturaDaProva(p)
    const nomeadas = (p.naoMapeadas ?? []).filter(contaComoIgnorada).reduce((t, r) => t + r.questoes, 0)
    const semNome = Math.max(0, (c.semClassificacao ?? 0) - c.foraEscopo - c.ambiguas - nomeadas)
    if (semNome > 0) out.push({ prova: p, rotulo: rotuloDaProva(p), questoes: semNome })
  }
  return out.sort((a, b) => b.questoes - a.questoes)
}

export interface ResumoNaoMapeadas {
  pendentes: number
  questoesPendentes: number
  ignoradas: number
  semNome: number
  provasSemNome: number
  resolvidas: number
}

export function resumoNaoMapeadas(e: EstadoApp): ResumoNaoMapeadas {
  const a = assuntosNaoMapeados(e)
  let ignoradas = 0
  let resolvidas = 0
  for (const p of provasDoEstado(e))
    for (const r of p.naoMapeadas ?? []) {
      if (r.estado?.tipo === 'ignorada') ignoradas += r.questoes
      else if (r.estado) resolvidas += r.questoes
    }
  const sn = provasSemNome(e)
  return { pendentes: a.length, questoesPendentes: a.reduce((t, x) => t + x.questoes, 0), ignoradas, semNome: sn.reduce((t, x) => t + x.questoes, 0), provasSemNome: sn.length, resolvidas }
}

// ---------------------------------------------------------------- escolhas da pessoa

export interface ResultadoDaResolucao {
  estado: EstadoApp
  assuntos: number
  questoes: number
}

function mexer(e: EstadoApp, f: (p: ProvaAnterior, r: RestanteNomeado, i: number) => RestanteNomeado['estado'] | 'nada'): { provas: ProvaAnterior[]; assuntos: Set<string>; questoes: number } {
  const assuntos = new Set<string>()
  let questoes = 0
  const provas = provasDoEstado(e).map((p0) => {
    let p = p0
    ;(p0.naoMapeadas ?? []).forEach((r, i) => {
      const novo = f(p, r, i)
      if (novo === 'nada') return
      p = mudarEstado(p, i, novo)
      assuntos.add(chaveDoAssunto(r.assunto))
      questoes += r.questoes
    })
    return p
  })
  return { provas, assuntos, questoes }
}

/** Aplica as escolhas (assunto → item ou fora) a todas as provas do plano e lembra para as próximas. */
export function resolverAssuntos(e: EstadoApp, escolhas: Record<string, DecisaoDeAssunto>, hoje: string): ResultadoDaResolucao {
  const itens = new Set(e.editalItens.map((i) => i.n))
  const validas: Record<string, DecisaoDeAssunto> = {}
  for (const [k, d] of Object.entries(escolhas)) if (d.tipo === 'fora' || itens.has(d.n)) validas[k] = d
  const m = mexer(e, (_p, r) => {
    if (!pendente(r)) return 'nada'
    const d = validas[chaveDoAssunto(r.assunto)]
    if (!d) return 'nada'
    return d.tipo === 'ligar' ? { tipo: 'ligada', n: d.n } : { tipo: 'fora' }
  })
  if (!m.assuntos.size && !Object.keys(validas).length) return { estado: e, assuntos: 0, questoes: 0 }
  const base = { ...e, decisoesAssuntos: { ...(e.decisoesAssuntos ?? {}), ...validas } }
  const depois = m.assuntos.size ? recalcular(base, m.provas, hoje) : base
  const estado = comEvento(depois, {
    tipo: 'prova-corrigida',
    titulo: `Assuntos de prova resolvidos: ${m.assuntos.size}`,
    detalhe: `${m.questoes} questões ligadas a itens do edital ou marcadas como fora do edital`,
    fonte: 'Questões sem item',
    impacto: [],
  })
  return { estado, assuntos: m.assuntos.size, questoes: m.questoes }
}

/** Volta um assunto resolvido para pendente e esquece a escolha. */
export function desfazerAssunto(e: EstadoApp, chave: string, hoje: string): ResultadoDaResolucao {
  const m = mexer(e, (_p, r) => (r.estado && r.estado.tipo !== 'ignorada' && chaveDoAssunto(r.assunto) === chave ? undefined : 'nada'))
  const { [chave]: _x, ...resto } = e.decisoesAssuntos ?? {}
  const base = { ...e, decisoesAssuntos: resto }
  if (!m.assuntos.size) return { estado: base, assuntos: 0, questoes: 0 }
  return { estado: recalcular(base, m.provas, hoje), assuntos: m.assuntos.size, questoes: m.questoes }
}

/** Marca todos os pendentes como ignorados (continuam “sem classificação”; some da lista). */
export function ignorarRestantes(e: EstadoApp): ResultadoDaResolucao {
  const m = mexer(e, (_p, r) => (pendente(r) ? { tipo: 'ignorada' } : 'nada'))
  if (!m.questoes) return { estado: e, assuntos: 0, questoes: 0 }
  return { estado: { ...e, provasAnteriores: m.provas }, assuntos: m.assuntos.size, questoes: m.questoes }
}

export function desfazerIgnorar(e: EstadoApp): ResultadoDaResolucao {
  const m = mexer(e, (_p, r) => (r.estado?.tipo === 'ignorada' ? undefined : 'nada'))
  if (!m.questoes) return { estado: e, assuntos: 0, questoes: 0 }
  return { estado: { ...e, provasAnteriores: m.provas }, assuntos: m.assuntos.size, questoes: m.questoes }
}

/** “Aceitar como não identificadas”: some o lembrete dessa prova; os números não mudam. */
export function aceitarSemNome(e: EstadoApp, id: string, aceitar = true): EstadoApp {
  return { ...e, provasAnteriores: provasDoEstado(e).map((p) => (p.id === id ? { ...p, semNomeAceito: aceitar } : p)) }
}

// ---------------------------------------------------------------- prompt para resolver a lista toda

export function promptDeAssuntos(e: EstadoApp, grupos: AssuntoNaoMapeado[]): string {
  const indice = indiceDoEdital(e)
  const itens = indice.itens.map((x) => `${x.codigo} | ${x.materia} | ${x.item.item}`).join('\n')
  const linhas = grupos.map((g, i) => `A${i + 1} | ${g.materias[0] || '(sem matéria)'} | ${g.assunto} | ${g.questoes} questões${g.motivos[0] ? ` | ${g.motivos[0]}` : ''}`).join('\n')
  return [
    'Você vai ligar assuntos cobrados em provas anteriores aos itens do edital abaixo.',
    'Para cada linha "A<número> | matéria | assunto | questões" diga qual item do EDITAL cobre esse assunto, ou se o assunto NÃO está no edital.',
    'Regras: use só os códigos da lista; se o assunto não for cobrado por nenhum item, responda "fora"; se estiver em dúvida (por exemplo, versão ou lei diferente da do item), responda "-" e eu decido; não invente códigos; não explique.',
    'Responda uma linha para CADA assunto, sem pular nenhum, exatamente assim:',
    'A1: 3.12',
    'A2: fora',
    'A3: -',
    '',
    'EDITAL (código | matéria | item):',
    itens,
    '',
    'ASSUNTOS A LIGAR:',
    linhas,
  ].join('\n')
}

export interface LeituraDasRespostas {
  /** chave do assunto → escolha. “-” não entra (continua pendente). */
  escolhas: Record<string, DecisaoDeAssunto>
  deixados: string[]
  invalidos: string[]
  /** Assuntos da lista que a resposta não mencionou. */
  semResposta: string[]
}

export function lerRespostaAssuntos(e: EstadoApp, resposta: string, grupos: AssuntoNaoMapeado[], hoje: string): LeituraDasRespostas {
  const indice = indiceDoEdital(e)
  const escolhas: Record<string, DecisaoDeAssunto> = {}
  const deixados: string[] = []
  const invalidos: string[] = []
  const vistos = new Set<number>()
  for (const bruta of resposta.replace(/\r/g, '').split('\n')) {
    const t = limparLinha(bruta)
    const m = t.match(/^A\s*(\d+)\s*[:=\-–>|]+\s*\[?([0-9]+\.[0-9]+|fora|-|—|nenhum|n[aã]o)\]?(?![\w.])/i)
    if (!m) continue
    const g = grupos[Number(m[1]) - 1]
    if (!g) {
      invalidos.push(`A${m[1]} (não existe na lista)`)
      continue
    }
    vistos.add(Number(m[1]))
    const v = m[2].toLowerCase()
    if (/^[0-9]/.test(v)) {
      const x = indice.porCodigo.get(v)
      if (x) escolhas[g.chave] = { tipo: 'ligar', n: x.item.n, textoItem: x.item.item, em: hoje }
      else invalidos.push(`A${m[1]}: ${v} (código que não existe no edital)`)
    } else if (v === 'fora') escolhas[g.chave] = { tipo: 'fora', em: hoje }
    else deixados.push(g.assunto)
  }
  const semResposta = grupos.filter((_, i) => !vistos.has(i + 1)).map((g) => g.assunto)
  return { escolhas, deixados, invalidos, semResposta }
}

