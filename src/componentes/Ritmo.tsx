import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataCurta } from '../dominio/datas'
import { diaDeEstudo, diasDoGiro, faixaConstancia, minutosPorDia, somarDias, fmtMin, giroAGiro, resumoTopo, sequencias } from '../dominio/evolucao'
import { fmtPct, semanaDe } from '../dominio/log'
import { IconeCheck } from './Icones'

const curto = (iso: string) => dataCurta(iso).replace(/ \d{4}$/, '')

/** Os três números do topo: tempo, acerto e edital. */
export function NumerosDoTopo({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  const r = resumoTopo(estado, hoje)
  return (
    <section className="kpis numeros-topo" aria-label="Seus números">
      <Link to="/historico?aba=dias" className="kpi kpi-link">
        <span className="kpi-rotulo">Tempo hoje</span>
        <b>{fmtMin(r.hoje)}</b>
        <span className="discreto">no mês: {fmtMin(r.mes)}</span>
      </Link>
      <Link to="/painel" className="kpi kpi-link">
        <span className="kpi-rotulo">Acerto no mês</span>
        <b>{fmtPct(r.acertoMes)}</b>
        <span className="discreto">{r.questoesMes} questões</span>
      </Link>
      <Link to="/edital" className="kpi kpi-link">
        <span className="kpi-rotulo">Edital visto</span>
        <b>{Math.round(r.editalPct * 100)}%</b>
        <span className="discreto">
          {r.editalVistos} de {r.editalTotal} itens
        </span>
      </Link>
    </section>
  )
}

/** "Já estudou parte do edital?": aparece enquanto nenhum item foi marcado. */
export function AvisoEdital({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  const [fechado, setFechado] = useState(() => {
    try {
      return localStorage.getItem('buda:aviso-edital') === '1'
    } catch {
      return false
    }
  })
  const r = resumoTopo(estado, hoje)
  if (fechado || r.editalTotal === 0 || r.editalVistos > 0) return null
  return (
    <div className="aviso-edital" role="note">
      <div>
        <strong>Já estudou parte do edital?</strong>
        <span className="discreto">Marque os itens que você já viu para o progresso começar do lugar certo.</span>
      </div>
      <Link to="/edital" className="botao pequeno">
        Marcar no edital
      </Link>
      <button
        type="button"
        className="fechar"
        aria-label="Dispensar"
        onClick={() => {
          setFechado(true)
          try {
            localStorage.setItem('buda:aviso-edital', '1')
          } catch {
            /* ignora */
          }
        }}
      >
        ×
      </button>
    </div>
  )
}

/** Faixa de constância dos últimos 30 dias: o dia conta a partir do mínimo de minutos. */
export function Constancia({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  const minimo = estado.parametros.minConstancia ?? 20
  const dias = faixaConstancia(estado, hoje, 30)
  const s = sequencias(estado, hoje)
  const hojeDia = dias[dias.length - 1]
  const contaram = dias.filter((d) => d.conta).length
  const nivel = (m: number) => (m <= 0 ? 0 : m < minimo ? 1 : m < minimo * 3 ? 2 : m < minimo * 6 ? 3 : 4)
  return (
    <section className="cartao constancia" aria-label="Constância nos estudos">
      <div className="secao-titulo">
        <h2>Constância</h2>
        <span className="discreto">
          {curto(dias[0].data)} a {curto(hoje)}
        </span>
      </div>
      <div className="constancia-numeros">
        <div>
          <b>{s.atual}</b>
          <span>{s.atual === 1 ? 'dia seguido' : 'dias seguidos'}</span>
        </div>
        <div>
          <b>{s.recorde}</b>
          <span>recorde</span>
        </div>
        <div>
          <b>{contaram}/30</b>
          <span>dias que contaram</span>
        </div>
      </div>
      <ol className="constancia-faixa" aria-label={`${contaram} de 30 dias com pelo menos ${minimo} minutos`}>
        {dias.map((d) => (
          <li
            key={d.data}
            className={`cd n${nivel(d.minutos)}${d.data === hoje ? ' hoje' : ''}${d.estimado ? ' estimado' : ''}`}
            title={`${curto(d.data)}: ${d.minutos ? fmtMin(d.minutos) : 'sem estudo'}${d.estimado ? ' (estimado pelas questões)' : ''}`}
          >
            <span className="sr-only">
              {curto(d.data)}: {d.minutos} min
            </span>
          </li>
        ))}
      </ol>
      <p className="discreto constancia-rodape">
        {hojeDia.conta ? (
          <span className="com-icone ok">
            <IconeCheck /> Hoje já contou ({fmtMin(hojeDia.minutos)}).
          </span>
        ) : (
          <>Faltam {fmtMin(minimo - hojeDia.minutos)} hoje para o dia contar.</>
        )}{' '}
        O dia conta a partir de {minimo} min; dias sem sessão usam as questões do Log.
      </p>
    </section>
  )
}

/** Minutos por dia do giro atual e se os últimos giros bateram a meta (todas as matérias no mínimo). */
export function SemanaEmDias({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  const dias = diasDoGiro(estado, hoje)
  const giros = giroAGiro(estado, 5)
  const max = Math.max(60, ...dias.map((d) => d.minutos))
  const daRotina = (iso: string) => {
    const [a, m, d] = iso.split('-').map(Number)
    return (estado.parametros.horasSemana[(new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7] ?? 0) * 60
  }
  return (
    <div className="semana-dias">
      <div className="sd-colunas" role="img" aria-label={`Minutos por dia no giro: ${dias.map((d) => `${d.rotulo} ${d.minutos}`).join(', ')}`}>
        {dias.map((d) => {
          const alvo = daRotina(d.data)
          return (
            <div key={d.data} className={`sd-dia${d.data === hoje ? ' hoje' : ''}${d.futuro ? ' futuro' : ''}`} title={`${curto(d.data)}: ${fmtMin(d.minutos)} de ${fmtMin(alvo)} da rotina`}>
              <div className="sd-trilho">
                {alvo > 0 && <span className="sd-alvo" style={{ bottom: `${Math.min(100, (alvo / max) * 100)}%` }} />}
                <span className={`sd-barra${d.estimado ? ' estimado' : ''}${alvo && d.minutos >= alvo ? ' batida' : ''}`} style={{ height: `${(d.minutos / max) * 100}%` }} />
              </div>
              <span className="sd-min">{d.minutos ? fmtMin(d.minutos) : '·'}</span>
              <span className="sd-rotulo">{d.rotulo}</span>
            </div>
          )
        })}
      </div>
      <div className="giros-meta" aria-label="Últimos giros">
        <span className="discreto">Últimos giros</span>
        {giros.map((g) => (
          <span key={g.numero} className={`gm ${g.batida === null ? 'atual' : g.batida ? 'batida' : 'nao'}`} title={g.batida === null ? 'Em andamento' : g.batida ? 'Todas as matérias no mínimo' : 'Fechado sem todas no mínimo'}>
            {g.rotulo}
            {g.batida === null ? '' : g.batida ? ' ✓' : ' ✕'}
          </span>
        ))}
      </div>
    </div>
  )
}

const DIA_EXTENSO = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

/** Como na planilha: tempo estudado em cada dia da semana até hoje e quanto isso é das horas da rotina daquele dia. */
export function TempoDaSemana({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  // Semana de calendário, de segunda até hoje (como na planilha).
  const mapa = minutosPorDia(estado)
  const segunda = semanaDe(hoje)
  const dias: { data: string; minutos: number }[] = []
  for (let d = segunda; d <= hoje; d = somarDias(d, 1)) dias.push({ data: d, minutos: diaDeEstudo(mapa, d, 0).minutos })
  const semana = (iso: string) => {
    const [a, m, d] = iso.split('-').map(Number)
    return new Date(Date.UTC(a, m - 1, d)).getUTCDay()
  }
  const total = dias.reduce((s, d) => s + d.minutos, 0)
  const alvoTotal = dias.reduce((s, d) => s + (estado.parametros.horasSemana[(semana(d.data) + 6) % 7] ?? 0) * 60, 0)
  return (
    <section className="cartao tempo-semana">
      <div className="secao-titulo">
        <h2>Tempo estudado esta semana</h2>
        <span className="discreto">
          {fmtMin(total)}
          {alvoTotal ? ` · ${Math.round((total / alvoTotal) * 100)}% da rotina` : ''}
        </span>
      </div>
      <ul>
        {dias.map((d) => {
          const alvo = (estado.parametros.horasSemana[(semana(d.data) + 6) % 7] ?? 0) * 60
          const pct = alvo ? d.minutos / alvo : null
          const classe = pct === null ? 'folga' : pct >= 1 ? 'batida' : pct >= 0.5 ? 'meio' : 'pouco'
          return (
            <li key={d.data} className={`${classe}${d.data === hoje ? ' hoje' : ''}`}>
              <span className="ts-dia">{d.data === hoje ? 'Hoje' : DIA_EXTENSO[semana(d.data)]}</span>
              <span className="ts-trilho" aria-hidden="true">
                <span style={{ width: `${Math.min(100, (pct ?? 0) * 100)}%` }} />
              </span>
              <span className="ts-min">{d.minutos ? fmtMin(d.minutos) : '0min'}</span>
              <b className="ts-pct">{pct === null ? (d.minutos ? 'extra' : 'folga') : `${Math.round(pct * 100)}%`}</b>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
