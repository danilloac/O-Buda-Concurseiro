import { describe, expect, it } from 'vitest'
import { estadoInicial as estadoVazio } from '../dados/inicial'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { novaMateria } from './config'
import { nivelDaMateria, pesosDoGiro } from './giro'
import { novoTopico, removerMateria, removerTopico, topicosDe } from './materias'
import { apagarPlano, baseHistorica, comId, desserializar, planoNovo, religar, serializar, trocarPlano, type Cofre } from './planos'
import { editarSessao, registrarSessao } from './sessoes'
import { aplicarLeituraTec } from './tec'

const base = () => comId(estadoInicial())
const opc = { nome: 'TRF 3', origemId: 'principal', copiarMaterias: false, copiarParametros: true }

describe('planos', () => {
  it('guarda os outros planos ao lado e lê de volta', () => {
    const a = base()
    const b = planoNovo(a, { ...opc, historico: 'nao' }, '2026-12-04', a.parametros)
    const c: Cofre = { atual: b, outros: [a] }
    const lido = desserializar(JSON.parse(JSON.stringify(serializar(c))), migrar)
    expect(lido.atual.planoId).toBe(b.planoId)
    expect(lido.outros.map((o) => o.planoId)).toEqual(['principal'])
    // Versão antiga do app lê o topo como antes.
    expect(migrar(serializar(c)).parametros.concurso).toBe('TRF 3')
  })

  it('plano novo nasce sem provas anteriores do plano de origem', () => {
    const a = { ...base(), provasAnteriores: [{ id: 'p1' } as never], incidenciaEmprestada: { 1: {} as never } }
    for (const historico of ['nao', 'balancear', 'trazer'] as const) {
      const b = planoNovo(a, { ...opc, historico }, '2026-12-04', a.parametros)
      expect(b.provasAnteriores).toBeUndefined()
      expect(b.incidenciaEmprestada).toBeUndefined()
    }
    expect(a.provasAnteriores).toHaveLength(1)
  })

  it('plano sem aproveitar dados nasce vazio e não mexe no outro plano', () => {
    const a = { ...base(), provasAnteriores: [{ id: 'p1' } as never] }
    const antes = JSON.stringify(a)
    const b = planoNovo(estadoVazio(), { ...opc, copiarParametros: false, historico: 'nao' }, '2026-12-04', a.parametros)
    expect(b.materias).toEqual([])
    expect(b.editalItens).toEqual([])
    expect(b.log).toEqual([])
    expect(b.revisao).toEqual([])
    expect(b.provasAnteriores).toBeUndefined()
    expect(b.fontes).toBeUndefined()
    expect(b.planoId).not.toBe(a.planoId)
    expect(JSON.stringify(a)).toBe(antes)
  })

  it('troca e apaga planos, sem apagar o último', () => {
    const a = base()
    const b = planoNovo(a, { ...opc, historico: 'nao' }, '2026-12-04', a.parametros)
    let c: Cofre = { atual: a, outros: [b] }
    c = trocarPlano(c, b.planoId!)
    expect(c.atual.planoId).toBe(b.planoId)
    c = apagarPlano(c, b.planoId!)
    expect(c.atual.planoId).toBe('principal')
    expect(c.outros).toHaveLength(0)
    expect(apagarPlano(c, 'principal')).toBe(c)
  })

  it('plano novo balanceia pelo histórico sem copiar o Log', () => {
    const a = base()
    const b0 = planoNovo(a, { ...opc, historico: 'balancear' }, '2026-12-04', a.parametros)
    expect(b0.log).toHaveLength(0)
    expect(b0.historicoBase!.length).toBeGreaterThan(0)
    const b = novaMateria(b0, 'Redes')
    const redes = b.materias.find((m) => m.nome === 'Redes')!
    const hist = baseHistorica(a).find((x) => x.materia === 'Redes')!
    const esperado = hist.acertos / hist.resolvidas >= 0.7 ? 'Facilidade' : 'Dificuldade'
    expect(nivelDaMateria(redes, b.log, b.historicoBase)).toBe(esperado)
    expect(pesosDoGiro(b).get(redes.id)!.nivel).toBe(esperado)
  })

  it('trazer o histórico religa as questões às matérias novas pelo nome', () => {
    const a = base()
    const b0 = planoNovo(a, { ...opc, historico: 'trazer' }, '2026-12-04', a.parametros)
    expect(b0.log.length).toBe(a.log.length)
    const b = religar(novaMateria(b0, 'redes'))
    const id = b.materias.find((m) => m.nome === 'redes')!.id
    const deRedes = a.log.filter((l) => a.materias.find((m) => m.id === l.materiaId)?.nome === 'Redes').length
    expect(b.log.filter((l) => l.materiaId === id).length).toBe(deRedes)
  })
})

describe('matérias e tópicos', () => {
  it('adiciona e apaga tópicos, acompanhando os itens do edital', () => {
    const e = base()
    const m = e.materias.find((x) => x.entraNoGiro)!
    const antes = topicosDe(e, m.id).length
    const e2 = novoTopico(e, m.id, 'Tópico novo')
    expect(topicosDe(e2, m.id)).toHaveLength(antes + 1)
    const n = topicosDe(e2, m.id).at(-1)!.n
    expect(topicosDe(removerTopico(e2, n), m.id)).toHaveLength(antes)
  })

  it('apagar matéria leva junto registros e tira do ciclo', () => {
    const e = base()
    const id = e.giro.ordem[0]
    const e2 = removerMateria(e, id)
    expect(e2.materias.some((m) => m.id === id)).toBe(false)
    expect(e2.giro.ordem).not.toContain(id)
    expect(e2.log.some((l) => l.materiaId === id)).toBe(false)
    expect(e2.editalItens.some((i) => i.materiaId === id)).toBe(false)
  })

  it('corrigir a matéria de uma sessão move os minutos no ciclo', () => {
    const e = base()
    const [x, y] = e.giro.ordem
    const s = registrarSessao(e, { data: e.giro.inicio, materiaId: x, frente: 'nucleo', minutos: 30 })
    const id = s.sessoes.at(-1)!.id
    const c = editarSessao(s, id, { materiaId: y })
    expect(c.giro.marcacoes[x]?.nucleo ?? 0).toBe(e.giro.marcacoes[x]?.nucleo ?? 0)
    expect(c.giro.marcacoes[y].nucleo).toBe((e.giro.marcacoes[y]?.nucleo ?? 0) + 30)
    expect(c.sessoes.find((z) => z.id === id)!.materiaId).toBe(y)
  })
})

describe('Tec em outros planos', () => {
  it('sem criar matérias, ignora as que o plano não tem', () => {
    const e = { ...base(), materias: base().materias.filter((m) => m.nome === 'Redes') }
    const r = aplicarLeituraTec(e, { lote: 'x', leitura: '2026-12-04', questoes: [['Redes', 'IP', 5, 4], ['Português', 'Crase', 3, 1]] }, false)
    expect(r.resumo.questoes).toBe(1)
    expect(r.estado.materias).toHaveLength(1)
  })
})

describe('acerto por item do edital', () => {
  it('liga o tópico do Tec ao item parecido', async () => {
    const { acertoPorItem } = await import('./materias')
    const itens = [
      { n: 1, bloco: '', materiaId: 'pt', item: 'Concordância nominal e verbal', edital: '' },
      { n: 2, bloco: '', materiaId: 'pt', item: 'Vozes do verbo', edital: '' },
    ]
    const l = (topico: string, r: number, a: number) => ({ id: topico, data: '2026-12-01', materiaId: 'pt', topico, resolvidas: r, acertos: a, obs: '' })
    const x = acertoPorItem(itens, [l('Concordância (Verbal e Nominal)', 6, 2), l('Vozes Verbais', 6, 5), l('Conjunção', 9, 6)])
    expect(x.porItem.get(1)).toMatchObject({ resolvidas: 6, acertos: 2 })
    expect(x.porItem.get(2)).toMatchObject({ resolvidas: 6, acertos: 5 })
    expect(x.soltos.map((s) => s.topico)).toEqual(['Conjunção'])
  })
})
