import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { aplicarLeituraTec } from './tec'
import { montarBackup, lerBackup } from './backup'
import { planosEmFoco } from './multiConcurso'
import { apagarPlano, colocarEmEspera, comId, desserializar, estaEmEspera, planoNovo, planosEmEspera, planosSemEspera, resumoDoPlano, retomarPlano, serializar, trocarPlano, type Cofre } from './planos'
import { buscar } from '../busca'

const HOJE = '2026-12-28'
const a = comId(estadoInicial())
const nova = (nome: string) => planoNovo(a, { nome, origemId: 'principal', copiarMaterias: true, copiarParametros: true, historico: 'nao' }, HOJE, a.parametros)
const b = nova('TRF 3')
const c3 = nova('TJ Sul')
const cofre3 = (): Cofre => ({ atual: a, outros: [b, c3], concursos: { emFoco: ['principal', b.planoId!, c3.planoId!], prioridade: {}, ligacoes: [] } })

describe('plano em espera', () => {
  it('põe um plano que não é o ativo em espera: sai do foco, nada é apagado, o ativo continua', () => {
    const c = colocarEmEspera(cofre3(), b.planoId!)
    expect(c.atual.planoId).toBe('principal')
    expect(planosEmEspera(c).map((p) => p.planoId)).toEqual([b.planoId])
    expect(c.concursos?.emFoco).toEqual(['principal', c3.planoId])
    const guardado = c.outros.find((o) => o.planoId === b.planoId)!
    expect({ ...guardado, emEspera: undefined }).toEqual({ ...b, emEspera: undefined })
  })

  it('não entra na conta de vários concursos, mesmo marcado', () => {
    const c = cofre3()
    c.outros = c.outros.map((o) => (o.planoId === b.planoId ? { ...o, emEspera: true } : o))
    const ids = planosEmFoco(c, HOJE).map((p) => p.id)
    expect(ids).not.toContain(b.planoId)
    expect(ids).toContain(c3.planoId)
    // Só sobrando o ativo e um em espera, volta ao comportamento de um concurso só.
    const so = colocarEmEspera(colocarEmEspera(cofre3(), b.planoId!), c3.planoId!)
    expect(planosEmFoco(so, HOJE)).toEqual([])
  })

  it('pôr o plano ativo em espera passa o ativo para outro; sem outro, nada muda', () => {
    const c = colocarEmEspera(cofre3(), 'principal', c3.planoId)
    expect(c.atual.planoId).toBe(c3.planoId)
    expect(estaEmEspera(c.atual)).toBe(false)
    expect(planosEmEspera(c).map((p) => p.planoId)).toEqual(['principal'])
    expect(c.concursos?.emFoco).not.toContain('principal')
    const unico: Cofre = { atual: a, outros: [] }
    expect(colocarEmEspera(unico, 'principal')).toBe(unico)
    // Os outros todos em espera: o ativo também não pode ir.
    const todos = colocarEmEspera({ atual: a, outros: [b] }, b.planoId!)
    expect(colocarEmEspera(todos, 'principal')).toBe(todos)
    // Substituto em espera não serve.
    const semServir = colocarEmEspera({ atual: a, outros: [b, c3] }, b.planoId!)
    expect(colocarEmEspera(semServir, 'principal', b.planoId).atual.planoId).toBe(c3.planoId)
  })

  it('plano em espera não vira ativo nem ao trocar nem ao apagar o ativo', () => {
    const c = colocarEmEspera(cofre3(), b.planoId!)
    expect(trocarPlano(c, b.planoId!)).toBe(c)
    const apagado = apagarPlano(c, 'principal')
    expect(apagado.atual.planoId).toBe(c3.planoId)
    expect(planosEmEspera(apagado)).toHaveLength(1)
    const soEspera = colocarEmEspera({ atual: a, outros: [b] }, b.planoId!)
    expect(apagarPlano(soEspera, 'principal')).toBe(soEspera)
  })

  it('retomar devolve o plano igual ao de antes', () => {
    const c = retomarPlano(colocarEmEspera(cofre3(), b.planoId!), b.planoId!)
    expect(c.outros.find((o) => o.planoId === b.planoId)).toEqual(b)
    expect('emEspera' in c.outros.find((o) => o.planoId === b.planoId)!).toBe(false)
    expect(planosSemEspera(c)).toHaveLength(3)
    expect(trocarPlano(c, b.planoId!).atual.planoId).toBe(b.planoId)
  })

  it('a espera sobrevive ao documento salvo, à migração e ao backup; plano antigo continua normal', () => {
    const c = colocarEmEspera(cofre3(), b.planoId!)
    const lido = desserializar(JSON.parse(JSON.stringify(serializar(c))), migrar)
    expect(planosEmEspera(lido).map((p) => p.planoId)).toEqual([b.planoId])
    const bk = lerBackup(JSON.stringify(montarBackup(c)), migrar)
    expect(bk.ok && planosEmEspera(bk.cofre).length).toBe(1)
    const antigo = desserializar(JSON.parse(JSON.stringify(serializar({ atual: a, outros: [b] }))), migrar)
    expect(planosEmEspera(antigo)).toEqual([])
  })

  it('o resumo e a busca marcam o plano em espera', () => {
    const c = colocarEmEspera(cofre3(), b.planoId!)
    expect(resumoDoPlano(c.outros[0], false, HOJE).emEspera).toBe(true)
    expect(buscar('trf 3', [c.atual, ...c.outros]).some((r) => r.tipo === 'concurso' && r.detalhe === 'Plano em espera')).toBe(true)
  })

  it('a leitura do Tec continua entrando nas matérias do plano em espera (não se perde nada)', () => {
    const c = colocarEmEspera(cofre3(), b.planoId!)
    const nome = b.materias[0].nome
    const d = { lote: 'x1', leitura: HOJE, questoes: [[nome, 'Tema', 10, 7]] } as unknown as Parameters<typeof aplicarLeituraTec>[1]
    const r = aplicarLeituraTec(c.outros.find((o) => o.planoId === b.planoId)!, d, false)
    expect(r.estado.log.some((l) => l.resolvidas === 10)).toBe(true)
    expect(estaEmEspera(r.estado)).toBe(true)
  })
})
