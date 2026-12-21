import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataCurta } from '../dominio/datas'
import { alternarFolga, diasDoGiro, ehFolga, faixaConstancia, fmtMin, folgasNaSemana, giroAGiro, limiteDeFolgas, podeMarcarFolga, recadoDeConstancia, resumoTopo, sequencias, somarDias } from '../dominio/evolucao'
import { Anel } from './Anel'
import { IconeCheck } from './Icones'

const curto = (iso: string) => dataCurta(iso).replace(/ \d{4}$/, '')

/** Folga de hoje ou de amanhã: o dia não quebra a sequência, até o limite da semana. */
export function FolgaDoDia({ hoje }: { hoje: string }) {
  const { estado, atualizar } = useEstado()
  const limite = limiteDeFolgas(estado)
  if (limite === 0) return null
  const usadas = folgasNaSemana(estado, hoje)
  const botao = (data: string, nome: string) => {
    const marcada = ehFolga(estado, data)
    return (
      <button
        type="button"
        className="link-discreto folga-botao"
        aria-pressed={marcada}
        disabled={!marcada && !podeMarcarFolga(estado, data, hoje)}
        onClick={() => atualizar((e) => alternarFolga(e, data, hoje))}
      >
        {marcada ? `Tirar a folga de ${nome}` : `${nome[0].toUpperCase()}${nome.slice(1)} é folga`}
      </button>
    )
  }
  return (
    <div className="folga-linha">
      {botao(hoje, 'hoje')}
      {botao(somarDias(hoje, 1), 'amanhã')}
      <span className="discreto">
        Folgas da semana: {usadas} de {limite}
      </span>
    </div>
  )
}

/** Os números do topo: anel do tempo de hoje, sequência de dias e edital. */
export function NumerosDoTopo({ hoje, metaMin }: { hoje: string; metaMin: number }) {
  const { estado } = useEstado()
  const r = resumoTopo(estado, hoje)
  const s = sequencias(estado, hoje)
  const meta = metaMin > 0 ? metaMin : (estado.parametros.minConstancia ?? 20)
  const falta = Math.max(0, Math.round(meta - r.hoje))
  const recado = recadoDeConstancia(estado, hoje)
  return (
    <section className="kpis numeros-topo" aria-label="Seus números">
      <div className="kpi kpi-hoje">
        <Link to="/historico?aba=dias" className="kpi-hoje-anel" aria-label="Ver o dia a dia">
          <Anel valor={Math.round(r.hoje)} total={meta} tamanho={84} rotulo={`${Math.round(r.hoje)} de ${Math.round(meta)} minutos hoje`} />
          <div>
            <span className="kpi-rotulo">Hoje</span>
            <b>
              {Math.round(r.hoje)} de {Math.round(meta)} min
            </b>
            <span className="discreto">{falta > 0 ? `faltam ${fmtMin(falta)} · no mês: ${fmtMin(r.mes)}` : `meta do dia batida · no mês: ${fmtMin(r.mes)}`}</span>
          </div>
        </Link>
        {recado && <p className="kpi-recado">{recado}</p>}
        <FolgaDoDia hoje={hoje} />
      </div>
      <Link to="/painel" className="kpi kpi-link" title="Constância completa no Painel">
        <span className="kpi-rotulo">Sequência</span>
        <b>
          {s.atual} {s.atual === 1 ? 'dia' : 'dias'}
        </b>
        <span className="discreto">recorde: {s.recorde}</span>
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
            className={`cd n${nivel(d.minutos)}${d.folga ? ' folga' : ''}${d.data === hoje ? ' hoje' : ''}`}
            title={`${curto(d.data)}: ${d.minutos ? fmtMin(d.minutos) : d.folga ? 'folga' : 'sem estudo'}`}
          >
            <span className="sr-only">
              {curto(d.data)}: {d.folga ? 'folga' : `${d.minutos} min`}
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
          <>{hojeDia.folga ? 'Hoje é folga.' : `Faltam ${fmtMin(minimo - hojeDia.minutos)} hoje para o dia contar.`}</>
        )}{' '}
        O dia conta a partir de {minimo} min.
      </p>
      <FolgaDoDia hoje={hoje} />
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
                <span className={`sd-barra${alvo && d.minutos >= alvo ? ' batida' : ''}`} style={{ height: `${(d.minutos / max) * 100}%` }} />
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
