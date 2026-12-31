// "Planejar minhas fontes": plano de coleta (quais provas baixar e quais filtros criar no Tec) para três universos independentes.
//   U1 composição da prova (questões por matéria), U2 perfil histórico de assuntos, U3 tendência da banca.
// Tudo aqui é local e determinístico. O prompt é copiado pela pessoa para qualquer IA com pesquisa web e a resposta volta colada.
// NADA daqui é estatística: a lista de coleta não alimenta DPQ, incidência, tendência nem PPH. Só dados reais importados e ativados pelo fluxo normal alimentam.
import type { EstadoApp } from './tipos'
import { resolverAlvo } from './fontes/alvoUnico'
import { norm, provasDoEstadoSeguro } from './planejarFontesBase'

export const VERSAO_PLANO_FONTES = 'buda-plano-fontes-v1'
export const LIMITES_PLANO = { tamanhoTexto: 200_000, provas: 60, filtros: 80, lacunas: 30, observacoes: 30, campo: 400 } as const

export type Universo = 'U1' | 'U2' | 'U3'
export const UNIVERSOS: Universo[] = ['U1', 'U2', 'U3']
export const NOME_UNIVERSO: Record<Universo, string> = {
  U1: 'Composição da prova (questões por matéria)',
  U2: 'Perfil histórico de assuntos',
  U3: 'Tendência da banca',
}

export type ModoColeta = 'provas' | 'filtros' | 'ambos'
export type EsforcoColeta = 'essencial' | 'ampliada'

export interface AlvoDoPlanejamento {
  concurso: string
  orgao: string
  /** null = desconhecida: a tendência da banca (U3) fica pendente. */
  banca: string | null
  cargo: string
  area: string
  /** AAAA-MM-DD: provas depois desta data não existem para o plano. */
  dataCorte: string
}

export interface OpcoesDoPlanejamento {
  modo: ModoColeta
  anosHistorico: number
  anosTendencia: number
  limiteProvas: number | null
  esforco: EsforcoColeta
}

export const opcoesPadrao = (): OpcoesDoPlanejamento => ({ modo: 'ambos', anosHistorico: 5, anosTendencia: 2, limiteProvas: null, esforco: 'essencial' })

// ---------------------------------------------------------------- inventário (só metadados públicos)

export interface ProvaInventariada { concurso: string; orgao: string; banca: string; cargo: string; data: string }
export interface SerieInventariada { rotulo: string; bancas: string[]; orgaos: string[]; cargos: string[]; escopo: string; periodos: string[] }
export interface Inventario {
  provas: ProvaInventariada[]
  series: SerieInventariada[]
  materiasDoEdital: string[]
  /** Anos (dentro da janela do histórico) sem nenhuma prova nem período importado. */
  anosSemFonte: number[]
}

const ano = (d: string) => (/^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null)

/** Alvo sugerido a partir do plano; cada campo continua editável. Nada é inventado: o que não existe fica vazio (banca: null). */
export function alvoSugerido(e: Partial<EstadoApp>, hoje: string): AlvoDoPlanejamento {
  // Fonte única: `resolverAlvo` (precedência documentada em alvoUnico.ts). Só apresentação e pedidos; nenhuma conta lê isto.
  const r = resolverAlvo(e, hoje)
  return { concurso: r.concurso.valor, orgao: r.orgao.valor, banca: r.banca.valor || null, cargo: r.cargo.valor, area: r.area.valor, dataCorte: hoje }
}

/** O que já existe, só com metadados públicos das provas e dos filtros. Nunca inclui logs, acertos ou dados de conta. */
export function inventarioDoEstado(e: Partial<EstadoApp>, alvo: AlvoDoPlanejamento, opcoes: OpcoesDoPlanejamento): Inventario {
  const provas = provasDoEstadoSeguro(e)
    .filter((p) => !p.semDados)
    .map((p) => ({ concurso: p.concurso, orgao: p.orgao, banca: p.banca, cargo: p.cargo, data: p.data }))
  const fontes = e.fontes
  const series: SerieInventariada[] = (fontes?.series ?? []).map((s) => ({
    rotulo: s.rotulo,
    bancas: s.filtros.bancas,
    orgaos: s.filtros.orgaos,
    cargos: s.filtros.cargos,
    escopo: s.filtros.escopo,
    periodos: (fontes?.instantaneos ?? []).filter((i) => i.serieId === s.id && i.ativo).map((i) => `${i.periodoInicio}..${i.periodoFim}`),
  }))
  const cobertos = new Set<number>()
  for (const p of provas) { const a = ano(p.data); if (a !== null) cobertos.add(a) }
  for (const i of fontes?.instantaneos ?? []) { const a = ano(i.periodoInicio); if (a !== null && i.ativo) cobertos.add(a) }
  const fim = ano(alvo.dataCorte) ?? new Date().getFullYear()
  const anosSemFonte: number[] = []
  for (let a = fim - opcoes.anosHistorico + 1; a <= fim; a++) if (!cobertos.has(a)) anosSemFonte.push(a)
  return { provas, series, materiasDoEdital: [...new Set((e.materias ?? []).map((m) => m.nome))], anosSemFonte }
}

// ---------------------------------------------------------------- prompt

const JSON_EXEMPLO = `{
  "versao": "${VERSAO_PLANO_FONTES}",
  "alvo": { "concurso": "", "orgao": "", "banca": null, "cargo": "", "area": "", "dataCorte": "AAAA-MM-DD" },
  "provas": [{
    "id": "p01", "concurso": "Nome confirmado", "orgao": "Órgão", "banca": "Banca", "cargo": "Cargo/área",
    "dataAplicacao": "AAAA-MM-DD ou AAAA ou null", "universos": ["U1", "U2"], "prioridade": "essencial",
    "similaridade": "alta", "justificativa": "Motivo verificável", "status": "verificada",
    "urlFonte": "https://... (verificada) ou null", "urlProva": null, "urlGabarito": null
  }],
  "filtros": [{
    "id": "f01", "serie": "Histórico do órgão", "universos": ["U1", "U2"], "prioridade": "essencial",
    "anoInicio": 2024, "anoFim": 2024, "bancas": [], "orgaosIncluir": [], "orgaosExcluir": [], "cargosAreas": [],
    "escopo": "completo", "incluirAnuladas": true, "semFiltroDesempenho": true,
    "exportacoes": ["materia-assunto", "concurso-provas"], "sobreposicao": "a-verificar",
    "justificativa": "Por que criar e como separar as séries", "status": "proposto"
  }],
  "lacunas": [{ "universo": "U3", "motivo": "…", "acao": "…" }],
  "observacoes": []
}`

const linha = (r: string, v: string | null | undefined) => `- ${r}: ${v && v.trim() ? v.trim() : 'DESCONHECIDO (não invente; peça ou indique como confirmar)'}`

/** Prompt parametrizado para qualquer IA externa com pesquisa web. Só metadados públicos; a pessoa vê o texto inteiro antes de copiar. */
export function gerarPromptPlanejamento(alvo: AlvoDoPlanejamento, o: OpcoesDoPlanejamento, inv: Inventario): string {
  const fim = ano(alvo.dataCorte) ?? new Date().getFullYear()
  const modo = { provas: 'somente provas individuais', filtros: 'somente filtros anuais agregados do Tec (duas árvores por filtro e ano)', ambos: 'provas individuais e filtros do Tec' }[o.modo]
  const prov = inv.provas.length
    ? inv.provas.map((p) => `  - ${[p.concurso, p.orgao, p.banca, p.cargo, p.data].filter(Boolean).join(' | ')}`).join('\n')
    : '  (nenhuma)'
  const ser = inv.series.length
    ? inv.series.map((s) => `  - ${s.rotulo}: bancas=${s.bancas.join(', ') || '—'}; órgãos=${s.orgaos.join(', ') || '—'}; cargos=${s.cargos.join(', ') || '—'}; escopo=${s.escopo}; períodos=${s.periodos.join(', ') || 'nenhum'}`).join('\n')
    : '  (nenhuma)'
  return `Você é pesquisador de provas anteriores de concursos públicos. Com base no concurso-alvo, opções e inventário fornecidos, monte um plano verificável de coleta para três universos independentes. Pesquise provas objetivas já realizadas até a data de corte. Prefira fontes oficiais (páginas da banca e do órgão); repositórios públicos autorizados são alternativa, identificando o tipo de fonte. Considere concurso, órgão, banca, cargo/especialidade, data de aplicação, conteúdo/estrutura, disponibilidade e similaridade com o alvo. Não invente concursos, datas, URLs, cadernos, quantidade de questões ou cobertura. Se não puder pesquisar, diga isso e devolva termos de busca e filtros propostos como a verificar, sem fingir que encontrou provas. Não confunda ano do edital, publicação ou homologação com ano de aplicação. Preserve a granularidade conhecida.

CONCURSO-ALVO
${linha('Concurso', alvo.concurso)}
${linha('Órgão', alvo.orgao)}
${linha('Banca', alvo.banca)}
${linha('Cargo', alvo.cargo)}
${linha('Área/especialidade', alvo.area)}
- Data de corte: ${alvo.dataCorte}
${alvo.banca ? '' : '- Banca desconhecida: deixe U3 como lacuna e oriente como confirmar a banca no edital.\n'}
OPÇÕES
- Coleta: ${modo}
- Histórico desejado: ${o.anosHistorico} anos (${fim - o.anosHistorico + 1} a ${fim}); tendência recente: ${o.anosTendencia} anos (${fim - o.anosTendencia + 1} a ${fim}) contra ${o.anosTendencia} anos anteriores. Não suponha que o órgão faça prova todo ano.
- Limite de provas: ${o.limiteProvas ? o.limiteProvas : 'sem limite'}
- Esforço: ${o.esforco === 'essencial' ? 'essencial (só o núcleo mais útil)' : 'ampliada (núcleo essencial e expansão opcional)'}

INVENTÁRIO (o que a pessoa já tem; não recomende de novo o que já está aqui, salvo para completar lacunas)
- Provas já importadas:
${prov}
- Séries/filtros já importados:
${ser}
- Anos da janela sem nenhuma fonte: ${inv.anosSemFonte.join(', ') || 'nenhum'}
- Matérias do edital: ${inv.materiasDoEdital.join('; ') || '(edital ainda não importado; planeje provisoriamente pelo cargo/área e confirme depois)'}

UNIVERSOS
U1 — Composição (DPQ): priorize provas completas do órgão do concurso-alvo ou grupo realmente comparável, em cargo/área semelhantes. O edital oficial tem prioridade; se define a composição, a coleta atende somente lacunas e validação. Não usar filtros de uma matéria, provas parciais, questões erradas/resolvidas/favoritas ou cargos incompatíveis para estimar quantidade de questões por matéria. Outra banca só é candidata à composição com justificativa de estrutura comparável e confirmação.
U2 — Perfil histórico de assuntos: priorize provas do alvo e similares, com aderência ao edital vigente e histórico suficiente. Uma mesma prova de U1 pode servir a U2: não exigir novo download. Justifique similaridade; tópicos fora do edital serão separados posteriormente na classificação.
U3 — Tendência da banca: priorize provas da mesma banca, cargos/áreas comparáveis, em séries anuais recentes e anteriores, inclusive outros órgãos. Prefira partições disjuntas das demais fontes e procure cobrir anos sem prova do órgão-alvo. Ano sem prova não é assunto com frequência zero; não invente amostra. Outra banca não representa a tendência específica da banca-alvo. Se a banca for desconhecida, oriente como confirmar e deixe U3 pendente.

Recomende um núcleo essencial e expansão opcional, ordenados pela utilidade marginal em preencher lacunas de fontes, respeitando esforço/limite solicitado. Para cada prova: identificação, órgão, banca, cargo/área, data de aplicação (quando confirmada), finalidade(s), similaridade qualitativa com justificativa, URL da fonte verificada, links de prova/gabarito quando disponíveis e status de verificação. Não contar múltiplos cadernos da mesma aplicação como independentes. Indique termos de busca quando o link não for localizado.

Para cada filtro do Tec, forneça receita manual: série, finalidade(s), período/ano de aplicação, banca, órgãos/grupo incluídos e excluídos, cargos/área/especialidade, escopo completo ou restrito, todas as questões incluindo anuladas, sem filtro de desempenho pessoal. Não invente botões, URLs de filtros, contagens ou opções de exclusão que não foram verificadas; se não houver exclusão operacional, proponha partições alternativas ou comparação sem soma. Oriente copiar as duas árvores "Matéria e assunto" e "Concurso e provas" do mesmo filtro e período, por ano para cada série; não monte um filtro por prova. Explique como evitar sobreposição.

Entregue um resumo acionável, lacunas e instruções de pesquisa, além do JSON abaixo. Se a amostra for incompleta, explique. Não declare precisão ou preencha com fontes irrelevantes. Nenhuma recomendação é estatística importada.

FORMATO DO JSON (JSON puro ou um bloco \`\`\`json; no máximo ${LIMITES_PLANO.provas} provas e ${LIMITES_PLANO.filtros} filtros)
${JSON_EXEMPLO}
Regras do JSON: "universos" é subconjunto não vazio de U1/U2/U3 sem repetição. prioridade: essencial|ampliada. similaridade: alta|media|baixa|desconhecida (qualitativa, não é peso validado). Prova: status verificada|a-verificar; "verificada" exige urlFonte http(s). Filtro: status proposto|a-verificar. dataAplicacao: AAAA-MM-DD, AAAA ou null. anoInicio/anoFim são anos de APLICAÇÃO, não de publicação; prefira um ano por entrada, principalmente em U3. sobreposicao: disjunta-declarada|a-verificar|sobreposta. escopo: completo|restrito. Campo desconhecido = null, nunca zero. Arrays podem ser vazios, explicando a lacuna em "lacunas".`
}

// ---------------------------------------------------------------- validação da resposta

export type StatusProva = 'verificada' | 'a-verificar'
export interface ProvaPlanejada {
  id: string; concurso: string; orgao: string; banca: string; cargo: string
  dataAplicacao: string | null; universos: Universo[]; prioridade: 'essencial' | 'ampliada'
  similaridade: 'alta' | 'media' | 'baixa' | 'desconhecida'; justificativa: string
  status: StatusProva; urlFonte: string | null; urlProva: string | null; urlGabarito: string | null
}
export interface FiltroPlanejado {
  id: string; serie: string; universos: Universo[]; prioridade: 'essencial' | 'ampliada'
  anoInicio: number; anoFim: number; bancas: string[]; orgaosIncluir: string[]; orgaosExcluir: string[]; cargosAreas: string[]
  escopo: 'completo' | 'restrito'; incluirAnuladas: boolean; semFiltroDesempenho: boolean; exportacoes: string[]
  sobreposicao: 'disjunta-declarada' | 'a-verificar' | 'sobreposta'; justificativa: string; status: 'proposto' | 'a-verificar'
}
export interface Lacuna { universo: Universo | null; motivo: string; acao: string }
export interface PlanoDeFontes { provas: ProvaPlanejada[]; filtros: FiltroPlanejado[]; lacunas: Lacuna[]; observacoes: string[] }
/**
 * Item recusado ou aviso. `nome` é como a pessoa reconhece o item (série do filtro ou concurso da prova); `nivel` separa o que pede
 * conferência ("confira", o padrão) do que é só informação ("saber"); `sugestao` é um ajuste que a pessoa pode aceitar com um clique.
 */
export interface Bloqueio { id: string | null; motivo: string; nome?: string; nivel?: 'confira' | 'saber'; sugestao?: { campo: 'orgao'; valor: string } }
export interface ResultadoDaValidacao {
  ok: boolean
  /** Erros do documento inteiro (nada é aproveitado). */
  erros: string[]
  /** Entradas recusadas, com o motivo; não entram na lista de coleta. */
  bloqueios: Bloqueio[]
  /** Entradas aceitas que pedem atenção. */
  avisos: Bloqueio[]
  plano: PlanoDeFontes | null
}

const eObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const txt = (v: unknown): string | null => (typeof v === 'string' && v.length <= LIMITES_PLANO.campo ? v.trim() : null)
const txtOuNulo = (v: unknown): string | null | undefined => (v === null || v === undefined ? null : txt(v) ?? undefined)
const lista = (v: unknown): string[] | null => (Array.isArray(v) && v.length <= 40 && v.every((x) => typeof x === 'string' && x.length <= LIMITES_PLANO.campo) ? (v as string[]).map((x) => x.trim()) : null)
const universos = (v: unknown): Universo[] | null => {
  if (!Array.isArray(v) || v.length === 0 || v.length > 3) return null
  if (!v.every((x) => x === 'U1' || x === 'U2' || x === 'U3')) return null
  return new Set(v).size === v.length ? (v as Universo[]) : null
}
/** Só http(s) com host; nada de javascript:, data: ou endereços sem domínio. A URL bem formada NÃO prova que a página existe. */
export function urlHttpSegura(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 1000) return null
  try {
    const u = new URL(v.trim())
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') ? u.toString() : null
  } catch {
    return null
  }
}
export function dataDeAplicacao(v: unknown): string | null | undefined {
  if (v === null || v === undefined) return null
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  if (/^\d{4}$/.test(t)) return t
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return undefined
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : undefined
}

/** Extrai o JSON de uma resposta com texto em volta (bloco ```json ou o primeiro objeto equilibrado). Nunca executa nada. */
export function extrairJson(texto: string): unknown {
  const t = texto.trim()
  try { return JSON.parse(t) } catch { /* segue */ }
  const bloco = t.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (bloco) { try { return JSON.parse(bloco[1]) } catch { /* segue */ } }
  const ini = t.indexOf('{')
  const fim = t.lastIndexOf('}')
  if (ini >= 0 && fim > ini) { try { return JSON.parse(t.slice(ini, fim + 1)) } catch { /* segue */ } }
  throw new Error('Não encontrei o JSON na resposta. Cole a resposta inteira da IA, com as chaves { } do começo e do fim.')
}

export type CorrespondenciaDoAlvo = 'exata' | 'parcial' | 'incompativel' | 'desconhecida'
/**
 * Compara um campo do alvo que a pessoa informou com o que a IA entendeu. Exata: igual (sem acento e caixa). Parcial: um contém o outro
 * (a IA entendeu parte do alvo, ou escreveu por extenso). Incompatível: diferentes. Desconhecida: um dos dois não disse. Só informa: não troca nada.
 */
export function compararCampoDoAlvo(nome: string, informado: string | null | undefined, ia: string | null, sugerivel = false): { tipo: CorrespondenciaDoAlvo; aviso: Bloqueio | null } {
  const a = norm(informado ?? ''), n = norm(ia ?? '')
  if (!a && !n) return { tipo: 'desconhecida', aviso: null }
  if (!a) return { tipo: 'desconhecida', aviso: { id: null, nivel: 'saber', motivo: `Você não informou ${nome}, e a IA entendeu "${ia}". Se estiver certo, confirme no alvo.`, ...(sugerivel && ia ? { sugestao: { campo: 'orgao' as const, valor: ia } } : {}) } }
  if (!n) return { tipo: 'desconhecida', aviso: { id: null, nivel: 'saber', motivo: `A IA não disse ${nome}; não dá para conferir se ela entendeu "${informado}".` } }
  if (a === n) return { tipo: 'exata', aviso: null }
  if (n.includes(a)) return { tipo: 'parcial', aviso: { id: null, nivel: 'saber', motivo: `A IA escreveu ${nome} por extenso: "${ia}". Parece ser o mesmo que "${informado}".`, ...(sugerivel ? { sugestao: { campo: 'orgao' as const, valor: ia as string } } : {}) } }
  if (a.includes(n)) return { tipo: 'parcial', aviso: { id: null, motivo: `A IA entendeu só parte do seu alvo: ${nome} dela é "${ia}", e o seu é "${informado}". Confira se ela considerou tudo o que você quer coletar.` } }
  return { tipo: 'incompativel', aviso: { id: null, motivo: `A IA entendeu ${nome} como "${ia}", mas o informado é "${informado}". Confira qual está certo antes de seguir.` } }
}

export function validarResposta(texto: string, alvo: AlvoDoPlanejamento): ResultadoDaValidacao {
  const falha = (e: string): ResultadoDaValidacao => ({ ok: false, erros: [e], bloqueios: [], avisos: [], plano: null })
  if (texto.length > LIMITES_PLANO.tamanhoTexto) return falha('A resposta é grande demais para ser lida com segurança. Peça à IA uma lista menor.')
  let j: unknown
  try { j = extrairJson(texto) } catch (e) { return falha((e as Error).message) }
  if (!eObj(j)) return falha('A resposta não está no formato pedido: o JSON precisa começar com { e terminar com }.')
  if (j.versao !== VERSAO_PLANO_FONTES) return falha(`Não reconheci o formato da resposta: falta "versao": "${VERSAO_PLANO_FONTES}" (versão do contrato). Peça à IA para seguir exatamente o formato do pedido.`)
  if (!Array.isArray(j.provas) || !Array.isArray(j.filtros)) return falha('Faltam as listas "provas" e "filtros" no JSON (elas podem estar vazias, mas precisam existir).')
  if (j.provas.length > LIMITES_PLANO.provas || j.filtros.length > LIMITES_PLANO.filtros) return falha('A resposta trouxe itens demais para ler com segurança. Peça à IA uma lista menor.')

  const bloqueios: Bloqueio[] = []
  const avisos: Bloqueio[] = []
  const erros: string[] = []
  const anoCorte = ano(alvo.dataCorte) ?? 9999
  const bancaAlvo = alvo.banca ? norm(alvo.banca) : null

  if (eObj(j.alvo)) {
    for (const c of [{ k: 'banca', nome: 'a banca', v: alvo.banca }, { k: 'orgao', nome: 'o órgão', v: alvo.orgao }, { k: 'cargo', nome: 'o cargo', v: alvo.cargo }] as const) {
      const r = compararCampoDoAlvo(c.nome, c.v, txtOuNulo(j.alvo[c.k]) ?? null, c.k === 'orgao')
      if (r.aviso) avisos.push(r.aviso)
    }
  } else avisos.push({ id: null, motivo: 'A resposta não repete o concurso; não dá para conferir se a IA entendeu o mesmo.', nivel: 'saber' })

  const ids = new Set<string>()
  const provas: ProvaPlanejada[] = []
  for (const [i, raw] of (j.provas as unknown[]).entries()) {
    const r = eObj(raw) ? raw : {}
    const id = txt(r.id) ?? ''
    const rot = id || `prova ${i + 1}`
    const nome = typeof r.concurso === 'string' && r.concurso.trim() ? r.concurso.trim().slice(0, 120) : undefined
    const bloquear = (m: string) => bloqueios.push({ id: rot, motivo: m, nome })
    if (!eObj(raw)) { bloquear('Esta entrada veio com formato inválido.'); continue }
    if (!id) { bloquear('Veio sem código de identificação.'); continue }
    if (ids.has(id)) { bloquear('Repetiu o código de outra entrada (identificador repetido).'); continue }
    ids.add(id)
    const u = universos(r.universos)
    const data = dataDeAplicacao(r.dataAplicacao)
    const urlF = r.urlFonte == null ? null : urlHttpSegura(r.urlFonte)
    const urlP = r.urlProva == null ? null : urlHttpSegura(r.urlProva)
    const urlG = r.urlGabarito == null ? null : urlHttpSegura(r.urlGabarito)
    const concurso = txt(r.concurso), orgao = txt(r.orgao), banca = txt(r.banca), cargo = txt(r.cargo), just = txt(r.justificativa)
    if (!u) { bloquear('Não disse para que uso serve (use U1, U2 e/ou U3, sem repetir).'); continue }
    if (concurso === null || orgao === null || banca === null || cargo === null || just === null) { bloquear('Campos de texto ausentes ou grandes demais.'); continue }
    if (r.prioridade !== 'essencial' && r.prioridade !== 'ampliada') { bloquear('Prioridade inválida (use essencial ou ampliada).'); continue }
    if (!['alta', 'media', 'baixa', 'desconhecida'].includes(r.similaridade as string)) { bloquear('Similaridade inválida.'); continue }
    if (r.status !== 'verificada' && r.status !== 'a-verificar') { bloquear('Status inválido.'); continue }
    if (data === undefined) { bloquear('Data de aplicação inválida (use AAAA-MM-DD, AAAA ou null).'); continue }
    if (r.urlFonte != null && !urlF) { bloquear('Endereço da fonte não é http(s) válido.'); continue }
    if (r.urlProva != null && !urlP) { bloquear('Endereço da prova não é http(s) válido.'); continue }
    if (r.urlGabarito != null && !urlG) { bloquear('Endereço do gabarito não é http(s) válido.'); continue }
    if (r.status === 'verificada' && !urlF) { bloquear('Marcada como verificada, mas sem endereço de evidência.'); continue }
    const a = data ? Number(data.slice(0, 4)) : null
    if (a !== null && (a > anoCorte || (data!.length === 10 && data! > alvo.dataCorte))) { bloquear(`Prova com data depois da data de corte (${alvo.dataCorte}): não existe ainda.`); continue }
    if (u.includes('U3') && !bancaAlvo) avisos.push({ id: rot, nome, motivo: 'Banca do concurso desconhecida: a prova só entra na tendência da banca (U3) depois que você informar a banca.' })
    else if (u.includes('U3') && norm(banca) !== bancaAlvo) {
      if (u.length === 1) { bloquear(`Outra banca (${banca}) não representa a tendência da banca do seu concurso (U3).`); continue }
      avisos.push({ id: rot, nome, motivo: `Outra banca (${banca}): serve à composição e ao perfil de assuntos, mas não à tendência da banca (U3).` })
      u.splice(u.indexOf('U3'), 1)
    }
    if (data === null) avisos.push({ id: rot, nome, motivo: 'Sem data de aplicação confirmada.' })
    provas.push({ id, concurso, orgao, banca, cargo, dataAplicacao: data, universos: u, prioridade: r.prioridade, similaridade: r.similaridade as ProvaPlanejada['similaridade'], justificativa: just, status: r.status, urlFonte: urlF, urlProva: urlP, urlGabarito: urlG })
  }

  const filtros: FiltroPlanejado[] = []
  for (const [i, raw] of (j.filtros as unknown[]).entries()) {
    const r = eObj(raw) ? raw : {}
    const id = txt(r.id) ?? ''
    const rot = id || `filtro ${i + 1}`
    const nome = typeof r.serie === 'string' && r.serie.trim() ? r.serie.trim().slice(0, 120) : undefined
    const bloquear = (m: string) => bloqueios.push({ id: rot, motivo: m, nome })
    if (!eObj(raw)) { bloquear('Esta entrada veio com formato inválido.'); continue }
    if (!id) { bloquear('Veio sem código de identificação.'); continue }
    if (ids.has(id)) { bloquear('Repetiu o código de outra entrada (identificador repetido).'); continue }
    ids.add(id)
    const u = universos(r.universos)
    const serie = txt(r.serie), just = txt(r.justificativa)
    const bancas = lista(r.bancas), inc = lista(r.orgaosIncluir), exc = lista(r.orgaosExcluir), cargos = lista(r.cargosAreas), exp = lista(r.exportacoes)
    if (!u) { bloquear('Não disse para que uso serve (composição da prova, perfil de assuntos ou tendência da banca).'); continue }
    if (serie === null || just === null || !bancas || !inc || !exc || !cargos || !exp) { bloquear('Faltam campos ou algum veio em formato errado.'); continue }
    if (r.prioridade !== 'essencial' && r.prioridade !== 'ampliada') { bloquear('Prioridade inválida (use essencial ou ampliada).'); continue }
    const ai = r.anoInicio, af = r.anoFim
    if (!Number.isInteger(ai) || !Number.isInteger(af) || (ai as number) < 1990 || (af as number) < (ai as number) || (af as number) - (ai as number) > 15) { bloquear('Período inválido: use anos inteiros, com o início antes do fim.'); continue }
    if ((af as number) > anoCorte) { bloquear(`Período depois da data de corte (${alvo.dataCorte}).`); continue }
    if (r.escopo !== 'completo' && r.escopo !== 'restrito') { bloquear('Não disse se o filtro é de prova completa ou restrita.'); continue }
    if (typeof r.incluirAnuladas !== 'boolean' || typeof r.semFiltroDesempenho !== 'boolean') { bloquear('Faltam "incluirAnuladas" e "semFiltroDesempenho".'); continue }
    if (!['disjunta-declarada', 'a-verificar', 'sobreposta'].includes(r.sobreposicao as string)) { bloquear('Não disse se este filtro repete questões de outras fontes.'); continue }
    if (r.status !== 'proposto' && r.status !== 'a-verificar') { bloquear('Status inválido.'); continue }
    if (!r.incluirAnuladas) { bloquear('O filtro deixa de fora as questões anuladas, mas elas contam na frequência dos assuntos. Peça à IA para incluí-las.'); continue }
    if (!r.semFiltroDesempenho) { bloquear('O filtro usa seu desempenho pessoal (erradas, resolvidas, favoritas), que não mede a banca. Peça um filtro sem isso.'); continue }
    if (r.sobreposicao === 'sobreposta') { bloquear('Repete questões de outra fonte: somar as duas contaria a mesma questão duas vezes (sobreposta).'); continue }
    if (u.includes('U1') && r.escopo !== 'completo') { bloquear('Para a composição da prova (U1) o filtro precisa ser de prova completa; um filtro restrito não mede a composição.'); continue }
    if (!(exp.includes('materia-assunto') && exp.includes('concurso-provas'))) { bloquear('Faltam as duas árvores do mesmo filtro: “Matéria e assunto” e “Concurso e provas”.'); continue }
    let uu = u
    if (u.includes('U3')) {
      if (!bancaAlvo) { avisos.push({ id: rot, nome, motivo: 'Banca desconhecida: a tendência da banca (U3) fica pendente até você informar a banca do concurso.' }) }
      else if (bancas.length === 0 || bancas.some((b) => norm(b) !== bancaAlvo)) {
        if (u.length === 1) { bloquear('A tendência da banca (U3) só aceita a banca do seu concurso, e só ela.'); continue }
        uu = u.filter((x) => x !== 'U3')
        avisos.push({ id: rot, nome, motivo: 'Este filtro mistura outras bancas, então não serve à tendência da banca (U3). Ele continua para os outros usos.' })
      }
    }
    if (r.sobreposicao === 'a-verificar') avisos.push({ id: rot, nome, motivo: 'Pode repetir questões de outras fontes. Confira ao importar e não some antes de conferir.' })
    if (r.sobreposicao === 'disjunta-declarada') avisos.push({ id: rot, nome, nivel: 'saber', motivo: 'A IA diz que não repete questões de outras fontes, mas o app não consegue garantir isso. Confira ao importar.' })
    filtros.push({ id, serie, universos: uu, prioridade: r.prioridade, anoInicio: ai as number, anoFim: af as number, bancas, orgaosIncluir: inc, orgaosExcluir: exc, cargosAreas: cargos, escopo: r.escopo, incluirAnuladas: true, semFiltroDesempenho: true, exportacoes: exp, sobreposicao: r.sobreposicao as FiltroPlanejado['sobreposicao'], justificativa: just, status: r.status })
  }

  const lacunas: Lacuna[] = []
  for (const l of Array.isArray(j.lacunas) ? (j.lacunas as unknown[]).slice(0, LIMITES_PLANO.lacunas) : []) {
    if (!eObj(l)) continue
    const m = txt(l.motivo), ac = txt(l.acao)
    if (m === null || ac === null) continue
    lacunas.push({ universo: l.universo === 'U1' || l.universo === 'U2' || l.universo === 'U3' ? l.universo : null, motivo: m, acao: ac })
  }
  if (!bancaAlvo && !lacunas.some((l) => l.universo === 'U3')) lacunas.push({ universo: 'U3', motivo: 'Banca do concurso ainda não informada.', acao: 'Confirme a banca no edital; sem ela a tendência da banca não pode ser concluída.' })
  const observacoes = Array.isArray(j.observacoes) ? (j.observacoes as unknown[]).filter((x): x is string => typeof x === 'string' && x.length <= LIMITES_PLANO.campo).slice(0, LIMITES_PLANO.observacoes) : []
  return { ok: erros.length === 0, erros, bloqueios, avisos, plano: { provas, filtros, lacunas, observacoes } }
}

// ---------------------------------------------------------------- lista única de coleta

export type EtapaDaColeta = 'a-baixar' | 'baixado' | 'importado' | 'descartado' | 'a-verificar'
export type SituacaoNoInventario = 'ja-importada' | 'possivel-duplicidade' | 'pendente'

export interface ItemDeColeta {
  /** Chave de identidade: a mesma prova (ou o mesmo filtro e ano) é um só item, com vários selos. */
  chave: string
  tipo: 'prova' | 'filtro'
  titulo: string
  ano: number | null
  universos: Universo[]
  prioridade: 'essencial' | 'ampliada'
  situacao: SituacaoNoInventario
  verificacao: 'verificada' | 'a-verificar'
  prova?: ProvaPlanejada
  filtro?: FiltroPlanejado
  receita?: string
}

/** Um filtro com vários anos vira um par de árvores por ano (nunca um filtro por prova). */
export function filtroPorAno(f: FiltroPlanejado): FiltroPlanejado[] {
  const out: FiltroPlanejado[] = []
  for (let a = f.anoInicio; a <= f.anoFim; a++) out.push({ ...f, id: f.anoInicio === f.anoFim ? f.id : `${f.id}-${a}`, anoInicio: a, anoFim: a })
  return out
}

export function receitaDoFiltro(f: FiltroPlanejado): string {
  const val = (v: string[], vazio = 'qualquer') => (v.length ? v.join('; ') : vazio)
  const anos = f.anoInicio === f.anoFim ? String(f.anoInicio) : `${f.anoInicio} a ${f.anoFim}`
  return [
    `Filtro: ${f.serie}`,
    `Serve para: ${f.universos.map((u) => NOME_UNIVERSO[u]).join('; ')}.`,
    '',
    'Preencha o filtro de questões do Tec nesta ordem (os nomes dos campos podem variar um pouco):',
    `1. Banca: ${val(f.bancas)}`,
    `2. Órgão: ${f.orgaosIncluir.length ? `incluir ${f.orgaosIncluir.join('; ')}` : 'qualquer'}${f.orgaosExcluir.length ? `; excluir ${f.orgaosExcluir.join('; ')}` : ''}`,
    `3. Ano de aplicação: ${anos}`,
    `4. Cargo, área ou especialidade: ${val(f.cargosAreas)}`,
    `5. Prova: ${f.escopo === 'completo' ? 'completa, com todas as matérias' : 'restrita, como a IA descreveu'}`,
    '6. Questões anuladas: incluir todas (elas contam na frequência dos assuntos).',
    '',
    'Não use nenhum filtro do seu desempenho pessoal (erradas, resolvidas, favoritas).',
    'Depois copie as DUAS árvores do mesmo filtro e período: “Matéria e assunto” e “Concurso e provas”, e cole as duas na tarefa.',
    f.sobreposicao === 'sobreposta' ? '' : `Atenção: ${f.sobreposicao === 'a-verificar' ? 'este filtro pode repetir questões de outras fontes; confira ao importar e não some antes de conferir' : 'a IA diz que este filtro não repete questões de outras fontes, mas o app não garante; confira ao importar'}.`,
  ].filter((x, n, a) => x !== '' || (a[n - 1] !== '' && n < a.length - 1)).join('\n')
}

export function consolidarColeta(plano: PlanoDeFontes, inv: Inventario): ItemDeColeta[] {
  const mapa = new Map<string, ItemDeColeta>()
  const pr = { essencial: 0, ampliada: 1 }
  for (const p of plano.provas) {
    const a = p.dataAplicacao ? Number(p.dataAplicacao.slice(0, 4)) : null
    const chave = `prova|${norm(p.orgao)}|${norm(p.banca)}|${a ?? '?'}|${norm(p.concurso)}`
    const ja = inv.provas.some((q) => norm(q.concurso) === norm(p.concurso) && ano(q.data) === a && a !== null)
    const dup = !ja && a !== null && inv.provas.some((q) => norm(q.orgao) === norm(p.orgao) && norm(q.banca) === norm(p.banca) && ano(q.data) === a)
    const antigo = mapa.get(chave)
    if (antigo) {
      antigo.universos = UNIVERSOS.filter((u) => antigo.universos.includes(u) || p.universos.includes(u))
      if (pr[p.prioridade] < pr[antigo.prioridade]) antigo.prioridade = p.prioridade
      continue
    }
    mapa.set(chave, { chave, tipo: 'prova', titulo: `${p.concurso} — ${p.orgao} (${p.banca}${a ? `, ${a}` : ''})`, ano: a, universos: [...p.universos], prioridade: p.prioridade, situacao: ja ? 'ja-importada' : dup ? 'possivel-duplicidade' : 'pendente', verificacao: p.status, prova: p })
  }
  for (const f0 of plano.filtros) {
    for (const f of filtroPorAno(f0)) {
      const chave = `filtro|${norm(f.serie)}|${f.anoInicio}`
      const ja = inv.series.some((s) => norm(s.rotulo) === norm(f.serie) && s.periodos.some((p) => p.startsWith(String(f.anoInicio))))
      const antigo = mapa.get(chave)
      if (antigo) { antigo.universos = UNIVERSOS.filter((u) => antigo.universos.includes(u) || f.universos.includes(u)); continue }
      mapa.set(chave, { chave, tipo: 'filtro', titulo: `Filtro "${f.serie}" — ${f.anoInicio}`, ano: f.anoInicio, universos: [...f.universos], prioridade: f.prioridade, situacao: ja ? 'ja-importada' : 'pendente', verificacao: f.status === 'proposto' ? 'a-verificar' : 'a-verificar', filtro: f, receita: receitaDoFiltro(f) })
    }
  }
  return [...mapa.values()].sort((a, b) => pr[a.prioridade] - pr[b.prioridade] || (b.ano ?? 0) - (a.ano ?? 0) || a.titulo.localeCompare(b.titulo))
}

/** Etapa inicial de cada item: já importado vem da identidade real; o resto começa "a baixar/criar" (ou a verificar). */
export const etapaInicial = (i: ItemDeColeta): EtapaDaColeta => (i.situacao === 'ja-importada' ? 'importado' : i.situacao === 'possivel-duplicidade' || i.verificacao === 'a-verificar' ? 'a-verificar' : 'a-baixar')

/** Quantos itens faltam por universo (ignora importados e descartados), para os cartões. */
export function resumoPorUniverso(itens: ItemDeColeta[], etapas: Record<string, EtapaDaColeta>): Record<Universo, { total: number; faltam: number }> {
  const r = { U1: { total: 0, faltam: 0 }, U2: { total: 0, faltam: 0 }, U3: { total: 0, faltam: 0 } }
  for (const i of itens) {
    const e = etapas[i.chave] ?? etapaInicial(i)
    for (const u of i.universos) { r[u].total++; if (e !== 'importado' && e !== 'descartado') r[u].faltam++ }
  }
  return r
}
