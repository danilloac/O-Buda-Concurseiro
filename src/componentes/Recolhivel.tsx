import { useId, useState, type ReactNode } from 'react'

const chaveDe = (id: string) => `buda:recolhivel:${id}`
const lerAberto = (id: string) => {
  try {
    return localStorage.getItem(chaveDe(id)) === '1'
  } catch {
    return false
  }
}

/** Bloco secundário da tela Hoje: uma linha com o título e, se houver, um resumo; abre ao toque e lembra a escolha neste aparelho. */
export function Recolhivel({ id, titulo, resumo, children }: { id: string; titulo: string; resumo?: string; children: ReactNode }) {
  const [aberto, setAberto] = useState(() => lerAberto(id))
  const corpo = useId()
  const alternar = () =>
    setAberto((v) => {
      try {
        if (v) localStorage.removeItem(chaveDe(id))
        else localStorage.setItem(chaveDe(id), '1')
      } catch {
        /* sem armazenamento: só não lembra */
      }
      return !v
    })
  return (
    <section className={`recolhivel${aberto ? ' aberto' : ''}`} aria-label={titulo}>
      <button type="button" className="recolhivel-barra" aria-expanded={aberto} aria-controls={corpo} onClick={alternar}>
        <b>{titulo}</b>
        {resumo && <span className="discreto">{resumo}</span>}
        <span className="recolhivel-seta" aria-hidden="true">
          {aberto ? '▴' : '▾'}
        </span>
      </button>
      {aberto && (
        <div id={corpo} className="recolhivel-corpo">
          {children}
        </div>
      )}
    </section>
  )
}
