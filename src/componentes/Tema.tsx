import { useCallback, useEffect, useState } from 'react'
import { IconeAuto, IconeLua, IconeSol } from './Icones'

export type Tema = 'auto' | 'claro' | 'escuro'
const CHAVE = 'buda:tema'
const COR_BARRA = { claro: '#f7f3ec', escuro: '#14121d' }

export const TEMAS: { valor: Tema; nome: string }[] = [
  { valor: 'auto', nome: 'Automático' },
  { valor: 'claro', nome: 'Claro' },
  { valor: 'escuro', nome: 'Escuro' },
]

function lerTema(): Tema {
  try {
    const v = localStorage.getItem(CHAVE)
    if (v === 'claro' || v === 'escuro') return v
  } catch {
    /* sem armazenamento */
  }
  return 'auto'
}

function escuroDoSistema() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
}

/** Aplica o tema no <html> (data-theme) e na cor da barra do navegador. */
function aplicar(t: Tema) {
  const raiz = document.documentElement
  if (t === 'auto') raiz.removeAttribute('data-theme')
  else raiz.setAttribute('data-theme', t === 'escuro' ? 'dark' : 'light')
  const escuro = t === 'escuro' || (t === 'auto' && escuroDoSistema())
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? COR_BARRA.escuro : COR_BARRA.claro)
}

const ouvintes = new Set<(t: Tema) => void>()

/** Tema escolhido (automático, claro ou escuro), lembrado neste aparelho. */
export function useTema() {
  const [tema, setTemaLocal] = useState<Tema>(lerTema)
  useEffect(() => {
    ouvintes.add(setTemaLocal)
    return () => {
      ouvintes.delete(setTemaLocal)
    }
  }, [])
  useEffect(() => {
    aplicar(tema)
    if (tema !== 'auto' || typeof matchMedia !== 'function') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const mudou = () => aplicar('auto')
    mq.addEventListener?.('change', mudou)
    return () => mq.removeEventListener?.('change', mudou)
  }, [tema])
  const setTema = useCallback((t: Tema) => {
    try {
      if (t === 'auto') localStorage.removeItem(CHAVE)
      else localStorage.setItem(CHAVE, t)
    } catch {
      /* só não lembra */
    }
    ouvintes.forEach((f) => f(t))
  }, [])
  return { tema, setTema }
}

const ICONE = { auto: <IconeAuto />, claro: <IconeSol />, escuro: <IconeLua /> }

/** Botão compacto que alterna Automático → Claro → Escuro (barra lateral e menu Mais). */
export function BotaoTema({ className = 'como-usar' }: { className?: string }) {
  const { tema, setTema } = useTema()
  const i = TEMAS.findIndex((t) => t.valor === tema)
  const proximo = TEMAS[(i + 1) % TEMAS.length]
  return (
    <button type="button" className={className} onClick={() => setTema(proximo.valor)} aria-label={`Tema: ${TEMAS[i].nome}. Trocar para ${proximo.nome}`}>
      {ICONE[tema]} Tema: {TEMAS[i].nome}
    </button>
  )
}

/** Escolha do tema em botões segmentados (tela Conta). */
export function EscolhaTema() {
  const { tema, setTema } = useTema()
  return (
    <div className="segmentado" role="radiogroup" aria-label="Tema">
      {TEMAS.map((t) => (
        <button key={t.valor} type="button" role="radio" aria-checked={tema === t.valor} onClick={() => setTema(t.valor)}>
          {ICONE[t.valor]} {t.nome}
        </button>
      ))}
    </div>
  )
}
