import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../../dados/Estado'
import { useVisaoConcursos } from '../../dados/visaoConcursos'
import { hojeDoApp } from '../../dados/hoje'
import { assuntosDoEstado, type Assunto } from '../../dominio/dominioAssunto'
import { tendenciaDoPlano } from '../../dominio/tendenciaPlano'
import { EstadoDominio } from '../EstadoDominio'
import { ChipTendencia, GraficoTendencia, ResumoDaTendencia, ResumoDoBacktest } from '../Tendencia'

const ORDEM = { alta: 0, queda: 1, estavel: 2, inconclusiva: 3 } as const
const um = (v: number) => v.toFixed(1).replace('.', ',')
const MOSTRAR = 12

/**
 * Estratégia > Tendências: o que subiu e o que caiu nas provas, com o gráfico por assunto, a taxa, a amostra, o backtest e a condição
 * de ativação. É a MESMA conta das prioridades (assuntosDoEstado / tendenciaDoPlano). Falta de prova recente não é queda.
 */
export function TendenciasCentral() {
  const { estado } = useEstado()
  const { estado: lido } = useVisaoConcursos()
  const hoje = hojeDoApp()
  const plano = useMemo(() => tendenciaDoPlano(estado, hoje), [estado, hoje])
  const porMateria = useMemo(() => assuntosDoEstado(lido, hoje), [lido, hoje])
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const [filtro, setFiltro] = useState<'' | 'alta' | 'queda' | 'estavel' | 'inconclusiva'>('')
  const [materiaId, setMateriaId] = useState('')
  const [tudo, setTudo] = useState(false)

  const todos = useMemo(() => [...porMateria.values()].flatMap((d) => d.assuntos), [porMateria])
  const doRecorte = todos.filter((a) => !materiaId || a.materiaId === materiaId)
  const estadoDe = (a: Assunto) => (a.novo || !a.tendencia || a.tendencia.semOcorrencia || a.tendencia.historica === null ? 'inconclusiva' : a.tendencia.estado)
  const contagem = { alta: 0, queda: 0, estavel: 0, inconclusiva: 0 }
  for (const a of doRecorte) contagem[estadoDe(a)]++
  const lista = doRecorte
    .filter((a) => !filtro || estadoDe(a) === filtro)
    .sort((a, b) => ORDEM[estadoDe(a)] - ORDEM[estadoDe(b)] || Math.abs(b.tendencia?.deltaPP ?? 0) - Math.abs(a.tendencia?.deltaPP ?? 0))
  const visiveis = tudo ? lista : lista.slice(0, MOSTRAR)

  const ativacao =
    plano.efetivo.origem === 'escolhido'
      ? 'Critério escolhido por você em Pontos da prova.'
      : plano.efetivo.origem === 'padrao-tendencia'
        ? `Valendo por padrão: recência com meia-vida de ${plano.efetivo.criterio.meiaVidaAnos} anos, por haver ${plano.base.datadas} provas datadas.`
        : `Sem tendência por padrão: ${plano.base.motivo}.`

  return (
    <>
      <section className="cartao">
        <h2>O que mudou nas provas</h2>
        <p className="discreto">
          {ativacao} Taxa = questões do assunto ÷ total da prova. {plano.ajusteAplicado ? 'O ajuste de tendência está valendo na previsão.' : 'O ajuste de tendência não está aplicado: vale só o peso da recência.'}
          {plano.fontes.periodo ? ` Provas de ${plano.fontes.periodo.de} a ${plano.fontes.periodo.ate} (${plano.fontes.naSerie} na série${plano.fontes.fora ? `, ${plano.fontes.fora} fora do critério` : ''}).` : ''}
        </p>
        <ResumoDoBacktest b={plano.backtest} base={plano.base.motivo} />
        <p className="discreto">
          Para escolher quais provas entram e o peso da recência, use <Link to="/pontos-da-prova">Pontos da prova</Link>. O rastro de onde vem cada número está em{' '}
          <Link to="/central?aba=incidencia">Provas e editais · Incidência</Link>.
        </p>
      </section>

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
        <div className="segmentado" role="radiogroup" aria-label="Tendência">
          {(
            [
              ['', `Todas (${doRecorte.length})`],
              ['alta', `Em alta (${contagem.alta})`],
              ['queda', `Em queda (${contagem.queda})`],
              ['estavel', `Estáveis (${contagem.estavel})`],
              ['inconclusiva', `Inconclusivas (${contagem.inconclusiva})`],
            ] as const
          ).map(([id, nome]) => (
            <button key={id} type="button" role="radio" aria-checked={filtro === id} onClick={() => setFiltro(id)}>
              {nome}
            </button>
          ))}
        </div>
        <p className="discreto resumo-filtro">Inconclusiva quer dizer pouca prova para dizer: não é queda nem alta.</p>
      </section>

      <section className="cartao">
        {lista.length === 0 ? (
          <p className="vazio">{todos.length === 0 ? 'Sem edital importado: não há assuntos para acompanhar.' : 'Nenhum assunto neste recorte.'}</p>
        ) : (
          <ol className="ma-lista">
            {visiveis.map((a) => (
              <li key={`${a.materiaId}-${a.n}`} className="ma-linha">
                <div className="ma-cab">
                  <b className="ma-nome">{a.item}</b>
                  {a.novo ? <span className="chip">assunto novo</span> : <ChipTendencia t={a.tendencia} />}
                  {estadoDe(a) === 'inconclusiva' && !a.novo && <span className="chip">sem tendência</span>}
                </div>
                <span className="discreto ma-detalhe">
                  {nomes.get(a.materiaId) ?? a.materiaId}
                  {a.tendencia?.previsao != null ? ` · previsão ${um(a.tendencia.previsao * 100)}% da prova` : ''}
                  {a.tendencia?.deltaPP != null ? ` · ${a.tendencia.deltaPP > 0 ? '+' : ''}${um(a.tendencia.deltaPP)} p.p.` : ''}
                </span>
                <span className="ma-estado">
                  <EstadoDominio d={a.dominio} forma="chip" />
                </span>
                <details className="ma-tendencia">
                  <summary>Série, janelas e amostra</summary>
                  {a.fraseTendencia && <p className="discreto">{a.fraseTendencia}</p>}
                  {a.tendencia && !a.novo ? (
                    <>
                      <ResumoDaTendencia t={a.tendencia} />
                      {a.tendencia.historica !== null && !a.tendencia.semOcorrencia && <GraficoTendencia t={a.tendencia} />}
                      {a.tendencia.estado === 'inconclusiva' && <p className="discreto">Motivo: {a.tendencia.motivo}</p>}
                    </>
                  ) : (
                    <p className="discreto">{a.novo ? 'Entrou no edital por retificação: nenhuma prova antiga o cobrava.' : 'Sem prova com total de questões para este assunto.'}</p>
                  )}
                </details>
              </li>
            ))}
          </ol>
        )}
        {lista.length > MOSTRAR && (
          <button type="button" className="botao secundario pequeno" onClick={() => setTudo((v) => !v)}>
            {tudo ? 'Mostrar menos' : `Ver todos os ${lista.length}`}
          </button>
        )}
      </section>
    </>
  )
}
