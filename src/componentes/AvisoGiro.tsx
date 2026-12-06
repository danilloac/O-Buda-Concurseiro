import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { diasDoGiro } from '../dominio/giro'

/** Um giro é uma semana: a partir do 7º dia, lembra de fechar (na Hoje leva ao Giro; no Giro abre a confirmação). */
export function AvisoGiroVencido({ fechar }: { fechar?: () => void }) {
  const { estado } = useEstado()
  const dias = diasDoGiro(estado, hojeISO())
  if (dias < 7) return null
  return (
    <div className="aviso aviso-giro" role="status">
      <span>
        <strong>O Giro {estado.giro.numero} começou há {dias} dias.</strong> Um giro é uma semana: feche para começar o próximo com os minutos zerados.
      </span>
      {fechar ? (
        <button type="button" className="botao pequeno" onClick={fechar}>
          Fechar giro
        </button>
      ) : (
        <Link className="botao pequeno" to="/giro?fechar=1">
          Fechar giro
        </Link>
      )}
    </div>
  )
}
