import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Filtros e buscas das telas: voltam como estavam quando a pessoa sai e volta na mesma sessão do navegador
 * (guardados só neste aparelho, em sessionStorage; fechar a aba limpa). Não entram no backup nem na nuvem.
 */
const PREFIXO = 'buda:tela:'

/** Rascunho que precisa sobreviver a recarregar e a fechar o app: localStorage, só neste aparelho (não entra no backup nem na nuvem). */
const armazem = (persistente?: boolean) => (persistente ? localStorage : sessionStorage)

export function lerLembrado<T>(chave: string, inicial: T, valido?: (v: unknown) => v is T, persistente?: boolean): T {
  try {
    const bruto = armazem(persistente).getItem(PREFIXO + chave)
    if (bruto == null) return inicial
    const v: unknown = JSON.parse(bruto)
    if (valido ? valido(v) : typeof v === typeof inicial) return v as T
  } catch {
    /* sem armazenamento ou valor estragado: usa o inicial */
  }
  return inicial
}

export function gravarLembrado(chave: string, valor: unknown, inicial: unknown, persistente?: boolean): void {
  try {
    if (JSON.stringify(valor) === JSON.stringify(inicial)) armazem(persistente).removeItem(PREFIXO + chave)
    else armazem(persistente).setItem(PREFIXO + chave, JSON.stringify(valor))
  } catch {
    /* ignora */
  }
}

/** Apaga os rascunhos lembrados cuja chave começa com o prefixo (nos dois armazéns). Usado quando uma parte do plano é refeita do zero. */
export function limparLembrados(prefixo: string): void {
  for (const a of [localStorage, sessionStorage]) {
    try {
      const apagar: string[] = []
      for (let i = 0; i < a.length; i++) { const k = a.key(i); if (k && k.startsWith(PREFIXO + prefixo)) apagar.push(k) }
      apagar.forEach((k) => a.removeItem(k))
    } catch {
      /* ignora */
    }
  }
}

/** Como useState, mas o valor volta ao reabrir a tela na mesma sessão. `valido` barra valor que não existe mais. */
export function useLembrado<T>(chave: string, inicial: T, valido?: (v: unknown) => v is T, persistente?: boolean): [T, (v: T) => void] {
  const [valor, setValor] = useState<T>(() => lerLembrado(chave, inicial, valido, persistente))
  const ini = useRef(inicial)
  useEffect(() => {
    gravarLembrado(chave, valor, ini.current, persistente)
  }, [chave, valor, persistente])
  const mudar = useCallback((v: T) => setValor(v), [])
  return [valor, mudar]
}

/** Posição de rolagem por entrada do histórico do navegador (location.key), para o botão Voltar. */
const CHAVE_ROLAGEM = 'buda:rolagem'
const LIMITE = 40

export function lerRolagem(key: string): number | null {
  try {
    const m = JSON.parse(sessionStorage.getItem(CHAVE_ROLAGEM) || '{}') as Record<string, number>
    return typeof m[key] === 'number' ? m[key] : null
  } catch {
    return null
  }
}

export function gravarRolagem(key: string, y: number): void {
  try {
    const m = JSON.parse(sessionStorage.getItem(CHAVE_ROLAGEM) || '{}') as Record<string, number>
    delete m[key]
    m[key] = Math.round(y)
    const chaves = Object.keys(m)
    for (const k of chaves.slice(0, Math.max(0, chaves.length - LIMITE))) delete m[k]
    sessionStorage.setItem(CHAVE_ROLAGEM, JSON.stringify(m))
  } catch {
    /* ignora */
  }
}
