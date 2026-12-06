import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { Link } from 'react-router-dom'
import { comparacao, concursoDoItem, concursosDoEdital, contar, marcarItem, noRecorte, pctVisto, porMateria, proximoStatusDoItem, statusDe, type Contagem, type Recorte } from '../dominio/edital'
import { fmtPct } from '../dominio/log'
import type { ItemEdital, StatusEdital } from '../dominio/tipos'
import { CORTE_NUCLEO } from '../dominio/importacao'
import { useAcertoDoEdital } from '../componentes/TopicoTec'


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
  const [mostrar, setMostrar] = useState<'todos' | 'nao' | 'vistos'>('todos')
  const [abertas, setAbertas] = useState<Set<string>>(new Set())
  // Último estudo e questões por item, quando o tópico registrado é o texto do item.
  const porItem = useMemo(() => {
    const m = new Map<string, { ultimo: string; resolvidas: number; acertos: number }>()
    const pega = (k: string) => m.get(k) ?? (m.set(k, { ultimo: '', resolvidas: 0, acertos: 0 }), m.get(k)!)
    for (const x of estado.sessoes ?? []) {
      if (!x.materiaId || !x.topico) continue
      const v = pega(`${x.materiaId}|${sem(x.topico)}`)
      if (x.data > v.ultimo) v.ultimo = x.data
    }
    for (const l of estado.log) {
      if (!l.topico) continue
      const v = pega(`${l.materiaId}|${sem(l.topico)}`)
      v.resolvidas += l.resolvidas
      v.acertos += l.acertos
      if (l.data > v.ultimo) v.ultimo = l.data
    }
    return m
  }, [estado.sessoes, estado.log])
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const itens = useMemo(() => noRecorte(EDITAL, recorteValido), [EDITAL, recorteValido])
  const comp = comparacao(EDITAL)
  const { porItem: acertoItem, comQuestoes } = useAcertoDoEdital()
  const geral = contar(itens, estado.edital, comQuestoes)
  const termo = sem(busca.trim())
  const porBusca = termo ? itens.filter((i) => sem(`${i.item} ${nomes.get(i.materiaId) ?? ''}`).includes(termo)) : itens
  const filtrados =
    mostrar === 'todos' ? porBusca : porBusca.filter((i) => (statusDe(estado.edital, i.n, comQuestoes) === 'Não visto') === (mostrar === 'nao'))
  const filtrando = !!termo || mostrar !== 'todos'
  const grupos = useMemo(() => porMateria(filtrados, estado.edital, estado.log, comQuestoes), [filtrados, estado.edital, estado.log, comQuestoes])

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
        <p>Marque Teoria e Revisado conforme estuda; Questões o app marca sozinho quando o item tem questões no Log. O peso de cada matéria no edital ajuda a calcular as metas do giro, e a incidência marca o que é núcleo e o que é cauda.</p>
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
          <span className="discreto">{geral.Questões} com questões, sem revisar</span>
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

      <div className="edital-geral" aria-label={`${itens.length - geral['Não visto']} de ${itens.length} itens vistos`}>
        <Trilho c={geral} total={Math.max(1, itens.length)} />
      </div>

      <section className="cartao">
        <div className="secao-titulo">
          <h2>Por matéria</h2>
          <input className="busca" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar item…" aria-label="Buscar item do edital" />
        </div>
        <div className="edital-barra">
          <div className="segmentado mini" role="radiogroup" aria-label="Mostrar">
            {([['todos', 'Todos'], ['nao', 'Não vistos'], ['vistos', 'Vistos']] as const).map(([v, n]) => (
              <button key={v} type="button" role="radio" aria-checked={mostrar === v} onClick={() => setMostrar(v)}>
                {n}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="link-discreto"
            onClick={() => setAbertas(abertas.size >= grupos.length ? new Set() : new Set(grupos.map((g) => g.materiaId)))}
          >
            {abertas.size >= grupos.length && grupos.length > 0 ? 'Recolher todas' : 'Expandir todas'}
          </button>
        </div>
        <p className="discreto legenda eg-legenda">
          {AVANCO.map((s) => (
            <span key={s}>
              <span className={`eg-amostra ${CLASSE[s]}`} aria-hidden="true" /> {s}
            </span>
          ))}
          <span>Toque no status de um item para avançar.</span>
        </p>

        {grupos.length === 0 && <p className="vazio">{termo ? `Nenhum item com “${busca}”.` : 'Nenhum item com esse filtro.'}</p>}
        <div className="edital">
          {grupos.map((g) => {
            const vistos = g.itens.length - g.contagem['Não visto']
            return (
              <details
                key={g.materiaId}
                className="eg"
                open={filtrando || abertas.has(g.materiaId)}
                onToggle={(ev) => {
                  const aberto = (ev.currentTarget as HTMLDetailsElement).open
                  if (filtrando) return
                  setAbertas((a) => {
                    if (aberto === a.has(g.materiaId)) return a
                    const n = new Set(a)
                    if (aberto) n.add(g.materiaId)
                    else n.delete(g.materiaId)
                    return n
                  })
                }}
              >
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
                    const s = statusDe(estado.edital, i.n, comQuestoes)
                    const u = porItem.get(`${i.materiaId}|${sem(i.item)}`)
                    const a = acertoItem.get(i.n)
                    const proximo = proximoStatusDoItem(s, comQuestoes.has(i.n))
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
                          {((u && u.ultimo) || (a && a.resolvidas > 0)) && (
                            <small className="eg-uso">
                              {a && a.resolvidas > 0 && (
                                <b className={a.acertos / a.resolvidas >= estado.parametros.metaAcerto ? 'acerto-ok' : 'acerto-baixo'}>
                                  {fmtPct(a.acertos / a.resolvidas)} em {a.resolvidas} q
                                </b>
                              )}
                              {u?.ultimo ? `${a && a.resolvidas > 0 ? ' · ' : ''}último estudo ${u.ultimo.slice(8, 10)}/${u.ultimo.slice(5, 7)}` : ''}
                            </small>
                          )}
                        </span>
                        <button
                          className={`eg-status ${CLASSE[s]}`}
                          aria-label={`${i.item}: ${s}. Mudar para ${proximo}`}
                          title={comQuestoes.has(i.n) && s === 'Questões' ? 'Questões no Log: marcado sozinho' : undefined}
                          onClick={() => atualizar((e) => marcarItem(e, i.n, proximo))}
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
          O acerto de cada item vem do Log, pela equivalência Tec × edital; item com questões no Log fica como Questões sozinho. Núcleo e cauda vêm da
          incidência (Importar ou revisar edital → Incidência).
        </p>
      </section>
        </>
      )}
    </>
  )
}
