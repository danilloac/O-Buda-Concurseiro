import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { useVisaoConcursos } from '../dados/visaoConcursos'
import { hojeISO } from '../dominio/datas'
import { assuntosDoEstado, evolucaoDaMatriz, GRUPOS_MATRIZ, matrizDeAssuntos, type Assunto, type EvolucaoDaMatriz, type GrupoMatriz } from '../dominio/dominioAssunto'
import { dataCurta } from '../dominio/datas'
import { ChipTendencia, GraficoTendencia, ResumoDaTendencia } from '../componentes/Tendencia'
import { acoesDosAssuntos, chaveDoAssunto, type AcaoDoAssunto } from '../dominio/matrizAcao'

const pct = (v: number) => `${Math.round(v * 100)}%`
const num = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',')
const MOSTRAR = 8

const nomeDoGrupo = (id: GrupoMatriz) => GRUPOS_MATRIZ.find((g) => g.id === id)?.nome ?? id
const PERIODOS = [14, 30, 60, 90] as const

function LinhaAssunto({ a, materia, veioDe, acao }: { a: Assunto; materia: string; veioDe?: GrupoMatriz; acao?: AcaoDoAssunto }) {
  const d = a.dominio
  return (
    <li className="ma-linha">
      <div className="ma-cab">
        <b className="ma-nome">{a.item}</b>
        {a.provisorio && <span className="chip" title="Poucas questões ou incidência desconhecida: a estimativa pode mudar bastante.">provisório</span>}
        {a.novo && <span className="chip" title="Entrou no edital por retificação: nenhuma prova antiga o cobrava. Previsão provisória e diagnóstico reservado.">assunto novo</span>}
        <ChipTendencia t={a.tendencia} />
        {veioDe && <span className="chip ma-veio">veio de {nomeDoGrupo(veioDe)}</span>}
      </div>
      <span className="discreto ma-detalhe">
        {materia} · {d.resolvidas ? `${pct(d.observado ?? 0)} em ${d.resolvidas} questões (estimado ${pct(d.estimado)}, confiança ${d.confianca})` : 'sem questões'}
        {a.incidencia.esperado !== null && !a.incidencia.desconhecida ? ` · cerca de ${num(a.incidencia.esperado, 1)} questões na prova` : ''}
        {a.ganho > 0.0005 ? ` · ${num(a.porHora)} ponto/h` : ''}
      </span>
      {(a.tendencia?.historica != null || a.fraseTendencia) && (
        <details className="ma-tendencia">
          <summary>Tendência nas provas</summary>
          {a.fraseTendencia && <p className="discreto">{a.fraseTendencia}</p>}
          {a.tendencia && a.tendencia.historica !== null && !a.novo && !a.tendencia.semOcorrencia && (
            <>
              <ResumoDaTendencia t={a.tendencia} />
              <GraficoTendencia t={a.tendencia} />
            </>
          )}
        </details>
      )}
      {acao && (
        <span className="discreto ma-detalhe">
          Próxima ação: {acao.acao}{' '}
          {acao.minutos !== null ? (
            <span title={`Tempo estimado a partir de: ${acao.fonteTempo}.`}>Cerca de {acao.minutos} min.</span>
          ) : (
            <span>Sem estimativa de tempo ({acao.fonteTempo}).</span>
          )}
          {acao.naTrilha && (
            <>
              {' '}
              <Link to="/hoje" title="Este é o assunto que o Próximo sugere para a matéria">
                Está na trilha de hoje
              </Link>
            </>
          )}
        </span>
      )}
    </li>
  )
}

function Grupo({ id, lista, nomes, antes, acoes }: { id: GrupoMatriz; lista: Assunto[]; nomes: Map<string, string>; antes?: Map<string, GrupoMatriz>; acoes?: Map<string, AcaoDoAssunto> }) {
  const info = GRUPOS_MATRIZ.find((g) => g.id === id)!
  const [tudo, setTudo] = useState(false)
  const visiveis = tudo ? lista : lista.slice(0, MOSTRAR)
  return (
    <section className={`cartao ma-grupo ma-${id}`}>
      <h2>
        {info.nome} <span className="chip">{lista.length}</span>
      </h2>
      <p className="discreto">{info.acao}</p>
      {lista.length === 0 ? (
        <p className="vazio">Nenhum assunto aqui.</p>
      ) : (
        <ol className="ma-lista">
          {visiveis.map((a) => (
            <LinhaAssunto key={`${a.materiaId}-${a.n}`} acao={acoes?.get(chaveDoAssunto(a))} a={a} materia={nomes.get(a.materiaId) ?? a.materiaId} veioDe={antes && antes.get(`${a.materiaId}-${a.n}`) !== id ? antes.get(`${a.materiaId}-${a.n}`) : undefined} />
          ))}
        </ol>
      )}
      {lista.length > MOSTRAR && (
        <button type="button" className="botao secundario pequeno" onClick={() => setTudo((v) => !v)}>
          {tudo ? 'Mostrar menos' : `Ver todos os ${lista.length}`}
        </button>
      )}
    </section>
  )
}

const SENTIDO = { melhorou: 'Melhorou', piorou: 'Piorou', mudou: 'Mudou' } as const

/** Quem mudou de grupo no período escolhido, a partir do que já estava registrado no Log. */
function Evolucao({ ev, nomes, dias, mudarDias }: { ev: EvolucaoDaMatriz; nomes: Map<string, string>; dias: number; mudarDias: (d: number) => void }) {
  const [tudo, setTudo] = useState(false)
  const lista = tudo ? ev.movimentos : ev.movimentos.slice(0, MOSTRAR)
  return (
    <section className="cartao ma-evolucao" aria-label="Evolução entre os grupos">
      <div className="secao-titulo">
        <h2>Evolução entre os grupos</h2>
        <label className="campo ma-periodo">
          <span>Comparar com</span>
          <select value={dias} onChange={(e) => mudarDias(Number(e.target.value))}>
            {PERIODOS.map((d) => (
              <option key={d} value={d}>
                {d} dias atrás
              </option>
            ))}
          </select>
        </label>
      </div>
      {ev.semHistorico ? (
        <p className="discreto">
          Não há questões registradas até {dataCurta(ev.desde)}, então não dá para comparar. A evolução aparece quando houver registros desse período.
        </p>
      ) : ev.movimentos.length === 0 ? (
        <p className="discreto">Nenhum assunto mudou de grupo desde {dataCurta(ev.desde)}.</p>
      ) : (
        <>
          <p className="discreto">
            {ev.movimentos.length} {ev.movimentos.length === 1 ? 'assunto mudou' : 'assuntos mudaram'} de grupo desde {dataCurta(ev.desde)}, pelo histórico do Log. A incidência vem do edital de hoje.
          </p>
          <ol className="ma-lista">
            {lista.map((m) => (
              <li key={`${m.assunto.materiaId}-${m.assunto.n}`} className={`ma-linha ma-mov ${m.sentido}`}>
                <div className="ma-cab">
                  <b className="ma-nome">{m.assunto.item}</b>
                  <span className={`chip ma-sentido ${m.sentido}`}>{SENTIDO[m.sentido]}</span>
                </div>
                <span className="discreto ma-detalhe">
                  {nomes.get(m.assunto.materiaId) ?? m.assunto.materiaId} · {nomeDoGrupo(m.de)} → {nomeDoGrupo(m.para)}
                </span>
              </li>
            ))}
          </ol>
          {ev.movimentos.length > MOSTRAR && (
            <button type="button" className="botao secundario pequeno" onClick={() => setTudo((v) => !v)}>
              {tudo ? 'Mostrar menos' : `Ver todos os ${ev.movimentos.length}`}
            </button>
          )}
        </>
      )}
    </section>
  )
}

/** Matriz incidência × domínio: onde investir, o que só manter e o que ainda precisa de dado. */
export function MatrizAssuntos() {
  const { estado } = useEstado()
  const { estado: lido } = useVisaoConcursos()
  const hoje = hojeISO()
  const [materiaId, setMateriaId] = useState('')
  const [dias, setDias] = useState(30)
  const [tendencia, setTendencia] = useState('')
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
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const g = matriz.grupos
  const antes = evolucao.semHistorico ? undefined : evolucao.antes

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Matriz de assuntos</h1>
        </div>
      </header>
      <IntroTela id="matriz-assuntos" titulo="Incidência × domínio">
        <p>
          Cada item do edital cai em um grupo. <b>Incidência alta</b> é estar na Zona de pontos de <Link to="/pontos-da-prova">Pontos da prova</Link>. <b>Domínio alto</b> é
          acerto estimado na meta ou acima, calculado com as questões do Log ligadas ao item (<Link to="/equivalencias">Tec × edital</Link>). Poucas questões deixam o domínio
          provisório. Os números são estimativas, não garantias.
        </p>
      </IntroTela>

      {matriz.total === 0 ? (
        <section className="cartao vazio-grande">
          <h2>Sem edital para cruzar</h2>
          <p className="discreto">Importe o edital e as provas anteriores para saber a incidência de cada assunto.</p>
          <Link className="botao" to="/importar">
            Importar o edital
          </Link>
        </section>
      ) : (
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
              {matriz.total} assuntos
              {matriz.semItem > 0 && ` · ${matriz.semItem} questões do Log em tópicos sem item no edital ficaram de fora (ligue em Tec × edital)`}
              {matriz.semProva > 0 && ` · ${matriz.semProva} em matérias fora da prova objetiva (sem ganho calculado)`}
            </p>
          </section>

          <div className="grade ma-matriz" style={{ marginTop: 14 }}>
            <Grupo id="desenvolver" lista={g.desenvolver} nomes={nomes} antes={antes} acoes={acoes} />
            <Grupo id="manter" lista={g.manter} nomes={nomes} antes={antes} acoes={acoes} />
            <Grupo id="condicionada" lista={g.condicionada} nomes={nomes} antes={antes} acoes={acoes} />
            <Grupo id="reduzida" lista={g.reduzida} nomes={nomes} antes={antes} acoes={acoes} />
          </div>
          <div className="grade ma-matriz" style={{ marginTop: 14 }}>
            <Grupo id="diagnosticar" lista={g.diagnosticar} nomes={nomes} antes={antes} acoes={acoes} />
            <Grupo id="sem-incidencia" lista={g['sem-incidencia']} nomes={nomes} antes={antes} acoes={acoes} />
          </div>
          <div style={{ marginTop: 14 }}>
            <Evolucao ev={evolucao} nomes={nomes} dias={dias} mudarDias={setDias} />
          </div>
        </>
      )}
    </>
  )
}
