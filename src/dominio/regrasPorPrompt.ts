// Regras do edital por prompt: o app gera um prompt para qualquer IA ler o edital e
// responder como a pontuação é feita; a resposta colada vira uma prévia do que muda
// nas regras da Nota simulada do plano. Nada é aplicado sem o usuário ver a prévia,
// e o que a IA não achar no edital (null) não apaga o que já está preenchido.
import type { RegraBloco, RegrasNota } from './tipos'
import { campo, ehObj, extrairJson, nota, numero, texto } from './iaExterna'
import { nomeDoBloco, semAcentoNome } from './notaSimulada'

export interface ContextoRegras {
  concurso?: string
  banca?: string
  cargo?: string
  /** Blocos que o plano já usa (ajuda a IA a usar os mesmos nomes). */
  blocos: string[]
  /** Matérias do plano (só no "Por concurso"): a IA só preenche o nº de questões se o edital trouxer esse número. */
  materias?: string[]
}

export function promptRegrasDoEdital(c: ContextoRegras): string {
  const sabido = [
    c.concurso?.trim() && `Concurso: ${c.concurso.trim()}`,
    c.banca?.trim() && `Banca: ${c.banca.trim()}`,
    c.cargo?.trim() && `Meu cargo: ${c.cargo.trim()}`,
    c.materias?.length && `Matérias do meu app (use exatamente estes nomes em "materias"): ${c.materias.join('; ')}`,
    c.blocos.length && `Blocos que meu app já usa (use estes nomes quando o edital tiver os mesmos grupos): ${c.blocos.join('; ')}`,
  ].filter(Boolean)
  return `Você vai ler o edital de um concurso público brasileiro que eu anexei (PDF ou texto) e dizer COMO A PONTUAÇÃO DA PROVA OBJETIVA É FEITA, num JSON que meu app de estudos vai ler.
${sabido.length ? `\n${sabido.join('\n')}\n` : ''}
O QUE PROCURAR NO EDITAL (só a prova objetiva; ignore discursiva, títulos e outros cargos)
- Como a nota é calculada: média ponderada das notas de cada bloco ("blocos", comum na FCC) ou soma de acertos × peso ("pontos", Cebraspe, FGV, Vunesp…).
- Se uma questão errada anula uma certa (Cebraspe, certo/errado).
- Nota mínima geral para ser aprovado (ampla concorrência).
- Nota mínima de cada bloco, e quantas questões e qual peso cada bloco tem.
- Total de questões de cada bloco. Se, e SÓ se, o edital disser quantas questões tem CADA MATÉRIA, informe em "materias"; o mais comum é o edital trazer só o total do bloco, e então "materias" fica [].
- Corte próprio de cota (PcD, negros, indígenas, quilombolas), se o edital trouxer.

REGRAS
1. Para cada regra, copie em "trechos" o pedaço do edital que a sustenta, com o número do item ou da página (ex.: "item 10.4: …"). Sem trecho, não há regra.
2. O que o edital NÃO disser deve ser null (ou ficar de fora). Não suponha, não use o costume da banca e não complete com o que é "normal". Isso vale em especial para as questões por matéria. O número de questões por matéria é opcional: preencha "materias" só quando o edital trouxer esse número (com o trecho em "trechos.materias"); se trouxer apenas o total do bloco, deixe "materias": [] e não invente nem divida você mesmo (meu app prevê a divisão pelas provas anteriores e marca como previsão).
3. Notas na escala de 0 a 10. Se o edital pede 60% dos pontos, escreva 6; se pede 50 pontos de 100, escreva 5.
4. "formula": "blocos" ou "pontos". "erradaAnulaCerta": true ou false (null se o edital não diz).
5. "cota": { "nome": "PcD", "nota": 5 } ou null.
6. Se o edital tiver uma regra que não cabe nos campos acima (pontuação diferente por questão dentro do bloco, nota de corte por classificação, critério de desempate que muda a nota, bônus, redução de pontos por erro que não seja 1 errada anula 1 certa, etc.), descreva cada uma em "naoCalculaveis", em uma frase, com o item do edital. Meu app não sabe calcular essas.

Responda SOMENTE com o JSON abaixo, preenchido, dentro de um bloco \`\`\`json. Sem comentários antes ou depois.

\`\`\`json
{
  "formula": "blocos",
  "erradaAnulaCerta": false,
  "notaMinima": 6,
  "cota": null,
  "blocos": [
    { "nome": "Conhecimentos Gerais", "questoes": 20, "peso": 1, "minimo": 4 },
    { "nome": "Conhecimentos Específicos", "questoes": 40, "peso": 3, "minimo": 5 }
  ],
  "materias": [],
  "trechos": {
    "materias": { },
    "formula": "item 10.2: …",
    "erradaAnulaCerta": null,
    "notaMinima": "item 10.5: …",
    "cota": null,
    "blocos": { "Conhecimentos Gerais": "item 10.3: …", "Conhecimentos Específicos": "item 10.3: …" }
  },
  "naoCalculaveis": []
}
\`\`\`
`
}

export interface MudancaRegra {
  /** Texto curto do que muda: "Nota mínima geral". */
  rotulo: string
  antes: string
  depois: string
  trecho: string
}

export interface LeituraRegras {
  /** Só o que a resposta trouxe; o resto fica de fora para não apagar nada. */
  patch: Partial<RegrasNota>
  mudancas: MudancaRegra[]
  /** O que a resposta trouxe e já está igual no plano. */
  iguais: string[]
  /** O que o edital não disse (ficou como estava). */
  naoInformado: string[]
  /** Regras do edital que o app não sabe calcular. */
  naoCalculaveis: string[]
  avisos: string[]
  /** Questões por matéria que o edital informou (com trecho). Vazio = o edital só traz o total do bloco. */
  materias: { nome: string; questoes: number; trecho: string }[]
}

export type ResultadoRegras = { ok: true; leitura: LeituraRegras } | { ok: false; erros: string[] }

const nulo = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && !v.trim())
const fmt = (v: number | null) => (v === null ? 'sem' : String(v).replace('.', ','))
const fmtNum = (v: number | null) => (v === null ? 'em branco' : String(v).replace('.', ','))

function trechoDe(trechos: unknown, ...nomes: string[]): string {
  return ehObj(trechos) ? texto(campo(trechos, ...nomes)) : ''
}

/** Lê a resposta colada e compara com as regras atuais do plano. */
export function lerRegrasPorPrompt(bruto: string, atual: RegrasNota): ResultadoRegras {
  if (!bruto.trim()) return { ok: false, erros: ['Cole a resposta da IA na caixa.'] }
  const x = extrairJson(bruto)
  if ('erro' in x) return { ok: false, erros: [x.erro] }
  if (!ehObj(x.json)) return { ok: false, erros: ['A resposta precisa ser um objeto JSON { "formula": …, "blocos": [ … ] }.'] }
  // Aceita também a forma { "regras": { … } } do Importar edital.
  const interno = campo(x.json, 'regras')
  const raiz = ehObj(interno) ? { ...interno, trechos: campo(x.json, 'trechos') ?? campo(interno, 'trechos'), naoCalculaveis: campo(x.json, 'naoCalculaveis') ?? campo(interno, 'naoCalculaveis') } : x.json

  const avisos: string[] = []
  const patch: Partial<RegrasNota> = {}
  const mudancas: MudancaRegra[] = []
  const iguais: string[] = []
  const naoInformado: string[] = []
  const trechos = campo(raiz, 'trechos', 'evidencias')

  const registrar = (rotulo: string, antes: string, depois: string, trecho: string, igual: boolean) => {
    if (igual) iguais.push(rotulo)
    else mudancas.push({ rotulo, antes, depois, trecho })
  }

  // fórmula
  const f = campo(raiz, 'formula')
  if (nulo(f)) naoInformado.push('Como a nota é calculada')
  else {
    const t = texto(f).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const nova = t.startsWith('bloco') || t.includes('media') ? 'blocos' : t.startsWith('ponto') || t.includes('soma') ? 'pontos' : null
    if (!nova) avisos.push(`Fórmula “${texto(f)}” desconhecida (use "blocos" ou "pontos"); ficou a atual.`)
    else {
      const nome = (v: string) => (v === 'blocos' ? 'Média dos blocos pelo peso' : 'Soma de pontos')
      patch.formula = nova
      registrar('Como a nota é calculada', nome(atual.formula), nome(nova), trechoDe(trechos, 'formula'), nova === atual.formula)
    }
  }

  // errada anula certa
  const anula = campo(raiz, 'erradaAnulaCerta', 'anulaErrada')
  if (typeof anula === 'boolean') {
    patch.anulaErrada = anula
    const s = (b: boolean) => (b ? 'sim' : 'não')
    registrar('Uma errada anula uma certa', s(atual.anulaErrada), s(anula), trechoDe(trechos, 'erradaAnulaCerta', 'anulaErrada'), anula === atual.anulaErrada)
  } else {
    if (!nulo(anula)) avisos.push('"erradaAnulaCerta" precisa ser true ou false; ficou o atual.')
    naoInformado.push('Uma errada anula uma certa')
  }

  // nota mínima geral
  if (nulo(campo(raiz, 'notaMinima'))) naoInformado.push('Nota mínima geral')
  else {
    const n = nota(campo(raiz, 'notaMinima'), 'Nota mínima geral', avisos)
    if (n === null) naoInformado.push('Nota mínima geral')
    else {
      patch.notaMinima = n
      registrar('Nota mínima geral', fmt(atual.notaMinima), fmt(n), trechoDe(trechos, 'notaMinima'), n === atual.notaMinima)
    }
  }

  // cota
  const cota = campo(raiz, 'cota')
  if (ehObj(cota)) {
    const n = nota(campo(cota, 'nota', 'corte'), 'Nota da cota', avisos)
    if (n === null) naoInformado.push('Corte da cota')
    else {
      const nome = texto(campo(cota, 'nome')) || 'Cota'
      patch.cota = { nome, nota: n }
      const antes = atual.cota ? `${atual.cota.nome}: ${fmt(atual.cota.nota)}` : 'sem cota'
      registrar('Corte da cota', antes, `${nome}: ${fmt(n)}`, trechoDe(trechos, 'cota'), !!atual.cota && atual.cota.nome === nome && atual.cota.nota === n)
    }
  } else naoInformado.push('Corte da cota')

  // blocos: só mexe nos campos que vieram; o resto do bloco fica
  const blocos = campo(raiz, 'blocos')
  const trechosBlocos = ehObj(trechos) ? campo(trechos, 'blocos') : undefined
  if (Array.isArray(blocos)) {
    const out: Record<string, RegraBloco> = { ...atual.blocos }
    let mexeu = false
    for (const [k, b] of blocos.entries()) {
      if (!ehObj(b)) continue
      const bruto = texto(campo(b, 'nome', 'bloco'))
      if (!bruto) {
        avisos.push(`Bloco ${k + 1}: sem "nome"; ficou de fora.`)
        continue
      }
      const nome = nomeDoBloco(bruto)
      const antes: RegraBloco = out[nome] ?? { questoes: null, peso: null, minimo: null }
      const depois: RegraBloco = { ...antes }
      const q = numero(campo(b, 'questoes'))
      const p = numero(campo(b, 'peso'))
      const m = nulo(campo(b, 'minimo', 'notaMinima')) ? null : nota(campo(b, 'minimo', 'notaMinima'), `${nome}: nota mínima`, avisos)
      if (q !== undefined && !Number.isNaN(q) && q > 0) depois.questoes = Math.round(q)
      if (p !== undefined && !Number.isNaN(p) && p > 0) depois.peso = p
      if (m !== null) depois.minimo = m
      const trecho = ehObj(trechosBlocos) ? texto(campo(trechosBlocos, bruto, nome)) || texto(Object.entries(trechosBlocos).find(([kk]) => semAcentoNome(kk) === semAcentoNome(nome))?.[1]) : ''
      const campos: [string, number | null, number | null][] = [
        ['questões', antes.questoes, depois.questoes],
        ['peso', antes.peso, depois.peso],
        ['nota mínima', antes.minimo, depois.minimo],
      ]
      const difs = campos.filter(([, a, d]) => a !== d)
      if (difs.length) {
        mexeu = true
        mudancas.push({
          rotulo: `Bloco ${nome}`,
          antes: difs.map(([c, a]) => `${c} ${fmtNum(a)}`).join(', '),
          depois: difs.map(([c, , d]) => `${c} ${fmtNum(d)}`).join(', '),
          trecho,
        })
      } else iguais.push(`Bloco ${nome}`)
      out[nome] = depois
    }
    if (mexeu) patch.blocos = out
  } else naoInformado.push('Questões, peso e mínimo dos blocos')

  const materias: LeituraRegras['materias'] = []
  const lm = campo(raiz, 'materias')
  const trechosMat = ehObj(trechos) ? campo(trechos, 'materias') : undefined
  if (Array.isArray(lm)) {
    for (const m of lm) {
      if (!ehObj(m)) continue
      const nome = texto(campo(m, 'nome', 'materia'))
      const q = numero(campo(m, 'questoes'))
      if (!nome || q === undefined || Number.isNaN(q) || q <= 0) continue
      const trecho = ehObj(trechosMat) ? texto(campo(trechosMat, nome)) || texto(Object.entries(trechosMat).find(([kk]) => semAcentoNome(kk) === semAcentoNome(nome))?.[1]) : ''
      const proprio = texto(campo(m, 'trecho'))
      if (!trecho && !proprio) {
        avisos.push(`${nome}: a IA deu ${Math.round(q)} questões sem citar o trecho do edital; não vou usar (o app prevê pelas provas).`)
        continue
      }
      materias.push({ nome, questoes: Math.round(q), trecho: trecho || proprio })
    }
  }

  const nc = campo(raiz, 'naoCalculaveis', 'naoSuportadas')
  const naoCalculaveis = Array.isArray(nc) ? nc.map(texto).filter(Boolean) : []

  if (!mudancas.length && !iguais.length && !naoCalculaveis.length && !materias.length)
    return { ok: false, erros: ['A resposta não trouxe nenhuma regra que eu reconheça. Confira se colou o JSON inteiro e se a IA achou as regras no edital.'] }
  return { ok: true, leitura: { patch, mudancas, iguais, naoInformado, naoCalculaveis, avisos, materias } }
}
