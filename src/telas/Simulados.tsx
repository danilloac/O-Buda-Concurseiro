import { useMemo, useRef, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { PrevistoXReal } from '../componentes/PrevistoXReal'
import { ResultadoOficial } from '../componentes/ResultadoOficial'
import { dataCurta } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { apagarSimulado, materiasNosSimulados, salvarSimulado, totaisSimulado } from '../dominio/agendadas'
import { faixaAcerto, fmtPct } from '../dominio/log'
import type { LinhaSimulado, Simulado } from '../dominio/tipos'
import { GraficoLinha, type Ponto } from '../componentes/Graficos'
import { IntroTela } from '../componentes/Ajuda'
import { ExemploVazio } from '../componentes/ExemploVazio'
import { IconeSomar } from '../componentes/Icones'
import { useAoAbrir } from '../componentes/useAoAbrir'

const pct0 = (v: number) => `${Math.round(v * 100)}%`
const fmtTempo = (m: number) => (m ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : '—')

export function Simulados() {
  const { estado, atualizar } = useEstado()
  const [editando, setEditando] = useState<Simulado | 'novo' | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [apagar, setApagar] = useState<string | null>(null)
  const meta = estado.parametros.metaAcerto
  const nome = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const lista = [...(estado.simulados ?? [])].sort((a, b) => (a.data < b.data ? -1 : 1))
  const comTotais = lista.map((s) => ({ s, t: totaisSimulado(s) }))
  const ultimo = comTotais.at(-1)
  const melhor = comTotais.reduce<number | null>((m, x) => (x.t.pct === null ? m : Math.max(m ?? 0, x.t.pct)), null)
  const fracas = materiasNosSimulados(estado)
  const pontos: Ponto[] = comTotais.map(({ s, t }) => ({
    rotulo: `${s.data.slice(8, 10)}/${s.data.slice(5, 7)}`,
    valor: t.pct,
    dica: (
      <>
        <b>{s.nome || 'Simulado'}</b>
        <br />
        {fmtPct(t.pct)} de acerto · {t.pontos} de {t.pontosMax} pontos
      </>
    ),
  }))

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Provas completas, com tempo</div>
          <h1>Simulados</h1>
        </div>
        <button type="button" className="botao" onClick={() => setEditando('novo')}>
          <IconeSomar /> Novo simulado
        </button>
      </header>
      <ResultadoOficial />
      <IntroTela id="simulados" titulo="Como você vai na prova inteira">
        <p>Registre cada simulado com as questões e acertos por matéria. O app soma os pontos com o peso de cada bloco e mostra a evolução e onde você perde mais pontos.</p>
      </IntroTela>

      {lista.length === 0 ? (
        <section className="cartao vazio-grande">
          <h2>Nenhum simulado ainda</h2>
          <p className="discreto">Fez uma prova anterior ou um simulado do Tec? Lance aqui as questões e acertos de cada matéria para acompanhar a evolução.</p>
          <ExemploVazio
            linhas={[
              { nome: 'Simulado 3', detalhe: '18/10 · 86 de 110 questões', valor: '78%', barra: 0.78 },
              { nome: 'Simulado 2', detalhe: '04/10 · 80 de 110 questões', valor: '73%', barra: 0.73 },
              { nome: 'Simulado 1', detalhe: '20/09 · 71 de 110 questões', valor: '65%', barra: 0.65 },
            ]}
          />
          <button type="button" className="botao" onClick={() => setEditando('novo')}>
            <IconeSomar /> Lançar o primeiro simulado
          </button>
        </section>
      ) : (
        <>
          <section className="kpis quatro" aria-label="Resumo dos simulados">
            <div className="kpi">
              <span className="kpi-rotulo">Simulados</span>
              <b>{lista.length}</b>
              <span className="discreto">último em {dataCurta(ultimo!.s.data).replace(/ \d{4}$/, '')}</span>
            </div>
            <div className="kpi">
              <span className="kpi-rotulo">Último</span>
              <b>{fmtPct(ultimo!.t.pct)}</b>
              <span className="discreto">
                {ultimo!.t.pontos} de {ultimo!.t.pontosMax} pontos
              </span>
            </div>
            <div className="kpi">
              <span className="kpi-rotulo">Melhor</span>
              <b>{fmtPct(melhor)}</b>
              <span className="discreto">meta {pct0(meta)}</span>
            </div>
            <div className="kpi">
              <span className="kpi-rotulo">Mais fraca</span>
              <b className="kpi-texto">{fracas[0] ? (nome.get(fracas[0].materiaId) ?? fracas[0].materiaId) : '—'}</b>
              <span className="discreto">{fracas[0] ? `${fmtPct(fracas[0].pct)} nos simulados` : ''}</span>
            </div>
          </section>

          <div className="grade graficos">
            <section className="cartao">
              <div className="secao-titulo">
                <h2>Evolução</h2>
                <span className="discreto">acerto por simulado</span>
              </div>
              <GraficoLinha pontos={pontos} formato={pct0} rotuloEixo="Acerto em cada simulado" referencia={{ valor: meta, rotulo: `meta ${pct0(meta)}` }} />
            </section>
            <section className="cartao">
              <div className="secao-titulo">
                <h2>Por matéria</h2>
                <span className="discreto">soma de todos, da mais fraca</span>
              </div>
              <ul className="barras-materia">
                {fracas.map((f) => (
                  <li key={f.materiaId}>
                    <span className="bm-nome">{nome.get(f.materiaId) ?? f.materiaId}</span>
                    <span className="bm-trilho" aria-hidden="true">
                      <span className="bm-barra" style={{ width: `${f.pct * 100}%` }} />
                      <span className="bm-meta" style={{ left: `${meta * 100}%` }} />
                    </span>
                    <span className="bm-valor">
                      <span className={`pct ${faixaAcerto(f.pct, meta)}`}>{fmtPct(f.pct)}</span>
                      <span className="discreto"> · {f.questoes}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {comTotais.length > 0 && <PrevistoXReal simulado={comTotais[comTotais.length - 1].s} />}

          <section className="cartao" style={{ marginTop: 14 }}>
            <div className="secao-titulo">
              <h2>Todos os simulados</h2>
            </div>
            <ul className="simulados">
              {[...comTotais].reverse().map(({ s, t }) => (
                <li key={s.id} className="simulado">
                  <button type="button" className="sim-cabeca" aria-expanded={aberto === s.id} onClick={() => setAberto(aberto === s.id ? null : s.id)}>
                    <span className="sim-txt">
                      <b>{s.nome || 'Simulado'}</b>
                      <small>
                        {dataCurta(s.data)}
                        {s.banca ? ` · ${s.banca}` : ''} · {t.questoes} questões · {fmtTempo(s.tempoMin)}
                      </small>
                    </span>
                    <span className="sim-num">
                      <span className={`pct ${t.pct === null ? '' : faixaAcerto(t.pct, meta)}`}>{fmtPct(t.pct)}</span>
                      <small>
                        {t.pontos}/{t.pontosMax} pts
                      </small>
                    </span>
                  </button>
                  {aberto === s.id && (
                    <div className="sim-corpo">
                      <div className="tabela-rolagem">
                        <table className="tabela">
                          <thead>
                            <tr>
                              <th scope="col">Matéria</th>
                              <th scope="col" className="num">Peso</th>
                              <th scope="col" className="num">Questões</th>
                              <th scope="col" className="num">Certas</th>
                              <th scope="col" className="num">Erradas</th>
                              <th scope="col" className="num">Pontos</th>
                              <th scope="col" className="num">%</th>
                            </tr>
                          </thead>
                          <tbody>
                            {s.linhas.map((l) => (
                              <tr key={l.materiaId}>
                                <th scope="row">{nome.get(l.materiaId) ?? l.materiaId}</th>
                                <td className="num">{l.peso}</td>
                                <td className="num">{l.questoes}</td>
                                <td className="num">{l.certas}</td>
                                <td className="num">{l.questoes - l.certas}</td>
                                <td className="num">{l.certas * l.peso}</td>
                                <td className="num">
                                  <span className={`pct ${faixaAcerto(l.questoes ? l.certas / l.questoes : 0, meta)}`}>{fmtPct(l.questoes ? l.certas / l.questoes : null)}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="sessao-acoes">
                        {apagar === s.id ? (
                          <>
                            <span>Apagar este simulado?</span>
                            <button type="button" className="botao secundario pequeno" onClick={() => setApagar(null)}>
                              Não
                            </button>
                            <button type="button" className="botao perigo pequeno" onClick={() => atualizar((e) => apagarSimulado(e, s.id))}>
                              Apagar
                            </button>
                          </>
                        ) : (
                          <>
                            <button type="button" className="link-discreto perigo-link" onClick={() => setApagar(s.id)}>
                              Apagar
                            </button>
                            <span style={{ flex: 1 }} />
                            <button type="button" className="botao secundario pequeno" onClick={() => setEditando(s)}>
                              Editar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {editando && (
        <FormSimulado
          inicial={editando === 'novo' ? null : editando}
          fechar={() => setEditando(null)}
          salvar={(s) => {
            atualizar((e) => salvarSimulado(e, s))
            setEditando(null)
          }}
        />
      )}
    </>
  )
}

function FormSimulado({ inicial, fechar, salvar }: { inicial: Simulado | null; fechar: () => void; salvar: (s: Omit<Simulado, 'id'> & { id?: string }) => void }) {
  const { estado } = useEstado()
  const caixa = useRef<HTMLDivElement>(null)
  const [data, setData] = useState(inicial?.data ?? hojeDoApp())
  const [nomeSim, setNome] = useState(inicial?.nome ?? '')
  const [banca, setBanca] = useState(inicial?.banca ?? (estado.provas[0]?.banca || ''))
  const [tempo, setTempo] = useState(String(inicial?.tempoMin ?? ''))
  const [linhas, setLinhas] = useState<LinhaSimulado[]>(
    () =>
      inicial?.linhas ??
      estado.materias.filter((m) => m.entraNoGiro).map((m) => ({ materiaId: m.id, peso: m.pesoBloco || 1, questoes: m.questoesProva ?? 0, certas: 0 })),
  )
  const [erro, setErro] = useState<string | null>(null)
  const nome = new Map(estado.materias.map((m) => [m.id, m.nome]))
  const fora = estado.materias.filter((m) => !linhas.some((l) => l.materiaId === m.id))
  const t = totaisSimulado({ linhas })

  useAoAbrir(caixa, fechar)

  const muda = (i: number, campo: keyof LinhaSimulado, v: string) =>
    setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: Math.max(0, Number(v) || 0) } : l)))

  return (
    <div className="folha-fundo centro" onClick={fechar}>
      <div className="folha folha-larga" role="dialog" aria-modal="true" aria-labelledby="sim-titulo" tabIndex={-1} ref={caixa} onClick={(e) => e.stopPropagation()}>
        <div className="folha-cabeca">
          <h2 id="sim-titulo">{inicial ? 'Editar simulado' : 'Novo simulado'}</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>
        <div className="grade-campos sim-campos">
          <label className="campo">
            <span>Nome</span>
            <input value={nomeSim} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: TRT 4 2022 (FCC)" />
          </label>
          <label className="campo">
            <span>Data</span>
            <input type="date" value={data} max={hojeDoApp()} onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="campo">
            <span>Banca</span>
            <input value={banca} onChange={(e) => setBanca(e.target.value)} />
          </label>
          <label className="campo">
            <span>Tempo (min)</span>
            <input type="number" inputMode="numeric" min={0} value={tempo} onChange={(e) => setTempo(e.target.value)} placeholder="240" />
          </label>
        </div>
        <div className="tabela-rolagem longa">
          <table className="tabela sim-tabela">
            <thead>
              <tr>
                <th scope="col">Matéria</th>
                <th scope="col" className="num">Peso</th>
                <th scope="col" className="num">Questões</th>
                <th scope="col" className="num">Certas</th>
                <th scope="col" className="num">%</th>
                <th scope="col">
                  <span className="sr-only">Tirar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, i) => (
                <tr key={l.materiaId}>
                  <th scope="row">{nome.get(l.materiaId) ?? l.materiaId}</th>
                  <td className="num">
                    <input aria-label={`Peso de ${nome.get(l.materiaId)}`} type="number" min={0} step={0.5} value={l.peso} onChange={(e) => muda(i, 'peso', e.target.value)} />
                  </td>
                  <td className="num">
                    <input aria-label={`Questões de ${nome.get(l.materiaId)}`} type="number" inputMode="numeric" min={0} value={l.questoes || ''} onChange={(e) => muda(i, 'questoes', e.target.value)} />
                  </td>
                  <td className="num">
                    <input aria-label={`Certas de ${nome.get(l.materiaId)}`} type="number" inputMode="numeric" min={0} value={l.certas || ''} onChange={(e) => muda(i, 'certas', e.target.value)} />
                  </td>
                  <td className="num">{l.questoes ? fmtPct(Math.min(1, l.certas / l.questoes)) : '—'}</td>
                  <td>
                    <button type="button" className="fechar mini" aria-label={`Tirar ${nome.get(l.materiaId)}`} onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td />
                <td className="num">{t.questoes}</td>
                <td className="num">{t.certas}</td>
                <td className="num">{fmtPct(t.pct)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {fora.length > 0 && (
          <label className="campo">
            <span>Incluir matéria</span>
            <select value="" onChange={(e) => e.target.value && setLinhas((ls) => [...ls, { materiaId: e.target.value, peso: 1, questoes: 0, certas: 0 }])}>
              <option value="">Escolha…</option>
              {fora.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="discreto" style={{ margin: 0 }}>
          {t.pontos} de {t.pontosMax} pontos ({fmtPct(t.pctPontos)}). Matérias com 0 questões não entram.
        </p>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button
          type="button"
          className="botao largo grande-botao"
          onClick={() => {
            if (!data) return setErro('Escolha a data.')
            if (t.questoes === 0) return setErro('Coloque as questões de pelo menos uma matéria.')
            if (linhas.some((l) => l.certas > l.questoes)) return setErro('Certas não pode passar das questões.')
            salvar({ id: inicial?.id, data, nome: nomeSim.trim(), banca: banca.trim(), tempoMin: Number(tempo) || 0, linhas })
          }}
        >
          Salvar simulado
        </button>
      </div>
    </div>
  )
}
