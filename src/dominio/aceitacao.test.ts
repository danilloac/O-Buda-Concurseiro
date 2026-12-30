import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { lerBackup, montarBackup } from './backup'
import { assuntosDoEstado, assuntoSugerido, matrizDeAssuntos } from './dominioAssunto'
import { pesosNaProva, prioridadesDasMaterias } from './dominioMateria'
import { linhasDoEdital } from './editalInteligente'
import { linhasDoGiro } from './giro'
import { mapaDoEstado } from './mapaPontos'
import { calcularNota, estruturaDaProva, regrasDe } from './notaSimulada'
import type { ItemFila } from './sessoes'
import { retomadaDoItem, textoDaRetomada } from './tenhoMinutos'
import type { EstadoApp, ItemEdital, SessaoEstudo } from './tipos'

const HOJE = '2026-12-28'

function plano(): { e: EstadoApp; id: string; nome: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    edital: {},
    editalItens: [item(1, 'Alfa', 6), item(2, 'Beta', 3), item(3, 'Gama', 1)],
    log: [{ id: 'l1', data: '2026-12-20', materiaId: m.id, topico: 'Alfa', resolvidas: 30, acertos: 15, obs: '' }],
    equivalencias: { [`${m.id}|alfa`]: { n: 1, item: 'Alfa', origem: 'manual' } },
  }
  return { e, id: m.id, nome: m.nome }
}

describe('teste 8: o mesmo assunto em Hoje, Matriz, Edital, Pontos da prova e Nota simulada', () => {
  it('mesma incidência, peso, domínio e ganho em todas as telas', () => {
    const { e, id, nome } = plano()
    const porMateria = assuntosDoEstado(e, HOJE)
    const alfa = porMateria.get(id)!.assuntos.find((a) => a.n === 1)!

    // Matriz e Edital leem o mesmo assunto (mesmos números).
    const naMatriz = matrizDeAssuntos(e, HOJE)
    expect(JSON.stringify(naMatriz)).toContain('"Alfa"')
    const noEdital = linhasDoEdital(e, HOJE).get(1)!.assunto
    expect(noEdital.incidencia).toEqual(alfa.incidencia)
    expect(noEdital.dominio).toEqual(alfa.dominio)
    expect(noEdital.ganho).toBe(alfa.ganho)

    // Hoje: o assunto sugerido sai do mesmo cálculo.
    const sugerido = assuntoSugerido(porMateria.get(id), undefined)
    if (sugerido) {
      const igual = porMateria.get(id)!.assuntos.find((a) => a.n === sugerido.n)!
      expect(sugerido.ganho).toBe(igual.ganho)
      expect(sugerido.dominio.estimado).toBe(igual.dominio.estimado)
    }

    // Pontos da prova: mesma parte e mesmas questões esperadas.
    const topico = mapaDoEstado(e, HOJE).materias.find((m) => m.nome === nome)!.topicos.find((t) => t.texto === 'Alfa')!
    expect(topico.parte).toBeCloseTo(alfa.incidencia.parte, 9)
    expect(topico.esperado).toBeCloseTo(alfa.incidencia.esperado!, 9)
    expect(alfa.incidencia.parte).toBeCloseTo(0.6, 9) // 6 de 10 questões contadas nas provas

    // Nota simulada: as questões da matéria são as da estrutura única, e o ganho do assunto é questões × falta de acerto × valor da questão.
    const est = estruturaDaProva(e, HOJE).materias.get(id)!
    const soma = porMateria.get(id)!.assuntos.reduce((s, a) => s + (a.incidencia.esperado ?? 0), 0)
    expect(soma).toBeCloseTo(est.questoes, 6)
    expect(pesosNaProva(e, HOJE).get(id)!.questoes).toBeCloseTo(est.questoes, 9)
    const fator = regrasDe(e).anulaErrada ? 2 : 1
    const esperadoGanho = alfa.incidencia.esperado! * Math.max(0, e.parametros.metaAcerto - alfa.dominio.estimado) * est.valorQuestao * fator
    expect(alfa.ganho).toBeCloseTo(esperadoGanho, 9)
    expect(calcularNota(e, HOJE).blocos.flatMap((b) => b.linhas).find((l) => l.materia.id === id)!.questoes).toBeCloseTo(est.questoes, 9)
  })

  it('mesmo cenário, mesmos números: calcular duas vezes não muda nada', () => {
    const { e, id } = plano()
    const a = assuntosDoEstado(e, HOJE).get(id)!.assuntos.map((x) => [x.n, x.ganho, x.dominio.estimado])
    const b = assuntosDoEstado(e, HOJE).get(id)!.assuntos.map((x) => [x.n, x.ganho, x.dominio.estimado])
    expect(b).toEqual(a)
  })
})

describe('teste 12: preservação dos dados', () => {
  const legado = () => {
    const { e } = plano()
    const { sessoes: _s, agendadas: _a, simulados: _si, anotacoes: _an, ...resto } = e
    // Estado da versão 9, sem os campos novos e com a regra antiga "periodo" da Nota simulada.
    return { ...resto, versao: 9, materias: e.materias.map(({ temCauda: _t, ...m }) => m), notaSimulada: { periodo: 30, notaMinima: 6 } } as unknown as EstadoApp
  }

  it('abre estado antigo sem perder nem duplicar registros', () => {
    const antigo = legado()
    const novo = migrar(antigo)
    expect(novo.versao).toBe(10)
    expect(novo.log).toEqual(antigo.log)
    expect(new Set(novo.log.map((l) => l.id)).size).toBe(novo.log.length)
    expect(novo.materias.length).toBe(antigo.materias.length)
    expect(novo.editalItens).toEqual(antigo.editalItens)
    expect(novo.sessoes).toEqual([])
    // Regra antiga da Nota simulada continua legível.
    expect(calcularNota(novo, HOJE).blocos.length).toBeGreaterThan(0)
  })

  it('migrar duas vezes dá o mesmo resultado (idempotente)', () => {
    const uma = migrar(legado())
    expect(migrar(JSON.parse(JSON.stringify(uma)))).toEqual(uma)
  })

  it('recupera pelo backup depois de uma falha e recusa arquivo quebrado sem tocar nos dados', () => {
    const { e } = plano()
    const cheio: EstadoApp = { ...e, sessoes: [{ id: 's1', data: HOJE, materiaId: e.materias[0].id, frente: 'nucleo', minutos: 20, topico: '', obs: '', origem: 'foco', giro: e.giro.numero } as SessaoEstudo] }
    const texto = JSON.stringify(montarBackup({ atual: cheio, outros: [] }))
    // Falha: os dados atuais foram zerados.
    const zerado: EstadoApp = { ...cheio, log: [], sessoes: [] }
    expect(zerado.log.length).toBe(0)
    const r = lerBackup(texto, migrar)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.cofre.atual.log).toEqual(cheio.log)
      expect(r.cofre.atual.sessoes).toEqual(cheio.sessoes)
      expect(r.resumo.planos[0]).toMatchObject({ sessoes: 1, questoes: 1 })
    }
    // Backup cortado no meio: recusa com mensagem, sem lançar erro.
    const quebrado = lerBackup(texto.slice(0, Math.floor(texto.length / 2)), migrar)
    expect(quebrado.ok).toBe(false)
  })
})

describe('retomar atividade interrompida (seção 10)', () => {
  const item: ItemFila = { chave: 'm:x', frente: 'nucleo', materiaId: 'x', titulo: 'X', detalhe: '', minutos: 20 }
  const sessao = (minutos: number, data = HOJE): SessaoEstudo => ({ id: `s${minutos}${data}`, data, materiaId: 'x', frente: 'nucleo', minutos, topico: '', obs: '', origem: 'foco', giro: 1 })

  it('sem nada feito hoje não é continuação', () => {
    expect(retomadaDoItem({ sessoes: [sessao(10, '2026-12-27')], pareiEm: undefined }, item, HOJE)).toBeNull()
  })

  it('com sessão encerrada antes da hora, o item vira continuação e mostra onde parou', () => {
    const r = retomadaDoItem({ sessoes: [sessao(7), sessao(5)], pareiEm: { x: { texto: 'art. 54', em: HOJE } } }, item, HOJE)!
    expect(r).toEqual({ feito: 12, parouEm: 'art. 54' })
    expect(textoDaRetomada(r)).toMatch(/12 min.*Retome de: art\. 54/)
  })

  it('caderno de erros e revisão não têm continuação', () => {
    expect(retomadaDoItem({ sessoes: [sessao(7)], pareiEm: undefined }, { ...item, frente: 'erros', materiaId: undefined }, HOJE)).toBeNull()
  })
})
