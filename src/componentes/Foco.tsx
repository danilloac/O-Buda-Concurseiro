import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fmtRelogio, minutosEstudados, mostrador, pausaTotalMs, progresso, type ModoFoco, type Relogio } from '../dominio/foco'
import type { TipoFoco } from '../dominio/focoSessao'
import type { SituacaoAviso } from './avisoFoco'
import type { AparenciaFoco, PrefsFoco } from './focoPrefs'
import { IconeAlvo, IconeCheck, IconeLapis, IconeNota, IconePausa, IconePlay } from './Icones'
import { useAparencia } from './Tema'

export interface TelaFoco {
  titulo: string // matéria ou caderno
  assunto: string // assunto/tópico ou o que está sendo feito
  tipo: string // tipo de atividade: questões, revisão, erros...
  objetivo: string // objetivo mensurável da sessão
  /** Tipos de estudo entre os quais a sessão pode trocar (vazio: não dá para trocar). */
  tipos?: { id: TipoFoco; nome: string }[]
  tipoAtual?: TipoFoco
  relogio: Relogio
  aviso: string | null // "Fim do foco: hora da pausa" etc.
  /** Minutos já registrados hoje neste objetivo, antes desta janela (microjanelas somam). */
  feitoAntes: number
  /** Há matéria para guardar o "Parei em"? */
  temMateria: boolean
  pareiAtual: string
}

interface Props {
  foco: TelaFoco
  prefs: PrefsFoco
  mudarPrefs: (p: Partial<PrefsFoco>) => void
  tocar: () => void // iniciar / pausar / retomar
  concluir: () => void
  zerar: () => void
  minimizar: () => void
  /** Janela flutuante fora do app (só onde o navegador deixa). */
  flutuar?: { aberto: boolean; alternar: () => void }
  notas: () => void
  descartar: () => void
  trocarModo: (m: ModoFoco) => void
  ajustar: (campo: 'alvoMin' | 'focoMin' | 'pausaMin', delta: number) => void
  salvarParei: (texto: string) => void
  /** Troca o tipo de estudo da sessão; o relógio segue e o tempo é registrado no tipo escolhido. */
  mudarTipo: (tipo: TipoFoco) => void
  telaAcesa: boolean
  avisoSistema: SituacaoAviso
  ativarAviso: () => void
}

const MODOS: { id: ModoFoco; nome: string }[] = [
  { id: 'cronometro', nome: 'Cronômetro' },
  { id: 'timer', nome: 'Timer' },
  { id: 'pomodoro', nome: 'Pomodoro' },
]

const APARENCIAS: { id: AparenciaFoco; nome: string }[] = [
  { id: 'seguir', nome: 'Como o app' },
  { id: 'claro', nome: 'Claro' },
  { id: 'escuro', nome: 'Escuro' },
]

const R = 118 // raio do anel
const C = 2 * Math.PI * R

/** Minutos a partir de milissegundos, para os contadores de estudo e pausa (mm:ss ou h:mm:ss). */
const texto = (ms: number) => fmtRelogio(ms)

/** Modo foco em tela cheia, sem menus nem gráficos: matéria, assunto, relógio em anel, objetivo, Pausar e Concluir. */
export function ModoFocoTela({ foco, prefs, mudarPrefs, tocar, concluir, zerar, minimizar, flutuar, notas, descartar, trocarModo, ajustar, salvarParei, mudarTipo, telaAcesa, avisoSistema, ativarAviso }: Props) {
  const r = foco.relogio
  const { paleta } = useAparencia()
  const [confirmar, setConfirmar] = useState(false)
  const [ajustes, setAjustes] = useState(false)
  const [parei, setParei] = useState<string | null>(null) // null = campo fechado
  const [trocaTipo, setTrocaTipo] = useState(false)
  const [anotado, setAnotado] = useState(false)
  const [agora, setAgora] = useState(() => Date.now())
  const caixa = useRef<HTMLDivElement>(null)
  const m = mostrador(r)
  const min = minutosEstudados(r)
  const parado = !r.rodando
  const vazio = r.estudoMs < 1000
  const naPausaDoBloco = r.modo === 'pomodoro' && r.fase === 'pausa'
  const pausaMs = pausaTotalMs(r, agora)
  const pct = Math.round(progresso(r) * 100)
  const somaHoje = foco.feitoAntes + min
  const metaMin = r.alvoMin

  useEffect(() => {
    caixa.current?.focus()
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = antes
    }
  }, [])

  // O contador de pausa anda mesmo com o relógio parado.
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null
      if (alvo && ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)) return
      if (e.key === 'Escape') minimizar()
      else if (e.key === ' ' && !(alvo && alvo.tagName === 'BUTTON')) {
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
      if (vazio && parado && r.ciclos === 0) return 'Pronto para começar'
      const fase = naPausaDoBloco ? 'Pausa do bloco: levante, beba água' : `Foco, bloco ${r.ciclos + 1}`
      return parado ? `${fase} (pausado)` : fase
    }
    if (vazio && parado) return 'Pronto para começar'
    if (m.extra) return parado ? 'Meta cumprida (pausado)' : 'Meta cumprida, tempo extra'
    return parado ? 'Pausado' : 'Estudando'
  })()

  const rotuloPlay = parado ? (vazio && r.ciclos === 0 ? 'Iniciar' : 'Retomar') : 'Pausar'
  const subRelogio =
    r.modo === 'timer' ? `de ${r.alvoMin} min` : r.modo === 'cronometro' ? `estudados · meta ${r.alvoMin} min` : naPausaDoBloco ? `pausa de ${r.pausaMin} min` : `foco de ${r.focoMin} min`
  const sobreposto = prefs.aparencia !== 'seguir'

  return (
    <div
      className={`foco${naPausaDoBloco ? ' pausa' : ''}`}
      data-paleta={sobreposto ? paleta : undefined}
      data-theme={sobreposto ? (prefs.aparencia === 'escuro' ? 'dark' : 'light') : undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby="foco-titulo"
      tabIndex={-1}
      ref={caixa}
    >
      <div className="foco-topo">
        <button type="button" className="foco-icone" onClick={minimizar} aria-label="Voltar ao app: o relógio continua" title="Voltar (Esc)">
          <span aria-hidden="true">‹</span>
        </button>
        <span className="foco-marca">Modo foco</span>
        <span className="foco-acoes">
        {flutuar && (
          <button type="button" className="foco-icone foco-flutuar" onClick={flutuar.alternar} aria-pressed={flutuar.aberto} aria-label={flutuar.aberto ? 'Fechar o relógio flutuante' : 'Relógio flutuante sobre outros apps'} title="Relógio flutuante sobre outros apps">
            <span aria-hidden="true">⧉</span>
          </button>
        )}
        <button type="button" className="foco-icone" onClick={notas} aria-label="Anotações" title="Anotações">
          <IconeNota />
        </button>
        </span>
      </div>

      <div className="foco-meio">
        <h2 id="foco-titulo" className="foco-titulo">
          {foco.titulo}
        </h2>
        {foco.assunto && <div className="foco-detalhe">{foco.assunto}</div>}
        <span className="foco-tipo">{foco.tipo}</span>

        <div className="foco-anel">
          <svg viewBox="0 0 260 260" aria-hidden="true">
            <circle className="foco-anel-fundo" cx="130" cy="130" r={R} />
            <circle className="foco-anel-valor" cx="130" cy="130" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 130 130)" />
          </svg>
          <button type="button" className="foco-anel-centro foco-anel-toque" onClick={tocar} aria-label={`${rotuloPlay} o relógio`} title={`Toque para ${rotuloPlay.toLowerCase()}`}>
            <div className={`foco-relogio${m.extra ? ' extra' : ''}`} role="timer" aria-label={`${m.extra ? 'Tempo extra' : 'Tempo'} ${fmtRelogio(m.ms)}`}>
              {m.extra ? '+' : ''}
              {fmtRelogio(m.ms)}
            </div>
            <div className="foco-sub">{subRelogio}</div>
          </button>
        </div>

        <div className={`foco-situacao${foco.aviso ? ' alerta' : ''}`} aria-live="polite">
          {situacao}
        </div>
        <div className="foco-contadores" aria-label="Tempo de estudo e de pausa, contados separados">
          <span>
            Estudo <b>{texto(r.estudoMs)}</b>
          </span>
          <span>
            Pausa <b>{texto(pausaMs)}</b>
          </span>
        </div>

        <div className="foco-objetivo">
          <span className="foco-objetivo-ic">
            <IconeAlvo />
          </span>
          <div>
            <small>Objetivo da sessão</small>
            <strong>{foco.objetivo}</strong>
            {(foco.tipos?.length ?? 0) > 1 && (
              <>
                <button type="button" className="foco-link foco-obj-editar" aria-expanded={trocaTipo} onClick={() => setTrocaTipo((v) => !v)}>
                  <IconeLapis /> {trocaTipo ? 'Fechar' : 'Mudar o tipo de estudo'}
                </button>
                {trocaTipo && (
                  <div className="segmentado foco-tipos" role="radiogroup" aria-label="Tipo de estudo">
                    {foco.tipos!.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={foco.tipoAtual === t.id}
                        onClick={() => {
                          if (foco.tipoAtual !== t.id) mudarTipo(t.id)
                          setTrocaTipo(false)
                        }}
                      >
                        {t.nome}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            {(foco.feitoAntes > 0 || min > 0) && (
              <small className="foco-soma">
                {foco.feitoAntes > 0
                  ? `Hoje neste objetivo: ${foco.feitoAntes} min antes + ${min} agora = ${somaHoje} min`
                  : `Nesta janela: ${min} de ${metaMin} min`}
              </small>
            )}
          </div>
        </div>

        <div className="foco-zerar">
          <button type="button" className="foco-link" onClick={zerar} disabled={vazio && pausaMs < 1000}>
            Zerar o relógio
          </button>
        </div>

        <div className="foco-botoes">
          <button type="button" className="foco-pausar" onClick={tocar}>
            {parado ? <IconePlay /> : <IconePausa />} {rotuloPlay}
          </button>
          <button type="button" className="foco-concluir" onClick={concluir} disabled={min < 1} title={min < 1 ? 'Estude pelo menos 1 minuto para concluir' : 'Salvar e fechar o foco'}>
            <IconeCheck /> Concluir
          </button>
        </div>

        <div className="foco-extras">
          {foco.temMateria && (
            <button type="button" className="foco-link" aria-expanded={parei !== null} onClick={() => setParei((v) => (v === null ? foco.pareiAtual : null))}>
              <IconeLapis /> Anotar onde parei
            </button>
          )}
          <button type="button" className="foco-link" aria-expanded={ajustes} onClick={() => setAjustes((v) => !v)}>
            {ajustes ? 'Fechar ajustes' : 'Ajustes do foco'}
          </button>
        </div>

        {parei !== null && (
          <form
            className="foco-parei"
            onSubmit={(e) => {
              e.preventDefault()
              salvarParei(parei)
              setAnotado(true)
              window.setTimeout(() => setAnotado(false), 2500)
            }}
          >
            <label>
              <span>Parei em</span>
              <input value={parei} maxLength={80} onChange={(e) => setParei(e.target.value)} placeholder="Ex.: cap. 3, art. 54, questão 12" autoComplete="off" />
            </label>
            <button type="submit" className="foco-pequeno">
              Anotar
            </button>
            <span className="foco-ok" role="status">
              {anotado ? 'Anotado' : ''}
            </span>
          </form>
        )}

        {ajustes && (
          <div className="foco-ajustes">
            <div className="foco-ajuste-linha">
              <span>Relógio</span>
              <div className="segmentado foco-modos" role="radiogroup" aria-label="Modo do relógio">
                {MODOS.map((x) => (
                  <button key={x.id} type="button" role="radio" aria-checked={r.modo === x.id} onClick={() => trocarModo(x.id)}>
                    {x.nome}
                  </button>
                ))}
              </div>
            </div>
            {r.modo !== 'pomodoro' && (
              <div className="foco-ajuste-linha">
                <span>Meta da sessão</span>
                <Passo valor={r.alvoMin} rotulo="meta" menos={() => ajustar('alvoMin', -1)} mais={() => ajustar('alvoMin', 1)} passo={1} />
              </div>
            )}
            {r.modo === 'pomodoro' && (
              <>
                <div className="foco-ajuste-linha">
                  <span>Foco de cada bloco</span>
                  <Passo valor={r.focoMin} rotulo="foco" menos={() => ajustar('focoMin', -5)} mais={() => ajustar('focoMin', 5)} passo={5} />
                </div>
                <div className="foco-ajuste-linha">
                  <span>Pausa entre blocos</span>
                  <Passo valor={r.pausaMin} rotulo="pausa" menos={() => ajustar('pausaMin', -1)} mais={() => ajustar('pausaMin', 1)} passo={1} />
                </div>
              </>
            )}
            <div className="foco-ajuste-linha">
              <span>Aparência do foco</span>
              <div className="segmentado foco-modos" role="radiogroup" aria-label="Aparência do foco">
                {APARENCIAS.map((x) => (
                  <button key={x.id} type="button" role="radio" aria-checked={prefs.aparencia === x.id} onClick={() => mudarPrefs({ aparencia: x.id })}>
                    {x.nome}
                  </button>
                ))}
              </div>
            </div>
            <label className="alternar">
              <input type="checkbox" checked={prefs.aviso} onChange={(e) => mudarPrefs({ aviso: e.target.checked })} />
              <span>Avisar quando o tempo chegar ao fim (nunca encerra sozinho)</span>
            </label>
            <label className="alternar">
              <input type="checkbox" checked={prefs.som} disabled={!prefs.aviso} onChange={(e) => mudarPrefs({ som: e.target.checked })} />
              <span>Tocar um bipe junto do aviso (desligado até você ligar)</span>
            </label>
            <div className="foco-ajuste-acoes">
              <button type="button" className="foco-pequeno" onClick={() => (vazio ? descartar() : setConfirmar(true))}>
                Encerrar sem salvar
              </button>
            </div>
          </div>
        )}

        {confirmar && (
          <div className="foco-confirmar" role="alertdialog" aria-label="Encerrar sem salvar?">
            <span>Encerrar sem salvar {min > 0 ? `${min} min de estudo` : 'o tempo'}? Dá para concluir agora e salvar o que fez.</span>
            <div>
              <button type="button" className="foco-pequeno" onClick={() => setConfirmar(false)}>
                Voltar
              </button>
              <button type="button" className="foco-pequeno" onClick={descartar}>
                Encerrar sem salvar
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="foco-rodape">
        <span className="so-teclado">Espaço pausa e retoma · Esc volta ao app · </span>
        {telaAcesa ? 'A tela fica acesa enquanto o relógio corre. ' : ''}O tempo continua mesmo se você trocar de aba. A pausa não entra no tempo da matéria.
        {prefs.aviso && avisoSistema === 'ligado' && ' Ao fim do tempo, o aparelho avisa por notificação se o app estiver em segundo plano.'}
        {prefs.aviso && avisoSistema === 'pergunta' && (
          <>
            {' '}
            <button type="button" className="foco-link-pequeno" onClick={ativarAviso}>
              Ativar aviso por notificação
            </button>
          </>
        )}
        {prefs.aviso && avisoSistema === 'bloqueado' && ' As notificações estão bloqueadas neste navegador: libere nas configurações do site para ser avisado com a tela apagada.'}
        {prefs.aviso && avisoSistema === 'indisponivel' && ' Este navegador não mostra notificações: deixe o app aberto e a tela acesa para ver o aviso.'}
      </p>
    </div>
  )
}

function Passo({ valor, rotulo, menos, mais, passo }: { valor: number; rotulo: string; menos: () => void; mais: () => void; passo: number }) {
  return (
    <div className="passo">
      <BotaoRepete rotulo={`Menos ${passo} min de ${rotulo}`} acao={menos}>
        −
      </BotaoRepete>
      <output>{valor} min</output>
      <BotaoRepete rotulo={`Mais ${passo} min de ${rotulo}`} acao={mais}>
        +
      </BotaoRepete>
    </div>
  )
}

/** Botão que repete enquanto está segurado (e acelera): um toque muda 1 passo, segurar corre rápido. */
function BotaoRepete({ rotulo, acao, children }: { rotulo: string; acao: () => void; children: ReactNode }) {
  const acaoRef = useRef(acao)
  acaoRef.current = acao
  const timer = useRef<number | null>(null)
  const parar = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => parar, [])
  const iniciar = () => {
    parar()
    acaoRef.current()
    let n = 0
    const passo = () => {
      acaoRef.current()
      n++
      timer.current = window.setTimeout(passo, n > 15 ? 40 : n > 6 ? 80 : 150)
    }
    timer.current = window.setTimeout(passo, 400)
  }
  return (
    <button
      type="button"
      aria-label={rotulo}
      onPointerDown={(ev) => {
        ev.preventDefault()
        iniciar()
      }}
      onPointerUp={parar}
      onPointerLeave={parar}
      onPointerCancel={parar}
      onKeyDown={(ev) => {
        if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) acaoRef.current()
        if (ev.key === 'Enter' || ev.key === ' ') ev.preventDefault()
      }}
      onContextMenu={(ev) => ev.preventDefault()}
    >
      {children}
    </button>
  )
}

const CHAVE_POS = 'buda:pilula-pos:v1'
type Pos = { x: number; y: number }
const lerPos = (): Pos | null => {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE_POS) ?? 'null')
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null
  } catch {
    return null
  }
}

/** Pílula do relógio minimizado: aparece em qualquer tela; toque para voltar, arraste para posicionar (a posição fica guardada). */
export function PilulaFoco({ foco, abrir, dispensar }: { foco: TelaFoco; abrir: () => void; dispensar: () => void }) {
  const m = mostrador(foco.relogio)
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<Pos | null>(lerPos)
  const arrasto = useRef<{ dx: number; dy: number; x0: number; y0: number; moveu: boolean } | null>(null)
  const caber = (p: Pos): Pos => {
    const el = ref.current
    const w = el?.offsetWidth ?? 120
    const h = el?.offsetHeight ?? 48
    return { x: Math.max(8, Math.min(window.innerWidth - w - 8, p.x)), y: Math.max(8, Math.min(window.innerHeight - h - 8, p.y)) }
  }
  useEffect(() => {
    const r = () => setPos((p) => (p ? caber(p) : p))
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [])
  return (
    <button
      ref={ref}
      type="button"
      className={`pilula-foco${foco.relogio.rodando ? ' rodando' : ''}${pos ? ' solta' : ''}`}
      style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined}
      onClick={() => {
        if (arrasto.current?.moveu) return
        abrir()
      }}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        arrasto.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moveu: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const a = arrasto.current
        if (!a) return
        if (!a.moveu && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 6) return
        a.moveu = true
        setPos(caber({ x: e.clientX - a.dx, y: e.clientY - a.dy }))
      }}
      onPointerUp={() => {
        if (arrasto.current?.moveu) {
          setPos((p) => {
            if (p) localStorage.setItem(CHAVE_POS, JSON.stringify(p))
            return p
          })
          // o clique que vem logo depois do arrasto não deve abrir o foco
          const a = arrasto.current
          window.setTimeout(() => {
            if (arrasto.current === a) arrasto.current = null
          }, 0)
        } else arrasto.current = null
      }}
      onPointerCancel={() => (arrasto.current = null)}
      aria-label={`Voltar ao modo foco: ${foco.titulo}`}
      title="Toque para abrir; arraste para mover"
    >
      <span className="pf-ponto" aria-hidden="true" />
      <span className="pf-tempo">
        {m.extra ? '+' : ''}
        {fmtRelogio(m.ms)}
      </span>
      <span className="pf-nome" data-vl-ignorar="nome do usuario: ate 2 linhas na pilula; o nome inteiro fica no aria-label e na tela do foco">{foco.titulo}</span>
      <span
        role="button"
        tabIndex={0}
        className="pf-fechar"
        aria-label={`Tirar o relógio de ${foco.titulo}`}
        title="Tirar o relógio"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          dispensar()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            dispensar()
          }
        }}
      >
        ×
      </span>
    </button>
  )
}
