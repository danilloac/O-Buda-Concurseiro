import { useState } from 'react'
import { Link } from 'react-router-dom'
import { GRUPOS_MATRIZ, type Assunto, type EvolucaoDaMatriz, type GrupoMatriz } from '../../dominio/dominioAssunto'
import { dataCurta } from '../../dominio/datas'
import { EstadoDominio } from '../EstadoDominio'
import { ChipTendencia, GraficoTendencia, ResumoDaTendencia } from '../Tendencia'
import { chaveDoAssunto, type AcaoDoAssunto } from '../../dominio/matrizAcao'
import { QUADRANTES } from '../../dominio/mapaPrioridades'

const num = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',')
const MOSTRAR = 8

/** Nome do grupo na tela: os quatro com incidência usam os nomes do mapa de prioridades, para um grupo ter um só nome. */
export const nomeDoGrupo = (id: GrupoMatriz) => QUADRANTES.find((q) => q.grupo === id)?.nome ?? GRUPOS_MATRIZ.find((g) => g.id === id)?.nome ?? id
export const PERIODOS = [14, 30, 60, 90] as const

export function LinhaAssunto({ a, materia, veioDe, acao }: { a: Assunto; materia: string; veioDe?: GrupoMatriz; acao?: AcaoDoAssunto }) {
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
      <span className="ma-estado">
        <EstadoDominio d={d} forma="linha" />
      </span>
      <span className="discreto ma-detalhe">
        {materia}
        {a.incidencia.esperado !== null && !a.incidencia.desconhecida ? ` · cerca de ${num(a.incidencia.esperado, 1)} questões na prova` : ''}
        {a.ganho > 0.0005 ? ` · ${num(a.porHora)} ponto/h` : ''}
        {a.indisponivel === 'conflito' && ' · pontos indisponíveis: o quadro de questões contradiz o total oficial'}
        {a.indisponivel === 'sem-total' && ' · pontos indisponíveis: sem total oficial nem previsão de questões'}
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
              <Link to="/" title="Este é o assunto que o Próximo sugere para a matéria">
                Está na trilha de hoje
              </Link>
            </>
          )}
        </span>
      )}
    </li>
  )
}

export function Grupo({ id, lista, nomes, antes, acoes }: { id: GrupoMatriz; lista: Assunto[]; nomes: Map<string, string>; antes?: Map<string, GrupoMatriz>; acoes?: Map<string, AcaoDoAssunto> }) {
  const info = GRUPOS_MATRIZ.find((g) => g.id === id)!
  const [tudo, setTudo] = useState(false)
  const visiveis = tudo ? lista : lista.slice(0, MOSTRAR)
  return (
    <section className={`cartao ma-grupo ma-${id}`}>
      <h2>
        {nomeDoGrupo(id)} <span className="chip">{lista.length}</span>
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
export function Evolucao({ ev, nomes, dias, mudarDias }: { ev: EvolucaoDaMatriz; nomes: Map<string, string>; dias: number; mudarDias: (d: number) => void }) {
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

