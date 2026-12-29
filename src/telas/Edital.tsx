import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { useVisaoConcursos } from '../dados/visaoConcursos'
import { IntroTela } from '../componentes/Ajuda'
import { Link } from 'react-router-dom'
import { comparacao, concursoDoItem, concursosDoEdital, contar, marcarItem, noRecorte, pctVisto, porMateria, proximoStatus, statusDe, type Contagem, type Recorte } from '../dominio/edital'
import { fmtPct } from '../dominio/log'
import type { ItemEdital, StatusEdital } from '../dominio/tipos'
import { CORTE_NUCLEO } from '../dominio/importacao'
import { ETAPAS, linhasDoEdital, ordenarItens, passaNoFiltro, resumoDoEdital, ROTULO_PRIORIDADE, type FiltroAprendizado, type LinhaEdital, type OrdemEdital } from '../dominio/editalInteligente'
import { fmtMin } from '../dominio/evolucao'
import { hojeDoApp } from '../dados/hoje'
import { versaoEmVigor } from '../dominio/centralEdital'
import { useLembrado } from '../componentes/lembrarDaTela'


const CLASSE: Record<StatusEdital, string> = { 'Não visto': 'nao', Teoria: 'teoria', Questões: 'questoes', Revisado: 'revisado' }
const AVANCO: StatusEdital[] = ['Teoria', 'Questões', 'Revisado']

/** Núcleo, cauda ou fora, pela incidência gravada no item (editais importados pelo assistente). */
function faixaDoItemEdital(i: ItemEdital): string | null {
  if (i.incid !== undefined && i.incid > 0) return (i.pct ?? 0) >= CORTE_NUCLEO ? 'núcleo' : 'cauda'
  if (i.relev !== undefined && i.relev !== null) return i.relev === 0 ? 'fora' : i.relev >= 3 ? 'núcleo' : 'cauda'
  return null
}

const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const num = (v: number) => v.toFixed(2).replace('.', ',')

/** Os números por trás do item, ao tocar. Tudo estimativa: poucas questões deixam o domínio provisório. */
function DetalheItem({ l }: { l: LinhaEdital }) {
  const a = l.assunto
  const d = a.dominio
  const i = a.incidencia
  const linhas: [string, string][] = [
    ['Domínio', d.resolvidas ? `${d.estado}, ${fmtPct(d.observado ?? 0)} de acerto em ${d.resolvidas} questões (estimado ${fmtPct(d.estimado)}, confiança ${d.confianca})${d.provisorio ? ', provisório' : ''}` : 'Sem questões ainda: precisa de diagnóstico'],
    ...(d.ajustes.length || d.semDado.length ? ([['Sinais do domínio', [...d.ajustes, ...d.semDado].join(' ')]] as [string, string][]) : []),
    ['Incidência', i.desconhecida ? 'Sem dados de incidência no edital' : `${i.fonte === 'incidencia' ? `${i.contadas} questões nas provas anteriores` : 'Pela relevância'}, ${fmtPct(i.parte)} da matéria${i.esperado !== null ? `, cerca de ${num(i.esperado)} questões na prova` : ''}${a.zona ? ', na Zona de pontos' : ''}`],
    ['Prioridade', `${ROTULO_PRIORIDADE[l.prioridade]}${l.posicao ? `, nº ${l.posicao} em pontos por hora` : ''}`],
    ['Pontos possíveis', a.ganho > 0.0005 ? `até ${num(a.ganho)} na nota se chegar à meta, cerca de ${num(a.porHora)} por hora${a.provisorio ? ' (provisório)' : ''}` : a.indisponivel === 'conflito' ? 'Indisponível: o quadro de questões contradiz o total oficial do bloco' : a.indisponivel === 'sem-total' ? 'Indisponível: sem total oficial nem previsão de questões desta matéria' : i.esperado === null ? 'Matéria fora da prova objetiva da Nota simulada' : 'Já na meta ou sem ganho calculado'],
    ...(a.ganho > 0.0005
      ? ([['Ganho provável', `cerca de ${num(a.ganho * a.captura.central)} ponto ao reavaliar (faixa de ${num(a.ganho * a.captura.min)} a ${num(a.ganho * a.captura.max)}), ${a.captura.origem === 'observada' ? `taxa calibrada com ${a.captura.amostra} planos fechados` : 'taxa provisória, sem calibração'}`]] as [string, string][])
      : []),
    ['Tempo até reavaliar', `cerca de ${fmtMin(Math.round(a.horasAteReavaliar * 60))} (teoria mais questões inéditas)`],
    ['Tempo investido', l.minutos ? `${fmtMin(l.minutos)} em sessões com este tópico` : 'Sem sessões com tópico registrado neste item'],
    ['Etapa', `${ETAPAS.find((x) => x.id === l.etapa)?.nome}. Marcos: ${ETAPAS.filter((x) => x.id !== 'nao-estudado' && l.marcos[x.id as keyof typeof l.marcos]).map((x) => `${x.nome.toLowerCase()} (${l.marcos[x.id as keyof typeof l.marcos] === 'manual' ? 'à mão' : 'pelos registros'})`).join(', ') || 'nenhum'}`],
    ['Revisões', l.revisoes ? `${l.revisoes} pendente${l.revisoes > 1 ? 's' : ''}${l.revisoesAtrasadas ? `, ${l.revisoesAtrasadas} atrasada${l.revisoesAtrasadas > 1 ? 's' : ''}` : ''}` : 'Nenhuma pendente'],
    ['Último contato', l.diasSemEstudar === null ? 'Nunca estudado nem com questões' : l.diasSemEstudar === 0 ? 'Hoje' : `há ${l.diasSemEstudar} dias`],
  ]
  return (
    <dl className="eg-detalhe">
      {linhas.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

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
  const { estado: lido } = useVisaoConcursos()
  const versao = useMemo(() => (estado.central?.versoes.length ? versaoEmVigor(estado) : null), [estado])
  const [recorte, setRecorte] = useState<Recorte>('todos')
  const EDITAL = estado.editalItens
  const concursos = useMemo(() => concursosDoEdital(EDITAL), [EDITAL])
  const recortes: { valor: Recorte; nome: string }[] = [{ valor: 'todos', nome: concursos.length === 2 ? 'Os dois' : 'Todos' }, ...concursos.map((c) => ({ valor: c, nome: c }))]
  const recorteValido = recortes.some((r) => r.valor === recorte) ? recorte : 'todos'
  const [busca, setBusca] = useLembrado('edital:busca', '')
  const [mostrar, setMostrar] = useLembrado<'todos' | 'nao' | 'vistos'>('edital:mostrar', 'todos', (v): v is 'todos' | 'nao' | 'vistos' => v === 'todos' || v === 'nao' || v === 'vistos')
  const [abertas, setAbertas] = useState<Set<string>>(new Set())
  const [ordem, setOrdem] = useState<OrdemEdital>('edital')
  const [filtroAprend, setFiltroAprend] = useState<FiltroAprendizado>('todos')
  const [detalhes, setDetalhes] = useState<Set<number>>(new Set())
  const hoje = hojeDoApp()
  const linhasEdital = useMemo(() => linhasDoEdital(lido, hoje), [lido, hoje])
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
  const geral = contar(itens, estado.edital)
  const termo = sem(busca.trim())
  const porBusca = termo ? itens.filter((i) => sem(`${i.item} ${nomes.get(i.materiaId) ?? ''}`).includes(termo)) : itens
  const filtrados =
    mostrar === 'todos' ? porBusca : porBusca.filter((i) => (statusDe(estado.edital, i.n) === 'Não visto') === (mostrar === 'nao'))
  const filtradosFinal = filtroAprend === 'todos' ? filtrados : filtrados.filter((i) => passaNoFiltro(linhasEdital.get(i.n), filtroAprend))
  const filtrando = !!termo || mostrar !== 'todos' || filtroAprend !== 'todos'
  const grupos = useMemo(
    () => porMateria(filtradosFinal, estado.edital, estado.log).map((g) => ({ ...g, itens: ordenarItens(g.itens, ordem, linhasEdital) })),
    [filtradosFinal, estado.edital, estado.log, ordem, linhasEdital],
  )
  const resumo = resumoDoEdital(itens, linhasEdital)

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Edital verticalizado</h1>
        </div>
        {EDITAL.length > 0 && (
          <div className="acoes-form">
            <Link className="botao secundario pequeno" to="/pontos-da-prova">
              Onde estão os pontos
            </Link>
            <Link className="botao secundario pequeno" to="/central?aba=editais">
              {versao ? `Versão: ${versao.rotulo}` : 'Central de Inteligência'}
            </Link>
            <Link className="botao secundario pequeno" to="/importar">
              Importar ou revisar edital
            </Link>
          </div>
        )}
      </header>
      <IntroTela id="edital" titulo="O edital, item por item">
        <p>Marque o status de cada item do edital conforme estuda (o botão à direita é a sua marcação). A etapa ao lado do item, como “diagnóstico concluído” ou “aprendido”, vem sozinha dos registros do Log, das sessões e das revisões, sem você marcar; quando as duas divergem, o app avisa. O peso de cada matéria no edital ajuda a calcular as metas do ciclo, e a incidência marca o que é raiz e o que é ramos.</p>
      </IntroTela>


      {EDITAL.length === 0 && (
        <section className="cartao vazio-edital">
          <h2>Comece pelo edital</h2>
          <p className="discreto">Suba o PDF do edital e, se quiser, as últimas provas. O app monta as matérias e os itens e balanceia o tempo do ciclo.</p>
          <div className="acoes-vazio">
            <Link className="botao" to="/importar">
              Importar edital
            </Link>
            <Link className="botao secundario" to="/importar?ia=1">
              Usar uma IA por fora
            </Link>
          </div>
          <p className="discreto">Com a IA por fora, o app gera um prompt para o ChatGPT, Claude ou Gemini e a resposta preenche tudo.</p>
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

      <section className="kpis quatro" aria-label="Resumo do edital">
        <div className="kpi">
          <span className="kpi-rotulo">Marcado como visto</span>
          <b>{fmtPct(pctVisto(geral))}</b>
          <span className="discreto">
            {itens.length - geral['Não visto']} de {itens.length} itens, à mão · {resumo.comEvidencia} com estudo ou questões registrados
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Revisados</span>
          <b>{geral.Revisado}</b>
          <span className="discreto">{resumo.comQuestoes} com questões no Log · {geral.Questões} marcados “Questões” à mão</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Aprendidos</span>
          <b>{resumo.aprendidos}</b>
          <span className="discreto">{resumo.soEstudados} só estudados · {resumo.comRevisaoPendente} com revisão</span>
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

      <div className="edital-geral" role="img" aria-label={`${itens.length - geral['Não visto']} de ${itens.length} itens vistos`}>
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
        <div className="edital-barra">
          <label className="eg-select">
            <span className="discreto">Filtrar</span>
            <select value={filtroAprend} onChange={(ev) => setFiltroAprend(ev.target.value as FiltroAprendizado)}>
              <option value="todos">Todos os itens</option>
              <option value="aprendidos">Aprendidos</option>
              <option value="so-estudados">Só estudados</option>
              <option value="revisao">Com revisão pendente</option>
              <option value="prioridade">Prioridade alta</option>
            </select>
          </label>
          <label className="eg-select">
            <span className="discreto">Ordem</span>
            <select value={ordem} onChange={(ev) => setOrdem(ev.target.value as OrdemEdital)}>
              <option value="edital">Do edital</option>
              <option value="prioridade">Por prioridade</option>
              <option value="pontos">Por pontos possíveis</option>
            </select>
          </label>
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
                    const s = statusDe(estado.edital, i.n)
                    const u = porItem.get(`${i.materiaId}|${sem(i.item)}`)
                    const l = linhasEdital.get(i.n)
                    const aberto = detalhes.has(i.n)
                    return (
                      <li key={i.n}>
                        <span className="eg-n">{i.n}</span>
                        <span className="eg-texto">
                          {i.item}
                          {concursoDoItem(i) && <span className="chip eg-so">só {concursoDoItem(i)}</span>}
                          {faixaDoItemEdital(i) && (
                            <span className={`chip faixa-${faixaDoItemEdital(i) === 'núcleo' ? 'nucleo' : faixaDoItemEdital(i)}`} title="Incidência do item na matéria">
                              {faixaDoItemEdital(i) === 'fora' ? 'sem questões' : faixaDoItemEdital(i) === 'núcleo' ? 'raiz' : 'ramos'}
                              {i.pct ? ` ${fmtPct(i.pct)}` : ''}
                            </span>
                          )}
                          {l && l.etapa !== 'nao-estudado' && (
                            <span className={`chip eg-so${l.etapa === 'aprendido' || l.etapa === 'dominado' ? ' primaria' : ''}`} title={ETAPAS.find((x) => x.id === l.etapa)?.como}>
                              {ETAPAS.find((x) => x.id === l.etapa)?.nome.toLowerCase()}
                              {l.soManual ? ' (à mão)' : ''}
                            </span>
                          )}
                          {l?.aviso && <small className="eg-uso" role="note">{l.aviso}</small>}
                          {l && l.prioridade === 'alta' && <span className="chip acento eg-so">prioridade alta</span>}
                          {l && l.revisoes > 0 && <span className="chip perigo-suave">{l.revisoesAtrasadas ? `${l.revisoesAtrasadas} revisão atrasada` : `${l.revisoes} revisão`}</span>}
                          {u && (u.ultimo || u.resolvidas > 0) && (
                            <small className="eg-uso">
                              {u.ultimo ? `último estudo ${u.ultimo.slice(8, 10)}/${u.ultimo.slice(5, 7)}` : ''}
                              {u.resolvidas ? ` · ${u.resolvidas} questões · ${fmtPct(u.acertos / u.resolvidas)}` : ''}
                            </small>
                          )}
                          {l && (
                            <button
                              type="button"
                              className="link-discreto eg-mais"
                              aria-expanded={aberto}
                              onClick={() =>
                                setDetalhes((x) => {
                                  const n = new Set(x)
                                  if (aberto) n.delete(i.n)
                                  else n.add(i.n)
                                  return n
                                })
                              }
                            >
                              {aberto ? 'Esconder números' : 'Ver números'}
                            </button>
                          )}
                          {l && aberto && <DetalheItem l={l} />}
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
          O acerto vem do Log da matéria inteira. Raiz e ramos vêm da incidência (Importar ou revisar edital → Incidência). Estudado é o status que você marca; aprendido exige domínio confiável na meta de acerto. Os pontos possíveis são estimativas.
        </p>
      </section>
        </>
      )}
    </>
  )
}
