import { useEffect, useRef, useState } from 'react'
import { useEstado } from '../dados/Estado'

/** Bloco de anotações rápidas: uma nota geral e uma por matéria, salvas sozinhas. */
export function PainelNotas({ inicial, fechar }: { inicial: string; fechar: () => void }) {
  const { estado, atualizar } = useEstado()
  const [qual, setQual] = useState(inicial || 'geral')
  const [texto, setTexto] = useState(() => estado.anotacoes?.[inicial || 'geral'] ?? '')
  const [salvo, setSalvo] = useState(true)
  const area = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const materias = estado.materias.filter((m) => m.entraNoGiro || estado.anotacoes?.[m.id])

  const gravar = (chave: string, v: string) =>
    atualizar((e) => {
      const anotacoes = { ...(e.anotacoes ?? {}) }
      if (v.trim()) anotacoes[chave] = v
      else delete anotacoes[chave]
      return { ...e, anotacoes }
    })

  // Grava meio segundo depois de parar de digitar.
  useEffect(() => {
    if (salvo) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      gravar(qual, texto)
      setSalvo(true)
    }, 500)
    return () => window.clearTimeout(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, salvo])

  useEffect(() => {
    area.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [fechar])

  const trocar = (nova: string) => {
    if (!salvo) gravar(qual, texto)
    setQual(nova)
    setTexto(estado.anotacoes?.[nova] ?? '')
    setSalvo(true)
  }

  return (
    <div className="notas" role="dialog" aria-label="Anotações">
      <div className="notas-cabeca">
        <select value={qual} onChange={(e) => trocar(e.target.value)} aria-label="De qual matéria">
          <option value="geral">Geral</option>
          {materias.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
              {estado.anotacoes?.[m.id] ? ' •' : ''}
            </option>
          ))}
        </select>
        <span className="notas-salvo" aria-live="polite">
          {salvo ? 'salvo' : 'salvando…'}
        </span>
        <button
          type="button"
          className="fechar mini"
          aria-label="Fechar anotações"
          onClick={() => {
            if (!salvo) gravar(qual, texto)
            fechar()
          }}
        >
          ×
        </button>
      </div>
      <textarea
        ref={area}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value)
          setSalvo(false)
        }}
        placeholder="Escreva suas anotações aqui: dúvidas, artigos para rever, macetes…"
        aria-label="Texto da anotação"
      />
    </div>
  )
}
