import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { ExemploVazio } from '../componentes/ExemploVazio'
import { fmtMin, NOME_FRENTE } from '../dominio/evolucao'
import type { FrenteSessao, SessaoEstudo } from '../dominio/tipos'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { IconeSomar } from '../componentes/Icones'
import { EditarSessao, ListaSessoes } from '../componentes/ListaSessoes'
import { apagarSemData, datarMinutosSemData, editarSemData, minutosSemData } from '../dominio/sessoes'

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
  const hoje = hojeDoApp()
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

  const semData = minutosSemData(estado)
  const cartaoSemData = semData.length > 0 && (
    <SemData
      itens={semData.map((x) => ({ ...x, nome: x.materiaId ? (nome.get(x.materiaId) ?? x.materiaId) : 'Caderno de erros' }))}
      inicio={estado.giro.inicio}
      numero={estado.giro.numero}
      hoje={hoje}
      datar={(data) => atualizar((e) => datarMinutosSemData(e, data))}
      salvar={(x, m) => atualizar((e) => editarSemData(e, x, m))}
      apagar={(x) => atualizar((e) => apagarSemData(e, x))}
    />
  )

  if (sessoes.length === 0) {
    return (
      <>
        {cartaoSemData}
        <section className="cartao vazio-grande">
          <h2>{cartaoSemData ? 'Nenhuma sessão com data ainda' : 'Nenhuma sessão registrada ainda'}</h2>
          <p className="discreto">
            Cada estudo que você registra (pelo botão Registrar ou pelo modo foco) aparece aqui, agrupado por dia, com tópico e comentário. Os ciclos
            anteriores continuam na aba Ciclos.
          </p>
          <ExemploVazio
            linhas={[
              { nome: 'Hoje', detalhe: 'Direito Constitucional · raiz', valor: '45 min' },
              { nome: 'Ontem', detalhe: 'Português · revisão de teoria', valor: '30 min' },
              { nome: 'Anteontem', detalhe: 'Caderno de erros', valor: '25 min' },
            ]}
          />
          <button type="button" className="botao" onClick={() => abrir()}>
            <IconeSomar /> Registrar o primeiro estudo
          </button>
        </section>
      </>
    )
  }

  return (
    <>
      {cartaoSemData}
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

type ItemSemData = { materiaId: string | null; frente: FrenteSessao; minutos: number; nome: string }

/** Minutos que estão no giro atual sem sessão (vindos da planilha ou de antes do +5 virar sessão). */
export function SemData({
  itens,
  inicio,
  numero,
  hoje,
  datar,
  salvar,
  apagar,
}: {
  itens: ItemSemData[]
  inicio: string
  numero: number
  hoje: string
  /** Sem esta função, o cartão não mostra o "Passar para o dia a dia" (só corrigir ou apagar). */
  datar?: (data: string) => void
  salvar: (x: ItemSemData, m: Pick<SessaoEstudo, 'minutos' | 'data' | 'topico' | 'obs' | 'materiaId' | 'frente'>) => void
  apagar: (x: ItemSemData) => void
}) {
  const [data, setData] = useState(hoje)
  const [editando, setEditando] = useState<string | null>(null)
  const chave = (x: ItemSemData) => `${x.materiaId}|${x.frente}`
  const total = itens.reduce((a, x) => a + x.minutos, 0)
  const valida = data >= inicio && data <= hoje
  return (
    <section className="cartao dia-sessoes" aria-label="Minutos do ciclo sem data">
      <div className="secao-titulo">
        <h2>No ciclo {numero}, sem data</h2>
        <span className="dia-total">{fmtMin(total)}</span>
      </div>
      <p className="discreto">
        Estes minutos contam no ciclo, mas não têm dia: vieram da planilha ou foram marcados no +5 da tela Ciclo antes de virarem sessão. Toque num item
        para corrigir ou apagar{datar ? ', ou escolha o dia abaixo para passar todos ao dia a dia (o ciclo não muda)' : ''}.
      </p>
      <ul className="sessoes">
        {itens.map((x) =>
          editando === chave(x) ? (
            <EditarSessao
              key={chave(x)}
              s={{ id: chave(x), data: hoje, materiaId: x.materiaId, frente: x.frente, minutos: x.minutos, topico: '', obs: '', origem: 'giro', giro: numero }}
              fechar={() => setEditando(null)}
              salvar={(m) => {
                salvar(x, m)
                setEditando(null)
              }}
              apagar={() => {
                apagar(x)
                setEditando(null)
              }}
            />
          ) : (
            <li key={chave(x)}>
              <button type="button" className="sessao" onClick={() => setEditando(chave(x))} aria-label={`Corrigir minutos sem data de ${x.nome}`}>
                <span className={`sessao-ponto ${x.frente}`} aria-hidden="true" />
                <span className="sessao-txt">
                  <b>{x.nome}</b>
                  <small>{NOME_FRENTE[x.frente]}</small>
                </span>
                <span className="sessao-min">{fmtMin(x.minutos)}</span>
                <span className="sessao-editar" aria-hidden="true">
                  Editar
                </span>
              </button>
            </li>
          ),
        )}
      </ul>
      {datar && (
      <div className="filtros-dias" style={{ alignItems: 'end' }}>
        <label className="campo">
          <span>Dia desses minutos</span>
          <input type="date" value={data} min={inicio} max={hoje} onChange={(e) => setData(e.target.value)} />
        </label>
        <button type="button" className="botao secundario" disabled={!valida} onClick={() => datar(data)}>
          Passar para o dia a dia
        </button>
      </div>
      )}
    </section>
  )
}
