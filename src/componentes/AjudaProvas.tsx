import { AJUDA_PROVAS, situacaoDasProvas, type FichaContavel } from '../dominio/ajudaProvas'

/**
 * Ajuda de "quais provas importar e quantas". O texto vem de dominio/ajudaProvas.ts (um só lugar para a Central e o assistente).
 * O essencial fica à vista; o resto, recolhido.
 */
export function AjudaProvas({ provas }: { provas: FichaContavel[] }) {
  const a = AJUDA_PROVAS
  const s = situacaoDasProvas(provas)
  return (
    <aside className="ajuda-provas" aria-label={a.titulo}>
      <h3>{a.titulo}</h3>
      <p className="ajuda-provas-situacao" aria-live="polite">
        <b>{s.frase}</b>
        {s.semData > 0 && ` ${s.semData} sem data.`}
        {s.semTotal > 0 && ` ${s.semTotal} sem total de questões.`}
      </p>
      {a.essencial.map((t) => (
        <p key={t} className="discreto">
          {t}
        </p>
      ))}
      <details>
        <summary>Ver o detalhe</summary>
        <h4>{a.quais.titulo}</h4>
        <ol>
          {a.quais.itens.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <p className="discreto">{a.quais.pesos}</p>
        <p className="discreto">{a.quais.recencia}</p>
        <h4>Evite</h4>
        <ul>
          {a.quais.evitar.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <h4>{a.quantas.titulo}</h4>
        <ul>
          {a.quantas.itens.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <h4>{a.ter.titulo}</h4>
        <ul>
          {a.ter.itens.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </details>
    </aside>
  )
}
