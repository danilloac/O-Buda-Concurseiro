import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { todosOsPlanos } from '../dominio/planos'
import { ROTULO_BUSCA, buscar, type ResultadoBusca } from '../busca'
import { IconeBusca } from './Icones'
import { useAoAbrir } from './useAoAbrir'

/** Busca global sem IA, aberta pelo botão da barra, por Ctrl/Cmd+K ou pela tecla "/". Só leva o resultado à tela certa. */
export function BuscaGlobal({ fechar }: { fechar: () => void }) {
  const { cofre } = useEstado()
  const ir = useNavigate()
  const [termo, setTermo] = useState('')
  const [ativo, setAtivo] = useState(0)
  const entrada = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  useAoAbrir(entrada, fechar, true)
  const resultados = useMemo(() => buscar(termo, todosOsPlanos(cofre)), [termo, cofre])
  useEffect(() => setAtivo(0), [termo])
  useEffect(() => {
    lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [ativo])

  const abrir = (r: ResultadoBusca) => {
    fechar()
    ir(r.rota)
  }
  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && resultados.length) {
      e.preventDefault()
      setAtivo((i) => (i + 1) % resultados.length)
    } else if (e.key === 'ArrowUp' && resultados.length) {
      e.preventDefault()
      setAtivo((i) => (i - 1 + resultados.length) % resultados.length)
    } else if (e.key === 'Enter' && resultados[ativo]) {
      e.preventDefault()
      abrir(resultados[ativo])
    }
  }
  let ultimo = ''
  const curto = termo.trim().length < 2
  return (
    <>
      <div className="veu busca-global-veu" onClick={fechar} />
      <div className="busca-global" role="dialog" aria-modal="true" aria-label="Buscar no app">
        <div className="busca-campo">
          <IconeBusca />
          <input
            ref={entrada}
            type="search"
            aria-label="Buscar no app"
            role="combobox"
            aria-expanded={resultados.length > 0}
            aria-controls="busca-lista"
            aria-activedescendant={resultados[ativo] ? `busca-r-${ativo}` : undefined}
            autoComplete="off"
            placeholder="Matéria, assunto, questão, erro, revisão, concurso ou prova"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            onKeyDown={aoTeclar}
          />
          <button type="button" className="busca-fechar" onClick={fechar} aria-label="Fechar a busca">
            Esc
          </button>
        </div>
        <div id="busca-lista" ref={lista} className="busca-lista" role="listbox" aria-label="Resultados">
          {curto && <p className="discreto busca-vazio">Digite pelo menos 2 letras. A busca olha o que já está salvo no plano em uso e nos seus concursos, sem usar IA.</p>}
          {!curto && resultados.length === 0 && <p className="discreto busca-vazio" role="status">Nada encontrado para “{termo.trim()}”.</p>}
          {resultados.map((r, i) => {
            const novoGrupo = r.tipo !== ultimo
            ultimo = r.tipo
            return (
              <div key={`${r.tipo}-${r.rota}-${r.titulo}-${i}`}>
                {novoGrupo && <div className="busca-grupo">{ROTULO_BUSCA[r.tipo]}</div>}
                <button
                  type="button"
                  id={`busca-r-${i}`}
                  role="option"
                  aria-selected={i === ativo}
                  className={`busca-item${i === ativo ? ' ativo' : ''}`}
                  onMouseMove={() => setAtivo(i)}
                  onClick={() => abrir(r)}
                >
                  <b>{r.titulo}</b>
                  <small>{r.detalhe}</small>
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
