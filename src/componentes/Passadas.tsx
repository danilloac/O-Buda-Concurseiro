import { passadaDaMateria, ROTULO_META } from '../dominio/giro'
import type { FaixaMeta } from '../dominio/tipos'

/**
 * "Prefiro ciclos curtos": em que passada a matéria está rumo à meta em destaque
 * (bolinhas cheias = passadas feitas). As metas não mudam, só a divisão.
 */
export function Passadas({ feito, faixa, tamanho, className = '' }: { feito: number; faixa: FaixaMeta; tamanho: number; className?: string }) {
  const p = passadaDaMateria(feito, faixa, tamanho)
  if (!p) return null
  const completas = p.feitas >= p.total
  const texto = completas ? `${p.total} de ${p.total} passadas` : `Passada ${p.atual} de ${p.total}`
  return (
    <span
      className={`passadas ${className}`.trim()}
      title={`Passadas de ${tamanho} min rumo ao ${ROTULO_META[p.alvo]} (${faixa[p.alvo]} min). As metas da matéria não mudam.`}
    >
      {p.total <= 12 && (
        <span className="passadas-bolinhas" aria-hidden="true">
          {Array.from({ length: p.total }, (_, i) => (
            <i key={i} className={i < p.feitas ? 'feita' : i === p.feitas ? 'atual' : ''} />
          ))}
        </span>
      )}
      <span className="passadas-texto">
        {texto} · {tamanho} min
      </span>
    </span>
  )
}
