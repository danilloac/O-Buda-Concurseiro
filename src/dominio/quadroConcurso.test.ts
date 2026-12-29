import { describe, expect, it } from 'vitest'
import { migrar } from '../dados/migracao'
import { lerBackup, montarBackup } from './backup'
import { assuntosDoEstado } from './dominioAssunto'
import { calcularNota } from './notaSimulada'
import {
  concluirConcurso,
  concursosDoPlano,
  concursosVivos,
  definirDataDoConcurso,
  definirQuestoesDaMateria,
  definirRegrasDoConcurso,
  estadoDoConcurso,
  itensDeConcursosEncerrados,
  notaDoConcurso,
  pesoDoConcurso,
  quadroResolvido,
  salvarQuadro,
} from './quadroConcurso'
import type { EstadoApp } from './tipos'

import { AGORA, HOJE, comTrt4, comTrt8, plano } from './concursos.test.helpers'

describe('quais concursos o plano tem', () => {
  it('só há vários concursos quando o edital marca itens de pelo menos dois', () => {
    expect(concursosDoPlano(plano()).sort()).toEqual(['TRT 4', 'TRT 8'])
    const so = plano()
    const unico = { ...so, editalItens: so.editalItens.filter((i) => i.edital !== 'Só TRT 4') }
    expect(concursosDoPlano(unico)).toEqual([])
  })

  it('o plano sem nenhum quadro não muda: as prioridades são as de sempre', () => {
    const e = plano()
    expect(concursosVivos(e, HOJE)).toBeNull()
    const a = [...assuntosDoEstado(e, HOJE).values()].flatMap((d) => d.assuntos.map((x) => [x.n, x.ganho]))
    const b = [...assuntosDoEstado({ ...e, quadros: {} }, HOJE).values()].flatMap((d) => d.assuntos.map((x) => [x.n, x.ganho]))
    expect(b).toEqual(a)
  })
})

describe('teste 11: dois concursos com os mesmos conceitos e quadros/regras diferentes', () => {
  it('cada concurso tem a sua nota, calculada à mão: FCC por blocos e Cebraspe por pontos', () => {
    const e = comTrt8(comTrt4(plano()))
    const t4 = notaDoConcurso(e, 'TRT 4', HOJE)
    const t8 = notaDoConcurso(e, 'TRT 8', HOJE)

    // TRT 4: Gerais = (12×0,8 + 8×0,5) ÷ 20 × 10 = 6,8; Específicos = (10×0,8 + 30×0,5) ÷ 40 × 10 = 5,75
    expect(t4.res.blocos.map((b) => b.nome)).toEqual(['Conhecimentos Gerais', 'Conhecimentos Específicos'])
    expect(t4.res.blocos[0].nota).toBeCloseTo(6.8, 6)
    expect(t4.res.blocos[1].nota).toBeCloseTo(5.75, 6)
    // média pelo peso 1 e 2: (6,8 + 2 × 5,75) ÷ 3 = 6,1
    expect(t4.res.nota).toBeCloseTo(6.1, 6)
    // o bloco Específicos fica abaixo do mínimo de 6: mesmo com média acima do corte, o concurso elimina
    expect(t4.res.situacao).toBe('eliminado-bloco')

    // TRT 8: acertos líquidos = questões × (2 × acerto − 1): Português 20 × 0,6 = 12; Matemática 10 × 0 = 0; Direito 20 × 0,6 = 12; TI 40 × 0 = 0
    // pontos = 12 × 1 + 12 × 2 = 36, de 30 × 1 + 60 × 2 = 150 → 36 ÷ 150 × 10 = 2,4
    expect(t8.res.nota).toBeCloseTo(2.4, 6)
    expect(t8.res.pontosMax).toBe(150)
    expect(t8.res.pontos).toBeCloseTo(36, 6) // os 36 pontos de acertos × peso
    expect(t8.res.situacao).toBe('abaixo')

    // as duas projeções são diferentes e nenhuma é a do plano (que não tem quadro nem regra por concurso)
    expect(t4.res.nota).not.toBeCloseTo(t8.res.nota!, 1)
    expect(calcularNota(e, HOJE).nota).not.toBeCloseTo(t4.res.nota!, 3)
  })

  it('o total oficial nunca é inferido da quantidade de itens do edital', () => {
    const e = comTrt4(plano())
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    const total = q.blocos.map((b) => [b.nome, b.total, b.totalOrigem])
    expect(total).toEqual([
      ['Conhecimentos Gerais', 20, 'informado'],
      ['Conhecimentos Específicos', 40, 'informado'],
    ])
    // TRT 4 tem 6 itens em TI e 4 no total de Português, mas o quadro oficial não muda por isso
    expect(q.blocos[1].materias.find((m) => m.materia.id === 'ti')?.itens).toBe(6)
    expect(q.blocos[1].materias.find((m) => m.materia.id === 'ti')?.questoes).toBe(30)
    // sem quadro nenhum nada é inventado pelos itens: a matéria fica desconhecida e diz isso
    const sem = quadroResolvido(plano(), 'TRT 4', HOJE)
    expect(sem.blocos.flatMap((b) => b.materias).every((m) => m.origem === 'desconhecido')).toBe(true)
    expect(sem.blocos.every((b) => b.totalOrigem === 'soma' && b.total === null)).toBe(true)
    expect(sem.pendencias.map((p) => p.acao)).toEqual(expect.arrayContaining(['quadro', 'regras']))
  })

  it('o total do bloco é conservado: o que sobra do oficial vai para a matéria não informada', () => {
    // total oficial de Específicos = 40; só TI informada (30): Direito fica com os 10 que sobram
    let e = definirQuestoesDaMateria(plano(), 'TRT 4', 'ti', 30, 'oficial', AGORA)
    e = definirRegrasDoConcurso(e, 'TRT 4', { blocos: { 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } } }, true, 'total', AGORA)
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    const esp = q.blocos.find((b) => b.nome === 'Conhecimentos Específicos')!
    expect(esp.materias.find((m) => m.materia.id === 'dir')).toMatchObject({ questoes: 10, origem: 'restante' })
    expect(esp.somaTudo).toBeCloseTo(40, 9)
    // a estrutura que a conta usa também soma 40 no bloco e dá 10 ao Direito
    const est = calcularNota(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE)
    const bloco = est.blocos.find((b) => b.nome === 'Conhecimentos Específicos')!
    expect(bloco.questoes).toBe(40)
    expect(bloco.linhas.reduce((s, l) => s + l.questoes, 0)).toBeCloseTo(40, 9)
    expect(bloco.linhas.find((l) => l.materia.id === 'dir')?.questoes).toBeCloseTo(10, 9)
  })

  it('matérias que não batem com o total oficial viram conflito apontado, nunca ajuste em silêncio', () => {
    let e = definirQuestoesDaMateria(plano(), 'TRT 4', 'dir', 15, 'oficial', AGORA)
    e = definirQuestoesDaMateria(e, 'TRT 4', 'ti', 30, 'oficial', AGORA)
    e = definirRegrasDoConcurso(e, 'TRT 4', { blocos: { 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: null } } }, true, 'total', AGORA)
    const q = quadroResolvido(e, 'TRT 4', HOJE)
    expect(q.conflitos).toHaveLength(1)
    expect(q.conflitos[0]).toContain('45')
    expect(q.conflitos[0]).toContain('40')
    // auditoria de 29/12 (achado A): com conflito não há nota "parcial": a nota fica indisponível e a mensagem diz o que corrigir
    const n = notaDoConcurso(e, 'TRT 4', HOJE)
    expect(n.leitura).toBe('conflito')
    expect(n.res.nota).toBeNull()
    expect(n.motivoParcial.join(' ')).toContain('45')
  })

  it('os assuntos exclusivos de cada concurso ficam separados e o comum vale para os dois', () => {
    const e = plano()
    const t8 = estadoDoConcurso(e, 'TRT 8', HOJE).editalItens.map((i) => i.item)
    const t4 = estadoDoConcurso(e, 'TRT 4', HOJE).editalItens.map((i) => i.item)
    expect(t8).toContain('Redação oficial do TRT 8')
    expect(t8).not.toContain('Governança do TRT 4')
    expect(t4).toContain('Governança do TRT 4')
    expect(t4).not.toContain('Redação oficial do TRT 8')
    expect(t8).toContain('Sintaxe')
    expect(t4).toContain('Sintaxe')
    expect(quadroResolvido(e, 'TRT 8', HOJE).exclusivos).toBe(1)
    expect(quadroResolvido(e, 'TRT 4', HOJE).exclusivos).toBe(2)
  })

  it('o tempo não duplica e o assunto comum serve aos dois: o ganho soma os dois concursos, o esforço fica um só', () => {
    const e = comTrt8(comTrt4(plano()))
    const antes = assuntosDoEstado(plano(), HOJE)
    const depois = assuntosDoEstado(e, HOJE)
    const sintaxeAntes = antes.get('port')!.assuntos.find((a) => a.item === 'Sintaxe')!
    const sintaxe = depois.get('port')!.assuntos.find((a) => a.item === 'Sintaxe')!
    expect(sintaxe.serve).toEqual(['TRT 8', 'TRT 4'])
    expect(sintaxe.horas).toBe(sintaxeAntes.horas)
    // ganho da Sintaxe = soma do ganho dela em cada concurso × o peso (urgência) de cada um
    const w8 = pesoDoConcurso(e, 'TRT 8', HOJE)
    const w4 = pesoDoConcurso(e, 'TRT 4', HOJE)
    const a8 = assuntosDoEstado({ ...estadoDoConcurso(e, 'TRT 8', HOJE), quadros: undefined }, HOJE).get('port')!.assuntos.find((a) => a.item === 'Sintaxe')!
    const a4 = assuntosDoEstado({ ...estadoDoConcurso(e, 'TRT 4', HOJE), quadros: undefined }, HOJE).get('port')!.assuntos.find((a) => a.item === 'Sintaxe')!
    expect(sintaxe.ganho).toBeCloseTo(a8.ganho * w8 + a4.ganho * w4, 9)
    expect(sintaxe.porHora).toBeCloseTo(sintaxe.ganho / sintaxe.horasAteReavaliar, 9)
    // o exclusivo de um concurso só soma o dele
    const redacao = depois.get('port')!.assuntos.find((a) => a.item === 'Redação oficial do TRT 8')!
    expect(redacao.serve).toBeUndefined()
  })

  it('a urgência pesa: a prova mais perto vale mais, e a importância pessoal também', () => {
    const e = comTrt8(comTrt4(plano()))
    // TRT 8 em 20 dias (1,5) e TRT 4 em 34 dias (1,25)
    expect(pesoDoConcurso(e, 'TRT 8', HOJE)).toBe(1.5)
    expect(pesoDoConcurso(e, 'TRT 4', HOJE)).toBe(1.25)
    const alta = salvarQuadro(e, 'TRT 4', { prioridade: 'alta' }, 'importância', AGORA)
    expect(pesoDoConcurso(alta, 'TRT 4', HOJE)).toBeCloseTo(1.5 * 1.25, 9)
  })
})

describe('prova concluída deixa de influenciar o plano', () => {
  it('a data que passou encerra o concurso: peso 0, seus assuntos exclusivos saem das prioridades e o histórico fica', () => {
    const e = comTrt8(comTrt4(plano()))
    const depoisDoTrt8 = '2027-01-20'
    expect(pesoDoConcurso(e, 'TRT 8', depoisDoTrt8)).toBe(0)
    expect(pesoDoConcurso(e, 'TRT 4', depoisDoTrt8)).toBeGreaterThan(0)
    const antes = assuntosDoEstado(e, HOJE).get('port')!.assuntos.map((a) => a.item)
    const depois = assuntosDoEstado(e, depoisDoTrt8).get('port')!.assuntos.map((a) => a.item)
    expect(antes).toContain('Redação oficial do TRT 8')
    expect(depois).not.toContain('Redação oficial do TRT 8')
    expect(depois).toContain('Sintaxe')
    // nada some do plano: o item, o Log e o quadro continuam
    expect(e.editalItens.some((i) => i.item === 'Redação oficial do TRT 8')).toBe(true)
    expect(itensDeConcursosEncerrados(e, depoisDoTrt8).size).toBe(1)
    // com o TRT 8 encerrado, o ganho do assunto comum é só o do TRT 4
    const s = assuntosDoEstado(e, depoisDoTrt8).get('port')!.assuntos.find((a) => a.item === 'Sintaxe')!
    expect(s.serve).toBeUndefined()
  })

  it('marcar como concluída à mão encerra antes da data, e reabrir desfaz', () => {
    const e = comTrt8(comTrt4(plano()))
    const fim = concluirConcurso(e, 'TRT 8', HOJE, AGORA)
    expect(pesoDoConcurso(fim, 'TRT 8', HOJE)).toBe(0)
    expect(notaDoConcurso(fim, 'TRT 8', HOJE).prova).toMatchObject({ encerrado: true, por: 'manual' })
    const volta = concluirConcurso(fim, 'TRT 8', null, AGORA)
    expect(pesoDoConcurso(volta, 'TRT 8', HOJE)).toBe(1.5)
    expect(volta.quadros?.['TRT 8'].historico.map((h) => h.resumo)).toEqual(expect.arrayContaining(['Prova marcada como concluída', 'Prova reaberta']))
  })
})

describe('teste 12: cobertura e honestidade da nota', () => {
  function com59(): EstadoApp {
    // 100 questões: Gerais 40 (Português 24, Matemática 16) e Específicos 60 (Direito 35, TI 25); só Português e Direito têm dados: 59%
    let e = plano({ log: plano().log.filter((l) => l.materiaId === 'port' || l.materiaId === 'dir') })
    for (const [id, q] of [
      ['port', 24],
      ['mat', 16],
      ['dir', 35],
      ['ti', 25],
    ] as const)
      e = definirQuestoesDaMateria(e, 'TRT 4', id, q, 'oficial', AGORA)
    return definirRegrasDoConcurso(
      e,
      'TRT 4',
      { formula: 'blocos', notaMinima: 6, blocos: { 'Conhecimentos Gerais': { questoes: 40, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 60, peso: 2, minimo: null } } },
      true,
      'regras',
      AGORA,
    )
  }

  it('com 59% de cobertura a nota é parcial: nada de apto, e o cenário das matérias sem dados é o pior caso', () => {
    const r = notaDoConcurso(com59(), 'TRT 4', HOJE)
    expect(Math.round(r.res.cobertura * 100)).toBe(59)
    expect(r.leitura).toBe('parcial')
    expect(r.motivoParcial.join(' ')).toContain('59%')
    // nota com os dados conhecidos: Gerais 24 × 0,8 ÷ 24 = 8 e Específicos 35 × 0,8 ÷ 35 = 8 → 8
    expect(r.res.nota).toBeCloseTo(8, 6)
    // prova completa sem dados = zero nas matérias sem dados: Gerais 19,2 ÷ 40 × 10 = 4,8; Específicos 28 ÷ 60 × 10 = 4,6667; (4,8 + 2 × 4,6667) ÷ 3 = 4,7111
    expect(r.res.notaPior).toBeCloseTo(4.7111, 3)
    expect(r.res.semDados.map((m) => m.nome)).toEqual(['Matemática', 'Tecnologia da Informação'])
  })

  it('regra não conferida no edital também deixa a leitura parcial, mesmo com todos os dados', () => {
    const e = salvarQuadro(comTrt4(plano()), 'TRT 4', { regrasConfirmadas: false }, 'hipótese', AGORA)
    const r = notaDoConcurso(e, 'TRT 4', HOJE)
    expect(r.quadro.regrasOrigem).toBe('hipotese')
    expect(r.leitura).toBe('parcial')
    expect(r.motivoParcial.join(' ')).toContain('não foram conferidas')
  })

  it('com quadro, regras e cobertura completos a leitura é conclusiva', () => {
    const e = { ...comTrt4(plano()) }
    const r = notaDoConcurso(e, 'TRT 4', HOJE)
    expect(r.res.cobertura).toBe(1)
    expect(r.leitura).toBe('conclusiva')
  })
})

describe('data da prova e versão do quadro', () => {
  it('a data muda só a prova daquele concurso; sem data, o concurso é pré-edital e não pesa por urgência', () => {
    const e = plano()
    const sem = definirDataDoConcurso(e, 'TRT 4', '')
    expect(sem.provas.find((p) => p.id === 'trt4')?.data).toBe('')
    expect(sem.provas.find((p) => p.id === 'trt8')?.data).toBe('2027-01-17')
    expect(pesoDoConcurso(salvarQuadro(sem, 'TRT 4', {}, 'x', AGORA), 'TRT 4', HOJE)).toBe(1)
  })

  it('cada mudança sobe a versão e fica no histórico, para saber com qual quadro uma nota foi calculada', () => {
    const e = comTrt4(plano())
    const q = e.quadros!['TRT 4']
    expect(q.versao).toBe(5) // 4 matérias + as regras
    expect(q.historico[0].resumo).toBe('Regras do edital do TRT 4')
    expect(q.historico).toHaveLength(5)
  })
})

describe('teste 19: dados antigos, backup e reversão', () => {
  it('o estado antigo (sem quadros) abre igual', () => {
    const e = plano()
    const m = migrar(JSON.parse(JSON.stringify(e)) as EstadoApp)
    expect(m.quadros).toBeUndefined()
    expect(m.editalItens).toEqual(e.editalItens)
    expect(m.log).toEqual(e.log)
  })

  it('o backup leva os quadros e restaura igual; apagar o campo devolve o plano ao de antes', () => {
    const e = comTrt8(comTrt4({ ...plano(), planoId: 'p1' }))
    const volta = lerBackup(JSON.stringify(montarBackup({ atual: e, outros: [] } as never)), migrar)
    expect(volta.ok).toBe(true)
    if (!volta.ok) return
    expect(volta.cofre.atual.quadros).toEqual(e.quadros)
    const { quadros: _q, ...sem } = e
    const antes = [...assuntosDoEstado(sem as EstadoApp, HOJE).values()].flatMap((d) => d.assuntos.map((a) => [a.n, a.ganho]))
    expect(antes.length).toBeGreaterThan(0)
    // o Log, as sessões e o edital não mudaram em nada
    expect(volta.cofre.atual.log).toEqual(e.log)
    expect(volta.cofre.atual.editalItens).toEqual(e.editalItens)
  })
})
