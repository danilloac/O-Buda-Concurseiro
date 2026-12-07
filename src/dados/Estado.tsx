import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { EstadoApp } from '../dominio/tipos'
import { aplicarLeituraTec, type LeituraTec, type ResumoImportacao } from '../dominio/tec'
import { comId, desserializar, serializar, type Cofre } from '../dominio/planos'
import { carimbar, nuvemMudou, reaplicar, type Mudanca } from './sincronia'
import { fecharRevisoesNaMeta } from '../dominio/revisao'
import { hojeISO } from '../dominio/datas'
import { estadoInicial } from './inicial'
import { migrar } from './migracao'
import { baixarEstado, carimboDaNuvem, enviarEstado, supabase } from './supabase'

const CHAVE_LOCAL = 'buda:estado:v1'

function lerLocal(): Cofre {
  try {
    const bruto = localStorage.getItem(CHAVE_LOCAL)
    if (bruto) return desserializar(JSON.parse(bruto), migrar)
  } catch {
    /* navegador sem armazenamento: segue com o inicial */
  }
  return { atual: comId(estadoInicial()), outros: [] }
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
  /** Todos os planos (o ativo e os guardados). */
  cofre: Cofre
  atualizarCofre: (f: (c: Cofre) => Cofre) => void
  sessao: Session | null
  sync: Sync
  restaurarInicial: () => void
  importarTec: (d: LeituraTec) => ResumoImportacao
}

declare global {
  interface Window {
    /** Usado pela leitura do Tec (skill no Chrome): manda a leitura para o app aberto nesta aba. */
    budaTec?: {
      situacao: () => { pronto: boolean; logado: boolean; sync: Sync; ultimaLeitura: string; registros: number }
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
  const ocupado = useRef(false)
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
    setSync('sincronizando')
    try {
      let voltas = 0
      do {
        deNovo.current = false
        const carimbo = await carimboDaNuvem(id)
        if (nuvemMudou(carimbo, base.current)) {
          const salvo = await baixarEstado(id)
          if (salvo) {
            const nuvem = desserializar(salvo, migrar)
            base.current = nuvem.atual.atualizadoEm
            trocar(reaplicar(nuvem, pendentes.current))
          }
        }
        const n = pendentes.current.length
        if (n > 0) {
          const enviado = cofreRef.current
          await enviarEstado(id, serializar(enviado))
          base.current = enviado.atual.atualizadoEm
          pendentes.current = pendentes.current.slice(n)
        }
      } while ((deNovo.current || pendentes.current.length > 0) && ++voltas < 5)
      setSync(pendentes.current.length ? 'sincronizando' : 'sincronizado')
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
        if (remoto) base.current = remoto.atual.atualizadoEm
        if (remoto && remoto.atual.atualizadoEm > local.atual.atualizadoEm) {
          // Mudanças feitas enquanto baixava são refeitas em cima da nuvem.
          trocar(reaplicar(remoto, pendentes.current))
        } else if (!pendentes.current.length) {
          // O aparelho é mais novo (mudou sem internet): manda a versão dele.
          pendentes.current = [(c) => c]
        }
        pronto.current = true
        return sincronizar()
      })
      .catch(() => setSync('erro'))
    return () => {
      vivo = false
    }
  }, [uid, trocar, sincronizar])

  // Aba aberta há tempo (computador) ou app voltando do fundo (celular): confere a nuvem
  // ao voltar para a tela e a cada minuto, para não trabalhar numa versão velha.
  useEffect(() => {
    if (!uid) return
    const conferir = () => {
      if (document.visibilityState === 'visible') void sincronizar()
    }
    document.addEventListener('visibilitychange', conferir)
    window.addEventListener('focus', conferir)
    window.addEventListener('online', conferir)
    const t = window.setInterval(conferir, 60_000)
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
      if (!uidRef.current) return
      pendentes.current.push(f)
      if (!pronto.current) return
      window.clearTimeout(timer.current)
      setSync('sincronizando')
      timer.current = window.setTimeout(() => void sincronizar(), 800)
    },
    [trocar, sincronizar],
  )

  const atualizar = useCallback(
    (f: (e: EstadoApp) => EstadoApp) => atualizarCofre((c) => ({ ...c, atual: f(c.atual) })),
    [atualizarCofre],
  )

  const restaurarInicial = useCallback(
    () => atualizar((e) => ({ ...estadoInicial(), planoId: e.planoId, criadoEm: e.criadoEm })),
    [atualizar],
  )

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
    const hoje = hojeISO()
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
      }),
      importar: importarTec,
    }
    return () => {
      delete window.budaTec
    }
  }, [sessao, importarTec])

  return <Ctx.Provider value={{ estado, atualizar, cofre, atualizarCofre, sessao, sync, restaurarInicial, importarTec }}>{children}</Ctx.Provider>
}

export function useEstado() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useEstado fora do ProvedorEstado')
  return c
}
