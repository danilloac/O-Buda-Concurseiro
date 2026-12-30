import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { EstadoApp } from '../dominio/tipos'
import { aplicarLeituraTec, type LeituraTec, type ResumoImportacao } from '../dominio/tec'
import { comId, desserializar, serializar, type Cofre } from '../dominio/planos'
import { carimbar, faltandoDaCopia, ficaALocal, idsRegistros, nuvemMudou, reaplicar, recuperarCopia, soDesteAparelho, type CopiaLocal, type Mudanca } from './sincronia'
import { fecharRevisoesNaMeta } from '../dominio/revisao'
import { fecharRecuperacoes, iniciarRecuperacoesPorRegistro } from '../dominio/recuperacao'
import { hojeDoApp } from './hoje'
import { recalcularEvidencias } from '../dominio/aprendizado/intervencoes'
import { idDoLinkDoCaderno, tagsDe } from '../dominio/causasErros'
import { estadoInicial } from './inicial'
import { migrar } from './migracao'
import { baixarEstado, carimboDaNuvem, enviarSeNaoMudou, supabase } from './supabase'

const CHAVE_LOCAL = 'buda:estado:v1'

/** Chave onde fica a cópia bruta de uma sessão que não pôde ser lida, para nunca perdê-la ao gravar o estado vazio. */
export const CHAVE_RECUPERACAO = 'buda:estado:v1:nao-lido'

function lerLocal(): Cofre {
  let bruto: string | null = null
  try {
    bruto = localStorage.getItem(CHAVE_LOCAL)
    if (bruto) return desserializar(JSON.parse(bruto), migrar)
  } catch {
    // Sessão guardada mas ilegível (migração impossível ou JSON quebrado): guarda a cópia bruta antes que
    // o estado vazio a sobrescreva. Instrução de recuperação: exportar o valor desta chave no console/suporte.
    try {
      if (bruto && !localStorage.getItem(CHAVE_RECUPERACAO)) localStorage.setItem(CHAVE_RECUPERACAO, bruto)
      console.warn(`Não foi possível ler a sessão guardada; a cópia bruta ficou em "${CHAVE_RECUPERACAO}".`)
    } catch {
      /* sem armazenamento: nada a preservar */
    }
  }
  return { atual: comId(estadoInicial()), outros: [] }
}

// O que esta cópia sabe da nuvem, guardado junto dela para valer depois de recarregar
// (cada atualização do app recarrega a página em todos os aparelhos).
const CHAVE_BASE = 'buda:nuvem-base' // carimbo da versão da nuvem de onde esta cópia veio
const CHAVE_SUJO = 'buda:nao-enviado' // '1' = esta cópia tem mudanças que a nuvem ainda não tem
// Sessões e Log que só existiam aqui, antes de trocar pela nuvem. A chave antiga (sem :v2)
// guardava também o que tinha sido apagado em outro aparelho (zerar questões, excluir) e
// oferecia "Recuperar" para isso; ela é descartada.
const CHAVE_COPIA = 'buda:copia-antes-da-nuvem:v2'
const CHAVE_IDS = 'buda:ids-nuvem' // ids das sessões e do Log que a nuvem tinha na última vez que este aparelho a viu
try {
  localStorage.removeItem('buda:copia-antes-da-nuvem')
} catch {
  /* ignora */
}

function lerIds(): Set<string> | null {
  try {
    const b = lerChave(CHAVE_IDS)
    return b ? new Set(JSON.parse(b) as string[]) : null
  } catch {
    return null
  }
}

/** Guarda a versão da nuvem que este aparelho conhece: o carimbo e os ids dos registros. */
function lembrarNuvem(c: Cofre) {
  gravarChave(CHAVE_BASE, c.atual.atualizadoEm)
  gravarChave(CHAVE_IDS, JSON.stringify(idsRegistros(c)))
}

function lerChave(k: string): string | null {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function gravarChave(k: string, v: string | null) {
  try {
    if (v == null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    /* ignora */
  }
}

/** Antes de trocar a cópia daqui pela da nuvem, guarda o que só existia aqui (para dar para recuperar). */
function lerCopia(): CopiaLocal | null {
  try {
    const b = lerChave(CHAVE_COPIA)
    return b ? (JSON.parse(b) as CopiaLocal) : null
  } catch {
    return null
  }
}

function guardarCopia(local: Cofre, nuvem: Cofre): CopiaLocal | null {
  const { sessoes, log } = soDesteAparelho(local, nuvem, lerChave(CHAVE_SUJO) === '1', lerIds())
  if (!sessoes.length && !log.length) return null
  // Soma com o que já estava guardado e ainda não foi recuperado.
  const antes = lerCopia()
  const mesma = antes && antes.planoId === local.atual.planoId
  const sIds = new Set(sessoes.map((s) => s.id))
  const lIds = new Set(log.map((l) => l.id))
  const c: CopiaLocal = {
    em: new Date().toISOString(),
    planoId: local.atual.planoId,
    sessoes: [...(mesma ? antes.sessoes.filter((s) => !sIds.has(s.id)) : []), ...sessoes],
    log: [...(mesma ? antes.log.filter((l) => !lIds.has(l.id)) : []), ...log],
  }
  gravarChave(CHAVE_COPIA, JSON.stringify(c))
  return c
}

function gravarLocal(c: Cofre) {
  try {
    localStorage.setItem(CHAVE_LOCAL, JSON.stringify(serializar(c)))
  } catch {
    /* ignora */
  }
}

export type Sync = 'local' | 'sincronizando' | 'sincronizado' | 'erro'

interface Contexto {
  /** O plano de estudo ativo. */
  estado: EstadoApp
  atualizar: (f: (e: EstadoApp) => EstadoApp) => void
  /** O plano ativo como está agora, já com a última mudança (sem esperar redesenhar). */
  lerEstado: () => EstadoApp
  /** Todos os planos (o ativo e os guardados). */
  cofre: Cofre
  atualizarCofre: (f: (c: Cofre) => Cofre) => void
  sessao: Session | null
  sync: Sync
  restaurarInicial: () => void
  /** Registros que só existiam neste aparelho quando a cópia da nuvem entrou no lugar. */
  copia: CopiaLocal | null
  recuperarCopia: () => void
  descartarCopia: () => void
  importarTec: (d: LeituraTec) => ResumoImportacao
}

declare global {
  interface Window {
    /** Usado pela leitura do Tec (skill no Chrome): manda a leitura para o app aberto nesta aba. */
    budaTec?: {
      situacao: () => { pronto: boolean; logado: boolean; sync: Sync; ultimaLeitura: string; registros: number; tags: { id: string; nome: string; link: string; cadernoId: string | null }[] }
      importar: (d: LeituraTec) => ResumoImportacao
    }
  }
}

const Ctx = createContext<Contexto | null>(null)

export function ProvedorEstado({ children }: { children: ReactNode }) {
  const [cofre, setCofre] = useState<Cofre>(lerLocal)
  const estado = cofre.atual
  const [sessao, setSessao] = useState<Session | null>(null)
  const uid = sessao?.user.id ?? null
  const [sync, setSync] = useState<Sync>('local')
  const pronto = useRef(false) // só envia depois de baixar a versão da nuvem
  const timer = useRef<number | undefined>(undefined)
  // A versão mais recente do cofre, sem esperar o React redesenhar.
  const cofreRef = useRef(cofre)
  const uidRef = useRef(uid)
  uidRef.current = uid
  // Carimbo (atualizadoEm) da versão da nuvem que este aparelho já conhece.
  const base = useRef<string | null>(null)
  // Mudanças feitas aqui que a nuvem ainda não confirmou (ver sincronia.ts).
  const pendentes = useRef<Mudanca[]>([])
  const [copiaGuardada, setCopiaGuardada] = useState<CopiaLocal | null>(lerCopia)
  const ocupado = useRef(false)
  const avisar = useRef<(() => void) | null>(null)
  const deNovo = useRef(false)

  const trocar = useCallback((c: Cofre) => {
    cofreRef.current = c
    gravarLocal(c)
    setCofre(c)
  }, [])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  /**
   * Confere a nuvem e envia o que falta. Se outro aparelho gravou depois da última vez
   * que este viu a nuvem, baixa essa versão e refaz em cima dela as mudanças daqui,
   * em vez de gravar por cima (era assim que um registro do celular sumia).
   */
  const sincronizar = useCallback(async () => {
    const id = uidRef.current
    if (!id || !pronto.current) return
    if (ocupado.current) {
      deNovo.current = true
      return
    }
    ocupado.current = true
    let enviou = false
    try {
      let voltas = 0
      do {
        deNovo.current = false
        const carimbo = await carimboDaNuvem(id)
        if (!carimbo) base.current = null // nuvem vazia: a próxima gravação cria de novo
        if (nuvemMudou(carimbo, base.current)) {
          setSync('sincronizando')
          const salvo = await baixarEstado(id)
          if (salvo) {
            const nuvem = desserializar(salvo, migrar)
            base.current = nuvem.atual.atualizadoEm
            lembrarNuvem(nuvem)
            trocar(reaplicar(nuvem, pendentes.current))
          }
        }
        const n = pendentes.current.length
        if (n > 0) {
          const enviado = cofreRef.current
          setSync('sincronizando')
          // Só grava se a nuvem continua como este aparelho a viu; se outro aparelho gravou no
          // meio tempo, a próxima volta baixa a versão dele e refaz as mudanças daqui em cima.
          if (!(await enviarSeNaoMudou(id, serializar(enviado), base.current))) {
            deNovo.current = true
            continue
          }
          base.current = enviado.atual.atualizadoEm
          lembrarNuvem(enviado)
          pendentes.current = pendentes.current.slice(n)
          if (!pendentes.current.length) gravarChave(CHAVE_SUJO, null)
          enviou = true
        }
      } while ((deNovo.current || pendentes.current.length > 0) && ++voltas < 5)
      setSync(pendentes.current.length ? 'sincronizando' : 'sincronizado')
      // Avisa os outros aparelhos abertos para buscarem a versão nova na hora.
      if (enviou) avisar.current?.()
    } catch {
      setSync('erro')
    } finally {
      ocupado.current = false
    }
  }, [trocar])

  // Ao entrar: fica com a versão mais recente (nuvem ou aparelho).
  useEffect(() => {
    pronto.current = false
    base.current = null
    if (!uid) {
      setSync('local')
      return
    }
    setSync('sincronizando')
    let vivo = true
    baixarEstado(uid)
      .then((salvo) => {
        if (!vivo) return
        const remoto = salvo ? desserializar(salvo, migrar) : null
        const local = cofreRef.current
        if (!remoto) {
          // Nuvem vazia: manda a cópia daqui.
          if (!pendentes.current.length) pendentes.current = [(c) => c]
        } else {
          // Antes ficava a cópia com o carimbo mais novo. Mas o próprio app mexe no estado ao
          // abrir (antes de baixar), o que deixava a cópia velha do aparelho "mais nova" e ela
          // ia por cima da nuvem, apagando o que outro aparelho tinha registrado. Agora a cópia
          // daqui só vale se tem mudanças não enviadas E a nuvem não mudou desde que ela foi
          // baixada; senão fica a nuvem, com as mudanças desta abertura refeitas em cima.
          const carimbo = remoto.atual.atualizadoEm
          const soAqui = ficaALocal(lerChave(CHAVE_SUJO) === '1', lerChave(CHAVE_BASE), carimbo)
          if (soAqui) {
            if (!pendentes.current.length) pendentes.current = [(c) => c]
          } else {
            const c = guardarCopia(local, remoto)
            if (c) setCopiaGuardada(c)
            trocar(reaplicar(remoto, pendentes.current))
          }
          base.current = carimbo
          if (soAqui) gravarChave(CHAVE_BASE, carimbo)
          else lembrarNuvem(remoto)
        }
        pronto.current = true
        return sincronizar()
      })
      .catch(() => setSync('erro'))
    return () => {
      vivo = false
    }
  }, [uid, trocar, sincronizar])

  // Registro feito num aparelho aparece nos outros abertos em segundos: quem grava avisa
  // por um canal do Supabase Realtime (só o aviso, sem dados) e quem recebe busca a nuvem.
  // Se o aviso não chegar, a conferência a cada 15 s (só o carimbo, bem leve) cobre, e
  // também ao voltar para a aba ou para o app.
  useEffect(() => {
    if (!uid || !supabase) return
    const sb = supabase
    const canal = sb.channel(`buda-estado-${uid}`, { config: { broadcast: { self: false } } })
    canal.on('broadcast', { event: 'mudou' }, () => void sincronizar()).subscribe()
    avisar.current = () => void canal.send({ type: 'broadcast', event: 'mudou', payload: {} })
    return () => {
      avisar.current = null
      void sb.removeChannel(canal)
    }
  }, [uid, sincronizar])

  useEffect(() => {
    if (!uid) return
    const conferir = () => {
      if (document.visibilityState === 'visible') void sincronizar()
    }
    document.addEventListener('visibilitychange', conferir)
    window.addEventListener('focus', conferir)
    window.addEventListener('online', conferir)
    const t = window.setInterval(conferir, 15_000)
    return () => {
      document.removeEventListener('visibilitychange', conferir)
      window.removeEventListener('focus', conferir)
      window.removeEventListener('online', conferir)
      window.clearInterval(t)
    }
  }, [uid, sincronizar])

  const atualizarCofre = useCallback(
    (f: (c: Cofre) => Cofre) => {
      const anterior = cofreRef.current
      const mudado = f(anterior)
      if (mudado === anterior) return
      // Toda mudança marca o plano ativo como o mais novo: é por ele que nuvem e aparelho se comparam.
      trocar(carimbar(mudado))
      if (!supabase) return
      // Guarda a mudança mesmo antes de saber se há login: se a nuvem tiver uma versão
      // mais nova, ela é refeita em cima dela em vez de a cópia daqui ir por cima.
      pendentes.current.push(f)
      if (pendentes.current.length > 500) pendentes.current = pendentes.current.slice(-500)
      gravarChave(CHAVE_SUJO, '1')
      if (!uidRef.current || !pronto.current) return
      window.clearTimeout(timer.current)
      setSync('sincronizando')
      timer.current = window.setTimeout(() => void sincronizar(), 800)
    },
    [trocar, sincronizar],
  )

  const atualizar = useCallback(
    // Depois de cada mudança, planos de recuperação que chegaram a um resultado são fechados (grava o resultado e agenda a
    // consolidação). Devolve o mesmo estado quando não há nada a fechar, então não custa nada na maioria das vezes.
    (f: (e: EstadoApp) => EstadoApp) => atualizarCofre((c) => {
        const hoje = hojeDoApp()
        const depois = f(c.atual)
        return { ...c, atual: recalcularEvidencias(fecharRecuperacoes(iniciarRecuperacoesPorRegistro(c.atual, depois, hoje), hoje), hoje) }
      }),
    [atualizarCofre],
  )

  const restaurarInicial = useCallback(
    () => atualizar((e) => ({ ...estadoInicial(), planoId: e.planoId, criadoEm: e.criadoEm })),
    [atualizar],
  )

  const lerEstado = useCallback(() => cofreRef.current.atual, [])

  const copia = faltandoDaCopia(estado, copiaGuardada)
  const recuperar = useCallback(() => {
    const c = copiaGuardada
    if (c) atualizar((e) => recuperarCopia(e, c))
    gravarChave(CHAVE_COPIA, null)
    setCopiaGuardada(null)
  }, [copiaGuardada, atualizar])
  const descartarCopia = useCallback(() => {
    gravarChave(CHAVE_COPIA, null)
    setCopiaGuardada(null)
  }, [])

  const estadoRef = useRef(estado)
  estadoRef.current = estado
  const syncRef = useRef(sync)
  syncRef.current = sync

  const importarTec = useCallback(
    (d: LeituraTec): ResumoImportacao => {
      const vazio = { ok: false, questoes: 0, resolvidas: 0, acertos: 0, topicosErros: 0, materiasNovas: [] }
      // Logado, espera baixar a versão da nuvem para não gravar por cima do que veio do celular.
      if (sessao && !pronto.current) return { ...vazio, erro: 'Aguarde a sincronização terminar e tente de novo.' }
      const visto = cofreRef.current
      const r = aplicarLeituraTec(visto.atual, d)
      if (r.resumo.ok && !r.resumo.repetido) {
        // Os outros planos recebem só as matérias que já têm (sem criar matérias novas neles).
        atualizarCofre((c) => ({
          ...c,
          atual: c === visto ? r.estado : aplicarLeituraTec(c.atual, d).estado,
          outros: c.outros.map((o) => aplicarLeituraTec(o, d, false).estado),
        }))
        estadoRef.current = cofreRef.current.atual
      }
      return r.resumo
    },
    [sessao, atualizarCofre],
  )

  // Regra da Revisão: tópico que chega a 70% sai da fila sozinho. Só depois de baixar a nuvem,
  // para não marcar o aparelho como mais novo antes da hora.
  useEffect(() => {
    if (sessao && !pronto.current) return
    const hoje = hojeDoApp()
    if (fecharRevisoesNaMeta(estado, hoje) === estado) return
    atualizarCofre((c) => {
      const n = fecharRevisoesNaMeta(c.atual, hoje)
      return n === c.atual ? c : { ...c, atual: n }
    })
  }, [estado, sessao, sync, atualizarCofre])

  useEffect(() => {
    window.budaTec = {
      situacao: () => ({
        pronto: !sessao || pronto.current,
        logado: !!sessao,
        sync: syncRef.current,
        ultimaLeitura: estadoRef.current.errosTec.leitura,
        registros: estadoRef.current.log.length,
        tags: tagsDe(estadoRef.current).map((t) => ({ id: t.id, nome: t.nome, link: t.link ?? '', cadernoId: idDoLinkDoCaderno(t.link) })),
      }),
      importar: importarTec,
    }
    return () => {
      delete window.budaTec
    }
  }, [sessao, importarTec])

  return <Ctx.Provider value={{ estado, atualizar, lerEstado, cofre, atualizarCofre, sessao, sync, restaurarInicial, importarTec, copia, recuperarCopia: recuperar, descartarCopia }}>{children}</Ctx.Provider>
}

export function useEstado() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useEstado fora do ProvedorEstado')
  return c
}
