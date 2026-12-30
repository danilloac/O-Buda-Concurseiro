// Importação única de árvores do Tec: reconhece o que foi colado (tipo, ano, total), simula o resultado SEM gravar e só então aplica.
// Reaproveita os leitores e o registro de lotes existentes (`registrarLote`): nenhuma regra de pareamento, identidade ou total foi reescrita.
import { lerArvore } from './leitor'
import { dividirParesEmBlocos, type AnoPareado } from './lote'
import { registrarLote } from './pareamento'
import { lerProvas } from './provas'
import { conferir } from './reconciliar'
import type { EstadoFontes, StatusDoLote } from './tipos'

const ANO = /^(19|20)\d\d$/
const NOME_STATUS: Record<StatusDoLote, string> = { pareado: 'par confirmado', incompleto: 'incompleto', incompativel: 'incompatível', 'nao-confirmado': 'aguardando confirmação' }

export interface AnoReconhecido {
  /** Identificador estável do ano dentro da colagem. */
  chave: string
  rotulo: string
  /** Ano detectado (cabeçalho do bloco ou raiz da árvore de provas). null = o app não sabe e pede ao usuário. */
  anoDetectado: number | null
  assuntos: { texto: string; total: number; materias: number } | null
  provas: { texto: string; total: number; grupos: number } | null
  avisos: string[]
}
export type TipoColado = 'par' | 'so-assuntos' | 'so-provas' | 'vazio'
export const tipoDoAno = (a: Pick<AnoReconhecido, 'assuntos' | 'provas'>): TipoColado => (a.assuntos && a.provas ? 'par' : a.assuntos ? 'so-assuntos' : a.provas ? 'so-provas' : 'vazio')

/** Uma árvore de "Concursos e Provas" tem como raiz o ano ou títulos de 5 partes (órgão / cargo / ano / área / especialidade). */
function raizEhDeProvas(chunk: string): boolean {
  const raizes = lerArvore(chunk).nos.filter((n) => n.nivel === 0)
  if (!raizes.length) return false
  return raizes.every((n) => ANO.test(n.nome.trim()) || lerProvas(`- ${n.nome}\n${n.contagem ?? ''}`).grupos.some((g) => g.ano !== null))
}

/** Parte um texto sem marcas em blocos de primeiro nível ("* [..." ou "- [..." na coluna 0), mantendo cada raiz com seus filhos. */
function blocosDeRaiz(texto: string): string[] {
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n')
  const blocos: string[][] = []
  for (const l of linhas) {
    if (/^[*-]\s/.test(l)) blocos.push([l])
    else if (blocos.length) blocos[blocos.length - 1].push(l)
    else if (l.trim()) blocos.push([l])
  }
  return blocos.map((b) => b.join('\n'))
}

function reconhecerUm(texto: string, rotulo: string, chave: string, anoDoBloco: number | null): AnoReconhecido {
  const avisos: string[] = []
  let marcado: AnoPareado | null = null
  const tentativa = dividirParesEmBlocos(`=== 2000 ===\n${texto}`)[0]
  if (tentativa && (tentativa.provas || tentativa.avisos.length === 0)) marcado = tentativa
  let tAssuntos = ''
  let tProvas = ''
  if (marcado && marcado.provas) {
    tAssuntos = marcado.assuntos
    tProvas = marcado.provas
  } else {
    for (const b of blocosDeRaiz(texto)) {
      if (!b.trim()) continue
      if (raizEhDeProvas(b)) tProvas += (tProvas ? '\n' : '') + b
      else tAssuntos += (tAssuntos ? '\n' : '') + b
    }
  }
  const assuntos = tAssuntos.trim() ? (() => { const a = lerArvore(tAssuntos); const c = conferir(a); return c.nos.length && c.totalReconstruido > 0 ? { texto: tAssuntos, total: c.totalReconstruido, materias: c.metricas.materias } : null })() : null
  const provas = tProvas.trim() ? (() => { const p = lerProvas(tProvas); const r = lerArvore(tProvas).nos.filter((n) => n.nivel === 0); const raizAno = r.length === 1 && ANO.test(r[0].nome.trim()) ? Number(r[0].nome.trim()) : null; return p.grupos.length ? { texto: tProvas, total: p.total, grupos: p.grupos.length, raizAno, anos: p.anos } : null })() : null
  const anoDeProvas = provas ? (provas as { raizAno: number | null }).raizAno ?? ((provas as { anos: number[] }).anos.length === 1 ? (provas as { anos: number[] }).anos[0] : null) : null
  if (anoDoBloco && anoDeProvas && anoDoBloco !== anoDeProvas) avisos.push(`O cabeçalho diz ${anoDoBloco}, mas a árvore de provas é de ${anoDeProvas}. Confira o ano antes de salvar.`)
  const anoDetectado = anoDoBloco ?? anoDeProvas
  if (!anoDetectado) avisos.push('Não consegui descobrir o ano pelo texto. Informe o ano.')
  if (assuntos && provas && assuntos.total !== provas.total) avisos.push(`Assuntos somam ${assuntos.total} e provas somam ${provas.total}: não são a mesma população até prova em contrário.`)
  return { chave, rotulo, anoDetectado, assuntos, provas: provas ? { texto: provas.texto, total: provas.total, grupos: provas.grupos } : null, avisos }
}

/** Reconhece a colagem inteira: um ano (árvores soltas ou pareadas) ou vários, separados por "=== 2023 ===". Não grava nada. */
export function reconhecerColagem(texto: string): AnoReconhecido[] {
  if (!texto.trim()) return []
  const blocos = dividirParesEmBlocosComTexto(texto)
  if (blocos.length) return blocos.map((b, i) => reconhecerUm(b.texto, b.rotulo, `b${i}-${b.rotulo}`, Number(b.inicio.slice(0, 4)))).filter((a) => a.assuntos || a.provas)
  const a = reconhecerUm(texto, 'Colagem', 'unico', null)
  return a.assuntos || a.provas ? [a] : []
}

// Cabeçalho "=== 2023 ===" separa os anos; o texto de cada um volta inteiro (com as marcas "Matéria e Assunto" / "Concursos e Provas", se houver).
import { dividirEmBlocos } from './lote'
const dividirParesEmBlocosComTexto = (t: string) => dividirEmBlocos(t)

export interface EntradaImportacao {
  serieId: string
  hoje: string
  /** Ano escolhido ou confirmado para cada item reconhecido (chave → AAAA). */
  anos: Record<string, string>
  /** Anos (chaves) para os quais a pessoa confirmou, de forma explícita, o mesmo caderno/filtro/período/seleção. Nunca marcado sozinho. */
  mesmoCaderno: Set<string>
  /** Anos (chaves) em que a pessoa confirmou que expandiu todos os ramos antes de copiar. */
  completa: Set<string>
}
export type EstadoDaLinha = 'novo' | 'atualizado' | 'identico' | 'erro'
export interface LinhaDaImportacao {
  chave: string
  rotulo: string
  ano: string
  estado: EstadoDaLinha
  status: StatusDoLote | null
  /** O que acontece ao salvar, em palavras. */
  efeito: string
  salvavel: boolean
}

const anoValido = (a: string | undefined) => !!a && ANO.test(a)

/** Simula o salvamento de cada ano contra o estado atual, sem gravar: mostra duplicata, substituição, incompatibilidade e erro. */
export function simularImportacao(f: EstadoFontes, reconhecidos: AnoReconhecido[], e: EntradaImportacao): LinhaDaImportacao[] {
  return reconhecidos.map((r) => {
    const ano = e.anos[r.chave] ?? (r.anoDetectado ? String(r.anoDetectado) : '')
    const base = { chave: r.chave, rotulo: r.rotulo, ano }
    if (!anoValido(ano)) return { ...base, estado: 'erro', status: null, efeito: 'Informe o ano (quatro dígitos) para este bloco.', salvavel: false }
    const res = registrarLote(f, { serieId: e.serieId, periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, hoje: e.hoje, capturadoEm: e.hoje, textoAssuntos: r.assuntos?.texto, textoProvas: r.provas?.texto, confirmouMesmoCaderno: e.mesmoCaderno.has(r.chave), arvoreCompleta: e.completa.has(r.chave) ? true : null })
    if (res.resultado.tipo === 'erro') return { ...base, estado: 'erro', status: null, efeito: res.resultado.texto, salvavel: false }
    const l = res.resultado.lote
    const tipo = res.resultado.tipo
    return {
      ...base,
      estado: tipo === 'novo' ? 'novo' : tipo === 'atualizado' ? 'atualizado' : 'identico',
      status: l.status,
      efeito: tipo === 'identico' ? 'Já estava salvo com o mesmo conteúdo e a mesma confirmação. Nada muda.' : `${tipo === 'novo' ? 'Entra como novo' : 'Substitui a versão anterior (ela fica no histórico)'}: ${NOME_STATUS[l.status]}. ${l.motivo}`,
      salvavel: tipo !== 'identico',
    }
  })
}

export interface ReciboDoAno { rotulo: string; ano: string; entrou: string; falta: string; serve: string }

/** Grava só os anos escolhidos (e só os que a simulação aceitou). Os demais continuam no rascunho da colagem. */
export function aplicarImportacao(f: EstadoFontes, reconhecidos: AnoReconhecido[], e: EntradaImportacao, escolhidos: Set<string>): { fontes: EstadoFontes; recibo: ReciboDoAno[]; naoSalvos: string[] } {
  const linhas = simularImportacao(f, reconhecidos, e)
  let fontes = f
  const recibo: ReciboDoAno[] = []
  const naoSalvos: string[] = []
  for (const r of reconhecidos) {
    const l = linhas.find((x) => x.chave === r.chave)!
    if (!escolhidos.has(r.chave) || !l.salvavel) { naoSalvos.push(r.rotulo); continue }
    const res = registrarLote(fontes, { serieId: e.serieId, periodoInicio: `${l.ano}-01-01`, periodoFim: `${l.ano}-12-31`, hoje: e.hoje, capturadoEm: e.hoje, textoAssuntos: r.assuntos?.texto, textoProvas: r.provas?.texto, confirmouMesmoCaderno: e.mesmoCaderno.has(r.chave), arvoreCompleta: e.completa.has(r.chave) ? true : null })
    if (res.resultado.tipo === 'erro') { naoSalvos.push(r.rotulo); continue }
    fontes = res.fontes
    const st = res.resultado.lote.status
    recibo.push({
      rotulo: r.rotulo, ano: l.ano,
      entrou: [r.assuntos ? `árvore de assuntos (${r.assuntos.total} questões, ${r.assuntos.materias} matérias)` : null, r.provas ? `árvore de concursos e provas (${r.provas.grupos} grupo(s), ${r.provas.total} questões)` : null].filter(Boolean).join(' e ') + (r.assuntos && r.provas && st === 'pareado' ? '; a amostra conta uma vez só' : ''),
      falta: !r.provas ? 'a árvore Concursos e Provas deste ano' : !r.assuntos ? 'a árvore Matéria e Assunto deste ano' : st === 'nao-confirmado' ? 'a sua confirmação de mesmo caderno' : st === 'incompativel' ? 'copiar de novo do mesmo caderno' : 'nada deste ano',
      serve: r.assuntos ? 'Histórico de assuntos e tendência, depois de ligar os assuntos ao edital e de a série ser escolhida em Previsão. Isto não ativa nada.' : 'Só a visão por prova; sem a árvore de assuntos não há histórico de assuntos.',
    })
  }
  return { fontes, recibo, naoSalvos }
}
