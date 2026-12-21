import { useMemo } from 'react'
import { ExemploVazio } from '../componentes/ExemploVazio'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { MapaDePontos } from '../componentes/MapaDePontos'
import { rascunhoDoEstado } from '../dominio/importacao'
import { mapaDePontos } from '../dominio/mapaPontos'

/** Onde estão os pontos da prova (matérias e tópicos) e quantas questões cada tópico deve ter. */
export function PontosDaProva() {
  const { estado } = useEstado()
  const mapa = useMemo(() => mapaDePontos(rascunhoDoEstado(estado).materias), [estado])

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Pontos da prova</h1>
        </div>
        <Link className="botao secundario pequeno" to="/importar">
          Subir provas ou edital
        </Link>
      </header>
      <IntroTela id="pontos-da-prova" titulo="Onde a nota se decide">
        <p>
          Cada matéria vale as questões dela no quadro de provas vezes o peso. A <b>Zona de pontos</b> reúne as matérias e os tópicos que, juntos, valem
          metade da nota. A previsão reparte as questões de cada matéria pelos tópicos que mais caíram nas provas anteriores. Para cruzar com o seu acerto,
          veja <Link to="/nota-simulada">Onde ganho mais pontos</Link> na Nota simulada.
        </p>
      </IntroTela>

      {mapa.materias.length === 0 ? (
        <section className="cartao vazio-grande">
          <h2>Sem edital para analisar</h2>
          <p className="discreto">Importe o edital e as provas anteriores da banca para ver onde estão os pontos e a previsão por tópico.</p>
          <ExemploVazio
            linhas={[
              { nome: 'Princípios constitucionais', detalhe: '8 de 40 questões previstas', valor: '20%', barra: 0.2 },
              { nome: 'Atos administrativos', detalhe: '6 de 40 questões previstas', valor: '15%', barra: 0.15 },
              { nome: 'Licitações e contratos', detalhe: '4 de 40 questões previstas', valor: '10%', barra: 0.1 },
            ]}
          />
          <Link className="botao" to="/importar">
            Importar o edital
          </Link>
        </section>
      ) : (
        <section className="cartao">
          <MapaDePontos mapa={mapa} />
        </section>
      )}
    </>
  )
}
