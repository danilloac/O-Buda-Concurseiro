// Verificação LOCAL com backup real (BUDA_BACKUP=/caminho/backup.json); sem a variável o teste é pulado.
// Prova que migrar/restaurar não perde nem acrescenta registros. O backup nunca entra no repositório; só contagens agregadas são asseveradas.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lerBackup, cofreRestaurado } from '../dominio/backup'
import { comId, todosOsPlanos } from '../dominio/planos'
import { estadoInicial } from './inicial'
import { migrar } from './migracao'

const ENV = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env
const caminho = ENV.BUDA_BACKUP
describe.skipIf(!caminho || !existsSync(caminho))('backup real: migração e restauração preservam tudo', () => {
  it('cada plano mantém log, sessões, provas, matérias, revisões e ids após migrar e restaurar (duas vezes)', () => {
    const r = lerBackup(readFileSync(caminho as string, 'utf8'), migrar)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const planos = todosOsPlanos(r.cofre)
    expect(planos.length).toBeGreaterThan(0)
    const rest = cofreRestaurado({ atual: comId(estadoInicial()), outros: [] }, r)
    const rest2 = cofreRestaurado(rest, r)
    const resumo = (c: typeof r.cofre) => todosOsPlanos(c).map((p) => [p.planoId, p.log.length, (p.sessoes ?? []).length, (p.provasAnteriores ?? []).length, p.materias.length, p.revisao.length, p.editalItens.length])
    expect(resumo(rest)).toEqual(resumo(r.cofre))
    expect(resumo(rest2)).toEqual(resumo(r.cofre))
  })
})
