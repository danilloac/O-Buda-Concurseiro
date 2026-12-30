// A-01 (30/12/2026): o leitor de árvores não pode ser quadrático em caminho repetido.
// Os limites de tempo são folgados de propósito (o leitor antigo levava ~12 s em 20 mil linhas e ~2 min em 50 mil;
// o atual leva menos de 1 s): o que se prova é o comportamento e a ordem de grandeza, não o relógio da máquina de CI.
// Medições comparáveis: `node --experimental-strip-types scripts/benchmark-leitor.mjs`.
import { describe, expect, it } from 'vitest'
import { conferir } from './reconciliar'
import { lerArvore } from './leitor'

describe('leitor de árvores: ids de caminhos repetidos', () => {
  it('numera as repetições em ordem (#2, #3...) sem apagar nem somar nenhuma', () => {
    const r = lerArvore('Crase (1)\nCrase (2)\nCrase (3)\nOutro (4)')
    expect(r.nos.map((n) => n.id)).toEqual(['crase', 'crase#2', 'crase#3', 'outro'])
    expect(r.nos.map((n) => n.contagem)).toEqual([1, 2, 3, 4])
    expect(r.avisos.filter((a) => a.codigo === 'caminho-repetido').map((a) => a.no)).toEqual(['crase#2', 'crase#3'])
  })
  it('um nome que já parece sufixo não colide com o gerado', () => {
    const r = lerArvore('A (1)\nA (2)\nA#2 (3)\nA (4)')
    const ids = r.nos.map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(r.nos).toHaveLength(4)
  })
  it('repetições sob pais diferentes têm caminhos diferentes e continuam independentes', () => {
    const r = lerArvore('Pai 1 (10)\n  Filho (5)\n  Filho (5)\nPai 2 (10)\n  Filho (10)')
    expect(r.nos.map((n) => n.id)).toEqual(['pai 1', 'pai 1 › filho', 'pai 1 › filho#2', 'pai 2', 'pai 2 › filho'])
  })
})

describe('leitor de árvores: escala', () => {
  const gera = {
    repetidas: (n: number) => 'Crase (1.234)\n'.repeat(n),
    unicas: (n: number) => Array.from({ length: n }, (_, i) => `Assunto ${i} (${(i % 900) + 1})`).join('\n'),
    mescladas: (n: number) => Array.from({ length: n }, (_, i) => (i % 3 === 0 ? `Matéria ${Math.floor(i / 300)} (12.345)` : i % 3 === 1 ? '  Repetido (2)' : `  Único ${i} (3)`)).join('\n'),
  }
  for (const [nome, g] of Object.entries(gera)) {
    it(`50 mil linhas ${nome}: todas lidas, ids únicos, conferência fecha em tempo folgado`, () => {
      const t0 = Date.now()
      const r = lerArvore(g(50_000))
      const ids = new Set(r.nos.map((n) => n.id))
      expect(r.nos).toHaveLength(50_000)
      expect(ids.size).toBe(50_000)
      conferir(r)
      expect(Date.now() - t0).toBeLessThan(15_000)
    })
  }
  it('acima do limite de linhas responde com aviso e não trava', () => {
    const r = lerArvore('X (1)\n'.repeat(60_000))
    expect(r.avisos.some((a) => a.codigo === 'limite')).toBe(true)
  })
})
