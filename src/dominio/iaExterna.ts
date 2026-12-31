// "IA por fora": o app monta um prompt para colar no ChatGPT, Claude ou Gemini junto
// com o PDF do edital (e, se quiser, as últimas provas). A IA responde num JSON que
// o app confere e usa para preencher o assistente inteiro: matérias, itens, quadro de
// provas, incidência, data da prova e regras da Nota simulada.
import type { RegraBloco, RegrasNota } from './tipos'
import { codigoDoItem, semAcento, type ItemRascunho, type MateriaRascunho, type Rascunho } from './importacao'
import { nomeDoBloco } from './notaSimulada'
import { chaveItem, fichaVazia, normalizarData, type ProvaRascunho } from './provasAnteriores'

// ---------------------------------------------------------------- prompt do edital

export interface ContextoPrompt {
  concurso: string
  banca: string
  cargo: string
}

export function promptEditalExterno(c: ContextoPrompt): string {
  const sabido = [
    c.concurso.trim() && `Concurso: ${c.concurso.trim()}`,
    c.banca.trim() && `Banca: ${c.banca.trim()}`,
    c.cargo.trim() && `Meu cargo: ${c.cargo.trim()}`,
  ].filter(Boolean)
  return `Você vai ler o edital de um concurso público brasileiro que eu anexei (PDF ou texto) e devolver tudo o que meu app de estudos precisa, num JSON.
${sabido.length ? `\n${sabido.join('\n')}\n` : ''}
O QUE FAZER
1. Ache o conteúdo programático ${c.cargo.trim() ? 'do meu cargo' : 'do cargo (se houver vários cargos, pergunte qual é o meu antes de responder)'}. Ignore o conteúdo de outros cargos.
2. Liste as matérias com os itens do edital, na ordem do edital. ATENÇÃO, SEPARE AS MATÉRIAS: uma disciplina do edital pode juntar várias matérias de estudo num texto corrido, com subtítulos no formato "Subtítulo: conteúdo;" (é o caso típico de "Tecnologia da Informação", que traz Banco de Dados, Redes de computadores, Sistemas Operacionais, Segurança da informação, Programação, Engenharia de Software, Governança de TI, Nuvem, Business Intelligence etc.). Nesses casos NÃO crie uma matéria só com o nome da disciplina: cada subtítulo que é uma área de estudo própria vira uma matéria (nome = o subtítulo, itens = o conteúdo dele). Percorra o texto inteiro, de ponta a ponta, sem deixar nenhum subtítulo de fora nem juntar dois numa matéria só. Subtítulo muito pequeno ou que é só um detalhe de outro (ex.: "Acesso a banco de dados" dentro de Programação) fica como item da matéria a que pertence. O nome da disciplina original não vira matéria (se quiser registrar, use o "bloco" só quando for o grupo do quadro de provas). Copie o texto de cada item como está, um item por assunto. Item que tem subitens: os subitens vão com "nivel": 2.
3. Ache o quadro de provas: quantas questões e qual o peso de cada matéria (ou de cada bloco) na prova objetiva.
4. Ache as regras de aprovação da prova objetiva: como a nota é calculada, se uma errada anula uma certa, a nota mínima geral, a mínima de cada bloco e o corte das cotas.
5. Para cada item, dê uma "relevancia" de 0 a 5: o quanto essa banca costuma cobrar esse assunto nesse tipo de cargo (5 = cai sempre, 0 = quase nunca).
6. Se eu também anexei provas anteriores, liste cada prova em "provas" (concurso, órgão, cargo, banca, data, total de questões da prova objetiva, questões anuladas e a fonte) e, em cada item, ponha em "questoesPorProva" quantas questões cada prova cobrou nele, na mesma ordem de "provas". Ligue cada questão a UM item só, nunca conte a mesma questão em dois itens, e conte também a questão anulada (a banca a cobrou), uma vez só. Dado da prova que você não achar, deixe em branco: não invente. Sem provas anexadas, "provas" fica [] e "questoesPorProva" fica [].

REGRAS DO JSON
- "bloco": o grupo da matéria no edital ("Conhecimentos Gerais", "Conhecimentos Específicos", "Discursiva"…). Se o edital não agrupa, use "".
- Regra geral: o que o edital NÃO traz explicitamente vai como null (ou fica de fora). Ausente nunca é 0, e você nunca deve presumir um total de prova (como 60 questões) nem dividir questões por matéria pela quantidade de itens. Zero só se o edital disser que é zero.
- "questoes": nº de questões da matéria na prova objetiva; null se o edital só dá o total do bloco ou não diz. Quando você separou uma disciplina em várias matérias (regra 2) e o edital dá as questões só da disciplina inteira, use null em todas elas: nunca repita o total da disciplina em cada matéria nem o divida igualmente. Se der o número, ele deve constar no edital; na dúvida, use null (o app prevê pelas provas e marca como previsão).
- "regras.blocos[].questoes": total oficial do bloco, só se constar no edital; senão null.
- "peso": peso de cada questão da matéria (1, 2…). Sem peso no edital, use 1.
- "orgao" (quem abre o concurso), "banca" (quem aplica a prova), "cargo" e "area" (área ou especialidade do cargo): só o que o edital diz; o que não constar vai como "". Não invente.
- "dataProva": AAAA-MM-DD, ou "" se ainda não tem data.
- "provas[].data": AAAA-MM-DD (ou só AAAA se for o que a prova diz); "totalQuestoes" e "anuladas": números, ou null/0 se não achar.
- "regras.formula": "blocos" quando a nota é a média ponderada das notas de cada bloco (comum na FCC); "pontos" quando é a soma de acertos × peso (Cebraspe, FGV, Vunesp…).
- "regras.erradaAnulaCerta": true só se uma errada anula uma certa (Cebraspe, certo/errado).
- "regras.notaMinima" e "minimo" dos blocos: na escala de 0 a 10. Se o edital pede 60% dos pontos, escreva 6. Sem mínimo, null.
- "regras.cota": corte próprio de cota (PcD, negros…) na mesma escala, ou null.
- Redação ou prova discursiva: só entra em "materias" se o edital listar conteúdo para ela, com "bloco": "Discursiva".

Responda SOMENTE com o JSON abaixo, preenchido, dentro de um bloco \`\`\`json. Sem comentários antes ou depois.

\`\`\`json
{
  "concurso": "TRT 4 – Analista Judiciário – Tecnologia da Informação",
  "banca": "FCC",
  "orgao": "TRT da 4ª Região",
  "cargo": "Analista Judiciário – Apoio Especializado – Tecnologia da Informação",
  "area": "Tecnologia da Informação",
  "dataProva": "2027-03-14",
  "provas": [
    { "concurso": "TRT 4 2022", "orgao": "TRT da 4ª Região", "cargo": "Analista Judiciário – TI", "banca": "FCC", "data": "2022-05-08", "totalQuestoes": 60, "anuladas": 0, "fonte": "prova em PDF" }
  ],
  "materias": [
    {
      "nome": "Língua Portuguesa",
      "bloco": "Conhecimentos Gerais",
      "questoes": 10,
      "peso": 1,
      "itens": [
        { "texto": "Compreensão e interpretação de textos", "nivel": 1, "relevancia": 5, "questoesPorProva": [3] },
        { "texto": "Ortografia oficial", "nivel": 1, "relevancia": 2, "questoesPorProva": [1] },
        { "texto": "Acentuação gráfica", "nivel": 2, "relevancia": 1, "questoesPorProva": [0] }
      ]
    }
  ],
  "regras": {
    "formula": "blocos",
    "erradaAnulaCerta": false,
    "notaMinima": 6,
    "cota": null,
    "blocos": [
      { "nome": "Conhecimentos Gerais", "questoes": 20, "peso": 1, "minimo": 4 },
      { "nome": "Conhecimentos Específicos", "questoes": 40, "peso": 3, "minimo": 5 }
    ]
  }
}
\`\`\`
`
}

// ---------------------------------------------------------------- leitura da resposta

export interface RespostaEdital {
  rascunho: Rascunho
  cargo: string
  /** Órgão e área do cargo, se a IA os trouxe (opcionais: respostas antigas não têm). Vazio = a resposta não disse. */
  orgao?: string
  area?: string
  /** Regras da Nota simulada; null quando a resposta não trouxe. */
  regras: Partial<RegrasNota> | null
  /** O que veio torto mas deu para usar (ajustado ou deixado de fora). */
  avisos: string[]
}

export type LeituraEdital = { ok: true; resposta: RespostaEdital } | { ok: false; erros: string[] }

export type Obj = Record<string, unknown>
export const ehObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const chave = (k: string) => semAcento(k).replace(/[^a-z0-9]/g, '')

/** Campo de um objeto, sem ligar para acento, maiúsculas ou "_" ("matérias", "Materias", "data_prova"). */
export function campo(o: Obj, ...nomes: string[]): unknown {
  const alvo = new Set(nomes.map(chave))
  for (const [k, v] of Object.entries(o)) if (alvo.has(chave(k))) return v
  return undefined
}

export const texto = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : typeof v === 'number' ? String(v) : '')

/** Número a partir de 6, "6", "6,5" ou "60%"; undefined = não veio; NaN = veio inválido. */
export function numero(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  if (typeof v === 'string') {
    const m = v.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*(%?)$/)
    if (!m) return NaN
    const n = Number(m[1].replace(',', '.'))
    return m[2] ? n / 10 : n // 60% → 6 (escala 0 a 10)
  }
  return NaN
}

/** Tira cercas de código e texto em volta, e conserta vírgula sobrando e aspas curvas. */
export function extrairJson(bruto: string): { json: unknown } | { erro: string } {
  let t = bruto.replace(/^﻿/, '').trim()
  const cercas = [...t.matchAll(/```(?:json|JSON)?[ \t]*\n([\s\S]*?)```/g)].map((m) => m[1]).filter((c) => c.includes('{'))
  if (cercas.length) t = cercas.reduce((a, b) => (b.length > a.length ? b : a))
  const ini = t.indexOf('{')
  const fim = t.lastIndexOf('}')
  if (ini < 0 || fim <= ini)
    return { erro: 'Não achei o JSON na resposta. Copie a resposta inteira da IA: o bloco que começa com { e termina com }.' }
  t = t.slice(ini, fim + 1)
  const tentar = (s: string): { json: unknown } | { falha: string } => {
    try {
      return { json: JSON.parse(s) as unknown }
    } catch (e) {
      return { falha: e instanceof Error ? e.message : String(e) }
    }
  }
  let r = tentar(t)
  if ('json' in r) return r
  const consertado = t.replace(/[“”]/g, '"').replace(/,(\s*[}\]])/g, '$1')
  r = tentar(consertado)
  if ('json' in r) return r
  const pos = Number(r.falha.match(/position (\d+)/)?.[1] ?? NaN)
  const onde = Number.isFinite(pos) ? ` perto da linha ${consertado.slice(0, pos).split('\n').length}` : ''
  const cortado = !/\}\s*$/.test(bruto.replace(/```\s*$/, '').trim()) || /Unexpected end/i.test(r.falha)
  return {
    erro: cortado
      ? `O JSON parece cortado${onde}: a resposta da IA acabou no meio. Peça na IA “continue de onde parou” e cole as duas partes juntas, ou peça para refazer só com o JSON.`
      : `O JSON está quebrado${onde}. Peça na IA: “refaça a resposta só com o JSON, válido, sem comentários”.`,
  }
}

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/
function lerData(v: unknown, avisos: string[]): string {
  const t = texto(v)
  if (!t) return ''
  if (DATA_ISO.test(t) && !Number.isNaN(Date.parse(t))) return t
  const br = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`
  avisos.push(`A data da prova “${t}” não está no formato AAAA-MM-DD; ficou sem data (pré-edital). Ajuste no primeiro passo.`)
  return ''
}

const MAX_LISTA = 12

/** Confere a resposta da IA e monta o rascunho do assistente. Erros impedem; avisos só informam. */
export function lerRespostaEdital(bruto: string): LeituraEdital {
  if (!bruto.trim()) return { ok: false, erros: ['Cole a resposta da IA na caixa.'] }
  const x = extrairJson(bruto)
  if ('erro' in x) return { ok: false, erros: [x.erro] }
  if (!ehObj(x.json)) return { ok: false, erros: ['A resposta precisa ser um objeto JSON { … } com a lista "materias".'] }
  const raiz = x.json
  const erros: string[] = []
  const avisos: string[] = []

  const lista = campo(raiz, 'materias', 'disciplinas')
  if (!Array.isArray(lista)) return { ok: false, erros: ['Falta a lista "materias" na resposta. Confira se colou a resposta inteira.'] }
  if (!lista.length) return { ok: false, erros: ['A lista "materias" veio vazia. Confira se a IA achou o conteúdo programático do seu cargo.'] }

  const provasLidas = lerProvas(campo(raiz, 'provas', 'provasAnteriores'), avisos)
  const materias: MateriaRascunho[] = []
  for (const [k, bruta] of lista.entries()) {
    const rotulo = `Matéria ${k + 1}`
    if (!ehObj(bruta)) {
      erros.push(`${rotulo}: não é um objeto { "nome": …, "itens": [ … ] }.`)
      continue
    }
    const nome = texto(campo(bruta, 'nome', 'materia', 'disciplina'))
    if (!nome) {
      erros.push(`${rotulo}: falta o "nome".`)
      continue
    }
    const qual = `${rotulo} (${nome})`
    const bloco = texto(campo(bruta, 'bloco', 'grupo'))

    let questoes: number | null = null
    const q = numero(campo(bruta, 'questoes', 'qtdQuestoes', 'numeroDeQuestoes'))
    if (q !== undefined) {
      if (Number.isNaN(q) || q < 0) avisos.push(`${qual}: "questoes" inválido; ficou em branco no quadro de provas.`)
      else questoes = Math.round(q)
    }
    let peso = /espec[íi]fic/i.test(bloco) ? 2 : 1
    const p = numero(campo(bruta, 'peso'))
    if (p !== undefined) {
      if (Number.isNaN(p) || p <= 0 || p > 10) avisos.push(`${qual}: "peso" inválido; usei ${peso}.`)
      else peso = p
    }

    const itensBrutos = campo(bruta, 'itens', 'topicos', 'assuntos')
    if (!Array.isArray(itensBrutos) || !itensBrutos.length) {
      erros.push(`${qual}: sem "itens". Toda matéria precisa da lista de itens do edital.`)
      continue
    }
    const itens: ItemRascunho[] = []
    const lerItem = (it: unknown, ondeItem: string, nivelPai: number) => {
      if (typeof it === 'string') {
        if (it.trim()) itens.push({ texto: texto(it), nivel: nivelPai, relev: null, incid: 0 })
        return
      }
      if (!ehObj(it)) {
        avisos.push(`${qual}, ${ondeItem}: não é texto nem objeto; ficou de fora.`)
        return
      }
      const t = texto(campo(it, 'texto', 'item', 'nome', 'assunto'))
      if (!t) {
        avisos.push(`${qual}, ${ondeItem}: sem "texto"; ficou de fora.`)
        return
      }
      const nv = numero(campo(it, 'nivel'))
      const nivel = nv !== undefined && Number.isInteger(nv) && nv >= 1 && nv <= 4 ? nv : nivelPai
      let relev: number | null = null
      const rv = numero(campo(it, 'relevancia', 'relev'))
      if (rv !== undefined) {
        if (Number.isNaN(rv)) avisos.push(`${qual}, ${ondeItem}: "relevancia" não é número; ficou sem.`)
        else {
          relev = Math.min(5, Math.max(0, Math.round(rv)))
          if (relev !== rv) avisos.push(`${qual}, ${ondeItem}: relevância ${rv} virou ${relev} (vai de 0 a 5).`)
        }
      }
      let incid = 0
      const iv = numero(campo(it, 'questoesProvas', 'incidencia', 'questoesNasProvas'))
      if (iv !== undefined) {
        if (Number.isNaN(iv) || iv < 0) avisos.push(`${qual}, ${ondeItem}: "questoesProvas" inválido; contei 0.`)
        else incid = Math.round(iv)
      }
      // questões por prova: cada uma vai para a prova de onde veio; o total do item é a soma delas
      const porProva = campo(it, 'questoesPorProva', 'porProva')
      if (Array.isArray(porProva) && provasLidas.length) {
        let soma = 0
        porProva.slice(0, provasLidas.length).forEach((v, j) => {
          const q = numero(v)
          if (q === undefined || q === 0) return
          if (Number.isNaN(q) || q < 0) {
            avisos.push(`${qual}, ${ondeItem}: "questoesPorProva" inválido na prova ${j + 1}; contei 0.`)
            return
          }
          const chave = chaveItem(nome, t)
          provasLidas[j].contagens[chave] = (provasLidas[j].contagens[chave] ?? 0) + Math.round(q)
          soma += Math.round(q)
        })
        if (porProva.length > provasLidas.length) avisos.push(`${qual}, ${ondeItem}: "questoesPorProva" tem mais números do que provas; os que sobraram ficaram de fora.`)
        incid = soma
      }
      itens.push({ texto: t, nivel, relev, incid })
      const subs = campo(it, 'subitens', 'filhos')
      if (Array.isArray(subs)) subs.forEach((s, j) => lerItem(s, `${ondeItem}.${j + 1}`, nivel + 1))
    }
    itensBrutos.forEach((it, j) => lerItem(it, `item ${j + 1}`, 1))
    if (!itens.length) {
      erros.push(`${qual}: nenhum item com texto.`)
      continue
    }

    const igual = materias.find((m) => semAcento(m.nome) === semAcento(nome))
    if (igual) {
      igual.itens.push(...itens)
      avisos.push(`“${nome}” apareceu duas vezes; juntei os itens numa matéria só.`)
      continue
    }
    materias.push({ nome, bloco, itens, questoes, peso })
  }

  const regras = lerRegras(campo(raiz, 'regras', 'regrasDeNota', 'pontuacao'), avisos, erros)

  if (erros.length) {
    const resto = erros.length - MAX_LISTA
    return { ok: false, erros: resto > 0 ? [...erros.slice(0, MAX_LISTA), `… e mais ${resto} problema(s).`] : erros }
  }

  const cargo = texto(campo(raiz, 'cargo'))
  const concurso = texto(campo(raiz, 'concurso')) || cargo
  return {
    ok: true,
    resposta: {
      rascunho: {
        concurso,
        banca: texto(campo(raiz, 'banca')),
        data: lerData(campo(raiz, 'dataProva', 'data', 'dataDaProva'), avisos),
        materias,
        ...(provasLidas.some((p) => Object.keys(p.contagens).length) ? { provas: provasLidas.filter((p) => Object.keys(p.contagens).length) } : {}),
      },
      cargo,
      orgao: texto(campo(raiz, 'orgao', 'órgão')),
      area: texto(campo(raiz, 'area', 'área', 'especialidade')),
      regras,
      avisos: avisos.length > MAX_LISTA ? [...avisos.slice(0, MAX_LISTA), `… e mais ${avisos.length - MAX_LISTA} aviso(s).`] : avisos,
    },
  }
}

/** Fichas das provas anteriores da resposta; dado que não veio fica em branco (nada é inventado). */
function lerProvas(v: unknown, avisos: string[]): ProvaRascunho[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) {
    avisos.push('"provas" não é uma lista; as provas ficaram sem ficha.')
    return []
  }
  return v.map((b, j) => {
    const ficha = fichaVazia()
    if (!ehObj(b)) {
      avisos.push(`Prova ${j + 1}: não é um objeto; ficou sem ficha.`)
      return { ...ficha, id: `ia-${j + 1}`, contagens: {} }
    }
    const dataBruta = texto(campo(b, 'data', 'dataDaProva'))
    const data = dataBruta ? normalizarData(dataBruta) : ''
    if (dataBruta && !data) avisos.push(`Prova ${j + 1}: data “${dataBruta}” não entendida; ficou sem data.`)
    const total = numero(campo(b, 'totalQuestoes', 'total', 'questoes'))
    const anuladas = numero(campo(b, 'anuladas', 'questoesAnuladas'))
    return {
      ...ficha,
      id: `ia-${j + 1}`,
      concurso: texto(campo(b, 'concurso', 'nome')),
      orgao: texto(campo(b, 'orgao', 'órgão')),
      cargo: texto(campo(b, 'cargo')),
      banca: texto(campo(b, 'banca')),
      data,
      total: total !== undefined && !Number.isNaN(total) && total > 0 ? Math.round(total) : null,
      anuladas: anuladas !== undefined && !Number.isNaN(anuladas) && anuladas > 0 ? Math.round(anuladas) : 0,
      fonte: texto(campo(b, 'fonte')) || 'IA',
      contagens: {},
    }
  })
}

/** Nota de 0 a 10 (aceita "60%"); null = sem. */
export function nota(v: unknown, onde: string, avisos: string[]): number | null {
  const n = numero(v)
  if (n === undefined) return null
  if (Number.isNaN(n) || n < 0) {
    avisos.push(`${onde} inválida; ficou sem.`)
    return null
  }
  if (n > 10 && n <= 100) {
    avisos.push(`${onde} ${n} parecia em %; usei ${n / 10} (escala de 0 a 10).`)
    return n / 10
  }
  if (n > 10) {
    avisos.push(`${onde} ${n} está fora da escala de 0 a 10; ficou sem.`)
    return null
  }
  return n
}

function lerRegras(v: unknown, avisos: string[], erros: string[]): Partial<RegrasNota> | null {
  if (v === undefined || v === null) return null
  if (!ehObj(v)) {
    erros.push('"regras" precisa ser um objeto { "formula": …, "blocos": [ … ] }.')
    return null
  }
  const r: Partial<RegrasNota> = {}
  const f = semAcento(texto(campo(v, 'formula')))
  if (f) {
    if (f.startsWith('bloco') || f.includes('media')) r.formula = 'blocos'
    else if (f.startsWith('ponto') || f.includes('soma')) r.formula = 'pontos'
    else avisos.push(`Regras: fórmula “${f}” desconhecida (use "blocos" ou "pontos"); ficou a atual.`)
  }
  const anula = campo(v, 'erradaAnulaCerta', 'anulaErrada')
  if (typeof anula === 'boolean') r.anulaErrada = anula
  else if (anula !== undefined && anula !== null) avisos.push('Regras: "erradaAnulaCerta" precisa ser true ou false; ficou o atual.')
  if (campo(v, 'notaMinima') !== undefined) r.notaMinima = nota(campo(v, 'notaMinima'), 'Regras: nota mínima', avisos)

  const cota = campo(v, 'cota')
  if (cota === null) r.cota = null
  else if (ehObj(cota)) {
    const n = nota(campo(cota, 'nota', 'corte'), 'Regras: nota da cota', avisos)
    r.cota = n === null ? null : { nome: texto(campo(cota, 'nome')) || 'Cota', nota: n }
  }

  const blocos = campo(v, 'blocos')
  if (Array.isArray(blocos)) {
    const out: Record<string, RegraBloco> = {}
    for (const [k, b] of blocos.entries()) {
      if (!ehObj(b)) continue
      const nome = texto(campo(b, 'nome', 'bloco'))
      if (!nome) {
        avisos.push(`Regras, bloco ${k + 1}: sem "nome"; ficou de fora.`)
        continue
      }
      const q = numero(campo(b, 'questoes'))
      const p = numero(campo(b, 'peso'))
      out[nomeDoBloco(nome)] = {
        questoes: q !== undefined && q > 0 ? Math.round(q) : null,
        peso: p !== undefined && p > 0 ? p : null,
        minimo: nota(campo(b, 'minimo', 'notaMinima'), `Regras, ${nome}: nota mínima`, avisos),
      }
    }
    r.blocos = out
  }
  return r
}

/** Resumo para mostrar depois de ler: "12 matérias, 340 itens, quadro em 10, …". */
export function resumoDaResposta(r: RespostaEdital): string {
  const ms = r.rascunho.materias
  const itens = ms.reduce((s, m) => s + m.itens.length, 0)
  const comQuadro = ms.filter((m) => m.questoes !== null).length
  const comRelev = ms.reduce((s, m) => s + m.itens.filter((i) => i.relev !== null).length, 0)
  const nasProvas = ms.reduce((s, m) => s + m.itens.reduce((t, i) => t + i.incid, 0), 0)
  const partes = [`${ms.length} matérias e ${itens} itens`]
  if (comQuadro) partes.push(`questões de ${comQuadro} matéria(s)`)
  if (comRelev) partes.push(`relevância de ${comRelev} itens`)
  if (nasProvas) partes.push(`${nasProvas} questões das provas anteriores`)
  if (r.rascunho.data) partes.push('a data da prova')
  if (r.regras) partes.push('as regras da nota')
  return partes.join(', ').replace(/, ([^,]*)$/, ' e $1')
}

// ---------------------------------------------------------------- resposta das provas anteriores

export interface ConferenciaContagens {
  /** Só as linhas boas, no formato "código: quantidade" (vai para lerContagens). */
  boas: string
  linhas: number
  questoes: number
  erros: string[]
  avisos: string[]
}

/**
 * Confere a resposta da IA às provas anteriores ("1.3: 4" por linha): linhas que não
 * estão no formato e códigos que não existem no edital.
 */
export function conferirContagens(bruto: string, materias: MateriaRascunho[]): ConferenciaContagens {
  const boas: string[] = []
  const ruins: string[] = []
  const inexistentes: string[] = []
  let questoes = 0
  for (const l of bruto.replace(/\r/g, '').split('\n')) {
    const t = l.trim().replace(/^[-*•]\s*/, '').replace(/\*\*/g, '')
    if (!t || /^```/.test(t) || /^(c[óo]digo|item)\s*[:|]/i.test(t)) continue
    const m = t.match(/^\[?(\d{1,3})\.(\d{1,3})\]?\s*[:;=\-–>|]+\s*(\d{1,5})\s*(?:quest(?:ão|ões|oes|ao))?\s*$/i)
    if (!m) {
      ruins.push(t)
      continue
    }
    const [mi, ii] = [Number(m[1]) - 1, Number(m[2]) - 1]
    const cod = `${m[1]}.${m[2]}`
    if (!materias[mi]?.itens[ii]) {
      inexistentes.push(materias[mi] ? `${cod} (${materias[mi].nome} tem ${materias[mi].itens.length} itens)` : `${cod} (não há matéria ${m[1]})`)
      continue
    }
    boas.push(`${codigoDoItem(mi, ii)}: ${m[3]}`)
    questoes += Number(m[3])
  }
  const erros: string[] = []
  const avisos: string[] = []
  const amostra = (xs: string[]) => xs.slice(0, 5).map((x) => `“${x.length > 60 ? x.slice(0, 60) + '…' : x}”`).join(', ') + (xs.length > 5 ? ` e mais ${xs.length - 5}` : '')
  if (!boas.length) {
    erros.push(
      ruins.length || inexistentes.length
        ? 'Nenhuma linha no formato “código: quantidade” com código do edital. Copie o prompt de novo (ele traz os códigos deste edital) e peça para a IA responder só nesse formato.'
        : 'Cole a resposta da IA na caixa.',
    )
  }
  if (ruins.length) avisos.push(`${ruins.length} linha(s) fora do formato “código: quantidade” ficaram de fora: ${amostra(ruins)}.`)
  if (inexistentes.length) avisos.push(`${inexistentes.length} código(s) não existem neste edital e ficaram de fora: ${amostra(inexistentes)}. Se você mudou a árvore depois de copiar o prompt, copie de novo.`)
  return { boas: boas.join('\n'), linhas: boas.length, questoes, erros: boas.length ? [] : erros, avisos }
}
