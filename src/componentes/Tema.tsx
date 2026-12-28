import { useCallback, useEffect, useState } from 'react'
import { IconeAuto, IconeLua, IconeSol } from './Icones'
import {
  CHAVE_PALETA,
  CHAVE_TEMA,
  COR_BARRA,
  PALETA_PADRAO,
  PALETAS,
  TEMAS,
  gravarAparencia,
  lerAparencia,
  resolverEscuro,
  type Paleta,
  type Tema,
} from './aparencia'

export { PALETAS, TEMAS }
export type { Paleta, Tema }

const armazem = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

const sistemaEscuro = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches

/** Aplica paleta e modo no <html> (data-paleta e data-theme, sempre explícitos) e a cor da barra do navegador. Só troca atributos: nada é recarregado. */
function aplicar(tema: Tema, paleta: Paleta) {
  const raiz = document.documentElement
  const escuro = resolverEscuro(tema, sistemaEscuro())
  raiz.setAttribute('data-paleta', paleta)
  raiz.setAttribute('data-theme', escuro ? 'dark' : 'light')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', escuro ? COR_BARRA[paleta].escuro : COR_BARRA[paleta].claro)
}

interface Escolha {
  paleta: Paleta
  tema: Tema
}
let atual: Escolha | null = null
const ouvintes = new Set<(e: Escolha) => void>()
const escolhaAtual = (): Escolha => (atual ??= lerAparencia(armazem()))

function mudar(parcial: Partial<Escolha>) {
  atual = { ...escolhaAtual(), ...parcial }
  const a = armazem()
  if (a) gravarAparencia(a, atual)
  ouvintes.forEach((f) => f(atual!))
}

/** Paleta e modo escolhidos, lembrados neste aparelho. A troca é imediata e não mexe em filtros, relógio nem dados. */
export function useAparencia() {
  const [escolha, setEscolha] = useState<Escolha>(escolhaAtual)
  const [sistema, setSistema] = useState(sistemaEscuro)
  useEffect(() => {
    ouvintes.add(setEscolha)
    // Outra aba mudou a aparência: acompanha.
    const noArmazem = (ev: StorageEvent) => {
      if (ev.key === CHAVE_PALETA || ev.key === CHAVE_TEMA || ev.key === null) {
        atual = lerAparencia(armazem())
        ouvintes.forEach((f) => f(atual!))
      }
    }
    window.addEventListener('storage', noArmazem)
    return () => {
      ouvintes.delete(setEscolha)
      window.removeEventListener('storage', noArmazem)
    }
  }, [])
  // O sistema só importa no Automático.
  useEffect(() => {
    if (escolha.tema !== 'auto' || typeof matchMedia !== 'function') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const mudou = () => setSistema(mq.matches)
    mudou()
    mq.addEventListener?.('change', mudou)
    return () => mq.removeEventListener?.('change', mudou)
  }, [escolha.tema])
  useEffect(() => {
    aplicar(escolha.tema, escolha.paleta)
  }, [escolha, sistema])
  const setPaleta = useCallback((paleta: Paleta) => mudar({ paleta }), [])
  const setTema = useCallback((tema: Tema) => mudar({ tema }), [])
  const restaurarPadrao = useCallback(() => mudar({ paleta: PALETA_PADRAO, tema: 'auto' }), [])
  return { ...escolha, escuro: resolverEscuro(escolha.tema, sistema), setPaleta, setTema, restaurarPadrao }
}

export const usePaleta = () => {
  const { paleta, setPaleta } = useAparencia()
  return { paleta, setPaleta }
}
export const useTema = () => {
  const { tema, setTema } = useAparencia()
  return { tema, setTema }
}

const ICONE = { auto: <IconeAuto />, claro: <IconeSol />, escuro: <IconeLua /> }

/** Botão compacto que alterna Automático → Claro → Escuro (barra lateral e menu Mais). */
export function BotaoTema({ className = 'como-usar' }: { className?: string }) {
  const { tema, setTema } = useAparencia()
  const i = TEMAS.findIndex((t) => t.valor === tema)
  const proximo = TEMAS[(i + 1) % TEMAS.length]
  return (
    <button type="button" className={className} onClick={() => setTema(proximo.valor)} aria-label={`Modo: ${TEMAS[i].nome}. Trocar para ${proximo.nome}`}>
      {ICONE[tema]} Modo: {TEMAS[i].nome}
    </button>
  )
}

/** Escolha do modo em botões segmentados (Aparência). Vale para qualquer paleta. */
export function EscolhaTema() {
  const { tema, setTema } = useAparencia()
  return (
    <div className="segmentado" role="radiogroup" aria-label="Modo">
      {TEMAS.map((t) => (
        <button key={t.valor} type="button" role="radio" aria-checked={tema === t.valor} onClick={() => setTema(t.valor)}>
          {ICONE[t.valor]} {t.nome}
        </button>
      ))}
    </div>
  )
}

/** Prévia real: um mini cartão que usa os mesmos tokens da paleta, no modo que está valendo. */
export function PreviaPaleta({ paleta, escuro }: { paleta: Paleta; escuro: boolean }) {
  return (
    <span className="paleta-previa" data-paleta={paleta} data-theme={escuro ? 'dark' : 'light'} aria-hidden="true">
      <span className="pp-cartao">
        <span className="pp-titulo">Hoje · 45 min</span>
        <span className="pp-barra">
          <i />
        </span>
        <span className="pp-linha">
          <span className="pp-botao">Iniciar</span>
          <span className="pp-chip">Selecionado</span>
          <span className="pp-aviso">Atenção</span>
        </span>
      </span>
    </span>
  )
}

/** Escolha da paleta em quatro cartões, com amostras e prévia real. */
export function EscolhaPaleta() {
  const { paleta, setPaleta, escuro } = useAparencia()
  return (
    <div className="paletas" role="radiogroup" aria-label="Paleta de cores">
      {PALETAS.map((p) => (
        <button key={p.valor} type="button" role="radio" aria-checked={paleta === p.valor} className="paleta-opcao" onClick={() => setPaleta(p.valor)}>
          <PreviaPaleta paleta={p.valor} escuro={escuro} />
          <span className="paleta-nome">
            <b>{p.nome}</b>
            {paleta === p.valor && <span>Em uso</span>}
          </span>
          <small>{p.descricao}</small>
        </button>
      ))}
    </div>
  )
}
