// Privacidade e inicialização limpa (P2.1, 30/12/2026).
import { describe, expect, it } from 'vitest'
import { estadoInicial } from './inicial'
import { migrar } from './migracao'
import { estadoSemente } from '../teste/semente/inicial'
import { montarBackup, lerBackup, cofreRestaurado } from '../dominio/backup'
import { comId, desserializar, serializar } from '../dominio/planos'

// Todo o código-fonte lido como texto (Vite), sem depender de tipos do Node.
const fontes = import.meta.glob(['/src/**/*.ts', '/src/**/*.tsx', '/src/**/*.json'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const caminhos = Object.keys(fontes)

describe('código de produção não carrega a semente pessoal', () => {
  const prod = caminhos.filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) && !f.startsWith('/src/teste/'))
  it('nenhum arquivo de produção importa src/teste', () => {
    const ofensores = prod.filter((f) => /from\s+['"][^'"]*\/teste\/|import\(['"][^'"]*\/teste\//.test(fontes[f]))
    expect(ofensores).toEqual([])
  })
  it('os arquivos de carga pessoal antigos não existem mais em src/dados', () => {
    for (const n of ['log-inicial.json', 'edital-inicial.json', 'erros-inicial.ts']) expect(caminhos).not.toContain('/src/dados/' + n)
  })
})

describe('conta nova começa limpa', () => {
  it('não traz registros, matérias, provas, edital nem revisões de ninguém', () => {
    const e = estadoInicial()
    expect(e.log).toEqual([])
    expect(e.materias).toEqual([])
    expect(e.provas).toEqual([])
    expect(e.editalItens).toEqual([])
    expect(e.historico).toEqual([])
    expect(e.revisao).toEqual([])
    expect(e.lembretes).toEqual([])
    expect(e.sessoes).toEqual([])
    expect(e.errosTec.topicos).toEqual([])
    expect(e.errosTec.materias).toEqual([])
  })
  it('nunca vence uma cópia real na comparação por carimbo (atualizadoEm = época zero)', () => {
    expect(new Date(estadoInicial().atualizadoEm).getTime()).toBe(0)
  })
  it('dois usuários novos não compartilham referências (nenhuma mutação vaza)', () => {
    const a = estadoInicial()
    const b = estadoInicial()
    a.log.push({ id: 'x', data: '2026-01-01', materiaId: 'm', topico: '', resolvidas: 1, acertos: 1, obs: '' })
    a.parametros.horasSemana[0] = 9
    expect(b.log).toEqual([])
    expect(b.parametros.horasSemana[0]).toBe(3)
  })
  it('migrar um estado novo não acrescenta dados e é idempotente', () => {
    const a = migrar(estadoInicial())
    expect(a.log).toEqual([])
    expect(a.materias).toEqual([])
    expect(migrar(JSON.parse(JSON.stringify(a)))).toEqual(a)
  })
})

describe('conta antiga com dados conserva tudo', () => {
  it('migrar não altera IDs, logs, revisões, sessões nem provas persistidas', () => {
    const base = { ...estadoSemente(), sessoes: [{ id: 's1', data: '2026-12-01', materiaId: 'redes', minutos: 25 }] } as ReturnType<typeof estadoSemente>
    const m = migrar(JSON.parse(JSON.stringify(base)))
    expect(m.log.map((l) => l.id)).toEqual(base.log.map((l) => l.id))
    expect(m.revisao).toEqual(base.revisao)
    expect(m.sessoes).toEqual(base.sessoes)
    expect(m.provas).toEqual(base.provas)
    expect(m.materias.map((x) => x.id)).toEqual(base.materias.map((x) => x.id))
  })
  it('backup e restauração com vários planos preservam cada plano e não misturam dados', () => {
    const a = comId({ ...estadoSemente(), planoId: 'pa', nome: 'A' } as never)
    const b = comId({ ...estadoInicial(), planoId: 'pb', nome: 'B' } as never)
    const cofre = { atual: a, outros: [b] }
    const texto = JSON.stringify(montarBackup(cofre))
    const lido = lerBackup(texto, migrar)
    expect(lido.ok).toBe(true)
    if (!lido.ok) return
    const rest = cofreRestaurado({ atual: comId(estadoInicial()), outros: [] }, lido)
    expect(rest.atual.log).toHaveLength(a.log.length)
    expect(rest.outros[0].log).toEqual([])
    // restaurar duas vezes dá o mesmo resultado
    const rest2 = cofreRestaurado(rest, lerBackup(texto, migrar) as never)
    expect(rest2.atual.log).toHaveLength(a.log.length)
    expect(rest2.outros).toHaveLength(1)
  })
  it('serializar e desserializar é estável', () => {
    const c = { atual: comId(estadoSemente()), outros: [] }
    const volta = desserializar(JSON.parse(JSON.stringify(serializar(c))), migrar)
    expect(volta.atual.log).toEqual(c.atual.log)
  })
})
