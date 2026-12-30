import { useMemo, useState } from 'react'
import { useEstado } from '../../dados/Estado'
import { hojeDoApp } from '../../dados/hoje'
import { promptDeReanalise } from '../../dominio/centralProvas'
import { provasParaReclassificar } from '../../dominio/dpqProvas'
import { rotuloDaProva } from '../../dominio/provasAnteriores'

/**
 * Provas que ficaram fora das previsões por cobertura real insuficiente (menos de 90% das questões ligadas a assunto). Aceitar questões
 * sem item resolve a pendência, mas não as torna conhecidas para a estatística: a lista começa pelas provas com mais questões desconhecidas,
 * que mais ampliam a amostra quando reclassificadas por uma IA externa (o app só gera o prompt e recebe a resposta colada).
 */
export function ProvasParaReclassificar() {
  const { estado, lerEstado } = useEstado()
  const lista = useMemo(() => provasParaReclassificar(estado, 'todos', hojeDoApp()), [estado])
  const [copiada, setCopiada] = useState('')
  if (!lista.length) return null
  return (
    <section className="cartao" aria-label="Provas para reclassificar">
      <h3>Provas que valem reclassificar</h3>
      <p className="discreto">
        {lista.length === 1 ? 'Esta prova está' : `Estas ${lista.length} provas estão`} fora das previsões porque menos de 90% das questões foram ligadas a um assunto. Questão aceita sem item não conta como conhecida.
        A lista começa pelas provas que mais ampliam a amostra por questão reclassificada (peso na previsão pela semelhança e recência, dividido pelas questões que faltam classificar).
      </p>
      <ul className="lista-ligacoes">
        {lista.map((x) => (
          <li key={x.prova.id}>
            <span>
              <b>{rotuloDaProva(x.prova)}</b>{' '}
              <small className="discreto">
                {x.desconhecidas} de {x.total} questões desconhecidas ({Math.round(x.coberturaReal * 100)}% classificadas) · classificar pelo menos {x.custoParaVoltar} traz a prova de volta à previsão
              </small>
            </span>
            <span className="acoes">
              <button
                className="botao secundario pequeno"
                onClick={() => {
                  void navigator.clipboard?.writeText(promptDeReanalise(lerEstado(), x.prova)).then(() => setCopiada(x.prova.id), () => setCopiada(''))
                }}
              >
                {copiada === x.prova.id ? 'Prompt copiado' : 'Copiar prompt de reanálise'}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
