import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { EstadoApp } from '../dominio/tipos'
import { aplicarLeituraTec, type LeituraTec, type ResumoImportacao } from '../dominio/tec'
import { comId, desserializar, religar, serializar, type Cofre } from '../dominio/planos'
import { alinharGiro } from '../dominio/sessoes'
import { fecharRevisoesNaMeta } from '../dominio/revisao'
import { hojeISO } from '../dominio/datas'
import { estadoInicial } from './inicial'
import { migrar as migrarBruto } from './migracao'

/** Migra e deixa o giro com uma fonte só (as sessões). */
const migrar = (x: unknown) => alinharGiro(migrarBruto(x))
import { baixarEstado, enviarEstado, supabase } from './supabase'

const CHAVE_LOCAL = 'buda:estado:v1'

function lerLocal(): Cofre {
  try {
    const bruto = localStorage.getItem(CHAVE_LOCAL)
    if (bruto) return desserializar(JSON.parse(bruto), migrar)
  } catch {
    /* navegador sem armazenamento: segue com o inicial */
  }
  return { atual: comId(alinharGiro(estadoInicial())), outros: [] }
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
  const [sync, setSync] = useState<Sync>('local')
  const pronto = useRef(false) // só envia depois de baixar a versão da nuvem
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => setSessao(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // Ao entrar: fica com a versão mais recente (nuvem ou aparelho).
  useEffect(() => {
    pronto.current = false
    if (!sessao) {
      setSync('local')
      return
    }
    setSync('sincronizando')
    baixarEstado(sessao.user.id)
      .then((salvo) => {
        const remoto = salvo ? desserializar(salvo, migrar) : null
        setCofre((local) => {
          const fica = remoto && remoto.atual.atualizadoEm > local.atual.atualizadoEm ? remoto : local
          gravarLocal(fica)
          if (fica === local) enviarEstado(sessao.user.id, serializar(local)).catch(() => setSync('erro'))
          return fica
        })
        pronto.current = true
        setSync('sincronizado')
      })
      .catch(() => setSync('erro'))
  }, [sessao])

  const atualizarCofre = useCallback(
    (f: (c: Cofre) => Cofre) => {
      setCofre((anterior) => {
        const mudado = f(anterior)
        if (mudado === anterior) return anterior
        // Toda mudança marca o plano ativo como o mais novo: é por ele que nuvem e aparelho se comparam.
        const novo: Cofre = { ...mudado, atual: { ...alinharGiro(religar(mudado.atual)), atualizadoEm: new Date().toISOString() } }
        gravarLocal(novo)
        if (sessao && pronto.current) {
          window.clearTimeout(timer.current)
          setSync('sincronizando')
          timer.current = window.setTimeout(() => {
            enviarEstado(sessao.user.id, serializar(novo))
              .then(() => setSync('sincronizado'))
              .catch(() => setSync('erro'))
          }, 800)
        }
        return novo
      })
    },
    [sessao],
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
  const cofreRef = useRef(cofre)
  cofreRef.current = cofre
  const syncRef = useRef(sync)
  syncRef.current = sync

  const importarTec = useCallback(
    (d: LeituraTec): ResumoImportacao => {
      const vazio = { ok: false, questoes: 0, resolvidas: 0, acertos: 0, topicosErros: 0, materiasNovas: [] }
      // Logado, espera baixar a versão da nuvem para não gravar por cima do que veio do celular.
      if (sessao && !pronto.current) return { ...vazio, erro: 'Aguarde a sincronização terminar e tente de novo.' }
      const r = aplicarLeituraTec(cofreRef.current.atual, d)
      if (r.resumo.ok && !r.resumo.repetido) {
        // Os outros planos recebem só as matérias que já têm (sem criar matérias novas neles).
        const outros = cofreRef.current.outros.map((o) => aplicarLeituraTec(o, d, false).estado)
        const novo = { atual: r.estado, outros }
        cofreRef.current = novo
        estadoRef.current = r.estado
        atualizarCofre(() => novo)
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
