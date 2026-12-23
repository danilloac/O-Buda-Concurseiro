import { concluida, type LinhaGiro } from '../dominio/giro'

const R = 52
const C = 2 * Math.PI * R

/**
 * Rosca do giro: cada fatia é uma matéria, do tamanho do seu ideal na semana.
 * A parte preenchida da fatia é o quanto ela já andou até o ideal.
 */
export function RoscaGiro({ linhas, pct }: { linhas: LinhaGiro[]; pct: number }) {
  const total = linhas.reduce((a, l) => a + l.metas.ideal, 0)
  if (!total) return null
  const folga = linhas.length > 1 ? Math.min(3, C / linhas.length / 4) : 0
  let inicio = 0
  const fatias = linhas
    .filter((l) => l.metas.ideal > 0)
    .map((l) => {
      const tam = (l.metas.ideal / total) * C
      const f = { l, inicio, tam: Math.max(0, tam - folga), feito: Math.min(1, l.minutos / l.metas.ideal) }
      inicio += tam
      return f
    })
  const noMinimo = linhas.filter((l) => concluida(l.status)).length
  return (
    <div className="rosca-giro">
      <svg viewBox="0 0 132 132" role="img" aria-label={`Distribuição do ciclo: ${pct}% do ideal, ${noMinimo} de ${linhas.length} matérias no mínimo`}>
        <g transform="rotate(-90 66 66)">
          {fatias.map(({ l, inicio, tam, feito }) => (
            <g key={l.materia.id}>
              <title>{`${l.materia.nome}: ${l.minutos} min feitos · mín ${l.metas.minimo} · ideal ${l.metas.ideal} · máx ${l.metas.maximo} min (${Math.round((l.metas.ideal / total) * 100)}% da semana)`}</title>
              <circle className="rg-trilho" cx="66" cy="66" r={R} strokeDasharray={`${tam} ${C}`} strokeDashoffset={-inicio} />
              {feito > 0 && (
                <circle
                  className={`rg-feito${concluida(l.status) ? ' ok' : ''}`}
                  cx="66"
                  cy="66"
                  r={R}
                  strokeDasharray={`${tam * feito} ${C}`}
                  strokeDashoffset={-inicio}
                />
              )}
            </g>
          ))}
        </g>
        <text x="66" y="64" className="rg-pct">
          {pct}%
        </text>
        <text x="66" y="82" className="rg-sub">
          do ideal
        </text>
      </svg>
      <ul className="rg-legenda">
        <li>
          <span className="rg-ponto ok" aria-hidden="true" /> No mínimo
        </li>
        <li>
          <span className="rg-ponto andamento" aria-hidden="true" /> Em andamento
        </li>
        <li>
          <span className="rg-ponto falta" aria-hidden="true" /> Falta
        </li>
        <li className="discreto">Cada fatia é uma matéria, do tamanho do seu ideal.</li>
      </ul>
    </div>
  )
}
