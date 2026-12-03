import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { Link } from 'react-router-dom'
import { comparacao, concursoDoItem, concursosDoEdital, contar, marcarItem, noRecorte, pctVisto, porMateria, proximoStatus, statusDe, type Contagem, type Recorte } from '../dominio/edital'
import { fmtPct } from '../dominio/log'
import type { ItemEdital, StatusEdital } from '../dominio/tipos'
import { CORTE_NUCLEO } from '../dominio/importacao'


const CLASSE: Record<StatusEdital, string> = { 'Não visto': 'nao', Teoria: 'teoria', Questões: 'questoes', Revisado: 'revisado' }
const AVANCO: StatusEdital[] = ['Teoria', 'Questões', 'Revisado']

/** Núcleo, cauda ou fora, pela incidência gravada no item (editais importados pelo assistente). */
function faixaDoItemEdital(i: ItemEdital): string | null {
  if (i.incid !== undefined && i.incid > 0) return (i.pct ?? 0) >= CORTE_NUCLEO ? 'núcleo' : 'cauda'
  if (i.relev !== undefined && i.relev !== null) return i.relev === 0 ? 'fora' : i.relev >= 3 ? 'núcleo' : 'cauda'
  return null
}

const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function Trilho({ c, total }: { c: Contagem; total: number }) {
  return (
    <span className="eg-trilho" aria-hidden="true">
      {AVANCO.slice()
        .reverse()
        .map((s) => (c[s] ? <span key={s} className={`eg-seg ${CLASSE[s]}`} style={{ width: `${(c[s] / total) * 100}%` }} /> : null))}
    </span>
  )
}

export function Edital() {
  const { estado, atualizar } = useEstado()
  const [recorte, setRecorte] = useState<Recorte>('todos')
  const EDITAL = estado.editalItens
  const concursos = useMemo(() => concursosDoEdital(EDITAL), [EDITAL])
  const recortes: { valor: Recorte; nome: string }[] = [{ valor: 'todos', nome: concursos.length === 2 ? 'Os dois' : 'Todos' }, ...concursos.map((c) => ({ valor: c, nome: c }))]
  const recorteValido = recortes.some((r) => r.valor === recorte) ? recorte : 'todos'
  const [busca, setBusca] = useState('')
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const itens = useMemo(() => noRecorte(EDITAL, recorteValido), [EDITAL, recorteValido])
  const comp = comparacao(EDITAL)
  const geral = contar(itens, estado.edital)
  const termo = sem(busca.trim())
  const filtrados = termo ? itens.filter((i) => sem(`${i.item} ${nomes.get(i.materiaId) ?? ''}`).includes(termo)) : itens
  const grupos = useMemo(() => porMateria(filtrados, estado.edital, estado.log), [filtrados, estado.edital, estado.log])

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Edital verticalizado</h1>
        </div>
        {EDITAL.length > 0 && (
          <Link className="botao secundario pequeno" to="/importar">
            Importar ou revisar edital
          </Link>
        )}
      </header>
      <IntroTela id="edital" titulo="O edital, item por item">
        <p>Marque o status de cada item do edital conforme estuda. O peso de cada matéria no edital ajuda a calcular as metas do giro, e a incidência marca o que é núcleo e o que é cauda.</p>
      </IntroTela>


      {EDITAL.length === 0 && (
        <section className="cartao vazio-edital">
          <h2>Comece pelo edital</h2>
          <p className="discreto">Suba o PDF do edital e, se quiser, as últimas provas. O app monta as matérias e os itens e balanceia o tempo do giro.</p>
          <Link className="botao" to="/importar">
            Importar edital
          </Link>
        </section>
      )}
      {EDITAL.length > 0 && (
        <>

      {concursos.length > 0 && (
      <div className="segmentado recorte" role="radiogroup" aria-label="Qual edital">
        {recortes.map((r) => (
          <button key={r.valor} role="radio" aria-checked={recorteValido === r.valor} className={recorteValido === r.valor ? 'ativo' : ''} onClick={() => setRecorte(r.valor)}>
            {r.nome} <span className="discreto">{noRecorte(EDITAL, r.valor).length}</span>
          </button>
        ))}
      </div>
      )}

      <section className="kpis" aria-label="Resumo do edital">
        <div className="kpi">
          <span className="kpi-rotulo">Visto</span>
          <b>{fmtPct(pctVisto(geral))}</b>
          <span className="discreto">
            {itens.length - geral['Não visto']} de {itens.length} itens
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Revisados</span>
          <b>{geral.Revisado}</b>
          <span className="discreto">{geral.Questões} com questões</span>
        </div>
        {concursos.length > 0 ? (
          <div className="kpi">
            <span className="kpi-rotulo">Em comum</span>
            <b>{comp.comuns}</b>
            <span className="discreto">{concursos.map((c) => `só ${c}: ${comp.porConcurso[c]}`).join(' · ')}</span>
          </div>
        ) : (
          <div className="kpi">
            <span className="kpi-rotulo">Matérias</span>
            <b>{grupos.length}</b>
            <span className="discreto">no edital</span>
          </div>
        )}
      </section>

      <section className="cartao">
        <div className="secao-titulo">
          <h2>Por matéria</h2>
          <input className="busca" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar item…" aria-label="Buscar item do edital" />
        </div>
        <p className="discreto legenda eg-legenda">
          {AVANCO.map((s) => (
            <span key={s}>
              <span className={`eg-amostra ${CLASSE[s]}`} aria-hidden="true" /> {s}
            </span>
          ))}
          <span>Toque no status de um item para avançar.</span>
        </p>

        {grupos.length === 0 && <p className="vazio">Nenhum item com “{busca}”.</p>}
        <div className="edital">
          {grupos.map((g) => {
            const vistos = g.itens.length - g.contagem['Não visto']
            return (
              <details key={`${g.materiaId}|${recorteValido}|${termo ? 'b' : ''}`} className="eg" open={!!termo}>
                <summary>
                  <span className="eg-nome">{nomes.get(g.materiaId) ?? g.materiaId}</span>
                  <span className="eg-conta">
                    {vistos}/{g.itens.length}
                  </span>
                  <Trilho c={g.contagem} total={g.itens.length} />
                  <span className="eg-log discreto">{g.questoes ? `Log: ${fmtPct(g.acerto)} em ${g.questoes} questões` : 'sem questões no Log'}</span>
                </summary>
                <ol className="eg-itens">
                  {g.itens.map((i) => {
                    const s = statusDe(estado.edital, i.n)
                    return (
                      <li key={i.n}>
                        <span className="eg-n">{i.n}</span>
                        <span className="eg-texto">
                          {i.item}
                          {concursoDoItem(i) && <span className="chip eg-so">só {concursoDoItem(i)}</span>}
                          {faixaDoItemEdital(i) && (
                            <span className={`chip faixa-${faixaDoItemEdital(i) === 'núcleo' ? 'nucleo' : faixaDoItemEdital(i)}`} title="Incidência do item na matéria">
                              {faixaDoItemEdital(i) === 'fora' ? 'sem questões' : faixaDoItemEdital(i)}
                              {i.pct ? ` ${fmtPct(i.pct)}` : ''}
                            </span>
                          )}
                        </span>
                        <button
                          className={`eg-status ${CLASSE[s]}`}
                          aria-label={`${i.item}: ${s}. Mudar para ${proximoStatus(s)}`}
                          onClick={() => atualizar((e) => marcarItem(e, i.n, proximoStatus(s)))}
                        >
                          {s}
                        </button>
                      </li>
                    )
                  })}
                </ol>
              </details>
            )
          })}
        </div>
        <p className="discreto legenda-meta">
          O acerto vem do Log da matéria inteira. Núcleo e cauda vêm da incidência (Importar ou revisar edital → Incidência).
        </p>
      </section>
        </>
      )}
    </>
  )
}
