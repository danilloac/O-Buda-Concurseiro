import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { conferirContagens, extrairJson, lerRespostaEdital, promptEditalExterno, resumoDaResposta } from './iaExterna'
import { aplicarRascunho, arvoreParaTexto, textoParaArvore } from './importacao'
import { calcularNota, regrasDe } from './notaSimulada'

/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

const RESPOSTA = `Claro! Aqui está:

\`\`\`json
{
  "concurso": "TRT 4 – Analista de TI",
  "banca": "FCC",
  "cargo": "Analista Judiciário – TI",
  "dataProva": "14/03/2027",
  "matérias": [
    {
      "nome": "Língua Portuguesa",
      "bloco": "Conhecimentos Gerais",
      "questoes": 10,
      "peso": 1,
      "itens": [
        { "texto": "Compreensão de textos", "nivel": 1, "relevancia": 5, "questoesProvas": 3 },
        { "texto": "Ortografia", "nivel": 1, "relevancia": 2 },
        { "texto": "Acentuação", "nivel": 2, "relevancia": 7 }
      ]
    },
    {
      "nome": "Banco de Dados",
      "bloco": "Conhecimentos Específicos",
      "questoes": "12",
      "peso": 3,
      "itens": ["SQL", { "texto": "Modelagem", "subitens": ["Normalização"] }]
    }
  ],
  "regras": {
    "formula": "blocos",
    "erradaAnulaCerta": false,
    "notaMinima": "60%",
    "cota": null,
    "blocos": [
      { "nome": "Conhecimentos Gerais", "questoes": 20, "peso": 1, "minimo": 4 },
      { "nome": "Específicos", "questoes": 40, "peso": 3, "minimo": 5 },
    ]
  }
}
\`\`\`
Espero ter ajudado!`

describe('IA por fora: edital', () => {
  it('o prompt manda separar as matérias dentro de uma disciplina como Tecnologia da Informação', () => {
    const p = promptEditalExterno({ concurso: 'X', banca: 'FCC', cargo: 'Analista de TI' })
    expect(p).toContain('SEPARE AS MATÉRIAS')
    expect(p).toContain('Banco de Dados, Redes de computadores')
    expect(p).toContain('nunca repita o total da disciplina')
  })

  it('o prompt leva o que já se sabe e o formato', () => {
    const p = promptEditalExterno({ concurso: 'TRT 4', banca: 'FCC', cargo: 'Analista de TI' })
    expect(p).toContain('Banca: FCC')
    expect(p).toContain('Meu cargo: Analista de TI')
    expect(p).toContain('"materias"')
    expect(p).toContain('"regras"')
    // o exemplo do prompt é uma resposta válida
    expect(lerRespostaEdital(p).ok).toBe(true)
  })

  it('lê a resposta com texto em volta, acentos nos campos e vírgula sobrando', () => {
    const l = lerRespostaEdital(RESPOSTA)
    expect(l.ok).toBe(true)
    if (!l.ok) return
    const { rascunho, regras, avisos, cargo } = l.resposta
    expect(cargo).toBe('Analista Judiciário – TI')
    expect(rascunho.data).toBe('2027-03-14')
    expect(rascunho.materias.map((m) => [m.nome, m.questoes, m.peso])).toEqual([
      ['Língua Portuguesa', 10, 1],
      ['Banco de Dados', 12, 3],
    ])
    expect(rascunho.materias[0].itens[0]).toEqual({ texto: 'Compreensão de textos', nivel: 1, relev: 5, incid: 3 })
    expect(rascunho.materias[0].itens[2].relev).toBe(5) // 7 virou 5
    expect(avisos.some((a) => a.includes('7 virou 5'))).toBe(true)
    expect(rascunho.materias[1].itens.map((i) => [i.texto, i.nivel])).toEqual([
      ['SQL', 1],
      ['Modelagem', 1],
      ['Normalização', 2],
    ])
    expect(regras?.notaMinima).toBe(6)
    expect(Object.keys(regras?.blocos ?? {})).toEqual(['Conhecimentos Gerais', 'Conhecimentos Específicos'])
    expect(resumoDaResposta(l.resposta)).toContain('2 matérias e 6 itens')
    // a árvore em texto volta igual
    expect(textoParaArvore(arvoreParaTexto(rascunho.materias)).materias[1].itens).toHaveLength(3)
  })

  it('diz o que está errado', () => {
    expect(lerRespostaEdital('oi')).toEqual({ ok: false, erros: [expect.stringContaining('Não achei o JSON')] })
    const quebrado = lerRespostaEdital('{ "materias": [ { "nome": "A", "itens": ["x"] }')
    expect(quebrado.ok).toBe(false)
    if (!quebrado.ok) expect(quebrado.erros[0]).toMatch(/cortado|quebrado/)
    const r = lerRespostaEdital('{"materias":[{"nome":"","itens":["a"]},{"nome":"B"},{"nome":"C","itens":[{"nivel":1}]}]}')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.erros).toContain('Matéria 1: falta o "nome".')
      expect(r.erros).toContain('Matéria 2 (B): sem "itens". Toda matéria precisa da lista de itens do edital.')
      expect(r.erros).toContain('Matéria 3 (C): nenhum item com texto.')
    }
    const sem = lerRespostaEdital('{"concurso":"X"}')
    expect(sem.ok).toBe(false)
  })

  it('extrai o JSON de dentro da cerca', () => {
    expect(extrairJson('```json\n{"a":1}\n```')).toEqual({ json: { a: 1 } })
  })

  it('salvar leva matérias, quadro, incidência, prova e regras da nota', () => {
    const l = lerRespostaEdital(RESPOSTA)
    if (!l.ok) throw new Error('não leu')
    const e = aplicarRascunho(estadoInicial(), { ...l.resposta.rascunho, regras: l.resposta.regras }, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true, tirarForaDoEdital: true })
    const bd = e.materias.find((m) => m.nome === 'Banco de Dados')!
    expect(bd.questoesProva).toBe(12)
    expect(bd.pesoBloco).toBe(3)
    expect(e.editalItens.filter((i) => i.materiaId === bd.id)).toHaveLength(3)
    expect(e.provas.some((p) => p.data === '2027-03-14' && p.banca === 'FCC')).toBe(true)
    const r = regrasDe(e)
    expect(r.notaMinima).toBe(6)
    expect(r.blocos['Conhecimentos Específicos']).toEqual({ questoes: 40, peso: 3, minimo: 5 })
    const nota = calcularNota(e, '2026-12-07')
    expect(nota.blocos.find((b) => b.nome === 'Conhecimentos Específicos')?.peso).toBe(3)
  })

  it('ao somar outro concurso, as regras só entram se o plano não tem', () => {
    const base = { ...estadoInicial(), notaSimulada: { ...regrasDe({}), notaMinima: 5 } }
    const e = aplicarRascunho(base, { concurso: 'X', banca: '', data: '', materias: [{ nome: 'A', bloco: '', questoes: null, peso: 1, itens: [{ texto: 'a', nivel: 1, relev: null, incid: 0 }] }], regras: { notaMinima: 7 } }, { hoje: HOJE_TESTE, modo: 'acrescentar', novasNoGiro: true })
    expect(regrasDe(e).notaMinima).toBe(5)
  })
})

describe('IA por fora: provas anteriores', () => {
  const materias = [
    { nome: 'Português', bloco: '', questoes: null, peso: 1, itens: [{ texto: 'a', nivel: 1, relev: null, incid: 0 }, { texto: 'b', nivel: 1, relev: null, incid: 0 }] },
  ]
  it('aceita as linhas boas e explica as outras', () => {
    const c = conferirContagens('```\n1.1: 4\n- **1.2** - 2 questões\n3.1: 5\n1.9: 1\nComentário solto\n```', materias)
    expect(c.boas).toBe('1.1: 4\n1.2: 2')
    expect(c.questoes).toBe(6)
    expect(c.erros).toEqual([])
    expect(c.avisos[0]).toContain('Comentário solto')
    expect(c.avisos[1]).toContain('3.1 (não há matéria 3)')
    expect(c.avisos[1]).toContain('1.9 (Português tem 2 itens)')
  })
  it('sem nenhuma linha boa é erro', () => {
    expect(conferirContagens('não sei', materias).erros).toHaveLength(1)
  })
})

describe('órgão e área na resposta do edital (opcionais)', () => {
  it('o pedido pede órgão e área como opcionais', () => {
    const p = promptEditalExterno({ concurso: 'X', banca: '', cargo: '' })
    expect(p).toContain('"orgao"')
    expect(p).toContain('"area"')
  })
  it('lê órgão e área quando vêm e aceita respostas antigas sem eles', () => {
    const com = lerRespostaEdital(RESPOSTA.replace('"cargo":', '"orgao": "TJPB", "area": "Tecnologia da Informação", "cargo":'))
    expect(com.ok && com.resposta.orgao).toBe('TJPB')
    expect(com.ok && com.resposta.area).toBe('Tecnologia da Informação')
    const velha = lerRespostaEdital(RESPOSTA)
    expect(velha.ok).toBe(true)
    expect(velha.ok && (velha.resposta.orgao ?? '')).toBe('')
  })
})
