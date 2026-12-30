import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { linhasDoGiro } from '../dominio/giro'
import { materiasEmAtencao, ritmoDasMaterias } from '../dominio/ritmoMaterias'
import { AtencaoMaterias } from '../componentes/AtencaoMaterias'

/** Página das matérias pedindo atenção, aberta pelo aviso da tela Hoje. */
export function Atencao() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const linhas = linhasDoGiro(estado)
  const vazio = materiasEmAtencao(ritmoDasMaterias(estado, linhas, hoje)).length === 0
  return (
    <div className="pagina-atencao">
      <header className="topo">
        <div>
          <div className="sobre">
            <Link to="/" className="link-discreto">
              ← Hoje
            </Link>
          </div>
          <h1>Matérias pedindo atenção</h1>
        </div>
      </header>
      {vazio ? (
        <section className="cartao">
          <p>Nenhuma matéria parada ou atrasada agora. Tudo no ritmo.</p>
          <Link to="/" className="botao">
            Voltar ao Hoje
          </Link>
        </section>
      ) : (
        <AtencaoMaterias linhas={linhas} hoje={hoje} limite={50} />
      )}
    </div>
  )
}
