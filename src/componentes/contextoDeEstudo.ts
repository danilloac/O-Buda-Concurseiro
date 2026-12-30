import { useCallback, useEffect, useState } from 'react'
import { CONTEXTOS, type ContextoExecucao } from '../dominio/aprendizado/metodos'

const CHAVE = 'buda:contexto-estudo'
const AVISO = 'buda:contexto-estudo-mudou'

const ler = (): ContextoExecucao => {
  try {
    const v = localStorage.getItem(CHAVE)
    return CONTEXTOS.some((c) => c.id === v) ? (v as ContextoExecucao) : 'exclusivo'
  } catch {
    return 'exclusivo'
  }
}

/** Contexto de estudo de agora (estudo exclusivo, caminhada...), guardado neste aparelho. Filtra a viabilidade dos métodos; não mede aprendizagem. */
export function useContextoDeEstudo(): [ContextoExecucao, (c: ContextoExecucao) => void] {
  const [c, setC] = useState<ContextoExecucao>(ler)
  useEffect(() => {
    const f = () => setC(ler())
    window.addEventListener(AVISO, f)
    return () => window.removeEventListener(AVISO, f)
  }, [])
  const mudar = useCallback((novo: ContextoExecucao) => {
    try {
      localStorage.setItem(CHAVE, novo)
    } catch {
      /* sem armazenamento: vale só nesta sessão */
    }
    setC(novo)
    window.dispatchEvent(new Event(AVISO))
  }, [])
  return [c, mudar]
}
