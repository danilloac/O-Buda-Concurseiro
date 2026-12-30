import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { compararFontes, composicaoDasArvores, validarArvores } from '../dominio/fontes/comparar'
import { avisosDaSerie } from '../dominio/fontes/avisos'
import { incidenciaDasFontes } from '../dominio/fontes/incidencia'
import { lerArvore } from '../dominio/fontes/leitor'
import { dividirEmBlocos, planoDeFiltros, serieDoPlano } from '../dominio/fontes/lote'
import { decidirNos, lerRespostaPendencias, pendenciasDasFontes, promptPendencias, type RespostaDePendencia } from '../dominio/fontes/pendencias'
import { conferir } from '../dominio/fontes/reconciliar'
import { importar } from '../dominio/fontes/serie'
import type { EstadoFontes, SerieEstatistica } from '../dominio/fontes/tipos'
import type { EstadoApp } from '../dominio/tipos'

interface Base {
  estado: EstadoApp
  fontes: EstadoFontes
  gravar: (f: EstadoFontes) => void
  hoje: string
}
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 1000) / 10}%`)

/** Pendências nó a nó, com desfazer, e o prompt opcional para IA externa só dos nós não resolvidos. */
export function PendenciasDasFontes({ estado, fontes, gravar, hoje }: Base) {
  const { lista, questoes } = useMemo(() => pendenciasDasFontes(estado, fontes, hoje), [estado, fontes, hoje])
  const [antes, setAntes] = useState<EstadoFontes | null>(null)
  const [aberto, setAberto] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [resposta, setResposta] = useState('')
  const [escolhidas, setEscolhidas] = useState<Set<string>>(new Set())
  const prompt = useMemo(() => promptPendencias(estado, lista), [estado, lista])
  const lidas: RespostaDePendencia[] = useMemo(() => (resposta.trim() ? lerRespostaPendencias(resposta, prompt.ids, estado) : []), [resposta, prompt, estado])
  const aplicaveis = lidas.filter((l) => l.destino && !escolhidas.has(l.noId))
  const aplicar = (f: EstadoFontes) => {
    setAntes(fontes)
    gravar(f)
  }
  if (!lista.length && !antes) return null
  return (
    <section className="cartao formulario" id="pendencias-fontes">
      <h2>Pendências da ligação com o edital</h2>
      <p className="discreto">
        {lista.length} assunto(s), {questoes} questões. Pendente não é “fora do edital”: continua guardado e fora da estratégia até você decidir.
      </p>
      <ul className="eq-lista">
        {lista.slice(0, 40).map((p) => (
          <li key={p.noId}>
            <b>{p.nome}</b> <small className="discreto">{p.caminho.slice(0, -1).join(' › ')} · {p.contagem} q</small>
            <div className="acoes-form">
              {p.sugestao && (
                <button type="button" className="botao secundario" onClick={() => aplicar(decidirNos(fontes, [p.noId], { destino: 'item', n: p.sugestao!.n, item: p.sugestao!.item }))}>
                  Ligar a “{p.sugestao.item.slice(0, 50)}”
                </button>
              )}
              <select
                aria-label={`Ligar ${p.nome} a um item`}
                value=""
                onChange={(ev) => {
                  const it = estado.editalItens.find((i) => String(i.n) === ev.target.value)
                  if (it) aplicar(decidirNos(fontes, [p.noId], { destino: 'item', n: it.n, item: it.item }))
                }}
              >
                <option value="">Ligar a um item…</option>
                {estado.editalItens
                  .filter((i) => !p.materiaPlanoId || i.materiaId === p.materiaPlanoId)
                  .map((i) => (
                    <option key={i.n} value={i.n}>
                      {i.item.slice(0, 70)}
                    </option>
                  ))}
              </select>
              <button type="button" className="botao secundario" onClick={() => aplicar(decidirNos(fontes, [p.noId], { destino: 'fora' }))}>
                Fora do edital
              </button>
            </div>
          </li>
        ))}
      </ul>
      {antes && (
        <button type="button" className="botao secundario" onClick={() => (gravar(antes), setAntes(null))}>
          Desfazer a última decisão
        </button>
      )}
      {lista.length > 0 && (
        <details open={aberto} onToggle={(ev) => setAberto((ev.target as HTMLDetailsElement).open)}>
          <summary>Prompt para uma IA externa (opcional)</summary>
          <p className="discreto">O app não chama nenhuma IA. Copie, cole na sua IA e traga a resposta. Você vê a prévia e confirma; a IA não cria contagens.</p>
          <textarea readOnly rows={6} value={prompt.texto} aria-label="Prompt das pendências" />
          <div className="acoes-form">
            <button type="button" className="botao secundario" onClick={() => navigator.clipboard?.writeText(prompt.texto).then(() => setCopiado(true))}>
              {copiado ? 'Copiado' : 'Copiar prompt'}
            </button>
          </div>
          <textarea rows={4} value={resposta} onChange={(ev) => setResposta(ev.target.value)} placeholder="Cole aqui a resposta (JSON) da IA" aria-label="Resposta da IA" />
          {lidas.length > 0 && (
            <ul className="eq-lista">
              {lidas.map((l) => (
                <li key={l.rotulo + l.noId}>
                  <label className="check-simples">
                    <input type="checkbox" disabled={!l.destino} checked={!!l.destino && !escolhidas.has(l.noId)} onChange={(ev) => setEscolhidas((s) => { const n = new Set(s); if (ev.target.checked) n.delete(l.noId); else n.add(l.noId); return n })} />{' '}
                    {l.rotulo}: {l.rejeitada ? `ignorada (${l.rejeitada})` : l.destino ? (l.destino.destino === 'item' ? `item ${l.destino.n}` : 'fora do edital (hipótese da IA)') : 'continua pendente'} <small className="discreto">{l.justificativa}</small>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="botao" disabled={!aplicaveis.length} onClick={() => (aplicar(aplicaveis.reduce((f, l) => decidirNos(f, [l.noId], l.destino!), fontes)), setResposta(''))}>
            Aplicar {aplicaveis.length} confirmada(s)
          </button>
        </details>
      )}
    </section>
  )
}

/** Várias árvores de uma vez (um bloco por ano) e o assistente "Planejar filtros do Tec". */
export function LoteEPlanejamento({ fontes, gravar, hoje, serie }: Omit<Base, 'estado'> & { serie: SerieEstatistica | null }) {
  const [texto, setTexto] = useState('')
  const [msg, setMsg] = useState('')
  const blocos = useMemo(() => dividirEmBlocos(texto), [texto])
  const [p, setP] = useState({ concurso: '', banca: '', orgaos: '', cargos: '', area: '', anos: '' })
  const pedido = { concurso: p.concurso, banca: p.banca, orgaos: p.orgaos.split(',').map((x) => x.trim()).filter(Boolean), cargos: p.cargos.split(',').map((x) => x.trim()).filter(Boolean), area: p.area, anos: p.anos.split(/[,\s]+/).map(Number).filter((n) => n > 1990 && n < 2100) }
  const plano = useMemo(() => planoDeFiltros(pedido, fontes), [p, fontes]) // eslint-disable-line react-hooks/exhaustive-deps
  const salvarLote = () => {
    if (!serie) return
    let f = fontes
    const cont: Record<string, number> = { novo: 0, identico: 0, revisao: 0, sobreposto: 0 }
    for (const b of blocos) {
      const a = lerArvore(b.texto)
      const r = importar(f, { serieId: serie.id, periodoInicio: b.inicio, periodoFim: b.fim, capturadoEm: hoje, hoje, arvore: a, conferencia: conferir(a), texto: b.texto })
      f = r.fontes
      cont[r.resultado.tipo]++
    }
    gravar(f)
    setMsg(`${cont.novo} nova(s), ${cont.revisao} revisão(ões), ${cont.identico} já existia(m), ${cont.sobreposto} sobreposta(s) guardada(s) sem valer.`)
    setTexto('')
  }
  return (
    <section className="cartao formulario">
      <h2>Vários anos de uma vez</h2>
      <p className="discreto">Cole as árvores uma depois da outra, cada uma com uma linha de ano antes: <code>=== 2023 ===</code>, <code># 2024</code> ou <code>Ano: 2025</code>. Vale para a série selecionada.</p>
      <textarea rows={5} value={texto} onChange={(ev) => setTexto(ev.target.value)} aria-label="Árvores por ano" />
      {blocos.length > 0 && (
        <ul className="eq-lista">
          {blocos.map((b) => {
            const a = lerArvore(b.texto)
            const c = conferir(a)
            return (
              <li key={b.rotulo}>
                <b>{b.rotulo}</b> <small className="discreto">{c.metricas.nos} assuntos, {c.metricas.materias} matérias, {c.totalReconstruido} questões{a.avisos.length ? `, ${a.avisos.length} aviso(s)` : ''}</small>
              </li>
            )
          })}
        </ul>
      )}
      <div className="acoes-form">
        <button type="button" className="botao" disabled={!serie || !blocos.length} onClick={salvarLote}>
          Salvar {blocos.length} ano(s)
        </button>
      </div>
      {msg && <p className="aviso-ok">{msg}</p>}

      <details>
        <summary>Planejar filtros do Tec (checklist)</summary>
        <p className="discreto">O app não entra no Tec nem cria filtro nenhum: só monta o roteiro. Tudo é editável.</p>
        <div className="grade-campos">
          {(
            [
              ['banca', 'Banca'],
              ['orgaos', 'Órgãos (separe por vírgula)'],
              ['cargos', 'Cargos'],
              ['area', 'Área'],
              ['anos', 'Anos (ex.: 2022 2023 2024 2025 2026)'],
            ] as const
          ).map(([k, t]) => (
            <label className="campo" key={k}>
              {t}
              <input value={p[k]} onChange={(ev) => setP({ ...p, [k]: ev.target.value })} />
            </label>
          ))}
        </div>
        <p>
          Nome sugerido: <b>{plano.nomeSerie}</b>
          {plano.anosFaltando.length > 0 && <small className="discreto"> · faltam árvores de {plano.anosFaltando.join(', ')}</small>}
        </p>
        <ol>
          {plano.checklist.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <button type="button" className="botao secundario" onClick={() => gravar(serieDoPlano(fontes, pedido, hoje).fontes)}>
          Criar a série com este nome
        </button>
      </details>
    </section>
  )
}

/** Comparar lado a lado, validação temporal, composição provisória e limites das séries. */
export function AnaliseDasFontes({ estado, fontes, gravar, hoje }: Base) {
  const r = useMemo(() => incidenciaDasFontes({ ...estado, fontes }, hoje, []), [estado, fontes, hoje])
  const val = useMemo(() => validarArvores(r, estado.criterioProvas?.meiaVidaAnos || 2), [r, estado.criterioProvas])
  const comp = useMemo(() => composicaoDasArvores(estado, fontes, hoje), [estado, fontes, hoje])
  const cmp = useMemo(() => (fontes.efetiva?.modo === 'comparar' ? compararFontes({ ...estado, fontes }, hoje) : null), [estado, fontes, hoje])
  if (!fontes.instantaneos.length) return null
  return (
    <section className="cartao formulario">
      <h2>O que as árvores dizem (e não dizem)</h2>
      {r.avisos.map((a) => (
        <p key={a} className="aviso">
          {a}
        </p>
      ))}
      {r.descartados.map((d) => (
        <p key={d.id} className="aviso">
          {d.motivo}
        </p>
      ))}
      {fontes.series.map((s) => (
        <label key={s.id} className="campo">
          Finalidade de “{s.rotulo}”
          <select value={s.finalidade ?? 'topico'} onChange={(ev) => gravar({ ...fontes, series: fontes.series.map((x) => (x.id === s.id ? { ...x, finalidade: ev.target.value as SerieEstatistica['finalidade'] } : x)) })}>
            <option value="topico">Distribuição dos tópicos (usada nas contas)</option>
            <option value="dpq">Composição por matéria (só informativa)</option>
            <option value="ambas">As duas</option>
          </select>
          {avisosDaSerie(s).map((a) => (
            <small key={a} className="discreto">
              {a}
            </small>
          ))}
        </label>
      ))}
      <h3>Estas árvores já acertaram antes?</h3>
      <p className="discreto">
        {val.situacao === 'validada' ? 'Validada' : 'Não validada'}: {val.motivo} ({val.periodosDeTeste} período(s) de teste, {val.testes} previsões
        {val.erroHistorico !== null ? `; erro médio ${pct(val.erroHistorico)} pela taxa histórica e ${pct(val.erroRecencia)} com recência` : ''}). Mede o próximo período do banco do Tec, não a sua próxima prova.
      </p>
      <h3>Composição por matéria (provisória)</h3>
      {comp.aplicavel ? (
        <>
          <p className="discreto">{comp.motivo} A quantidade de questões por matéria do app continua vindo das provas reais.</p>
          <ul className="eq-lista">
            {comp.linhas.map((l) => (
              <li key={l.materiaId}>
                {l.nome}: {l.questoes} q ({pct(l.participacao)})
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="discreto">Não calculada: {comp.motivo} Marque a série como “conteúdo completo” e a árvore como completa só se isso for verdade.</p>
      )}
      {cmp && (
        <>
          <h3>Comparar: provas × árvores</h3>
          <p className="discreto">{cmp.provasNaConta} prova(s) na conta e {cmp.periodosArvores} período(s) de árvore. Parte de cada assunto dentro da matéria; nada é somado.</p>
          <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Provas e árvores lado a lado">
          <table className="tabela">
            <thead>
              <tr>
                <th className="quebra">Assunto</th>
                <th>Provas</th>
                <th>Árvores</th>
                <th>Diferença</th>
              </tr>
            </thead>
            <tbody>
              {cmp.linhas.slice(0, 80).map((l) => (
                <tr key={l.n}>
                  <td className="quebra">{l.item}</td>
                  <td>{pct(l.provas)}</td>
                  <td>{pct(l.arvores)}</td>
                  <td>{l.diferencaPP === null ? '—' : `${l.diferencaPP > 0 ? '+' : ''}${l.diferencaPP.toFixed(1)} pp`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
      <p className="discreto">
        Para o seu desempenho (acertos e erros), use a <Link to="/tec-planilha">Planilha do Tec</Link>. Ela não vira incidência.
      </p>
    </section>
  )
}
