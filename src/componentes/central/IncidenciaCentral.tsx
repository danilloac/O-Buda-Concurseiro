import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../../dados/Estado'
import { hojeDoApp } from '../../dados/hoje'
import { assuntosDoEstado } from '../../dominio/dominioAssunto'
import { ChipTendencia } from '../Tendencia'
import { ResumoDoBacktest } from '../Tendencia'
import { tendenciaDoPlano } from '../../dominio/tendenciaPlano'
import type { TendenciaDoAssunto } from '../../dominio/tendencia'
import { analiseDaIncidencia, type IncidenciaDoAssunto } from '../../dominio/incidencia'
import { mapaDoEstado } from '../../dominio/mapaPontos'
import { estruturaDaProva } from '../../dominio/notaSimulada'
import { ValidacaoEstatistica } from './ValidacaoEstatistica'

const q = (v: number | null) => (v === null ? '—' : (Math.round(v * 10) / 10).toString().replace('.', ','))
const pc = (v: number) => `${Math.round(v * 100)}%`
const ROTULO = { medida: 'medida pelas provas', provisoria: 'provisória (só relevância)', 'sem-dados': 'sem dados' } as const

/** Incidência de cada assunto com o rastro de onde veio. Cada medida em sua coluna: nenhuma é somada à outra. */
export function IncidenciaCentral() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const analise = useMemo(() => analiseDaIncidencia(estado, hoje, undefined), [estado, hoje])
  const mapa = useMemo(() => mapaDoEstado(estado, hoje), [estado, hoje])
  const assuntos = useMemo(() => assuntosDoEstado(estado, hoje), [estado, hoje])
  const estrutura = useMemo(() => estruturaDaProva(estado, hoje), [estado, hoje])
  const r = analise.rastro
  const plano = useMemo(() => tendenciaDoPlano(estado, hoje), [estado, hoje])
  const [filtro, setFiltro] = useState('')
  const passa = (t: TendenciaDoAssunto | undefined) => !filtro || (filtro === 'sem' ? !t || t.estado === 'inconclusiva' : t?.estado === filtro)

  const previsao = new Map<string, number | null>()
  for (const m of mapa.materias) for (const t of m.topicos) previsao.set(`${m.nome}|${t.texto}`, t.previstas)

  return (
    <>
      <section className="cartao">
        <h2>De onde vem a incidência</h2>
        {!analise.temProvas ? (
          <p className="vazio-texto">
            Nenhuma prova conta na incidência. Todas as recomendações por incidência estão <b>provisórias</b>: onde não há dado, o app divide a matéria por igual
            (ou pela relevância, se houver) e <b>não</b> trata isso como “cai zero”. <Link to="/central?aba=provas">Adicionar provas</Link> resolve.
          </p>
        ) : (
          <dl className="rastro">
            <div>
              <dt>Provas na incidência observada</dt>
              <dd>{r.provasConsideradas}{r.semDados ? ` (${r.semDados} sem dados da prova)` : ''}</dd>
            </div>
            <div>
              <dt>Provas na previsão por matéria</dt>
              <dd>{analise.escopo.provasNaPrevisao}</dd>
            </div>
            <div>
              <dt>Questões analisadas</dt>
              <dd>{r.questoesAnalisadas}</dd>
            </div>
            <div>
              <dt>Período</dt>
              <dd>{r.periodo ? (r.periodo.de === r.periodo.ate ? r.periodo.de : `${r.periodo.de} a ${r.periodo.ate}`) : 'sem data nas provas'}</dd>
            </div>
            <div>
              <dt>Bancas</dt>
              <dd>{r.bancas.length ? r.bancas.join(', ') : 'não informadas'}</dd>
            </div>
            <div>
              <dt>Assuntos com incidência medida</dt>
              <dd>{pc(analise.cobertura)}</dd>
            </div>
            <div>
              <dt>Última atualização</dt>
              <dd>{r.ultimaAtualizacao ? r.ultimaAtualizacao.split('-').reverse().join('/') : 'não registrada'}</dd>
            </div>
          </dl>
        )}
        {analise.temProvas && (
          <>
            <h3>Por que {analise.escopo.provasNaConta} provas e {analise.escopo.provasNaPrevisao} na previsão?</h3>
            <p className="discreto" data-teste="explicacao-universos">{analise.escopo.explicacao}</p>
            {analise.escopo.provasForaDaPrevisao.length > 0 && (
              <ul className="impacto-lista">
                {analise.escopo.provasForaDaPrevisao.map((f) => (
                  <li key={f.id}>
                    <span className="impacto-titulo">{f.rotulo}</span>
                    <span className="discreto impacto-motivo">{f.motivo}</span>
                  </li>
                ))}
              </ul>
            )}
            <h3>Pesos usados</h3>
            <p className="discreto">
              {r.criterio.recencia ? `Recência ligada (meia-vida de ${r.criterio.meiaVidaAnos} anos). ` : 'Recência desligada. '}
              {r.criterio.semelhanca ? 'Semelhança com o concurso-alvo ligada.' : 'Semelhança desligada.'} Mudar isso é em <Link to="/pontos-da-prova">Pontos da prova</Link>.
            </p>
            <ul className="impacto-lista">
              {r.pesos.map((p) => (
                <li key={p.id}>
                  <span className="impacto-titulo">{p.rotulo}</span>
                  <span className="impacto-numeros">peso <b>{p.peso.toFixed(2).replace('.', ',')}</b></span>
                  {p.notas.length > 0 && <span className="discreto impacto-motivo">{p.notas.join('; ')}</span>}
                </li>
              ))}
            </ul>
            {r.provasForaDaConta.length > 0 && (
              <p className="discreto">
                Fora da conta agora: {r.provasForaDaConta.map((f) => `${f.rotulo} (${f.motivo})`).join('; ')}.
              </p>
            )}
            {r.reduzidas.length > 0 && (
              <p className="discreto">
                Reduzidas por questão ligada a mais de um assunto: {r.reduzidas.map((f) => `${f.rotulo} (${Math.round(f.escala * 100)}%)`).join('; ')}.
              </p>
            )}
          </>
        )}
        <p className="discreto">
          Medidas separadas: <b>observada</b> = questões contadas nas provas; <b>ponderada</b> = a observada com os pesos acima; <b>previsão</b> = a ponderada
          repartida nas questões da matéria; <b>relevância</b> = nota 0 a 5 dada ao item; <b>peso do edital</b> = questões × peso do bloco; <b>praticadas</b> =
          questões que você resolveu (nunca entram na incidência).
        </p>
      </section>

      <section className="cartao">
        <h2>Tendência das provas</h2>
        <p className="discreto">
          {plano.efetivo.origem === 'escolhido'
            ? 'Critério escolhido por você em Pontos da prova.'
            : plano.efetivo.origem === 'padrao-tendencia'
              ? `Critério padrão: recência com meia-vida de ${plano.efetivo.criterio.meiaVidaAnos} anos, por haver ${plano.base.datadas} provas datadas.`
              : `Sem tendência por padrão: ${plano.base.motivo}.`}{' '}
          Cada assunto mostra se subiu, caiu ou está estável (taxa = questões ÷ total da prova); falta de prova recente não é queda.
          {plano.fontes.periodo ? ` Provas de ${plano.fontes.periodo.de} a ${plano.fontes.periodo.ate}.` : ''}
        </p>
        <ResumoDoBacktest b={plano.backtest} base={plano.base.motivo} />
        <label className="campo" style={{ maxWidth: 260 }}>
          <span>Filtrar assuntos por tendência</span>
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todos</option>
            <option value="alta">Em alta</option>
            <option value="queda">Em queda</option>
            <option value="estavel">Estáveis</option>
            <option value="sem">Inconclusivos ou sem prova</option>
          </select>
        </label>
      </section>

      <ValidacaoEstatistica />

      {estado.materias
        .filter((m) => estado.editalItens.some((i) => i.materiaId === m.id))
        .map((m) => {
          const lista = estado.editalItens.filter((i) => i.materiaId === m.id && passa(plano.porItem.get(i.n)))
          if (filtro && !lista.length) return null
          const est = estrutura.materias.get(m.id)
          const doDominio = assuntos.get(m.id)
          const medidos = lista.filter((i) => analise.assuntos.get(i.n)?.estado === 'medida').length
          return (
            <details key={m.id} className="cartao materia-incidencia">
              <summary>
                <b>{m.nome}</b>
                <span className="discreto">
                  {medidos} de {lista.length} assuntos com incidência medida
                  {est ? ` · peso do edital: ${est.questoes} questões × ${est.valorQuestao.toFixed(2).replace('.', ',')}` : ''}
                </span>
              </summary>
              <div className="tabela-rolagem longa">
                <table className="tabela tabela-incidencia">
                  <thead>
                    <tr>
                      <th>Assunto</th>
                      <th>Observada</th>
                      <th>Ponderada</th>
                      <th>Parte</th>
                      <th>Previsão</th>
                      <th>Tendência</th>
                      <th>Relev.</th>
                      <th>Praticadas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((i) => {
                      const a = analise.assuntos.get(i.n)!
                      const d = doDominio?.assuntos.find((x) => x.n === i.n)
                      return (
                        <LinhaDoAssunto key={i.n} a={a} tendencia={plano.porItem.get(i.n)} previsao={previsao.get(`${m.nome}|${i.item}`) ?? null} praticadas={d?.dominio.resolvidas ?? 0} />
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          )
        })}
    </>
  )
}

function LinhaDoAssunto({ a, previsao, praticadas, tendencia }: { a: IncidenciaDoAssunto; previsao: number | null; praticadas: number; tendencia?: TendenciaDoAssunto }) {
  return (
    <>
      <tr>
        <td className="celula-livre">
          {a.item}
          <div className="discreto">
            {ROTULO[a.estado]}
            {a.estado === 'sem-dados' || a.estado === 'provisoria' ? ': divisão provisória' : ''}
            {a.confianca !== null ? ` · confiança da classificação ${a.confianca >= 0.8 ? 'alta' : a.confianca >= 0.55 ? 'média' : 'baixa'}` : ''}
          </div>
          {a.provas.length > 0 && (
            <details className="rastro-item">
              <summary>De onde veio</summary>
              <ul>
                {a.provas.map((p) => (
                  <li key={p.id}>
                    {p.rotulo}: {q(p.questoes)} {p.questoes === 1 ? 'questão' : 'questões'} (peso {p.peso.toFixed(2).replace('.', ',')})
                  </li>
                ))}
              </ul>
            </details>
          )}
        </td>
        <td>{q(a.observada)}</td>
        <td>{q(a.ponderada)}</td>
        <td>
          {pc(a.parte)}
          {a.estado !== 'medida' && <span className="chip acento">provisória</span>}
        </td>
        <td>{previsao === null ? '—' : previsao}</td>
        <td>{tendencia ? <ChipTendencia t={tendencia} /> : '—'}</td>
        <td>{a.relevancia === null ? '—' : a.relevancia}</td>
        <td>{praticadas}</td>
      </tr>
    </>
  )
}
