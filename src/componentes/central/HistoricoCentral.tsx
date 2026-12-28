import { useEstado } from '../../dados/Estado'
import { centralDe } from '../../dominio/central'
import { ImpactoLista } from './ImpactoLista'

const quando = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Tudo que entrou ou mudou na Central, com a fonte e o impacto de cada atualização. */
export function HistoricoCentral() {
  const { estado } = useEstado()
  const eventos = centralDe(estado).eventos
  return (
    <section className="cartao">
      <h2>Histórico de atualizações</h2>
      {eventos.length === 0 ? (
        <p className="vazio-texto">Ainda nada foi atualizado pela Central. Cada prova, correção, retificação ou versão registrada aparece aqui, com a fonte e o que mudou nas prioridades.</p>
      ) : (
        <ol className="eventos">
          {eventos.map((ev) => (
            <li key={ev.id}>
              <b>{ev.titulo}</b>
              <div className="discreto">
                {quando(ev.em)}
                {ev.fonte ? ` · fonte: ${ev.fonte}` : ''}
                {ev.detalhe ? ` · ${ev.detalhe}` : ''}
              </div>
              {ev.impacto && ev.impacto.length > 0 && (
                <details>
                  <summary>O que mudou nas prioridades ({ev.impacto.length})</summary>
                  <ImpactoLista linhas={ev.impacto} />
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
