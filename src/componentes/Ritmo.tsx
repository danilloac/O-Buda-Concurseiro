import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataCurta } from '../dominio/datas'
import { alternarFolga, diaDaSemanaSeg, diasDoGiro, diasEntre, ultimoDiaDoMes, ehFolga, fmtMin, folgasNaSemana, giroAGiro, limiteDeFolgas, podeMarcarFolga, recadoDeConstancia, resumoTopo, sequencias, somarDias } from '../dominio/evolucao'
import { Anel } from './Anel'
import { IconeCheck } from './Icones'
import { RecompensaDoDia } from './Recompensa'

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
        {marcada ? `Tirar a pausa de ${nome}` : `${nome[0].toUpperCase()}${nome.slice(1)} é pausa`}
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

/** O número do dia: anel com os minutos de hoje, acima do Próximo. */
export function NumeroDeHoje({ hoje, metaMin, children }: { hoje: string; metaMin: number; children?: ReactNode }) {
  const { estado } = useEstado()
  const r = resumoTopo(estado, hoje)
  const meta = metaMin > 0 ? metaMin : (estado.parametros.minConstancia ?? 20)
  const falta = Math.max(0, Math.round(meta - r.hoje))
  const recado = recadoDeConstancia(estado, hoje)
  return (
    <section className="kpis numeros-topo" aria-label="Seu dia">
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
        {falta === 0 && r.hoje > 0 && <RecompensaDoDia hoje={hoje} />}
        {children}
      </div>
    </section>
  )
}

/** Quanto do edital já foi visto, em uma linha. */
export function EditalVisto({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  const r = resumoTopo(estado, hoje)
  return (
    <Link to="/edital" className="cartao edital-visto">
      <span className="kpi-rotulo">Edital visto</span>
      <b>{Math.round(r.editalPct * 100)}%</b>
      <span className="discreto">
        {r.editalVistos} de {r.editalTotal} itens
      </span>
    </Link>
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

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const SIGLAS_DIAS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']
type ModoConstancia = '30' | 'mes' | 'ano'
const nivelDe = (m: number, minimo: number) => (m <= 0 ? 0 : m < minimo ? 1 : m < minimo * 3 ? 2 : m < minimo * 6 ? 3 : 4)

/** Calendário de um mês (semana de segunda a domingo), com o dia do mês dentro de cada quadradinho. */
function CalendarioDoMes({ ano, mes, hoje, mini = false }: { ano: number; mes: number; hoje: string; mini?: boolean }) {
  const { estado } = useEstado()
  const minimo = estado.parametros.minConstancia ?? 20
  const primeiro = `${ano}-${String(mes).padStart(2, '0')}-01`
  const dias = diasEntre(estado, primeiro, ultimoDiaDoMes(ano, mes))
  const vazios = diaDaSemanaSeg(primeiro)
  return (
    <div className={`cal-mes${mini ? ' mini' : ''}`} role="grid" aria-label={`${MESES[mes - 1]} de ${ano}`}>
      {!mini && SIGLAS_DIAS.map((l, i) => (
        <span key={i} className="cal-sigla" aria-hidden="true">
          {l}
        </span>
      ))}
      {Array.from({ length: vazios }, (_, i) => (
        <span key={`v${i}`} />
      ))}
      {dias.map((d) => (
        <span
          key={d.data}
          role="gridcell"
          className={`cd n${nivelDe(d.minutos, minimo)}${d.folga ? ' folga' : ''}${d.data === hoje ? ' hoje' : ''}${d.data > hoje ? ' futuro' : ''}`}
          title={`${curto(d.data)}: ${d.minutos ? fmtMin(d.minutos) : d.folga ? 'pausa' : d.data > hoje ? 'ainda não chegou' : 'sem estudo'}`}
        >
          {!mini && <span className="cd-num">{Number(d.data.slice(8))}</span>}
          <span className="sr-only">
            {curto(d.data)}: {d.folga ? 'pausa' : `${d.minutos} min`}
          </span>
        </span>
      ))}
    </div>
  )
}

/** Constância: últimos 30 dias, um mês de cada vez ou o ano inteiro. O dia conta a partir do mínimo de minutos. */
export function Constancia({ hoje, compacta = false }: { hoje: string; compacta?: boolean }) {
  const { estado } = useEstado()
  const [modo, setModo] = useState<ModoConstancia>('30')
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)))
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)))
  const minimo = estado.parametros.minConstancia ?? 20
  const s = sequencias(estado, hoje)
  const anoHoje = Number(hoje.slice(0, 4))
  const mesHoje = Number(hoje.slice(5, 7))
  const dias30 = diasEntre(estado, somarDias(hoje, -29), hoje)
  const hojeDia = dias30[dias30.length - 1]
  const contados = (de: string, ate: string) => diasEntre(estado, de, ate > hoje ? hoje : ate).filter((d) => d.conta).length
  const mudarMes = (delta: number) => {
    let m = mes + delta
    let a = ano
    if (m < 1) (m = 12), a--
    if (m > 12) (m = 1), a++
    setMes(m)
    setAno(a)
  }
  const noFuturoMes = ano > anoHoje || (ano === anoHoje && mes >= mesHoje)
  const modos: [ModoConstancia, string][] = [
    ['30', '30 dias'],
    ['mes', 'Mês'],
    ['ano', 'Ano'],
  ]
  const contaramMes = contados(`${ano}-${String(mes).padStart(2, '0')}-01`, ultimoDiaDoMes(ano, mes))
  const contaramAno = contados(`${ano}-01-01`, `${ano}-12-31`)
  const contaram30 = dias30.filter((d) => d.conta).length
  if (compacta) {
    return (
      <section className="cartao constancia compacta" aria-label="Sequência de estudo">
        <div className="secao-titulo">
          <h2>Sequência</h2>
          <Link to="/painel" className="link-discreto">
            Ver no Painel →
          </Link>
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
        </div>
        <ol className="constancia-faixa" aria-label={`${contaram30} de 30 dias com pelo menos ${minimo} minutos`}>
          {dias30.map((d) => (
            <li
              key={d.data}
              className={`cd n${nivelDe(d.minutos, minimo)}${d.folga ? ' folga' : ''}${d.data === hoje ? ' hoje' : ''}`}
              title={`${curto(d.data)}: ${d.minutos ? fmtMin(d.minutos) : d.folga ? 'pausa' : 'sem estudo'}`}
            >
              <span className="sr-only">
                {curto(d.data)}: {d.folga ? 'pausa' : `${d.minutos} min`}
              </span>
            </li>
          ))}
        </ol>
        <FolgaDoDia hoje={hoje} />
      </section>
    )
  }
  return (
    <section className="cartao constancia" aria-label="Constância nos estudos">
      <div className="secao-titulo">
        <h2>Constância</h2>
        <div className="seg-modos" role="group" aria-label="Período">
          {modos.map(([m, nome]) => (
            <button key={m} type="button" className={modo === m ? 'ativo' : ''} aria-pressed={modo === m} onClick={() => setModo(m)}>
              {nome}
            </button>
          ))}
        </div>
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
          <b>{modo === '30' ? `${contaram30}/30` : modo === 'mes' ? contaramMes : contaramAno}</b>
          <span>{modo === '30' ? 'dias que contaram' : modo === 'mes' ? `dias que contaram em ${MESES[mes - 1]}` : `dias que contaram em ${ano}`}</span>
        </div>
      </div>
      {modo === '30' && (
        <>
          <div className="constancia-periodo discreto">
            {curto(dias30[0].data)} a {curto(hoje)}
          </div>
          <ol className="constancia-faixa" aria-label={`${contaram30} de 30 dias com pelo menos ${minimo} minutos`}>
            {dias30.map((d) => (
              <li
                key={d.data}
                className={`cd n${nivelDe(d.minutos, minimo)}${d.folga ? ' folga' : ''}${d.data === hoje ? ' hoje' : ''}`}
                title={`${curto(d.data)}: ${d.minutos ? fmtMin(d.minutos) : d.folga ? 'pausa' : 'sem estudo'}`}
              >
                <span className="sr-only">
                  {curto(d.data)}: {d.folga ? 'pausa' : `${d.minutos} min`}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      {modo === 'mes' && (
        <>
          <div className="cal-nav">
            <button type="button" className="botao secundario pequeno" aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
              ‹
            </button>
            <b>
              {MESES[mes - 1][0].toUpperCase() + MESES[mes - 1].slice(1)} de {ano}
            </b>
            <button type="button" className="botao secundario pequeno" aria-label="Próximo mês" disabled={noFuturoMes} onClick={() => mudarMes(1)}>
              ›
            </button>
          </div>
          <CalendarioDoMes ano={ano} mes={mes} hoje={hoje} />
        </>
      )}
      {modo === 'ano' && (
        <>
          <div className="cal-nav">
            <button type="button" className="botao secundario pequeno" aria-label="Ano anterior" onClick={() => setAno(ano - 1)}>
              ‹
            </button>
            <b>{ano}</b>
            <button type="button" className="botao secundario pequeno" aria-label="Próximo ano" disabled={ano >= anoHoje} onClick={() => setAno(ano + 1)}>
              ›
            </button>
          </div>
          <div className="cal-ano">
            {MESES.map((nome, i) => (
              <button
                type="button"
                key={nome}
                className="cal-ano-mes"
                onClick={() => {
                  setMes(i + 1)
                  setModo('mes')
                }}
                aria-label={`Abrir ${nome} de ${ano}`}
              >
                <span className="cal-ano-nome">{nome.slice(0, 3)}</span>
                <CalendarioDoMes ano={ano} mes={i + 1} hoje={hoje} mini />
              </button>
            ))}
          </div>
        </>
      )}
      <ul className="cal-legenda" aria-label="Legenda">
        <li>
          <span className="cd n0" /> nada
        </li>
        <li>
          <span className="cd n1" /> pouco
        </li>
        <li>
          <span className="cd n2" />
          <span className="cd n3" />
          <span className="cd n4" /> mais
        </li>
        <li>
          <span className="cd folga" /> pausa
        </li>
      </ul>
      <p className="discreto constancia-rodape">
        {hojeDia.conta ? (
          <span className="com-icone ok">
            <IconeCheck /> Hoje já contou ({fmtMin(hojeDia.minutos)}).
          </span>
        ) : (
          <>{hojeDia.folga ? 'Hoje é pausa.' : `Faltam ${fmtMin(minimo - hojeDia.minutos)} hoje para o dia contar.`}</>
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
      <div className="sd-colunas" role="img" aria-label={`Minutos por dia no ciclo: ${dias.map((d) => `${d.rotulo} ${d.minutos}`).join(', ')}`}>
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
      <div className="giros-meta" aria-label="Últimos ciclos">
        <span className="discreto">Últimos ciclos</span>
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
