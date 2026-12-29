import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { useEquivalencia } from '../componentes/TopicoTec'
import { adicionarItemExtra, aplicarRespostaIA, definirEquivalencia, rejeitarSugestao, removerItemExtra, promptEquivalencias, ROTULO_SITUACAO, situacaoDaEquivalencia, topicosDoTec, type ConfiancaSugestao } from '../dominio/equivalencia'
import { confirmarSugestoes as confirmarEscolhidas, pendenciasDoTec, sugestoesParaConfirmar, textoDoMotivo } from '../dominio/pendenciasTec'
import { hojeDoApp } from '../dados/hoje'
import { aplicarMapa, lerMapa, previaDoMapa } from '../dominio/mapaPlanilha'
import type { EstadoApp } from '../dominio/tipos'

const ORIGEM: Record<string, { texto: string; classe: string }> = {
  manual: { texto: 'confirmado', classe: 'primaria' },
  ia: { texto: 'IA', classe: 'acento' },
  auto: { texto: 'sugerido', classe: '' },
  nenhuma: { texto: 'sem item', classe: 'perigo-suave' },
}
const CONF = { alta: 'confiança alta', media: 'confiança média', baixa: 'confiança baixa' } as const

/** Tópicos da árvore do Tec × itens do edital: ver, ajustar à mão ou ligar com o prompt da IA. */
export function Equivalencias() {
  const { estado, atualizar } = useEstado()
  const eq = useEquivalencia()
  const [busca, setBusca] = useSearchParams()
  const todos = useMemo(() => topicosDoTec(estado), [estado])
  const comTopicos = estado.materias.filter((m) => todos.some((t) => t.materiaId === m.id))
  const materiaId = busca.get('materia') && comTopicos.some((m) => m.id === busca.get('materia')) ? busca.get('materia')! : (comTopicos[0]?.id ?? '')
  const [soSem, setSoSem] = useState(false)
  const [ia, setIa] = useState<{ erro?: string; ok?: string }>({})
  const [resposta, setResposta] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [mapaTexto, setMapaTexto] = useState('')
  const [comDuvidosas, setComDuvidosas] = useState(false)
  const [antes, setAntes] = useState<{ eq: EstadoApp['equivalencias']; n: number } | null>(null)
  const previa = useMemo(() => (mapaTexto.trim() ? previaDoMapa(estado, lerMapa(mapaTexto)) : null), [estado, mapaTexto])
  const cont = (s: string) => previa?.ligacoes.filter((l) => l.situacao === s).length ?? 0
  const duvidosas = previa?.ligacoes.filter((l) => l.situacao === 'duvidosa') ?? []
  const aplicarDoMapa = () => {
    if (!previa) return
    const escolhidas = previa.ligacoes.filter((l) => l.situacao !== 'duvidosa' || (comDuvidosas && l.item))
    setAntes({ eq: estado.equivalencias, n: escolhidas.filter((l) => l.situacao !== 'mantida').length })
    atualizar((e) => aplicarMapa(e, escolhidas))
    setMapaTexto('')
  }
  const desfazerMapa = () => {
    if (!antes) return
    atualizar((e) => ({ ...e, equivalencias: antes.eq }))
    setAntes(null)
  }

  const resumo = useMemo(() => pendenciasDoTec(estado, hojeDoApp()), [estado])
  const [lote, setLote] = useState<string | null>(null)
  const [minimo, setMinimo] = useState<ConfiancaSugestao>('alta')
  const [previaLote, setPreviaLote] = useState(false)
  const [fora, setFora] = useState<Set<string>>(new Set())
  const sugestoes = useMemo(() => (previaLote ? sugestoesParaConfirmar(estado, minimo) : []), [previaLote, estado, minimo])
  const chaveSug = (x: { materiaId: string; topico: string }) => `${x.materiaId}|${x.topico}`
  const aConfirmar = sugestoes.filter((x) => !fora.has(chaveSug(x)))
  const abrirLote = () => {
    setLote(null)
    setFora(new Set())
    setPreviaLote(true)
  }
  const confirmarLote = () => {
    let n = 0
    atualizar((e) => {
      const r = confirmarEscolhidas(e, aConfirmar)
      n = r.ligados
      return r.estado
    })
    setPreviaLote(false)
    setLote(n ? `${n} ${n === 1 ? 'sugestão confirmada' : 'sugestões confirmadas'}. As outras continuam como sugeridas.` : 'Nenhuma sugestão confirmada.')
  }
  const itens = estado.editalItens.filter((i) => i.materiaId === materiaId)
  const topicos = todos.filter((t) => t.materiaId === materiaId).sort((a, b) => b.resolvidas - a.resolvidas || a.topico.localeCompare(b.topico))
  const linhas = topicos.map((t) => ({ ...t, eq: eq(t.materiaId, t.topico) }))
  const visiveis = soSem ? linhas.filter((l) => !l.eq.item) : linhas
  const ligados = linhas.filter((l) => l.eq.item).length
  const confirmados = linhas.filter((l) => l.eq.origem === 'manual' || l.eq.origem === 'ia').length
  const nomeMateria = estado.materias.find((m) => m.id === materiaId)?.nome ?? ''
  const pedido = itens.length && topicos.length ? promptEquivalencias(itens, topicos, nomeMateria) : ''

  const usarResposta = () => {
    let n = 0
    let parciais = 0
    atualizar((e) => {
      const r = aplicarRespostaIA(e, materiaId, topicos, resposta)
      n = r.ligados
      parciais = r.parciais
      return r.estado
    })
    if (n === 0 && !/T\d+\s*[:=-]\s*\d+/i.test(resposta)) {
      setIa({ erro: 'Não achei linhas como "T1: 42" na resposta. Peça à IA para responder só nesse formato.' })
      return
    }
    setIa({ ok: `A resposta ligou ${n} de ${topicos.length} tópicos${parciais ? `, ${parciais} cobrindo mais de um item` : ''}. Confira e ajuste o que precisar.` })
    setResposta('')
  }

  const confirmarSugestoes = () =>
    atualizar((e) => linhas.filter((l) => l.eq.origem === 'auto' && l.eq.item).reduce((acc, l) => definirEquivalencia(acc, l.materiaId, l.topico, l.eq.item), e))

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Árvore do Tec × edital</div>
          <h1>Equivalências</h1>
        </div>
      </header>
      <IntroTela id="equivalencias" titulo="O mesmo assunto com dois nomes">
        <p>
          Em todo o app o tópico aparece com o nome da árvore do Tec e, embaixo, menor, o item equivalente do edital com o número. O app liga sozinho pelo
          nome parecido (sugerido); aqui você confirma, troca ou copia o prompt, cola na sua IA e traz a resposta para ligar uma matéria inteira.
        </p>
      </IntroTela>


      {resumo.totalQuestoes > 0 && (
        <section className="cartao formulario" id="pendencias">
          <h2>Pendências por impacto</h2>
          <div className="tec-resumo">
            <span>
              <b>{resumo.pctVinculadas === null ? '—' : `${Math.round(resumo.pctVinculadas * 100)}%`}</b>
              <small>
                das questões no escopo ligadas ao edital: {resumo.confirmadas} em tópicos confirmados e {resumo.sugeridas} só sugeridos (fora do escopo não contam)
              </small>
            </span>
            <span>
              <b>{resumo.pendentes}</b>
              <small>questões sem ligação</small>
            </span>
            <span>
              <b>{resumo.foraDoEscopo}</b>
              <small>fora do escopo</small>
            </span>
          </div>
          <p className="discreto">
            Ordenadas por questões afetadas × peso da matéria na prova. Fora do escopo não é pendência e não entra na porcentagem. Ao importar outra planilha, o app reprocessa tudo sozinho:
            as sugestões se refazem a cada abertura e só o que você confirmou fica fixo.
          </p>
          <div className="acoes-form eq-acoes">
            <button type="button" className="botao secundario" onClick={abrirLote}>
              Conferir e confirmar sugestões em lote (todas as matérias)
            </button>
          </div>
          {lote && <p className="aviso-ok">{lote}</p>}
          {previaLote && (
            <div className="eq-lote" role="region" aria-label="Prévia da confirmação em lote">
              <div className="campo">
                <span id="eq-min">Confiança mínima</span>
                <div className="segmentado mini" role="radiogroup" aria-labelledby="eq-min">
                  {(
                    [
                      ['alta', 'Só alta'],
                      ['media', 'Alta e média'],
                    ] as const
                  ).map(([v, t]) => (
                    <button key={v} role="radio" aria-checked={minimo === v} className={minimo === v ? 'ativo' : ''} onClick={() => setMinimo(v)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              {sugestoes.length === 0 ? (
                <p className="vazio">Nenhuma sugestão sem confirmação nesta confiança.</p>
              ) : (
                <>
                  <p className="discreto">
                    Veja a lista antes de confirmar. Desmarque o que estiver errado: continua como sugestão. Cada tópico liga a um item só, então nenhuma questão é contada duas vezes.
                  </p>
                  <ul className="eq-lista">
                    {sugestoes.map((x) => (
                      <li key={chaveSug(x)}>
                        <label className="check-simples">
                          <input
                            type="checkbox"
                            checked={!fora.has(chaveSug(x))}
                            onChange={(ev) =>
                              setFora((f) => {
                                const n = new Set(f)
                                if (ev.target.checked) n.delete(chaveSug(x))
                                else n.add(chaveSug(x))
                                return n
                              })
                            }
                          />{' '}
                          <b>{x.topico}</b> <small className="discreto">{x.materia} · {x.questoes} q</small>
                        </label>
                        <small className="discreto">
                          → {x.item.n} · {x.item.item.length > 70 ? `${x.item.item.slice(0, 70)}…` : x.item.item} ({CONF[x.confianca]})
                        </small>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="acoes-form">
                <button type="button" className="botao" disabled={aConfirmar.length === 0} onClick={confirmarLote}>
                  Confirmar {aConfirmar.length}
                </button>
                <button type="button" className="botao secundario" onClick={() => setPreviaLote(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
          {resumo.pendencias.length === 0 ? (
            <p className="vazio">Todas as questões do Log estão ligadas ao edital ou marcadas fora do escopo.</p>
          ) : (
            <ul className="eq-lista">
              {resumo.pendencias.slice(0, 8).map((p) => (
                <li key={p.materiaId + p.topico}>
                  <div className="eq-topo">
                    <span className="tt-nome">
                      <b>{p.topico}</b>
                      <small className="discreto">
                        {' '}
                        {p.materia} · {p.questoes} q
                      </small>
                    </span>
                  </div>
                  <small className="discreto">{textoDoMotivo[p.motivo]}</small>
                  <div className="eq-escolha">
                    {p.candidatos.map((c) => (
                      <button
                        key={c.item.n}
                        type="button"
                        className="botao secundario"
                        title={c.versaoDiferente ? 'Número ou versão diferente do tópico' : undefined}
                        onClick={() => atualizar((e) => definirEquivalencia(e, p.materiaId, p.topico, c.item))}
                      >
                        {c.item.n} · {c.item.item.length > 48 ? `${c.item.item.slice(0, 48)}…` : c.item.item} ({CONF[c.confianca]}
                        {c.versaoDiferente ? ', versão diferente' : ''})
                      </button>
                    ))}
                    <button type="button" className="link-discreto" onClick={() => atualizar((e) => definirEquivalencia(e, p.materiaId, p.topico, null))}>
                      Fora do escopo
                    </button>
                    <Link className="link-discreto" to={`/equivalencias?materia=${p.materiaId}`}>
                      Escolher outro item
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="cartao formulario">
        <h2>Trazer o Mapa da planilha</h2>
        <p className="discreto">
          Na aba Mapa da planilha, selecione as colunas Matéria a Item do edital, copie e cole aqui. Só entram os tópicos que o plano já tem, e o que você já
          confirmou não muda.
        </p>
        <textarea rows={3} value={mapaTexto} onChange={(ev) => (setMapaTexto(ev.target.value), setAntes(null))} placeholder="Cole aqui as linhas do Mapa" aria-label="Mapa da planilha" />
        {previa && (
          <>
            <p>
              <b>{cont('certa')}</b> certas (o texto do item bate com o edital) · <b>{cont('sem-item')}</b> sem item (Geral ou Fora) · <b>{cont('mantida')}</b> já confirmadas, mantidas ·{' '}
              <b>{duvidosas.length}</b> duvidosas
              {previa.semTopico > 0 && ` · ${previa.semTopico} linhas de tópicos que o plano ainda não tem`}
            </p>
            {previa.materiasSemPar.length > 0 && <p className="erro">Matérias sem par no plano: {previa.materiasSemPar.join(', ')}.</p>}
            {duvidosas.length > 0 && (
              <>
                <button type="button" className={`check${comDuvidosas ? ' feito' : ''}`} aria-pressed={comDuvidosas} onClick={() => setComDuvidosas((v) => !v)}>
                  <span className="caixa">{comDuvidosas ? '✓' : ''}</span> Incluir as duvidosas que têm item
                </button>
                <ul className="eq-lista">
                  {duvidosas.map((l) => (
                    <li key={l.materiaId + l.topico}>
                      <b>{l.topico}</b>
                      <small className="discreto">
                        {' '}
                        {l.item ? `→ ${l.item.n} · ${l.item.item}` : 'sem item'} ({l.motivo})
                      </small>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <button type="button" className="botao" onClick={aplicarDoMapa}>
              Aplicar
            </button>
          </>
        )}
        {antes && (
          <p className="aviso-ok">
            Liguei {antes.n} tópicos.{' '}
            <button type="button" className="link-discreto" onClick={desfazerMapa}>
              Desfazer
            </button>
          </p>
        )}
      </section>

      {comTopicos.length === 0 ? (
        <section className="cartao">
          <p className="vazio">Ainda não há tópicos do Tec neste plano. Eles chegam com as questões lançadas ou com a planilha do Tec.</p>
          <Link className="botao secundario" to="/tec-planilha">
            Importar planilha do Tec
          </Link>
        </section>
      ) : (
        <>
          <section className="cartao formulario">
            <div className="filtros">
              <label className="campo">
                <span>Matéria</span>
                <select value={materiaId} onChange={(ev) => (setBusca({ materia: ev.target.value }, { replace: true }), setIa({}))}>
                  {comTopicos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="tec-resumo">
              <span>
                <b>{topicos.length}</b>
                <small>tópicos do Tec</small>
              </span>
              <span>
                <b>{ligados}</b>
                <small>com item do edital</small>
              </span>
              <span>
                <b>{confirmados}</b>
                <small>confirmados</small>
              </span>
            </div>
            {itens.length === 0 && <p className="erro">Esta matéria não tem itens no edital do plano. Importe o edital ou cadastre os tópicos na tela Matérias.</p>}
            <div className="acoes-form eq-acoes">
              <button type="button" className="botao secundario" disabled={!linhas.some((l) => l.eq.origem === 'auto' && l.eq.item)} onClick={confirmarSugestoes}>
                Confirmar sugestões
              </button>
              <button
                type="button"
                className="botao"
                disabled={!pedido}
                onClick={() => navigator.clipboard?.writeText(pedido).then(() => setCopiado(true))}
              >
                {copiado ? 'Prompt copiado' : 'Copiar prompt para a IA'}
              </button>
            </div>
            <textarea rows={3} value={resposta} onChange={(ev) => setResposta(ev.target.value)} placeholder={'T1: 42\nT2: 42, 57\nT3: 0'} aria-label="Resposta da IA" />
            <button type="button" className="botao secundario" disabled={!resposta.trim()} onClick={usarResposta}>
              Usar a resposta
            </button>
            {ia.erro && <p className="erro">{ia.erro}</p>}
            {ia.ok && <p className="aviso-ok">{ia.ok}</p>}
            <button type="button" className={`check${soSem ? ' feito' : ''}`} aria-pressed={soSem} onClick={() => setSoSem((v) => !v)}>
              <span className="caixa">{soSem ? '✓' : ''}</span> Só os tópicos sem item
            </button>
          </section>

          <section className="cartao">
            <ul className="eq-lista">
              {visiveis.map((l) => {
                const sit = situacaoDaEquivalencia(l.eq)
                const o = ORIGEM[l.eq.origem]
                const valor = l.eq.item ? String(l.eq.item.n) : l.eq.origem === 'nenhuma' || sit === 'rejeitada' ? '' : '0'
                return (
                  <li key={l.topico}>
                    <div className="eq-topo">
                      <span className="tt-nome">
                        <b>{l.topico}</b>
                        <small className="discreto"> {l.resolvidas ? `${l.resolvidas} q` : 'caderno de erros'}</small>
                      </span>
                      <span className={`chip ${sit === 'fora' || sit === 'rejeitada' ? '' : o.classe}`}>
                        {sit === 'sugerida' && l.eq.confianca ? `${ROTULO_SITUACAO[sit]} · confiança ${l.eq.confianca}` : l.eq.origem === 'ia' && sit !== 'fora' && sit !== 'sem' && sit !== 'rejeitada' ? `${ROTULO_SITUACAO[sit]} (IA)` : ROTULO_SITUACAO[sit]}
                      </span>
                    </div>
                    <div className="eq-escolha">
                      <select
                        className="filtro"
                        value={valor}
                        aria-label={`Item do edital para ${l.topico}`}
                        onChange={(ev) => {
                          const v = ev.target.value
                          const item = v === '0' ? null : (itens.find((i) => String(i.n) === v) ?? null)
                          atualizar((e) => definirEquivalencia(e, l.materiaId, l.topico, item))
                        }}
                      >
                        {(l.eq.origem === 'nenhuma' || sit === 'rejeitada') && <option value="">Escolha o item do edital…</option>}
                        <option value="0">Fora do escopo (não está no edital)</option>
                        {l.eq.item && !itens.some((i) => i.n === l.eq.item!.n && i.item === l.eq.item!.item) && (
                          <option value={l.eq.item.n}>
                            {l.eq.item.n} · {l.eq.item.item.length > 90 ? `${l.eq.item.item.slice(0, 90)}…` : l.eq.item.item} (outra matéria)
                          </option>
                        )}
                        {itens.map((i) => (
                          <option key={i.n} value={i.n}>
                            {i.n} · {i.item.length > 90 ? `${i.item.slice(0, 90)}…` : i.item}
                          </option>
                        ))}
                      </select>
                      {sit === 'sugerida' && (
                        <button type="button" className="link-discreto" onClick={() => atualizar((e) => rejeitarSugestao(e, l.materiaId, l.topico))}>
                          Recusar sugestão
                        </button>
                      )}
                      {(l.eq.origem === 'manual' || l.eq.origem === 'ia') && (
                        <button type="button" className="link-discreto" onClick={() => atualizar((e) => definirEquivalencia(e, l.materiaId, l.topico, undefined))}>
                          Voltar à sugestão
                        </button>
                      )}
                    </div>
                    {l.eq.item && (
                      <details className="eq-extras" open={!!l.eq.extras?.length}>
                        <summary className="discreto">Também cobre outros itens{l.eq.extras?.length ? ` (${l.eq.extras.length})` : ''}</summary>
                        <p className="discreto cfg-nota">
                          Para tópico abrangente. As questões do tópico são divididas entre os itens (pela parte de cada um na matéria), nunca contadas em dobro.
                        </p>
                        {l.eq.extras?.map((x) => (
                          <span key={x.n} className="chip">
                            {x.n} · {x.item.length > 50 ? `${x.item.slice(0, 50)}…` : x.item}{' '}
                            <button type="button" className="link-discreto" aria-label={`Tirar o item ${x.n}`} onClick={() => atualizar((e) => removerItemExtra(e, l.materiaId, l.topico, x.n))}>
                              tirar
                            </button>
                          </span>
                        ))}
                        <select
                          className="filtro"
                          value=""
                          aria-label={`Adicionar outro item para ${l.topico}`}
                          onChange={(ev) => {
                            const extra = itens.find((i) => String(i.n) === ev.target.value)
                            if (extra) atualizar((e) => adicionarItemExtra(e, l.materiaId, l.topico, l.eq.item!, extra))
                          }}
                        >
                          <option value="">Adicionar item…</option>
                          {itens
                            .filter((i) => i.n !== l.eq.item!.n && !l.eq.extras?.some((x) => x.n === i.n))
                            .map((i) => (
                              <option key={i.n} value={i.n}>
                                {i.n} · {i.item.length > 70 ? `${i.item.slice(0, 70)}…` : i.item}
                              </option>
                            ))}
                        </select>
                      </details>
                    )}
                  </li>
                )
              })}
            </ul>
            {visiveis.length === 0 && <p className="vazio">Todos os tópicos desta matéria têm item no edital.</p>}
          </section>
        </>
      )}
    </>
  )
}
