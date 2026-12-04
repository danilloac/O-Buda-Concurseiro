import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { fmtMin, NOME_FRENTE } from '../dominio/evolucao'
import { editarSessao, removerSessao } from '../dominio/sessoes'
import type { FrenteSessao, SessaoEstudo } from '../dominio/tipos'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { IconeRelogio, IconeSomar } from '../componentes/Icones'

const diaPorExtenso = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number)
  const s = new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Aba "Dia a dia" do Histórico: as sessões registradas, agrupadas por dia, com filtros e correção. */
export function HistoricoDias() {
  const { estado, atualizar } = useEstado()
  const { abrir } = useRegistrarSessao()
  const [materia, setMateria] = useState('')
  const [frente, setFrente] = useState<FrenteSessao | ''>('')
  const [editando, setEditando] = useState<string | null>(null)
  const hoje = hojeISO()
  const nome = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const sessoes = estado.sessoes ?? []

  const filtradas = sessoes.filter(
    (s) => (!materia || (materia === 'erros' ? s.frente === 'erros' : s.materiaId === materia)) && (!frente || s.frente === frente),
  )
  const dias = useMemo(() => {
    const m = new Map<string, SessaoEstudo[]>()
    for (const s of filtradas) m.set(s.data, [...(m.get(s.data) ?? []), s])
    return [...m].sort((a, b) => (a[0] < b[0] ? 1 : -1))
  }, [filtradas])
  const total = filtradas.reduce((a, s) => a + s.minutos, 0)
  const doFoco = filtradas.filter((s) => s.origem === 'foco').reduce((a, s) => a + s.minutos, 0)
  const materiasUsadas = [...new Set(sessoes.map((s) => s.materiaId).filter((x): x is string => !!x))]

  if (sessoes.length === 0) {
    return (
      <section className="cartao vazio-grande">
        <h2>Nenhuma sessão registrada ainda</h2>
        <p className="discreto">
          Cada estudo que você registra (pelo botão Registrar ou pelo modo foco) aparece aqui, agrupado por dia, com tópico e comentário. Os giros
          anteriores continuam na aba Giros.
        </p>
        <button type="button" className="botao" onClick={() => abrir()}>
          <IconeSomar /> Registrar estudo
        </button>
      </section>
    )
  }

  return (
    <>
      <div className="filtros-dias">
        <label className="campo">
          <span>Matéria</span>
          <select value={materia} onChange={(e) => setMateria(e.target.value)}>
            <option value="">Todas</option>
            <option value="erros">Caderno de erros</option>
            {materiasUsadas.map((id) => (
              <option key={id} value={id}>
                {nome.get(id) ?? id}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Frente</span>
          <select value={frente} onChange={(e) => setFrente(e.target.value as FrenteSessao | '')}>
            <option value="">Todas</option>
            {(Object.keys(NOME_FRENTE) as FrenteSessao[]).map((f) => (
              <option key={f} value={f}>
                {NOME_FRENTE[f]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section className="kpis quatro" aria-label="Resumo das sessões filtradas">
        <div className="kpi">
          <span className="kpi-rotulo">Tempo</span>
          <b>{fmtMin(total)}</b>
          <span className="discreto">{filtradas.length} sessões</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Dias</span>
          <b>{dias.length}</b>
          <span className="discreto">com sessão</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Média por dia</span>
          <b>{dias.length ? fmtMin(total / dias.length) : '—'}</b>
          <span className="discreto">nos dias com sessão</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">No modo foco</span>
          <b>{total ? `${Math.round((doFoco / total) * 100)}%` : '—'}</b>
          <span className="discreto">{fmtMin(doFoco)} cronometrados</span>
        </div>
      </section>

      {dias.length === 0 && <p className="vazio">Nada com esse filtro.</p>}
      {dias.map(([data, lista]) => (
        <section key={data} className="cartao dia-sessoes">
          <div className="secao-titulo">
            <h2>{data === hoje ? 'Hoje' : diaPorExtenso(data)}</h2>
            <span className="dia-total">{fmtMin(lista.reduce((a, s) => a + s.minutos, 0))}</span>
          </div>
          <ul className="sessoes">
            {lista.map((s) =>
              editando === s.id ? (
                <EditarSessao
                  key={s.id}
                  s={s}
                  titulo={s.materiaId ? (nome.get(s.materiaId) ?? s.materiaId) : 'Caderno de erros'}
                  fechar={() => setEditando(null)}
                  salvar={(m) => {
                    atualizar((e) => editarSessao(e, s.id, m))
                    setEditando(null)
                  }}
                  apagar={() => {
                    atualizar((e) => removerSessao(e, s.id))
                    setEditando(null)
                  }}
                />
              ) : (
                <li key={s.id}>
                  <button type="button" className="sessao" onClick={() => setEditando(s.id)} aria-label={`Corrigir sessão de ${s.materiaId ? nome.get(s.materiaId) : 'caderno de erros'}`}>
                    <span className={`sessao-ponto ${s.frente}`} aria-hidden="true" />
                    <span className="sessao-txt">
                      <b>{s.materiaId ? (nome.get(s.materiaId) ?? s.materiaId) : 'Caderno de erros'}</b>
                      <small>
                        {NOME_FRENTE[s.frente]}
                        {s.topico ? ` · ${s.topico}` : ''}
                      </small>
                      {s.obs && <small className="sessao-obs">“{s.obs}”</small>}
                    </span>
                    {s.origem === 'foco' && (
                      <span className="sessao-foco" title="Cronometrado no modo foco">
                        <IconeRelogio />
                      </span>
                    )}
                    <span className="sessao-min">{fmtMin(s.minutos)}</span>
                    {s.giro === 0 && <span className="chip">fora do giro</span>}
                  </button>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </>
  )
}

function EditarSessao({
  s,
  titulo,
  fechar,
  salvar,
  apagar,
}: {
  s: SessaoEstudo
  titulo: string
  fechar: () => void
  salvar: (m: { minutos: number; data: string; topico: string; obs: string }) => void
  apagar: () => void
}) {
  const [minutos, setMinutos] = useState(s.minutos)
  const [data, setData] = useState(s.data)
  const [topico, setTopico] = useState(s.topico)
  const [obs, setObs] = useState(s.obs)
  const [confirmar, setConfirmar] = useState(false)
  return (
    <li className="sessao-edicao">
      <strong>{titulo}</strong>
      <div className="linha-campos">
        <div className="campo">
          <span>Minutos</span>
          <div className="passo">
            <button type="button" aria-label="Menos 5 minutos" onClick={() => setMinutos((m) => Math.max(0, m - 5))}>
              −
            </button>
            <output>{minutos}</output>
            <button type="button" aria-label="Mais 5 minutos" onClick={() => setMinutos((m) => m + 5)}>
              +
            </button>
          </div>
        </div>
        <label className="campo">
          <span>Data</span>
          <input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} />
        </label>
      </div>
      {s.frente !== 'erros' && (
        <label className="campo">
          <span>Tópico</span>
          <input value={topico} onChange={(e) => setTopico(e.target.value)} />
        </label>
      )}
      <label className="campo">
        <span>Comentário</span>
        <textarea rows={2} value={obs} maxLength={500} onChange={(e) => setObs(e.target.value)} />
      </label>
      <p className="discreto" style={{ margin: 0 }}>
        Mudar os minutos ou a data acerta o giro atual sozinho.
      </p>
      <div className="sessao-acoes">
        {confirmar ? (
          <>
            <span>Apagar esta sessão?</span>
            <button type="button" className="botao secundario pequeno" onClick={() => setConfirmar(false)}>
              Não
            </button>
            <button type="button" className="botao perigo pequeno" onClick={apagar}>
              Apagar
            </button>
          </>
        ) : (
          <>
            <button type="button" className="link-discreto perigo-link" onClick={() => setConfirmar(true)}>
              Apagar
            </button>
            <span style={{ flex: 1 }} />
            <button type="button" className="botao secundario pequeno" onClick={fechar}>
              Cancelar
            </button>
            <button type="button" className="botao pequeno" disabled={!data} onClick={() => salvar({ minutos, data, topico, obs })}>
              Salvar
            </button>
          </>
        )}
      </div>
    </li>
  )
}
