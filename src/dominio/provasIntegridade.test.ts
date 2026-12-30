// Etapa 1 do prompt de correção (P0.1 e P0.2): integridade das provas na Central. Testes de aceitação 1, 2, 3, 4, 9, 18 e 19 (dados legados).
import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { lerBackup, montarBackup } from './backup'
import { analiseDaIncidencia, MEDIDAS } from './incidencia'
import {
  ativarProva,
  corrigirClassificacao,
  corrigirFicha,
  excluirProva,
  incorporarProva,
  marcarRepetidasNoLote,
  previaDaProva,
  promptDeProvas,
  provaDaPrevia,
  provasDoTexto,
} from './centralProvas'
import { fichaVazia, type ProvaAnterior } from './provasAnteriores'
import { provasDoEstado } from './importacao'
import { coberturaDaProva, provasQuePrecisamDeCorrecao, quantidadesInvalidas, situacaoDaProva } from './validacaoProva'
import { lerDetalhado } from './provaDetalhada'
import { saudeDaPreparacao } from './saude'
import { qualidadeDosDados } from './qualidadeDados'
import { pendenciasDoTec } from './pendenciasTec'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import type { EstadoApp, ItemEdital } from './tipos'

const HOJE = '2026-12-28'

function plano(nItens = 70): { e: EstadoApp; id: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const itens: ItemEdital[] = Array.from({ length: nItens }, (_, k) => ({ n: k + 1, bloco: '', materiaId: m.id, item: `Assunto número ${k + 1}`, edital: '', nivel: 1 }))
  const e: EstadoApp = {
    ...e0,
    materias: e0.materias,
    provasAnteriores: undefined,
    editalItens: itens,
    log: [],
    equivalencias: {},
  }
  return { e, id: m.id }
}

/** O código de cada item no prompt é "<matéria>.<item>": só a matéria do plano de teste tem itens, então ela é a de posição 1. */
const cod = (k: number) => `1.${k}`
const ficha = (extra: Partial<ReturnType<typeof fichaVazia>> = {}) => ({ ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', data: '2023-03-12', total: 60, ...extra })
const linhas = (qtds: number[]) => qtds.map((q, k) => `${cod(k + 1)}: ${q}`).join('\n')

describe('teste 1: prova de 60 questões, 1 anulada, 55 classificadas', () => {
  it('anulada conta; 60 elegíveis; as 5 sem classificação são explicadas e não viram incidência', () => {
    const { e } = plano()
    // 55 classificadas em 11 assuntos; 2 linhas ignoradas (3 questões) e 2 não listadas
    const texto = `${linhas([5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5])}\n1.99: 3`
    const previa = previaDaProva(e, ficha({ anuladas: 1 }), texto, 'IA')
    // 1.99 não existe no edital: erro até a pessoa ignorar a linha
    expect(previa.erros.join(' ')).toMatch(/1\.99 não existe/)
    const idLinha = previa.linhas.find((l) => l.origem.startsWith('1.99'))!.id
    const ok = previaDaProva(e, ficha({ anuladas: 1 }), texto, 'IA', { [idLinha]: null })
    expect(ok.erros).toEqual([])
    const c = ok.cobertura
    expect(c.total).toBe(60)
    expect(c.classificadas).toBe(55)
    expect(c.semClassificacao).toBe(5)
    expect(c.ignoradas).toBe(3)
    expect(c.naoListadas).toBe(2)
    expect(ok.avisos[0]).toMatch(/55 de 60 questões classificadas; 5 sem classificação/)
    const prova = provaDaPrevia(e, ok, { [idLinha]: null }, HOJE)!
    expect(prova.semClassificacao).toEqual({ ignoradas: 3, foraEscopo: 0, ambiguas: 0 })
    const r = incorporarProva(e, prova, { hoje: HOJE })
    const a = analiseDaIncidencia(r.estado, HOJE)
    // nenhum assunto ganhou incidência pelas 5 sem classificação
    expect([...a.assuntos.values()].reduce((s, x) => s + (x.observada ?? 0), 0)).toBe(55)
    expect(a.assuntos.get(1)?.observada).toBe(5)
  })

  it('gabarito alterado conta uma vez: importar o gabarito de novo não soma duas vezes', () => {
    const { e } = plano()
    const p = provaDaPrevia(e, previaDaProva(e, ficha({ total: 10 }), linhas([4, 4]), 'IA'), {}, HOJE)!
    const r1 = incorporarProva(e, p, { hoje: HOJE })
    const r2 = incorporarProva(r1.estado, { ...p, id: 'prova-9', anuladas: 1 }, { hoje: HOJE })
    expect(r2.repetida).toBeTruthy()
    expect(provasDoEstado(r2.estado)).toHaveLength(1)
  })
})

describe('teste 2: prova de 2 questões, 1 anulada, 4 classificadas', () => {
  const texto = linhas([2, 2])
  it('a prévia aponta o erro e a prova não é montada: nada é reduzido em silêncio', () => {
    const { e } = plano()
    const previa = previaDaProva(e, ficha({ total: 2, anuladas: 1 }), texto, 'IA')
    expect(previa.erros.join(' ')).toMatch(/somam 4 questões e a prova tem 2/)
    expect(provaDaPrevia(e, previa, {}, HOJE)).toBeNull()
  })
  it('o domínio também recusa, mesmo que a tela deixe passar', () => {
    const { e } = plano()
    const ruim: ProvaAnterior = { ...fichaVazia(), id: 'p1', concurso: 'X', banca: 'FCC', total: 2, anuladas: 1, contagens: { 1: 2, 2: 2 }, fonte: 'teste' }
    const r = incorporarProva(e, ruim, { hoje: HOJE })
    expect(r.erro).toMatch(/somam 4/)
    expect(r.estado).toBe(e)
    expect(provasDoEstado(r.estado)).toHaveLength(0)
  })
  it('anuladas maiores que o total, total fracionário e data impossível são erros do cabeçalho', () => {
    const { e } = plano()
    const [b] = provasDoTexto('PROVA: X | | | FCC | 2023-02-31 | 10.5 | 3\n1.1: 2', fichaVazia())
    expect(b.erros.join(' ')).toMatch(/Total da prova/)
    expect(b.erros.join(' ')).toMatch(/Data/)
    const p = previaDaProva(e, ficha({ total: 10, anuladas: 11 }), linhas([2]), 'IA')
    expect(p.erros.join(' ')).toMatch(/11 anuladas/)
    const [c] = provasDoTexto('PROVA: X | | | FCC | 2023 | -5 | 0\n1.1: 2', fichaVazia())
    expect(c.erros.join(' ')).toMatch(/Total da prova “-5”/)
  })
  it('quantidade negativa ou fracionária na linha é erro (não vira número positivo sem avisar)', () => {
    const { e } = plano()
    expect(quantidadesInvalidas('1.2: -3\nCrase (2,5)\nLei 8.112 (4)\n1.4: 5')).toHaveLength(2)
    const p = previaDaProva(e, ficha({ total: 10 }), '1.2: -3\n1.4: 5', 'IA')
    expect(p.erros.join(' ')).toMatch(/negativa ou fracionária/)
  })
  it('prova parcial (soma menor que o total) é permitida, com cobertura explícita e sem imputar o resto', () => {
    const { e } = plano()
    const p = previaDaProva(e, ficha({ total: 60 }), linhas([5, 5]), 'IA')
    expect(p.erros).toEqual([])
    expect(p.cobertura.semClassificacao).toBe(50)
    expect(p.avisos.join(' ')).toMatch(/Prova parcial/)
  })
})

describe('teste 3: duplicidade no lote e entre lotes', () => {
  const bloco = (cargo: string, qs: number[], extra = '') => `PROVA: TRT 4 | | ${cargo} | FCC | 2023-03-12 | 60 | 0${extra}\n${linhas(qs)}`
  it('a mesma prova duas vezes no mesmo lote: a segunda é marcada e só a primeira entra', () => {
    const { e } = plano()
    const texto = `${bloco('Analista TI', [10, 10, 10])}\n${bloco('Analista TI', [10, 10, 10])}`
    const blocos = provasDoTexto(texto, fichaVazia())
    expect(blocos).toHaveLength(2)
    const previas = marcarRepetidasNoLote(blocos.map((b) => previaDaProva(e, b.ficha, b.texto, 'IA', {}, b.erros)))
    expect(previas[0].repetida).toBeUndefined()
    expect(previas[1].repetida?.motivo).toBe('lote')
  })
  it('reimportar em lote posterior é detectado pelo documento, pela identificação ou pelas contagens', () => {
    const { e } = plano()
    const p = provaDaPrevia(e, previaDaProva(e, ficha(), linhas([10, 10, 10]), 'IA'), {}, HOJE)!
    const e1 = incorporarProva(e, p, { hoje: HOJE }).estado
    const outraVez = previaDaProva(e1, ficha(), linhas([10, 10, 10]), 'IA')
    expect(outraVez.repetida).toBeTruthy()
    const r = incorporarProva(e1, provaDaPrevia(e1, outraVez, {}, HOJE)!, { hoje: HOJE })
    expect(r.repetida).toBeTruthy()
    expect(provasDoEstado(r.estado)).toHaveLength(1)
  })
  it('cadernos A e B do mesmo exame não dobram a incidência: o segundo entra desativado', () => {
    const { e } = plano()
    const a = provaDaPrevia(e, previaDaProva(e, { ...ficha(), caderno: 'A' }, linhas([10, 10, 10]), 'IA'), {}, HOJE)!
    const e1 = incorporarProva(e, a, { hoje: HOJE }).estado
    // outro caderno com contagens ligeiramente diferentes (a IA classificou uma questão de outro jeito)
    const previaB = previaDaProva(e1, { ...ficha({ cargo: 'Analista TI (caderno B)' }), caderno: 'B' }, linhas([10, 9, 11]), 'IA')
    expect(previaB.sobrepostas).toHaveLength(1)
    const e2 = incorporarProva(e1, provaDaPrevia(e1, previaB, {}, HOJE)!, { hoje: HOJE }).estado
    const lista = provasDoEstado(e2)
    expect(lista).toHaveLength(2)
    expect(lista[1].ativa).toBe(false)
    expect(analiseDaIncidencia(e2, HOJE).assuntos.get(1)?.observada).toBe(10)
    // a pessoa decide que é outra prova: aí conta
    const e3 = incorporarProva(e1, provaDaPrevia(e1, previaB, {}, HOJE)!, { hoje: HOJE, somarMesmoAssim: true }).estado
    expect(analiseDaIncidencia(e3, HOJE).assuntos.get(1)?.observada).toBe(20)
  })
  it('o mesmo exame com a mesma identificação e outro caderno já é reconhecido como repetido', () => {
    const { e } = plano()
    const a = provaDaPrevia(e, previaDaProva(e, { ...ficha(), caderno: 'A' }, linhas([10, 10, 10]), 'IA'), {}, HOJE)!
    const e1 = incorporarProva(e, a, { hoje: HOJE }).estado
    const b = previaDaProva(e1, { ...ficha(), caderno: 'B' }, linhas([10, 9, 11]), 'IA')
    expect(b.repetida?.motivo).toBe('identificacao')
  })
  it('provas distintas legítimas não são descartadas', () => {
    const { e } = plano()
    const a = provaDaPrevia(e, previaDaProva(e, ficha(), linhas([10, 10, 10]), 'IA'), {}, HOJE)!
    const e1 = incorporarProva(e, a, { hoje: HOJE }).estado
    const b = previaDaProva(e1, ficha({ concurso: 'TRT 8', banca: 'CESPE', data: '2021-06-01' }), linhas([6, 20, 4]), 'IA')
    expect(b.repetida).toBeUndefined()
    expect(b.sobrepostas).toHaveLength(0)
    const e2 = incorporarProva(e1, provaDaPrevia(e1, b, {}, HOJE)!, { hoje: HOJE }).estado
    expect(provasDoEstado(e2).filter((p) => p.ativa !== false)).toHaveLength(2)
  })
})

describe('teste 4: corrigir, desativar, reativar e excluir recalculam sem duplicar', () => {
  it('ciclo completo, idempotente, e o resultado sobrevive ao backup', () => {
    const { e } = plano()
    const p = provaDaPrevia(e, previaDaProva(e, ficha(), linhas([10, 10, 10]), 'IA'), {}, HOJE)!
    let x = incorporarProva(e, p, { hoje: HOJE }).estado
    const inc = (s: EstadoApp) => analiseDaIncidencia(s, HOJE).assuntos.get(1)?.ponderada ?? null
    expect(inc(x)).toBe(10)
    const id = provasDoEstado(x)[0].id
    x = ativarProva(x, id, false, HOJE).estado
    expect(inc(x)).toBeNull() // sem prova na conta: sem dados, não zero
    x = ativarProva(x, id, true, HOJE).estado
    x = ativarProva(x, id, true, HOJE).estado // idempotente
    expect(inc(x)).toBe(10)
    x = corrigirClassificacao(x, id, { 1: 20, 2: 10 }, HOJE).estado
    expect(inc(x)).toBe(20)
    const recarregado = migrar(JSON.parse(JSON.stringify(x)))
    expect(inc(recarregado)).toBe(20)
    const restaurado = lerBackup(JSON.stringify(montarBackup({ atual: { ...x, planoId: 'p1' }, outros: [] } as never)), migrar)
    expect(restaurado.ok && provasDoEstado(restaurado.cofre.atual)).toHaveLength(1)
    x = excluirProva(x, id, HOJE).estado
    expect(provasDoEstado(x)).toHaveLength(0)
    expect(inc(x)).toBeNull()
  })
  it('editar uma prova não cria erro novo: contagem acima do total é recusada', () => {
    const { e } = plano()
    const p = provaDaPrevia(e, previaDaProva(e, ficha({ total: 30 }), linhas([10, 10, 10]), 'IA'), {}, HOJE)!
    const x = incorporarProva(e, p, { hoje: HOJE }).estado
    const id = provasDoEstado(x)[0].id
    const r = corrigirClassificacao(x, id, { 1: 20, 2: 20 }, HOJE)
    expect(r.erro).toMatch(/somam 40/)
    expect(r.estado).toBe(x)
    expect(corrigirFicha(x, id, { total: 20 }, HOJE).erro).toMatch(/somam 30/)
    expect(corrigirFicha(x, id, { data: '31/02/2023' }, HOJE).erro).toMatch(/inválida/)
  })
})

describe('teste 19 (dados legados): provas já salvas com soma acima do total', () => {
  const legada = (): { e: EstadoApp; id: string } => {
    const { e, id } = plano()
    const prova: ProvaAnterior = { ...fichaVazia(), id: 'prova-1', concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', data: '2023-03-12', total: 20, anuladas: 0, contagens: { 1: 20, 2: 20 }, fonte: 'IA' }
    return { e: { ...e, provasAnteriores: [prova], editalItens: e.editalItens.map((i) => (i.n === 1 || i.n === 2 ? { ...i, incid: 10 } : i)) }, id }
  }
  it('não somem nem travam: seguem valendo reduzidas e aparecem como "precisa de correção"', () => {
    const { e } = legada()
    const lista = provasQuePrecisamDeCorrecao(provasDoEstado(e))
    expect(lista).toHaveLength(1)
    expect(lista[0].erros[0]).toMatch(/somam 40/)
    const s = situacaoDaProva(provasDoEstado(e)[0])
    expect(s.precisaCorrecao).toBe(true)
    expect(s.avisos.join(' ')).toMatch(/reduzida a 50%/)
    expect(analiseDaIncidencia(e, HOJE).assuntos.get(1)?.ponderada).toBe(10)
    expect(() => saudeDaPreparacao(e, HOJE)).not.toThrow()
  })
  it('corrigir em etapas é permitido enquanto não cria erro novo, e ao fechar a conta o aviso some', () => {
    const { e } = legada()
    const id = 'prova-1'
    const meio = corrigirClassificacao(e, id, { 1: 15, 2: 20 }, HOJE)
    expect(meio.erro).toBeUndefined()
    const fim = corrigirClassificacao(meio.estado, id, { 1: 10, 2: 10 }, HOJE)
    expect(provasQuePrecisamDeCorrecao(provasDoEstado(fim.estado))).toHaveLength(0)
    expect(analiseDaIncidencia(fim.estado, HOJE).assuntos.get(1)?.ponderada).toBe(10)
  })
  it('estado sem os campos novos carrega igual (migração reversível: os campos são opcionais)', () => {
    const { e } = legada()
    const velho = JSON.parse(JSON.stringify(e)) as EstadoApp
    for (const p of velho.provasAnteriores ?? []) {
      delete p.contrato
      delete p.semClassificacao
      delete p.questoes
      delete p.impressao
    }
    expect(provasDoEstado(migrar(velho))).toHaveLength(1)
    expect(coberturaDaProva(provasDoEstado(velho)[0]).semClassificacao).toBe(0)
  })
})

describe('contrato detalhado (b) e agregado legado (a)', () => {
  const detalhado = (n: number) =>
    ['PROVA: TRT 4 | | Analista TI | FCC | 2023-03-12 | 6 | 1']
      .concat(
        [
          `Q1 | classificada | ${cod(1)} | 0.9 | trata de X | p.2`,
          `Q2 | anulada | ${cod(1)} | 0.8 | anulada, mesmo assunto | p.2`,
          `Q3 | classificada | ${cod(2)} | 0.4 | duvidosa | p.3`,
          'Q4 | ambigua | | | dois assuntos | p.3',
          'Q5 | fora | | | fora do edital | p.4',
          `Q6 | nao-classificada | | | ilegível | p.4`,
        ].slice(0, n),
      )
      .join('\n')
  it('lê status, item primário, confiança e fonte; anulada com assunto conta nele', () => {
    const l = lerDetalhado(detalhado(6))
    expect(l.erros).toEqual([])
    expect(l.questoes).toHaveLength(6)
    expect(l.texto).toBe(`${cod(1)}: 2\n${cod(2)}: 1`)
    expect(l.semAssunto).toEqual({ ignoradas: 1, foraEscopo: 1, ambiguas: 1 })
  })
  it('a prévia mostra a cobertura por motivo e guarda as questões e a impressão', () => {
    const { e } = plano()
    const [b] = provasDoTexto(detalhado(6), fichaVazia())
    const previa = previaDaProva(e, b.ficha, b.texto, 'IA', {}, b.erros)
    expect(previa.contrato).toBe('detalhado-v1')
    expect(previa.erros).toEqual([])
    expect(previa.cobertura).toMatchObject({ total: 6, classificadas: 3, semClassificacao: 3, foraEscopo: 1, ambiguas: 1, ignoradas: 1, naoListadas: 0 })
    const prova = provaDaPrevia(e, previa, {}, HOJE)!
    expect(prova.questoes).toHaveLength(6)
    expect(prova.impressao).toBeTruthy()
    // o mesmo conjunto de questões em outra importação é reconhecido (outro caderno com as mesmas questões)
    const e1 = incorporarProva(e, prova, { hoje: HOJE }).estado
    const outro = previaDaProva(e1, { ...b.ficha, caderno: 'B', concurso: 'TRT 4 (B)' }, b.texto, 'IA')
    expect(outro.repetida).toBeTruthy()
  })
  it('rejeita questão repetida, status inventado, mais de um item primário e número acima do total', () => {
    const { e } = plano()
    const texto = ['PROVA: X | | | FCC | 2023 | 3 | 0', `Q1 | classificada | ${cod(1)} | 1 | | `, `Q1 | classificada | ${cod(2)} | 1 | |`, 'Q2 | talvez | | | |', `Q3 | classificada | ${cod(1)}; ${cod(2)} | 1 | |`, `Q9 | classificada | ${cod(3)} | 1 | |`].join('\n')
    const [b] = provasDoTexto(texto, fichaVazia())
    const previa = previaDaProva(e, b.ficha, b.texto, 'IA', {}, b.erros)
    const t = previa.erros.join(' ')
    expect(t).toMatch(/aparece mais de uma vez/)
    expect(t).toMatch(/status “talvez”/)
    expect(t).toMatch(/mais de um código/)
    expect(t).toMatch(/A questão 9 não existe/)
  })
  it('o agregado legado continua funcionando e avisa que não rastreia questões', () => {
    const { e } = plano()
    const [b] = provasDoTexto(`PROVA: TRT 4 | | Analista TI | FCC | 2023 | 60 | 0\n${linhas([5, 5])}`, fichaVazia())
    const previa = previaDaProva(e, b.ficha, b.texto, 'IA')
    expect(previa.contrato).toBe('agregado')
    expect(previa.avisos.join(' ')).toMatch(/Contrato agregado/)
  })
})

describe('teste 18: fluxo por prompt, sem IA própria', () => {
  it('o prompt leva edital, códigos, os dois contratos e a regra de anuladas; resposta inválida não muda o estado', () => {
    const { e } = plano()
    const p = promptDeProvas(e)
    expect(p).toContain('PROVA:')
    expect(p).toContain(cod(1))
    expect(p).toContain('detalhado-v1')
    expect(p).toMatch(/anulada CONTA/i)
    const previa = previaDaProva(e, ficha({ total: 10 }), 'qualquer coisa sem formato', 'IA')
    expect(provaDaPrevia(e, previa, {}, HOJE)).toBeNull()
  })
})

describe('teste 9: sem equivalência com o Tec, a prática não altera a incidência', () => {
  it('500 questões praticadas em tópicos sem ligação deixam a incidência igual', () => {
    const { e, id } = plano()
    const p = provaDaPrevia(e, previaDaProva(e, ficha(), linhas([10, 10, 10]), 'IA'), {}, HOJE)!
    const base = incorporarProva(e, p, { hoje: HOJE }).estado
    const antes = analiseDaIncidencia(base, HOJE)
    const praticado: EstadoApp = { ...base, log: [{ id: 'z', data: '2026-12-20', materiaId: id, topico: 'Tópico sem ligação', resolvidas: 500, acertos: 300, obs: '' }] }
    const depois = analiseDaIncidencia(praticado, HOJE)
    for (const [n, a] of antes.assuntos) {
      expect(depois.assuntos.get(n)?.ponderada).toBe(a.ponderada)
      expect(depois.assuntos.get(n)?.parte).toBeCloseTo(a.parte)
    }
    expect(MEDIDAS.praticadas.texto).toMatch(/nunca entram/)
    expect(depois.escopo).toMatchObject({ versao: 'incidencia-v2', dataDeCorte: HOJE, provasNaConta: 1 })
  })
  it('Saúde, Qualidade e Tec × edital usam o mesmo denominador (questões no escopo do edital)', () => {
    const { e, id } = plano()
    const comLog: EstadoApp = {
      ...e,
      log: [
        { id: 'a', data: '2026-12-20', materiaId: id, topico: 'Ligado', resolvidas: 40, acertos: 20, obs: '' },
        { id: 'b', data: '2026-12-20', materiaId: id, topico: 'Solto', resolvidas: 40, acertos: 20, obs: '' },
        { id: 'c', data: '2026-12-20', materiaId: id, topico: 'Fora', resolvidas: 20, acertos: 10, obs: '' },
      ],
      equivalencias: {
        [`${id}|ligado`]: { n: 1, item: 'Assunto número 1', origem: 'manual' },
        [`${id}|fora`]: { n: 0, item: '', origem: 'manual' },
      },
    }
    const v = pendenciasDoTec(comLog, HOJE)
    expect(v.totalQuestoes - v.foraDoEscopo).toBe(80)
    expect(v.pctVinculadas).toBeCloseTo(0.5)
    const q = qualidadeDosDados(comLog, HOJE)
    const medida = q.medidas.find((m) => m.id === 'vinculo')!
    expect(medida.valor).toBeCloseTo(0.5)
    expect(medida.texto).toMatch(/40 de 80 questões no escopo/)
  })
})
