import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { hojeISO } from '../dominio/datas'
import { saudeDaPreparacao, type Indicador, type SituacaoSaude } from '../dominio/saude'

const SELO: Record<SituacaoSaude, { texto: string; classe: string }> = {
  problema: { texto: 'Problema', classe: 'alerta' },
  atencao: { texto: 'Atenção', classe: 'atencao' },
  'sem-dados': { texto: 'Sem dados', classe: 'neutro' },
  ok: { texto: 'Em dia', classe: 'bem' },
}

function CartaoIndicador({ i }: { i: Indicador }) {
  const s = SELO[i.situacao]
  return (
    <article className={`cartao saude-card saude-${i.situacao}`}>
      <div className="secao-titulo">
        <h2>{i.nome}</h2>
        <span className={`selo ${s.classe}`}>{s.texto}</span>
      </div>
      <p className="saude-resumo">{i.resumo}</p>
      {i.detalhes.length > 0 && (
        <ul className="saude-detalhes discreto">
          {i.detalhes.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
      {i.acao && (
        <Link to={i.acao.rota} className={`botao ${i.situacao === 'problema' ? '' : 'secundario'}`}>
          {i.acao.texto} →
        </Link>
      )}
    </article>
  )
}

/** Visão única da preparação: cada indicador, o que está errado e a tela que resolve. */
export function Saude() {
  const { estado } = useEstado()
  const hoje = hojeISO()
  const saude = useMemo(() => saudeDaPreparacao(estado, hoje), [estado, hoje])
  const c = saude.contagem
  const pedem = c.problema + c.atencao
  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Saúde da preparação</h1>
        </div>
      </header>
      <IntroTela id="saude" titulo="Onde a preparação precisa de ajuda">
        <p>
          Nove verificações com os mesmos cálculos das outras telas, dos pontos que mais pedem ação para os que estão em dia. Cada problema traz o atalho para a tela que resolve. Quando
          faltam dados, o indicador diz isso em vez de apontar um problema. Os números são estimativas, não garantias.
        </p>
      </IntroTela>

      <section className="cartao saude-resumo-geral" aria-live="polite">
        <b>{pedem === 0 ? 'Nenhum ponto pedindo ação agora.' : `${pedem} ${pedem === 1 ? 'ponto pede' : 'pontos pedem'} ação.`}</b>
        <span className="discreto">
          {c.problema} {c.problema === 1 ? 'problema' : 'problemas'} · {c.atencao} {c.atencao === 1 ? 'atenção' : 'atenções'} · {c['sem-dados']} sem dados · {c.ok} em dia
          {saude.diasProva !== null && ` · prova em ${saude.diasProva} ${saude.diasProva === 1 ? 'dia' : 'dias'}`}
        </span>
      </section>

      <div className="grade duas saude-grade">
        {saude.indicadores.map((i) => (
          <CartaoIndicador key={i.id} i={i} />
        ))}
      </div>
    </>
  )
}
