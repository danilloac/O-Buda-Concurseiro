import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { retaFinalDe, situacaoDoSimulado } from '../dominio/retaFinal'

/** Card da tela Hoje nas últimas semanas antes da prova do plano. Some fora da reta final. */
export function CartaoRetaFinal() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const reta = retaFinalDe(estado, hoje)
  if (!reta) return null
  const sim = situacaoDoSimulado(estado, hoje)
  const risco = estado.materias.filter((m) => reta.emRisco[m.id])
  return (
    <section className="cartao reta-final" aria-label="Reta final">
      <div className="secao-titulo">
        <h2>Reta final</h2>
        <span className="chip primaria">
          faltam {reta.dias} {reta.dias === 1 ? 'dia' : 'dias'}
        </span>
      </div>
      <ul className="reta-linhas">
        <li>
          Hoje o plano dá <b>{Math.round(reta.pctErros * 100)}%</b> do tempo ao caderno de erros ({reta.motivoErros}) e <b>{Math.round(reta.pctRevisao * 100)}%</b> à revisão (
          {reta.motivoRevisao}). As matérias seguem o balanceamento de sempre (até 5 matérias, de 15 a 60 min cada).
        </li>
        <li>
          {sim.desde === null ? (
            <>
              Você ainda não registrou nenhum simulado. Faça um nesta semana para ver onde a nota está: <Link to="/simulados">registrar simulado</Link>.
            </>
          ) : sim.precisa ? (
            <>
              Seu último simulado foi há {sim.desde} {sim.desde === 1 ? 'dia' : 'dias'}. Faça outro nesta semana: <Link to="/simulados">registrar simulado</Link>.
            </>
          ) : (
            <>
              Último simulado há {sim.desde} {sim.desde === 1 ? 'dia' : 'dias'}. Em dia.
            </>
          )}
        </li>
      </ul>
      {risco.length > 0 && (
        <p className="discreto" style={{ margin: '0 0 4px' }}>
          Abaixo da nota mínima na <Link to="/nota-simulada">Nota simulada</Link> (eliminatório), vão na frente: {risco.map((m) => m.nome).join(', ')}.
        </p>
      )}
      <p className="discreto" style={{ margin: '0 0 4px' }}>
        As matérias entram pelo retorno em pontos por hora, inclusive conteúdo novo quando compensa (veja em Por que estudar isso agora? no Próximo). A Zona de pontos só desempata (<Link to="/pontos-da-prova">ver Pontos da prova</Link>).
      </p>
      <p className="discreto cfg-nota" style={{ marginTop: 8 }}>
        Não quer este modo? Desligue em <Link to="/configuracao">Configuração</Link>.
      </p>
    </section>
  )
}
