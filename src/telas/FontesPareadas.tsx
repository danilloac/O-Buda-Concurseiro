import { useMemo, useState } from 'react'
import { materiasParaPedido, estratosDoPlano } from '../dominio/fontes/dpqArvores'
import { descartarLote, lotesAtivos, matrizParcial, recortesDoLote, registrarComplemento, registrarLote, registrarVariosAnos, validarPar } from '../dominio/fontes/pareamento'
import { composicaoDosGrupos, lerProvas, perfilVazio } from '../dominio/fontes/provas'
import { avaliarSuficiencia, decidirPedido, proximoPedido } from '../dominio/fontes/suficiencia'
import { lerArvore } from '../dominio/fontes/leitor'
import { conferir } from '../dominio/fontes/reconciliar'
import { validarProvasContraArvores } from '../dominio/fontes/validacaoPreditiva'
import { acaoDaDimensao } from '../dominio/fontes/qualidadeAcoes'
import type { AbaFontes } from '../dominio/fontes/visaoGeral'
import { provasParaDpq } from '../dominio/dpqProvas'
import type { EstadoFontes, FonteDpq, PerfilAlvo, SerieEstatistica } from '../dominio/fontes/tipos'
import type { EstadoApp } from '../dominio/tipos'

interface Base {
  estado: EstadoApp
  fontes: EstadoFontes
  gravar: (f: EstadoFontes) => void
  hoje: string
  serie: SerieEstatistica | null
}

const lista = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean)
const FONTES: [FonteDpq, string, string][] = [
  ['provas', 'Provas individuais', 'Padrão: as provas importadas definem as questões por matéria.'],
  ['arvores', 'Árvores do Tec', 'Só quando a árvore é de conteúdo completo, marcada completa e ligada ao edital. Número oficial nunca é reestimado.'],
  ['automatico', 'Automático', 'Provas quando há provas completas suficientes; senão árvores, com aviso do motivo.'],
  ['comparar', 'Comparar', 'Mostra as duas previsões lado a lado. As contas continuam pelas provas; nada é somado.'],
]
const ROTULO_STATUS = { pareado: 'Pareado', incompleto: 'Incompleto', incompativel: 'Incompatível', 'nao-confirmado': 'Não confirmado' } as const

/** Lote pareado (duas árvores), perfil do alvo, fonte das questões por matéria, suficiência, próximo pedido e validação. */
export function FontesPareadas({ estado, fontes, gravar, hoje, serie, parte, ir }: Base & { parte: 'importar' | 'alvo' | 'qualidade'; ir?: (aba: AbaFontes, ancora?: string) => void }) {
  const [ano, setAno] = useState(String(new Date().getFullYear() - 1))
  const [caderno, setCaderno] = useState('')
  const [tAssuntos, setTAssuntos] = useState('')
  const [tProvas, setTProvas] = useState('')
  const [confirma, setConfirma] = useState(false)
  const [completa, setCompleta] = useState(false)
  const [msg, setMsg] = useState('')
  const perfil = fontes.perfilAlvo ?? perfilVazio()
  const lotes = lotesAtivos(fontes)

  const provasLidas = useMemo(() => (tProvas.trim() ? lerProvas(tProvas) : null), [tProvas])
  const totalAssuntos = useMemo(() => (tAssuntos.trim() ? conferir(lerArvore(tAssuntos)).totalReconstruido : null), [tAssuntos])
  const previa = useMemo(
    () => (totalAssuntos !== null || provasLidas ? validarPar({ totalAssuntos, totalProvas: provasLidas?.grupos.length ? provasLidas.total : null, periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, anosDosGrupos: provasLidas?.anos ?? [], confirmouMesmoCaderno: confirma }) : null),
    [totalAssuntos, provasLidas, ano, confirma],
  )
  const composicaoPrevia = useMemo(() => (provasLidas?.grupos.length ? composicaoDosGrupos(provasLidas.grupos, perfil) : null), [provasLidas, perfil])

  const salvar = () => {
    if (!serie) return
    const r = registrarLote(fontes, { serieId: serie.id, periodoInicio: `${ano}-01-01`, periodoFim: `${ano}-12-31`, hoje, capturadoEm: hoje, textoAssuntos: tAssuntos, textoProvas: tProvas, confirmouMesmoCaderno: confirma, rotuloCaderno: caderno, arvoreCompleta: completa ? true : null })
    if (r.resultado.tipo === 'erro') return setMsg(r.resultado.texto)
    if (r.resultado.tipo !== 'identico') gravar(r.fontes)
    setMsg(r.resultado.tipo === 'identico' ? 'Este lote já estava salvo. Nada mudou.' : `${r.resultado.tipo === 'novo' ? 'Lote salvo' : 'Lote atualizado (a versão anterior ficou no histórico)'}: ${ROTULO_STATUS[r.resultado.lote.status]}. ${r.resultado.lote.motivo}`)
    if (r.resultado.tipo !== 'identico') {
      setTAssuntos('')
      setTProvas('')
    }
  }

  const [tVarios, setTVarios] = useState('')
  const [linhasVarios, setLinhasVarios] = useState<{ rotulo: string; resultado: string }[]>([])
  const salvarVarios = () => {
    if (!serie) return
    const r = registrarVariosAnos(fontes, { serieId: serie.id, texto: tVarios, hoje, capturadoEm: hoje, confirmouMesmoCaderno: confirma, arvoreCompleta: completa ? true : null })
    gravar(r.fontes)
    setLinhasVarios(r.linhas)
    if (r.linhas.some((l) => 'status' in l)) setTVarios('')
  }

  // Só a aba Qualidade precisa destes cálculos: nas outras abas esta função só desenha o que a aba pede.
  const q = parte === 'qualidade'
  const materiasPedido = useMemo(() => (q ? materiasParaPedido({ ...estado, fontes }, hoje) : []), [q, estado, fontes, hoje])
  const pedido = useMemo(() => (!q ? null : proximoPedido(fontes, { materias: materiasPedido, perfil, hoje, anosEsperados: [2022, 2023, 2024, 2025, 2026] })), [q, fontes, materiasPedido, perfil, hoje])
  const sensibilidade = materiasPedido.length ? Math.max(...materiasPedido.map((m) => m.divergencia)) : null
  const validacao = useMemo(() => {
    if (!q) return null
    const ids = estado.materias.map((m) => m.id)
    const provas = provasParaDpq(estado, 'todos', hoje).filter((p) => !p.excluidaPor && p.ativa !== false && p.data).map((p) => ({ id: p.id, data: p.data, porMateria: p.porMateria }))
    if (provas.length < 4) return null
    const estratos = estratosDoPlano({ ...estado, fontes }, hoje).filter((s) => s.elegivel)
    const l = estratos.map((s) => ({ id: s.id, periodoInicio: s.data.slice(0, 4) + '-01-01', periodoFim: s.data, porMateria: s.porMateria }))
    return { mesma: validarProvasContraArvores(provas, ids, 'mesma-amostra'), maior: l.length ? validarProvasContraArvores(provas, ids, 'universo-maior', l) : null }
  }, [q, estado, fontes, hoje])
  const sufic = useMemo(() => (!q ? null : avaliarSuficiencia(fontes, { coberturaDoEdital: null, sensibilidade, validado: validacao ? validacao.mesma.delta.veredito === 'dentro-da-tolerancia' || validacao.mesma.delta.veredito === 'melhora' : null, perfil, hoje })), [q, fontes, sensibilidade, validacao, perfil, hoje])

  const [tComp, setTComp] = useState('')
  const [filtroOk, setFiltroOk] = useState(false)
  const [completoOk, setCompletoOk] = useState(false)
  const [msgComp, setMsgComp] = useState('')
  const [gruposEstrato, setGruposEstrato] = useState<string[]>([])
  const [tRecorte, setTRecorte] = useState('')
  const [nomeRecorte, setNomeRecorte] = useState('')
  const registrarRecorte = (tipo: 'estrato' | 'prova', loteId: string, alvoFixo?: string) => {
    const raizes = lerArvore(tRecorte).nos.filter((n) => n.paiId === null && n.contagem !== null)
    const porMateria = Object.fromEntries(raizes.map((n) => [n.nome, n.contagem as number]))
    const total = raizes.reduce((a, n) => a + (n.contagem as number), 0)
    const lote = lotesAtivos(fontes).find((l) => l.id === loteId)
    const grupos = (lote?.grupos ?? []).filter((g) => gruposEstrato.includes(g.rotuloOriginal)).map((g) => ({ rotulo: g.rotuloOriginal, contagem: g.contagem }))
    const r = registrarComplemento(fontes, { loteId, tipo, alvo: alvoFixo ?? (nomeRecorte.trim() || 'Estrato'), grupos: tipo === 'estrato' ? grupos : [], total, porMateria, mesmoFiltroDoPai: filtroOk, visaoCompleta: false, capturadoEm: hoje })
    gravar(r.fontes)
    setMsgComp(r.complemento.status === 'aplicado' ? 'Recorte registrado e conferido com o lote pai.' : `Bloqueado: ${r.complemento.motivo}`)
    if (r.complemento.status === 'aplicado') setTRecorte('')
  }
  const registrar = () => {
    if (!pedido?.loteId || !pedido.alvo) return
    const lida = lerProvas(tComp)
    const r = registrarComplemento(fontes, { loteId: pedido.loteId, tipo: pedido.tipo === 'prova' ? 'prova' : 'materia', alvo: pedido.alvo, grupos: lida.grupos.map((g) => ({ rotulo: g.rotuloOriginal, contagem: g.contagem })), total: lida.total, mesmoFiltroDoPai: filtroOk, visaoCompleta: completoOk, capturadoEm: hoje })
    gravar(r.fontes)
    setMsgComp(r.complemento.status === 'aplicado' ? 'Complemento registrado e conferido com o lote pai.' : `Bloqueado: ${r.complemento.motivo}`)
    if (r.complemento.status === 'aplicado') setTComp('')
  }

  return (
    <>
      {parte === 'importar' && (
      <>
      <section className="cartao formulario" id="lote-pareado">
        <h2>Importar lote do Tec (duas árvores)</h2>
        <p className="discreto">
          No mesmo caderno e filtro do Tec, copie <b>Matéria e Assunto</b> e <b>Concursos e Provas</b>, sem editar. As duas descrevem as mesmas questões: um total de N vale N, não 2N. Total igual não prova sozinho que são do mesmo caderno, então você confirma. Pode colar uma agora e outra depois (rascunho).
        </p>
        {!serie && <p className="aviso">Crie ou escolha uma série acima para guardar o lote.</p>}
        <div className="grade-campos">
          <label className="campo">
            Ano do período
            <input inputMode="numeric" value={ano} onChange={(ev) => setAno(ev.target.value.replace(/\D/g, '').slice(0, 4))} />
          </label>
          <label className="campo">
            Nome ou identificador do caderno (opcional)
            <input value={caderno} onChange={(ev) => setCaderno(ev.target.value)} placeholder="Só um rótulo seu; nenhum link é aberto" />
          </label>
        </div>
        <label className="campo">
          Árvore Matéria e Assunto
          <textarea rows={5} value={tAssuntos} onChange={(ev) => setTAssuntos(ev.target.value)} spellCheck={false} />
        </label>
        <label className="campo">
          Árvore Concursos e Provas
          <textarea rows={5} value={tProvas} onChange={(ev) => setTProvas(ev.target.value)} spellCheck={false} />
        </label>
        {(totalAssuntos !== null || provasLidas) && (
          <div className="aviso-ok" role="status">
            <p>
              Assuntos: <b>{totalAssuntos ?? '—'}</b> questões · Provas: <b>{provasLidas?.grupos.length ? provasLidas.total : '—'}</b> questões em {provasLidas?.grupos.length ?? 0} grupo(s) (grupo não é prova oficial completa).
            </p>
            {previa && <p>{previa.motivo}</p>}
            {provasLidas?.avisos.map((a) => (
              <p key={a} className="aviso">
                {a}
              </p>
            ))}
            {composicaoPrevia && (
              <>
                <p>
                  Parecidas com o alvo: {composicaoPrevia.porPerfil.alta.questoes} · médias: {composicaoPrevia.porPerfil.media.questoes} · pouco parecidas: {composicaoPrevia.porPerfil.baixa.questoes} · sem perfil: {composicaoPrevia.porPerfil.desconhecida.questoes}.
                </p>
                {composicaoPrevia.avisos.map((a) => (
                  <p key={a} className="discreto">
                    {a}
                  </p>
                ))}
              </>
            )}
          </div>
        )}
        <label className="check-simples">
          <input type="checkbox" checked={confirma} onChange={(ev) => setConfirma(ev.target.checked)} /> As duas árvores vêm do mesmo caderno, com os mesmos filtros, o mesmo período e a mesma seleção
        </label>
        <label className="check-simples">
          <input type="checkbox" checked={completa} onChange={(ev) => setCompleta(ev.target.checked)} /> A árvore de assuntos está completa (todos os ramos e todas as disciplinas)
        </label>
        <div className="acoes-form">
          <button type="button" className="botao" disabled={!serie || (!tAssuntos.trim() && !tProvas.trim())} onClick={salvar}>
            Salvar lote
          </button>
        </div>
        {msg && <p className="aviso-ok">{msg}</p>}
        <details>
          <summary>Importar vários anos de uma vez</summary>
          <p className="discreto">
            Separe cada ano com "=== 2023 ===" e, dentro dele, as duas árvores com as linhas "Matéria e Assunto" e "Concursos e Provas". Cada ano vira um lote próprio; anos nunca se misturam. As caixas de confirmação acima valem para todos.
          </p>
          <label className="campo">
            Colagem com vários anos
            <textarea rows={6} value={tVarios} onChange={(ev) => setTVarios(ev.target.value)} spellCheck={false} />
          </label>
          <div className="acoes-form">
            <button type="button" className="botao" disabled={!serie || !tVarios.trim()} onClick={salvarVarios}>
              Salvar os anos
            </button>
          </div>
          {linhasVarios.map((l) => (
            <p key={l.rotulo} className="aviso-ok">
              <b>{l.rotulo}</b>: {l.resultado}
            </p>
          ))}
        </details>
        {lotes.length > 0 && (
          <ul className="lista-simples">
            {lotes.map((l) => (
              <li key={l.id}>
                <b>{l.periodoInicio.slice(0, 4)}</b> · {ROTULO_STATUS[l.status]} · {l.totalAssuntos ?? '—'} questões · {l.grupos?.length ?? 0} grupo(s){l.rotuloCaderno ? ` · ${l.rotuloCaderno}` : ''} · versão {l.versao}
                <small className="discreto"> {l.motivo}</small>
                <button type="button" className="botao secundario" onClick={() => gravar(descartarLote(fontes, l.id))}>
                  Descartar lote
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      </>
      )}

      {parte === 'alvo' && (
      <section className="cartao formulario" id="alvo-e-fonte">
        <h2>De onde vêm as questões e quanto esforço</h2>
        <p className="discreto">O alvo (órgão, banca, cargo) já está na Visão geral e vale aqui; não é preciso preencher de novo. Abaixo ficam só as escolhas que mudam o que a coleta pede. Os ajustes finos de semelhança estão em “Avançado”.</p>
        <fieldset className="grupo-opcoes">
          <legend>De onde vêm as questões por matéria</legend>
          {FONTES.map(([v, t, d]) => (
            <label key={v} className="check-simples">
              <input type="radio" name="fonte-dpq" checked={(fontes.fonteDpq ?? 'provas') === v} onChange={() => gravar({ ...fontes, fonteDpq: v })} /> <b>{t}</b> <small className="discreto">{d}</small>
            </label>
          ))}
        </fieldset>
        <label className="campo">
          Quanto esforço de coleta você aceita
          <select value={fontes.esforco ?? 'pareado'} onChange={(ev) => gravar({ ...fontes, esforco: ev.target.value as EstadoFontes['esforco'] })}>
            <option value="basico">Básico: só uma árvore, nenhum pedido extra</option>
            <option value="pareado">Pareado recomendado: duas árvores e, se valer a pena, um complemento</option>
            <option value="aprofundado">Aprofundado: também recortes por prova</option>
          </select>
        </label>
        <details className="avancado">
          <summary>Avançado: semelhança com provas parecidas e limite de filtros</summary>
          <p className="discreto">Só mexa se souber o efeito: estes campos definem quais grupos de provas se parecem com o seu concurso. Vazio = nenhuma semelhança é inventada. Seus valores personalizados são preservados.</p>
          <div className="grade-campos">
            {(
              [
                ['orgaos', 'Órgãos (prefixos, ex.: TRT)'],
                ['cargos', 'Siglas de cargo (ex.: AJ)'],
                ['especialidades', 'Trechos da especialidade'],
                ['areas', 'Trechos da área'],
              ] as [keyof PerfilAlvo, string][]
            ).map(([k, t]) => (
              <label className="campo" key={k}>
                {t}
                <input defaultValue={perfil[k].join(', ')} onBlur={(ev) => gravar({ ...fontes, perfilAlvo: { ...perfil, [k]: lista(ev.target.value) } })} />
              </label>
            ))}
          </div>
        <label className="campo">
            Limite de filtros complementares (opcional)
          <input inputMode="numeric" defaultValue={fontes.limiteDeFiltros ?? ''} onBlur={(ev) => gravar({ ...fontes, limiteDeFiltros: ev.target.value.trim() ? Number(ev.target.value.replace(/\D/g, '')) : null })} />
        </label>
        </details>
      </section>
      )}

      {parte === 'qualidade' && (
      <>
      <section className="cartao formulario" id="suficiencia-fontes">
        <h2>Qualidade dos dados e próximo pedido</h2>
        <p>{sufic!.resumo}</p>
        <ul className="lista-simples">
          {sufic!.dimensoes.map((d) => (
            <li key={d.chave}>
              <b>{d.rotulo}</b>: {{ ok: 'adequado', parcial: 'insuficiente (parcial)', falta: 'insuficiente', 'nao-medida': 'não medido' }[d.estado]} <small className="discreto">{d.texto}</small>
              {(() => {
                const a = acaoDaDimensao(d)
                if (!a) return null
                return (
                  <div className="discreto">
                    <div>Por que importa: {a.porQueImporta} Serve a {a.serveA.join(', ')}.</div>
                    {a.acao ? (
                      <button type="button" className="botao secundario pequeno" onClick={() => ir?.(a.acao!.aba, a.acao!.ancora)}>
                        {a.acao.texto}
                      </button>
                    ) : (
                      <div>{a.semAcaoPorque}</div>
                    )}
                  </div>
                )
              })()}
            </li>
          ))}
        </ul>
        {pedido ? (
          <div className="aviso-ok" role="status">
            <h3>{pedido.titulo}</h3>
            <p>{pedido.porque}</p>
            <ol>
              {pedido.passos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
            <p>
              Copie: <b>{pedido.copiar}</b>. {pedido.beneficio}
            </p>
            <p className="discreto">Você pode estudar normalmente sem fazer isto: a estimativa provisória explicada continua valendo.</p>
            {pedido.tipo === 'materia' && pedido.loteId && pedido.alvo && (
              <>
                <label className="campo">
                  Cole aqui a árvore Concursos e Provas do complemento
                  <textarea rows={4} value={tComp} onChange={(ev) => setTComp(ev.target.value)} spellCheck={false} />
                </label>
                <label className="check-simples">
                  <input type="checkbox" checked={filtroOk} onChange={(ev) => setFiltroOk(ev.target.checked)} /> Mantive exatamente o filtro do lote e mudei só a matéria
                </label>
                <label className="check-simples">
                  <input type="checkbox" checked={completoOk} onChange={(ev) => setCompletoOk(ev.target.checked)} /> A lista traz todos os grupos (ausente = zero)
                </label>
                <div className="acoes-form">
                  <button type="button" className="botao" disabled={!tComp.trim()} onClick={registrar}>
                    Registrar complemento
                  </button>
                  <button type="button" className="botao secundario" onClick={() => gravar(decidirPedido(fontes, pedido.chave, 'adiado', hoje))}>
                    Adiar
                  </button>
                  <button type="button" className="botao secundario" onClick={() => gravar(decidirPedido(fontes, pedido.chave, 'ignorado', hoje))}>
                    Ignorar
                  </button>
                </div>
                {msgComp && <p className="aviso-ok">{msgComp}</p>}
              </>
            )}
            {(pedido.tipo === 'estrato' || pedido.tipo === 'prova') && pedido.loteId && (
              <>
                {pedido.tipo === 'estrato' && (
                  <fieldset className="grupo-opcoes">
                    <legend>Quais grupos do lote entram neste estrato</legend>
                    {(lotes.find((l) => l.id === pedido.loteId)?.grupos ?? []).map((g) => (
                      <label key={g.id} className="check-simples">
                        <input type="checkbox" checked={gruposEstrato.includes(g.rotuloOriginal)} onChange={(ev) => setGruposEstrato(ev.target.checked ? [...gruposEstrato, g.rotuloOriginal] : gruposEstrato.filter((x) => x !== g.rotuloOriginal))} /> {g.rotuloOriginal} ({g.contagem})
                      </label>
                    ))}
                    <label className="campo">
                      Nome do estrato
                      <input value={nomeRecorte} onChange={(ev) => setNomeRecorte(ev.target.value)} />
                    </label>
                  </fieldset>
                )}
                <label className="campo">
                  Cole a árvore Matéria e Assunto do recorte
                  <textarea rows={4} value={tRecorte} onChange={(ev) => setTRecorte(ev.target.value)} spellCheck={false} />
                </label>
                <label className="check-simples">
                  <input type="checkbox" checked={filtroOk} onChange={(ev) => setFiltroOk(ev.target.checked)} /> Mantive o filtro do lote e mudei só {pedido.tipo === 'estrato' ? 'os cargos/órgãos' : 'o concurso'}
                </label>
                <div className="acoes-form">
                  <button type="button" className="botao" disabled={!tRecorte.trim() || (pedido.tipo === 'estrato' && !gruposEstrato.length)} onClick={() => registrarRecorte(pedido.tipo as 'estrato' | 'prova', pedido.loteId as string, pedido.tipo === 'prova' ? pedido.alvo : undefined)}>
                    Registrar complemento
                  </button>
                  <button type="button" className="botao secundario" onClick={() => gravar(decidirPedido(fontes, pedido.chave, 'adiado', hoje))}>
                    Adiar
                  </button>
                  <button type="button" className="botao secundario" onClick={() => gravar(decidirPedido(fontes, pedido.chave, 'ignorado', hoje))}>
                    Ignorar
                  </button>
                </div>
                {msgComp && <p className="aviso-ok">{msgComp}</p>}
              </>
            )}
            {!(pedido.tipo === 'estrato' || pedido.tipo === 'prova') && !(pedido.tipo === 'materia' && pedido.loteId && pedido.alvo) && (
              <div className="acoes-form">
                <button type="button" className="botao secundario" onClick={() => gravar(decidirPedido(fontes, pedido.chave, 'adiado', hoje))}>
                  Adiar
                </button>
                <button type="button" className="botao secundario" onClick={() => gravar(decidirPedido(fontes, pedido.chave, 'ignorado', hoje))}>
                  Ignorar
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="discreto">
            {lotes.length === 0 ? (
              <>
                <p>Sem pedido de complemento porque ainda não há lote pareado: os dados ainda não foram avaliados. O primeiro passo é importar as duas árvores de um ano.</p>
                <button type="button" className="botao secundario pequeno" onClick={() => ir?.('coletar', 'lote-pareado')}>
                  Importar o primeiro lote
                </button>
              </>
            ) : (fontes.esforco ?? 'pareado') === 'basico' ? (
              <p>Sem pedido por causa do limite de esforço escolhido (Básico). Isso não significa que os dados bastem; mude o esforço em Previsão e ativação se quiser pedidos de complemento.</p>
            ) : (
              <p>Nenhum complemento é justificado pelos dados atuais dentro do esforço escolhido. Veja acima o que continua insuficiente: isso não é o mesmo que suficiência comprovada.</p>
            )}
          </div>
        )}
        {lotes.filter((l) => l.status === 'pareado').map((l) => {
          const rec = recortesDoLote(fontes, l.id)
          return rec.length ? (
            <details key={`rec-${l.id}`}>
              <summary>Recortes do lote ({l.periodoInicio.slice(0, 4)})</summary>
              <ul className="lista-simples">
                {rec.map((x) => (
                  <li key={x.rotulo}>
                    <b>{x.rotulo}</b> · {x.total} questões{x.derivado ? ' · derivado (marginal menos os estratos, só porque são disjuntos e a soma fecha)' : x.tipo === 'prova' ? ' · recorte, não prova completa' : ''}
                    <small className="discreto"> {Object.entries(x.porMateria).map(([n, q]) => `${n}: ${q}`).join(' · ')}</small>
                  </li>
                ))}
              </ul>
            </details>
          ) : null
        })}
        {lotes.filter((l) => l.status === 'pareado').map((l) => {
          const m = matrizParcial(fontes, l.id)
          return m && m.linhas.length ? (
            <details key={l.id}>
              <summary>Matriz parcial matéria × grupo ({l.periodoInicio.slice(0, 4)})</summary>
              <div className="tabela-rolavel">
                <table>
                  <thead>
                    <tr>
                      <th>Matéria</th>
                      {m.grupos.map((g) => (
                        <th key={g.id}>{g.rotuloOriginal}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {m.linhas.map((ln) => (
                      <tr key={ln.materia}>
                        <th>{ln.materia}</th>
                        {ln.celulas.map((c, i) => (
                          <td key={i}>{c.estado === 'observada' ? c.contagem : c.estado === 'zero-confirmado' ? '0 (confirmado)' : c.estado === 'derivada' ? `${c.contagem} (derivado)` : '?'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="discreto">"?" = desconhecido: o Buda não preenche o que as duas árvores não mostram.</p>
            </details>
          ) : null
        })}
      </section>

      <section className="cartao formulario" id="validacao-preditiva">
        <h2>As árvores erram mais que as provas?</h2>
        {!validacao ? (
          <p className="discreto">Ainda não calibrado: o teste cronológico precisa de pelo menos 4 provas individuais com data e matéria. Nada é afirmado antes de medir.</p>
        ) : (
          <>
            <p>
              <b>Mesma amostra</b> ({validacao.mesma.testes.length} teste(s)): {validacao.mesma.delta.texto}
            </p>
            <p className="discreto">{validacao.mesma.aviso}</p>
            {validacao.maior ? (
              <>
                <p>
                  <b>Universo maior do Tec</b>: {validacao.maior.delta.texto}
                </p>
                <p className="discreto">{validacao.maior.aviso}</p>
              </>
            ) : (
              <p className="discreto">Sem árvore elegível para testar o universo maior.</p>
            )}
            <p className="discreto">A tolerância de 5% é configurável e não é uma perda observada. Erro menor não é sinônimo de mais nota: o impacto em pontos por hora é avaliado à parte.</p>
          </>
        )}
      </section>
      </>
      )}
    </>
  )
}
