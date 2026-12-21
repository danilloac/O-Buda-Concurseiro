import { useEquivalencia } from '../componentes/TopicoTec'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { CamposMateria } from '../componentes/CamposMateria'
import { CartaoLinksCadernos } from '../componentes/LinksCadernos'
import { ListaQuestoes, ListaSessoes } from '../componentes/ListaSessoes'
import { alterarMateria, novaMateria } from '../dominio/config'
import { marcarItem, proximoStatus, statusDe } from '../dominio/edital'
import { fmtMin } from '../dominio/evolucao'
import { acertoDaMateria, metasDoGiro, pesosDoGiro } from '../dominio/giro'
import { TresTempos } from '../componentes/TresTempos'
import { fmtPct, totais } from '../dominio/log'
import { acertoPorItem, alterarTopico, moverTopico, type AcertoTopicos, novoTopico, removerMateria, removerTopico, topicosDe, usoDaMateria } from '../dominio/materias'
import type { EstadoApp, ItemEdital, Materia, StatusEdital } from '../dominio/tipos'
import { hojeISO } from '../dominio/datas'
import { apagarSemData, editarSemData, minutosSemData } from '../dominio/sessoes'
import { SemData } from './HistoricoDias'
import { IconeAbrir, IconeCheck, IconeConfig, IconeEdital, IconeLapis, IconeRelogio, IconeZerar } from '../componentes/Icones'

/** Bloco da tela da matéria: cada um tem seu ícone e sua cor, para não parecer tudo a mesma coisa. Recolhe até o toque. */
function Recolhivel({ titulo, icone, tom, resumo, aberto, children }: { titulo: string; icone: ReactNode; tom: string; resumo?: ReactNode; aberto?: boolean; children: ReactNode }) {
  return (
    <details className={`pm ${tom}`} open={aberto || undefined}>
      <summary>
        <span className="pm-icone">{icone}</span>
        <span className="pm-titulo">
          <h2>{titulo}</h2>
          {resumo != null && resumo !== false && <span className="rec-resumo">{resumo}</span>}
        </span>
        <span className="rec-seta" aria-hidden="true" />
      </summary>
      <div className="rec-corpo">{children}</div>
    </details>
  )
}

const CLASSE: Record<StatusEdital, string> = { 'Não visto': 'nao', Teoria: 'teoria', Questões: 'questoes', Revisado: 'revisado' }
const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

interface Numeros {
  questoes: number
  acerto: number | null
  minutos: number
  topicos: number
  vistos: number
}

function numerosDa(e: EstadoApp, m: Materia): Numeros {
  const t = totais(e.log.filter((l) => l.materiaId === m.id))
  const itens = topicosDe(e, m.id)
  return {
    questoes: t.resolvidas,
    acerto: t.pct,
    // Sessões com data + minutos do giro atual que ainda não têm dia (vindos da planilha ou do +5 antigo).
    minutos:
      (e.sessoes ?? []).reduce((s, x) => (x.materiaId === m.id ? s + x.minutos : s), 0) +
      minutosSemData(e).reduce((s, x) => (x.materiaId === m.id ? s + x.minutos : s), 0),
    topicos: itens.length,
    vistos: itens.filter((i) => statusDe(e.edital, i.n) !== 'Não visto').length,
  }
}

/** Aba Matérias: todas as matérias do plano, com tópicos, números e registros, para ver, editar, adicionar e remover. */
export function Materias() {
  const { estado, atualizar } = useEstado()
  const [params, setParams] = useSearchParams()
  const aberta = estado.materias.find((m) => m.id === params.get('m'))
  const abrir = (id: string | null) => setParams(id ? { m: id } : {})

  if (aberta) return <DetalheMateria m={aberta} voltar={() => abrir(null)} />

  return <ListaMaterias estado={estado} abrir={abrir} adicionar={(nome) => atualizar((e) => novaMateria(e, nome))} />
}

function ListaMaterias({ estado, abrir, adicionar }: { estado: EstadoApp; abrir: (id: string) => void; adicionar: (nome: string) => void }) {
  const [busca, setBusca] = useState('')
  const [nova, setNova] = useState('')
  const [filtro, setFiltro] = useState<'todas' | 'giro' | 'fora'>('todas')
  const pesos = useMemo(() => pesosDoGiro(estado), [estado])
  const metas = useMemo(() => metasDoGiro(estado, pesos), [estado, pesos])
  const ordem = new Map(estado.giro.ordem.map((id, i) => [id, i]))
  const lista = [...estado.materias]
    .sort((a, b) => (ordem.get(a.id) ?? 999) - (ordem.get(b.id) ?? 999))
    .filter((m) => (filtro === 'todas' ? true : filtro === 'giro' ? m.entraNoGiro : !m.entraNoGiro))
    .filter((m) => !busca.trim() || sem(m.nome).includes(sem(busca.trim())))

  const enviar = (ev: FormEvent) => {
    ev.preventDefault()
    if (!nova.trim()) return
    adicionar(nova)
    setNova('')
  }

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Matérias</h1>
        </div>
        <span className="chip primaria">
          {estado.materias.filter((m) => m.entraNoGiro).length} no giro · {estado.materias.length} no total
        </span>
      </header>
      <IntroTela id="materias" titulo="Tudo de cada matéria num lugar só">
        <p>
          Toque numa matéria para ver os números dela, editar nível e peso, cuidar dos tópicos do edital e corrigir registros. Matérias novas entram no
          giro; tire do giro ou apague dentro da matéria.
        </p>
      </IntroTela>

      <section className="cartao materias-barra">
        <form className="cfg-add" onSubmit={enviar}>
          <input className="filtro" value={nova} onChange={(ev) => setNova(ev.target.value)} placeholder="Nova matéria" aria-label="Nome da nova matéria" />
          <button className="botao" disabled={!nova.trim()}>
            Adicionar
          </button>
        </form>
        <div className="materias-filtros">
          <input className="busca" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar matéria…" aria-label="Buscar matéria" />
          <div className="segmentado mini" role="radiogroup" aria-label="Mostrar">
            {([['todas', 'Todas'], ['giro', 'No giro'], ['fora', 'Fora do giro']] as const).map(([v, n]) => (
              <button key={v} type="button" role="radio" aria-checked={filtro === v} onClick={() => setFiltro(v)}>
                {n}
              </button>
            ))}
          </div>
        </div>
      </section>

      {estado.materias.length === 0 && (
        <section className="cartao vazio-grande">
          <h2>Nenhuma matéria neste plano</h2>
          <p className="discreto">Adicione as matérias acima ou importe o edital, que o app monta matérias e tópicos sozinho.</p>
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
      {estado.materias.length > 0 && lista.length === 0 && <p className="vazio">Nenhuma matéria com esse filtro.</p>}

      <div className="materias-grade">
        {lista.map((m) => {
          const n = numerosDa(estado, m)
          const me = metas.get(m.id)
          const nivel = pesos.get(m.id)?.nivel ?? m.nivel
          return (
            <button key={m.id} type="button" className="materia-cartao" onClick={() => abrir(m.id)}>
              <span className="mc-topo">
                <b>{m.nome}</b>
                <span className={`chip ${m.entraNoGiro ? 'primaria' : ''}`}>{m.entraNoGiro ? `${(ordem.get(m.id) ?? 0) + 1}º no giro` : 'fora do giro'}</span>
              </span>
              <span className="mc-linha discreto linha-tempos">
                <span>{nivel}</span>
                {me && <TresTempos faixa={me} pequeno />}
              </span>
              <span className="mc-numeros">
                <span>
                  <b>{n.questoes}</b>
                  <small>questões</small>
                </span>
                <span>
                  <b>{fmtPct(n.acerto)}</b>
                  <small>acerto</small>
                </span>
                <span>
                  <b>{n.minutos ? fmtMin(n.minutos) : '—'}</b>
                  <small>estudado</small>
                </span>
                <span>
                  <b>
                    {n.vistos}/{n.topicos}
                  </b>
                  <small>tópicos</small>
                </span>
              </span>
              {n.topicos > 0 && (
                <span className="mc-trilho" aria-hidden="true">
                  <span style={{ width: `${(n.vistos / n.topicos) * 100}%` }} />
                </span>
              )}
            </button>
          )
        })}
      </div>

      {estado.materias.length > 0 && <CartaoLinksCadernos />}
    </>
  )
}

function DetalheMateria({ m, voltar }: { m: Materia; voltar: () => void }) {
  const { estado, atualizar } = useEstado()
  const n = numerosDa(estado, m)
  const hist = acertoDaMateria(m, estado.log, estado.historicoBase)
  const itens = topicosDe(estado, m.id)
  const sessoes = (estado.sessoes ?? []).filter((s) => s.materiaId === m.id).sort((a, b) => (a.data < b.data ? 1 : -1))
  const semData = minutosSemData(estado).filter((x) => x.materiaId === m.id)
  const linhas = estado.log.filter((l) => l.materiaId === m.id).sort((a, b) => (a.data < b.data ? 1 : -1))
  const [verTodasSessoes, setVerTodasSessoes] = useState(false)
  const [verTodasLinhas, setVerTodasLinhas] = useState(false)
  const eq = useEquivalencia()
  const acertos = useMemo(() => acertoPorItem(itens, linhas, 0.5, eq), [itens, linhas, eq])
  const pesos = useMemo(() => pesosDoGiro(estado), [estado])
  const metas = useMemo(() => metasDoGiro(estado, pesos), [estado, pesos])
  const meta = metas.get(m.id)
  const nivelAtual = pesos.get(m.id)?.nivel ?? m.nivel
  const anotacao = (estado.anotacoes ?? {})[m.id] ?? ''

  return (
    <>
      <header className="topo">
        <div>
          <button type="button" className="link-discreto voltar" onClick={voltar}>
            ← Todas as matérias
          </button>
          <h1>{m.nome}</h1>
        </div>
        <span className={`chip ${m.entraNoGiro ? 'primaria' : ''}`}>{m.entraNoGiro ? 'no giro' : 'fora do giro'}</span>
      </header>

      <section className="kpis quatro" aria-label={`Números de ${m.nome}`}>
        <div className="kpi">
          <span className="kpi-rotulo">Questões</span>
          <b>{n.questoes}</b>
          <span className="discreto">{hist.resolvidas > n.questoes ? `+${hist.resolvidas - n.questoes} do histórico trazido` : 'no Log deste plano'}</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Acerto</span>
          <b>{fmtPct(n.acerto)}</b>
          <span className="discreto">meta {Math.round(estado.parametros.metaAcerto * 100)}%</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Tempo estudado</span>
          <b>{n.minutos ? fmtMin(n.minutos) : '—'}</b>
          <span className="discreto">
            {sessoes.length} sessões{semData.length ? ' + minutos sem data' : ''}
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Tópicos vistos</span>
          <b>
            {n.vistos}/{n.topicos}
          </b>
          <span className="discreto">do edital</span>
        </div>
      </section>

      <div className="grade duas materia-detalhe">
        <div>
          <Recolhivel
            titulo="Configuração"
            icone={<IconeConfig />}
            tom="tom-config"
            resumo={
              <>
                <span>{m.nivelAuto && m.nivel !== 'Lei seca' ? `${nivelAtual} (automático)` : nivelAtual}</span>
                {!m.temCauda && <span>caderno único</span>}
                {m.entraNoGiro && meta ? <TresTempos faixa={meta} pequeno /> : <span>fora do giro</span>}
              </>
            }
          >
            <CamposMateria m={m} />
          </Recolhivel>

          <Topicos m={m} itens={itens} acertos={acertos.porItem} />
        </div>

        <div>
          {semData.length > 0 && (
            <SemData
              itens={semData.map((x) => ({ ...x, nome: m.nome }))}
              inicio={estado.giro.inicio}
              numero={estado.giro.numero}
              hoje={hojeISO()}
              salvar={(x, mud) => atualizar((e) => editarSemData(e, x, mud))}
              apagar={(x) => atualizar((e) => apagarSemData(e, x))}
            />
          )}

          <Recolhivel titulo="Sessões de estudo" icone={<IconeRelogio />} tom="tom-sessoes" resumo={`${sessoes.length} · toque para corrigir`} aberto={sessoes.length > 0}>
            {sessoes.length === 0 ? (
              <p className="vazio">Nenhuma sessão registrada nesta matéria.</p>
            ) : (
              <>
                <ListaSessoes sessoes={verTodasSessoes ? sessoes : sessoes.slice(0, 8)} mostrarData />
                {sessoes.length > 8 && (
                  <button type="button" className="link-discreto" onClick={() => setVerTodasSessoes((v) => !v)} style={{ marginTop: 8 }}>
                    {verTodasSessoes ? 'Mostrar menos' : `Ver todas (${sessoes.length})`}
                  </button>
                )}
              </>
            )}
          </Recolhivel>

          <Recolhivel titulo="Questões no Log" icone={<IconeCheck />} tom="tom-log" resumo={`${linhas.length} · toque para corrigir`} aberto={linhas.length > 0}>
            {linhas.length === 0 ? (
              <p className="vazio">Nenhuma questão registrada nesta matéria.</p>
            ) : (
              <>
                <ListaQuestoes linhas={verTodasLinhas ? linhas : linhas.slice(0, 8)} mostrarData />
                {linhas.length > 8 && (
                  <button type="button" className="link-discreto" onClick={() => setVerTodasLinhas((v) => !v)} style={{ marginTop: 8 }}>
                    {verTodasLinhas ? 'Mostrar menos' : `Ver todas (${linhas.length})`}
                  </button>
                )}
              </>
            )}
          </Recolhivel>

          {acertos.soltos.length > 0 && (
            <Recolhivel titulo="Tópicos do Tec fora do edital" icone={<IconeAbrir />} tom="tom-tec" resumo={acertos.soltos.length}>
              <Link className="link-discreto rec-link" to={`/equivalencias?materia=${m.id}`}>
                Ligar ao edital
              </Link>
              <ul className="acerto-topicos">
                {acertos.soltos.slice(0, 15).map((x) => (
                  <li key={x.topico}>
                    <span>{x.topico}</span>
                    <span className="discreto">{x.resolvidas} q</span>
                    <b className={x.acertos / x.resolvidas >= estado.parametros.metaAcerto ? 'ok' : 'baixo'}>{fmtPct(x.acertos / x.resolvidas)}</b>
                  </li>
                ))}
              </ul>
            </Recolhivel>
          )}

          <Recolhivel titulo="Anotações da matéria" icone={<IconeLapis />} tom="tom-notas" resumo={anotacao.trim() ? anotacao.trim().slice(0, 40) : 'vazio'} aberto={!!anotacao.trim()}>
            <textarea
              rows={4}
              value={(estado.anotacoes ?? {})[m.id] ?? ''}
              onChange={(ev) => atualizar((e) => ({ ...e, anotacoes: { ...(e.anotacoes ?? {}), [m.id]: ev.target.value } }))}
              placeholder="Macetes, dúvidas, links…"
              aria-label={`Anotações de ${m.nome}`}
            />
          </Recolhivel>

          <ZonaPerigo m={m} voltar={voltar} />
        </div>
      </div>
    </>
  )
}

function Topicos({ m, itens, acertos }: { m: Materia; itens: ItemEdital[]; acertos: AcertoTopicos['porItem'] }) {
  const { estado, atualizar } = useEstado()
  const [novo, setNovo] = useState('')
  const [editando, setEditando] = useState<number | null>(null)
  const [texto, setTexto] = useState('')
  const [apagar, setApagar] = useState<number | null>(null)
  const vistos = itens.filter((i) => statusDe(estado.edital, i.n) !== 'Não visto').length

  const salvarTexto = (n: number) => {
    if (texto.trim()) atualizar((e) => alterarTopico(e, n, { item: texto.trim() }))
    setEditando(null)
  }

  return (
    <section className="pm tom-edital">
      <header className="pm-cabeca">
        <span className="pm-icone">
          <IconeEdital />
        </span>
        <span className="pm-titulo">
          <h2>Tópicos do edital</h2>
          <span className="rec-resumo">
            {vistos} de {itens.length} vistos
          </span>
        </span>
        <Link className="link-discreto" to={`/equivalencias?materia=${m.id}`}>
          Equivalências com o Tec
        </Link>
      </header>
      {itens.length > 0 && (
        <div className="pm-barra" aria-hidden="true">
          <span style={{ width: `${(vistos / itens.length) * 100}%` }} />
        </div>
      )}
      {itens.length === 0 && <p className="vazio">Nenhum tópico ainda. Adicione abaixo ou importe o edital.</p>}
      <ol className="topicos-lista">
        {itens.map((i, k) => {
          const s = statusDe(estado.edital, i.n)
          return (
            <li key={i.n} className={i.nivel === 2 ? 'sub' : ''}>
              {editando === i.n ? (
                <form
                  className="topico-edicao"
                  onSubmit={(ev) => {
                    ev.preventDefault()
                    salvarTexto(i.n)
                  }}
                >
                  <input autoFocus value={texto} onChange={(ev) => setTexto(ev.target.value)} aria-label="Texto do tópico" />
                  <div className="topico-acoes">
                    <button type="button" className="icone-btn" aria-label="Subir" disabled={k === 0} onClick={() => atualizar((e) => moverTopico(e, i.n, -1))}>
                      ↑
                    </button>
                    <button type="button" className="icone-btn" aria-label="Descer" disabled={k === itens.length - 1} onClick={() => atualizar((e) => moverTopico(e, i.n, 1))}>
                      ↓
                    </button>
                    <button
                      type="button"
                      className="botao secundario pequeno"
                      onClick={() => atualizar((e) => alterarTopico(e, i.n, { nivel: i.nivel === 2 ? 1 : 2 }))}
                      title="Recuar como subtópico ou voltar a tópico"
                    >
                      {i.nivel === 2 ? 'Tópico' : 'Subtópico'}
                    </button>
                    {apagar === i.n ? (
                      <button
                        type="button"
                        className="botao perigo pequeno"
                        onClick={() => {
                          atualizar((e) => removerTopico(e, i.n))
                          setApagar(null)
                          setEditando(null)
                        }}
                      >
                        Confirmar
                      </button>
                    ) : (
                      <button type="button" className="link-discreto perigo-link" onClick={() => setApagar(i.n)}>
                        Apagar
                      </button>
                    )}
                    <span style={{ flex: 1 }} />
                    <button type="button" className="botao secundario pequeno" onClick={() => setEditando(null)}>
                      Cancelar
                    </button>
                    <button className="botao pequeno">Salvar</button>
                  </div>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    className="topico-texto"
                    onClick={() => {
                      setEditando(i.n)
                      setTexto(i.item)
                      setApagar(null)
                    }}
                    aria-label={`Editar ${i.item}`}
                  >
                    {acertos.get(i.n)?.topicos.length ? (
                      // Com tópicos do Tec ligados: o nome do Tec em destaque e o item do edital embaixo.
                      <span className="topico-tec">
                        <span className="tt-nome">{acertos.get(i.n)!.topicos.join(' · ')}</span>
                        <small className="topico-edital">
                          <span className="te-n">Edital {i.n}</span> · {i.item}
                        </small>
                      </span>
                    ) : (
                      <>
                        <span className="te-n-solto">{i.n}</span> {i.item}
                      </>
                    )}
                  </button>
                  {(() => {
                    const x = acertos.get(i.n)
                    if (!x) return null
                    const pct = x.acertos / x.resolvidas
                    return (
                      <span
                        className={`topico-acerto ${pct >= estado.parametros.metaAcerto ? 'ok' : 'baixo'}`}
                        title={`${x.acertos} de ${x.resolvidas} questões · tópicos do Tec: ${x.topicos.join('; ')}`}
                      >
                        <b>{fmtPct(pct)}</b>
                        <small>{x.resolvidas} q</small>
                      </span>
                    )
                  })()}
                  <button
                    className={`eg-status ${CLASSE[s]}`}
                    aria-label={`${i.item}: ${s}. Mudar para ${proximoStatus(s)}`}
                    onClick={() => atualizar((e) => marcarItem(e, i.n, proximoStatus(s)))}
                  >
                    {s}
                  </button>
                </>
              )}
            </li>
          )
        })}
      </ol>
      <form
        className="cfg-add"
        onSubmit={(ev) => {
          ev.preventDefault()
          atualizar((e) => novoTopico(e, m.id, novo))
          setNovo('')
        }}
      >
        <input className="filtro" value={novo} onChange={(ev) => setNovo(ev.target.value)} placeholder="Novo tópico" aria-label="Novo tópico" />
        <button className="botao" disabled={!novo.trim()}>
          Adicionar
        </button>
      </form>
      <p className="discreto cfg-nota">Toque no texto para editar, mover ou apagar; toque no status para avançar (Teoria → Questões → Revisado). O acerto ao lado vem dos tópicos do Tec com nome parecido.</p>
    </section>
  )
}

function ZonaPerigo({ m, voltar }: { m: Materia; voltar: () => void }) {
  const { estado, atualizar } = useEstado()
  const [confirmar, setConfirmar] = useState(false)
  const uso = usoDaMateria(estado, m.id)
  const partes = [
    uso.topicos && `${uso.topicos} tópicos`,
    uso.log && `${uso.log} registros de questões`,
    uso.sessoes && `${uso.sessoes} sessões`,
    uso.revisao && `${uso.revisao} itens na fila de revisão`,
    uso.agendadas && `${uso.agendadas} revisões agendadas`,
  ].filter(Boolean)
  return (
    <Recolhivel titulo="Remover matéria" icone={<IconeZerar />} tom="tom-perigo" aberto={confirmar}>
      {confirmar ? (
        <>
          <p>
            Apagar <b>{m.nome}</b>
            {partes.length ? <> e também {partes.join(', ')}</> : null}? Não dá para desfazer.
          </p>
          <div className="sessao-acoes">
            {m.entraNoGiro && (
              <button
                type="button"
                className="botao secundario pequeno"
                onClick={() => {
                  atualizar((e) => alterarMateria(e, m.id, { entraNoGiro: false }))
                  setConfirmar(false)
                }}
              >
                Só tirar do giro
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button type="button" className="botao secundario pequeno" onClick={() => setConfirmar(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="botao perigo pequeno"
              onClick={() => {
                voltar()
                atualizar((e) => removerMateria(e, m.id))
              }}
            >
              Apagar matéria
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="discreto cfg-nota">
            {m.entraNoGiro ? 'Para parar de estudar sem perder o histórico, desmarque “Entra no giro” acima. ' : ''}Apagar remove a matéria e tudo que é dela neste plano.
          </p>
          <button type="button" className="botao secundario pequeno" onClick={() => setConfirmar(true)}>
            Apagar matéria…
          </button>
        </>
      )}
    </Recolhivel>
  )
}
