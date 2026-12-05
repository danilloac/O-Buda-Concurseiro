import { supabase } from './supabase'
import type { ItemIA, TipoPrompt } from '../dominio/promptIA'

/** Manda o material para a função /api/classificar e devolve as linhas "código: quantidade". */
export async function classificarComIA(tipo: TipoPrompt, banca: string, itens: ItemIA[], material: string): Promise<string> {
  const sessao = supabase ? (await supabase.auth.getSession()).data.session : null
  if (!sessao) throw new Error('Entre com sua conta (tela Conta) para usar a IA. Sem login, use o prompt para copiar.')
  let r: Response
  try {
    r = await fetch('/api/classificar', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${sessao.access_token}` },
      body: JSON.stringify({ tipo, banca, itens, material }),
    })
  } catch {
    throw new Error('Sem conexão com o servidor. Tente de novo ou use o prompt para copiar.')
  }
  const corpo = (await r.json().catch(() => ({}))) as { texto?: string; erro?: string }
  if (!r.ok || typeof corpo.texto !== 'string') throw new Error(corpo.erro ?? `O servidor respondeu ${r.status}.`)
  return corpo.texto
}

/** Manda o pedido de equivalências (tópicos do Tec × itens do edital) e devolve as linhas "T1: 42". */
export async function equivalenciasComIA(pedido: string): Promise<string> {
  const sessao = supabase ? (await supabase.auth.getSession()).data.session : null
  if (!sessao) throw new Error('Entre com sua conta (tela Conta) para usar a IA. Sem login, ajuste à mão ou copie o pedido.')
  let r: Response
  try {
    r = await fetch('/api/classificar', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${sessao.access_token}` },
      body: JSON.stringify({ tipo: 'equivalencias', material: pedido }),
    })
  } catch {
    throw new Error('Sem conexão com o servidor. Tente de novo.')
  }
  const corpo = (await r.json().catch(() => ({}))) as { texto?: string; erro?: string }
  if (!r.ok || typeof corpo.texto !== 'string') throw new Error(corpo.erro ?? `O servidor respondeu ${r.status}.`)
  return corpo.texto
}
