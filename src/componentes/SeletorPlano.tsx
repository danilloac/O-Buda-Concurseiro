import { useNavigate } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { todosOsPlanos, trocarPlano } from '../dominio/planos'

/** Troca o plano de estudo ativo. Só aparece com mais de um plano (com um só, leva à tela Planos). */
export function SeletorPlano() {
  const { cofre, atualizarCofre } = useEstado()
  const ir = useNavigate()
  const planos = todosOsPlanos(cofre)
  if (planos.length < 2) return null
  return (
    <label className="seletor-plano">
      <span>Plano de estudo</span>
      <select
        value={cofre.atual.planoId}
        onChange={(ev) => {
          if (ev.target.value === '__gerenciar') return ir('/planos')
          atualizarCofre((c) => trocarPlano(c, ev.target.value))
        }}
      >
        {planos.map((p) => (
          <option key={p.planoId} value={p.planoId}>
            {p.parametros.concurso || 'Sem nome'}
          </option>
        ))}
        <option value="__gerenciar">Gerenciar planos…</option>
      </select>
    </label>
  )
}
