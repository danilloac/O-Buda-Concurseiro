import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { assuntosDoEstado } from './dominioAssunto'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import {
  chaveAssunto,
  comGanhoCompartilhado,
  corrigirLigacao,
  decidirLigacao,
  fatorUrgencia,
  ligacoesDosPlanos,
  planosEmFoco,
  rankingDosConcursos,
  visaoDosConcursos,
} from './multiConcurso'
import { apagarPlano, desserializar, serializar, trocarPlano, type Cofre } from './planos'
import type { ConfigConcursos, EstadoApp, ItemEdital, LogQuestao } from './tipos'

const HOJE = '2026-12-28'

/** Plano com a matéria da prova e 4 itens: Alfa (60%), Beta (30%), Gama (10%), Delta (0). */
function plano(id: string, nome: string, textos: [string, string, string, string], prova = '2027-01-20'): EstadoApp {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const incid = [6, 3, 1, 0]
  const item = (n: number, t: string): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: t, edital: '', nivel: 1, incid: incid[n - 1] })
  return {
    ...e0,
    planoId: id,
    parametros: { ...e0.parametros, concurso: nome },
    provas: prova ? [{ id: `p-${id}`, nome, banca: 'X', data: prova }] : [],
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    log: [],
    equivalencias: {},
    editalItens: textos.map((t, i) => item(i + 1, t)),
  }
}
const mat = (e: EstadoApp) => e.materias.find((m) => e.editalItens[0].materiaId === m.id)!.id
const reg = (e: EstadoApp, topico: string, _n: number, resolvidas: number, acertos: number, id = `r-${topico}-${resolvidas}`): LogQuestao => ({
  id,
  data: '2026-12-20',
  materiaId: mat(e),
  topico,
  resolvidas,
  acertos,
  obs: '',
})
const ligar = (e: EstadoApp, topico: string, n: number): EstadoApp => ({ ...e, equivalencias: { ...e.equivalencias, [`${mat(e)}|${topico.toLowerCase()}`]: { n, item: e.editalItens[n - 1].item, origem: 'manual' } } })

const TEXTOS: [string, string, string, string] = ['Normalização de dados', 'Modelagem relacional', 'Índices e consultas', 'Transações']
const A = () => plano('a', 'TRT 8', TEXTOS)
const B = () => plano('b', 'TRT 4', TEXTOS)
const emFoco = (extra: Partial<ConfigConcursos> = {}): ConfigConcursos => ({ emFoco: ['a', 'b'], prioridade: {}, ligacoes: [], ...extra })

describe('vários concursos', () => {
  it('com um concurso só em foco nada muda', () => {
    const a = A()
    const c: Cofre = { atual: a, outros: [B()] }
    expect(planosEmFoco(c, HOJE)).toEqual([])
    const v = visaoDosConcursos(c, HOJE)
    expect(v.multi).toBe(false)
    expect(v.estado).toBe(a)
    const um = visaoDosConcursos({ ...c, concursos: { emFoco: ['a'], prioridade: {}, ligacoes: [] } }, HOJE)
    expect(um.multi).toBe(false)
    // O plano ativo precisa estar entre os marcados.
    expect(planosEmFoco({ atual: a, outros: [B(), plano('c', 'TRF', TEXTOS)], concursos: emFoco({ emFoco: ['b', 'c'] }) }, HOJE)).toEqual([])
  })

  it('assunto de mesmo texto liga sozinho; parecido só pelo nome espera confirmação e não conta', () => {
    const b = plano('b', 'TRT 4', ['Normalização de dados', 'Modelagem relacional de dados', 'Índices e consultas', 'Transações'])
    const ligs = ligacoesDosPlanos([A(), b], undefined)
    const alfa = ligs.find((l) => l.a.item === 'Normalização de dados')!
    expect(alfa.situacao).toBe('automatica')
    const beta = ligs.find((l) => l.a.item === 'Modelagem relacional')
    expect(beta?.situacao).toBe('pendente')
    // Confirmar passa a valer; desfazer a automática tira da conta.
    const k1 = decidirLigacao(undefined, beta!, 'confirmada')
    expect(ligacoesDosPlanos([A(), b], k1).find((l) => l.chave === beta!.chave)!.situacao).toBe('confirmada')
    const k2 = decidirLigacao(undefined, alfa, 'desfeita')
    expect(ligacoesDosPlanos([A(), b], k2).find((l) => l.chave === alfa.chave)!.situacao).toBe('desfeita')
  })

  it('o que foi estudado em um concurso vale no outro sem copiar o registro', () => {
    const a0 = A()
    const a = { ...ligar(a0, 'normalizacao x', 1), log: [reg(a0, 'normalizacao x', 1, 20, 8)] }
    const b = B()
    const c: Cofre = { atual: b, outros: [a], concursos: emFoco() }
    const v = visaoDosConcursos(c, HOJE)
    expect(v.multi).toBe(true)
    const alfa = assuntosDoEstado(v.estado, HOJE).get(mat(b))!.assuntos.find((x) => x.n === 1)!
    expect(alfa.dominio.resolvidas).toBe(20)
    expect(alfa.dominio.acertos).toBe(8)
    // O plano em si continua sem registros: nada foi copiado.
    expect(b.log).toHaveLength(0)
    expect(c.atual.log).toHaveLength(0)
    // Zerar as questões do plano de origem vale na hora.
    const zerado: Cofre = { ...c, outros: [{ ...a, log: [] }] }
    const sem = assuntosDoEstado(visaoDosConcursos(zerado, HOJE).estado, HOJE).get(mat(b))!.assuntos.find((x) => x.n === 1)!
    expect(sem.dominio.resolvidas).toBe(0)
  })

  it('não conta em dobro: mesmo id, ou mesma data, tópico e contagem (leitura do Tec que entra em todos os planos)', () => {
    const a0 = A()
    const linha = reg(a0, 'normalizacao x', 1, 20, 8, 'comum')
    const a = { ...ligar(a0, 'normalizacao x', 1), log: [linha] }
    const b0 = B()
    const copia = { ...ligar(b0, 'normalizacao x', 1), log: [{ ...linha, id: 'outro-id' }] }
    const v = visaoDosConcursos({ atual: copia, outros: [a], concursos: emFoco() }, HOJE)
    expect(v.estado.log).toHaveLength(1)
    const mesmoId = { ...ligar(b0, 'normalizacao x', 1), log: [linha] }
    expect(visaoDosConcursos({ atual: mesmoId, outros: [a], concursos: emFoco() }, HOJE).estado.log).toHaveLength(1)
  })

  it('ligação pendente ou desfeita não leva registros; a confirmada leva', () => {
    const a0 = A()
    const a = { ...ligar(a0, 'beta x', 2), log: [reg(a0, 'beta x', 2, 12, 6)] }
    const b = plano('b', 'TRT 4', ['Normalização de dados', 'Modelagem relacional de dados', 'Índices e consultas', 'Transações'])
    const pendente = visaoDosConcursos({ atual: b, outros: [a], concursos: emFoco() }, HOJE)
    expect(pendente.estado.log).toHaveLength(0)
    const lig = pendente.ligacoes.find((l) => l.situacao === 'pendente')!
    const confirmada = visaoDosConcursos({ atual: b, outros: [a], concursos: decidirLigacao(emFoco(), lig, 'confirmada') }, HOJE)
    expect(confirmada.estado.log).toHaveLength(1)
    expect(confirmada.estado.log[0].materiaId).toBe(mat(b))
  })

  it('corrigir uma ligação troca o item do outro plano', () => {
    const b = plano('b', 'TRT 4', ['Normalização de dados', 'Modelagem relacional de dados', 'Índices e consultas', 'Transações'])
    const lig = ligacoesDosPlanos([A(), b], undefined).find((l) => l.situacao === 'pendente')!
    const alvo = { ...lig.b, n: 3, item: 'Índices e consultas' }
    const k = corrigirLigacao(undefined, lig, alvo)
    const depois = ligacoesDosPlanos([A(), b], k)
    expect(depois.find((l) => l.chave === lig.chave)!.situacao).toBe('desfeita')
    expect(depois.some((l) => l.origem === 'manual' && l.situacao === 'confirmada' && l.b.item === 'Índices e consultas')).toBe(true)
  })

  it('o ganho dos outros concursos entra no assunto em comum, uma vez só, pelo peso de cada concurso', () => {
    const b = B()
    const a = A()
    const c: Cofre = { atual: b, outros: [a], concursos: emFoco() }
    const v = visaoDosConcursos(c, HOJE)
    const linhas = linhasDoGiro(b)
    const base = assuntosDoEstado(v.estado, HOJE)
    const prio = prioridadesDasMaterias(v.estado, linhas, HOJE)
    const alfaAntes = base.get(mat(b))!.assuntos.find((x) => x.n === 1)!
    const { assuntos, prioridades } = comGanhoCompartilhado(base, prio, v.serve)
    const alfa = assuntos.get(mat(b))!.assuntos.find((x) => x.n === 1)!
    expect(alfa.serve).toEqual(['TRT 8'])
    // Planos iguais e mesmo peso: o ganho do assunto dobra e o esforço continua o mesmo.
    expect(alfa.ganho).toBeCloseTo(alfaAntes.ganho * 2, 6)
    expect(alfa.horas).toBe(alfaAntes.horas)
    expect(prioridades.get(mat(b))!.porHora).toBeGreaterThan(prio.get(mat(b))!.porHora)
    // O ranking conta o assunto em comum uma vez, com os dois concursos.
    const r = rankingDosConcursos(v, HOJE)
    const l = r.find((x) => x.item === 'Normalização de dados')!
    expect(l.compartilhado).toBe(true)
    expect(l.em).toHaveLength(2)
    expect(r.filter((x) => x.item === 'Normalização de dados')).toHaveLength(1)
    expect(v.serve.get(chaveAssunto(mat(b), 1))?.extra).toBeGreaterThan(0)
  })

  it('prioridade e data da prova mudam o peso; prova que passou fica de fora', () => {
    expect(fatorUrgencia(null)).toBe(1)
    expect(fatorUrgencia(10)).toBeGreaterThan(fatorUrgencia(90))
    expect(fatorUrgencia(90)).toBeGreaterThan(fatorUrgencia(300))
    expect(fatorUrgencia(-1)).toBe(0)
    const a = A()
    const b = B()
    const alta = planosEmFoco({ atual: b, outros: [a], concursos: emFoco({ prioridade: { a: 'alta' } }) }, HOJE)
    expect(alta.find((p) => p.id === 'a')!.fator).toBeGreaterThan(alta.find((p) => p.id === 'b')!.fator)
    const velho = plano('a', 'TRT 8', TEXTOS, '2026-01-10')
    expect(planosEmFoco({ atual: b, outros: [velho], concursos: emFoco() }, HOJE)).toEqual([])
  })

  it('guarda e restaura a configuração; apagar um plano tira as ligações dele; trocar de plano mantém', () => {
    const k = emFoco({ ligacoes: [{ chave: 'x', a: { planoId: 'a', item: 'i' }, b: { planoId: 'b', item: 'j' }, estado: 'confirmada', origem: 'manual' }] })
    const c: Cofre = { atual: A(), outros: [B()], concursos: k }
    const lido = desserializar(JSON.parse(JSON.stringify(serializar(c))), migrar)
    expect(lido.concursos).toEqual(k)
    // Backups e documentos antigos, sem a configuração, continuam abrindo.
    expect(desserializar(JSON.parse(JSON.stringify(serializar({ atual: A(), outros: [] }))), migrar).concursos).toBeUndefined()
    expect(trocarPlano(c, 'b').concursos).toEqual(k)
    const sem = apagarPlano(c, 'b')
    expect(sem.concursos!.emFoco).toEqual(['a'])
    expect(sem.concursos!.ligacoes).toEqual([])
  })
})
