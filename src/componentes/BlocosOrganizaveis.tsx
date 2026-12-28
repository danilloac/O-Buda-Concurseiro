import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useEstado } from '../dados/Estado'
import { bloco as blocoDoCatalogo, CATALOGO } from './catalogo'

export interface Bloco {
  id: string
  /** Nome mostrado na barra do bloco no modo Organizar. */
  titulo: string
  /** 'cheia' ocupa a largura toda; 'meia' divide a linha em duas colunas no computador. */
  largura: 'cheia' | 'meia'
  conteudo: ReactNode
}

type Largura = 'cheia' | 'meia'

/** Aplica a ordem salva: ids que não existem mais saem e blocos novos entram no fim, na ordem padrão. */
export function ordenarBlocos(padrao: string[], salva: string[] | undefined): string[] {
  if (!salva?.length) return padrao
  const validos = salva.filter((id) => padrao.includes(id))
  return [...validos, ...padrao.filter((id) => !validos.includes(id))]
}

/** true quando o elemento tem pelo menos `px` de largura (acompanha o menu lateral abrindo e fechando). */
function useLarguraMinima(ref: React.RefObject<HTMLElement | null>, px: number) {
  const [largo, setLargo] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => setLargo(el.getBoundingClientRect().width >= px)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => o.disconnect()
  }, [ref, px])
  return largo
}

const mesmaOrdem = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** Tira `id` de `ordem` e coloca junto de `alvo` (antes ou depois). */
function reposicionar(ordem: string[], id: string, alvo: string, depois: boolean): string[] {
  const sem = ordem.filter((x) => x !== id)
  const i = sem.indexOf(alvo)
  if (i < 0) return ordem
  sem.splice(depois ? i + 1 : i, 0, id)
  return sem
}

/**
 * Os blocos de uma tela, na ordem e no tamanho escolhidos por quem usa. Em "Organizar" a própria tela
 * fica editável: cada bloco ganha uma barra para arrastar (⠿), subir/descer, escolher Inteira ou Meia e
 * remover (✕), tudo à vista. Os removidos voltam pela lista "Adicionar componentes".
 * Fora do modo Organizar nada é arrastável, então a página rola normalmente no celular.
 * Com `duasFaixas` e espaço (≥ 780 px de largura), os blocos 'inteiros' vão para a faixa principal e os 'meia' para a lateral, cada faixa na ordem salva.
 */
export function BlocosOrganizaveis({ tela, blocos: daTela, duasFaixas = false }: { tela: string; blocos: Bloco[]; duasFaixas?: boolean }) {
  const { estado, atualizar } = useEstado()
  const [organizando, setOrganizando] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const largo = useLarguraMinima(area, 780)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [ordemLocal, setOrdemLocal] = useState<string[] | null>(null)
  const idsDaTela = daTela.map((b) => b.id)
  // Blocos de outras telas colocados aqui (só os que ainda existem no catálogo e não são da própria tela).
  const extras = (estado.extras?.[tela] ?? []).filter((id) => CATALOGO[id] && !idsDaTela.includes(id))
  const blocos = useMemo(() => [...daTela, ...extras.map(blocoDoCatalogo)], [daTela, extras.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const padrao = useMemo(() => blocos.map((b) => b.id), [blocos])

  const ordemSalva = ordenarBlocos(padrao, estado.layouts?.[tela])
  const ordem = ordemLocal ?? ordemSalva
  const larguras = estado.larguras?.[tela] ?? {}
  const ocultosSalvos = (estado.ocultos?.[tela] ?? []).filter((id) => padrao.includes(id))
  const efetivos = new Map(blocos.map((b) => [b.id, { ...b, largura: (larguras[b.id] ?? b.largura) as Largura }]))
  const visiveis = ordem.filter((id) => !ocultosSalvos.includes(id))
  const personalizada =
    !mesmaOrdem(ordemSalva, padrao) || extras.length > 0 || ocultosSalvos.length > 0 || blocos.some((b) => (larguras[b.id] ?? b.largura) !== b.largura)

  const mudar = (f: (e: typeof estado) => typeof estado) => atualizar(f)

  const salvarOrdem = (nova: string[]) =>
    mudar((e) => {
      const resto = { ...(e.layouts ?? {}) }
      if (mesmaOrdem(nova, padrao)) delete resto[tela]
      else resto[tela] = nova
      return { ...e, layouts: Object.keys(resto).length ? resto : undefined }
    })

  const mudarLargura = (id: string, largura: Largura) =>
    mudar((e) => {
      const todas = { ...(e.larguras ?? {}) }
      const da = { ...(todas[tela] ?? {}) }
      if (largura === blocos.find((b) => b.id === id)?.largura) delete da[id]
      else da[id] = largura
      if (Object.keys(da).length) todas[tela] = da
      else delete todas[tela]
      return { ...e, larguras: Object.keys(todas).length ? todas : undefined }
    })

  const definirOculto = (id: string, oculto: boolean) =>
    mudar((e) => {
      const todos = { ...(e.ocultos ?? {}) }
      const atual = (todos[tela] ?? []).filter((x) => x !== id)
      const novo = oculto ? [...atual, id] : atual
      if (novo.length) todos[tela] = novo
      else delete todos[tela]
      return { ...e, ocultos: Object.keys(todos).length ? todos : undefined }
    })

  const colocarExtra = (id: string, colocar: boolean) =>
    mudar((e) => {
      const todos = { ...(e.extras ?? {}) }
      const atual = (todos[tela] ?? []).filter((x) => x !== id)
      const novo = colocar ? [...atual, id] : atual
      if (novo.length) todos[tela] = novo
      else delete todos[tela]
      return { ...e, extras: Object.keys(todos).length ? todos : undefined }
    })

  const voltarAoPadrao = () =>
    mudar((e) => {
      const sem = <T,>(m: Record<string, T> | undefined) => {
        const c = { ...(m ?? {}) }
        delete c[tela]
        return Object.keys(c).length ? c : undefined
      }
      return { ...e, layouts: sem(e.layouts), larguras: sem(e.larguras), ocultos: sem(e.ocultos), extras: sem(e.extras) }
    })

  const moverUm = (id: string, delta: number) => {
    const j = visiveis.indexOf(id) + delta
    const alvo = visiveis[j]
    if (!alvo) return
    salvarOrdem(reposicionar(ordem, id, alvo, delta > 0))
  }

  // ---- arrastar pela alça, com a tela já no modo editável ----
  const els = useRef(new Map<string, HTMLElement>())
  const drag = useRef<{ id: string; pointerId: number; y: number } | null>(null)
  const ordemRef = useRef(ordem)
  ordemRef.current = ordem
  const ocultosRef = useRef(ocultosSalvos)
  ocultosRef.current = ocultosSalvos
  const salvarRef = useRef(salvarOrdem)
  salvarRef.current = salvarOrdem
  const raf = useRef<number | null>(null)

  const aoMover = useRef((e: globalThis.PointerEvent) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    e.preventDefault()
    d.y = e.clientY
    const o = ordemRef.current
    const origem = o.indexOf(d.id)
    for (const id of o) {
      if (id === d.id || ocultosRef.current.includes(id)) continue
      const r = els.current.get(id)?.getBoundingClientRect()
      if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const nova = reposicionar(o, d.id, id, o.indexOf(id) > origem)
        ordemRef.current = nova
        setOrdemLocal(nova)
        break
      }
    }
  })
  const rolar = useRef(() => {
    const d = drag.current
    if (!d) return
    const borda = 90
    if (d.y < borda) window.scrollBy(0, -Math.ceil((borda - d.y) / 5))
    else if (d.y > window.innerHeight - borda) window.scrollBy(0, Math.ceil((d.y - (window.innerHeight - borda)) / 5))
    raf.current = requestAnimationFrame(rolar.current)
  })
  const aoSoltar = useRef((e: globalThis.PointerEvent) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    desligar.current()
    setArrastando(null)
    salvarRef.current(ordemRef.current)
    setOrdemLocal(null)
  })
  const desligar = useRef(() => {
    if (raf.current) cancelAnimationFrame(raf.current)
    raf.current = null
    window.removeEventListener('pointermove', aoMover.current)
    window.removeEventListener('pointerup', aoSoltar.current)
    window.removeEventListener('pointercancel', aoSoltar.current)
  })
  useEffect(() => () => desligar.current(), [])

  const comecarArraste = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return
    e.preventDefault()
    drag.current = { id, pointerId: e.pointerId, y: e.clientY }
    setArrastando(id)
    window.addEventListener('pointermove', aoMover.current, { passive: false })
    window.addEventListener('pointerup', aoSoltar.current)
    window.addEventListener('pointercancel', aoSoltar.current)
    raf.current = requestAnimationFrame(rolar.current)
  }

  const teclado = (e: KeyboardEvent, id: string) => {
    const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!delta) return
    e.preventDefault()
    moverUm(id, delta)
    requestAnimationFrame(() => els.current.get(id)?.querySelector<HTMLElement>('.alca')?.focus())
  }

  const emFaixas = duasFaixas && largo && !organizando
  // Junta blocos 'meia' vizinhos para fluírem em duas colunas.
  const grupos: { meia: boolean; ids: string[] }[] = []
  for (const id of visiveis) {
    const meia = efetivos.get(id)!.largura === 'meia'
    const ult = grupos[grupos.length - 1]
    if (ult && ult.meia && meia) ult.ids.push(id)
    else grupos.push({ meia, ids: [id] })
  }

  const renderBloco = (id: string) => {
    const b = efetivos.get(id)!
    const posicao = visiveis.indexOf(id)
    if (!organizando) {
      return (
        <div key={id} className="bloco-org">
          {b.conteudo}
        </div>
      )
    }
    return (
      <div
        key={id}
        ref={(el) => {
          if (el) els.current.set(id, el)
          else els.current.delete(id)
        }}
        className={`bloco-org editando${arrastando === id ? ' arrastado' : ''}`}
      >
        <div className="barra-bloco">
          <button
            type="button"
            className="alca"
            aria-label={`Arrastar ${b.titulo} (posição ${posicao + 1} de ${visiveis.length}). Use as setas do teclado para mover.`}
            onPointerDown={(e) => comecarArraste(e, id)}
            onKeyDown={(e) => teclado(e, id)}
          >
            <svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true">
              {[3, 10, 17].flatMap((y) => [2.5, 9.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" fill="currentColor" />))}
            </svg>
          </button>
          <b className="barra-titulo">{b.titulo}</b>
          <span className="barra-acoes">
            <span className="setas-organizar">
              <button type="button" aria-label={`Subir ${b.titulo}`} disabled={posicao === 0} onClick={() => moverUm(id, -1)}>
                ▲
              </button>
              <button type="button" aria-label={`Descer ${b.titulo}`} disabled={posicao === visiveis.length - 1} onClick={() => moverUm(id, 1)}>
                ▼
              </button>
            </span>
            <span className="largura-organizar" role="group" aria-label={`Largura de ${b.titulo}`}>
              <button type="button" aria-pressed={b.largura === 'cheia'} onClick={() => mudarLargura(id, 'cheia')} title="Ocupa a largura toda">
                Inteira
              </button>
              <button type="button" aria-pressed={b.largura === 'meia'} onClick={() => mudarLargura(id, 'meia')} title="Divide a linha em 2 colunas no computador">
                Meia
              </button>
            </span>
            <button type="button" className="remover-bloco" aria-label={`Remover ${b.titulo} da tela`} title="Remover da tela" onClick={() => (extras.includes(id) ? colocarExtra(id, false) : definirOculto(id, true))}>
              ✕
            </button>
          </span>
        </div>
        <div className="conteudo-bloco" inert>
          {b.conteudo}
        </div>
      </div>
    )
  }

  return (
    <>
      <div className={`organizar-barra${organizando ? ' ativa' : ''}`}>
        {organizando && <span className="discreto organizar-dica">Arraste pela alça ⠿, escolha Inteira ou Meia, ✕ remove. Tudo vale na hora.</span>}
        {organizando && personalizada && (
          <button type="button" className="botao secundario pequeno" onClick={voltarAoPadrao}>
            Voltar ao padrão
          </button>
        )}
        <button type="button" className={`botao pequeno${organizando ? '' : ' secundario'}`} aria-pressed={organizando} onClick={() => setOrganizando((v) => !v)}>
          {organizando ? 'Pronto' : 'Organizar tela'}
        </button>
      </div>

      <div ref={area} className={`blocos-org${organizando ? ' modo-organizar' : ''}${emFaixas ? ' em-faixas' : ''}`}>
        {emFaixas ? (
          <>
            <div className="faixa faixa-principal">{visiveis.filter((id) => efetivos.get(id)!.largura === 'cheia').map(renderBloco)}</div>
            <div className="faixa faixa-lateral">{visiveis.filter((id) => efetivos.get(id)!.largura === 'meia').map(renderBloco)}</div>
          </>
        ) : (
          grupos.map((g) =>
            g.meia ? (
              <div key={g.ids[0]} className="fluxo-meia">
                {g.ids.map(renderBloco)}
              </div>
            ) : (
              g.ids.map(renderBloco)
            ),
          )
        )}
      </div>

      {organizando && (ocultosSalvos.length > 0 || Object.keys(CATALOGO).some((id) => !padrao.includes(id))) && (
        <section className="cartao adicionar-blocos" aria-label="Adicionar componentes">
          <div className="secao-titulo">
            <h2>Adicionar componentes</h2>
          </div>
          {ocultosSalvos.length > 0 && (
            <>
              <p className="discreto adicionar-grupo">Removidos desta tela</p>
              <div className="adicionar-lista">
                {ocultosSalvos.map((id) => (
                  <button key={id} type="button" className="botao secundario pequeno" onClick={() => definirOculto(id, false)}>
                    + {efetivos.get(id)?.titulo}
                  </button>
                ))}
              </div>
            </>
          )}
          {[...new Set(Object.values(CATALOGO).map((d) => d.de))].map((de) => {
            const ids = Object.keys(CATALOGO).filter((id) => CATALOGO[id].de === de && !padrao.includes(id))
            if (!ids.length) return null
            return (
              <div key={de}>
                <p className="discreto adicionar-grupo">Da tela {de}</p>
                <div className="adicionar-lista">
                  {ids.map((id) => (
                    <button key={id} type="button" className="botao secundario pequeno" onClick={() => colocarExtra(id, true)}>
                      + {CATALOGO[id].titulo}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </section>
      )}
    </>
  )
}
