import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PALETAS } from './aparencia'

/**
 * Contraste dos oito pares (quatro paletas × claro e escuro), calculado em cima do próprio estilo.css (WCAG 2.x).
 * Alvo: 4,5:1 para texto normal; 3:1 para texto grande, foco e controles. Nenhum cálculo é feito à mão: se alguém mexer num token, o teste mede de novo.
 */
const css = readFileSync(new URL('../estilo.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function regras(): { seletores: string[]; vars: Map<string, string> }[] {
  const out: { seletores: string[]; vars: Map<string, string> }[] = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const vars = new Map<string, string>()
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars.set(d[1], d[2].trim())
    if (vars.size) out.push({ seletores: m[1].split(',').map((x: string) => x.trim().replace(/\s+/g, ' ')), vars })
  }
  return out
}

function tokens(paleta: string, escuro: boolean): Map<string, string> {
  const alvo = new Set([':root', `:root[data-theme='dark']`, `[data-paleta='${paleta}']`, `[data-paleta='${paleta}'][data-theme='dark']`])
  const usa = (s: string) => (s === ':root' || s === `[data-paleta='${paleta}']`) || (escuro && (s === `:root[data-theme='dark']` || s === `[data-paleta='${paleta}'][data-theme='dark']`))
  const t = new Map<string, string>()
  for (const r of regras()) if (r.seletores.some((s) => alvo.has(s) && usa(s))) for (const [k, v] of r.vars) t.set(k, v)
  return t
}

function cor(t: Map<string, string>, nome: string): string {
  let v = t.get(nome)
  for (let i = 0; i < 6 && v?.startsWith('var('); i++) v = t.get(v.slice(4, -1).trim())
  if (!v || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`token ${nome} sem cor simples: ${v}`)
  return v
}

const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contraste = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// [texto, fundo, mínimo]
const PARES: [string, string, number][] = [
  ['texto', 'fundo', 4.5],
  ['texto', 'superficie', 4.5],
  ['texto', 'superficie-2', 4.5],
  ['texto', 'primaria-suave', 4.5],
  ['texto-2', 'fundo', 4.5],
  ['texto-2', 'superficie', 4.5],
  ['texto-2', 'superficie-2', 4.5],
  ['texto-3', 'fundo', 4.5],
  ['texto-3', 'superficie', 4.5],
  ['texto-3', 'superficie-2', 4.5],
  ['texto-3', 'primaria-suave', 4.5],
  ['texto-2', 'superficie-3', 4.5],
  ['primaria', 'seg-ativo', 4.5],
  ['texto-2', 'seg-ativo', 4.5],
  ['primaria', 'fundo', 4.5],
  ['primaria', 'superficie', 4.5],
  ['primaria', 'primaria-suave', 4.5],
  ['sobre-primaria', 'primaria', 4.5],
  ['sobre-acao', 'acao', 4.5],
  // botão "Iniciar estudo" no cartão escuro do Próximo estudo (texto da cor do próprio cartão sobre o tom claro da ação; texto branco do cartão)
  ['marca-escura', 'acao-no-escuro', 4.5],
  ['sobre-acao', 'acao-hover', 4.5],
  ['acao-tx', 'superficie', 4.5],
  ['acao-tx', 'fundo', 4.5],
  ['acao-tx', 'acao-suave', 4.5],
  ['foco', 'fundo', 3],
  ['foco', 'superficie', 3],
  ['acao', 'superficie', 3],
  ['acao', 'fundo', 3],
  // estados semânticos (independentes da paleta) sobre as superfícies da paleta
  ['perigo-tx', 'superficie', 4.5],
  ['perigo-tx', 'fundo', 4.5],
  ['ideal-tx', 'superficie', 4.5],
  ['ideal-tx', 'fundo', 4.5],
  ['extra-tx', 'superficie', 4.5],
  ['extra-tx', 'fundo', 4.5],
  ['cauda-tx', 'superficie', 4.5],
  ['acento-tx', 'superficie', 4.5],
  ['acento-tx', 'acento-suave', 4.5],
  ['sobre-ideal', 'ideal', 4.5],
  ['sobre-perigo', 'perigo', 4.5],
  ['sobre-extra', 'extra', 4.5],
  ['sobre-cauda', 'cauda', 4.5],
]

describe('contraste das oito combinações de paleta e modo', () => {
  for (const p of PALETAS) {
    for (const escuro of [false, true]) {
      it(`${p.nome}, ${escuro ? 'escuro' : 'claro'}`, () => {
        const t = tokens(p.valor, escuro)
        const falhas: string[] = []
        for (const [a, b, min] of PARES) {
          const c = contraste(cor(t, `--${a}`), cor(t, `--${b}`))
          if (c < min) falhas.push(`${a} sobre ${b}: ${c.toFixed(2)} (mínimo ${min})`)
        }
        expect(falhas).toEqual([])
      })
    }
  }

  it('cada paleta define todos os tokens, claro e escuro', () => {
    const obrigatorios = ['fundo', 'superficie', 'superficie-2', 'superficie-3', 'borda', 'borda-forte', 'texto', 'texto-2', 'texto-3', 'primaria', 'primaria-hover', 'primaria-suave', 'sobre-primaria', 'acao', 'acao-hover', 'sobre-acao', 'acao-suave', 'acao-tx', 'foco', 'selecionado', 'marca-escura', 'acao-no-escuro', 'seg-ativo']
    for (const p of PALETAS) {
      for (const escuro of [false, true]) {
        const proprios = new Map<string, string>()
        for (const r of regras()) if (r.seletores.includes(escuro ? `[data-paleta='${p.valor}'][data-theme='dark']` : `[data-paleta='${p.valor}']`)) for (const [k, v] of r.vars) proprios.set(k, v)
        expect(obrigatorios.filter((k) => !proprios.has(`--${k}`)), `${p.valor} ${escuro ? 'escuro' : 'claro'}`).toEqual([])
      }
    }
  })

  it('o escuro de cada paleta tem fundo mais escuro que a superfície e texto claro', () => {
    for (const p of PALETAS) {
      const t = tokens(p.valor, true)
      expect(lum(cor(t, '--fundo'))).toBeLessThan(lum(cor(t, '--superficie')))
      expect(lum(cor(t, '--texto'))).toBeGreaterThan(0.6)
    }
  })

  it('referência do arquivo de redesign: primária, acento, fundo e texto das paletas claras', () => {
    const ref: Record<string, string[]> = {
      'azul-terracota': ['#1f3a5f', '#f5f3f0', '#1f2937'],
      'floresta-dourado': ['#2e5a43', '#f4f4f0', '#24332c'],
      'ametista-jade': ['#593b78', '#f7f4fa', '#30263d'],
      'grafite-ambar': ['#34353a', '#f4f4f2', '#262729'],
    }
    for (const [p, [pri, fundo, texto]] of Object.entries(ref)) {
      const t = tokens(p, false)
      expect([cor(t, '--primaria'), cor(t, '--fundo'), cor(t, '--texto')]).toEqual([pri, fundo, texto])
    }
    // acento do arquivo mantido onde já passa no contraste; dourado escurecido de #a87923 para #8f6a1b para o texto branco passar de 4,5:1
    expect(cor(tokens('azul-terracota', false), '--acao')).toBe('#b4532a')
    expect(cor(tokens('ametista-jade', false), '--acao')).toBe('#0f766e')
    expect(cor(tokens('grafite-ambar', false), '--acao')).toBe('#a86410')
  })
})
