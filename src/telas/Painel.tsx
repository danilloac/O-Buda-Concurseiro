import { Link } from 'react-router-dom'
import { BotaoTec } from '../componentes/BotaoTec'
import { useEstado } from '../dados/Estado'
import { Constancia } from '../componentes/Ritmo'
import { IntroTela } from '../componentes/Ajuda'
import { hojeDoApp } from '../dados/hoje'
import { bloco } from '../componentes/catalogo'
import { BlocosOrganizaveis } from '../componentes/BlocosOrganizaveis'

export function Painel() {
  const { estado } = useEstado()
  if (estado.log.length === 0) {
    return (
      <>
        <header className="topo">
          <h1>Painel</h1>
          <BotaoTec />
        </header>
        <Constancia hoje={hojeDoApp()} />
        <section className="cartao">
          <p className="vazio">Os gráficos aparecem quando houver questões no Log.</p>
          <Link to="/registrar" className="botao">
            Lançar questões
          </Link>
        </section>
      </>
    )
  }

  const blocos = ['visao', 'tempo', 'constancia', 'conquistas', 'resumo', 'graficos', 'por-materia', 'tabela-materias', 'tabela-semanas'].map(bloco)

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Visão geral e gráficos</div>
          <h1>Painel</h1>
        </div>
        <BotaoTec />
      </header>
      <IntroTela id="painel" titulo="Sua evolução em números">
        <p>Questões por semana, acerto semanal contra a meta e acerto por matéria, da mais fraca para a mais forte. Use para decidir onde apertar no próximo ciclo.</p>
      </IntroTela>

      <BlocosOrganizaveis tela="painel" blocos={blocos} />
    </>
  )
}
