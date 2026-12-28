import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { CAUSAS, confirmarSugestaoDeCausa, infoDaCausa, marcarCausa, removerCausa, resumoDasCausas, sugestoesDeCausa } from '../dominio/causasErros'
import { somarDias } from '../dominio/evolucao'
import { fmtPct } from '../dominio/log'
import type { CausaErro } from '../dominio/tipos'

/** Botões para escolher a causa dos erros. Opcional: tocar de novo tira a escolha. */
export function SeletorCausa({ valor, escolher, rotulo }: { valor: CausaErro | ''; escolher: (c: CausaErro | '') => void; rotulo: string }) {
  return (
    <div className="campo">
      <span id="rotulo-causa">{rotulo}</span>
      <div className="atalhos" role="group" aria-labelledby="rotulo-causa">
        {CAUSAS.map((c) => (
          <button key={c.id} type="button" className={valor === c.id ? 'ativo' : ''} aria-pressed={valor === c.id} title={c.nome} onClick={() => escolher(valor === c.id ? '' : c.id)}>
            {c.curto}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Padrões das causas dos erros, a intervenção de cada uma e o marcador de causa para erros que já estão no Log. */
export function CartaoCausas() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeISO()
  const [periodo, setPeriodo] = useState<'tudo' | '30' | '90'>('tudo')
  const [banca, setBanca] = useState('')
  const bancas = useMemo(() => [...new Set(estado.log.map((l) => (l.banca ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [estado.log])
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
                <span className="cl-nome">{infoDaCausa(l.causa).nome}</span>
                <span className="ep-trilho" aria-hidden="true">
                  <span className="ep-barra neutro" style={{ width: `${l.parte * 100}%` }} />
                </span>
                <span className="ep-valor">
                  {l.qtd} · {fmtPct(l.parte)}
                </span>
              </li>
            ))}
          </ul>
          {resumo.predominante ? (
            <p>
              <b>Predominante: {infoDaCausa(resumo.predominante).nome}.</b> {infoDaCausa(resumo.predominante).intervencao}
              {resumo.provisorio && <span className="discreto"> Padrão provisório: só {resumo.marcados} erros com causa.</span>}
            </p>
          ) : (
            <p className="discreto">Ainda sem causa predominante: marque mais erros para o padrão aparecer.</p>
          )}
        </>
      )}
      <p className="discreto legenda-meta">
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
                  <b>{infoDaCausa(s.causa).nome}</b> ({s.confianca === 'media' ? 'confiança média' : 'confiança baixa'}) · {nomeMateria(s.materiaId)} · {s.topico} · {s.erros} {s.erros === 1 ? 'erro' : 'erros'}
                  <br />
                  <small className="discreto">{s.evidencia}</small>
                </span>
                <button type="button" className="botao secundario pequeno" onClick={() => atualizar((e) => confirmarSugestaoDeCausa(e, s, hoje))}>
                  Confirmar
                </button>
              </li>
            ))}
          </ul>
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
                  {c.qtd} × {infoDaCausa(c.causa).curto.toLowerCase()} · {nomes.get(c.materiaId) ?? c.materiaId}
                  {c.topico ? ` · ${c.topico}` : ''}
                </span>
                <button type="button" className="botao secundario pequeno" onClick={() => atualizar((e) => removerCausa(e, c.id))}>
                  Desfazer
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  )
}
