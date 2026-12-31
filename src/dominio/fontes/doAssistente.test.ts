import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { gravarArvoresDoAssistente, lerColagemDoAssistente, periodoDeAnos, somarColagem } from './doAssistente'
import { instantaneosEfetivos } from './serie'

const completa = readFileSync(new URL('./fixtures/Markdown colado(1).md', import.meta.url), 'utf8')
const alvo = { banca: 'FCC', orgao: 'TRT 4', cargo: 'Analista Judiciário – TI', area: '' }
const HOJE = '2026-12-31'

// Uma matéria por colagem, como o Tec exporta cada caderno.
const mat = (nome: string, q: number, filhos: [string, number][]) => `- [**${nome}**](https://www.tecconcursos.com.br/questoes/)\n\n  ${q} (50.00%)\n` + filhos.map(([n, c]) => `  - [${n}](https://www.tecconcursos.com.br/questoes/)\n\n    ${c} (25.00%)\n`).join('\n')
const A = mat('Português', 4, [['Crase', 3], ['Pontuação', 1]])
const B = mat('Informática', 4, [['Redes', 2], ['Segurança', 2]])

describe('árvores do assistente na Central de Fontes', () => {
  it('lê só árvore com níveis; "Assunto (n)" solto cai no caminho antigo', () => {
    expect(lerColagemDoAssistente('Crase (35)\nPontuação (28)')).toBeNull()
    expect(lerColagemDoAssistente(A)?.raizes).toEqual(['Português'])
    expect(lerColagemDoAssistente(completa)!.raizes.length).toBeGreaterThan(5)
  })

  it('o período vem do que a pessoa disse (5 ou 10 anos), sem presumir', () => {
    expect(periodoDeAnos(HOJE, 5)).toEqual({ inicio: '2022-01-01', fim: HOJE })
    expect(periodoDeAnos(HOJE, 10)).toEqual({ inicio: '2017-01-01', fim: HOJE })
  })

  it('várias matérias viram UM instantâneo; colar a mesma matéria de novo substitui, nunca soma', () => {
    let a = somarColagem(undefined, A, 5, true)!
    a = somarColagem(a, B, 5, true)!
    a = somarColagem(a, A, 5, true)!
    expect(a.colagens).toHaveLength(2)
    const r = gravarArvoresDoAssistente(undefined, a, alvo, HOJE, true)
    expect(r.fontes.instantaneos).toHaveLength(1)
    expect(r.fontes.instantaneos[0].totalReconstruido).toBe(8)
    expect(r.fontes.series).toHaveLength(1)
    expect(r.fontes.series[0].filtros.bancas).toEqual(['FCC'])
    expect(r.passouParaArvores).toBe(true)
    expect(r.fontes.efetiva).toEqual({ modo: 'arvores', serieIds: [r.serieId], desde: HOJE })
    expect(instantaneosEfetivos(r.fontes, HOJE).usados).toHaveLength(1)
  })

  it('salvar duas vezes o mesmo texto não conta de novo; matéria nova entra junto com as de antes', () => {
    const a1 = somarColagem(undefined, A, 5, false)!
    const r1 = gravarArvoresDoAssistente(undefined, a1, alvo, HOJE, true)
    const r2 = gravarArvoresDoAssistente(r1.fontes, a1, alvo, HOJE, true)
    expect(r2.fontes.instantaneos).toHaveLength(1)
    const a2 = somarColagem(undefined, B, 5, false)!
    const r3 = gravarArvoresDoAssistente(r2.fontes, a2, alvo, '2027-01-10', true)
    const ativos = r3.fontes.instantaneos.filter((i) => i.ativo && !i.substituidoPor)
    expect(ativos).toHaveLength(1)
    expect(ativos[0].totalReconstruido).toBe(8)
    expect(ativos[0].periodoFim).toBe(HOJE) // o mesmo período da árvore guardada
  })

  it('plano com provas ou escolha anterior: guarda a árvore mas não muda a fonte das contas', () => {
    const a = somarColagem(undefined, A, 10, false)!
    const r = gravarArvoresDoAssistente(undefined, a, alvo, HOJE, false)
    expect(r.passouParaArvores).toBe(false)
    expect(r.fontes.efetiva).toBeUndefined()
    expect(r.avisos.join(' ')).toMatch(/provas/)
    expect(r.fontes.instantaneos[0].periodoInicio).toBe('2017-01-01')
  })
})
