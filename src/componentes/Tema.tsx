import { useCallback, useEffect, useState } from 'react'
import { IconeAuto, IconeLua, IconeSol } from './Icones'

export type Tema = 'auto' | 'claro' | 'escuro'
const CHAVE = 'buda:tema'
const CHAVE_PALETA = 'buda:paleta'

export type Paleta = 'azul' | 'ambar' | 'verde' | 'terracota'
/** As quatro paletas do app. A de grafite e âmbar é sempre escura. */
export const PALETAS: { valor: Paleta; nome: string; descricao: string; cor: string; fixaEscura?: boolean }[] = [
  { valor: 'azul', nome: 'Azul marinho', descricao: 'Clássico e confiável', cor: '#1f3a5f' },
  { valor: 'ambar', nome: 'Grafite e âmbar', descricao: 'Escuro, com destaque dourado', cor: '#e0a030', fixaEscura: true },
  { valor: 'verde', nome: 'Verde floresta', descricao: 'Calmo e natural', cor: '#2e5a43' },
  { valor: 'terracota', nome: 'Terracota', descricao: 'Quente e firme', cor: '#b4532a' },
]
const COR_BARRA: Record<Paleta, { claro: string; escuro: string }> = {
  azul: { claro: '#f3f4f6', escuro: '#0f141b' },
  ambar: { claro: '#17181a', escuro: '#17181a' },
  verde: { claro: '#f4f4f0', escuro: '#101512' },
  terracota: { claro: '#f5f3f0', escuro: '#151210' },
}

function lerPaleta(): Paleta {
  try {
    const v = localStorage.getItem(CHAVE_PALETA)
    if (PALETAS.some((x) => x.valor === v)) return v as Paleta
  } catch {
    /* sem armazenamento */
  }
  return 'azul'
}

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

/** Aplica paleta e modo no <html> (data-paleta, data-theme sempre explícito) e a cor da barra do navegador. */
function aplicar(t: Tema, paleta: Paleta) {
  const raiz = document.documentElement
  const escuro = PALETAS.find((x) => x.valor === paleta)?.fixaEscura || t === 'escuro' || (t === 'auto' && escuroDoSistema())
  raiz.setAttribute('data-paleta', paleta)
  raiz.setAttribute('data-theme', escuro ? 'dark' : 'light')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? COR_BARRA[paleta].escuro : COR_BARRA[paleta].claro)
}

const ouvintes = new Set<(t: Tema) => void>()
const ouvintesPaleta = new Set<(p: Paleta) => void>()

/** Paleta escolhida (azul, âmbar, verde ou terracota), lembrada neste aparelho. */
export function usePaleta() {
  const [paleta, setPaletaLocal] = useState<Paleta>(lerPaleta)
  useEffect(() => {
    ouvintesPaleta.add(setPaletaLocal)
    return () => {
      ouvintesPaleta.delete(setPaletaLocal)
    }
  }, [])
  const setPaleta = useCallback((p: Paleta) => {
    try {
      localStorage.setItem(CHAVE_PALETA, p)
    } catch {
      /* só não lembra */
    }
    ouvintesPaleta.forEach((f) => f(p))
  }, [])
  return { paleta, setPaleta }
}

/** Tema escolhido (automático, claro ou escuro), lembrado neste aparelho. */
export function useTema() {
  const [tema, setTemaLocal] = useState<Tema>(lerTema)
  useEffect(() => {
    ouvintes.add(setTemaLocal)
    return () => {
      ouvintes.delete(setTemaLocal)
    }
  }, [])
  const { paleta } = usePaleta()
  useEffect(() => {
    aplicar(tema, paleta)
    if (tema !== 'auto' || typeof matchMedia !== 'function') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const mudou = () => aplicar('auto', paleta)
    mq.addEventListener?.('change', mudou)
    return () => mq.removeEventListener?.('change', mudou)
  }, [tema, paleta])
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

/** Escolha da cor do app em cartões com a cor de marca (tela Conta). */
export function EscolhaPaleta() {
  const { paleta, setPaleta } = usePaleta()
  return (
    <div className="paletas" role="radiogroup" aria-label="Cor do app">
      {PALETAS.map((p) => (
        <button key={p.valor} type="button" role="radio" aria-checked={paleta === p.valor} className="paleta-opcao" onClick={() => setPaleta(p.valor)}>
          <span className="paleta-amostra" style={{ background: p.cor }} aria-hidden="true" />
          <span>
            <b>{p.nome}</b>
            <small>{p.descricao}</small>
          </span>
        </button>
      ))}
    </div>
  )
}
