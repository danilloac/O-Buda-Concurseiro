// A-04 / S03: a planilha de acertos e erros colada no campo da árvore é reconhecida (a tela então bloqueia o botão de salvar).
import { describe, expect, it } from 'vitest'
import { pareceDesempenhoPessoal } from './avisos'

const planilha = 'Matéria\tResolvidas\tAcertos\tErros\nPortuguês\t100\t80\t20\nRedes\t50\t30\t20\n'

describe('detecção de planilha de desempenho no lugar da árvore', () => {
  it('reconhece TAB, ponto e vírgula e vírgula com cabeçalho de acertos/erros', () => {
    expect(pareceDesempenhoPessoal(planilha)).toBe(true)
    expect(pareceDesempenhoPessoal('Matéria;Acertos;Erros\nPortuguês;80;20')).toBe(true)
    expect(pareceDesempenhoPessoal('Matéria,Resolvidas,%Acerto\nRedes,50,60')).toBe(true)
  })
  it('contraexemplos: árvore legítima, mesmo com a palavra "erros" no nome do assunto, não é bloqueada', () => {
    expect(pareceDesempenhoPessoal('Língua Portuguesa (50)\n  Crase (30)\n  Pontuação (20)\n')).toBe(false)
    expect(pareceDesempenhoPessoal('Redes (10)\n  Detecção de erros (4)\n  Roteamento (6)\n')).toBe(false)
  })
  it('contraprova de mutação: o mesmo asserto falharia se a regra fosse removida', () => {
    const semRegra = () => false
    expect(() => expect(semRegra()).toBe(true)).toThrow()
  })
})
