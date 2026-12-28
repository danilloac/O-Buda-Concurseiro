import { emojiDoTitulo } from '../dominio/materias'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import {
  faixaDaParte,
  horasDoDia,
  linhasDoGiro,
  metaEmDestaque,
  oQueFazerAgora,
  planoDoDia,
  resumoDoGiro,
  type FaixaMinutos,
  type LinhaGiro,
} from '../dominio/giro'
import { EtapaDoItem } from './EtapasCadernos'
import { ParouEm } from './ParouEm'
import { TresTempos } from './TresTempos'
import { filaDoDia, type ItemFila } from '../dominio/sessoes'
import { blocosDaFila, feitoHoje } from '../dominio/blocosDoDia'
import { useRegistrarSessao, type Preset } from './RegistrarSessao'
import { IconeAbrir, IconePlay, IconePular, IconeSomar } from './Icones'
import { linkDoItem, rotuloDoLink } from '../dominio/cadernos'
import { ritmoDasMaterias } from '../dominio/ritmoMaterias'
import { prioridadesDasMaterias, pontosPorHora } from '../dominio/dominioMateria'
import { assuntoSugerido, assuntosDoEstado } from '../dominio/dominioAssunto'
import { comGanhoCompartilhado } from '../dominio/multiConcurso'
import { useVisaoConcursos } from '../dados/visaoConcursos'
import { chavePlano, planosDeRecuperacao } from '../dominio/recuperacao'
import { retaFinalDe } from '../dominio/retaFinal'
import { porQueDoItem, sessaoNoTempo, TEMPOS_AGORA, totalDaSessao } from '../dominio/tenhoMinutos'

const chavePulados = (dia: string) => `buda:pulados:${dia}`

function lerPulados(dia: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(chavePulados(dia)) ?? '[]') as string[]
  } catch {
    return []
  }
}

export function presetDaFila(x: ItemFila): Preset {
  if (x.frente === 'erros') return { alvo: 'erros', minutos: x.minutos, detalhe: x.detalhe }
  if (x.frente === 'revisao') return { alvo: x.materiaId ?? 'revisao', parte: 'revisao', minutos: x.minutos, detalhe: x.topico || x.detalhe, topico: x.topico }
  return { alvo: x.materiaId, parte: x.frente, minutos: x.minutos }
}

/** A fila do dia, na ordem do plano de hoje (as mesmas horas da tela Hoje). */
export function useFilaDoDia() {
  const { estado } = useEstado()
  const hoje = hojeISO()
  const [pulados, setPulados] = useState(() => lerPulados(hoje))
  const horas = estado.horasHoje?.data === hoje ? estado.horasHoje.horas : horasDoDia(estado.parametros, hoje)
  const linhas = linhasDoGiro(estado)
  // O que já foi de inéditas hoje sai da fila; erros e revisão vêm fatiados (a parte de hoje).
  const feito = feitoHoje(estado.sessoes, hoje)
  // Vários concursos em foco: domínio e ganho leem também o que foi estudado nos outros concursos, nos assuntos ligados.
  const visao = useVisaoConcursos()
  const comum = comGanhoCompartilhado(assuntosDoEstado(visao.estado, hoje), prioridadesDasMaterias(visao.estado, linhas, hoje), visao.serve)
  const prioridades = comum.prioridades
  const plano = planoDoDia(estado, horas, linhas, feito.ineditas, feito, hoje, pontosPorHora(prioridades))
  const fase = plano.fase
  const urgencias = fase === 'descanso' ? [] : oQueFazerAgora(estado, linhas, resumoDoGiro(estado, linhas), fase)
  const nomeRevisao = plano.topicos[0]?.materia
  const revisaoId = nomeRevisao ? estado.materias.find((m) => m.nome === nomeRevisao)?.id : linhas.find((l) => l.naFilaDeRevisao)?.materia.id
  // Dia sem horas na rotina: erros e revisão em partes do tamanho de um dia comum.
  const diasComHoras = estado.parametros.horasSemana.filter((h) => h > 0)
  const horasComuns = diasComHoras.length ? diasComHoras.reduce((a, b) => a + b, 0) / diasComHoras.length : 0
  const tamanho = plano.minutosTotais > 0 ? plano : planoDoDia(estado, horasComuns, linhas, 0, feito, hoje, pontosPorHora(prioridades))
  const fila = filaDoDia(plano, urgencias, revisaoId, pulados, blocosDaFila(estado, tamanho, hoje))
  const pular = (chave: string) => {
    const novo = [...pulados.filter((c) => c !== chave), chave]
    setPulados(novo)
    try {
      localStorage.setItem(chavePulados(hoje), JSON.stringify(novo))
    } catch {
      /* ignora */
    }
  }
  const ritmos = ritmoDasMaterias(estado, linhas, hoje)
  const assuntos = comum.assuntos
  const planos = new Map(planosDeRecuperacao(visao.estado, hoje, assuntos).map((p) => [p.chave, p]))
  return { fila, pular, linhas, fase, ritmos, prioridades, assuntos, planos, reta: retaFinalDe(estado, hoje) }
}

/** Mínimo, ideal e máximo da semana de um item de inéditas da fila (núcleo ou cauda da matéria). */
export function faixaDoItem(x: ItemFila, linhas: LinhaGiro[]): FaixaMinutos | null {
  if (x.frente !== 'nucleo' && x.frente !== 'cauda') return null
  const l = linhas.find((y) => y.materia.id === x.materiaId)
  return l ? faixaDaParte(l, x.frente) : null
}

function TemposDoItem({ x, linhas, pequeno, className }: { x: ItemFila; linhas: LinhaGiro[]; pequeno?: boolean; className?: string }) {
  const f = faixaDoItem(x, linhas)
  if (!f) return null
  return <TresTempos className={className} rotulo={pequeno ? undefined : 'semana'} faixa={f} destaque={metaEmDestaque(f.feito, f)} pequeno={pequeno} />
}

export const TEXTO_FASE = {
  ideal: 'Todos os mínimos batidos: rumo ao ideal, matérias mais difíceis primeiro, alternando com caderno de erros e revisão.',
  maximo: 'Todos os ideais batidos: rumo ao máximo, matérias mais difíceis primeiro, alternando com caderno de erros e revisão.',
} as const

/** Card "Próximo estudo": o que fazer agora, com Iniciar (modo foco) em um toque, e a fila do dia. */
export function ProximoEstudo({ depois = 3 }: { depois?: number }) {
  const { estado } = useEstado()
  const { fila, pular, linhas, fase, ritmos, prioridades, assuntos, planos, reta } = useFilaDoDia()
  const { iniciar, abrir, focoAberto } = useRegistrarSessao()
  const [tenho, setTenho] = useState<number | null>(null)
  const [porQueAberto, setPorQueAberto] = useState(false)
  const [tenhoAberto, setTenhoAberto] = useState(false)
  // "Tenho X min": a fila do dia cortada no tempo que a pessoa tem agora.
  const sessao = tenho ? sessaoNoTempo(fila, tenho) : fila
  const [x, ...resto] = sessao
  const mostrarDepois = tenho ? resto.length : depois
  if (fase === 'descanso')
    return (
      <section className="proximo descanso" aria-label="Próximo estudo">
        <div className="proximo-principal">
          <div className="proximo-cabeca">
            <span className="proximo-selo">Descanso</span>
          </div>
          <h2 className="proximo-titulo">Tudo no máximo da semana</h2>
          <p className="proximo-detalhe">
            Todas as matérias, o caderno de erros e a revisão bateram o máximo. Hora de descansar: o descanso também faz parte do ciclo. Se quiser estudar mais,
            pode registrar normalmente.
          </p>
          <div className="proximo-acoes">
            <button type="button" className="botao secundario" onClick={() => abrir()}>
              <IconeSomar /> Registrar mesmo assim
            </button>
          </div>
        </div>
      </section>
    )
  if (!x) return null
  const link = linkDoItem(estado, x)
  const parteDoItem = x.frente === 'nucleo' || x.frente === 'cauda' ? x.frente : undefined
  const temCauda = linhas.find((l) => l.materia.id === x.materiaId)?.materia.temCauda
  const assuntoDoItem = parteDoItem ? assuntoSugerido(assuntos.get(x.materiaId ?? ''), temCauda ? parteDoItem : undefined) : null
  const planoDoItem = assuntoDoItem ? planos.get(chavePlano(assuntoDoItem.materiaId, assuntoDoItem.n)) : undefined
  return (
    <section className="proximo" aria-label="Próximo estudo">
      <div className="proximo-principal">
        <div className="proximo-cabeca">
          <span className="proximo-selo">Próximo</span>
          {fase !== 'minimo' && (
            <span className="proximo-faixa" title={TEXTO_FASE[fase]}>
              {fase === 'ideal' ? 'Rumo ao ideal' : 'Rumo ao máximo'}
            </span>
          )}
          <span className="proximo-min">{x.minutos} min</span>
        </div>
        <h2 className="proximo-titulo">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" title="Abrir o caderno em outra aba">
              {emojiDoTitulo(x.titulo)} {x.titulo}
              <IconeAbrir />
            </a>
          ) : (
            `${emojiDoTitulo(x.titulo)} ${x.titulo}`
          )}
        </h2>
        <p className="proximo-detalhe">{x.detalhe}</p>
        {(x.frente === 'nucleo' || x.frente === 'cauda') && <EtapaDoItem materiaId={x.materiaId} parte={x.frente} />}
        {assuntoDoItem && (
          <p className="proximo-assunto" title="Assunto do edital com maior ganho de pontos por hora. Veja o porquê em Por que esta?">
            Assunto: <b>{assuntoDoItem.item}</b>
            {assuntoDoItem.provisorio && <span className="provisorio"> · provisório</span>}
            {assuntoDoItem.serve && <span className="provisorio"> · serve também a {assuntoDoItem.serve.join(', ')}</span>}
          </p>
        )}
        {planoDoItem && (
          <p className="proximo-assunto" title={planoDoItem.causaTexto}>
            Plano de recuperação: <b>{planoDoItem.atividades[0].titulo}</b>
            {planoDoItem.causa === null && <span className="provisorio"> · causa não informada</span>}{' '}
            <Link to="/recuperacao">ver plano</Link>
          </p>
        )}
        {x.frente !== 'erros' && <ParouEm materiaId={x.materiaId} />}
        <TemposDoItem x={x} linhas={linhas} className="proximo-tempos" />
        <PorQue aberto={porQueAberto} alternar={() => setPorQueAberto((v) => !v)} motivos={porQueDoItem(x, linhas, fase, ritmos, prioridades, assuntos, planos, reta)} />
        <div className="proximo-acoes">
          <button type="button" className="botao proximo-iniciar" onClick={() => iniciar(presetDaFila(x))}>
            <IconePlay /> {focoAberto ? 'Voltar ao relógio' : 'Iniciar estudo'}
          </button>
          <button type="button" className="botao secundario" onClick={() => abrir(presetDaFila(x))}>
            <IconeSomar /> Já estudei
          </button>
          {link && (
            <a className="botao secundario" href={link} target="_blank" rel="noopener noreferrer">
              <IconeAbrir /> {rotuloDoLink(estado, x)}
            </a>
          )}
          {resto.length > 0 && !tenho && (
            <button type="button" className="proximo-pular" onClick={() => pular(x.chave)} title="Manda para o fim da fila de hoje">
              <IconePular /> Pular
            </button>
          )}
        </div>
        <TenhoAgora
          aberto={tenhoAberto || tenho !== null}
          alternar={() => {
            if (tenhoAberto || tenho !== null) setTenho(null)
            setTenhoAberto((v) => !(v || tenho !== null))
          }}
          tenho={tenho}
          escolher={setTenho}
          total={tenho ? totalDaSessao(sessao) : 0}
        />
      </div>
      {resto.length > 0 && mostrarDepois > 0 && (
        <div className="proximo-depois">
          <div className="proximo-depois-titulo">{tenho ? `No resto dos ${tenho} min` : 'Depois'}</div>
          <ol>
            {resto.slice(0, mostrarDepois).map((y) => {
              const ly = linkDoItem(estado, y)
              return (
                <li key={y.chave}>
                  <span className="pd-txt">
                    {ly ? (
                      <a className="pd-link" href={ly} target="_blank" rel="noopener noreferrer" title="Abrir o caderno em outra aba">
                        <b>{emojiDoTitulo(y.titulo)} {y.titulo}</b>
                      </a>
                    ) : (
                      <b>{emojiDoTitulo(y.titulo)} {y.titulo}</b>
                    )}
                    <small>{y.detalhe}</small>
                    {y.frente !== 'erros' && <ParouEm materiaId={y.materiaId} soLer className="pequeno" />}
                    <TemposDoItem x={y} linhas={linhas} pequeno />
                  </span>
                  <span className="pd-min">{y.minutos} min</span>
                  {ly && (
                    <a
                      className="pd-abrir"
                      href={ly}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${rotuloDoLink(estado, y)}: ${y.titulo}`}
                      title={rotuloDoLink(estado, y)}
                    >
                      <IconeAbrir />
                    </a>
                  )}
                  <button type="button" className="pd-play" aria-label={`Iniciar ${y.titulo}`} onClick={() => iniciar(presetDaFila(y))}>
                    <IconePlay />
                  </button>
                </li>
              )
            })}
          </ol>
          {resto.length > mostrarDepois && <p className="discreto pd-mais">e mais {resto.length - mostrarDepois} na fila de hoje</p>}
        </div>
      )}
    </section>
  )
}

/** "Por que esta?": os motivos da escolha do Próximo, recolhidos até o toque. */
function PorQue({ aberto, alternar, motivos }: { aberto: boolean; alternar: () => void; motivos: string[] }) {
  if (!motivos.length) return null
  return (
    <div className="proximo-porque">
      <button type="button" className="link-discreto proximo-porque-botao" aria-expanded={aberto} onClick={alternar}>
        Por que esta? {aberto ? '▴' : '▾'}
      </button>
      {aberto && (
        <ul className="proximo-porque-lista">
          {motivos.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** "Tenho X min": monta a sessão do tamanho do tempo livre agora, seguindo a fila do dia. Recolhido até o toque. */
function TenhoAgora({
  aberto,
  alternar,
  tenho,
  escolher,
  total,
}: {
  aberto: boolean
  alternar: () => void
  tenho: number | null
  escolher: (v: number | null) => void
  total: number
}) {
  return (
    <div className={`tenho-agora${aberto ? ' aberto' : ''}`}>
      <button type="button" className="proximo-porque-botao" id="tenho-rotulo" aria-expanded={aberto} onClick={alternar}>
        Tenho pouco tempo agora {aberto ? '▴' : '▾'}
      </button>
      {aberto && (
        <div className="atalhos" role="group" aria-labelledby="tenho-rotulo">
          {TEMPOS_AGORA.map((v) => (
            <button key={v} type="button" className={tenho === v ? 'ativo' : ''} aria-pressed={tenho === v} onClick={() => escolher(tenho === v ? null : v)}>
              {v} min
            </button>
          ))}
          {tenho !== null && (
            <button type="button" className="tenho-limpar" onClick={() => escolher(null)}>
              Dia todo
            </button>
          )}
        </div>
      )}
      {tenho !== null && total < tenho && <p className="discreto tenho-nota">A fila de hoje cobre {total} min. O resto do tempo está livre.</p>}
    </div>
  )
}
