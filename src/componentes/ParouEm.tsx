import { useState } from 'react'
import { useEstado } from '../dados/Estado'
import { diasEntre } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { definirPareiEm, MAX_PAREI_EM, pareiEmDe } from '../dominio/pareiEm'

function quando(em: string, hoje: string) {
  const d = diasEntre(em, hoje)
  return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`
}

/**
 * "Parei em" da matéria: a frase aparece onde a matéria aparece (Próximo, Trilha, Matérias) e
 * se edita ali mesmo. `soLer` mostra só a frase, sem o botão de editar (listas curtas).
 */
export function ParouEm({ materiaId, soLer, className = '' }: { materiaId?: string; soLer?: boolean; className?: string }) {
  const { estado, atualizar } = useEstado()
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')
  if (!materiaId) return null
  const p = pareiEmDe(estado, materiaId)
  const hoje = hojeDoApp()
  const salvar = () => {
    atualizar((e) => definirPareiEm(e, materiaId, texto, hoje))
    setEditando(false)
  }
  if (editando)
    return (
      <form
        className={`parei-em editando ${className}`}
        onSubmit={(ev) => {
          ev.preventDefault()
          salvar()
        }}
      >
        <label>
          <span>Parei em</span>
          <input
            autoFocus
            value={texto}
            maxLength={MAX_PAREI_EM}
            placeholder="Ex.: cap. 3, art. 54, questão 12"
            onChange={(ev) => setTexto(ev.target.value)}
            onKeyDown={(ev) => ev.key === 'Escape' && setEditando(false)}
          />
        </label>
        <button type="submit" className="botao pequeno">
          Salvar
        </button>
        <button type="button" className="botao secundario pequeno" onClick={() => setEditando(false)}>
          Cancelar
        </button>
      </form>
    )
  const abrir = () => {
    setTexto(p?.texto ?? '')
    setEditando(true)
  }
  if (!p)
    return soLer ? null : (
      <div className={`parei-em ${className}`}>
        <button type="button" className="link-discreto" onClick={abrir}>
          + Anotar onde parei
        </button>
      </div>
    )
  return (
    <div className={`parei-em ${className}`}>
      <span className="parei-em-texto">
        <b>Parei em:</b> {p.texto} <small>({quando(p.em, hoje)})</small>
      </span>
      {!soLer && (
        <button type="button" className="link-discreto" onClick={abrir} aria-label="Editar onde parei">
          Editar
        </button>
      )}
    </div>
  )
}
