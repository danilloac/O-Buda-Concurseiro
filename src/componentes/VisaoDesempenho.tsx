import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataCurta } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { acertoDaVisao, dominioDasMaterias, janelaDaVisao, type PeriodoVisao } from '../dominio/visaoDesempenho'
import { EstadoDominio } from './EstadoDominio'

const pct = (v: number) => `${Math.round(v * 100)}%`
const MAX_ATENCAO = 5

const PERIODOS: { id: PeriodoVisao; nome: string }[] = [
  { id: 7, nome: '7 dias' },
  { id: 30, nome: '30 dias' },
  { id: 'ciclo', nome: 'Ciclo' },
]

/**
 * Visão de Desempenho: responde "como estou indo?" com acerto no período (com amostra e comparação quando existe)
 * e a lista de matérias críticas ou fracas. Só reúne o que o motor já calcula; falta de dado vira "sem dados".
 */
export function VisaoDesempenho() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const [periodo, setPeriodo] = useState<PeriodoVisao>(7)
  const janela = useMemo(() => janelaDaVisao(estado, hoje, periodo), [estado, hoje, periodo])
  const acerto = useMemo(() => acertoDaVisao(estado, hoje, periodo), [estado, hoje, periodo])
  const dom = useMemo(() => dominioDasMaterias(estado, hoje), [estado, hoje])
  const meta = estado.parametros.metaAcerto
  const v = acerto.comparacao?.variacao ?? null
  const semNada = estado.log.length === 0

  return (
    <section className="cartao visao-desempenho" aria-label="Visão do desempenho">
      <div className="secao-titulo">
        <h2>Como estou indo</h2>
        <div className="segmentado" role="radiogroup" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={String(p.id)} type="button" role="radio" aria-checked={periodo === p.id} onClick={() => setPeriodo(p.id)}>
              {p.nome}
            </button>
          ))}
        </div>
      </div>
      <p className="discreto">
        Período: {janela.rotulo}, de {dataCurta(janela.de)} a {dataCurta(janela.ate)}.
      </p>
      <div className="kpis tres">
        <div className="kpi">
          <span className="kpi-rotulo">Acerto</span>
          <b>{acerto.medida.valor === null ? 'sem dados' : pct(acerto.medida.valor)}</b>
          <span className="discreto">
            {acerto.medida.n > 0 ? `${acerto.medida.n} questões · meta ${pct(meta)}` : `nenhuma questão no período · meta ${pct(meta)}`}
          </span>
          {v !== null && (
            <span className={`discreto ind-var ${v >= 0 ? 'bom' : 'ruim'}`}>
              {v >= 0 ? '+' : '−'}
              {Math.abs(v * 100).toFixed(1).replace('.', ',')} p.p. contra o período anterior de mesmo tamanho
            </span>
          )}
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Matérias na meta</span>
          <b>{dom.diagnosticadas ? `${dom.naMeta} de ${dom.diagnosticadas}` : 'sem dados'}</b>
          <span className="discreto">{dom.diagnosticadas ? 'entre as que já têm diagnóstico' : 'ainda sem questões para diagnosticar'}</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Sem diagnóstico</span>
          <b>{dom.semDiagnostico.length}</b>
          <span className="discreto">{dom.semDiagnostico.length ? `de ${dom.total} matérias` : 'todas diagnosticadas'}</span>
        </div>
      </div>
      {acerto.aviso && <p className="aviso-ind">{acerto.aviso}</p>}

      <h3>Pontos de atenção</h3>
      {semNada ? (
        <p className="vazio">Os pontos de atenção aparecem quando houver questões no Log.</p>
      ) : dom.atencao.length === 0 ? (
        <p className="discreto">
          {dom.diagnosticadas ? 'Nenhuma matéria crítica ou fraca entre as diagnosticadas.' : 'Nenhuma matéria tem questões suficientes para dizer onde está o problema.'}
        </p>
      ) : (
        <ul className="visao-atencao">
          {dom.atencao.slice(0, MAX_ATENCAO).map((l) => (
            <li key={l.materia.id}>
              <b>{l.materia.nome}</b>
              <EstadoDominio d={l.dominio} forma="barra" meta={meta} />
            </li>
          ))}
        </ul>
      )}
      {dom.atencao.length > MAX_ATENCAO && (
        <p className="discreto">
          Mais {dom.atencao.length - MAX_ATENCAO} no <Link to="/raio-x">Raio-X</Link> e na <Link to="/saude">Saúde da preparação</Link>.
        </p>
      )}
      {dom.semDiagnostico.length > 0 && (
        <details className="visao-sem-diagnostico">
          <summary>Sem diagnóstico ({dom.semDiagnostico.length}): fora da lista acima, sem número</summary>
          <ul className="visao-atencao">
            {dom.semDiagnostico.map((l) => (
              <li key={l.materia.id}>
                <b>{l.materia.nome}</b>
                <EstadoDominio d={l.dominio} forma="linha" />
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="discreto visao-links">
        Detalhes: <Link to="/evolucao">Evolução</Link> · <Link to="/saude">Saúde da preparação</Link> · <Link to="/nota-simulada">Nota simulada</Link> · <Link to="/historico">Histórico</Link>
      </p>
    </section>
  )
}
