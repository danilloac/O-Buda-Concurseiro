// Importação única de árvores do Tec: reconhece o que foi colado (tipo, ano, total), simula o resultado SEM gravar e só então aplica.
// Reaproveita os leitores e o registro de lotes existentes (`registrarLote`): nenhuma regra de pareamento, identidade ou total foi reescrita.
import { lerArvore } from './leitor'
import { separarArvores } from './separar'
import { registrarLote } from './pareamento'
import { lerProvas } from './provas'
import { conferir } from './reconciliar'
import { corpoDoInstantaneo, duplicidadesDaImportacao, filtrosVazios, hash, novaSerie, type AlertaDeDuplicidade } from './serie'
import type { EstadoFontes, FiltrosDaSerie, SerieEstatistica, StatusDoLote } from './tipos'

const ANO = /^(19|20)\d\d$/
const NOME_STATUS: Record<StatusDoLote, string> = { pareado: 'par confirmado', incompleto: 'incompleto (falta uma das árvores)', incompativel: 'incompatível', 'nao-confirmado': 'aguardando confirmação' }

export interface AnoReconhecido {
  /** Identificador estável do ano dentro da colagem. */
  chave: string
  rotulo: string
  /** Ano detectado (cabeçalho do bloco ou raiz da árvore de provas). null = o app não sabe e pede ao usuário. */
  anoDetectado: number | null
  assuntos: { texto: string; total: number; materias: number } | null
  provas: { texto: string; total: number; grupos: number } | null
  avisos: string[]
  /** Reconhecimento não seguro: nada é gravado até a pessoa ajustar a colagem. */
  incerteza: string | null
}
export type TipoColado = 'par' | 'so-assuntos' | 'so-provas' | 'vazio'
export const tipoDoAno = (a: Pick<AnoReconhecido, 'assuntos' | 'provas'>): TipoColado => (a.assuntos && a.provas ? 'par' : a.assuntos ? 'so-assuntos' : a.provas ? 'so-provas' : 'vazio')

function reconhecerUm(texto: string, rotulo: string, chave: string, anoDoBloco: number | null): AnoReconhecido {
  const avisos: string[] = []
  const sep = separarArvores(texto)
  const tAssuntos = sep.assuntos
  const tProvas = sep.provas
  const incerteza = sep.incerteza
  if (incerteza) avisos.push(`Não consegui separar as árvores com segurança. ${incerteza}`)
  const assuntos = tAssuntos.trim() ? (() => { const a = lerArvore(tAssuntos); const c = conferir(a); return c.nos.length && c.totalReconstruido > 0 ? { texto: tAssuntos, total: c.totalReconstruido, materias: c.metricas.materias } : null })() : null
  const provas = tProvas.trim() ? (() => { const p = lerProvas(tProvas); const r = lerArvore(tProvas).nos.filter((n) => n.nivel === 0); const raizAno = r.length === 1 && ANO.test(r[0].nome.trim()) ? Number(r[0].nome.trim()) : null; return p.grupos.length ? { texto: tProvas, total: p.total, grupos: p.grupos.length, raizAno, anos: p.anos } : null })() : null
  const anoDeProvas = provas ? (provas as { raizAno: number | null }).raizAno ?? ((provas as { anos: number[] }).anos.length === 1 ? (provas as { anos: number[] }).anos[0] : null) : null
  if (anoDoBloco && anoDeProvas && anoDoBloco !== anoDeProvas) avisos.push(`O cabeçalho diz ${anoDoBloco}, mas a árvore de provas é de ${anoDeProvas}. Confira o ano antes de salvar.`)
  const anoDetectado = anoDoBloco ?? anoDeProvas
  if (!anoDetectado) avisos.push('Não consegui descobrir o ano pelo texto. Informe o ano.')
  if (assuntos && provas && assuntos.total !== provas.total) avisos.push(`Assuntos somam ${assuntos.total} e provas somam ${provas.total}: não são a mesma população até prova em contrário.`)
  return { chave, rotulo, anoDetectado, assuntos, provas: provas ? { texto: provas.texto, total: provas.total, grupos: provas.grupos } : null, avisos, incerteza: incerteza ?? null }
}

/** Reconhece a colagem inteira: um ano (árvores soltas ou pareadas) ou vários, separados por "=== 2023 ===". Não grava nada. */
export function reconhecerColagem(texto: string): AnoReconhecido[] {
  if (!texto.trim()) return []
  const blocos = dividirParesEmBlocosComTexto(texto)
  if (blocos.length) return blocos.map((b, i) => reconhecerUm(b.texto, b.rotulo, `b${i}-${b.rotulo}`, Number(b.inicio.slice(0, 4)))).filter((a) => a.assuntos || a.provas || a.incerteza)
  const a = reconhecerUm(texto, 'Colagem', 'unico', null)
  return a.assuntos || a.provas || a.incerteza ? [a] : []
}

// Cabeçalho "=== 2023 ===" separa os anos; o texto de cada um volta inteiro (com as marcas "Matéria e Assunto" / "Concursos e Provas", se houver).
import { dividirEmBlocos } from './lote'
const dividirParesEmBlocosComTexto = (t: string) => dividirEmBlocos(t)

/** Decisão da pessoa quando o MESMO ano aparece em dois blocos da colagem. Nunca é tomada sozinha quando o conteúdo diverge. */
export type DecisaoDeRepetido = 'descartar' | 'substituir' | 'serie-distinta'

export interface EntradaImportacao {
  /** Série existente ou SERIE_NOVA (a série é criada ao salvar, com `serieNova`). */
  serieId: string
  serieNova?: { rotulo: string; filtros: FiltrosDaSerie }
  /** Por bloco repetido (chave do SEGUNDO bloco do mesmo ano): o que fazer com ele. */
  repetidos?: Record<string, DecisaoDeRepetido>
  hoje: string
  /** Ano escolhido ou confirmado para cada item reconhecido (chave → AAAA). */
  anos: Record<string, string>
  /** Anos (chaves) para os quais a pessoa confirmou, de forma explícita, o mesmo caderno/filtro/período/seleção. Nunca marcado sozinho. */
  mesmoCaderno: Set<string>
  /** Anos (chaves) em que a pessoa confirmou que expandiu todos os ramos antes de copiar. */
  completa: Set<string>
}
export type EstadoDaLinha = 'novo' | 'atualizado' | 'identico' | 'duplicata' | 'erro'
export interface LinhaDaImportacao {
  chave: string
  rotulo: string
  ano: string
  estado: EstadoDaLinha
  status: StatusDoLote | null
  /** O que acontece ao salvar, em palavras. */
  efeito: string
  salvavel: boolean
  /** Este ano aparece em mais de um bloco da colagem. */
  repetidoCom?: string
  /** Conteúdo diferente entre os blocos do mesmo ano: a pessoa precisa decidir (nada é sobrescrito sozinho). */
  precisaDecidir?: boolean
  /** O que já existe em outras séries e repete (comprovado) ou pode repetir (possível) este conteúdo. */
  alertas: AlertaDeDuplicidade[]
}

const anoValido = (a: string | undefined) => !!a && ANO.test(a)

/** Série de destino: existente, ou a que será criada ao salvar (id estável, para a simulação e o salvamento concordarem). */
export const SERIE_NOVA = '__nova__'
const idDaSerieNova = (rotulo: string) => `serie-${hash(rotulo.trim()).slice(0, 8)}`
function destinoBase(f: EstadoFontes, e: Pick<EntradaImportacao, 'serieId' | 'serieNova' | 'hoje'>): { f: EstadoFontes; serie: SerieEstatistica | null } {
  if (e.serieId !== SERIE_NOVA) return { f, serie: f.series.find((x) => x.id === e.serieId) ?? null }
  if (!e.serieNova?.rotulo.trim()) return { f, serie: null }
  const id = idDaSerieNova(e.serieNova.rotulo)
  const ja = f.series.find((x) => x.id === id)
  if (ja) return { f, serie: ja }
  const nova = novaSerie(e.serieNova.rotulo, e.serieNova.filtros, e.hoje, id)
  return { f: { ...f, series: [...f.series, nova] }, serie: nova }
}
/** Cópia da série de destino para guardar, à parte, um bloco do mesmo ano com conteúdo diferente. */
function destinoDistinto(f: EstadoFontes, base: SerieEstatistica, hoje: string): { f: EstadoFontes; serie: SerieEstatistica } {
  const rotulo = `${base.rotulo} (conteúdo diferente do mesmo ano)`
  const id = idDaSerieNova(rotulo)
  const ja = f.series.find((x) => x.id === id)
  if (ja) return { f, serie: ja }
  const nova = novaSerie(rotulo, { ...base.filtros, bancas: [...base.filtros.bancas], orgaos: [...base.filtros.orgaos], cargos: [...base.filtros.cargos] }, hoje, id)
  return { f: { ...f, series: [...f.series, nova] }, serie: nova }
}

const norm = (t: string) => t.replace(/\s+/g, ' ').trim()
const conteudoDoBloco = (r: AnoReconhecido) => hash(`${norm(r.assuntos?.texto ?? '')}||${norm(r.provas?.texto ?? '')}`)

interface Repeticao { com: AnoReconhecido; identico: boolean; decisao: DecisaoDeRepetido | null }
/** Blocos que caem no mesmo ano: o primeiro é a referência; os seguintes são "repetidos". Conteúdo igual = duplicata comprovada (descartada sem perguntar). */
function repeticoes(rec: AnoReconhecido[], e: EntradaImportacao): { dos: Map<string, Repeticao>; substituidos: Map<string, AnoReconhecido> } {
  const dos = new Map<string, Repeticao>()
  const substituidos = new Map<string, AnoReconhecido>()
  const porAno = new Map<string, AnoReconhecido[]>()
  for (const r of rec) {
    const ano = e.anos[r.chave] ?? (r.anoDetectado ? String(r.anoDetectado) : '')
    if (!anoValido(ano) || r.incerteza) continue
    porAno.set(ano, [...(porAno.get(ano) ?? []), r])
  }
  for (const grupo of porAno.values()) {
    const ref = grupo[0]
    for (const r of grupo.slice(1)) {
      const identico = conteudoDoBloco(ref) === conteudoDoBloco(r)
      const decisao = identico ? null : e.repetidos?.[r.chave] ?? null
      dos.set(r.chave, { com: ref, identico, decisao })
      if (decisao === 'substituir') substituidos.set(ref.chave, r)
    }
  }
  return { dos, substituidos }
}

const nosDoBloco = (r: AnoReconhecido) => (r.assuntos ? conferir(lerArvore(r.assuntos.texto)).nos.map((n) => ({ id: n.id, contagem: n.contagem, percentual: n.percentual })) : [])

/** Simula o salvamento de cada ano contra o estado atual, sem gravar: mostra duplicata, substituição, incompatibilidade e erro. */
export function simularImportacao(f0: EstadoFontes, reconhecidos: AnoReconhecido[], e: EntradaImportacao): LinhaDaImportacao[] {
  const { f, serie } = destinoBase(f0, e)
  const { dos, substituidos } = repeticoes(reconhecidos, e)
  return reconhecidos.map((r): LinhaDaImportacao => {
    const ano = e.anos[r.chave] ?? (r.anoDetectado ? String(r.anoDetectado) : '')
    const base = { chave: r.chave, rotulo: r.rotulo, ano, alertas: [] as AlertaDeDuplicidade[] }
    if (r.incerteza) return { ...base, estado: 'erro', status: null, efeito: `Não gravo sem ter certeza do que é cada árvore. ${r.incerteza} Cole cada árvore sob a sua marca (“Matéria e Assunto” ou “Concursos e Provas”) e tente de novo.`, salvavel: false }
    if (!anoValido(ano)) return { ...base, estado: 'erro', status: null, efeito: 'Informe o ano (quatro dígitos) para este bloco.', salvavel: false }
    if (!serie) return { ...base, estado: 'erro', status: null, efeito: 'Falta o destino: escolha a série ou confirme a série sugerida.', salvavel: false }
    const subst = substituidos.get(r.chave)
    if (subst) return { ...base, estado: 'identico', status: null, efeito: `Este bloco de ${ano} foi trocado pelo bloco “${subst.rotulo}”, por sua escolha. Continua na colagem; não vira evidência.`, salvavel: false, repetidoCom: subst.rotulo }
    const rep = dos.get(r.chave)
    let destino = serie
    let fDest = f
    if (rep) {
      if (rep.identico) return { ...base, estado: 'identico', status: null, efeito: `Repetido: tem exatamente o mesmo conteúdo do bloco “${rep.com.rotulo}” (${ano}). Duplicata comprovada, descartada: conta uma vez só.`, salvavel: false, repetidoCom: rep.com.rotulo }
      if (!rep.decisao) return { ...base, estado: 'erro', status: null, efeito: `Dois blocos de ${ano} com conteúdo diferente (este e “${rep.com.rotulo}”). Nada é sobrescrito sozinho: escolha descartar este, trocar o outro por este, ou guardar este numa série à parte para revisão.`, salvavel: false, repetidoCom: rep.com.rotulo, precisaDecidir: true }
      if (rep.decisao === 'descartar') return { ...base, estado: 'identico', status: null, efeito: `Descartado por sua escolha. Continua na colagem; não vira evidência.`, salvavel: false, repetidoCom: rep.com.rotulo }
      if (rep.decisao === 'serie-distinta') { const d = destinoDistinto(f, serie, e.hoje); destino = d.serie; fDest = d.f }
    }
    const entreBlocos: AlertaDeDuplicidade[] = r.assuntos ? reconhecidos.filter((o) => o !== r && o.assuntos && corpoDoInstantaneo(nosDoBloco(o)) === corpoDoInstantaneo(nosDoBloco(r)) && (e.anos[o.chave] ?? String(o.anoDetectado ?? '')) !== ano).map((o) => ({ nivel: 'possivel' as const, texto: `O conteúdo é idêntico ao do bloco “${o.rotulo}” (${e.anos[o.chave] ?? o.anoDetectado ?? 'ano não informado'}). Anos diferentes quase nunca têm as mesmas contagens: confira se o ano está certo.`, serieId: '', instantaneoId: '' })) : []
    const alertas = [...(r.assuntos ? duplicidadesDaImportacao(fDest, destino.id, `${ano}-01-01`, `${ano}-12-31`, nosDoBloco(r)) : []), ...entreBlocos]
    const res = registrarLote(fDest, { serieId: destino.id, periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, hoje: e.hoje, capturadoEm: e.hoje, textoAssuntos: r.assuntos?.texto, textoProvas: r.provas?.texto, confirmouMesmoCaderno: e.mesmoCaderno.has(r.chave), arvoreCompleta: e.completa.has(r.chave) ? true : null })
    if (res.resultado.tipo === 'erro') return { ...base, alertas, estado: 'erro', status: null, efeito: res.resultado.texto, salvavel: false }
    const l = res.resultado.lote
    const tipo = res.resultado.tipo
    return {
      ...base,
      alertas,
      ...(rep ? { repetidoCom: rep.com.rotulo } : {}),
      estado: alertas.some((a) => a.nivel === 'comprovada') && tipo !== 'identico' ? 'duplicata' : tipo === 'novo' ? 'novo' : tipo === 'atualizado' ? 'atualizado' : 'identico',
      status: l.status,
      efeito: (tipo === 'identico' ? 'Já estava salvo com o mesmo conteúdo e a mesma confirmação. Nada muda.' : `${tipo === 'novo' ? '' : 'A versão anterior fica no histórico. '}${alertas.some((a) => a.nivel === 'comprovada') ? 'Se salvar, o registro fica guardado, mas não conta de novo. ' : ''}Situação do par: ${NOME_STATUS[l.status]}. ${l.motivo}`) + (destino !== serie ? ` Vai para a série à parte “${destino.rotulo}”.` : ''),
      salvavel: tipo !== 'identico',
    }
  })
}

export interface ReciboDoAno { rotulo: string; ano: string; entrou: string; falta: string; serve: string }

/** Grava só os anos escolhidos (e só os que a simulação aceitou). Os demais continuam no rascunho da colagem. A série nova só nasce se algo for salvo. */
export function aplicarImportacao(f0: EstadoFontes, reconhecidos: AnoReconhecido[], e: EntradaImportacao, escolhidos: Set<string>): { fontes: EstadoFontes; recibo: ReciboDoAno[]; naoSalvos: string[] } {
  const linhas = simularImportacao(f0, reconhecidos, e)
  const { dos } = repeticoes(reconhecidos, e)
  const base = destinoBase(f0, e)
  let fontes = f0
  const recibo: ReciboDoAno[] = []
  const naoSalvos: string[] = []
  for (const r of reconhecidos) {
    const l = linhas.find((x) => x.chave === r.chave)!
    if (!escolhidos.has(r.chave) || !l.salvavel || !base.serie) { naoSalvos.push(r.rotulo); continue }
    let trab = fontes
    if (!trab.series.some((x) => x.id === base.serie!.id)) trab = { ...trab, series: [...trab.series, base.serie] }
    let destino = base.serie
    if (dos.get(r.chave)?.decisao === 'serie-distinta') { const d = destinoDistinto(trab, base.serie, e.hoje); trab = d.f; destino = d.serie }
    const res = registrarLote(trab, { serieId: destino.id, periodoInicio: `${l.ano}-01-01`, periodoFim: `${l.ano}-12-31`, hoje: e.hoje, capturadoEm: e.hoje, textoAssuntos: r.assuntos?.texto, textoProvas: r.provas?.texto, confirmouMesmoCaderno: e.mesmoCaderno.has(r.chave), arvoreCompleta: e.completa.has(r.chave) ? true : null })
    if (res.resultado.tipo === 'erro') { naoSalvos.push(r.rotulo); continue }
    fontes = res.fontes
    const st = res.resultado.lote.status
    recibo.push({
      rotulo: r.rotulo, ano: l.ano,
      entrou: [r.assuntos ? `árvore de assuntos (${r.assuntos.total} questões, ${r.assuntos.materias} matérias)` : null, r.provas ? `árvore de concursos e provas (${r.provas.grupos} grupo(s), ${r.provas.total} questões)` : null].filter(Boolean).join(' e ') + (r.assuntos && r.provas && st === 'pareado' ? '; a amostra conta uma vez só' : '') + (l.alertas.some((a) => a.nivel === 'comprovada') ? '. Atenção: duplicata comprovada de outra série, guardada mas não contada' : ''),
      falta: !r.provas ? 'a árvore Concursos e Provas deste ano' : !r.assuntos ? 'a árvore Matéria e Assunto deste ano' : st === 'nao-confirmado' ? 'a sua confirmação de mesmo caderno' : st === 'incompativel' ? 'copiar de novo do mesmo caderno' : 'nada deste ano',
      serve: r.assuntos ? 'Histórico de assuntos e tendência, depois de ligar os assuntos ao edital e de a série ser escolhida em Previsão. Isto não ativa nada.' : 'Só a visão por prova; sem a árvore de assuntos não há histórico de assuntos.',
    })
  }
  return { fontes, recibo, naoSalvos }
}

// ---------------------------------------------------------------- destino sugerido (a pessoa não precisa saber o que é "série")

export interface AlvoParaSerie { banca: string; orgao: string; cargo: string; area: string }
export interface SugestaoDeDestino {
  /** Séries já existentes que combinam com o alvo, da mais para a menos provável. Combinar = só sugestão. */
  existentes: { serie: SerieEstatistica; motivo: string }[]
  proposta: { rotulo: string; filtros: FiltrosDaSerie }
}
const sn = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
export function sugerirDestino(f: EstadoFontes, alvo: AlvoParaSerie): SugestaoDeDestino {
  const partes = [alvo.banca, alvo.orgao, alvo.area || alvo.cargo].map((x) => x.trim()).filter(Boolean)
  const rotulo = partes.join(' · ') || 'Filtro do Tec'
  const existentes = f.series.map((serie) => {
    const fl = serie.filtros
    let pontos = 0
    const m: string[] = []
    if (alvo.banca && fl.bancas.some((b) => sn(b) === sn(alvo.banca))) { pontos += 2; m.push('mesma banca') }
    if (alvo.orgao && fl.orgaos.some((o) => sn(o) === sn(alvo.orgao))) { pontos += 2; m.push('mesmo órgão') }
    if (alvo.cargo && fl.cargos.some((c) => sn(c) === sn(alvo.cargo))) { pontos += 1; m.push('mesmo cargo') }
    if (sn(serie.rotulo) === sn(rotulo)) { pontos += 3; m.push('mesmo nome') }
    return { serie, pontos, motivo: m.length ? `Combina com o seu concurso: ${m.join(', ')}.` : 'Já existe uma série; confira se o filtro é o mesmo.' }
  }).filter((x) => x.pontos > 0 || f.series.length === 1).sort((a, b) => b.pontos - a.pontos).map(({ serie, motivo }) => ({ serie, motivo }))
  return { existentes, proposta: { rotulo, filtros: { ...filtrosVazios(), bancas: alvo.banca.trim() ? [alvo.banca.trim()] : [], orgaos: alvo.orgao.trim() ? [alvo.orgao.trim()] : [], cargos: alvo.cargo.trim() ? [alvo.cargo.trim()] : [], area: alvo.area.trim() } } }
}
/** Confirmações do filtro usado no Tec. Nada vem marcado: sem a confirmação, o dado continua "desconhecido" (e a fonte vale menos). */
export function filtrosConfirmados(base: FiltrosDaSerie, c: { anuladasIncluidas: boolean; semFiltroDeDesempenho: boolean; provaCompleta: boolean }): FiltrosDaSerie {
  return { ...base, anuladas: c.anuladasIncluidas ? 'incluidas' : 'desconhecido', amostragem: c.semFiltroDeDesempenho ? 'sem-corte' : 'desconhecida', escopo: c.provaCompleta ? 'conteudo-completo' : 'desconhecido' }
}
