import { useEffect, useRef, type RefObject } from 'react'

/**
 * Ao abrir uma folha/popup: põe o foco nela uma vez só e fecha com Esc.
 * O `fechar` fica guardado numa ref para o efeito não rodar de novo a cada
 * renderização; senão o foco era roubado de volta (o relógio re-renderiza a
 * cada meio segundo) e fechava a lista de qualquer select aberto.
 */
export function useAoAbrir(alvo: RefObject<HTMLElement | null>, fechar: () => void, travarRolagem = false) {
  const fecharRef = useRef(fechar)
  fecharRef.current = fechar
  useEffect(() => {
    alvo.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fecharRef.current()
    document.addEventListener('keydown', esc)
    const antes = document.body.style.overflow
    if (travarRolagem) document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', esc)
      if (travarRolagem) document.body.style.overflow = antes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
