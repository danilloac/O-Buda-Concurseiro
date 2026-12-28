import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHAVE_PALETA, CHAVE_TEMA, PALETAS, PALETA_PADRAO, gravarAparencia, lerAparencia, migrarAparencia, resolverEscuro, type Tema } from './aparencia'

const armazemFalso = (ini: Record<string, string> = {}) => {
  const d = new Map(Object.entries(ini))
  return {
    d,
    getItem: (k: string) => d.get(k) ?? null,
    setItem: (k: string, v: string) => void d.set(k, v),
    removeItem: (k: string) => void d.delete(k),
  }
}

describe('aparência: paletas e modo independentes', () => {
  it('são exatamente quatro paletas, com Azul e Terracota como padrão', () => {
    expect(PALETAS.map((p) => p.valor)).toEqual(['azul-terracota', 'floresta-dourado', 'ametista-jade', 'grafite-ambar'])
    expect(PALETA_PADRAO).toBe('azul-terracota')
  })

  it('quem nunca escolheu recebe Azul e Terracota no Automático', () => {
    expect(lerAparencia(armazemFalso())).toEqual({ paleta: 'azul-terracota', tema: 'auto' })
    expect(lerAparencia(null)).toEqual({ paleta: 'azul-terracota', tema: 'auto' })
  })

  it('migra os quatro temas antigos e preserva o modo', () => {
    expect(migrarAparencia('azul', null)).toMatchObject({ paleta: 'azul-terracota', tema: 'auto' })
    expect(migrarAparencia('azul', 'escuro')).toMatchObject({ paleta: 'azul-terracota', tema: 'escuro' })
    expect(migrarAparencia('terracota', 'claro')).toMatchObject({ paleta: 'azul-terracota', tema: 'claro' })
    expect(migrarAparencia('verde', 'escuro')).toMatchObject({ paleta: 'floresta-dourado', tema: 'escuro' })
    expect(migrarAparencia('verde', 'claro')).toMatchObject({ paleta: 'floresta-dourado', tema: 'claro' })
    // o âmbar antigo era sempre escuro, mesmo com "claro" salvo
    expect(migrarAparencia('ambar', null)).toMatchObject({ paleta: 'grafite-ambar', tema: 'escuro' })
    expect(migrarAparencia('ambar', 'claro')).toMatchObject({ paleta: 'grafite-ambar', tema: 'escuro' })
    expect(migrarAparencia('qualquer-coisa', 'escuro')).toMatchObject({ paleta: 'azul-terracota', tema: 'escuro' })
  })

  it('a migração grava a escolha nova uma vez e é idempotente', () => {
    const a = armazemFalso({ [CHAVE_PALETA]: 'ambar' })
    expect(lerAparencia(a)).toEqual({ paleta: 'grafite-ambar', tema: 'escuro' })
    expect(a.d.get(CHAVE_PALETA)).toBe('grafite-ambar')
    expect(a.d.get(CHAVE_TEMA)).toBe('escuro')
    expect(lerAparencia(a)).toEqual({ paleta: 'grafite-ambar', tema: 'escuro' })
  })

  it('as oito combinações persistem e voltam iguais; Automático não grava modo', () => {
    for (const p of PALETAS) {
      for (const t of ['claro', 'escuro'] as const) {
        const a = armazemFalso()
        gravarAparencia(a, { paleta: p.valor, tema: t })
        expect(lerAparencia(a)).toEqual({ paleta: p.valor, tema: t })
      }
      const a = armazemFalso({ [CHAVE_TEMA]: 'escuro' })
      gravarAparencia(a, { paleta: p.valor, tema: 'auto' })
      expect(a.d.has(CHAVE_TEMA)).toBe(false)
    }
  })

  it('o sistema só decide no Automático', () => {
    expect(resolverEscuro('auto', true)).toBe(true)
    expect(resolverEscuro('auto', false)).toBe(false)
    expect(resolverEscuro('claro', true)).toBe(false)
    expect(resolverEscuro('escuro', false)).toBe(true)
  })
})

describe('index.html pinta a paleta certa antes do React (sem flash)', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]

  function rodar(paleta: string | null, tema: string | null, sistemaEscuro: boolean) {
    const itens: Record<string, string> = {}
    if (paleta) itens[CHAVE_PALETA] = paleta
    if (tema) itens[CHAVE_TEMA] = tema
    const attrs: Record<string, string> = {}
    const meta: Record<string, string> = {}
    const ls = armazemFalso(itens)
    new Function('localStorage', 'matchMedia', 'document', script)(
      ls,
      () => ({ matches: sistemaEscuro }),
      {
        documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
        querySelector: () => ({ setAttribute: (_k: string, v: string) => (meta.cor = v) }),
      },
    )
    return { attrs, meta, ls }
  }

  it('dá o mesmo resultado que aparencia.ts em todas as combinações (novas, antigas e vazias)', () => {
    const paletas = [null, 'azul', 'terracota', 'verde', 'ambar', 'azul-terracota', 'floresta-dourado', 'ametista-jade', 'grafite-ambar']
    const temas: (string | null)[] = [null, 'claro', 'escuro']
    for (const p of paletas) {
      for (const t of temas) {
        for (const sis of [false, true]) {
          const esperado = migrarAparencia(p, t)
          const { attrs, ls } = rodar(p, t, sis)
          expect(attrs['data-paleta'], `${p}/${t}`).toBe(esperado.paleta)
          expect(attrs['data-theme'], `${p}/${t}/${sis}`).toBe(resolverEscuro(esperado.tema as Tema, sis) ? 'dark' : 'light')
          // se havia algo salvo, o que ficou salvo é o que o app lê depois
          if (p) expect(lerAparencia(ls)).toEqual({ paleta: esperado.paleta, tema: esperado.tema })
        }
      }
    }
  })

  it('é um script síncrono no <head>, antes do módulo do app', () => {
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('type="module"'))
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('<body>'))
  })
})
