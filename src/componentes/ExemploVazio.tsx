export interface LinhaExemplo {
  nome: string
  detalhe?: string
  valor: string
  /** 0 a 1: largura da barra (opcional). */
  barra?: number
}

/**
 * Tela ainda sem dados: um exemplo apagado de como ela fica preenchida.
 * É só ilustração (não responde a toques nem é lido por leitor de tela).
 */
export function ExemploVazio({ linhas }: { linhas: LinhaExemplo[] }) {
  return (
    <div className="exemplo-vazio" aria-hidden="true">
      <span className="exemplo-selo">Exemplo</span>
      <ul>
        {linhas.map((l) => (
          <li key={l.nome}>
            <span className="exemplo-txt">
              <b>{l.nome}</b>
              {l.detalhe && <small>{l.detalhe}</small>}
              {l.barra != null && (
                <span className="exemplo-barra">
                  <span style={{ width: `${Math.round(l.barra * 100)}%` }} />
                </span>
              )}
            </span>
            <span className="exemplo-valor">{l.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
