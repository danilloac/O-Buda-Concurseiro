import { beforeEach, describe, expect, it } from 'vitest'
import { gravarLembrado, gravarRolagem, lerLembrado, lerRolagem } from './lembrarDaTela'
import { siglaDoPlano } from './SeletorPlano'
import { textoDoDominio } from './EstadoDominio'

// Ambiente "node": um sessionStorage mínimo, só para testar a leitura e a gravação.
beforeEach(() => {
  const m = new Map<string, string>()
  ;(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  } as Storage
})

describe('sigla do plano na lateral só de ícones', () => {
  it('usa as iniciais de duas palavras, ou o começo de uma só', () => {
    expect(siglaDoPlano('TRT 8 e TRT 4')).toBe('T8')
    expect(siglaDoPlano('Tribunal Regional do Trabalho')).toBe('TR')
    expect(siglaDoPlano('Sefaz')).toBe('SEF')
    expect(siglaDoPlano('  ')).toBe('?')
    expect(siglaDoPlano('TRT-8 Analista')).toBe('T8')
  })
})

describe('filtros que voltam ao reabrir a tela', () => {
  it('guarda o valor, devolve o inicial quando igual ao padrão e barra tipo errado', () => {
    expect(lerLembrado('t:busca', '')).toBe('')
    gravarLembrado('t:busca', 'direito', '')
    expect(lerLembrado('t:busca', '')).toBe('direito')
    gravarLembrado('t:busca', '', '')
    expect(lerLembrado('t:busca', 'x')).toBe('x')
    gravarLembrado('t:min', 7, 5)
    expect(lerLembrado('t:min', 5)).toBe(7)
    expect(lerLembrado('t:min', 'texto')).toBe('texto') // tipo diferente do inicial: ignora
  })

  it('só aceita o valor que a tela ainda conhece', () => {
    gravarLembrado('t:filtro', 'antigo', 'todas')
    const valido = (v: unknown): v is 'todas' | 'giro' => v === 'todas' || v === 'giro'
    expect(lerLembrado('t:filtro', 'todas' as 'todas' | 'giro', valido)).toBe('todas')
  })
})

describe('rolagem por entrada do histórico', () => {
  it('lembra a posição e mantém no máximo 40 entradas', () => {
    expect(lerRolagem('a')).toBeNull()
    gravarRolagem('a', 420.4)
    expect(lerRolagem('a')).toBe(420)
    for (let i = 0; i < 60; i++) gravarRolagem(`k${i}`, i)
    expect(lerRolagem('a')).toBeNull()
    expect(lerRolagem('k59')).toBe(59)
  })
})

describe('estado de domínio em Concursos e Nota simulada (componente único)', () => {
  it('descreve o estado sem depender de confiança ou acerto bruto', () => {
    expect(textoDoDominio({ estado: 'Fraco', estimado: 0.54, resolvidas: 22 })).toBe('Fraco · 54% estimado em 22 questões')
    expect(textoDoDominio({ estado: 'Não diagnosticado', estimado: 0.5, resolvidas: 0 })).toBe('Não diagnosticado · sem questões')
  })
})
