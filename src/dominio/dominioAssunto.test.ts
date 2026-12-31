import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { assuntoSugerido, assuntosDoEstado, grupoDoAssunto, matrizDeAssuntos, rotuloDoAssunto } from './dominioAssunto'
import { definirEquivalencia, nomesTecDoItem } from './equivalencia'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import type { EstadoApp, ItemEdital, LogQuestao } from './tipos'

const HOJE = '2026-12-28'

/** Estado com a primeira matéria na prova e 4 itens no edital: A (60% das questões), B (30%), C (10%) e D (sem questões). */
function comEdital(incid: [number, number, number, number] = [6, 3, 1, 0]): { e: EstadoApp; id: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, incid })
  const e: EstadoApp = {
    ...e0,
    // Só a matéria do teste fica na prova (as outras valem 0 questões informadas: sem número elas receberiam parte do bloco pelo motor DPQ).
    materias: e0.materias.map((x) => (x.id === m.id ? x : { ...x, questoesProva: 0 })),
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    log: [],
    editalItens: [item(1, 'Assunto Alfa', incid[0]), item(2, 'Assunto Beta', incid[1]), item(3, 'Assunto Gama', incid[2]), item(4, 'Assunto Delta', incid[3])],
  }
  return { e, id: m.id }
}
const reg = (materiaId: string, topico: string, resolvidas: number, acertos: number, data = '2026-12-20'): LogQuestao => ({
  id: `${topico}-${data}-${resolvidas}`,
  data,
  materiaId,
  topico,
  resolvidas,
  acertos,
  obs: '',
})

describe('domínio por assunto', () => {
  it('a incidência de cada assunto vem do edital e as questões esperadas somam as da matéria', () => {
    const { e, id } = comEdital()
    const d = assuntosDoEstado(e, HOJE).get(id)!
    expect(d.assuntos.map((a) => a.incidencia.fonte)).toEqual(['incidencia', 'incidencia', 'incidencia', 'incidencia'])
    expect(d.assuntos[0].incidencia.parte).toBeCloseTo(0.6)
    const total = d.assuntos.reduce((s, a) => s + (a.incidencia.esperado ?? 0), 0)
    const questoes = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE).get(id)!.questoes
    expect(total).toBeCloseTo(questoes)
  })

  it('as questões do Log chegam ao assunto pela equivalência Tec × edital', () => {
    const { e, id } = comEdital()
    const e2 = { ...e, log: [reg(id, 'Assunto Beta - detalhes', 10, 4)], equivalencias: { [`${id}|Assunto Beta - detalhes`]: { n: 2, item: 'Assunto Beta', origem: 'manual' as const } } }
    const d = assuntosDoEstado(e2, HOJE).get(id)!
    const beta = d.assuntos.find((a) => a.n === 2)!
    expect(beta.dominio.resolvidas).toBe(10)
    expect(beta.dominio.acertos).toBe(4)
    expect(beta.topicosTec).toEqual(['Assunto Beta - detalhes'])
    expect(d.assuntos.find((a) => a.n === 1)!.dominio.resolvidas).toBe(0)
  })

  it('questões em tópico sem item no edital ficam de fora e são contadas à parte', () => {
    const { e, id } = comEdital()
    const e2 = { ...e, log: [reg(id, 'Zzz qqq xxx', 12, 6)], equivalencias: { [`${id}|Zzz qqq xxx`]: { n: 0, item: '', origem: 'manual' as const } } }
    const d = assuntosDoEstado(e2, HOJE).get(id)!
    expect(d.semItem).toBe(12)
    expect(d.topicosSemItem).toEqual(['Zzz qqq xxx'])
    expect(d.assuntos.every((a) => a.dominio.resolvidas === 0)).toBe(true)
  })

  it('100% em 2 questões vale menos confiança que 90% em 100 e fica provisório', () => {
    const { e, id } = comEdital()
    const eq = (t: string, n: number, item: string) => [`${id}|${t}`, { n, item, origem: 'manual' as const }] as const
    const e2 = {
      ...e,
      log: [reg(id, 'Assunto Alfa', 2, 2), reg(id, 'Assunto Beta', 100, 90)],
      equivalencias: Object.fromEntries([eq('Assunto Alfa', 1, 'Assunto Alfa'), eq('Assunto Beta', 2, 'Assunto Beta')]),
    }
    const d = assuntosDoEstado(e2, HOJE).get(id)!
    const alfa = d.assuntos[0]
    const beta = d.assuntos[1]
    expect(alfa.dominio.estimado).toBeLessThan(beta.dominio.estimado)
    expect(alfa.provisorio).toBe(true)
    expect(beta.provisorio).toBe(false)
    expect(rotuloDoAssunto(alfa).join(' ')).toMatch(/provisório/)
  })

  it('sugere o assunto de maior ganho por hora: alta incidência e domínio baixo vence', () => {
    const { e, id } = comEdital()
    const eq = (t: string, n: number) => [`${id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
    const e2 = {
      ...e,
      // Alfa (60%) bem dominado; Beta (30%) fraco; Gama (10%) muito fraco, mas cai pouco.
      log: [reg(id, 'Assunto Alfa', 80, 72), reg(id, 'Assunto Beta', 40, 14), reg(id, 'Assunto Gama', 40, 8)],
      equivalencias: Object.fromEntries([eq('Assunto Alfa', 1), eq('Assunto Beta', 2), eq('Assunto Gama', 3)]),
    }
    const d = assuntosDoEstado(e2, HOJE).get(id)!
    expect(assuntoSugerido(d)!.item).toBe('Assunto Beta')
    // Não usa só a taxa de erros: Gama erra mais, mas rende menos.
    const gama = d.assuntos.find((a) => a.n === 3)!
    const beta = d.assuntos.find((a) => a.n === 2)!
    expect(gama.dominio.estimado).toBeLessThan(beta.dominio.estimado)
    expect(beta.porHora).toBeGreaterThan(gama.porHora)
  })

  it('assunto sem incidência nem relevância é marcado como desconhecido e provisório', () => {
    const { e, id } = comEdital([0, 0, 0, 0])
    const d = assuntosDoEstado(e, HOJE).get(id)!
    expect(d.assuntos.every((a) => a.incidencia.desconhecida && a.provisorio)).toBe(true)
    expect(d.assuntos.every((a) => grupoDoAssunto(a) === 'sem-incidencia')).toBe(true)
    expect(rotuloDoAssunto(d.assuntos[0]).join(' ')).toMatch(/não tem incidência/)
  })

  it('assunto que não cai (incidência 0 com contagem na matéria) nunca é sugerido', () => {
    const { e, id } = comEdital()
    const d = assuntosDoEstado(e, HOJE).get(id)!
    expect(d.assuntos.find((a) => a.n === 4)!.ganho).toBe(0)
    expect(assuntoSugerido(d)!.n).not.toBe(4)
  })
})

describe('matriz incidência × domínio', () => {
  it('classifica nos quatro grupos, mais falta de diagnóstico', () => {
    const { e, id } = comEdital([60, 25, 10, 5])
    const eq = (t: string, n: number) => [`${id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
    const e2 = {
      ...e,
      log: [reg(id, 'Assunto Beta', 50, 45), reg(id, 'Assunto Gama', 50, 15), reg(id, 'Assunto Delta', 50, 47)],
      equivalencias: Object.fromEntries([eq('Assunto Beta', 2), eq('Assunto Gama', 3), eq('Assunto Delta', 4)]),
    }
    const m = matrizDeAssuntos(e2, HOJE)
    const grupo = (n: number) => (Object.entries(m.grupos).find(([, l]) => l.some((a) => a.n === n && a.materiaId === id)) ?? [''])[0]
    expect(grupo(1)).toBe('diagnosticar') // alta incidência, sem questões
    expect(grupo(3)).toBe('condicionada') // baixa incidência, fraco
    expect(grupo(4)).toBe('reduzida') // baixa incidência, forte
    expect(m.total).toBeGreaterThanOrEqual(4)
  })

  it('alta incidência e alto domínio é manutenção; alta incidência e baixo domínio é desenvolvimento', () => {
    const { e, id } = comEdital([70, 30, 0, 0])
    const eq = (t: string, n: number) => [`${id}|${t}`, { n, item: t, origem: 'manual' as const }] as const
    const forte = { ...e, log: [reg(id, 'Assunto Alfa', 60, 55)], equivalencias: Object.fromEntries([eq('Assunto Alfa', 1)]) }
    const fraco = { ...e, log: [reg(id, 'Assunto Alfa', 60, 20)], equivalencias: Object.fromEntries([eq('Assunto Alfa', 1)]) }
    const alfa = (est: EstadoApp) => assuntosDoEstado(est, HOJE).get(id)!.assuntos[0]
    expect(alfa(forte).zona).toBe(true)
    expect(grupoDoAssunto(alfa(forte))).toBe('manter')
    expect(grupoDoAssunto(alfa(fraco))).toBe('desenvolver')
  })

  it('o mesmo estado dá a mesma matriz', () => {
    const { e } = comEdital()
    const a = matrizDeAssuntos(e, HOJE)
    const b = matrizDeAssuntos(e, HOJE)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
})

describe('Por que esta? com o assunto', () => {
  it('traz o assunto sugerido da matéria entre os motivos', async () => {
    const { porQueDoItem } = await import('./tenhoMinutos')
    const { e, id } = comEdital()
    const linhas = linhasDoGiro(e)
    const motivos = porQueDoItem({ chave: 'x', titulo: 't', detalhe: '', minutos: 30, frente: 'nucleo', materiaId: id, topico: '' } as never, linhas, 'minimo', [], undefined, assuntosDoEstado(e, HOJE))
    expect(motivos.join(' ')).toMatch(/Assunto sugerido: Assunto Alfa/)
  })

  const comArvore = (e: EstadoApp, nomes: string[]): EstadoApp => ({
    ...e,
    fontes: { schemaVersion: 1, series: [], instantaneos: [{ ativo: true, arvoreCompleta: true, nos: nomes.map((nome, k) => ({ id: String(k), nome, paiId: null, nivel: 1, contagem: null, percentual: null })) }] },
  } as unknown as EstadoApp)

  it('sem árvore do Tec conhecida, item sem ligação não é rebaixado (pode existir no Tec e nunca ter sido feito)', () => {
    const { e, id } = comEdital([6, 3, 1, 0])
    const e2 = { ...e, log: [reg(id, 'Assunto Beta', 20, 10), reg(id, 'Assunto Gama', 20, 10)] }
    const d = assuntosDoEstado(e2, HOJE).get(id)!
    const alfa = d.assuntos.find((a) => a.n === 1)!
    expect(alfa.situacaoTec).toBe('desconhecido')
    expect(alfa.semEquivalenteTec).toBeFalsy()
    expect(assuntoSugerido(d)?.n).toBe(1)
  })

  it('com a árvore importada e nada parecido nela, o item vai para o fim e o texto explica', () => {
    const { e, id } = comEdital([6, 3, 1, 0])
    const e2 = comArvore({ ...e, log: [reg(id, 'Assunto Beta', 20, 10), reg(id, 'Assunto Gama', 20, 10)] }, ['Outra coisa qualquer'])
    const d = assuntosDoEstado(e2, HOJE).get(id)!
    const alfa = d.assuntos.find((a) => a.n === 1)!
    expect(alfa.situacaoTec).toBe('ausente')
    expect(assuntoSugerido(d)?.n).not.toBe(1)
    expect(rotuloDoAssunto(alfa).join(' ')).toContain('árvore do Tec importada não tem nenhum tópico parecido')
  })

  it('árvore não marcada como completa não rebaixa ninguém', () => {
    const { e, id } = comEdital([6, 3, 1, 0])
    const e2 = comArvore({ ...e, log: [reg(id, 'Assunto Beta', 20, 10)] }, ['Outra coisa qualquer'])
    ;(e2.fontes!.instantaneos[0] as { arvoreCompleta: boolean | null }).arvoreCompleta = null
    expect(assuntosDoEstado(e2, HOJE).get(id)!.assuntos.find((a) => a.n === 1)!.situacaoTec).toBe('desconhecido')
  })

  it('tópico da árvore parecido com o item não rebaixa e é apontado como provável', () => {
    const { e, id } = comEdital([6, 3, 1, 0])
    const e2 = comArvore({ ...e, log: [reg(id, 'Assunto Beta', 20, 10), reg(id, 'Assunto Gama', 20, 10)] }, ['Assunto Alfa (Tec)'])
    const d = assuntosDoEstado(e2, HOJE).get(id)!
    const alfa = d.assuntos.find((a) => a.n === 1)!
    expect(alfa.situacaoTec).toBe('provavel')
    expect(alfa.candidatosTec).toEqual(['Assunto Alfa (Tec)'])
    expect(alfa.semEquivalenteTec).toBeFalsy()
    expect(assuntoSugerido(d)?.n).toBe(1)
  })

  it('assunto estudado por fora (aula/PDF) sem questões não volta como primeira sugestão por 14 dias', () => {
    const { e, id } = comEdital([6, 3, 1, 0])
    const sessao = (data: string) => ({ id: 's' + data, data, materiaId: id, frente: 'aula' as const, minutos: 30, topico: 'Assunto Alfa', obs: '', origem: 'foco' as const, giro: 1 })
    const base = { ...e, log: [reg(id, 'Assunto Beta', 20, 10)] }
    const antes = assuntosDoEstado(base, HOJE).get(id)!
    expect(assuntoSugerido(antes)?.n).toBe(1)
    const depois = assuntosDoEstado({ ...base, sessoes: [sessao('2026-12-27')] }, HOJE).get(id)!
    const alfa = depois.assuntos.find((a) => a.n === 1)!
    expect(alfa.estudadoFora).toMatchObject({ minutos: 30, ultimo: '2026-12-27', recente: true })
    expect(assuntoSugerido(depois)?.n).not.toBe(1)
    expect(rotuloDoAssunto(alfa).join(' ')).toContain('estudou por fora')
    const velho = assuntosDoEstado({ ...base, sessoes: [sessao('2026-12-01')] }, HOJE).get(id)!
    expect(assuntoSugerido(velho)?.n).toBe(1)
  })

  it('estudo por fora: a revisão agendada vira lembrete; ligar a um tópico do Tec passa a medir pelas questões já feitas', () => {
    const { e, id } = comEdital([6, 3, 1, 0])
    const sessao = { id: 's1', data: '2026-12-27', materiaId: id, frente: 'aula' as const, minutos: 30, topico: 'Assunto Alfa', obs: '', origem: 'foco' as const, giro: 1 }
    const agendada = { id: 'r1', materiaId: id, topico: 'Assunto Alfa', estudadoEm: '2026-12-27', data: '2027-01-03', intervalo: 7, status: 'pendente' as const }
    const base = { ...e, sessoes: [sessao], agendadas: [agendada], log: [reg(id, 'Nome no Tec', 20, 14)] }
    const antes = assuntosDoEstado(base, HOJE).get(id)!.assuntos.find((a) => a.n === 1)!
    expect(antes.estudadoFora?.proximaRevisao).toBe('2027-01-03')
    expect(rotuloDoAssunto(antes).join(' ')).toContain('próxima revisão dele é em 03/01/2027')
    const ligado = definirEquivalencia(base, id, 'Nome no Tec', e.editalItens[0])
    const depois = assuntosDoEstado(ligado, HOJE).get(id)!.assuntos.find((a) => a.n === 1)!
    expect(depois.dominio.resolvidas).toBe(20)
    expect(depois.situacaoTec).toBe('ligado')
    expect(rotuloDoAssunto(depois).join(' ')).not.toContain('estudou por fora')
  })

  it('tópico de outra matéria ligado à mão ao assunto conta no assunto, sem mudar a conta da matéria de origem', () => {
    const { e, id } = comEdital([6, 3, 1, 0])
    const outra = e.materias.find((m) => m.id !== id)!
    const base = { ...e, log: [reg(outra.id, 'Tópico em outra matéria', 20, 14)] }
    const antes = assuntosDoEstado(base, HOJE).get(id)!.assuntos.find((a) => a.n === 1)!
    expect(antes.dominio.resolvidas).toBe(0)
    const ligado = definirEquivalencia(base, outra.id, 'Tópico em outra matéria', e.editalItens[0])
    const depois = assuntosDoEstado(ligado, HOJE).get(id)!.assuntos.find((a) => a.n === 1)!
    expect(depois.dominio.resolvidas).toBe(20)
    expect(depois.situacaoTec).toBe('ligado')
    // Cada questão conta uma vez por assunto: nenhum outro assunto da matéria recebe essas 20.
    const total = assuntosDoEstado(ligado, HOJE).get(id)!.assuntos.reduce((s, a) => s + a.dominio.resolvidas, 0)
    expect(total).toBe(20)
    // A matéria de origem não ganha nem perde questões por causa da ligação.
    const logOrigem = ligado.log.filter((l) => l.materiaId === outra.id).reduce((s, l) => s + l.resolvidas, 0)
    expect(logOrigem).toBe(20)
    expect(nomesTecDoItem(ligado, id, 1)).toEqual(['Tópico em outra matéria'])
  })
})
