import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { backtestUniversos, dadosDoEstado } from '../dominio/fontes/backtestUniversos'
import { fontesVazias } from '../dominio/fontes/serie'
import { CATEGORIAS_SIMILARIDADE, configPadrao, desfazerUniversos, previsaoDosUniversos, questoesEsperadas, type CategoriaSimilaridade, type ConfigUniversos, type ModeloPrevisao } from '../dominio/fontes/universos'
import { aplicarAtivacao } from '../dominio/fontes/candidato'
import { PreviaDoCandidato } from './PreviaDoCandidato'
import { estruturaDaProva } from '../dominio/notaSimulada'

const pct = (v: number | null) => (v === null ? '—' : `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`)
const pp = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')} pp`)
const NOMES: Record<ModeloPrevisao, string> = { A: 'A. Histórico do seu alvo', B: 'B. Banca recente', C: 'C. Híbrido (experimental)' }

/**
 * Três fontes independentes: composição da prova (U1), perfil histórico de assuntos (U2) e tendência da banca (U3), com os modelos A, B e C.
 * Desligado por padrão: nada muda no seu plano até você confirmar. A tendência da banca nunca muda quantas questões a matéria tem.
 */
export function UniversosEstatisticos() {
  const { estado, atualizar, lerEstado } = useEstado()
  const hoje = hojeDoApp()
  const fontes = estado.fontes ?? fontesVazias()
  const salvo = fontes.universos
  const [cfg, setCfg] = useState<ConfigUniversos>(() => salvo ?? configPadrao(hoje))
  const [confirmando, setConfirmando] = useState(false)
  const [msg, setMsg] = useState('')
  const rascunho = { ...estado, fontes: { ...fontes, universos: { ...cfg, ativo: true } } }
  const pv = useMemo(() => previsaoDosUniversos(rascunho, hoje), [estado, cfg, hoje]) // eslint-disable-line react-hooks/exhaustive-deps
  const estrutura = useMemo(() => estruturaDaProva(estado, hoje), [estado, hoje])
  const bt = useMemo(() => backtestUniversos(dadosDoEstado(rascunho, cfg, hoje)), [estado, cfg, hoje]) // eslint-disable-line react-hooks/exhaustive-deps
  const alternar = (k: 'u2SerieIds' | 'u3SerieIds', id: string) => setCfg((c) => ({ ...c, [k]: c[k].includes(id) ? c[k].filter((x) => x !== id) : [...c[k], id] }))
  const gravar = (ativo: boolean) => {
    const r = aplicarAtivacao(lerEstado(), cfg, ativo, hoje)
    setConfirmando(false)
    if (!r.ok) { setMsg(r.erro); return } // nada é gravado: o cálculo anterior continua valendo
    atualizar((e) => ({ ...e, fontes: r.fontes }))
    setMsg(ativo ? 'Novo cálculo ligado. As notas e os rankings de antes podem não ser comparáveis com os de agora.' : 'Novo cálculo desligado: volta o modo anterior. Nenhuma fonte foi apagada.')
  }
  const linhas = useMemo(() => {
    if (!pv) return []
    return [...pv.porItem.values()]
      .map((v) => {
        const it = estado.editalItens.find((i) => i.n === v.n)
        const q = estrutura.materias.get(v.materiaId)?.questoes ?? null
        return { v, nome: it?.item ?? String(v.n), q, esperado: q === null ? null : questoesEsperadas(q, v.taxa), dif: v.A !== null && v.C !== null ? v.C - v.A : 0 }
      })
      .filter((l) => l.v.A !== null || l.v.B !== null || l.v.C !== null)
      .sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif))
      .slice(0, 15)
  }, [pv, estado.editalItens, estrutura])
  const series = fontes.series
  const temEvidencia = !!pv && [...pv.porItem.values()].some((v) => v.estado === 'medida')

  return (
    <section className="cartao formulario universos" aria-labelledby="universos-titulo">
      <h3 id="universos-titulo">Três fontes, três perguntas</h3>
      <p className="discreto">Cada pergunta usa a fonte certa. A tendência da banca ajusta os assuntos dentro da matéria; ela nunca muda quantas questões a matéria tem. Nada muda no seu plano até você ligar o novo cálculo.</p>

      <div className="grade-cartoes">
        <article className="cartao interno"><h4>Composição da prova</h4><p className="discreto">Quantas questões por matéria. Vem do edital e das provas ou árvores já configuradas em “De onde vêm as questões por matéria”. Não depende das escolhas abaixo.</p></article>
        <article className="cartao interno">
          <h4>Perfil histórico de assuntos</h4>
          <p className="discreto">Quais assuntos o seu concurso cobra dentro de cada matéria. Escolha as séries do órgão do seu concurso (e similares).</p>
          {series.length === 0 && <p className="discreto">Nenhuma série ainda.</p>}
          {series.map((s) => (<label key={s.id} className="linha-check"><input type="checkbox" checked={cfg.u2SerieIds.includes(s.id)} onChange={() => alternar('u2SerieIds', s.id)} /> {s.rotulo}</label>))}
          {pv?.elegibilidade.u2.motivos.map((m, i) => <p key={i} className="aviso">{m.motivo}</p>)}
        </article>
        <article className="cartao interno">
          <h4>Tendência da banca</h4>
          <p className="discreto">Para onde a banca do seu concurso está indo, em outros órgãos e cargos parecidos. Só a banca do seu concurso entra.</p>
          {series.map((s) => (<label key={s.id} className="linha-check"><input type="checkbox" checked={cfg.u3SerieIds.includes(s.id)} onChange={() => alternar('u3SerieIds', s.id)} /> {s.rotulo}</label>))}
          {pv?.elegibilidade.u3.motivos.map((m, i) => <p key={i} className="aviso">{m.motivo}</p>)}
        </article>
        <article className="cartao interno">
          <h4>Previsão combinada</h4>
          <p className="discreto">Escolha o modelo. O C é experimental: ainda não há evidência de que seja melhor.</p>
          <div role="radiogroup" aria-label="Modelo">
            {(['A', 'B', 'C'] as const).map((m) => (<label key={m} className="linha-check"><input type="radio" name="modelo-previsao" checked={cfg.modelo === m} onChange={() => setCfg({ ...cfg, modelo: m })} /> {NOMES[m]}</label>))}
          </div>
        </article>
      </div>

      <details className="avancado">
        <summary>Avançado: semelhança, força e amostra mínima (valores padrão já aplicados)</summary>
      <div className="grade-campos">
        <label>Semelhança das fontes de tendência com o seu concurso
          <select value={cfg.similaridade} onChange={(e) => setCfg({ ...cfg, similaridade: e.target.value as CategoriaSimilaridade })}>
            {CATEGORIAS_SIMILARIDADE.map((c) => <option key={c.id} value={c.id}>{c.rotulo} ({c.peso.toLocaleString('pt-BR')})</option>)}
          </select>
        </label>
        <label>Força máxima da tendência (0 a 1)<input type="number" min={0} max={1} step={0.05} value={cfg.alfaMax} onChange={(e) => setCfg({ ...cfg, alfaMax: Math.min(1, Math.max(0, Number(e.target.value) || 0)) })} /></label>
        <label>Questões mínimas por matéria e janela<input type="number" min={5} value={cfg.amostraMinima} onChange={(e) => setCfg({ ...cfg, amostraMinima: Math.max(5, Number(e.target.value) || 30) })} /></label>
      </div>
      <p className="discreto">Pesos e limites iniciais não foram validados com dados reais. A força aplicada em cada matéria = força máxima × semelhança × suficiência da amostra.</p>

      </details>

      {pv && pv.pendencias.length > 0 && (<details open><summary>{pv.pendencias.length} pendência(s)</summary><ul>{pv.pendencias.map((p, i) => <li key={i}>{p}</li>)}</ul></details>)}

      <h4>Comparação dos modelos</h4>
      {linhas.length === 0 ? <p className="discreto">Escolha as séries acima para ver os modelos lado a lado.</p> : (
        <div className="tabela-rolavel">
          <table>
            <thead><tr><th>Assunto</th><th>A</th><th>B</th><th>C</th><th>Mudança da banca</th><th>Usado</th><th>Questões esperadas</th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.v.n}>
                  <td>{l.nome}</td><td>{pct(l.v.A)}</td><td>{pct(l.v.B)}</td><td>{pct(l.v.C)}</td><td>{pp(l.v.deltaB)}</td>
                  <td>{l.v.usado ?? '—'}{l.v.fallback ? ' (alternativa)' : ''}{l.v.estado === 'provisoria' ? ' · provisória' : ''}</td>
                  <td>{l.esperado === null ? '—' : l.esperado.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pv && [...pv.porMateria.values()].some((m) => m.alfa > 0) && <p className="discreto">Força aplicada: {[...pv.porMateria.entries()].filter(([, m]) => m.alfa > 0).map(([id, m]) => `${estado.materias.find((x) => x.id === id)?.nome ?? id} ${m.alfa.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`).join('; ')}.</p>}

      <h4>Teste no passado (backtest)</h4>
      <p className="discreto">{bt.casos.length === 0 ? 'Sem dados suficientes: o teste usa cada ano só com o que existia antes dele. Inconclusivo / pendente de dados reais.' : bt.texto}</p>
      {bt.casos.length > 0 && <p className="discreto">Casos: {bt.casos.length}. Erro médio em assuntos (pontos percentuais), só onde há estimativa — A: {bt.porModelo.A.maePP?.toFixed(1) ?? '—'} ({bt.porModelo.A.semEstimativa} sem estimativa), B: {bt.porModelo.B.maePP?.toFixed(1) ?? '—'} ({bt.porModelo.B.semEstimativa}), C: {bt.porModelo.C.maePP?.toFixed(1) ?? '—'} ({bt.porModelo.C.semEstimativa}). Não é garantia de desempenho futuro.</p>}

      <PreviaDoCandidato estado={estado} cfg={cfg} hoje={hoje} temEvidencia={temEvidencia} bloqueios={[]} confirmando={confirmando} onConfirmar={() => setConfirmando(true)} onCancelar={() => setConfirmando(false)} onAplicar={() => gravar(true)} />
      <div className="linha-acoes">
        {salvo?.ativo && !confirmando && <button className="botao secundario" onClick={() => gravar(false)}>Desligar (voltar ao modo anterior)</button>}
        {salvo?.anterior && !confirmando && <button className="botao secundario" onClick={() => { atualizar((e) => ({ ...e, fontes: desfazerUniversos(e.fontes ?? fontesVazias()) })); setCfg(configPadrao(hoje)); setMsg('Última mudança desfeita.') }}>Desfazer a última mudança</button>}
      </div>
      {!temEvidencia && <p className="aviso">Para ligar, escolha ao menos uma série do perfil histórico com árvores ligadas ao seu edital. Sem isso nada é calculado e a incidência que você tem hoje continua valendo.</p>}
      {msg && <p className={/^(Não consegui|Nenhuma)/.test(msg) ? 'erro' : 'aviso-ok'} role="status" aria-live="polite">{msg}</p>}
    </section>
  )
}
