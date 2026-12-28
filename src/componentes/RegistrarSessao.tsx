import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useEstado } from '../dados/Estado'
import { desfazer } from '../dados/sincronia'
import { dataCurta, hojeISO } from '../dominio/datas'
import { sugestoesDeTopico } from '../dominio/edital'
import { faixaDaParte, linhasDoGiro, metaEmDestaque, resumoDoGiro } from '../dominio/giro'
import { TresTempos } from './TresTempos'
import { fmtPct, registrar, validar } from '../dominio/log'
import { noGiroAtual, registrarSessao } from '../dominio/sessoes'
import { agendarAutomatico, agendarRevisoes, concluirPelaSessao } from '../dominio/agendadas'
import * as Rel from '../dominio/foco'
import { definirPareiEm, MAX_PAREI_EM, pareiEmDe } from '../dominio/pareiEm'
import type { EstadoApp, MarcacaoMateria } from '../dominio/tipos'
import { ModoFocoTela, PilulaFoco, type TelaFoco } from './Foco'
import { IconePlay } from './Icones'
import { PainelNotas } from './Notas'
import { mostrarAviso, pedirAviso, situacaoDoAviso, type SituacaoAviso } from './avisoFoco'
import { useAoAbrir } from './useAoAbrir'

export type Parte = keyof MarcacaoMateria
/** O que abrir já escolhido: uma matéria (e a parte), o caderno de erros ou "revisão" sem matéria. */
export interface Preset {
  alvo?: string // id da matéria, 'erros' ou 'revisao'
  parte?: Parte
  minutos?: number
  origem?: 'foco'
  /** Texto do card "Próximo estudo" (tópico de revisão etc.), mostrado no modo foco. */
  detalhe?: string
  /** Tópico já preenchido (revisão vinda da fila do dia). */
  topico?: string
}

interface Ctx {
  /** Abre a folha "Registrar estudo". */
  abrir: (p?: Preset) => void
  /** Abre o modo foco (cronômetro/timer/pomodoro) já com a matéria. */
  iniciar: (p?: Preset) => void
  /** Há um relógio aberto (rodando ou pausado)? */
  focoAberto: boolean
  /** Abre as anotações rápidas (de uma matéria ou a geral). */
  abrirNotas: (materiaId?: string) => void
  /** Faz a mudança na hora e mostra "Desfazer" por 10 s, em vez de perguntar "tem certeza?". */
  comDesfazer: (texto: string, mudar: (e: EstadoApp) => EstadoApp) => void
}
const SessaoCtx = createContext<Ctx>({ abrir: () => {}, iniciar: () => {}, focoAberto: false, abrirNotas: () => {}, comDesfazer: () => {} })
export const useRegistrarSessao = () => useContext(SessaoCtx)

const CHIPS = [15, 25, 30, 45, 60, 90]
const CHAVE_FOCO = 'buda:foco:v1'
const CHAVE_POMODORO = 'buda:pomodoro:v1'

interface Foco {
  preset: Preset
  relogio: Rel.Relogio
  minimizado: boolean
  salvando: boolean // folha aberta para salvar o tempo
}

function lerJSON<T>(chave: string): T | null {
  try {
    const b = localStorage.getItem(chave)
    return b ? (JSON.parse(b) as T) : null
  } catch {
    return null
  }
}
function gravarJSON(chave: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(chave)
    else localStorage.setItem(chave, JSON.stringify(v))
  } catch {
    /* ignora */
  }
}

/** Nome e detalhe do que está sendo estudado, para o modo foco. */
export function descrever(estado: EstadoApp, p: Preset): { titulo: string; detalhe: string } {
  if (p.alvo === 'erros') return { titulo: 'Caderno de erros', detalhe: p.detalhe ?? 'Todas as matérias' }
  const m = estado.materias.find((x) => x.id === p.alvo)
  if (!m) return { titulo: 'Revisão de teoria', detalhe: p.detalhe ?? '' }
  const parte = p.parte === 'revisao' ? 'Revisão de teoria' : p.parte === 'aula' ? 'Aula/Áudio' : m.temCauda ? (p.parte === 'cauda' ? 'Questões dos ramos' : 'Questões da raiz') : 'Questões inéditas'
  return { titulo: m.nome, detalhe: p.detalhe ? `${parte} · ${p.detalhe}` : parte }
}

/** Bipe curto pelo Web Audio (sem arquivo de som). */
function bipar(vezes = 2) {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    const ctx = new Ctor()
    for (let i = 0; i < vezes; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 880
      o.connect(g)
      g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.35
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
      o.start(t)
      o.stop(t + 0.3)
    }
    window.setTimeout(() => ctx.close(), vezes * 400 + 200)
  } catch {
    /* sem som */
  }
  navigator.vibrate?.([200, 100, 200])
}

const TITULO_AVISO: Record<Rel.EventoFoco, string> = {
  'fim-timer': 'Meta da sessão cumprida',
  'fim-foco': 'Fim do foco',
  'fim-pausa': 'Fim da pausa',
}

const AVISOS: Record<Rel.EventoFoco, string> = {
  'fim-timer': 'Meta da sessão cumprida! Salve ou continue no tempo extra.',
  'fim-foco': 'Fim do bloco de foco: hora da pausa.',
  'fim-pausa': 'Fim da pausa: de volta ao foco.',
}

/** Provedor do botão "Registrar estudo" e do modo foco, disponíveis em qualquer tela. */
export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<Preset | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; desfazer: (e: EstadoApp) => EstadoApp } | null>(null)
  const [foco, setFoco] = useState<Foco | null>(() => {
    const f = lerJSON<Foco>(CHAVE_FOCO)
    return f ? { ...f, minimizado: true, salvando: false } : null
  })
  const [alerta, setAlerta] = useState<string | null>(null)
  const [telaAcesa, setTelaAcesa] = useState(false)
  const [avisoSistema, setAvisoSistema] = useState<SituacaoAviso>(situacaoDoAviso)
  const { estado, atualizar, lerEstado } = useEstado()
  const abrir = useCallback((p: Preset = {}) => setPreset(p), [])
  const comDesfazer = useCallback(
    (texto: string, mudar: (e: EstadoApp) => EstadoApp) => {
      const anterior = lerEstado()
      atualizar(mudar)
      setAviso({ texto, desfazer: desfazer(anterior, lerEstado()) })
    },
    [atualizar, lerEstado],
  )
  const [notas, setNotas] = useState<string | null>(null)
  const abrirNotas = useCallback((m?: string) => setNotas(m ?? 'geral'), [])

  // Persistência do relógio: recarregar a página não perde o tempo.
  useEffect(() => gravarJSON(CHAVE_FOCO, foco), [foco])

  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso(null), 10000)
    return () => window.clearTimeout(t)
  }, [aviso])

  useEffect(() => {
    if (!alerta) return
    const t = window.setTimeout(() => setAlerta(null), 8000)
    return () => window.clearTimeout(t)
  }, [alerta])

  const iniciar = useCallback(
    (p: Preset = {}) => {
      setPreset(null)
      setFoco((atual) => {
        if (atual) return { ...atual, minimizado: false } // já tem um relógio: volta para ele
        const pomo = lerJSON<{ focoMin: number; pausaMin: number }>(CHAVE_POMODORO)
        const alvo = p.minutos && p.minutos > 0 ? p.minutos : 30
        return { preset: p, relogio: Rel.novoRelogio(alvo, pomo?.focoMin ?? 25, pomo?.pausaMin ?? 5), minimizado: false, salvando: false }
      })
    },
    [],
  )

  const rodando = !!foco?.relogio.rodando
  const focoRef = useRef(foco)
  focoRef.current = foco

  // O relógio anda a cada meio segundo enquanto roda (a conta é por marca de tempo).
  useEffect(() => {
    if (!rodando) return
    const passo = () => {
      const f = focoRef.current
      if (!f?.relogio.rodando) return
      const a = Rel.avancar(f.relogio, Date.now())
      // Só o relógio muda aqui; o resto do estado do foco fica como está.
      setFoco((x) => (x && x.relogio.rodando && x.relogio.ultimoTick === f.relogio.ultimoTick ? { ...x, relogio: a.relogio } : x))
      focoRef.current = { ...f, relogio: a.relogio }
      if (a.eventos.length) {
        const ultimo = a.eventos[a.eventos.length - 1]
        setAlerta(AVISOS[ultimo])
        bipar(ultimo === 'fim-pausa' ? 1 : 2)
        // Com a tela apagada ou em outro app, só a notificação chega até a pessoa.
        if (document.visibilityState !== 'visible') void mostrarAviso(TITULO_AVISO[ultimo], AVISOS[ultimo])
      }
      // Marca o instante exato do próximo fim, para não depender só do intervalo (que o navegador
      // espaça em segundo plano).
      window.clearTimeout(fim.current)
      const ms = Rel.msAteProximoEvento(focoRef.current?.relogio ?? a.relogio)
      if (ms !== null) fim.current = window.setTimeout(passo, ms + 30)
    }
    const fim = { current: undefined as number | undefined }
    passo()
    const t = window.setInterval(passo, 500)
    const voltou = () => {
      if (document.visibilityState === 'visible') passo()
    }
    document.addEventListener('visibilitychange', voltou)
    return () => {
      window.clearInterval(t)
      window.clearTimeout(fim.current)
      document.removeEventListener('visibilitychange', voltou)
    }
  }, [rodando])

  // Tela acesa enquanto o relógio corre (onde o navegador permite).
  useEffect(() => {
    if (!rodando || !('wakeLock' in navigator)) return
    let trava: WakeLockSentinel | null = null
    let ativo = true
    const pedir = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((t) => {
          if (!ativo) t.release()
          else {
            trava = t
            setTelaAcesa(true)
          }
        })
        .catch(() => setTelaAcesa(false))
    }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => {
      ativo = false
      document.removeEventListener('visibilitychange', pedir)
      trava?.release().catch(() => {})
    }
  }, [rodando])

  // Título da aba com o relógio, para ver de outra aba.
  const tituloAba = foco && rodando ? `${Rel.fmtRelogio(Rel.mostrador(foco.relogio).ms)} · ${descrever(estado, foco.preset).titulo}` : null
  useEffect(() => {
    if (!tituloAba) return
    const antes = document.title
    document.title = tituloAba
    return () => {
      document.title = antes
    }
  }, [tituloAba])

  const mudar = useCallback((f: (r: Rel.Relogio) => Rel.Relogio) => setFoco((x) => (x ? { ...x, relogio: f(x.relogio) } : x)), [])
  const tocar = useCallback(() => {
    setAlerta(null)
    // Primeira vez que o relógio dispara: pede a permissão do aviso (precisa de um toque).
    if (situacaoDoAviso() === 'pergunta') void pedirAviso().then(setAvisoSistema)
    mudar((r) => (r.rodando ? Rel.pausar(r, Date.now()) : Rel.iniciar(r, Date.now())))
  }, [mudar])
  const minimizar = useCallback(() => setFoco((x) => (x ? { ...x, minimizado: true } : x)), [])

  const tela: TelaFoco | null = foco ? { ...descrever(estado, foco.preset), relogio: foco.relogio, aviso: alerta } : null

  const ctx = useMemo(() => ({ abrir, iniciar, focoAberto: !!foco, abrirNotas, comDesfazer }), [abrir, iniciar, foco, abrirNotas, comDesfazer])

  return (
    <SessaoCtx.Provider value={ctx}>
      {children}
      {foco && tela && !foco.minimizado && !foco.salvando && (
        <ModoFocoTela
          foco={tela}
          telaAcesa={telaAcesa}
          avisoSistema={avisoSistema}
          ativarAviso={() => void pedirAviso().then(setAvisoSistema)}
          tocar={tocar}
          minimizar={minimizar}
          zerar={() => {
            setAlerta(null)
            mudar(Rel.zerar)
          }}
          notas={() => abrirNotas(foco.preset.alvo && foco.preset.alvo !== 'erros' && foco.preset.alvo !== 'revisao' ? foco.preset.alvo : 'geral')}
          trocarModo={(m) => mudar((r) => Rel.trocarModo(r, m, Date.now()))}
          ajustar={(campo, d) =>
            mudar((r) => {
              const n = { ...r, [campo]: Math.max(campo === 'pausaMin' ? 1 : 5, Math.min(180, r[campo] + d)) }
              if (campo !== 'alvoMin') gravarJSON(CHAVE_POMODORO, { focoMin: n.focoMin, pausaMin: n.pausaMin })
              return n
            })
          }
          descartar={() => {
            setAlerta(null)
            setFoco(null)
          }}
          salvar={() => {
            setAlerta(null)
            setFoco((x) => (x ? { ...x, relogio: Rel.pausar(x.relogio, Date.now()), salvando: true } : x))
            setPreset({ ...foco.preset, minutos: Rel.minutosEstudados(Rel.pausar(foco.relogio, Date.now())), origem: 'foco' })
          }}
        />
      )}
      {foco && tela && foco.minimizado && !preset && <PilulaFoco foco={tela} abrir={() => setFoco((x) => (x ? { ...x, minimizado: false } : x))} />}
      {preset && (
        <Folha
          preset={preset}
          iniciar={iniciar}
          temFoco={!!foco && preset.origem !== 'foco'}
          fechar={() => {
            if (preset.origem === 'foco') setFoco((x) => (x ? { ...x, salvando: false } : x)) // volta para o relógio
            setPreset(null)
          }}
          salvo={(texto, desfazer, continuar) => {
            if (preset.origem === 'foco') setFoco(null)
            if (!continuar) setPreset(null)
            else if (preset.origem === 'foco') setPreset({ ...preset, origem: undefined, minutos: 30 })
            setAviso({ texto, desfazer })
          }}
        />
      )}
      {notas && <PainelNotas key={notas} inicial={notas} fechar={() => setNotas(null)} />}
      {aviso && (
        <div className="toast" role="status">
          <span>✓ {aviso.texto}</span>
          <button
            type="button"
            onClick={() => {
              // Tira só o que este registro pôs, sem apagar o que outro aparelho gravou depois.
              atualizar(aviso.desfazer)
              setAviso(null)
            }}
          >
            Desfazer
          </button>
        </div>
      )}
    </SessaoCtx.Provider>
  )
}

type Quando = 'hoje' | 'ontem' | 'outro'

function ontemISO(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return hojeISO(d)
}

function Folha({
  preset,
  fechar,
  salvo,
  iniciar,
  temFoco,
}: {
  preset: Preset
  fechar: () => void
  salvo: (texto: string, desfazer: (e: EstadoApp) => EstadoApp, continuar: boolean) => void
  iniciar: (p: Preset) => void
  temFoco: boolean
}) {
  const { estado, atualizar, lerEstado } = useEstado()
  const linhas = useMemo(() => linhasDoGiro(estado), [estado])
  const primeiraNaFila = linhas.find((l) => l.naFilaDeRevisao) ?? linhas[0]
  const alvoInicial =
    preset.alvo === 'revisao' ? (primeiraNaFila?.materia.id ?? 'erros') : (preset.alvo ?? linhas.find((l) => l.status === 'a-fazer' || l.status === 'andamento')?.materia.id ?? 'erros')
  const doFoco = preset.origem === 'foco'
  const hoje = hojeISO()
  const ontem = ontemISO()
  const [alvo, setAlvo] = useState(alvoInicial)
  const [parte, setParte] = useState<Parte>(preset.alvo === 'revisao' ? 'revisao' : (preset.parte ?? 'nucleo'))
  const [minutos, setMinutos] = useState(preset.minutos && preset.minutos > 0 ? preset.minutos : doFoco ? 0 : 30)
  const [quando, setQuando] = useState<Quando>('hoje')
  const [outroDia, setOutroDia] = useState(ontem)
  const [comQuestoes, setComQuestoes] = useState(false)
  const [detalhes, setDetalhes] = useState(false)
  // Vindo do relógio: só confere e salva; "Mudar algo" abre o formulário inteiro.
  const [completo, setCompleto] = useState(!doFoco)
  const [topico, setTopico] = useState(preset.topico ?? '')
  const [obs, setObs] = useState('')
  const [parei, setParei] = useState<string | null>(null) // null = não mexeu (mostra o que já está anotado)
  const [resolvidas, setResolvidas] = useState('')
  const [acertos, setAcertos] = useState('')
  const [continuar, setContinuar] = useState(false)
  // Revisões nascem sozinhas (datas pelo desempenho e pela prova); escolher os dias à mão é um ajuste.
  const [agendar, setAgendar] = useState(true)
  const [diasManuais, setDiasManuais] = useState(false)
  const [intervalos, setIntervalos] = useState<number[]>(() => estado.parametros.intervalosRevisao ?? [1, 7, 30, 60])
  const [erro, setErro] = useState<string | null>(null)
  const painel = useRef<HTMLDivElement>(null)

  const linha = linhas.find((l) => l.materia.id === alvo)
  const ehErros = alvo === 'erros'
  const temCauda = !!linha?.materia.temCauda
  const parteValida: Parte = !temCauda && parte === 'cauda' ? 'nucleo' : parte
  const sugestoes = useMemo(() => (linha ? sugestoesDeTopico(estado, linha.materia.id) : []), [estado, linha])
  const data = quando === 'hoje' ? hoje : quando === 'ontem' ? ontem : outroDia
  const foraDoGiro = !!data && !noGiroAtual(estado, data)

  useAoAbrir(painel, fechar, true)

  const situacao = (() => {
    if (foraDoGiro) return `Esse dia é antes do Ciclo ${estado.giro.numero} (começou em ${dataCurta(estado.giro.inicio)}): fica no histórico, sem somar no ciclo.`
    if (ehErros) {
      const r = resumoDoGiro(estado, linhas)
      const f = r.errosFaixa
      if (r.errosMin >= f.maximo) return `Caderno de erros no máximo da semana (${r.errosMin} min).`
      if (r.errosMin >= f.minimo) return `${r.errosMin} min de caderno de erros na semana: mínimo alcançado (${f.minimo} min).`
      return `${r.errosMin} min de caderno de erros na semana. Faltam ${f.minimo - r.errosMin} min para o mínimo.`
    }
    if (!linha) return null
    const m = linha.metas
    if (parteValida === 'revisao') return `${linha.marcacao.revisao} min de revisão nesta matéria na semana.`
    if (parteValida === 'aula') {
      const aula = linha.marcacao.aula ?? 0
      return `${aula} min de aula/áudio na semana. Conta no tempo da matéria (${linha.minutos} de ${m.minimo} min do mínimo), sem mexer na raiz e nos ramos.`
    }
    const feito = parteValida === 'cauda' ? linha.marcacao.cauda : temCauda ? linha.marcacao.nucleo : linha.minutos
    const min = temCauda ? (parteValida === 'cauda' ? m.caudaMin : m.nucleoMin) : m.minimo
    const nome = temCauda ? (parteValida === 'cauda' ? 'dos ramos' : 'da raiz') : ''
    return feito >= min
      ? `Já tem ${feito} min${nome ? ' ' + nome : ''}: mínimo da semana alcançado (${min} min).`
      : `Tem ${feito} min${nome ? ' ' + nome : ''}. Faltam ${min - feito} min para o mínimo da semana.`
  })()

  // Os três tempos da semana da frente escolhida (matéria inteira, núcleo ou cauda).
  // Aula/áudio mostra os da matéria inteira, onde ela conta.
  // Caderno de erros e revisão mostram os da semana inteira (todas as matérias).
  const faixaSituacao = (() => {
    if (foraDoGiro) return null
    if (ehErros || parteValida === 'revisao') {
      const r = resumoDoGiro(estado, linhas)
      return ehErros ? { ...r.errosFaixa, feito: r.errosMin } : { ...r.revisaoFaixa, feito: r.revisaoMin }
    }
    return linha ? faixaDaParte(linha, temCauda && parteValida !== 'aula' ? (parteValida === 'cauda' ? 'cauda' : 'nucleo') : undefined) : null
  })()

  const salvar = () => {
    if (!data || data > hoje) {
      setErro('Escolha uma data até hoje.')
      return
    }
    if (minutos <= 0 && !comQuestoes) {
      setErro('Coloque quantos minutos você estudou.')
      return
    }
    const r =
      comQuestoes && linha
        ? { data, materiaId: linha.materia.id, topico, resolvidas: resolvidas === '' ? NaN : Number(resolvidas), acertos: acertos === '' ? NaN : Number(acertos), obs }
        : null
    if (r) {
      const problema = validar(r)
      if (problema) {
        setErro(problema)
        return
      }
    }
    const anterior = estado
    atualizar((e) => {
      let n = e
      if (minutos > 0)
        n = registrarSessao(n, {
          data,
          materiaId: ehErros ? null : alvo,
          frente: ehErros ? 'erros' : parteValida,
          minutos,
          topico,
          obs,
          origem: doFoco ? 'foco' : 'registro',
        })
      if (r) n = registrar(n, r)
      if (!ehErros && linha && parei !== null && parei.trim()) n = definirPareiEm(n, linha.materia.id, parei, hoje)
      if (!ehErros && linha) {
        if (parteValida === 'revisao') n = concluirPelaSessao(n, linha.materia.id, topico, data, minutos)
        if (agendar && parteValida !== 'revisao') {
          if (diasManuais) n = agendarRevisoes(n, { materiaId: linha.materia.id, topico, estudadoEm: data, intervalos, modo: 'manual' })
          else if (minutos > 0) n = agendarAutomatico(n, { materiaId: linha.materia.id, topico, estudadoEm: data }, hoje)
        }
      }
      return n
    })
    const onde = ehErros
      ? 'no caderno de erros'
      : `em ${linha?.materia.nome}${parteValida === 'revisao' ? ' (revisão)' : parteValida === 'aula' ? ' (aula/áudio)' : temCauda ? ` (${parteValida === 'cauda' ? 'ramos' : 'raiz'})` : ''}`
    const dia = quando === 'hoje' ? '' : quando === 'ontem' ? ' ontem' : ` em ${dataCurta(data)}`
    const partes = [
      minutos > 0 ? `${minutos} min ${onde}${dia}` : '',
      r ? `${r.resolvidas} questões no Log` : '',
      agendar && !ehErros && parteValida !== 'revisao' && (diasManuais ? intervalos.length > 0 : minutos > 0) ? 'revisões agendadas' : '',
    ].filter(Boolean)
    if (continuar) {
      setMinutos(30)
      setResolvidas('')
      setAcertos('')
      setObs('')
      setTopico('')
      setErro(null)
      painel.current?.scrollTo?.({ top: 0 })
    }
    salvo(partes.join(' · '), desfazer(anterior, lerEstado()), continuar)
  }

  const previa = (() => {
    const rs = Number(resolvidas)
    const ac = Number(acertos)
    return resolvidas !== '' && acertos !== '' && rs > 0 ? Math.min(1, ac / rs) : null
  })()

  return (
    <div className="folha-fundo" onClick={fechar}>
      <div className="folha" role="dialog" aria-modal="true" aria-labelledby="folha-titulo" tabIndex={-1} ref={painel} onClick={(e) => e.stopPropagation()}>
        <div className="folha-alca" aria-hidden="true" />
        <div className="folha-cabeca">
          <h2 id="folha-titulo">{doFoco ? 'Salvar sessão' : 'Registrar estudo'}</h2>
          <button type="button" className="fechar" aria-label={doFoco ? 'Voltar ao relógio' : 'Fechar'} onClick={fechar}>
            ×
          </button>
        </div>

        {!completo && (
          <div className="folha-resumo">
            <strong>{descrever(estado, { alvo, parte: ehErros ? undefined : parteValida }).titulo}</strong>
            <span>{descrever(estado, { alvo, parte: ehErros ? undefined : parteValida }).detalhe}</span>
            <span className="folha-resumo-min">
              {minutos} min · hoje
            </span>
          </div>
        )}

        {completo && (
        <>
        <div className="segmentado quando" role="radiogroup" aria-label="Quando você estudou">
          {(['hoje', 'ontem', 'outro'] as Quando[]).map((q) => (
            <button key={q} type="button" role="radio" aria-checked={quando === q} onClick={() => { setQuando(q); setErro(null) }}>
              {q === 'hoje' ? 'Hoje' : q === 'ontem' ? 'Ontem' : 'Outro dia'}
            </button>
          ))}
          {quando === 'outro' && (
            <input type="date" className="quando-data" aria-label="Data do estudo" value={outroDia} max={hoje} onChange={(e) => { setOutroDia(e.target.value); setErro(null) }} />
          )}
        </div>

        <label className="campo">
          <span>O que você estudou?</span>
          <select
            value={alvo}
            onChange={(e) => {
              setAlvo(e.target.value)
              setTopico('')
              setErro(null)
            }}
          >
            <option value="erros">Caderno de erros (todas as matérias)</option>
            <optgroup label="Matérias do ciclo">
              {linhas.map((l) => (
                <option key={l.materia.id} value={l.materia.id}>
                  {l.materia.nome}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        {!ehErros && linha && (
          <div className="segmentado" role="radiogroup" aria-label="Tipo de estudo">
            <button type="button" role="radio" aria-checked={parteValida === 'nucleo'} onClick={() => setParte('nucleo')}>
              {temCauda ? 'Questões da raiz' : 'Questões'}
            </button>
            {temCauda && (
              <button type="button" role="radio" aria-checked={parteValida === 'cauda'} onClick={() => setParte('cauda')}>
                Questões dos ramos
              </button>
            )}
            <button type="button" role="radio" aria-checked={parteValida === 'revisao'} onClick={() => setParte('revisao')}>
              Revisão de teoria
            </button>
            <button type="button" role="radio" aria-checked={parteValida === 'aula'} onClick={() => setParte('aula')}>
              Aula/Áudio
            </button>
          </div>
        )}
        </>
        )}
        {situacao && <p className={`discreto folha-situacao${foraDoGiro ? ' fora' : ''}`}>{situacao}</p>}
        {completo && faixaSituacao && (
          <TresTempos
            className="folha-tempos"
            rotulo={`Semana${ehErros ? ' (caderno de erros)' : parteValida === 'revisao' ? ' (revisão, todas as matérias)' : parteValida === 'aula' ? ' (matéria)' : temCauda ? (parteValida === 'cauda' ? ' (ramos)' : ' (raiz)') : ''}`}
            faixa={faixaSituacao}
            destaque={metaEmDestaque(faixaSituacao.feito, faixaSituacao)}
          />
        )}

        {completo && (<>
        <div className="campo">
          <span>{doFoco ? 'Tempo no relógio' : 'Quanto tempo?'}</span>
          <div className="folha-minutos">
            <div className="passo">
              <button type="button" aria-label="Menos 5 minutos" onClick={() => setMinutos((m) => Math.max(0, m - 5))}>
                −
              </button>
              <output aria-live="polite">
                {minutos}
                <small> min</small>
              </output>
              <button type="button" aria-label="Mais 5 minutos" onClick={() => setMinutos((m) => m + 5)}>
                +
              </button>
            </div>
            {!doFoco && (
              <div className="atalhos">
                {CHIPS.map((c) => (
                  <button type="button" key={c} className={c === minutos ? 'ativo' : ''} onClick={() => setMinutos(c)}>
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
          {!doFoco && (
            <button
              type="button"
              className="link-discreto folha-cronometro"
              onClick={() => iniciar({ alvo, parte: ehErros ? undefined : parteValida, minutos: minutos || 30 })}
            >
              <IconePlay /> {temFoco ? 'Voltar ao relógio aberto' : 'Ainda vai estudar? Use o cronômetro'}
            </button>
          )}
        </div>

        {!ehErros && linha && parteValida !== 'revisao' && (
          <div className="folha-questoes">
            <label className="alternar">
              <input type="checkbox" checked={comQuestoes} onChange={(e) => setComQuestoes(e.target.checked)} />
              <span>
                Também lançar as questões no Log <small className="discreto">(opcional, se não vier da leitura do Tec)</small>
              </span>
            </label>
            {comQuestoes && (
              <div className="linha-campos numeros">
                <label className="campo">
                  <span>Resolvidas</span>
                  <input type="number" inputMode="numeric" min={1} value={resolvidas} onChange={(e) => { setResolvidas(e.target.value); setErro(null) }} />
                </label>
                <label className="campo">
                  <span>Acertos</span>
                  <input type="number" inputMode="numeric" min={0} value={acertos} onChange={(e) => { setAcertos(e.target.value); setErro(null) }} />
                </label>
                <div className="campo previa">
                  <span>Acerto</span>
                  <output className="pct grande">{fmtPct(previa)}</output>
                </div>
              </div>
            )}
          </div>
        )}

        {!ehErros && linha && parteValida !== 'revisao' && (
          <div className="folha-agendar">
            <label className="alternar">
              <input type="checkbox" checked={agendar} onChange={(e) => setAgendar(e.target.checked)} />
              <span>
                Agendar revisões <small className="discreto">{diasManuais ? '(nos dias que você escolher)' : '(as datas saem do seu desempenho e da prova)'}</small>
              </span>
            </label>
            {agendar && (
              <>
                <button type="button" className="link-discreto" aria-expanded={diasManuais} onClick={() => setDiasManuais((v) => !v)}>
                  {diasManuais ? 'Voltar às datas automáticas' : 'Escolher os dias'}
                </button>
                {diasManuais && (
                  <div className="atalhos" role="group" aria-label="Revisar depois de quantos dias">
                    {[1, 3, 7, 15, 30, 60, 120].map((d) => (
                      <button
                        type="button"
                        key={d}
                        aria-pressed={intervalos.includes(d)}
                        className={intervalos.includes(d) ? 'ativo' : ''}
                        onClick={() => setIntervalos((v) => (v.includes(d) ? v.filter((x) => x !== d) : [...v, d].sort((a, b) => a - b)))}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="folha-detalhes">
          <button type="button" className="folha-detalhes-botao" aria-expanded={detalhes || !!topico || !!obs} onClick={() => setDetalhes((v) => !v)}>
            <span>Mais detalhes</span>
            <small className="discreto">{topico || obs ? [topico, obs && 'comentário'].filter(Boolean).join(' · ') : 'tópico e comentário (opcional)'}</small>
          </button>
          {(detalhes || !!topico || !!obs) && (
            <>
              {!ehErros && (
                <label className="campo">
                  <span>Tópico</span>
                  <input list="folha-topicos" value={topico} onChange={(e) => setTopico(e.target.value)} placeholder={sugestoes[0] ? `Ex.: ${sugestoes[0]}` : 'Opcional'} autoComplete="off" />
                  <datalist id="folha-topicos">
                    {sugestoes.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </label>
              )}
              {!ehErros && linha && (
                <label className="campo">
                  <span>Parei em</span>
                  <input
                    value={parei ?? pareiEmDe(estado, linha.materia.id)?.texto ?? ''}
                    maxLength={MAX_PAREI_EM}
                    onChange={(e) => setParei(e.target.value)}
                    placeholder="Ex.: cap. 3, art. 54, questão 12"
                    autoComplete="off"
                  />
                </label>
              )}
              <label className="campo">
                <span>Comentário</span>
                <textarea rows={2} value={obs} maxLength={500} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: travei em prazos, rever o art. 54" />
              </label>
            </>
          )}
        </div>

        </>)}

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="button" className="botao largo grande-botao" onClick={salvar}>
          {minutos > 0 ? `Salvar ${minutos} min` : 'Lançar questões'}
        </button>
        {completo ? (
          <label className="alternar folha-continuar">
            <input type="checkbox" checked={continuar} onChange={(e) => setContinuar(e.target.checked)} />
            <span>Salvar e registrar outro</span>
          </label>
        ) : (
          <button type="button" className="link-discreto folha-mudar" onClick={() => setCompleto(true)}>
            Mudar algo (matéria, tipo, dia, tópico, questões)
          </button>
        )}
      </div>
    </div>
  )
}
