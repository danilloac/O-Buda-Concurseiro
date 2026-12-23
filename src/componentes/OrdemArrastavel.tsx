import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { LinhaGiro } from '../dominio/giro'

const VAO = 8 // espaço padrão entre os cartões (px), se não der para medir

interface Arraste {
  id: string
  pointerId: number
  inicioY: number // clientY do dedo/mouse ajustado a cada troca de lugar
  inicioScroll: number
  ultimoY: number
}

const rotuloNivel = (n: LinhaGiro['nivel']) => (n === 'Facilidade' ? 'Fácil' : n === 'Lei seca' ? 'Lei seca' : 'Difícil')

/**
 * Lista em coluna única para mudar a ordem do giro arrastando o cartão.
 * No celular arrasta-se pela alça (⠿), para a página continuar rolando pelo resto;
 * no computador, pelo cartão inteiro. Setas do teclado na alça também movem.
 */
export function OrdemArrastavel({ linhas, onOrdem }: { linhas: LinhaGiro[]; onOrdem: (ids: string[]) => void }) {
  const ids = linhas.map((l) => l.materia.id)
  const [lista, setLista] = useState(ids)
  const [dy, setDy] = useState(0)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const arraste = useRef<Arraste | null>(null)
  const listaRef = useRef(lista)
  const els = useRef(new Map<string, HTMLLIElement>())
  const rolagem = useRef<number | null>(null)
  const olRef = useRef<HTMLOListElement>(null)
  listaRef.current = lista

  // Fora do arraste, acompanha a ordem salva (ex.: depois de "Intercalar agora").
  const chave = ids.join('|')
  useEffect(() => {
    if (!arraste.current) setLista(chave.split('|').filter(Boolean))
  }, [chave])

  useEffect(
    () => () => {
      if (rolagem.current) cancelAnimationFrame(rolagem.current)
      window.removeEventListener('pointermove', mover.current)
      window.removeEventListener('pointerup', soltar.current)
      window.removeEventListener('pointercancel', soltar.current)
    },
    [],
  )

  const porId = new Map(linhas.map((l) => [l.materia.id, l]))

  const atualizarPosicao = (clientY: number) => {
    const a = arraste.current
    if (!a) return
    a.ultimoY = clientY
    const desloc = () => clientY - a.inicioY + (window.scrollY - a.inicioScroll)
    let d = desloc()
    // Troca de lugar quando passa da metade do vizinho (um por evento: o DOM já
    // está na ordem nova no próximo movimento).
    const l = listaRef.current
    const i = l.indexOf(a.id)
    const eu = els.current.get(a.id)
    const prox = els.current.get(l[i + 1])
    const ant = els.current.get(l[i - 1])
    // offsetTop não muda com o transform: dá o espaço real entre os cartões.
    const vao = !eu ? VAO : prox ? prox.offsetTop - eu.offsetTop - eu.offsetHeight : ant ? eu.offsetTop - ant.offsetTop - ant.offsetHeight : VAO
    if (eu && prox && d > prox.offsetHeight / 2 + vao) {
      const nova = [...l]
      ;[nova[i], nova[i + 1]] = [nova[i + 1], nova[i]]
      listaRef.current = nova
      a.inicioY += prox.offsetHeight + vao
    } else if (eu && ant && d < -(ant.offsetHeight / 2 + vao)) {
      const nova = [...l]
      ;[nova[i], nova[i - 1]] = [nova[i - 1], nova[i]]
      listaRef.current = nova
      a.inicioY -= ant.offsetHeight + vao
    }
    d = desloc()

    setLista(listaRef.current)
    setDy(d)
  }

  // Rola a página sozinha quando o cartão chega perto da borda da tela.
  const rolarSozinho = () => {
    const a = arraste.current
    if (!a) return
    const borda = 90
    const y = a.ultimoY
    let v = y < borda ? -Math.ceil((borda - y) / 6) : y > window.innerHeight - borda ? Math.ceil((y - (window.innerHeight - borda)) / 6) : 0
    // Só rola enquanto ainda há lista escondida naquela direção.
    const r = olRef.current?.getBoundingClientRect()
    if (r && ((v < 0 && r.top >= borda) || (v > 0 && r.bottom <= window.innerHeight - borda))) v = 0
    if (v) {
      window.scrollBy(0, v)
      atualizarPosicao(y)
    }
    rolagem.current = requestAnimationFrame(rolarSozinho)
  }

  const comecar = (e: PointerEvent<HTMLElement>, id: string, pelaAlca: boolean) => {
    if (e.button !== 0) return
    // No toque, só a alça arrasta (o resto do cartão rola a página).
    if (!pelaAlca && e.pointerType !== 'mouse') return
    e.preventDefault()
    arraste.current = { id, pointerId: e.pointerId, inicioY: e.clientY, inicioScroll: window.scrollY, ultimoY: e.clientY }
    setArrastando(id)
    setDy(0)
    rolagem.current = requestAnimationFrame(rolarSozinho)
    // Ouve na janela: o React move o cartão no DOM ao trocar de lugar, e isso
    // faria o elemento perder a captura do ponteiro.
    window.addEventListener('pointermove', mover.current)
    window.addEventListener('pointerup', soltar.current)
    window.addEventListener('pointercancel', soltar.current)
  }

  const mover = useRef((e: globalThis.PointerEvent) => {
    if (arraste.current?.pointerId !== e.pointerId) return
    e.preventDefault()
    atualizarPosicaoRef.current(e.clientY)
  })

  const soltar = useRef((e: globalThis.PointerEvent) => {
    if (arraste.current?.pointerId !== e.pointerId) return
    window.removeEventListener('pointermove', mover.current)
    window.removeEventListener('pointerup', soltar.current)
    window.removeEventListener('pointercancel', soltar.current)
    soltarRef.current()
  })

  const terminar = () => {
    arraste.current = null
    if (rolagem.current) cancelAnimationFrame(rolagem.current)
    rolagem.current = null
    setArrastando(null)
    setDy(0)
    const final = listaRef.current
    if (final.join('|') !== chave) onOrdem(final)
  }
  const atualizarPosicaoRef = useRef(atualizarPosicao)
  atualizarPosicaoRef.current = atualizarPosicao
  const soltarRef = useRef(terminar)
  soltarRef.current = terminar

  const teclado = (e: KeyboardEvent, id: string) => {
    const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!delta) return
    e.preventDefault()
    const i = lista.indexOf(id)
    const j = i + delta
    if (j < 0 || j >= lista.length) return
    const nova = [...lista]
    ;[nova[i], nova[j]] = [nova[j], nova[i]]
    setLista(nova)
    onOrdem(nova)
    requestAnimationFrame(() => els.current.get(id)?.querySelector<HTMLElement>('.alca')?.focus())
  }

  return (
    <ol ref={olRef} className={`ordem-arrastavel${arrastando ? ' arrastando' : ''}`} aria-label="Ordem do ciclo">
      {lista.map((id, i) => {
        const l = porId.get(id)
        if (!l) return null
        const ativo = arrastando === id
        return (
          <li
            key={id}
            ref={(el) => {
              if (el) els.current.set(id, el)
              else els.current.delete(id)
            }}
            className={`cartao item-ordem${ativo ? ' ativo' : ''}`}
            style={ativo ? { transform: `translateY(${dy}px)` } : undefined}
            onPointerDown={(e) => comecar(e, id, false)}
          >
            <button
              type="button"
              className="alca"
              aria-label={`Arrastar ${l.materia.nome} (posição ${i + 1}). Use as setas do teclado para mover.`}
              onPointerDown={(e) => {
                e.stopPropagation()
                comecar(e, id, true)
              }}
              onKeyDown={(e) => teclado(e, id)}
            >
              <svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true">
                {[3, 10, 17].flatMap((y) => [2.5, 9.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" fill="currentColor" />))}
              </svg>
            </button>
            <span className="ordem">{i + 1}</span>
            <span className="nome">
              <b>{l.materia.nome}</b>
              <span className="discreto">{l.minutos} min feitos</span>
            </span>
            <span className={`selo ${l.nivel === 'Facilidade' ? 'bem' : 'atencao'}`} title={l.nivel}>
              {rotuloNivel(l.nivel)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
