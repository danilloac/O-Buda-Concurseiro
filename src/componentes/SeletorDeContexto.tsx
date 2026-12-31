import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { gravarContextoDaColeta } from '../dominio/fontes/alvoDaColeta'
import { resolverAlvo } from '../dominio/fontes/alvoUnico'

/**
 * Para qual recorte a coleta vale: o plano inteiro (agregado) ou um concurso. Só aparece com mais de um concurso no plano.
 * Os concursos nunca são misturados automaticamente; com bancas diferentes o agregado não tem uma banca só, e a pessoa escolhe.
 */
export function SeletorDeContexto() {
  const { estado, atualizar } = useEstado()
  const r = resolverAlvo(estado, hojeDoApp())
  const c = r.contexto
  if (!c.varios) return null
  const valor = c.efetivo.tipo === 'concurso' ? c.efetivo.provaId : '__plano__'
  const trocar = (v: string) => atualizar((e) => gravarContextoDaColeta(e, v === '__plano__' ? { tipo: 'plano' } : { tipo: 'concurso', provaId: v }))
  return (
    <fieldset className="seletor-contexto">
      <legend>Para qual concurso você está coletando</legend>
      <label>Recorte
        <select value={valor} onChange={(ev) => trocar(ev.target.value)} aria-describedby="ctx-ajuda">
          <option value="__plano__">Plano inteiro (agregado){c.bancasDiferentes ? ' – bancas diferentes' : ''}</option>
          {c.concursos.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.banca ? ` (${x.banca})` : ''}</option>)}
        </select>
      </label>
      <p id="ctx-ajuda" className="discreto">
        {c.precisaEscolher && 'Seu plano tem concursos de bancas diferentes: escolha um concurso para planejar e importar com banca, órgão e cargo certos. '}
        {c.efetivo.tipo === 'plano' ? 'Agregado só vale quando os concursos são da mesma banca; órgão e cargo vêm do critério do plano.' : `Órgão, cargo e área abaixo valem só para ${c.nome}. Os outros concursos não são misturados.`}
        {' '}A previsão de pontos continua calculada para o plano; este recorte orienta a coleta, a importação e os filtros.
      </p>
    </fieldset>
  )
}
