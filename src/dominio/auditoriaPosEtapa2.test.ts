import { describe, expect, it } from 'vitest'
import { linhasDoGiro } from './giro'
import { prioridadesDasMaterias } from './dominioMateria'
import { assuntosDoEstado } from './dominioAssunto'
import { estadoDoConcurso, pesoDoConcurso, definirQuestoesDaMateria } from './quadroConcurso'
import { AGORA, HOJE, comTrt4, comTrt8, plano } from './concursos.test.helpers'

const prio = (e: Parameters<typeof prioridadesDasMaterias>[0]) => prioridadesDasMaterias(e, linhasDoGiro(e), HOJE)

describe('pós-correções, etapa 2, item 3: o motor da matéria usa o quadro e a regra de cada concurso', () => {
  it('o ganho da matéria é a soma do ganho dela em cada concurso vivo × o peso dele; o esforço fica um só', () => {
    const e = comTrt8(comTrt4(plano()))
    const sem = prio({ ...plano() })
    const com = prio(e)
    const w8 = pesoDoConcurso(e, 'TRT 8', HOJE)
    const w4 = pesoDoConcurso(e, 'TRT 4', HOJE)
    const p8 = prio({ ...estadoDoConcurso(e, 'TRT 8', HOJE) })
    const p4 = prio({ ...estadoDoConcurso(e, 'TRT 4', HOJE) })
    for (const id of ['port', 'mat', 'dir', 'ti']) {
      expect(com.get(id)!.ganho).toBeCloseTo(p8.get(id)!.ganho * w8 + p4.get(id)!.ganho * w4, 9)
      // o esforço é um só: a soma dos assuntos que rendem em algum concurso vivo (a conta do assunto), não o custo do quadro único do plano
      const doAssunto = (assuntosDoEstado(e, HOJE).get(id)?.assuntos ?? []).filter((a) => a.ganho > 0.0005).reduce((s, a) => s + a.horasAteReavaliar, 0)
      expect(com.get(id)!.horas).toBeCloseTo(doAssunto, 9)
      expect(sem.get(id)!.horas).toBeGreaterThan(0)
      expect(com.get(id)!.porHora).toBeCloseTo(com.get(id)!.ganho / com.get(id)!.horas, 9)
    }
    // os dois quadros diferem de verdade (o teste não passa por acaso)
    expect(p8.get('ti')!.ganho).not.toBeCloseTo(p4.get('ti')!.ganho, 3)
  })

  it('sem quadro nenhum a conta é a de sempre (com o número de questões do plano)', () => {
    // (29/12, achado C) o ganho em pontos exige questões conhecidas: sem número nenhum o app não usa os itens do edital no lugar
    const base = plano()
    const e = { ...base, materias: base.materias.map((m) => ({ ...m, questoesProva: 10, questoesOrigem: 'digitado' as const })) }
    expect(prio(e).get('ti')!.ganho).toBeGreaterThan(0)
  })

  it('sem nenhum número de questões o ganho em pontos fica indisponível, não inventado pelos itens', () => {
    const p = prio(plano()).get('ti')!
    expect(p.ganho).toBe(0)
    expect(p.retornoIndisponivel).toBe(true)
  })

  it('matéria que só tem questões num concurso já concluído não puxa o dia', () => {
    let e = comTrt8(comTrt4(plano()))
    e = { ...e, provas: e.provas!.map((p) => (p.id === 'trt8' ? { ...p, data: '2026-12-01' } : p)) }
    e = definirQuestoesDaMateria(e, 'TRT 4', 'port', 0, 'oficial', AGORA)
    const p = prio(e).get('port')!
    expect(p.ganho).toBeCloseTo(0, 9)
  })
})

describe('item 3: a nota individual e o motor usam os mesmos pesos', () => {
  it('as questões e o valor de cada questão da matéria no motor são os da nota do concurso', async () => {
    const { notaDoConcurso } = await import('./quadroConcurso')
    const { pesosNaProva } = await import('./dominioMateria')
    const e = comTrt8(comTrt4(plano()))
    for (const c of ['TRT 8', 'TRT 4']) {
      const n = notaDoConcurso(e, c, HOJE)
      const naProva = pesosNaProva(estadoDoConcurso(e, c, HOJE), HOJE)
      for (const b of n.res.blocos) for (const l of b.linhas) {
        expect(naProva.get(l.materia.id)!.questoes).toBe(l.questoes)
        expect(naProva.get(l.materia.id)!.valorQ).toBeCloseTo(b.valorQuestao * (n.quadro.regras.anulaErrada ? 2 : 1), 9)
      }
    }
  })
})
