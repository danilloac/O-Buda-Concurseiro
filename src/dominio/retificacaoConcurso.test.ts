import { describe, expect, it } from 'vitest'
import { aplicarRetificacao, compararEditais, versoesDoEstado } from './centralEdital'
import { assuntosDoEstado } from './dominioAssunto'
import type { Rascunho } from './importacao'
import { noRecorte } from './edital'
import { AGORA, HOJE, comTrt4, comTrt8, plano } from './concursos.test.helpers'
import { quadroResolvido } from './quadroConcurso'
import type { EstadoApp } from './tipos'

/** Rascunho de retificação com o texto dado para uma matéria. */
function rascunho(e: EstadoApp, materiaId: string, textos: string[], extra: Partial<Rascunho> = {}, questoes: number | null = null): Rascunho {
  const m = e.materias.find((x) => x.id === materiaId)!
  return { concurso: '', banca: '', data: '', materias: [{ nome: m.nome, bloco: '', itens: textos.map((t) => ({ texto: t, nivel: 1, relev: null, incid: 0 })), questoes, peso: m.pesoBloco }], ...extra }
}

const itensDe = (e: EstadoApp, materiaId: string) => e.editalItens.filter((i) => i.materiaId === materiaId).map((i) => i.item)

describe('teste 10: retificação parcial', () => {
  it('um fragmento com um item novo mostra a diferença e não tira os demais itens da matéria', () => {
    const e = plano()
    const r = rascunho(e, 'dir', ['Previdenciário'])
    const dif = compararEditais(e, r, { escopo: 'pontual' })
    expect(dif.adicionados.map((x) => x.texto)).toEqual(['Previdenciário'])
    expect(dif.removidos).toEqual([])
    // os três assuntos que o texto não traz ficam avisados, não removidos
    expect(dif.naoCitados.map((x) => x.texto)).toEqual(['Constitucional', 'Administrativo', 'Trabalho'])
    const depois = aplicarRetificacao(e, r, { rotulo: 'Retificação 1', fonte: 'colada', escopo: 'pontual', hoje: HOJE, agora: AGORA }).estado
    expect(itensDe(depois, 'dir')).toEqual(['Constitucional', 'Administrativo', 'Trabalho', 'Previdenciário'])
    // a quantidade de itens da matéria é a do edital que ficou, não a do fragmento
    expect(depois.materias.find((m) => m.id === 'dir')?.itensEdital).toBe(4)
    // as outras matérias nem foram tocadas
    expect(depois.editalItens.filter((i) => i.materiaId !== 'dir')).toEqual(e.editalItens.filter((i) => i.materiaId !== 'dir'))
  })

  it('o item removido só sai quando a pessoa marca, e o progresso dos que ficam é preservado', () => {
    const e = { ...plano(), edital: { '7': 'Questões' as const, '8': 'Teoria' as const } }
    const dir = e.editalItens.filter((i) => i.materiaId === 'dir')
    const marcado = dir.find((i) => i.item === 'Trabalho')!
    const r = rascunho(e, 'dir', ['Constitucional'])
    const dif = compararEditais(e, r, { escopo: 'pontual', remover: [marcado.n] })
    expect(dif.removidos.map((x) => x.texto)).toEqual(['Trabalho'])
    const depois = aplicarRetificacao(e, r, { rotulo: 'R1', fonte: 'x', escopo: 'pontual', remover: [marcado.n], hoje: HOJE, agora: AGORA }).estado
    expect(itensDe(depois, 'dir')).toEqual(['Constitucional', 'Administrativo'])
    // histórico e progresso intactos; o número do item que saiu não é reaproveitado
    expect(depois.log).toEqual(e.log)
    expect(depois.edital).toEqual(e.edital)
    const novo = aplicarRetificacao(depois, rascunho(depois, 'dir', ['Tributário']), { rotulo: 'R2', fonte: 'x', escopo: 'pontual', hoje: HOJE, agora: AGORA }).estado
    expect(novo.editalItens.find((i) => i.item === 'Tributário')!.n).toBeGreaterThan(Math.max(...e.editalItens.map((i) => i.n)))
  })

  it('o mesmo fragmento, avisado como "lista completa da matéria", tira os que faltam e mostra isso antes', () => {
    const e = plano()
    const r = rascunho(e, 'dir', ['Constitucional'])
    const dif = compararEditais(e, r, { escopo: 'materia' })
    expect(dif.removidos.map((x) => x.texto)).toEqual(['Administrativo', 'Trabalho'])
    expect(dif.naoCitados).toEqual([])
    // sem dizer o escopo, o comportamento anterior continua (compatível): matéria citada vale como completa
    expect(compararEditais(e, r, { inteiro: false }).removidos).toHaveLength(2)
  })

  it('a versão original fica auditável e a retificação vira a versão em vigor', () => {
    const e = plano()
    const depois = aplicarRetificacao(e, rascunho(e, 'dir', ['Previdenciário']), { rotulo: 'Retificação 1', fonte: 'colada', escopo: 'pontual', hoje: HOJE, agora: AGORA }).estado
    const v = versoesDoEstado(depois).versoes
    expect(v.map((x) => x.numero)).toEqual([1, 2])
    expect(v[0].itens.filter((i) => i.materia === 'Direito').map((i) => i.texto)).toEqual(['Constitucional', 'Administrativo', 'Trabalho'])
    expect(v[1].itens.filter((i) => i.materia === 'Direito').map((i) => i.texto)).toEqual(['Constitucional', 'Administrativo', 'Trabalho', 'Previdenciário'])
    expect(v[1].resumo).toMatchObject({ adicionados: 1, removidos: 0 })
  })

  it('a renumeração do edital não troca a identidade do assunto', () => {
    const e0 = plano()
    const e = { ...e0, editalItens: e0.editalItens.map((i) => (i.materiaId === 'dir' ? { ...i, item: `${i.n - 6}.1 ${i.item} da prova` } : i)) }
    const antes = new Map(e.editalItens.filter((i) => i.materiaId === 'dir').map((i) => [i.item, i.n]))
    expect(antes.size).toBe(3)
    // o edital retificado tira "Administrativo" e renumera os outros ("1.1 Constitucional", "2.1 Trabalho")
    const r = rascunho(e, 'dir', ['1.1 Constitucional da prova', '2.1 Trabalho da prova'])
    const dif = compararEditais(e, r, { escopo: 'materia' })
    expect(dif.removidos.map((x) => x.texto)).toEqual(['2.1 Administrativo da prova'])
    const depois = aplicarRetificacao(e, r, { rotulo: 'R1', fonte: 'x', escopo: 'materia', hoje: HOJE, agora: AGORA }).estado
    const nDe = (txt: string) => depois.editalItens.find((i) => i.item === txt)?.n
    expect(nDe('1.1 Constitucional da prova')).toBe(antes.get('1.1 Constitucional da prova'))
    // "Trabalho" mudou de número no texto (3.1 → 2.1), mas continua sendo o mesmo assunto
    expect(depois.editalItens.find((i) => i.item === '2.1 Trabalho da prova')?.n).toBe(antes.get('3.1 Trabalho da prova'))
  })
})

describe('teste 7: versões de tecnologia e normas', () => {
  it('troca de versão no mesmo item é acusada como mudança de versão, e o item continua o mesmo', () => {
    const e0 = plano()
    const e = { ...e0, editalItens: e0.editalItens.map((i) => (i.item === 'Redes' ? { ...i, item: 'ITIL 3 e PMBOK 6' } : i)) }
    const r = rascunho(e, 'ti', ['ITIL 4 e PMBOK 7'])
    const dif = compararEditais(e, r, { escopo: 'pontual' })
    expect(dif.alterados).toEqual([{ materia: 'Tecnologia da Informação', antes: 'ITIL 3 e PMBOK 6', depois: 'ITIL 4 e PMBOK 7', versao: true }])
    const n = e.editalItens.find((i) => i.item === 'ITIL 3 e PMBOK 6')!.n
    const depois = aplicarRetificacao(e, r, { rotulo: 'R1', fonte: 'x', escopo: 'pontual', hoje: HOJE, agora: AGORA }).estado
    expect(depois.editalItens.find((i) => i.n === n)?.item).toBe('ITIL 4 e PMBOK 7')
    // o tópico antigo do Tec com a versão antiga não é ligado em silêncio ao item novo (versão diferente)
  })

  it('mudança só de redação não é mudança de versão', () => {
    const e0 = plano()
    const e = { ...e0, editalItens: e0.editalItens.map((i) => (i.item === 'Java' ? { ...i, item: 'Java 17: recursos' } : i)) }
    const dif = compararEditais(e, rascunho(e, 'ti', ['Java 17 – recursos da linguagem']), { escopo: 'pontual' })
    expect(dif.alterados.every((a) => a.versao === false)).toBe(true)
  })
})

describe('retificação de UM concurso dentro do plano com dois', () => {
  const base = () => comTrt8(comTrt4(plano()))

  it('o item comum que sai do TRT 8 continua valendo no TRT 4, e os itens exclusivos do outro não são tocados', () => {
    const e = base()
    const concord = e.editalItens.find((i) => i.item === 'Concordância')!
    const r = rascunho(e, 'port', ['Sintaxe'], { concurso: 'TRT 8' })
    const dif = compararEditais(e, r, { escopo: 'materia', concursoAlvo: 'TRT 8' })
    // Ortografia, Concordância (comuns) deixam o TRT 8; "Redação oficial do TRT 8" (exclusivo) sai do plano
    expect(dif.ficam.map((x) => x.texto).sort()).toEqual(['Concordância', 'Ortografia'])
    expect(dif.ficam.every((x) => x.para === 'TRT 4')).toBe(true)
    expect(dif.removidos.map((x) => x.texto)).toEqual(['Redação oficial do TRT 8'])
    const depois = aplicarRetificacao(e, r, { rotulo: 'Retificação TRT 8', fonte: 'x', escopo: 'materia', concursoAlvo: 'TRT 8', hoje: HOJE, agora: AGORA }).estado
    expect(depois.editalItens.find((i) => i.n === concord.n)?.edital).toBe('Só TRT 4')
    expect(noRecorte(depois.editalItens, 'TRT 4').map((i) => i.item)).toEqual(expect.arrayContaining(['Concordância', 'Ortografia', 'Governança do TRT 4']))
    expect(noRecorte(depois.editalItens, 'TRT 8').map((i) => i.item)).not.toContain('Concordância')
    // nada do TRT 4 mudou: o quadro dele, as matérias e o nome do plano
    expect(depois.quadros?.['TRT 4']).toEqual(e.quadros?.['TRT 4'])
    expect(depois.parametros.concurso).toBe(e.parametros.concurso)
    expect(depois.log).toEqual(e.log)
    // a versão fica registrada com o concurso a que se aplicou
    expect(versoesDoEstado(depois).versoes.at(-1)?.concurso).toBe('TRT 8')
    // o que saiu do TRT 8 deixa as prioridades dele mas segue nas do TRT 4
    const a = assuntosDoEstado(depois, HOJE).get('port')!.assuntos.find((x) => x.item === 'Concordância')
    expect(a?.serve).toBeUndefined()
  })

  it('o item novo da retificação do TRT 8 é só do TRT 8; o quadro novo vai para o quadro dele', () => {
    const e = base()
    const r = rascunho(e, 'dir', ['Previdenciário'], { concurso: 'TRT 8', data: '2027-02-07' }, 25)
    const depois = aplicarRetificacao(e, r, { rotulo: 'Retificação TRT 8', fonte: 'x', escopo: 'pontual', concursoAlvo: 'TRT 8', hoje: HOJE, agora: AGORA }).estado
    expect(depois.editalItens.find((i) => i.item === 'Previdenciário')?.edital).toBe('Só TRT 8')
    expect(noRecorte(depois.editalItens, 'TRT 4').some((i) => i.item === 'Previdenciário')).toBe(false)
    // quadro: 25 questões de Direito no TRT 8; o plano e o TRT 4 seguem como estavam
    expect(depois.quadros?.['TRT 8'].materias.dir).toEqual({ questoes: 25, origem: 'oficial' })
    expect(depois.materias.find((m) => m.id === 'dir')?.questoesProva).toBe(e.materias.find((m) => m.id === 'dir')?.questoesProva)
    expect(depois.quadros?.['TRT 4'].materias.dir.questoes).toBe(10)
    // a data nova vale para a prova do TRT 8 e a do TRT 4 não muda
    expect(depois.provas.find((p) => p.nome === 'TRT 8')?.data).toBe('2027-02-07')
    expect(depois.provas.find((p) => p.nome === 'TRT 4')?.data).toBe('2027-01-31')
    expect(depois.quadros?.['TRT 8'].versaoEdital).toBe('Retificação TRT 8')
    expect(quadroResolvido(depois, 'TRT 8', HOJE).blocos[1].materias.find((m) => m.materia.id === 'dir')?.itens).toBe(4)
  })

  it('o texto do TRT 8 que cita um assunto que era só do TRT 4 faz o assunto valer para os dois', () => {
    const e = base()
    const r = rascunho(e, 'ti', ['Governança do TRT 4', 'Redes'], { concurso: 'TRT 8' })
    const dif = compararEditais(e, r, { escopo: 'pontual', concursoAlvo: 'TRT 8' })
    expect(dif.passamAValerNosDois.map((x) => x.texto)).toEqual(['Governança do TRT 4'])
    expect(dif.adicionados).toEqual([])
    const depois = aplicarRetificacao(e, r, { rotulo: 'R', fonte: 'x', escopo: 'pontual', concursoAlvo: 'TRT 8', hoje: HOJE, agora: AGORA }).estado
    expect(depois.editalItens.find((i) => i.item === 'Governança do TRT 4')?.edital).toBe('Ambos')
    expect(depois.editalItens.filter((i) => i.item === 'Governança do TRT 4')).toHaveLength(1)
  })
})
