import { describe, expect, it } from 'vitest'
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { aplicarLeituraTec } from './tec'
import {
  abasDoXlsx,
  aplicarPlanilha,
  aplicarPlanilhaEmOutro,
  chaveTec,
  lerCsv,
  lerTabela,
  linkCsvDoSheets,
  previaPlanilha,
  sugerirMateria,
} from './tecPlanilha'

const CSV = `Matéria;Assunto;Acertos;Erros;Total;% Acertos
TI - Banco de Dados;Oracle;10;2;12;83%
;PostgreSQL;5;5;10;50%
TI - Redes de Computadores;"Máscara e Endereçamento IP";7;1;8;87,5%
Total;;22;8;30;73%
`

describe('Ler a planilha do Tec', () => {
  it('lê CSV com ponto e vírgula, aspas e matéria só na primeira linha do grupo', () => {
    const t = lerTabela(lerCsv(CSV))!
    expect(t.colunas).toMatchObject({ materia: 0, topico: 1, acertos: 2, erros: 3, total: 4 })
    expect(t.linhas).toEqual([
      { materia: 'TI - Banco de Dados', topico: 'Oracle', acertos: 10, erros: 2 },
      { materia: 'TI - Banco de Dados', topico: 'PostgreSQL', acertos: 5, erros: 5 },
      { materia: 'TI - Redes de Computadores', topico: 'Máscara e Endereçamento IP', acertos: 7, erros: 1 },
    ])
  })

  it('tira os assuntos-pai numerados e calcula erros pelo total', () => {
    const t = lerTabela([
      ['Assunto', 'Resolvidas', 'Acertos'],
      ['1 Redes', '20', '15'],
      ['1.1 TCP/IP', '12', '10'],
      ['1.2 DNS', '8', '5'],
      ['2 Wi-Fi', '3', '1'],
    ])!
    expect(t.agrupadoras).toBe(1)
    expect(t.linhas).toEqual([
      { materia: '', topico: 'TCP/IP', acertos: 10, erros: 2 },
      { materia: '', topico: 'DNS', acertos: 5, erros: 3 },
      { materia: '', topico: 'Wi-Fi', acertos: 1, erros: 2 },
    ])
  })

  it('lê o formato do Tec: Hierarquia com códigos, matéria na linha sem código, pai somando os filhos', () => {
    const t = lerTabela([
      ['Hierarquia', 'índice', 'Questões Resolvidas', 'Acertos (%)', 'Quantidade de acertos', 'Erros (%)', 'Quantidade de erros', 'Peso'],
      ['', 'Direito Administrativo (Doutrina e Leis Federais)', '7', '71', '5', '29', '2', '1'],
      ['01', 'Atos Administrativos', '3', '67', '2', '33', '1', '1'],
      ['01.01', 'Atributos dos Atos', '1', '0', '0', '100', '1', '1'],
      ['01.02', 'Espécies', '1', '100', '1', '0', '0', '1'],
      ['02', 'Licitações', '4', '75', '3', '25', '1', '1'],
      ['02.01', 'Modalidades', '4', '75', '3', '25', '1', '1'],
      ['02.01.01', 'Pregão', '4', '75', '3', '25', '1', '1'],
      ['', 'TI - Redes de Computadores', '6', '50', '3', '50', '3', '1'],
      ['01', 'TCP/IP', '4', '50', '2', '50', '2', '1'],
      ['', 'Sem Classificação', '2', '50', '1', '50', '1', '1'],
    ])!
    expect(t.colunas).toMatchObject({ hierarquia: 0, topico: 1, total: 2, acertos: 4, erros: 6 })
    expect(t.linhas).toEqual([
      // Questão classificada direto no pai "Atos Administrativos" (3 no pai, 2 nos filhos).
      { materia: 'Direito Administrativo (Doutrina e Leis Federais)', topico: 'Atos Administrativos', acertos: 1, erros: 0 },
      { materia: 'Direito Administrativo (Doutrina e Leis Federais)', topico: 'Atributos dos Atos', acertos: 0, erros: 1 },
      { materia: 'Direito Administrativo (Doutrina e Leis Federais)', topico: 'Espécies', acertos: 1, erros: 0 },
      { materia: 'Direito Administrativo (Doutrina e Leis Federais)', topico: 'Pregão', acertos: 3, erros: 1 },
      { materia: 'TI - Redes de Computadores', topico: 'TCP/IP', acertos: 2, erros: 2 },
      { materia: 'TI - Redes de Computadores', topico: 'Sem Classificação', acertos: 1, erros: 1 },
    ])
    expect(sugerirMateria(estadoInicial().materias, 'Direito Administrativo (Doutrina e Leis Federais)')).toBe('dir-adm')
  })

  it('lê um .xlsx com textos compartilhados e inline', () => {
    const arq = unzipSync(
      zipSync({
        'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Desempenho" sheetId="1" r:id="rId1"/></sheets></workbook>'),
        'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
        'xl/sharedStrings.xml': strToU8('<sst><si><t>Assunto</t></si><si><r><t>Acer</t></r><r><t>tos</t></r></si><si><t>Erros</t></si><si><t>Normaliza&#231;&#227;o</t></si></sst>'),
        'xl/worksheets/sheet1.xml': strToU8(
          '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
            '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>4</v></c><c r="C2"><v>1</v></c></row>' +
            '<row r="3"><c r="A3" t="inlineStr"><is><t>SQL &amp; DML</t></is></c><c r="C3"><v>2</v></c><c r="B3"><v>0</v></c></row></sheetData></worksheet>',
        ),
      }),
    )
    const abas = abasDoXlsx(Object.fromEntries(Object.entries(arq).map(([k, v]) => [k, strFromU8(v)])))
    expect(abas[0].nome).toBe('Desempenho')
    expect(lerTabela(abas[0].linhas)!.linhas).toEqual([
      { materia: '', topico: 'Normalização', acertos: 4, erros: 1 },
      { materia: '', topico: 'SQL & DML', acertos: 0, erros: 2 },
    ])
  })

  it('monta o link CSV do Google Sheets', () => {
    expect(linkCsvDoSheets('https://docs.google.com/spreadsheets/d/abc_1-X/edit#gid=42')).toBe(
      'https://docs.google.com/spreadsheets/d/abc_1-X/export?format=csv&gid=42',
    )
    expect(linkCsvDoSheets('https://example.com')).toBeNull()
  })

  it('liga os nomes do Tec às matérias do plano', () => {
    const m = estadoInicial().materias
    expect(sugerirMateria(m, 'TI - Banco de Dados')).toBe('banco-dados')
    expect(sugerirMateria(m, 'Língua Portuguesa (Português)')).toBe(m.find((x) => x.nome === 'Português')!.id)
    expect(sugerirMateria(m, 'Astrologia')).toBeNull()
  })
})

describe('Somar a planilha às estatísticas', () => {
  const destinos = { 'TI - Banco de Dados': 'banco-dados', 'TI - Redes de Computadores': 'redes' }
  const linhas = lerTabela(lerCsv(CSV))!.linhas

  it('na primeira vez compara com o que o Log já tem e depois só lança a diferença', () => {
    const e0 = estadoInicial()
    const p = previaPlanilha(e0, linhas, destinos)
    const oracle = p.find((x) => x.topico === 'Oracle')!
    const jaNoLog = e0.log.filter((l) => chaveTec(l.materiaId, l.topico) === chaveTec('banco-dados', 'Oracle'))
    expect(oracle.partida).toBe(jaNoLog.length ? 'log' : 'zero')

    const r1 = aplicarPlanilha(e0, p, { data: '2026-12-05', modo: 'diferenca' })
    expect(r1.estado.tecBase![chaveTec('banco-dados', 'Oracle')]).toEqual([10, 2])
    // O mesmo arquivo de novo não lança nada.
    const r2 = aplicarPlanilha(r1.estado, previaPlanilha(r1.estado, linhas, destinos), { data: '2026-12-05', modo: 'diferenca' })
    expect(r2.resumo.lancamentos).toBe(0)
    expect(r2.estado.log.length).toBe(r1.estado.log.length)
    // Arquivo novo com 3 questões a mais no Oracle (2 certas).
    const depois = linhas.map((l) => (l.topico === 'Oracle' ? { ...l, acertos: 12, erros: 3 } : l))
    const r3 = aplicarPlanilha(r2.estado, previaPlanilha(r2.estado, depois, destinos), { data: '2026-12-06', modo: 'diferenca' })
    expect(r3.resumo).toMatchObject({ lancamentos: 1, resolvidas: 3, acertos: 2 })
    expect(r3.estado.log.at(-1)).toMatchObject({ materiaId: 'banco-dados', topico: 'Oracle', resolvidas: 3, acertos: 2, data: '2026-12-06', obs: 'Tec (planilha)' })
  })

  it('sem leitura do caderno, o Caderno de erros passa a usar os erros da planilha', () => {
    const vazio = { ...estadoInicial(), errosTec: { leitura: '', materias: [], topicos: [] } }
    const r = aplicarPlanilha(vazio, previaPlanilha(vazio, linhas, destinos), { data: '2026-12-05', modo: 'diferenca' })
    expect(r.estado.errosTec).toMatchObject({ leitura: '2026-12-05', origem: 'planilha' })
    expect(r.estado.errosTec.topicos.find((t) => t.topico === 'PostgreSQL')).toMatchObject({ materiaId: 'banco-dados', noCaderno: 5, recorrentes: 0 })
    expect(r.estado.errosTec.materias.find((m) => m.materiaId === 'banco-dados')).toMatchObject({ noCaderno: 7 })
    expect(r.estado.errosTec.materias.find((m) => m.materiaId === 'banco-dados')!.pctProva).toBeGreaterThan(0)
    // A planilha seguinte troca a anterior.
    const depois = linhas.map((l) => (l.topico === 'Oracle' ? { ...l, acertos: 12, erros: 3 } : l))
    const r2 = aplicarPlanilha(r.estado, previaPlanilha(r.estado, depois, destinos), { data: '2026-12-06', modo: 'diferenca' })
    expect(r2.estado.errosTec.materias.find((m) => m.materiaId === 'banco-dados')).toMatchObject({ noCaderno: 8 })
  })

  it('não troca uma leitura do caderno de erros pela planilha', () => {
    const e0 = estadoInicial() // já tem a leitura de 26/11
    const r = aplicarPlanilha(e0, previaPlanilha(e0, linhas, destinos), { data: '2026-12-05', modo: 'diferenca' })
    expect(r.estado.errosTec).toBe(e0.errosTec)
  })

  it('modo ponto de partida não lança nada', () => {
    const e0 = estadoInicial()
    const r = aplicarPlanilha(e0, previaPlanilha(e0, linhas, destinos), { data: '2026-12-05', modo: 'partida' })
    expect(r.resumo.lancamentos).toBe(0)
    expect(r.estado.log.length).toBe(e0.log.length)
    expect(Object.keys(r.estado.tecBase!).length).toBe(3)
  })

  it('a leitura do Claude soma no ponto de partida, sem lançar de novo na planilha seguinte', () => {
    const e0 = estadoInicial()
    const e1 = aplicarPlanilha(e0, previaPlanilha(e0, linhas, destinos), { data: '2026-12-05', modo: 'partida' }).estado
    const e2 = aplicarLeituraTec(e1, { lote: 'x', leitura: '2026-12-06', questoes: [['Banco de Dados', 'Oracle', 4, 3]] }).estado
    expect(e2.tecBase![chaveTec('banco-dados', 'Oracle')]).toEqual([13, 3])
    const depois = linhas.map((l) => (l.topico === 'Oracle' ? { ...l, acertos: 13, erros: 3 } : l))
    expect(previaPlanilha(e2, depois, destinos).find((x) => x.topico === 'Oracle')!.novas).toBe(0)
  })

  it('cria matéria nova fora do ciclo e ignora as sem destino', () => {
    const e0 = estadoInicial()
    const l = [...linhas, { materia: 'Arquivologia', topico: 'Protocolo', acertos: 1, erros: 1 }]
    const p = previaPlanilha(e0, l, { ...destinos, 'TI - Redes de Computadores': '', Arquivologia: 'nova' })
    expect(p.map((x) => x.topico)).toEqual(['Oracle', 'PostgreSQL', 'Protocolo'])
    const r = aplicarPlanilha(e0, p, { data: '2026-12-05', modo: 'diferenca' })
    expect(r.resumo.materiasNovas).toEqual(['Arquivologia'])
    const arq = r.estado.materias.find((m) => m.nome === 'Arquivologia')!
    expect(arq.entraNoGiro).toBe(false)
    expect(r.estado.log.at(-1)).toMatchObject({ materiaId: arq.id, resolvidas: 2, acertos: 1 })
  })

  it('outro plano recebe só nas matérias que tem', () => {
    const ativo = estadoInicial()
    const outro = { ...estadoInicial(), materias: estadoInicial().materias.filter((m) => m.id === 'redes'), log: [] }
    const p = previaPlanilha(ativo, linhas, destinos)
    const r = aplicarPlanilhaEmOutro(outro, ativo, p, { data: '2026-12-05', modo: 'diferenca' })
    expect(r.log).toEqual([expect.objectContaining({ materiaId: 'redes', resolvidas: 8, acertos: 7 })])
  })
})

describe('planilha depois de zerar as questões', () => {
  it('com o Log zerado e o ponto de partida mantido, compara com o Log e lança tudo', async () => {
    const { estadoSemente: estadoInicial } = await import('../teste/semente/inicial')
    const { zerarQuestoes } = await import('./zerar')
    const { previaPlanilha: previa, aplicarPlanilha: aplicar, logAtrasDaBase } = await import('./tecPlanilha')
    const e0 = estadoInicial()
    const m = e0.materias[0]
    const linhas = [{ materia: 'X', topico: 'Assunto A', acertos: 70, erros: 30 }]
    const dest = { X: m.id }
    const r1 = aplicar(e0, previa(e0, linhas, dest), { data: '2026-12-05', modo: 'partida' }).estado
    const z = zerarQuestoes(r1, { tecBase: false })
    expect(logAtrasDaBase(z)).toBe(true)
    expect(previa(z, linhas, dest)[0].novas).toBe(0)
    const p = previa(z, linhas, dest, true)
    expect(p[0].novas).toBe(100)
    const r2 = aplicar(z, p, { data: '2026-12-11', modo: 'diferenca' }).estado
    expect(r2.log.reduce((s, l) => s + l.resolvidas, 0)).toBe(100)
    expect(logAtrasDaBase(r2)).toBe(false)
  })
})

describe('Planilha do Tec com lançamentos manuais', () => {
  it('não lança de novo o que foi lançado à mão e marca o desconto', async () => {
    const { estadoInicial } = await import('../dados/inicial')
    const { previaPlanilha, aplicarPlanilha } = await import('./tecPlanilha')
    const e0 = estadoInicial()
    const e = {
      ...e0,
      tecBase: { 'banco-dados|oracle': [10, 5] as [number, number] },
      log: [...e0.log, { id: 'qabc', data: '2026-12-01', materiaId: 'banco-dados', topico: 'Oracle', resolvidas: 6, acertos: 4, obs: '' }],
    }
    const previa = previaPlanilha(e, [{ materia: 'Banco de Dados', topico: 'Oracle', acertos: 14, erros: 7 }], { 'Banco de Dados': 'banco-dados' })
    expect(previa[0]).toMatchObject({ novas: 0, descontadas: [4, 2] })
    const { estado } = aplicarPlanilha(e, previa, { data: '2026-12-02', modo: 'diferenca' })
    expect(estado.log.find((l) => l.id === 'qabc')!.descontadoTec).toEqual([4, 2])
    expect(estado.tecBase!['banco-dados|oracle']).toEqual([14, 7])
    const de_novo = previaPlanilha(estado, [{ materia: 'Banco de Dados', topico: 'Oracle', acertos: 16, erros: 8 }], { 'Banco de Dados': 'banco-dados' })
    expect(de_novo[0]).toMatchObject({ novas: 3 })
  })
})
