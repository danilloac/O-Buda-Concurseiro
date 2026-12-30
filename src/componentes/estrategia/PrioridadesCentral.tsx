import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../../dados/Estado'
import { useVisaoConcursos } from '../../dados/visaoConcursos'
import { hojeDoApp } from '../../dados/hoje'
import { assuntosDoEstado, evolucaoDaMatriz, grupoDoAssunto, matrizDeAssuntos, type Assunto } from '../../dominio/dominioAssunto'
import { mapaDePrioridades, QUADRANTES } from '../../dominio/mapaPrioridades'
import { acoesDosAssuntos, chaveDoAssunto } from '../../dominio/matrizAcao'
import { EstadoDominio, textoDoDominio } from '../EstadoDominio'
import { Evolucao, Grupo, LinhaAssunto, nomeDoGrupo } from './GruposDaMatriz'
import { MapaDePrioridades } from './MapaDePrioridades'

const num = (v: number, casas = 1) => v.toFixed(casas).replace('.', ',')
const TOPO = 5

/**
 * Estratégia > Prioridades: o mapa (déficit de domínio × importância na prova), os assuntos que mais rendem pontos e, embaixo,
 * os grupos completos da antiga Matriz de assuntos e a evolução entre grupos. Tudo vem de assuntosDoEstado, a mesma conta do Próximo.
 */
export function PrioridadesCentral() {
  const { estado } = useEstado()
  const { estado: lido } = useVisaoConcursos()
  const hoje = hojeDoApp()
  const [materiaId, setMateriaId] = useState('')
  const [tendencia, setTendencia] = useState('')
  const [dias, setDias] = useState(30)
  const [escolhido, setEscolhido] = useState<string | null>(null)

  const porMateria = useMemo(() => assuntosDoEstado(lido, hoje), [lido, hoje])
  const acoes = useMemo(() => acoesDosAssuntos(lido, porMateria, hoje), [lido, porMateria, hoje])
  const filtrado = useMemo(() => {
    const daMateria = materiaId ? new Map([...porMateria].filter(([id]) => id === materiaId)) : porMateria
    if (!tendencia) return daMateria
    const passa = (a: Assunto) => (tendencia === 'sem' ? !a.tendencia || a.tendencia.estado === 'inconclusiva' || !!a.novo : a.tendencia?.estado === tendencia && !a.novo)
    return new Map([...daMateria].map(([id, d]) => [id, { ...d, assuntos: d.assuntos.filter(passa) }] as const))
  }, [porMateria, materiaId, tendencia])
  const matriz = useMemo(() => matrizDeAssuntos(lido, hoje, filtrado), [lido, hoje, filtrado])
  const evolucao = useMemo(() => evolucaoDaMatriz(lido, hoje, dias, filtrado), [lido, hoje, dias, filtrado])
  const todos = useMemo(() => [...filtrado.values()].flatMap((d) => d.assuntos), [filtrado])
  const mapa = useMemo(() => mapaDePrioridades(todos), [todos])
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const g = matriz.grupos
  const antes = evolucao.semHistorico ? undefined : evolucao.antes
  const sel = escolhido ? todos.find((a) => chaveDoAssunto(a) === escolhido) ?? null : null
  const topo = g.desenvolver.slice(0, TOPO)
  // Só entra quem tem domínio e incidência conhecidos (os do mapa): o ganho de assunto sem diagnóstico é só uma estimativa de partida.
  const melhor = mapa.pontos.map((p) => p.assunto).filter((a) => a.ganho > 0.0005).sort((a, b) => b.porHora - a.porHora)[0]
  const concursos = lido.parametros.concurso

  if (matriz.total === 0 && !materiaId && !tendencia) {
    return (
      <section className="cartao vazio-grande">
        <h2>Sem edital para cruzar</h2>
        <p className="discreto">Monte o edital com uma IA e importe as provas anteriores para saber a incidência de cada assunto e montar o mapa de prioridades.</p>
        <Link className="botao" to="/importar?ia=1">
          Montar o edital com uma IA
        </Link>
      </section>
    )
  }

  return (
    <>
      <section className="cartao filtros">
        <label className="campo">
          <span>Matéria</span>
          <select value={materiaId} onChange={(e) => setMateriaId(e.target.value)}>
            <option value="">Todas</option>
            {estado.materias
              .filter((m) => porMateria.has(m.id))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
          </select>
        </label>
        <label className="campo">
          <span>Tendência</span>
          <select value={tendencia} onChange={(e) => setTendencia(e.target.value)}>
            <option value="">Todas</option>
            <option value="alta">Em alta</option>
            <option value="queda">Em queda</option>
            <option value="estavel">Estável</option>
            <option value="sem">Inconclusiva, nova ou sem prova</option>
          </select>
        </label>
        <p className="discreto resumo-filtro">
          {concursos || 'Plano ativo'} · {matriz.total} assuntos
          {matriz.semItem > 0 && ` · ${matriz.semItem} questões do Log em tópicos sem item no edital ficaram de fora (ligue em Tec × edital)`}
          {matriz.semProva > 0 && ` · ${matriz.semProva} em matérias fora da prova objetiva (sem ganho calculado)`}
          {' · '}
          <Link to="/concursos">Vários concursos</Link>
        </p>
      </section>

      <section className="kpis tres" aria-label="Resumo das prioridades">
        <div className="kpi">
          <span className="kpi-rotulo">No mapa</span>
          <b>
            {mapa.pontos.length} de {matriz.total}
          </b>
          <span className="discreto">assuntos com domínio e incidência conhecidos</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Prioridade máxima</span>
          <b>{g.desenvolver.length}</b>
          <span className="discreto">{g.desenvolver.length ? 'cai muito e você ainda erra' : 'nenhum assunto agora'}</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Maior retorno</span>
          <b>{melhor ? `${num(melhor.porHora, 2)} ponto/h` : 'sem dados'}</b>
          <span className="discreto">{melhor ? melhor.item : 'precisa de domínio e incidência'}</span>
        </div>
      </section>

      <div className="prio-grade">
        <section className="cartao">
          <h2>Mapa de prioridades</h2>
          {mapa.pontos.length === 0 ? (
            <p className="vazio">Nenhum assunto tem domínio e incidência conhecidos ainda. Veja abaixo o que falta para cada um.</p>
          ) : (
            <MapaDePrioridades mapa={mapa} escolhido={escolhido} aoEscolher={(c) => setEscolhido((x) => (x === c ? null : c))} />
          )}
          {mapa.pontos.length > 0 && (
            <details className="prio-tabela">
              <summary>Ver o mapa como tabela</summary>
              <div className="tabela-rolagem">
                <table className="tabela">
                  <thead>
                    <tr>
                      <th scope="col">Assunto</th>
                      <th scope="col">Matéria</th>
                      <th scope="col">Quadrante</th>
                      <th scope="col" className="num">Déficit</th>
                      <th scope="col" className="num">Questões esperadas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...mapa.pontos].sort((a, b) => b.y - a.y || b.x - a.x).map((p) => (
                      <tr key={chaveDoAssunto(p.assunto)}>
                        <th scope="row">
                          <button type="button" className="link-discreto" onClick={() => setEscolhido(chaveDoAssunto(p.assunto))}>
                            {p.assunto.item}
                          </button>
                        </th>
                        <td>{nomes.get(p.assunto.materiaId) ?? p.assunto.materiaId}</td>
                        <td>{QUADRANTES.find((q) => q.id === p.quadrante)?.nome}</td>
                        <td className="num">{Math.round(p.deficit * 100)}%</td>
                        <td className="num">{num(p.esperado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </section>

        <section className="cartao">
          <h2>Assuntos prioritários</h2>
          {topo.length === 0 ? (
            <p className="vazio">Nenhum assunto em prioridade máxima agora.</p>
          ) : (
            <ol className="prio-top">
              {topo.map((a) => {
                const ac = acoes.get(chaveDoAssunto(a))
                return (
                  <li key={chaveDoAssunto(a)}>
                    <button type="button" aria-pressed={escolhido === chaveDoAssunto(a)} onClick={() => setEscolhido(chaveDoAssunto(a))}>
                      <b>{a.item}</b>
                      <span className="discreto">{nomes.get(a.materiaId) ?? a.materiaId}</span>
                      <EstadoDominio d={a.dominio} forma="chip" />
                      <span className="discreto">
                        {ac?.minutos != null ? `cerca de ${ac.minutos} min` : 'sem estimativa de tempo'}
                        {a.ganho > 0.0005 ? ` · ${num(a.porHora, 2)} ponto/h` : ''}
                        {a.indisponivel ? ` · pontos indisponíveis (${a.indisponivel === 'conflito' ? 'quadro em conflito' : 'sem total de questões'})` : ''}
                        {a.provisorio ? ' · provisório' : ''}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
          {g.desenvolver.length > TOPO && <p className="discreto">Os outros {g.desenvolver.length - TOPO} estão em “Prioridade máxima”, mais abaixo.</p>}
        </section>
      </div>

      {sel && (
        <section className="cartao prio-escolhido" aria-label="Assunto escolhido">
          <div className="secao-titulo">
            <h2>Assunto escolhido</h2>
            <button type="button" className="botao secundario pequeno" onClick={() => setEscolhido(null)}>
              Fechar
            </button>
          </div>
          <p className="discreto">
            {nomeDoGrupo(grupoDoAssunto(sel))} ·{' '}
            {textoDoDominio(sel.dominio)}
          </p>
          <ol className="ma-lista">
            <LinhaAssunto a={sel} materia={nomes.get(sel.materiaId) ?? sel.materiaId} acao={acoes.get(chaveDoAssunto(sel))} />
          </ol>
          <div className="acoes-form">
            {acoes.get(chaveDoAssunto(sel))?.grupo === 'desenvolver' && (
              <Link className="botao" to="/recuperacao">
                Ver o plano de recuperação
              </Link>
            )}
            {acoes.get(chaveDoAssunto(sel))?.grupo === 'diagnosticar' && (
              <Link className="botao" to="/recuperacao">
                Descobrir o nível
              </Link>
            )}
            <Link className="botao secundario" to="/edital">
              Ver no edital
            </Link>
          </div>
        </section>
      )}

      <h2 className="prio-subtitulo">Todos os assuntos por grupo</h2>
      <div className="grade ma-matriz">
        <Grupo id="desenvolver" lista={g.desenvolver} nomes={nomes} antes={antes} acoes={acoes} />
        <Grupo id="manter" lista={g.manter} nomes={nomes} antes={antes} acoes={acoes} />
        <Grupo id="condicionada" lista={g.condicionada} nomes={nomes} antes={antes} acoes={acoes} />
        <Grupo id="reduzida" lista={g.reduzida} nomes={nomes} antes={antes} acoes={acoes} />
      </div>
      <h2 className="prio-subtitulo">Sem dados para posicionar no mapa</h2>
      <p className="discreto">Estes assuntos não têm diagnóstico ou incidência conhecidos, então não ganham posição. O app não supõe o que não sabe.</p>
      <div className="grade ma-matriz">
        <Grupo id="diagnosticar" lista={g.diagnosticar} nomes={nomes} antes={antes} acoes={acoes} />
        <Grupo id="sem-incidencia" lista={g['sem-incidencia']} nomes={nomes} antes={antes} acoes={acoes} />
      </div>
      <div style={{ marginTop: 14 }}>
        <Evolucao ev={evolucao} nomes={nomes} dias={dias} mudarDias={setDias} />
      </div>
    </>
  )
}
