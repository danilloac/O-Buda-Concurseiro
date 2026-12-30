// UX-05: o rascunho da coleta sobrevive a recarregar e a fechar o app (localStorage); a sessão sozinha não bastava.
import { beforeEach, describe, expect, it } from 'vitest'
import { gravarLembrado, lerLembrado } from './lembrarDaTela'

const memoria = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage }
let local: Storage
beforeEach(() => {
  local = memoria()
  ;(globalThis as unknown as { localStorage: Storage }).localStorage = local
  ;(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = memoria()
})

describe('rascunho persistente por plano', () => {
  it('volta depois de "fechar o app" (sessionStorage zerado) e é separado por plano', () => {
    gravarLembrado('planoA:fontes:importar:texto', 'árvore colada', '', true)
    gravarLembrado('planoB:fontes:importar:texto', 'outra', '', true)
    ;(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = memoria()
    expect(lerLembrado('planoA:fontes:importar:texto', '', undefined, true)).toBe('árvore colada')
    expect(lerLembrado('planoB:fontes:importar:texto', '', undefined, true)).toBe('outra')
    expect(lerLembrado('planoC:fontes:importar:texto', '', undefined, true)).toBe('')
  })
  it('sem a opção persistente continua só na sessão', () => {
    gravarLembrado('t:busca', 'x', '')
    expect(local.getItem('buda:tela:t:busca')).toBeNull()
  })
  it('limpar (voltar ao inicial) apaga o rascunho', () => {
    gravarLembrado('p:texto', 'abc', '', true)
    gravarLembrado('p:texto', '', '', true)
    expect(lerLembrado('p:texto', 'x', undefined, true)).toBe('x')
  })
})
