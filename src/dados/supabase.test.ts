import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { enviarSeNaoMudou } from './supabase'
import type { EstadoApp } from '../dominio/tipos'

// Auditoria de 29/12 (P2): envio com base nula não pode sobrescrever o que outro aparelho criou. Cliente falso, sem rede.
const estado = { atualizadoEm: '2026-12-29T10:00:00.000Z' } as EstadoApp
function falso(opcoes: { insertErro?: { code: string } | null; updateLinhas?: number }) {
  const chamadas: string[] = []
  const cliente = {
    from: () => ({
      insert: async () => {
        chamadas.push('insert')
        return { error: opcoes.insertErro ?? null }
      },
      upsert: async () => {
        chamadas.push('upsert')
        return { error: null }
      },
      update: () => ({
        eq: () => ({
          eq: () => ({
            select: async () => {
              chamadas.push('update')
              return { data: Array.from({ length: opcoes.updateLinhas ?? 0 }), error: null }
            },
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient
  return { cliente, chamadas }
}

describe('enviarSeNaoMudou', () => {
  it('sem base: cria com insert (nunca upsert) e confirma', async () => {
    const { cliente, chamadas } = falso({})
    expect(await enviarSeNaoMudou('u', estado, null, cliente)).toBe(true)
    expect(chamadas).toEqual(['insert'])
  })
  it('sem base e outro aparelho já criou: recusa (false) para baixar e refazer em cima', async () => {
    const { cliente } = falso({ insertErro: { code: '23505' } })
    expect(await enviarSeNaoMudou('u', estado, null, cliente)).toBe(false)
  })
  it('sem base e erro de outro tipo: propaga', async () => {
    const { cliente } = falso({ insertErro: { code: '42501' } })
    await expect(enviarSeNaoMudou('u', estado, null, cliente)).rejects.toMatchObject({ code: '42501' })
  })
  it('com base: só grava se o carimbo da nuvem ainda é o conhecido', async () => {
    expect(await enviarSeNaoMudou('u', estado, 'x', falso({ updateLinhas: 1 }).cliente)).toBe(true)
    expect(await enviarSeNaoMudou('u', estado, 'x', falso({ updateLinhas: 0 }).cliente)).toBe(false)
  })
})
