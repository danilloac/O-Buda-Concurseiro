import { ItemEquivalente } from '../componentes/TopicoTec'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataCurta, diasEntre } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { eficaciaDaRevisao, revisoesDoDia, ROTULO_TIPO_REVISAO, tipoDaRevisao } from '../dominio/revisaoAdaptativa'
import { apagarAgendada, gruposAgendadas, marcarAgendada, type GruposAgendadas } from '../dominio/agendadas'
import type { RevisaoAgendada } from '../dominio/tipos'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { IconeCheck, IconePlay, IconeSomar } from '../componentes/Icones'

type Aba = keyof GruposAgendadas
const ABAS: { id: Aba; nome: string }[] = [
  { id: 'hoje', nome: 'Hoje' },
  { id: 'atrasadas', nome: 'Atrasadas' },
  { id: 'proximas', nome: 'Próximas' },
  { id: 'feitas', nome: 'Feitas' },
  { id: 'ignoradas', nome: 'Ignoradas' },
]

const curta = (iso: string) => dataCurta(iso).replace(/ \d{4}$/, '')

export function quando(r: RevisaoAgendada, hoje: string): string {
  const d = diasEntre(hoje, r.data)
  if (d === 0) return 'hoje'
  if (d === 1) return 'amanhã'
  if (d === -1) return 'ontem'
  return d < 0 ? `há ${-d} dias` : `em ${d} dias`
}

/** Uma revisão agendada, com Iniciar (modo foco), Feita e Ignorar. */
export function LinhaAgendada({ r, compacta = false }: { r: RevisaoAgendada; compacta?: boolean }) {
  const { estado, atualizar } = useEstado()
  const { iniciar } = useRegistrarSessao()
  const hoje = hojeDoApp()
  const nome = estado.materias.find((m) => m.id === r.materiaId)?.nome ?? r.materiaId
  const pendente = r.status === 'pendente'
  return (
    <li className={`agendada${r.data < hoje && pendente ? ' atrasada' : ''}`}>
      <span className="ag-txt">
        <b>{r.topico || nome}</b>
        {r.topico && r.materiaId && <ItemEquivalente materiaId={r.materiaId} topico={r.topico} />}
        <small>
          {r.topico ? `${nome} · ` : ''}revisão de {r.intervalo} {r.intervalo === 1 ? 'dia' : 'dias'} · estudado em {curta(r.estudadoEm)}
          {!compacta && pendente ? ` · ${quando(r, hoje)}` : ''}
          {!pendente && r.resolvidaEm ? ` · ${r.status === 'feita' ? 'feita' : 'ignorada'} em ${curta(r.resolvidaEm)}` : ''}
        </small>
        {pendente && !compacta && (() => {
          const t = tipoDaRevisao(estado, r, hoje)
          return (
            <small className="discreto" title={ROTULO_TIPO_REVISAO[t.tipo].como}>
              {ROTULO_TIPO_REVISAO[t.tipo].nome}: {t.porque}
            </small>
          )
        })()}
        {r.status === 'feita' && !compacta && (() => {
          const ef = eficaciaDaRevisao(estado, r, hoje)
          if (!ef) return null
          const nome = { eficaz: 'Eficaz', parcial: 'Parcial', ineficaz: 'Pouco eficaz', 'sem-dados': 'Sem como medir' }[ef.situacao]
          return (
            <small className="discreto">
              {nome}: {ef.motivo}
            </small>
          )
        })()}
        {r.motivo && r.status !== 'feita' && (
          <small className="discreto" title={r.dataOriginal ? `Data original: ${curta(r.dataOriginal)}` : undefined}>
            {pendente ? 'Prazo ajustado' : 'Dispensada'}{r.dataOriginal ? ` (era ${curta(r.dataOriginal)})` : ''}: {r.motivo}
          </small>
        )}
      </span>
      {pendente ? (
        <span className="ag-acoes">
          <button type="button" className="ag-ic" aria-label={`Iniciar revisão de ${r.topico || nome}`} title="Iniciar no modo foco" onClick={() => iniciar({ alvo: r.materiaId, parte: 'revisao', minutos: estado.parametros.minPorRevisao || 30, detalhe: r.topico })}>
            <IconePlay />
          </button>
          <button type="button" className="ag-ic ok" aria-label="Marcar como feita" title="Marcar como feita" onClick={() => atualizar((e) => marcarAgendada(e, r.id, 'feita', hoje))}>
            <IconeCheck />
          </button>
          {!compacta && (
            <button type="button" className="link-discreto" onClick={() => atualizar((e) => marcarAgendada(e, r.id, 'ignorada', hoje))}>
              Ignorar
            </button>
          )}
        </span>
      ) : (
        <span className="ag-acoes">
          <button type="button" className="link-discreto" onClick={() => atualizar((e) => marcarAgendada(e, r.id, 'pendente', hoje))}>
            Desfazer
          </button>
          <button type="button" className="link-discreto perigo-link" onClick={() => atualizar((e) => apagarAgendada(e, r.id))}>
            Apagar
          </button>
        </span>
      )}
    </li>
  )
}

/** Aba "Agendadas" da tela Revisão. */
export function Agendadas({ abas }: { abas: ReactNode }) {
  const { estado } = useEstado()
  const { abrir } = useRegistrarSessao()
  const g = gruposAgendadas(estado, hojeDoApp())
  const [aba, setAba] = useState<Aba>(g.hoje.length ? 'hoje' : g.atrasadas.length ? 'atrasadas' : 'proximas')
  const lista = g[aba]
  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Com data marcada</div>
          <h1>Revisão</h1>
        </div>
        <span className="chip primaria">{g.hoje.length + g.atrasadas.length} para fazer</span>
      </header>
      {abas}
      <section className="cartao">
        <div className="segmentado mini abas-agendadas" role="tablist" aria-label="Situação">
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}>
              {a.nome} <span className="discreto">{g[a.id].length}</span>
            </button>
          ))}
        </div>
        {lista.length === 0 ? (
          <div className="vazio-grande">
            <p className="discreto">
              {aba === 'hoje'
                ? semAgendamento(estado.agendadas)
                  ? 'Nenhuma revisão agendada: o app não tem o que cobrar. Registre um estudo com "Agendar revisões".'
                  : 'Nenhuma revisão vence hoje.'
                : (estado.agendadas ?? []).length === 0
                  ? 'Ao registrar um estudo, marque "Agendar revisões": as datas saem do seu desempenho e da data da prova, e você pode escolher os dias à mão se preferir. Cada revisão aparece aqui e no Hoje na data certa.'
                  : 'Nada aqui.'}
            </p>
            {(estado.agendadas ?? []).length === 0 && (
              <button type="button" className="botao" onClick={() => abrir()}>
                <IconeSomar /> Registrar estudo
              </button>
            )}
          </div>
        ) : (
          <ul className="agendadas">
            {lista.map((r) => (
              <LinhaAgendada key={r.id} r={r} />
            ))}
          </ul>
        )}
        <p className="discreto legenda-meta">Registrar uma revisão de teoria com o tópico marca como feitas as vencidas daquele tópico. Sem tópico, só as mais antigas que cabem nos minutos registrados.</p>
      </section>
    </>
  )
}

const semAgendamento = (a: { status: string }[] | undefined) => !(a ?? []).some((r) => r.status === 'pendente')

/** Card do Hoje: as revisões agendadas para hoje e as atrasadas. */
export function RevisoesDoDia() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const g = gruposAgendadas(estado, hoje)
  const vencidas = [...g.atrasadas, ...g.hoje]
  const dia = revisoesDoDia(estado, hoje)
  const lista = dia.cabem
  if (!(estado.agendadas ?? []).length) return null
  return (
    <section className="cartao">
      <div className="secao-titulo">
        <h2>Revisões de hoje</h2>
        <Link className="link-discreto" to="/revisao?aba=agendadas">
          Ver todas →
        </Link>
      </div>
      {lista.length === 0 ? (
        <p className="aviso-ok com-icone" style={{ margin: 0 }}>
          <IconeCheck /> Nenhuma revisão vence hoje.{g.proximas[0] ? ` Próxima ${quando(g.proximas[0], hoje)}.` : ' Nada mais agendado: registre um estudo com "Agendar revisões".'}
        </p>
      ) : (
        <ul className="agendadas">
          {lista.slice(0, 5).map((r) => (
            <LinhaAgendada key={r.id} r={r} compacta />
          ))}
        </ul>
      )}
      {lista.length > 5 && <p className="discreto" style={{ margin: '8px 0 0' }}>e mais {lista.length - 5}.</p>}
      {dia.ficam.length > 0 && (
        <p className="discreto" style={{ margin: '8px 0 0' }}>
          Hoje cabem {lista.length} de {vencidas.length} no tempo de revisão ({dia.limite} min). As outras {dia.ficam.length} continuam pendentes e entram nos próximos dias, as mais urgentes primeiro.
        </p>
      )}
    </section>
  )
}
