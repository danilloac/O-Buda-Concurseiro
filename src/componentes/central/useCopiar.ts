import { useState } from 'react'

/** Copia um texto para a área de transferência; se o navegador não deixa, avisa para copiar à mão. */
export function useCopiar() {
  const [estado, setEstado] = useState<'' | 'copiado' | 'falhou'>('')
  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto)
      setEstado('copiado')
      setTimeout(() => setEstado(''), 2500)
    } catch {
      setEstado('falhou')
    }
  }
  return { estado, copiar }
}
