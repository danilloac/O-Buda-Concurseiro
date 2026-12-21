import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useEstado } from '../dados/Estado'

export interface Bloco {
  id: string
  /** Nome mostrado no modo Organizar. */
  titulo: string
  /** 'cheia' ocupa a largura toda; 'meia' divide a linha em duas colunas no computador. */
  largura: 'cheia' | 'meia'
  conteudo: ReactNode
}

/** Aplica a ordem salva: ids que não existem mais saem e blocos novos entram no fim, na ordem padrão. */
export function ordenarBlocos(padrao: string[], salva: string[] | undefined): string[] {
  if (!salva?.length) return padrao
  const validos = salva.filter((id) => padrao.includes(id))
  return [...validos, ...padrao.filter((id) => !validos.includes(id))]
}

const mesmaOrdem = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * Os blocos de uma tela, na ordem escolhida por quem usa. Em "Organizar" a tela vira uma lista
 * compacta: arraste pela alça (⠿) ou use as setas, e a ordem fica salva no plano (vale em todos os aparelhos).
 * Fora do modo Organizar nada é arrastável, então a página rola normalmente no celular.
 */
export function BlocosOrganizaveis({ tela, blocos }: { tela: string; blocos: Bloco[] }) {
  const { estado, atualizar } = useEstado()
  const [organizando, setOrganizando] = useState(false)
  const padrao = useMemo(() => blocos.map((b) => b.id), [blocos])
  const salva = estado.layouts?.[tela]
  const ordem = ordenarBlocos(padrao, salva)
  const largurasSalvas = estado.larguras?.[tela] ?? {}
  // Largura de cada bloco: a escolhida, ou a padrão dele.
  const efetivos: Bloco[] = blocos.map((b) => ({ ...b, largura: largurasSalvas[b.id] ?? b.largura }))
  const personalizada = !mesmaOrdem(ordem, padrao) || efetivos.some((b, i) => b.largura !== blocos[i].largura)

  const salvar = (nova: string[]) =>
    atualizar((e) => {
      const resto = { ...(e.layouts ?? {}) }
      if (mesmaOrdem(nova, padrao)) delete resto[tela]
      else resto[tela] = nova
      return { ...e, layouts: Object.keys(resto).length ? resto : undefined }
    })

  const mudarLargura = (id: string, largura: 'cheia' | 'meia') =>
    atualizar((e) => {
      const todas = { ...(e.larguras ?? {}) }
      const da = { ...(todas[tela] ?? {}) }
      if (largura === blocos.find((b) => b.id === id)?.largura) delete da[id]
      else da[id] = largura
      if (Object.keys(da).length) todas[tela] = da
      else delete todas[tela]
      return { ...e, larguras: Object.keys(todas).length ? todas : undefined }
    })

  const voltarAoPadrao = () =>
    atualizar((e) => {
      const l = { ...(e.layouts ?? {}) }
      const w = { ...(e.larguras ?? {}) }
      delete l[tela]
      delete w[tela]
      return { ...e, layouts: Object.keys(l).length ? l : undefined, larguras: Object.keys(w).length ? w : undefined }
    })

  const porId = new Map(efetivos.map((b) => [b.id, b]))
  const ordenados = ordem.map((id) => porId.get(id)!).filter(Boolean)

  // Junta blocos 'meia' vizinhos para fluírem em duas colunas.
  const grupos: { meia: boolean; itens: Bloco[] }[] = []
  for (const b of ordenados) {
    const meia = b.largura === 'meia'
    const ult = grupos[grupos.length - 1]
    if (ult && ult.meia && meia) ult.itens.push(b)
    else grupos.push({ meia, itens: [b] })
  }

  return (
    <>
      <div className="organizar-barra">
        {organizando && personalizada && (
          <button type="button" className="botao secundario pequeno" onClick={voltarAoPadrao}>
            Voltar ao padrão
          </button>
        )}
        <button type="button" className={`botao pequeno${organizando ? '' : ' secundario'}`} aria-pressed={organizando} onClick={() => setOrganizando((v) => !v)}>
          {organizando ? 'Pronto' : 'Organizar tela'}
        </button>
      </div>

      {organizando ? (
        <ListaOrganizar blocos={ordenados} onOrdem={salvar} onLargura={mudarLargura} />
      ) : (
        <div className="blocos-org">
          {grupos.map((g) =>
            g.meia ? (
              <div key={g.itens[0].id} className="fluxo-meia">
                {g.itens.map((b) => (
                  <div key={b.id} className="bloco-org">
                    {b.conteudo}
                  </div>
                ))}
              </div>
            ) : (
              g.itens.map((b) => (
                <div key={b.id} className="bloco-org">
                  {b.conteudo}
                </div>
              ))
            ),
          )}
        </div>
      )}
    </>
  )
}

function ListaOrganizar({ blocos, onOrdem, onLargura }: { blocos: Bloco[]; onOrdem: (ids: string[]) => void; onLargura: (id: string, l: 'cheia' | 'meia') => void }) {
  const ids = blocos.map((b) => b.id)
  const chave = ids.join('|')
  const [lista, setLista] = useState(ids)
  const [ativo, setAtivo] = useState<string | null>(null)
  const listaRef = useRef(lista)
  const arrastando = useRef<{ id: string; pointerId: number } | null>(null)
  const linhas = useRef(new Map<string, HTMLLIElement>())
  listaRef.current = lista

  useEffect(() => {
    if (!arrastando.current) setLista(chave.split('|').filter(Boolean))
  }, [chave])

  const porId = new Map(blocos.map((b) => [b.id, b]))

  const mover = (id: string, para: number) => {
    const l = listaRef.current
    const de = l.indexOf(id)
    if (de < 0 || para < 0 || para >= l.length || de === para) return
    const nova = [...l]
    nova.splice(de, 1)
    nova.splice(para, 0, id)
    listaRef.current = nova
    setLista(nova)
  }

  // Ouve na janela: ao trocar de lugar o React move a linha no DOM, e isso faria o botão perder a captura do ponteiro.
  const aoMover = useRef((e: globalThis.PointerEvent) => {
    const a = arrastando.current
    if (!a || a.pointerId !== e.pointerId) return
    e.preventDefault()
    const l = listaRef.current
    for (let i = 0; i < l.length; i++) {
      const r = linhas.current.get(l[i])?.getBoundingClientRect()
      if (r && e.clientY >= r.top && e.clientY <= r.bottom) {
        moverRef.current(a.id, i)
        break
      }
    }
  })
  const aoSoltar = useRef((e: globalThis.PointerEvent) => {
    const a = arrastando.current
    if (!a || a.pointerId !== e.pointerId) return
    arrastando.current = null
    desligar.current()
    setAtivo(null)
    if (listaRef.current.join('|') !== chaveRef.current) onOrdemRef.current(listaRef.current)
  })
  const desligar = useRef(() => {
    window.removeEventListener('pointermove', aoMover.current)
    window.removeEventListener('pointerup', aoSoltar.current)
    window.removeEventListener('pointercancel', aoSoltar.current)
  })
  const chaveRef = useRef(chave)
  chaveRef.current = chave
  const onOrdemRef = useRef(onOrdem)
  onOrdemRef.current = onOrdem
  const moverRef = useRef(mover)
  moverRef.current = mover
  useEffect(() => () => desligar.current(), [])

  const teclado = (e: KeyboardEvent, id: string) => {
    const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!delta) return
    e.preventDefault()
    mover(id, listaRef.current.indexOf(id) + delta)
    onOrdem(listaRef.current)
    requestAnimationFrame(() => linhas.current.get(id)?.querySelector<HTMLElement>('.alca')?.focus())
  }

  const passo = (id: string, delta: number) => {
    mover(id, listaRef.current.indexOf(id) + delta)
    onOrdem(listaRef.current)
  }

  return (
    <div className="organizar">
      <p className="discreto" style={{ margin: '0 0 var(--e3)' }}>
        Arraste pela alça ⠿ (ou use as setas) para mudar a ordem dos blocos desta tela. Em <b>Inteira</b> o bloco ocupa a largura toda; em <b>Meia</b> ele divide a linha em 2 colunas (no computador; no celular tudo é uma coluna). Toque em <b>Pronto</b> para ver como ficou.
      </p>
      <ol className="organizar-lista" aria-label="Ordem dos blocos da tela">
        {lista.map((id, i) => {
          const b = porId.get(id)
          if (!b) return null
          return (
            <li
              key={id}
              ref={(el) => {
                if (el) linhas.current.set(id, el)
                else linhas.current.delete(id)
              }}
              className={`cartao item-organizar${ativo === id ? ' ativo' : ''}`}
            >
              <button
                type="button"
                className="alca"
                aria-label={`Arrastar ${b.titulo} (posição ${i + 1} de ${lista.length}). Use as setas do teclado para mover.`}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.preventDefault()
                  arrastando.current = { id, pointerId: e.pointerId }
                  setAtivo(id)
                  window.addEventListener('pointermove', aoMover.current, { passive: false })
                  window.addEventListener('pointerup', aoSoltar.current)
                  window.addEventListener('pointercancel', aoSoltar.current)
                }}
                onKeyDown={(e) => teclado(e, id)}
              >
                <svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true">
                  {[3, 10, 17].flatMap((y) => [2.5, 9.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" fill="currentColor" />))}
                </svg>
              </button>
              <span className="nome">
                <b>{b.titulo}</b>
              </span>
              <span className="largura-organizar" role="group" aria-label={`Largura de ${b.titulo}`}>
                <button type="button" aria-pressed={b.largura === 'cheia'} onClick={() => onLargura(id, 'cheia')} title="Ocupa a largura toda">
                  Inteira
                </button>
                <button type="button" aria-pressed={b.largura === 'meia'} onClick={() => onLargura(id, 'meia')} title="Divide a linha em 2 colunas no computador">
                  Meia
                </button>
              </span>
              <span className="setas-organizar">
                <button type="button" aria-label={`Subir ${b.titulo}`} disabled={i === 0} onClick={() => passo(id, -1)}>
                  ▲
                </button>
                <button type="button" aria-label={`Descer ${b.titulo}`} disabled={i === lista.length - 1} onClick={() => passo(id, 1)}>
                  ▼
                </button>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
