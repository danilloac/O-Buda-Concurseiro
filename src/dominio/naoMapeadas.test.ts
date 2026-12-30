import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { incorporarProva, previaDaProva, provaDaPrevia, promptDeProvas } from './centralProvas'
import { provasDoTexto } from './centralProvas'
import { lerContagens } from './importacao'
import {
  aceitarSemNome, assuntosNaoMapeados, desfazerAssunto, desfazerIgnorar, ignorarRestantes, lerRestantes, lerRespostaAssuntos,
  promptDeAssuntos, provasSemNome, resolverAssuntos, resumoNaoMapeadas, chaveDoAssunto,
} from './naoMapeadas'
import { aproveitarProvas } from './reaproveitarProvas'
import { fichaVazia, oportunidadesDaProva, type ProvaAnterior } from './provasAnteriores'
import { coberturaDaProva, situacaoDaClassificacao, textoDaCobertura } from './validacaoProva'
import { solicitacoesDeDados } from './filaDeDados'
import type { EstadoApp } from './tipos'
/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

function plano(id = 'a'): EstadoApp {
  const base = estadoInicial()
  const m = { ...base.materias[0], id: 'mat-x', nome: 'Português' }
  const m2 = { ...base.materias[0], id: 'mat-y', nome: 'Informática' }
  const itens = [
    [m.id, 'Crase e acentuação gráfica'],
    [m.id, 'Concordância verbal e nominal'],
    [m2.id, 'Computação em nuvem: conceitos e serviços'],
    [m2.id, 'Redes de computadores'],
  ]
  return {
    ...base,
    planoId: id,
    materias: [m, m2],
    provas: [{ ...base.provas[0], banca: 'FCC' }],
    editalItens: itens.map(([materiaId, item], i) => ({ n: i + 1, bloco: '', materiaId, item, edital: '' })),
    provasAnteriores: [],
  }
}

/** Importa um texto colado pelo mesmo caminho da tela (divide em provas, prévia, salva). */
function importar(e: EstadoApp, texto: string): EstadoApp {
  let atual = e
  for (const b of provasDoTexto(texto, fichaVazia())) {
    const previa = previaDaProva(atual, b.ficha, b.texto, 'teste', {}, b.erros)
    expect(previa.erros).toEqual([])
    const prova = provaDaPrevia(atual, previa, {}, HOJE_TESTE)
    expect(prova).not.toBeNull()
    atual = incorporarProva(atual, prova!, { hoje: HOJE_TESTE }).estado
  }
  return atual
}

const PROVA_A = `PROVA: TRT 18 | TRT 18 | Analista TI | FCC | 2023-02-12 | 20 | 0
1.1: 4
1.2: 3
2.1: 5
SEM ITEM: Direito Administrativo | Improbidade administrativa | 3 | fora do edital
SEM ITEM: Informática | Cloud computing | 2 | item parecido: 2.1
SEM ITEM: Direito | Lei de licitações | 3 | fora do edital`

describe('onde as questões se perdiam', () => {
  it('o prompt de provas não manda mais ignorar e pede SEM ITEM com a soma fechando', () => {
    const p = promptDeProvas(plano())
    expect(p).not.toMatch(/ignore\./i)
    expect(p).toContain('SEM ITEM: matéria | assunto | quantidade | motivo')
    expect(p).toMatch(/somar exatamente o total/)
  })

  it('lê a resposta da IA em formatos variados (lista, negrito, tabela, crase)', () => {
    const variados = [
      '1.1: 4\n1.2: 3',
      '- 1.1: 4\n- 1.2: 3',
      '* **1.1**: 4\n* **1.2**: 3',
      '`1.1: 4`\n`1.2: 3`',
      '| 1.1 | 4 |\n| 1.2 | 3 |',
      '1.1 - 4 questões\n1.2 = 3 questões',
      '[1.1] → 4\n[1.2] → 3',
    ]
    for (const t of variados) expect([...lerContagens(t).porCodigo], t).toEqual([['1.1', 4], ['1.2', 3]])
  })

  it('lê SEM ITEM em formatos variados e acusa o que não dá para ler', () => {
    const r = lerRestantes(['**SEM ITEM:** Direito | Improbidade | 3 | fora do edital', '- Sem item: Cloud | 2 | ambígua', '| SEM ITEM | Informática | Redes sem fio | 1 | fora |', 'SEM ITEM: só o nome', '1.1: 4'].join('\n'))
    expect(r.restantes.map((x) => [x.materia, x.assunto, x.questoes])).toEqual([['Direito', 'Improbidade', 3], ['', 'Cloud', 2], ['Informática', 'Redes sem fio', 1]])
    expect(r.invalidas).toHaveLength(1)
    expect(r.resto.trim()).toBe('1.1: 4')
  })
})

describe('questões sem item, com nome', () => {
  it('a prova guarda o nome dos assuntos e a soma fecha com o total', () => {
    const e = importar(plano(), PROVA_A)
    const p = e.provasAnteriores![0]
    expect(p.naoMapeadas?.map((r) => r.assunto)).toEqual(['Improbidade administrativa', 'Cloud computing', 'Lei de licitações'])
    expect(p.semClassificacao?.ignoradas).toBe(8)
    expect(p.contagens).toEqual({ 1: 4, 2: 3, 3: 5 })
    expect(provasSemNome(e)).toEqual([])
  })

  it('lista única por plano, com mais questões primeiro e sugestão que não é aplicada', () => {
    let e = importar(plano(), PROVA_A)
    e = importar(e, PROVA_A.replace('TRT 18 | TRT 18', 'TRT 12 | TRT 12').replace('2023-02-12', '2023-10-22').replace('SEM ITEM: Direito | Lei de licitações | 3', 'SEM ITEM: Direito | Lei de licitações | 1').replace('2.1: 5', '2.1: 7'))
    const lista = assuntosNaoMapeados(e)
    expect(lista.map((x) => [x.assunto, x.questoes, x.provas])).toEqual([['Improbidade administrativa', 6, 2], ['Cloud computing', 4, 2], ['Lei de licitações', 4, 2]])
    expect(lista[1].sugestao).not.toBeNull() // só sugestão: a prova segue como estava
    expect(e.provasAnteriores![0].contagens[3]).toBe(5)
  })

  it('ligar soma no item; fora conta como oportunidade; desfazer volta ao que era', () => {
    const e0 = importar(plano(), PROVA_A)
    const cloud = chaveDoAssunto('Cloud computing')
    const imp = chaveDoAssunto('Improbidade administrativa')
    const r = resolverAssuntos(e0, { [cloud]: { tipo: 'ligar', n: 3, textoItem: '', em: '2026-12-29' }, [imp]: { tipo: 'fora', em: '2026-12-29' } }, HOJE_TESTE)
    const p = r.estado.provasAnteriores![0]
    expect(p.contagens[3]).toBe(7)
    expect(p.semClassificacao).toEqual({ ignoradas: 3, foraEscopo: 3, ambiguas: 0 })
    expect(assuntosNaoMapeados(r.estado).map((x) => x.assunto)).toEqual(['Lei de licitações'])
    expect(r.estado.editalItens.find((i) => i.n === 3)?.incid).toBe(7)
    const volta = desfazerAssunto(r.estado, cloud, HOJE_TESTE)
    expect(volta.estado.provasAnteriores![0].contagens[3]).toBe(5)
    expect(volta.estado.decisoesAssuntos?.[cloud]).toBeUndefined()
    expect(assuntosNaoMapeados(volta.estado).map((x) => x.assunto)).toContain('Cloud computing')
  })

  it('a escolha é lembrada nas próximas provas do plano', () => {
    const cloud = chaveDoAssunto('Cloud computing')
    let e = importar(plano(), PROVA_A)
    e = resolverAssuntos(e, { [cloud]: { tipo: 'ligar', n: 3, textoItem: '', em: '2026-12-29' } }, HOJE_TESTE).estado
    e = importar(e, PROVA_A.replace('TRT 18 | TRT 18', 'TRT 7 | TRT 7').replace('2023-02-12', '2024-09-01').replace('1.1: 4', '1.1: 5').replace('1.2: 3', '1.2: 2'))
    const nova = e.provasAnteriores![1]
    expect(nova.contagens[3]).toBe(7)
    expect(nova.naoMapeadas?.find((r) => r.assunto === 'Cloud computing')?.estado).toEqual({ tipo: 'ligada', n: 3 })
    expect(assuntosNaoMapeados(e).find((x) => x.assunto === 'Cloud computing')).toBeUndefined()
  })

  it('ignorar todos os restantes some da lista e desfaz', () => {
    const e0 = importar(plano(), PROVA_A)
    const r = ignorarRestantes(e0)
    expect(r.questoes).toBe(8)
    expect(assuntosNaoMapeados(r.estado)).toEqual([])
    expect(r.estado.provasAnteriores![0].semClassificacao?.ignoradas).toBe(8)
    const volta = desfazerIgnorar(r.estado)
    expect(assuntosNaoMapeados(volta.estado)).toHaveLength(3)
  })

  it('prompt e resposta colada: confere antes de aplicar', () => {
    const e = importar(plano(), PROVA_A)
    const g = assuntosNaoMapeados(e)
    const prompt = promptDeAssuntos(e, g)
    expect(prompt).toContain('A1 | Direito Administrativo | Improbidade administrativa | 3 questões')
    const lido = lerRespostaAssuntos(e, '**A1**: fora\n- A2: 3.1\nA3: -\nA9: 1.1', g, HOJE_TESTE)
    expect(Object.values(lido.escolhas).map((d) => d.tipo)).toEqual(['fora'])
    expect(lido.invalidos.length).toBe(2) // A2: 3.1 (código inexistente) e A9
    const ok = lerRespostaAssuntos(e, 'A1: fora\nA2: 1.2\nA3: -', g, HOJE_TESTE)
    expect(Object.keys(ok.escolhas)).toHaveLength(2)
    expect(ok.deixados).toEqual([g[2].assunto])
  })
})

describe('provas que já estavam importadas sem o nome', () => {
  const antiga: ProvaAnterior = {
    id: 'p1', concurso: 'TRT 18', orgao: '', cargo: 'TI', banca: 'FCC', data: '2023-02-12', total: 60, anuladas: 0, fonte: 'planilha', contagens: { 1: 30, 2: 23 },
  }
  it('mostra quantas são e deixa aceitar como não identificadas, sem inventar assunto', () => {
    const e = { ...plano(), provasAnteriores: [antiga] }
    const s = provasSemNome(e)
    expect(s).toHaveLength(1)
    expect(s[0].questoes).toBe(7)
    expect(resumoNaoMapeadas(e).semNome).toBe(7)
    const aceito = aceitarSemNome(e, 'p1')
    expect(provasSemNome(aceito)).toEqual([])
    expect(aceito.provasAnteriores![0].contagens).toEqual(antiga.contagens)
  })
  it('o prompt de reanálise já pede as linhas SEM ITEM', async () => {
    const { promptDeReanalise } = await import('./centralProvas')
    expect(promptDeReanalise(plano(), antiga)).toContain('SEM ITEM')
  })
})

describe('aproveitar de outro plano mantém o nome do que ficou sem lugar', () => {
  it('assunto sem lugar vai para a lista, pelo nome do edital de origem', () => {
    const origem = { ...plano('o'), editalItens: [...plano().editalItens, { n: 5, bloco: '', materiaId: 'mat-x', item: 'Ato administrativo e poder de polícia', edital: '' }], provasAnteriores: [{ id: 'p1', concurso: 'TRT 8', orgao: '', cargo: 'TI', banca: 'FCC', data: '2022-01-01', total: 10, anuladas: 0, fonte: 'x', contagens: { 1: 6, 5: 4 } } as ProvaAnterior] }
    const destino = plano('d')
    const r = aproveitarProvas(destino, origem, [{ id: 'p1' }], { hoje: HOJE_TESTE })
    expect(r.entraram).toBe(1)
    const lista = assuntosNaoMapeados(r.estado)
    expect(lista.map((x) => [x.assunto, x.questoes])).toEqual([['Ato administrativo e poder de polícia', 4]])
    expect(provasSemNome(r.estado)).toEqual([])
  })
})

describe('o aviso de prova incompleta some quando nada fica pendente', () => {
  const incompleta = (e: EstadoApp) => e.provasAnteriores!.some((p) => situacaoDaClassificacao(p).estado === 'incompleta')

  it('sem classificação pendente, a prova está incompleta; resolver tudo tira o aviso e desfazer traz de volta', () => {
    const e0 = importar(plano(), PROVA_A)
    expect(incompleta(e0)).toBe(true)
    // um assunto fora do edital, os outros ligados: nada pendente
    const resolvido = resolverAssuntos(e0, {
      [chaveDoAssunto('Improbidade administrativa')]: { tipo: 'fora', em: '2026-12-29' },
      [chaveDoAssunto('Cloud computing')]: { tipo: 'ligar', n: 3, textoItem: '', em: '2026-12-29' },
      [chaveDoAssunto('Lei de licitações')]: { tipo: 'fora', em: '2026-12-29' },
    }, HOJE_TESTE).estado
    expect(incompleta(resolvido)).toBe(false)
    const c = coberturaDaProva(resolvido.provasAnteriores![0])
    expect(c.pendentes).toBe(0)
    expect(c.aceitas).toBe(6)
    expect(textoDaCobertura(c)).toContain('aceitas sem item')
    const volta = desfazerAssunto(resolvido, chaveDoAssunto('Improbidade administrativa'), HOJE_TESTE).estado
    expect(incompleta(volta)).toBe(true)
  })

  it('ignorar todos tira o aviso, mas a cobertura real e a confiança seguem as mesmas', () => {
    const e0 = importar(plano(), PROVA_A)
    const antes = e0.provasAnteriores![0]
    const r = ignorarRestantes(e0).estado
    const p = r.provasAnteriores![0]
    expect(incompleta(r)).toBe(false)
    expect(coberturaDaProva(p).proporcao).toBe(coberturaDaProva(antes).proporcao)
    expect(coberturaDaProva(p).classificadas).toBe(12)
    expect(oportunidadesDaProva(p)).toEqual(oportunidadesDaProva(antes))
    expect(incompleta(desfazerIgnorar(r).estado)).toBe(true)
  })

  it('prova só em parte pendente continua avisando, com o número que falta', () => {
    const e0 = importar(plano(), PROVA_A)
    const r = resolverAssuntos(e0, { [chaveDoAssunto('Improbidade administrativa')]: { tipo: 'fora', em: '2026-12-29' } }, HOJE_TESTE).estado
    const s = situacaoDaClassificacao(r.provasAnteriores![0])
    expect(s.estado).toBe('incompleta')
    expect(s.motivos[0]).toContain('5 de 20')
    expect(s.motivos[0]).toContain('3 aceitas sem item')
  })

  it('prova antiga já aceita não precisa aceitar de novo; desfazer traz o aviso', () => {
    const antiga: ProvaAnterior = { id: 'p1', concurso: 'TRT 18', orgao: '', cargo: 'TI', banca: 'FCC', data: '2023-02-12', total: 60, anuladas: 0, fonte: 'planilha', contagens: { 1: 30, 2: 23 }, semNomeAceito: true }
    const e = { ...plano(), provasAnteriores: [antiga] }
    expect(situacaoDaClassificacao(antiga).estado).toBe('completa')
    expect(coberturaDaProva(antiga)).toMatchObject({ aceitas: 7, pendentes: 0, classificadas: 53 })
    expect(situacaoDaClassificacao(aceitarSemNome(e, 'p1', false).provasAnteriores![0]).estado).toBe('incompleta')
    expect(solicitacoesDeDados(e, '2026-12-29').some((x) => x.id === 'reanalise')).toBe(false)
    expect(solicitacoesDeDados(aceitarSemNome(e, 'p1', false), '2026-12-29').some((x) => x.id === 'reanalise')).toBe(true)
  })
})
