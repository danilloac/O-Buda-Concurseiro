import { useEffect, useMemo, useState, type ClipboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { resolverAlvo } from '../dominio/fontes/alvoUnico'
import { IntroTela } from '../componentes/Ajuda'
import { classificar, classificarInstantaneo, marcarMateriasSemCorrespondenciaComoFora } from '../dominio/fontes/escopo'
import { incidenciaDasFontes } from '../dominio/fontes/incidencia'
import { lerArvore } from '../dominio/fontes/leitor'
import { conferir } from '../dominio/fontes/reconciliar'
import { PendenciasDasFontes, LoteEPlanejamento, AnaliseDasFontes } from './FontesExtras'
import { FontesPareadas } from './FontesPareadas'
import { PlanejarFontes } from '../componentes/PlanejarFontes'
import { ContextoDaColeta } from '../componentes/ContextoDaColeta'
import { VisaoGeralFontes } from '../componentes/VisaoGeralFontes'
import { TarefasDeColeta } from '../componentes/TarefasDeColeta'
import { BibliotecaDeFontes } from '../componentes/BibliotecaDeFontes'
import { ImportarFonteUnica } from '../componentes/ImportarFonteUnica'
import { ABAS_FONTES, abaDeParametro, type AbaFontes } from '../dominio/fontes/visaoGeral'
import { UniversosEstatisticos } from '../componentes/UniversosEstatisticos'
import { pareceDesempenhoPessoal } from '../dominio/fontes/avisos'
import { ativar, desativar, duplicarSerie, excluirInstantaneo, filtrosVazios, fontesVazias, importar, instantaneosEfetivos, novaSerie } from '../dominio/fontes/serie'
import type { AnuladasPolitica, EstadoFontes, Instantaneo, SerieEstatistica } from '../dominio/fontes/tipos'

const MODOS = [
  ['provas', 'Provas individuais', 'Usa as provas importadas, como sempre foi.'],
  ['arvores', 'Árvores do Tec', 'A incidência dos assuntos vem só das árvores ativas, só do que está no seu edital.'],
  ['comparar', 'Comparar', 'Mostra as duas lado a lado. As contas do app continuam pelas provas; nada é somado.'],
] as const

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 1000) / 10}%`)
const ANULADAS: Record<AnuladasPolitica, string> = { incluidas: 'Incluídas (padrão para medir a banca)', excluidas: 'Removidas', desconhecido: 'Não sei' }

/** Fontes de estatísticas: árvores de assuntos do Tec por série e período, ligação ao edital e escolha da fonte efetiva. */
export function FontesEstatisticas() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const fontes = estado.fontes ?? fontesVazias()
  const alvoImportacao = useMemo(() => { const r = resolverAlvo(estado, hoje); return { banca: r.banca.valor, orgao: r.orgao.valor, cargo: r.cargo.valor, area: r.area.valor } }, [estado, hoje])
  const gravar = (f: EstadoFontes) => atualizar((e) => ({ ...e, fontes: f }))
  const [params, setParams] = useSearchParams()
  const aba = abaDeParametro(params.get('aba'))
  const [ancora, setAncora] = useState('')
  const ir = (id: AbaFontes, ancoraId = '') => {
    setAncora(ancoraId)
    setParams(id === 'visao' ? {} : { aba: id }, { replace: false })
  }
  // Depois de trocar de aba por um botão da visão geral, leva até o ponto que resolve a pendência.
  useEffect(() => {
    if (!ancora) return
    const t = setTimeout(() => document.getElementById(ancora)?.scrollIntoView({ block: 'start' }), 60)
    return () => clearTimeout(t)
  }, [aba, ancora])

  const [serieId, setSerieId] = useState(fontes.series[0]?.id ?? '')
  const serie = fontes.series.find((s) => s.id === serieId) ?? null
  const [nomeNova, setNomeNova] = useState('')
  const [texto, setTexto] = useState('')
  const [html, setHtml] = useState('')
  const [ano, setAno] = useState(String(new Date().getFullYear() - 1))
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [total, setTotal] = useState('')
  const [anuladas, setAnuladas] = useState<AnuladasPolitica>('incluidas')
  const [msg, setMsg] = useState('')
  const [confirmaExcluir, setConfirmaExcluir] = useState('')
  const [verTexto, setVerTexto] = useState('')

  const arvore = useMemo(() => (texto.trim() || html ? lerArvore(texto, { html }) : null), [texto, html])
  const conf = useMemo(() => (arvore ? conferir(arvore) : null), [arvore])
  const planilhaDeAcertos = useMemo(() => pareceDesempenhoPessoal(texto), [texto])
  const [completa, setCompleta] = useState(false)
  const periodoIni = inicio || `${ano}-01-01`
  const periodoFim = fim || `${ano}-12-31`
  const previa = useMemo(() => (conf ? classificar(estado, fontes, conf.nos, conf.parcelas) : null), [conf, estado, fontes])
  const efetiva = useMemo(() => incidenciaDasFontes({ ...estado, fontes }, hoje, []), [estado, fontes, hoje])

  const aoColar = (ev: ClipboardEvent<HTMLTextAreaElement>) => {
    const h = ev.clipboardData.getData('text/html')
    // O HTML só é lido como texto estruturado (nada é executado nem montado na página).
    setHtml(h || '')
  }

  const criarSerie = () => {
    if (!nomeNova.trim()) return
    const s = novaSerie(nomeNova, { ...filtrosVazios(), anuladas }, hoje)
    gravar({ ...fontes, series: [...fontes.series, s] })
    setSerieId(s.id)
    setNomeNova('')
  }
  const salvar = () => {
    if (!serie || !arvore || !conf) return
    const t = total.trim() ? Number(total.replace(/\./g, '')) : null
    const { fontes: nf, resultado } = importar(fontes, { serieId: serie.id, periodoInicio: periodoIni, periodoFim: periodoFim, capturadoEm: hoje, hoje, anuladas, totalDeclarado: Number.isFinite(t as number) ? t : null, arvore, conferencia: conf, texto, arvoreCompleta: completa ? true : null })
    if (resultado.tipo !== 'identico') gravar(nf)
    setMsg(
      resultado.tipo === 'novo' ? 'Árvore salva como nova versão da série.' : resultado.tipo === 'identico' ? 'Esta árvore já estava salva (mesmo filtro, período e conteúdo). Nada mudou.' : resultado.tipo === 'revisao' ? 'Mesmo período com conteúdo novo: a versão anterior ficou no histórico e esta passou a valer. Nada foi somado.' : 'Guardei, mas ela se sobrepõe a outro período ativo da série e NÃO vale nas contas até você escolher qual usar (botão Usar este).',
    )
    if (resultado.tipo !== 'identico') {
      setTexto('')
      setHtml('')
      setTotal('')
    }
  }

  const escolher = (modo: 'provas' | 'arvores' | 'comparar') => {
    const ids = fontes.series.map((s) => s.id)
    gravar({ ...fontes, efetiva: { modo, serieIds: ids, desde: hoje }, historicoEscolha: [...(fontes.historicoEscolha ?? []), { em: hoje, modo, serieIds: ids }] })
  }
  const modo = fontes.efetiva?.modo ?? 'provas'
  const instDaSerie = (s: SerieEstatistica) => fontes.instantaneos.filter((i) => i.serieId === s.id).sort((a, b) => (a.periodoInicio < b.periodoInicio ? 1 : -1))
  const efetivos = useMemo(() => new Set(instantaneosEfetivos(fontes, hoje).usados.map((i) => i.id)), [fontes, hoje])

  const cabecalho = (
    <header className="topo">
      <div>
        <div className="sobre">Estratégia</div>
        <h1>Central de Fontes</h1>
      </div>
    </header>
  )
  const destino = (
    <section className="cartao formulario" id="serie-destino">
      <h2>Série que vai receber a importação</h2>
      <p className="discreto">A série é o filtro do Tec (banca, órgão, cargo). Cada ano entra separado dentro dela.</p>
      <label className="campo">
        Série de destino
        <select value={serieId} onChange={(ev) => setSerieId(ev.target.value)}>
          {fontes.series.length === 0 && <option value="">Nenhuma série ainda</option>}
          {fontes.series.map((x) => (
            <option key={x.id} value={x.id}>
              {x.rotulo}
            </option>
          ))}
        </select>
      </label>
      <div className="acoes-form">
        <label className="campo">
          Nova série (nome do filtro, ex.: FCC · Tribunais · TI)
          <input value={nomeNova} onChange={(ev) => setNomeNova(ev.target.value)} />
        </label>
        <button type="button" className="botao secundario" disabled={!nomeNova.trim()} onClick={criarSerie}>
          Criar série
        </button>
      </div>
      {!nomeNova.trim() && <p className="discreto">Digite o nome da série para habilitar “Criar série”.</p>}
    </section>
  )

  return (
    <>
      {cabecalho}
      <ContextoDaColeta />
      <nav className="segmentado abas-central" aria-label="Áreas da Central de Fontes">
        {ABAS_FONTES.map((a) => (
          <button key={a.id} type="button" aria-current={aba === a.id ? 'page' : undefined} className={aba === a.id ? 'ativo' : undefined} onClick={() => ir(a.id)}>
            {a.nome}
          </button>
        ))}
      </nav>

      {aba === 'visao' && <VisaoGeralFontes ir={ir} />}

      {aba === 'planejar' && <PlanejarFontes />}

      {aba === 'tarefas' && <TarefasDeColeta ir={ir} />}

      {/* Esta aba fica montada (só escondida) para o texto colado e os rascunhos dos lotes não se perderem ao olhar outra aba. */}
      <div hidden={aba !== 'coletar'}>
        <ImportarFonteUnica fontes={fontes} gravar={gravar} hoje={hoje} serie={null} alvo={alvoImportacao} ir={ir} />
        <h2 className="sobre">Importações avançadas</h2>
        {destino}
      <IntroTela id="fontes-estatisticas" titulo="Como importar a árvore do Tec">
        <ol>
          <li>No Tec, monte o filtro (banca, cargo, órgão, ano). Para medir a banca, não remova anuladas e não restrinja a erradas, resolvidas ou favoritas.</li>
          <li>Use a visão de quantidade de questões por assunto, mostrando a quantidade absoluta, expanda os ramos que interessam e copie a árvore.</li>
          <li>Aqui, escolha ou crie a série do filtro, cole a árvore exatamente como saiu, confirme o ano e salve. Repita uma vez por ano.</li>
        </ol>
        <p>Esta fonte conta incidência da banca. Não mexe no Log, nos erros, nas sessões nem na eficácia dos métodos. As provas individuais continuam disponíveis.</p>
      </IntroTela>
      {serie && (
        <section className="cartao formulario" id="importar-arvore">
          <h2>Importar árvore do Tec em “{serie.rotulo}”</h2>
          <label className="campo">
            Cole aqui a árvore copiada do Tec, sem editar
            <textarea rows={8} value={texto} onChange={(ev) => (setTexto(ev.target.value), setHtml(''))} onPaste={aoColar} placeholder="- [Direito Administrativo](…)  3 (1,04%) …" aria-label="Árvore copiada do Tec" />
          </label>
          <div className="grade-campos">
            <label className="campo">
              Ano
              <input inputMode="numeric" value={ano} onChange={(ev) => setAno(ev.target.value.replace(/\D/g, '').slice(0, 4))} />
            </label>
            <label className="campo">
              Início (opcional)
              <input type="date" value={inicio} onChange={(ev) => setInicio(ev.target.value)} />
            </label>
            <label className="campo">
              Fim (opcional)
              <input type="date" value={fim} onChange={(ev) => setFim(ev.target.value)} />
            </label>
            <label className="campo">
              Total de questões do filtro (se você sabe)
              <input inputMode="numeric" value={total} onChange={(ev) => setTotal(ev.target.value)} placeholder="deixe vazio para usar a soma das matérias" />
            </label>
            <label className="campo">
              Anuladas
              <select value={anuladas} onChange={(ev) => setAnuladas(ev.target.value as AnuladasPolitica)}>
                {Object.entries(ANULADAS).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {planilhaDeAcertos && (
            <p className="aviso">
              Isto parece uma planilha de acertos e erros, que mede o seu desempenho e não a incidência da banca. Não vou usá-la como fonte de incidência: importe-a na <Link to="/tec-planilha">Planilha do Tec</Link>.
            </p>
          )}
          <label className="check-simples">
            <input type="checkbox" checked={completa} onChange={(ev) => setCompleta(ev.target.checked)} /> Expandi todos os ramos antes de copiar (a árvore está completa)
          </label>
          {arvore && conf && previa && !planilhaDeAcertos && (
            <div className="eq-lote" role="region" aria-label="Prévia da árvore">
              <p>
                <b>{conf.metricas.nos}</b> assuntos em <b>{conf.metricas.materias}</b> matérias, {conf.metricas.folhas} folhas, níveis até {conf.metricas.profundidadeMax}. Total das matérias: <b>{conf.totalReconstruido}</b> questões
                {total.trim() ? '' : ' (somado da colagem; o Tec não declara o total na cópia)'}. Não somei pai com filhos.
              </p>
              {conf.metricas.questoesSemClassificacao > 0 && (
                <p className="discreto">
                  {conf.metricas.questoesSemClassificacao} questões estão em “Sem Classificação”: ficam sem tópico, não são distribuídas nem contam como fora do edital.
                </p>
              )}
              <p className="discreto">
                Frente ao seu edital: {previa.totais.mapeado} ligadas, {previa.totais.fora} fora, {previa.totais.pendente} pendentes, {previa.totais.semClassificacao} sem classificação, {previa.totais.agrupado} agrupadas. Cobertura do que é do edital: {pct(previa.coberturaElegivel)}; sobre o bruto: {pct(previa.taxaMapeamentoBruto)}.
              </p>
              {[...arvore.avisos.map((a) => a.texto), ...conf.alertas.map((a) => a.texto)].slice(0, 8).map((t, k) => (
                <p key={k} className="aviso">
                  {t}
                </p>
              ))}
              {arvore.linhasNaoLidas.length > 0 && (
                <details>
                  <summary>{arvore.linhasNaoLidas.length} linha(s) não lidas</summary>
                  <ul>
                    {arvore.linhasNaoLidas.slice(0, 30).map((l) => (
                      <li key={l.linha}>
                        linha {l.linha}: {l.texto.slice(0, 80)} ({l.motivo})
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <details>
                <summary>Matérias da árvore e ligação com o edital</summary>
                <ul className="eq-lista">
                  {[...previa.materias.entries()].map(([id, m]) => (
                    <li key={id}>
                      <b>{m.nome}</b> <small className="discreto">{m.fora ? 'fora do edital (confirmado)' : m.materiaPlanoId ? `→ ${estado.materias.find((x) => x.id === m.materiaPlanoId)?.nome}` : 'sem matéria correspondente (pendente)'}</small>
                    </li>
                  ))}
                </ul>
                {[...previa.materias.values()].some((m) => !m.materiaPlanoId && !m.fora) && (
                  <button type="button" className="botao secundario" onClick={() => gravar(marcarMateriasSemCorrespondenciaComoFora(fontes, previa))}>
                    Marcar as matérias sem correspondência como fora do edital
                  </button>
                )}
              </details>
            </div>
          )}
          <div className="acoes-form">
            <button type="button" className="botao" disabled={!arvore || !conf || conf.nos.length === 0 || periodoIni > periodoFim || planilhaDeAcertos} onClick={salvar}>
              Salvar como instantâneo da série
            </button>
          </div>
          {msg && <p className="aviso-ok">{msg}</p>}
        </section>
      )}
        <FontesPareadas estado={estado} fontes={fontes} gravar={gravar} hoje={hoje} serie={serie} parte="importar" />
        <LoteEPlanejamento fontes={fontes} gravar={gravar} hoje={hoje} serie={serie} />
        <p className="discreto">
          Para importar provas individuais, use <Link to="/importar">Importar edital e provas</Link>.
        </p>
      </div>

      {aba === 'biblioteca' && (
        <>
          <BibliotecaDeFontes />
      <section className="cartao formulario">
        <h2>Séries</h2>
        {fontes.series.length === 0 && <p className="vazio">Nenhuma série ainda. Crie uma para o filtro que você usa no Tec.</p>}
        {fontes.series.map((s) => (
          <div key={s.id} className="fonte-serie">
            <div className="eq-topo">
              <b>{s.rotulo}</b> <small className="discreto">anuladas: {ANULADAS[s.filtros.anuladas]}</small>
              <button type="button" className="botao secundario" onClick={() => setSerieId(s.id)} aria-pressed={serieId === s.id}>
                {serieId === s.id ? 'Selecionada' : 'Selecionar'}
              </button>
              <button type="button" className="botao secundario" onClick={() => gravar({ ...fontes, series: [...fontes.series, duplicarSerie(s, `${s.rotulo} (cópia)`, hoje)] })}>
                Copiar configuração
              </button>
            </div>
            <ul className="eq-lista">
              {instDaSerie(s).map((i) => (
                <InstantaneoLinha key={i.id} i={i} vale={efetivos.has(i.id)} estado={estado} fontes={fontes} gravar={gravar} confirmaExcluir={confirmaExcluir} setConfirmaExcluir={setConfirmaExcluir} verTexto={verTexto} setVerTexto={setVerTexto} />
              ))}
            </ul>
          </div>
        ))}
        <div className="acoes-form">
          <label className="campo">
            Nova série (nome do filtro, ex.: FCC · Tribunais · TI)
            <input value={nomeNova} onChange={(ev) => setNomeNova(ev.target.value)} />
          </label>
          <button type="button" className="botao secundario" disabled={!nomeNova.trim()} onClick={criarSerie}>
            Criar série
          </button>
        </div>
      </section>
          <section className="cartao formulario">
            <h2>Provas individuais</h2>
            <p className="discreto">
              {(estado.provasAnteriores ?? []).length} prova(s) importada(s). A lista, os filtros e a edição ficam em <Link to="/central?aba=provas">Central de Inteligência, Provas</Link>; a importação, em <Link to="/importar">Importar edital e provas</Link>.
            </p>
          </section>
        </>
      )}

      {aba === 'qualidade' && (
        <>
          <PendenciasDasFontes estado={estado} fontes={fontes} gravar={gravar} hoje={hoje} />
          <FontesPareadas estado={estado} fontes={fontes} gravar={gravar} hoje={hoje} serie={serie} parte="qualidade" ir={ir} />
          <AnaliseDasFontes estado={estado} fontes={fontes} gravar={gravar} hoje={hoje} />
        </>
      )}

      {aba === 'previsao' && (
        <>
      <section className="cartao formulario">
        <h2>Fonte que alimenta a incidência</h2>
        <div className="segmentado" role="radiogroup" aria-label="Fonte efetiva">
          {MODOS.map(([v, t]) => (
            <button key={v} role="radio" aria-checked={modo === v} className={modo === v ? 'ativo' : ''} onClick={() => escolher(v)}>
              {t}
            </button>
          ))}
        </div>
        <p className="discreto">{MODOS.find((m) => m[0] === modo)![2]}</p>
        {modo === 'arvores' && efetiva.semDadosElegiveis && <p className="aviso">Sem dados elegíveis: nenhuma árvore ativa tem questão ligada ao seu edital. A incidência fica desconhecida (a foto antiga das provas não volta). Ligue as matérias abaixo ou volte para as provas.</p>}
        {modo === 'comparar' && <p className="discreto">Árvores: {efetiva.instantaneos.length} período(s) ativo(s), {efetiva.porItem.size} assunto(s) com taxa. Provas: {(estado.provasAnteriores ?? []).length} importada(s). As duas fontes não são somadas.</p>}
      </section>
          <FontesPareadas estado={estado} fontes={fontes} gravar={gravar} hoje={hoje} serie={serie} parte="alvo" />
          <UniversosEstatisticos />
        </>
      )}
    </>
  )
}

function InstantaneoLinha({ i, vale, estado, fontes, gravar, confirmaExcluir, setConfirmaExcluir, verTexto, setVerTexto }: { i: Instantaneo; vale: boolean; estado: ReturnType<typeof useEstado>['estado']; fontes: EstadoFontes; gravar: (f: EstadoFontes) => void; confirmaExcluir: string; setConfirmaExcluir: (s: string) => void; verTexto: string; setVerTexto: (s: string) => void }) {
  const c = useMemo(() => classificarInstantaneo(estado, fontes, i), [estado, fontes, i])
  return (
    <li>
      <div className="eq-topo">
        <span>
          <b>
            {i.periodoInicio} a {i.periodoFim}
          </b>{' '}
          <small className="discreto">
            {i.totalReconstruido} questões (soma das matérias{i.totalDeclarado !== null ? `; declarado ${i.totalDeclarado}` : ', inferida'}) · capturada em {i.capturadoEm}
            {i.parcial ? ' · período parcial' : ''} · {i.substituidoPor ? 'substituída por versão mais nova' : vale ? 'vale nas contas' : i.ativo ? 'ativa, fora das contas' : 'desativada'}
          </small>
        </span>
      </div>
      <small className="discreto">
        Ligadas {c.totais.mapeado} · fora {c.totais.fora} · pendentes {c.totais.pendente} · sem classificação {c.totais.semClassificacao} · agrupadas {c.totais.agrupado}
      </small>
      {i.avisos.slice(0, 3).map((a, k) => (
        <small key={k} className="aviso">
          {a}
        </small>
      ))}
      <div className="acoes-form">
        {(!i.ativo || i.substituidoPor) && (
          <button type="button" className="botao secundario" onClick={() => gravar(ativar(fontes, i.id))}>
            Usar este
          </button>
        )}
        {i.ativo && !i.substituidoPor && (
          <button type="button" className="botao secundario" onClick={() => gravar(desativar(fontes, i.id))}>
            Desativar
          </button>
        )}
        <button type="button" className="botao secundario" onClick={() => setVerTexto(verTexto === i.id ? '' : i.id)}>
          {verTexto === i.id ? 'Esconder texto de origem' : 'Ver texto de origem'}
        </button>
        {confirmaExcluir === i.id ? (
          <>
            <button type="button" className="botao perigo" onClick={() => (gravar(excluirInstantaneo(fontes, i.id)), setConfirmaExcluir(''))}>
              Confirmar exclusão
            </button>
            <button type="button" className="botao secundario" onClick={() => setConfirmaExcluir('')}>
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className="botao secundario" onClick={() => setConfirmaExcluir(i.id)}>
            Excluir
          </button>
        )}
      </div>
      {verTexto === i.id && <pre className="discreto" style={{ maxHeight: 240, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{i.textoOrigem}</pre>}
    </li>
  )
}
