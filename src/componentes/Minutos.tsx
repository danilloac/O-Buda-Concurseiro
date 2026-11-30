/** Contador de minutos de 5 em 5: −5 · valor · +5 · +15. Passar do máximo fica em destaque. */
export function Passo({ rotulo, valor, max, onDelta }: { rotulo: string; valor: number; max?: number; onDelta: (d: number) => void }) {
  const passou = max !== undefined && max > 0 && valor >= max
  return (
    <div className={`passo-min${passou ? ' no-maximo' : ''}`} role="group" aria-label={`Minutos de ${rotulo}`}>
      <button aria-label={`Tirar 5 minutos de ${rotulo}`} disabled={valor <= 0} onClick={() => onDelta(-5)}>
        −
      </button>
      <output aria-live="polite">
        {valor}
        <small> min</small>
      </output>
      <button aria-label={`Somar 5 minutos em ${rotulo}`} onClick={() => onDelta(5)}>
        +5
      </button>
      <button aria-label={`Somar 15 minutos em ${rotulo}`} onClick={() => onDelta(15)}>
        +15
      </button>
    </div>
  )
}
