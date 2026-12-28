import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { useVisaoConcursos } from '../dados/visaoConcursos'
import { hojeISO } from '../dominio/datas'
import { assuntosDoEstado, GRUPOS_MATRIZ, matrizDeAssuntos, type Assunto, type GrupoMatriz } from '../dominio/dominioAssunto'

const pct = (v: number) => `${Math.round(v * 100)}%`
const num = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',')
const MOSTRAR = 8

function LinhaAssunto({ a, materia }: { a: Assunto; materia: string }) {
  const d = a.dominio
  return (
    <li className="ma-linha">
      <div className="ma-cab">
        <b className="ma-nome">{a.item}</b>
        {a.provisorio && <span className="chip" title="Poucas questões ou incidência desconhecida: a estimativa pode mudar bastante.">provisório</span>}
      </div>
      <span className="discreto ma-detalhe">
        {materia} · {d.resolvidas ? `${pct(d.observado ?? 0)} em ${d.resolvidas} questões (estimado ${pct(d.estimado)}, confiança ${d.confianca})` : 'sem questões'}
        {a.incidencia.esperado !== null && !a.incidencia.desconhecida ? ` · cerca de ${num(a.incidencia.esperado, 1)} questões na prova` : ''}
        {a.ganho > 0.0005 ? ` · ${num(a.porHora)} ponto/h` : ''}
      </span>
    </li>
  )
}

function Grupo({ id, lista, nomes }: { id: GrupoMatriz; lista: Assunto[]; nomes: Map<string, string> }) {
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
            <LinhaAssunto key={`${a.materiaId}-${a.n}`} a={a} materia={nomes.get(a.materiaId) ?? a.materiaId} />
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

/** Matriz incidência × domínio: onde investir, o que só manter e o que ainda precisa de dado. */
export function MatrizAssuntos() {
  const { estado } = useEstado()
  const { estado: lido } = useVisaoConcursos()
  const hoje = hojeISO()
  const [materiaId, setMateriaId] = useState('')
  const porMateria = useMemo(() => assuntosDoEstado(lido, hoje), [lido, hoje])
  const matriz = useMemo(() => {
    const filtrado = materiaId ? new Map([...porMateria].filter(([id]) => id === materiaId)) : porMateria
    return matrizDeAssuntos(lido, hoje, filtrado)
  }, [lido, hoje, porMateria, materiaId])
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const g = matriz.grupos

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
            <p className="discreto resumo-filtro">
              {matriz.total} assuntos
              {matriz.semItem > 0 && ` · ${matriz.semItem} questões do Log em tópicos sem item no edital ficaram de fora (ligue em Tec × edital)`}
              {matriz.semProva > 0 && ` · ${matriz.semProva} em matérias fora da prova objetiva (sem ganho calculado)`}
            </p>
          </section>

          <div className="grade ma-matriz" style={{ marginTop: 14 }}>
            <Grupo id="desenvolver" lista={g.desenvolver} nomes={nomes} />
            <Grupo id="manter" lista={g.manter} nomes={nomes} />
            <Grupo id="condicionada" lista={g.condicionada} nomes={nomes} />
            <Grupo id="reduzida" lista={g.reduzida} nomes={nomes} />
          </div>
          <div className="grade ma-matriz" style={{ marginTop: 14 }}>
            <Grupo id="diagnosticar" lista={g.diagnosticar} nomes={nomes} />
            <Grupo id="sem-incidencia" lista={g['sem-incidencia']} nomes={nomes} />
          </div>
        </>
      )}
    </>
  )
}
