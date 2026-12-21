import { Link } from 'react-router-dom'
import { BotaoTec } from '../componentes/BotaoTec'
import { useEstado } from '../dados/Estado'
import { TempoPeriodo } from '../componentes/TempoPeriodo'
import { Constancia } from '../componentes/Ritmo'
import { IntroTela } from '../componentes/Ajuda'
import { faixaAcerto, fmtPct } from '../dominio/log'
import { porMateria, porSemana, resumoGeral, semanasDoLog } from '../dominio/painel'
import { hojeISO } from '../dominio/datas'
import { BlocosOrganizaveis, type Bloco } from '../componentes/BlocosOrganizaveis'
import { GraficoColunas, GraficoLinha, Minilinha, type Ponto } from '../componentes/Graficos'

const curta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const pct0 = (v: number) => `${Math.round(v * 100)}%`

export function Painel() {
  const { estado } = useEstado()
  const meta = estado.parametros.metaAcerto
  const r = resumoGeral(estado)
  const hoje = hojeISO()
  const semanas = porSemana(estado.log, semanasDoLog(estado.log, hoje))
  const materias = porMateria(estado, hoje)
  const fracas = [...materias].sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))

  if (estado.log.length === 0) {
    return (
      <>
        <header className="topo">
          <h1>Painel</h1>
          <BotaoTec />
        </header>
        <Constancia hoje={hojeISO()} />
        <section className="cartao">
          <p className="vazio">Os gráficos aparecem quando houver questões no Log.</p>
          <Link to="/registrar" className="botao">
            Lançar questões
          </Link>
        </section>
      </>
    )
  }

  const colunas: Ponto[] = semanas.map((s) => ({
    rotulo: curta(s.semana),
    valor: s.resolvidas,
    dica: (
      <>
        <strong>Semana de {curta(s.semana)}</strong>
        <span>{s.resolvidas} questões</span>
      </>
    ),
  }))
  const linha: Ponto[] = semanas.map((s) => ({
    rotulo: curta(s.semana),
    valor: s.pct,
    dica: (
      <>
        <strong>Semana de {curta(s.semana)}</strong>
        <span>
          {s.pct === null ? 'Sem questões' : `${fmtPct(s.pct)} de acerto · ${s.acertos}/${s.resolvidas}`}
        </span>
      </>
    ),
  }))

  const blocos: Bloco[] = [
    { id: 'tempo', titulo: 'Tempo de estudo', largura: 'cheia', conteudo: <TempoPeriodo /> },
    { id: 'constancia', titulo: 'Constância', largura: 'cheia', conteudo: <Constancia hoje={hoje} /> },
    { id: 'resumo', titulo: 'Resumo geral', largura: 'cheia', conteudo: (
      <section className="kpis quatro" aria-label="Resumo geral">
        <div className="kpi">
          <span className="kpi-rotulo">Questões</span>
          <b>{r.resolvidas}</b>
          <span className="discreto">{r.acertos} acertos</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Acerto geral</span>
          <b>{fmtPct(r.pct)}</b>
          <span className="discreto">meta {pct0(meta)}</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Giros completos</span>
          <b>{r.girosCompletos}</b>
          <span className="discreto">giro {estado.giro.numero} em andamento</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Por dia de estudo</span>
          <b>{Math.round(r.mediaPorDia)}</b>
          <span className="discreto">{r.diasEstudados} dias com questões</span>
        </div>
      </section>

    ) },
    { id: 'graficos', titulo: 'Questões e acerto por semana', largura: 'cheia', conteudo: (
      <div className="grade graficos">
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Questões por semana</h2>
          </div>
          <GraficoColunas pontos={colunas} formato={(v) => String(v)} rotuloEixo="Questões resolvidas por semana" />
        </section>
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Acerto semanal</h2>
          </div>
          <GraficoLinha
            pontos={linha}
            formato={pct0}
            rotuloEixo="Percentual de acerto por semana"
            referencia={{ valor: meta, rotulo: `meta ${pct0(meta)}` }}
          />
        </section>
      </div>

    ) },
    { id: 'por-materia', titulo: 'Acerto por matéria', largura: 'cheia', conteudo: (
      <section className="cartao">
        <div className="secao-titulo">
          <h2>Acerto por matéria</h2>
          <span className="discreto">da mais fraca para a mais forte</span>
        </div>
        <ul className="barras-materia">
          {fracas.map((l) => {
            const p = l.pct ?? 0
            return (
              <li key={l.materia.id}>
                <span className="bm-nome">{l.materia.nome}</span>
                <span className="bm-trilho" aria-hidden="true">
                  <span className="bm-barra" style={{ width: `${p * 100}%` }} />
                  <span className="bm-meta" style={{ left: `${meta * 100}%` }} />
                </span>
                <span className="bm-valor">
                  <span className={`pct ${faixaAcerto(p, meta)}`}>{fmtPct(l.pct)}</span>
                  <span className="discreto"> · {l.resolvidas}</span>
                </span>
              </li>
            )
          })}
        </ul>
        <p className="discreto legenda-meta">
          <span className="bm-meta-amostra" aria-hidden="true" /> meta de {pct0(meta)} · número ao lado = questões
          resolvidas
        </p>
      </section>

    ) },
    { id: 'tabela-materias', titulo: 'Tabela por matéria', largura: 'cheia', conteudo: (
      <details className="cartao tabela-semanas">
        <summary>Tabela por matéria: questões, acertos e evolução</summary>
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th scope="col">Matéria</th>
                <th scope="col" className="num">Questões</th>
                <th scope="col" className="num">Acertos</th>
                <th scope="col" className="num">%</th>
                <th scope="col">Evolução</th>
                <th scope="col">Giro</th>
              </tr>
            </thead>
            <tbody>
              {materias.map((l) => (
                <tr key={l.materia.id}>
                  <th scope="row">{l.materia.nome}</th>
                  <td className="num">{l.resolvidas}</td>
                  <td className="num">{l.acertos}</td>
                  <td className="num">
                    <span className={`pct ${faixaAcerto(l.pct ?? 0, meta)}`}>{fmtPct(l.pct)}</span>
                  </td>
                  <td>
                    <Minilinha
                      valores={l.semanas.map((s) => s.pct)}
                      meta={meta}
                      rotulo={`Acerto semanal de ${l.materia.nome}: ${l.semanas.map((s) => fmtPct(s.pct)).join(', ')}`}
                    />
                  </td>
                  <td>{l.materia.entraNoGiro ? <span className="chip primaria">Sim</span> : <span className="chip">Não</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

    ) },
    { id: 'tabela-semanas', titulo: 'Números por semana', largura: 'cheia', conteudo: (
      <details className="cartao tabela-semanas">
        <summary>Ver os números por semana</summary>
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th scope="col">Semana</th>
                <th scope="col" className="num">Questões</th>
                <th scope="col" className="num">Acertos</th>
                <th scope="col" className="num">%</th>
              </tr>
            </thead>
            <tbody>
              {semanas.map((s) => (
                <tr key={s.semana}>
                  <th scope="row">{curta(s.semana)}</th>
                  <td className="num">{s.resolvidas}</td>
                  <td className="num">{s.acertos}</td>
                  <td className="num">{fmtPct(s.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    ) },
  ]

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
        <p>Questões por semana, acerto semanal contra a meta e acerto por matéria, da mais fraca para a mais forte. Use para decidir onde apertar no próximo giro.</p>
      </IntroTela>

      <BlocosOrganizaveis tela="painel" blocos={blocos} />
    </>
  )
}
