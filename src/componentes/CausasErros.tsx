import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import {
  INTERVENCOES,
  adicionarTag,
  confirmarSugestaoDeCausa,
  confirmarSugestoesEmLote,
  editarTag,
  errosSemCausaPorTopico,
  idDoLinkDoCaderno,
  infoDaCausa,
  marcarCausa,
  marcarCausaEmLote,
  podeRemoverTag,
  removerCausa,
  removerTag,
  resumoDasCausas,
  resumoDosCadernosPorTag,
  sugestoesDeCausa,
  tagsDe,
} from '../dominio/causasErros'
import { dataCurta } from '../dominio/datas'
import { somarDias } from '../dominio/evolucao'
import { fmtPct } from '../dominio/log'
import type { CausaErro } from '../dominio/tipos'

/** Botões para escolher a causa dos erros. Opcional: tocar de novo tira a escolha. */
export function SeletorCausa({ valor, escolher, rotulo }: { valor: CausaErro | ''; escolher: (c: CausaErro | '') => void; rotulo: string }) {
  const { estado } = useEstado()
  const tags = tagsDe(estado)
  const [mais, setMais] = useState(false)
  const secundarias = tags.filter((t) => !t.principal)
  // A causa já escolhida entre as secundárias não pode ficar escondida.
  const mostrar = tags.filter((t) => t.principal || mais || t.id === valor)
  return (
    <div className="campo">
      <span id="rotulo-causa">{rotulo}</span>
      <div className="atalhos" role="group" aria-labelledby="rotulo-causa">
        {mostrar.map((c) => (
          <button key={c.id} type="button" className={valor === c.id ? 'ativo' : ''} aria-pressed={valor === c.id} title={c.nome} onClick={() => escolher(valor === c.id ? '' : c.id)}>
            {c.curto ?? c.nome}
          </button>
        ))}
        {!mais && secundarias.some((t) => t.id !== valor) && (
          <button type="button" className="link-discreto" onClick={() => setMais(true)}>
            mais causas
          </button>
        )}
      </div>
    </div>
  )
}

/** Marca a mesma causa em vários tópicos de uma vez: lista os erros sem causa e só mexe nos escolhidos. Opcional e sem pressa. */
function CausaEmLote() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const livres = useMemo(() => errosSemCausaPorTopico(estado).slice(0, 12), [estado])
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const [escolhidos, setEscolhidos] = useState<string[]>([])
  const [causa, setCausa] = useState<CausaErro | ''>('')
  if (!livres.length) return null
  const chave = (g: { materiaId: string; topico: string }) => `${g.materiaId}|${g.topico}`
  const alvos = livres.filter((g) => escolhidos.includes(chave(g)))
  const total = alvos.reduce((s, g) => s + g.erros, 0)
  return (
    <div className="causa-lote">
      <h3>Vários de uma vez</h3>
      <p className="discreto">Escolha os tópicos e a causa: ela vale para todos os erros desses tópicos que ainda estão sem causa. Nada é obrigatório.</p>
      <ul className="causas-recentes">
        {livres.map((g) => (
          <li key={chave(g)}>
            <label>
              <input
                type="checkbox"
                checked={escolhidos.includes(chave(g))}
                onChange={(ev) => setEscolhidos((x) => (ev.target.checked ? [...x, chave(g)] : x.filter((k) => k !== chave(g))))}
              />{' '}
              {nomes.get(g.materiaId) ?? g.materiaId} · {g.topico} · {g.erros} {g.erros === 1 ? 'erro' : 'erros'}
            </label>
          </li>
        ))}
      </ul>
      <SeletorCausa valor={causa} escolher={setCausa} rotulo="Causa para os escolhidos" />
      <button
        type="button"
        className="botao"
        disabled={!alvos.length || !causa}
        onClick={() => {
          atualizar((e) => marcarCausaEmLote(e, alvos, causa as CausaErro, hoje))
          setEscolhidos([])
          setCausa('')
        }}
      >
        {alvos.length ? `Marcar ${total} ${total === 1 ? 'erro' : 'erros'} em ${alvos.length} ${alvos.length === 1 ? 'tópico' : 'tópicos'}` : 'Marcar causa nos escolhidos'}
      </button>
    </div>
  )
}

/** Padrões das causas dos erros, a intervenção de cada uma e o marcador de causa para erros que já estão no Log. */
export function CartaoCausas() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const [periodo, setPeriodo] = useState<'tudo' | '30' | '90'>('tudo')
  const [banca, setBanca] = useState('')
  const bancas = useMemo(() => [...new Set(estado.log.map((l) => (l.banca ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [estado.log])
  const tags = tagsDe(estado)
  const resumo = useMemo(
    () => resumoDasCausas(estado, { desde: periodo === 'tudo' ? undefined : somarDias(hoje, -Number(periodo)), banca: banca || undefined }),
    [estado, periodo, banca, hoje],
  )
  const sugestoes = useMemo(() => sugestoesDeCausa(estado), [estado])
  const nomeMateria = (id: string) => estado.materias.find((m) => m.id === id)?.nome ?? ''
  const [materiaId, setMateriaId] = useState('')
  const [topico, setTopico] = useState('')
  const [causa, setCausa] = useState<CausaErro | ''>('')
  const [qtd, setQtd] = useState('1')
  const topicos = useMemo(() => {
    const vistos = new Set<string>()
    for (const l of estado.log) if (l.materiaId === materiaId && l.topico.trim() && l.resolvidas > l.acertos) vistos.add(l.topico.trim())
    return [...vistos].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [estado.log, materiaId])
  const nomes = new Map(estado.materias.map((m) => [m.id, m.nome]))
  const recentes = (estado.causasErros ?? []).slice(-5).reverse()
  const n = Number(qtd)
  const pode = !!materiaId && !!causa && Number.isInteger(n) && n >= 1

  return (
    <section className="cartao causas-erros" style={{ marginTop: 14 }}>
      <div className="secao-titulo">
        <h2>Por que você erra</h2>
        <span className="discreto">causa marcada à mão, opcional</span>
      </div>
      <CadernosPorTag />
      {(bancas.length > 0 || resumo.marcados > 0) && (
        <div className="linha-campos">
          <label className="campo">
            <span>Período</span>
            <select value={periodo} onChange={(ev) => setPeriodo(ev.target.value as 'tudo' | '30' | '90')}>
              <option value="tudo">Todo o Log</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
            </select>
          </label>
          {bancas.length > 0 && (
            <label className="campo">
              <span>Banca</span>
              <select value={banca} onChange={(ev) => setBanca(ev.target.value)}>
                <option value="">Todas</option>
                {bancas.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {resumo.marcados === 0 ? (
        <p className="discreto">
          Nenhuma causa marcada ainda. Ao lançar questões com erros, toque na causa (é opcional) ou marque abaixo erros que já estão no Log. Sem a causa, o app não
          supõe nada: o plano de recuperação começa por um diagnóstico.
        </p>
      ) : (
        <>
          <ul className="causas-lista">
            {resumo.porCausa.map((l) => (
              <li key={l.causa}>
                <span className="cl-nome">{infoDaCausa(l.causa, tags).nome}</span>
                <span className="ep-trilho" aria-hidden="true">
                  <span className="ep-barra neutro" style={{ width: `${l.parte * 100}%` }} />
                </span>
                <span className="ep-valor">
                  {l.qtd} · {fmtPct(l.parte)}
                  {l.doCaderno > 0 && <small className="discreto" title="Erros lidos do caderno da tag no Tec"> · {l.doCaderno} do Tec</small>}
                </span>
              </li>
            ))}
          </ul>
          {resumo.predominante ? (
            <p>
              <b>Predominante: {infoDaCausa(resumo.predominante, tags).nome}.</b> {infoDaCausa(resumo.predominante, tags).intervencao}
              {resumo.provisorio && <span className="discreto"> Padrão provisório: só {resumo.marcados} erros com causa.</span>}
            </p>
          ) : (
            <p className="discreto">Ainda sem causa predominante: marque mais erros para o padrão aparecer.</p>
          )}
        </>
      )}
      <p className="discreto legenda-meta">
        {(periodo !== 'tudo' || banca) && (estado.causasCaderno?.length ?? 0) > 0 ? 'A causa lida dos cadernos do Tec não tem data nem banca por questão: fica de fora dos filtros de período e banca. ' : ''}
        {resumo.semCausa > 0 ? `${resumo.semCausa} de ${resumo.erros} erros do Log estão sem causa informada.` : resumo.erros > 0 ? 'Todos os erros do Log têm causa marcada.' : 'O Log não tem erros.'}
      </p>

      {sugestoes.length > 0 && (
        <div className="causas-sugestoes">
          <h3>Causa provável, a confirmar</h3>
          <p className="discreto">Hipóteses tiradas dos seus registros. Só viram causa marcada se você confirmar.</p>
          <ul className="causas-recentes">
            {sugestoes.slice(0, 5).map((s) => (
              <li key={s.materiaId + s.topico}>
                <span>
                  <b>{infoDaCausa(s.causa, tags).nome}</b> ({s.confianca === 'media' ? 'confiança média' : 'confiança baixa'}) · {nomeMateria(s.materiaId)} · {s.topico} · {s.erros} {s.erros === 1 ? 'erro' : 'erros'}
                  <br />
                  <small className="discreto">{s.evidencia}</small>
                </span>
                <button type="button" className="botao secundario pequeno" onClick={() => atualizar((e) => confirmarSugestaoDeCausa(e, s, hoje))}>
                  Confirmar
                </button>
              </li>
            ))}
          </ul>
          {sugestoes.length > 1 && (
            <button type="button" className="botao secundario pequeno" onClick={() => atualizar((e) => confirmarSugestoesEmLote(e, sugestoes.slice(0, 5), hoje))}>
              Confirmar as {Math.min(5, sugestoes.length)} de cima
            </button>
          )}
        </div>
      )}

      <details className="marcar-causa">
        <summary>Marcar a causa de erros que já estão no Log</summary>
        <div className="linha-campos">
          <label className="campo cresce">
            <span>Matéria</span>
            <select
              value={materiaId}
              onChange={(ev) => {
                setMateriaId(ev.target.value)
                setTopico('')
              }}
            >
              <option value="">Escolha</option>
              {estado.materias.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="campo cresce">
            <span>Tópico</span>
            <select value={topico} onChange={(ev) => setTopico(ev.target.value)} disabled={!materiaId}>
              <option value="">Qualquer tópico da matéria</option>
              {topicos.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>Erros</span>
            <input type="number" inputMode="numeric" min={1} value={qtd} onChange={(ev) => setQtd(ev.target.value)} />
          </label>
        </div>
        <SeletorCausa valor={causa} escolher={setCausa} rotulo="Causa" />
        <button
          type="button"
          className="botao"
          disabled={!pode}
          onClick={() => {
            atualizar((e) => marcarCausa(e, { data: hoje, materiaId, topico, causa: causa as CausaErro, qtd: n }))
            setCausa('')
            setQtd('1')
          }}
        >
          Marcar causa
        </button>
        {recentes.length > 0 && (
          <ul className="causas-recentes">
            {recentes.map((c) => (
              <li key={c.id}>
                <span>
                  {c.qtd} × {infoDaCausa(c.causa, tags).curto.toLowerCase()} · {nomes.get(c.materiaId) ?? c.materiaId}
                  {c.topico ? ` · ${c.topico}` : ''}
                </span>
                <button type="button" className="botao secundario pequeno" onClick={() => atualizar((e) => removerCausa(e, c.id))}>
                  Desfazer
                </button>
              </li>
            ))}
          </ul>
        )}
        <CausaEmLote />
      </details>
    </section>
  )
}


/** Um caderno de erros do Tec por tag: link, intervenção na recuperação e o que a última leitura mostrou. */
export function CadernosPorTag() {
  const { estado, atualizar } = useEstado()
  const resumos = resumoDosCadernosPorTag(estado)
  const [novo, setNovo] = useState('')
  const [aberto, setAberto] = useState(false)
  const [todas, setTodas] = useState(false)
  const colados = resumos.filter((r) => r.tag.principal && (r.tag.link ?? '').trim()).length
  const principais = resumos.filter((r) => r.tag.principal).length
  const lidos = resumos.filter((r) => r.leitura).length
  const dm = (iso: string) => dataCurta(iso)
  return (
    <details className="cadernos-tag" open={aberto} onToggle={(ev) => setAberto((ev.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <b>Cadernos de erros por tag</b>
        <span className="discreto">
          {' '}
          · {colados} de {principais} links colados{lidos ? ` · ${lidos} lidos do Tec` : ''}
        </span>
      </summary>
      <p className="discreto">
        Crie no Tec um caderno de erros para cada tag e cole o link de cada um aqui. Quando o Claude ler as estatísticas do Tec, o app fica sabendo em que tópico você errou
        e por quê. Essas questões já foram contadas no caderno da matéria: o caderno da tag só informa a causa, não soma questões nem muda o acerto, e ler de novo não duplica.
      </p>
      <ul className="tags-lista">
        {resumos
          .filter((r) => r.tag.principal || r.erros > 0 || (r.tag.link ?? '').trim() || todas)
          .map((r) => {
            const t = r.tag
            const id = idDoLinkDoCaderno(t.link)
            return (
              <li key={t.id}>
                <div className="tag-linha">
                  <b>{t.nome}</b>
                  <input
                    className="filtro tag-link"
                    type="url"
                    inputMode="url"
                    placeholder="Colar o link do caderno no Tec"
                    aria-label={`Link do caderno ${t.nome}`}
                    value={t.link ?? ''}
                    onChange={(ev) => atualizar((e) => editarTag(e, t.id, { link: ev.target.value }))}
                  />
                  {(t.link ?? '').trim() && (
                    <a className="botao secundario pequeno" href={t.link} target="_blank" rel="noreferrer">
                      Abrir
                    </a>
                  )}
                </div>
                {(t.link ?? '').trim() && !id && <small className="erro">O link não parece de um caderno do Tec (…/cadernos/número).</small>}
                <div className="tag-linha">
                  <label className="campo tag-intervencao">
                    <span>Na recuperação usa</span>
                    <select value={t.intervencao} onChange={(ev) => atualizar((e) => editarTag(e, t.id, { intervencao: ev.target.value }))}>
                      {INTERVENCOES.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  {t.intervencao === 'diagnostico' && <small className="discreto">Sem intervenção escolhida: usa o diagnóstico.</small>}
                </div>
                <small className="discreto">
                  {r.leitura
                    ? `Lido do Tec em ${dm(r.leitura)}: ${r.erros} ${r.erros === 1 ? 'erro' : 'erros'} em ${r.topicos} ${r.topicos === 1 ? 'tópico' : 'tópicos'}; ${r.refeitasAcertos} já refeitos e acertados.`
                    : 'Ainda não lido do Tec.'}
                </small>
                {podeRemoverTag(estado, t.id) && (
                  <button type="button" className="link-discreto" onClick={() => atualizar((e) => removerTag(e, t.id))}>
                    Remover tag
                  </button>
                )}
              </li>
            )
          })}
      </ul>
      {!todas && resumos.some((r) => !r.tag.principal && !r.erros && !(r.tag.link ?? '').trim()) && (
        <button type="button" className="link-discreto" onClick={() => setTodas(true)}>
          Ver as causas anteriores (confusão, cálculo, aplicação, chute, tempo)
        </button>
      )}
      <form
        className="linha-campos"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (!novo.trim()) return
          atualizar((e) => adicionarTag(e, novo).estado)
          setNovo('')
          setAberto(true)
        }}
      >
        <label className="campo cresce">
          <span>Nova tag de erro</span>
          <input value={novo} onChange={(ev) => setNovo(ev.target.value)} placeholder="Ex.: Pegadinha da banca" />
        </label>
        <button className="botao secundario" disabled={!novo.trim()}>
          Adicionar tag
        </button>
      </form>
      <p className="discreto">Tag nova começa no diagnóstico; escolha acima a intervenção que ela usa.</p>
    </details>
  )
}
