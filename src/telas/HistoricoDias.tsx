import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { fmtMin, NOME_FRENTE } from '../dominio/evolucao'
import type { FrenteSessao, SessaoEstudo } from '../dominio/tipos'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { IconeSomar } from '../componentes/Icones'
import { ListaSessoes } from '../componentes/ListaSessoes'

const diaPorExtenso = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number)
  const s = new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Aba "Dia a dia" do Histórico: as sessões registradas, agrupadas por dia, com filtros e correção. */
export function HistoricoDias() {
  const { estado } = useEstado()
  const { abrir } = useRegistrarSessao()
  const [materia, setMateria] = useState('')
  const [frente, setFrente] = useState<FrenteSessao | ''>('')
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
          <ListaSessoes sessoes={lista} />
        </section>
      ))}
    </>
  )
}
