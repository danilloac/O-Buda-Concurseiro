// Medição LOCAL da diferença entre provas e árvores agregadas, com um backup do próprio usuário (BUDA_BACKUP=/caminho/backup.json).
// Sem a variável o teste é pulado. O backup nunca entra no repositório; só números agregados saem (BUDA_SAIDA=/caminho/saida.json).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrar } from '../../dados/migracao'
import { lerBackup } from '../backup'
import { provasParaDpq } from '../dpqProvas'
import { todosOsPlanos } from '../planos'
import { validarProvasContraArvores } from './validacaoPreditiva'

const ENV = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env
const caminho = ENV.BUDA_BACKUP
describe.skipIf(!caminho || !existsSync(caminho))('medição P × A com backup local', () => {
  it('mede por plano e por bloco, sem afirmar além dos dados', () => {
    const r = lerBackup(readFileSync(caminho as string, 'utf8'), migrar)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const saida: unknown[] = []
    for (const [k, plano] of todosOsPlanos(r.cofre).entries()) {
      const hoje = '2026-12-30'
      const provas = provasParaDpq(plano, 'todos', hoje).filter((p) => !p.excluidaPor && p.ativa !== false && p.data && p.total && (p.classificadas + p.foraEscopo) / p.total >= 0.9)
      const blocos = [...new Set(plano.materias.map((m) => m.pesoBloco))]
      for (const b of blocos) {
        const ids = plano.materias.filter((m) => m.pesoBloco === b).map((m) => m.id)
        const dados = provas.map((p) => ({ id: p.id, data: p.data, porMateria: p.porMateria }))
        const res = validarProvasContraArvores(dados, ids, 'mesma-amostra')
        saida.push({ plano: k, bloco: b === 2 ? 'Específicos (peso 2)' : b === 1 ? 'Gerais (peso 1)' : `peso ${b}`, provas: provas.length, materias: ids.length, testes: res.testes.length, maeP: res.maeP, maeA: res.maeA, relativo: res.delta.relativo, absoluto: res.delta.absoluto, veredito: res.delta.veredito, topK: res.concordanciaTopK })
      }
    }
    console.log(JSON.stringify(saida, null, 1))
    if (ENV.BUDA_SAIDA) writeFileSync(ENV.BUDA_SAIDA, JSON.stringify(saida, null, 1))
  })
})
