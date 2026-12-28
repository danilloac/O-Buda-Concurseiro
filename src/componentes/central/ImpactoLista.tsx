import type { LinhaImpacto } from '../../dominio/central'

/** O que mudou nas prioridades (antes → depois), com o motivo. */
export function ImpactoLista({ linhas, resumo }: { linhas: LinhaImpacto[]; resumo?: string }) {
  if (!linhas.length) return <p className="discreto">{resumo ?? 'Nenhuma prioridade mudou o bastante para aparecer aqui.'}</p>
  return (
    <ul className="impacto-lista">
      {linhas.map((l, k) => (
        <li key={k}>
          <span className="impacto-titulo">{l.titulo}</span>
          <span className="impacto-numeros">
            <span className="discreto">{l.antes}</span> → <b>{l.depois}</b>
          </span>
          {l.motivo && <span className="discreto impacto-motivo">Motivo: {l.motivo}</span>}
        </li>
      ))}
    </ul>
  )
}
