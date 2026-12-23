import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataPorExtenso } from '../dominio/datas'
import { linhasDoGiro, resumoDoGiro } from '../dominio/giro'
import { Dica } from '../componentes/Ajuda'
import { BlocosOrganizaveis } from '../componentes/BlocosOrganizaveis'
import { bloco } from '../componentes/catalogo'

function saudacao(h = new Date().getHours()) {
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

export function Hoje() {
  const { estado, cofre } = useEstado()
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const blocos = ['provas', 'reta-final', 'numeros', 'proximo', 'aviso-edital', 'trilha', 'semana', 'sequencia', 'edital-visto', 'lembretes'].map(bloco)

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre data">{dataPorExtenso()}</div>
          <h1>{saudacao()}! Bora girar.</h1>
        </div>
        <span className="topo-chips">
          {cofre.outros.length > 0 && (
            <Link className="chip" to="/planos" title="Trocar de plano">
              {estado.parametros.concurso}
            </Link>
          )}
          <span className="chip primaria">
            Ciclo {resumo.numero} <Dica termo="giro" />
          </span>
        </span>
      </header>

      <BlocosOrganizaveis tela="hoje" blocos={blocos} />
    </>
  )
}
