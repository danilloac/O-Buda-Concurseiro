import type { ItemUrgencia } from '../dominio/giro'

const ICONE: Record<ItemUrgencia['tipo'], string> = {
  revisao: '📖',
  erros: '✍️',
  nucleo: '🎯',
  cauda: '🧩',
  questoes: '🎯',
}

/** "O que fazer agora": as frentes com mais minutos faltando para o mínimo da semana. */
export function OQueFazer({ itens, limite = 4 }: { itens: ItemUrgencia[]; limite?: number }) {
  return (
    <section className="cartao">
      <div className="secao-titulo">
        <h2>O que fazer agora</h2>
        <span className="discreto">sem ordem fixa: escolha pela energia</span>
      </div>
      {itens.length === 0 ? (
        <p className="aviso-ok" style={{ margin: 0 }}>
          🎉 Giro completo: tudo no mínimo. Hora de fechar o giro.
        </p>
      ) : (
        <ol className="urgencias">
          {itens.slice(0, limite).map((x, i) => (
            <li key={x.rotulo} className={`urg ${x.tipo}`}>
              <span className="urg-n">{i + 1}</span>
              <span className="urg-ic" aria-hidden="true">
                {ICONE[x.tipo]}
              </span>
              <span className="urg-txt">{x.rotulo}</span>
              <span className="urg-min">faltam {x.faltam} min</span>
            </li>
          ))}
        </ol>
      )}
      {itens.length > limite && <p className="discreto" style={{ margin: '8px 0 0' }}>+ {itens.length - limite} frentes abaixo do mínimo</p>}
    </section>
  )
}
