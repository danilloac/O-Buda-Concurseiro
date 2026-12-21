import { useEffect, useRef, useState } from 'react'
import { fmtRelogio, minutosEstudados, mostrador, progresso, type ModoFoco, type Relogio } from '../dominio/foco'
import type { SituacaoAviso } from './avisoFoco'
import { IconeNota, IconeMinimizar, IconePausa, IconePlay, IconeRelogio, IconeZerar } from './Icones'

export interface TelaFoco {
  titulo: string
  detalhe: string
  relogio: Relogio
  aviso: string | null // "Fim do foco: hora da pausa" etc.
}

interface Props {
  foco: TelaFoco
  tocar: () => void // iniciar / pausar
  zerar: () => void
  salvar: () => void
  minimizar: () => void
  notas: () => void
  descartar: () => void
  trocarModo: (m: ModoFoco) => void
  ajustar: (campo: 'alvoMin' | 'focoMin' | 'pausaMin', delta: number) => void
  telaAcesa: boolean
  avisoSistema: SituacaoAviso
  ativarAviso: () => void
}

const MODOS: { id: ModoFoco; nome: string }[] = [
  { id: 'cronometro', nome: 'Cronômetro' },
  { id: 'timer', nome: 'Timer' },
  { id: 'pomodoro', nome: 'Pomodoro' },
]

/** Modo foco em tela cheia: relógio grande, um botão principal e salvar no fim. */
export function ModoFocoTela({ foco, tocar, zerar, salvar, minimizar, notas, descartar, trocarModo, ajustar, telaAcesa, avisoSistema, ativarAviso }: Props) {
  const r = foco.relogio
  const [confirmar, setConfirmar] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const m = mostrador(r)
  const min = minutosEstudados(r)
  const pct = Math.round(progresso(r) * 100)
  const parado = !r.rodando
  const vazio = r.estudoMs < 1000

  useEffect(() => {
    caixa.current?.focus()
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = antes
    }
  }, [])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null
      if (alvo && ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)) return
      if (e.key === 'Escape') minimizar()
      else if (e.key === ' ') {
        e.preventDefault()
        tocar()
      }
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [minimizar, tocar])

  const situacao = (() => {
    if (foco.aviso) return foco.aviso
    if (r.modo === 'pomodoro') {
      if (vazio && parado) return 'Pronto para começar'
      const fase = r.fase === 'foco' ? `Foco · bloco ${r.ciclos + 1}` : 'Pausa: levante, beba água'
      return parado ? `${fase} · pausado` : fase
    }
    if (vazio && parado) return 'Pronto para começar'
    if (m.extra) return parado ? 'Meta cumprida · pausado' : 'Meta cumprida · tempo extra'
    return parado ? 'Pausado' : 'Estudando'
  })()

  return (
    <div className={`foco${r.modo === 'pomodoro' && r.fase === 'pausa' ? ' pausa' : ''}`} role="dialog" aria-modal="true" aria-labelledby="foco-titulo" tabIndex={-1} ref={caixa}>
      <div className="foco-topo">
        <button type="button" className="foco-icone" onClick={minimizar} aria-label="Minimizar e continuar navegando" title="Minimizar (Esc)">
          <IconeMinimizar />
        </button>
        <div className="segmentado foco-modos" role="radiogroup" aria-label="Modo do relógio">
          {MODOS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={r.modo === x.id} onClick={() => trocarModo(x.id)}>
              {x.nome}
            </button>
          ))}
        </div>
        <button type="button" className="foco-icone foco-notas" onClick={notas} aria-label="Anotações" title="Anotações">
          <IconeNota />
        </button>
        <button
          type="button"
          className="foco-icone"
          aria-label="Fechar o modo foco"
          onClick={() => (vazio ? descartar() : setConfirmar(true))}
        >
          ×
        </button>
      </div>

      <div className="foco-meio">
        <div className="foco-sobre">Você está estudando</div>
        <h2 id="foco-titulo" className="foco-titulo">
          {foco.titulo}
        </h2>
        {foco.detalhe && <div className="foco-detalhe">{foco.detalhe}</div>}
        <div className="foco-meta">
          <div className="barra" aria-hidden="true">
            <span style={{ width: `${Math.min(100, (r.estudoMs / (r.alvoMin * 60000)) * 100)}%` }} />
          </div>
          <span>
            {min} de {r.alvoMin} min da sessão
          </span>
        </div>

        <div className={`foco-situacao${foco.aviso ? ' alerta' : ''}`} aria-live="polite">
          {situacao}
        </div>
        <div className={`foco-relogio${m.extra ? ' extra' : ''}`} role="timer" aria-label={`${m.extra ? 'Tempo extra' : 'Tempo'} ${fmtRelogio(m.ms)}`}>
          {m.extra ? '+' : ''}
          {fmtRelogio(m.ms)}
        </div>
        <div className="foco-trilho" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>

        {parado && vazio && r.modo === 'timer' && (
          <div className="foco-ajuste">
            <span>Meta da sessão</span>
            <div className="passo">
              <button type="button" aria-label="Menos 5 minutos" onClick={() => ajustar('alvoMin', -5)}>
                −
              </button>
              <output>{r.alvoMin} min</output>
              <button type="button" aria-label="Mais 5 minutos" onClick={() => ajustar('alvoMin', 5)}>
                +
              </button>
            </div>
          </div>
        )}
        {parado && vazio && r.modo === 'pomodoro' && (
          <div className="foco-ajuste">
            <span>Foco</span>
            <div className="passo">
              <button type="button" aria-label="Menos 5 minutos de foco" onClick={() => ajustar('focoMin', -5)}>
                −
              </button>
              <output>{r.focoMin} min</output>
              <button type="button" aria-label="Mais 5 minutos de foco" onClick={() => ajustar('focoMin', 5)}>
                +
              </button>
            </div>
            <span>Pausa</span>
            <div className="passo">
              <button type="button" aria-label="Menos 1 minuto de pausa" onClick={() => ajustar('pausaMin', -1)}>
                −
              </button>
              <output>{r.pausaMin} min</output>
              <button type="button" aria-label="Mais 1 minuto de pausa" onClick={() => ajustar('pausaMin', 1)}>
                +
              </button>
            </div>
          </div>
        )}

        <div className="foco-botoes">
          <button type="button" className="foco-sec" onClick={zerar} disabled={vazio}>
            <span className="foco-sec-ic">
              <IconeZerar />
            </span>
            Zerar
          </button>
          <button type="button" className="foco-play" onClick={tocar} aria-label={parado ? (vazio ? 'Iniciar' : 'Continuar') : 'Pausar'}>
            {parado ? <IconePlay /> : <IconePausa />}
          </button>
          <button type="button" className="foco-sec" onClick={salvar} disabled={min < 1}>
            <span className="foco-sec-ic">
              <IconeRelogio />
            </span>
            Salvar
          </button>
        </div>
        <div className="foco-rotulo-play">{parado ? (vazio ? 'Iniciar' : 'Continuar') : 'Pausar'}</div>

        {confirmar && (
          <div className="foco-confirmar" role="alertdialog" aria-label="Descartar o tempo?">
            <span>Sair sem salvar {min > 0 ? `${min} min` : 'o tempo'}?</span>
            <button type="button" className="botao secundario pequeno" onClick={() => setConfirmar(false)}>
              Continuar estudando
            </button>
            <button type="button" className="botao perigo pequeno" onClick={descartar}>
              Descartar
            </button>
          </div>
        )}
      </div>

      <p className="foco-rodape">
        <span className="so-teclado">Espaço inicia e pausa · Esc minimiza · </span>
        {telaAcesa ? 'A tela fica acesa enquanto o relógio corre. ' : ''}O tempo continua mesmo se você trocar de aba.
        {avisoSistema === 'ligado' && ' Ao fim do foco, o aparelho avisa por notificação se o app estiver em segundo plano.'}
        {avisoSistema === 'pergunta' && (
          <>
            {' '}
            <button type="button" className="link-discreto" onClick={ativarAviso}>
              Ativar aviso por notificação
            </button>
          </>
        )}
        {avisoSistema === 'bloqueado' && ' As notificações estão bloqueadas neste navegador: libere nas configurações do site para ser avisado com a tela apagada.'}
        {avisoSistema === 'indisponivel' && ' Este navegador não mostra notificações: deixe o app aberto e a tela acesa para ouvir o aviso.'}
      </p>
    </div>
  )
}

/** Pílula do relógio minimizado: aparece em qualquer tela; toque para voltar. */
export function PilulaFoco({ foco, abrir }: { foco: TelaFoco; abrir: () => void }) {
  const m = mostrador(foco.relogio)
  return (
    <button type="button" className={`pilula-foco${foco.relogio.rodando ? ' rodando' : ''}`} onClick={abrir} aria-label={`Voltar ao modo foco: ${foco.titulo}`}>
      <span className="pf-ponto" aria-hidden="true" />
      <span className="pf-tempo">
        {m.extra ? '+' : ''}
        {fmtRelogio(m.ms)}
      </span>
      <span className="pf-nome">{foco.titulo}</span>
    </button>
  )
}
