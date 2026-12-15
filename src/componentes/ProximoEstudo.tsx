import { useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { faixaDaParte, horasDoDia, linhasDoGiro, metaEmDestaque, oQueFazerAgora, planoDoDia, resumoDoGiro, type FaixaMinutos, type LinhaGiro } from '../dominio/giro'
import { TresTempos } from './TresTempos'
import { filaDoDia, type ItemFila } from '../dominio/sessoes'
import { blocosDaFila, feitoHoje } from '../dominio/blocosDoDia'
import { useRegistrarSessao, type Preset } from './RegistrarSessao'
import { IconeAbrir, IconePlay, IconePular, IconeSomar } from './Icones'
import { linkDoItem, rotuloDoLink } from '../dominio/cadernos'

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
  const plano = planoDoDia(estado, horas, linhas, feito.ineditas, feito)
  const fase = plano.fase
  const urgencias = fase === 'descanso' ? [] : oQueFazerAgora(estado, linhas, resumoDoGiro(estado, linhas), fase)
  const nomeRevisao = plano.topicos[0]?.materia
  const revisaoId = nomeRevisao ? estado.materias.find((m) => m.nome === nomeRevisao)?.id : linhas.find((l) => l.naFilaDeRevisao)?.materia.id
  // Dia sem horas na rotina: erros e revisão em partes do tamanho de um dia comum.
  const diasComHoras = estado.parametros.horasSemana.filter((h) => h > 0)
  const horasComuns = diasComHoras.length ? diasComHoras.reduce((a, b) => a + b, 0) / diasComHoras.length : 0
  const tamanho = plano.minutosTotais > 0 ? plano : planoDoDia(estado, horasComuns, linhas, 0, feito)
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
  return { fila, pular, linhas, fase }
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
  const { fila, pular, linhas, fase } = useFilaDoDia()
  const { iniciar, abrir, focoAberto } = useRegistrarSessao()
  const [x, ...resto] = fila
  if (fase === 'descanso')
    return (
      <section className="proximo descanso" aria-label="Próximo estudo">
        <div className="proximo-principal">
          <div className="proximo-cabeca">
            <span className="proximo-selo">Descanso</span>
          </div>
          <h2 className="proximo-titulo">Tudo no máximo da semana</h2>
          <p className="proximo-detalhe">
            Todas as matérias, o caderno de erros e a revisão bateram o máximo. Hora de descansar: o descanso também faz parte do giro. Se quiser estudar
            mais, pode registrar normalmente.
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
          {x.passada && (
            <span className="proximo-passada" title="Prefiro ciclos curtos: a matéria vem em várias passadas curtas até fechar a meta">
              Passada {x.passada.atual} de {x.passada.total}
            </span>
          )}
          <span className="proximo-min">{x.minutos} min</span>
        </div>
        <h2 className="proximo-titulo">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" title="Abrir o caderno em outra aba">
              {x.titulo}
              <IconeAbrir />
            </a>
          ) : (
            x.titulo
          )}
        </h2>
        <p className="proximo-detalhe">{x.passada ? x.detalhe.replace(/^Passada \d+ de \d+ r/, 'R') : x.detalhe}</p>
        <TemposDoItem x={x} linhas={linhas} className="proximo-tempos" />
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
          {resto.length > 0 && (
            <button type="button" className="proximo-pular" onClick={() => pular(x.chave)} title="Manda para o fim da fila de hoje">
              <IconePular /> Pular
            </button>
          )}
        </div>
      </div>
      {resto.length > 0 && depois > 0 && (
        <div className="proximo-depois">
          <div className="proximo-depois-titulo">Depois</div>
          <ol>
            {resto.slice(0, depois).map((y) => {
              const ly = linkDoItem(estado, y)
              return (
              <li key={y.chave}>
                <span className="pd-txt">
                  {ly ? (
                    <a className="pd-link" href={ly} target="_blank" rel="noopener noreferrer" title="Abrir o caderno em outra aba">
                      <b>{y.titulo}</b>
                    </a>
                  ) : (
                    <b>{y.titulo}</b>
                  )}
                  <small>{y.detalhe}</small>
                  <TemposDoItem x={y} linhas={linhas} pequeno />
                </span>
                <span className="pd-min">{y.minutos} min</span>
                {ly && (
                  <a className="pd-abrir" href={ly} target="_blank" rel="noopener noreferrer" aria-label={`${rotuloDoLink(estado, y)}: ${y.titulo}`} title={rotuloDoLink(estado, y)}>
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
          {resto.length > depois && <p className="discreto pd-mais">e mais {resto.length - depois} na fila de hoje</p>}
        </div>
      )}
    </section>
  )
}
