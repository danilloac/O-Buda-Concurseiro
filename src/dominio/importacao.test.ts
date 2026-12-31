import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { metasDoGiro } from './giro'
import {
  aplicarContagens,
  aplicarQuadro,
  aplicarRascunho,
  arvoreParaTexto,
  faixas,
  inicioProvavel,
  lerConteudo,
  lerContagens,
  limparPaginas,
  promptParaIA,
  quebrarItens,
  rascunhoDoEstado,
  secoesDoCargo,
  secoesDoEdital,
  soDasSecoes,
  sugerirVinculo,
  repartir,
  sugerirQuadro,
  textoParaArvore,
  type MateriaRascunho,
  vinculos,
} from './importacao'

/** Data de referência fixa dos testes (a mesma que o relógio de teste já fingia). */
const HOJE_TESTE = '2026-12-21'

const CEBRASPE = `CONHECIMENTOS BÁSICOS
LÍNGUA PORTUGUESA: 1 Compreensão e interpretação de textos de gêneros variados. 2 Reconhecimento de tipos e gêneros
textuais. 3 Domínio da ortografia oficial. 4 Domínio dos mecanismos de coesão textual. 4.1 Emprego de elementos de referenciação.
4.2 Emprego de tempos e modos verbais.
NOÇÕES DE DIREITO ADMINISTRATIVO: 1 Estado, governo e administração pública. 2 Ato administrativo. 3 Lei nº 8.112/1990.
CONHECIMENTOS ESPECÍFICOS
BANCO DE DADOS: 1 Modelagem de dados. 2 SQL. 3 PostgreSQL.`

const FCC = `CONHECIMENTOS GERAIS
Língua Portuguesa: Ortografia oficial. Acentuação gráfica. Flexão nominal e verbal. Emprego do sinal indicativo de crase.
Noções de Direito Constitucional: Dos Direitos e Garantias Fundamentais. Da Organização do Estado.
CONHECIMENTOS ESPECÍFICOS
Engenharia de Software: Processos de desenvolvimento: Scrum, Kanban. Requisitos. Testes de software.`

describe('Leitura do conteúdo programático', () => {
  it('Cebraspe: matérias em maiúsculas, itens numerados e subitens', () => {
    const m = lerConteudo(CEBRASPE)
    expect(m.map((x) => x.nome)).toEqual(['Língua Portuguesa', 'Noções de Direito Administrativo', 'Banco de Dados'])
    expect(m[0].bloco).toBe('Conhecimentos Básicos')
    expect(m[0].itens.map((i) => [i.texto, i.nivel])).toEqual([
      ['Compreensão e interpretação de textos de gêneros variados', 1],
      ['Reconhecimento de tipos e gêneros textuais', 1],
      ['Domínio da ortografia oficial', 1],
      ['Domínio dos mecanismos de coesão textual', 1],
      ['Emprego de elementos de referenciação', 2],
      ['Emprego de tempos e modos verbais', 2],
    ])
    expect(m[1].itens.map((i) => i.texto)).toContain('Lei nº 8.112/1990')
    expect(m[2].bloco).toBe('Conhecimentos Específicos')
    expect(m[2].peso).toBe(2)
    expect(m[0].peso).toBe(1)
  })

  it('FCC: matéria em título com dois pontos e itens separados por ponto', () => {
    const m = lerConteudo(FCC)
    expect(m.map((x) => x.nome)).toEqual(['Língua Portuguesa', 'Noções de Direito Constitucional', 'Engenharia de Software'])
    expect(m[0].itens.map((i) => i.texto)).toEqual(['Ortografia oficial', 'Acentuação gráfica', 'Flexão nominal e verbal', 'Emprego do sinal indicativo de crase'])
    // "Processos de desenvolvimento: Scrum" não vira matéria
    expect(m[2].itens[0].texto).toBe('Processos de desenvolvimento: Scrum, Kanban')
  })

  it('cabeçalho no meio do texto corrido do PDF', () => {
    const m = lerConteudo('LÍNGUA PORTUGUESA: 1 Crase. 2 Pontuação. RACIOCÍNIO LÓGICO: 1 Proposições. 2 Tabela-verdade.')
    expect(m.map((x) => [x.nome, x.itens.length])).toEqual([
      ['Língua Portuguesa', 2],
      ['Raciocínio Lógico', 2],
    ])
  })

  it('não confunde números de lei com numeração', () => {
    expect(quebrarItens('1 Lei 8.112 de 1990. 2 Decreto 1.171 de 1994.').map((i) => i.texto)).toEqual(['Lei 8.112 de 1990', 'Decreto 1.171 de 1994'])
  })

  it('tira cabeçalho e rodapé repetidos e números de página', () => {
    const p = (k: number) => ['TRIBUNAL REGIONAL DO TRABALHO', `conteúdo ${k}`, `Página ${k} de 3`]
    expect(limparPaginas([p(1), p(2), p(3)])).toBe('conteúdo 1\nconteúdo 2\nconteúdo 3')
  })

  it('acha o anexo do conteúdo programático', () => {
    const t = 'Sumário: ANEXO II – CONTEÚDO PROGRAMÁTICO ... corpo ... ANEXO II\nCONTEÚDO PROGRAMÁTICO\nLÍNGUA PORTUGUESA: 1 Crase.'
    expect(t.slice(inicioProvavel(t)).startsWith('CONTEÚDO PROGRAMÁTICO\nLÍNGUA')).toBe(true)
  })
})

describe('Árvore como texto', () => {
  it('ida e volta, com relevância [n] e subitens', () => {
    const m = lerConteudo(CEBRASPE)
    m[0].itens[0].relev = 5
    const texto = arvoreParaTexto(m)
    expect(texto).toContain('## Conhecimentos Básicos\n# Língua Portuguesa\nCompreensão e interpretação de textos de gêneros variados [5]')
    expect(texto).toContain('\n  Emprego de elementos de referenciação')
    const volta = textoParaArvore(texto, m)
    expect(volta.materias).toEqual(m)
  })

  it('linha antes da primeira matéria é contada como solta', () => {
    expect(textoParaArvore('item solto\n# A\nx').soltas).toBe(1)
  })
})

describe('Quadro de provas', () => {
  const m = lerConteudo(CEBRASPE)
  it('sugere questões e peso pelas linhas do quadro', () => {
    const quadro = sugerirQuadro('Língua Portuguesa 10 1\nNoções de Direito Administrativo 10 1\nConhecimentos Específicos 40 2', m)
    const aplicado = aplicarQuadro(m, quadro)
    expect(aplicado.map((x) => [x.nome, x.questoes, x.peso])).toEqual([
      ['Língua Portuguesa', 10, 1],
      ['Noções de Direito Administrativo', 10, 1],
      ['Banco de Dados', 40, 2],
    ])
  })

  it('reparte o bloco pela incidência, somando exatamente o total', () => {
    const base: MateriaRascunho[] = ['A', 'B', 'C'].map((nome, k) => ({
      nome,
      bloco: 'E',
      peso: 2,
      questoes: null,
      itens: [{ texto: 'x', nivel: 1, relev: null, incid: [50, 30, 20][k] }],
    }))
    const r = repartir(base, ['A', 'B', 'C'], 7)
    expect(r.map((x) => x.questoes)).toEqual([4, 2, 1])
    expect(r.reduce((s, x) => s + (x.questoes ?? 0), 0)).toBe(7)
  })
})

describe('Incidência', () => {
  it('lê a árvore do Tec e a resposta da IA', () => {
    const c = lerContagens('# Língua Portuguesa\nCrase (35)\nPontuação\t12\n1.3: 4\n2.1 - 2\nlixo sem número')
    expect(c.porTexto).toEqual([
      { materia: 'Língua Portuguesa', texto: 'Crase', questoes: 35 },
      { materia: 'Língua Portuguesa', texto: 'Pontuação', questoes: 12 },
    ])
    expect([...c.porCodigo]).toEqual([
      ['1.3', 4],
      ['2.1', 2],
    ])
  })

  it('liga contagens aos itens e marca raiz e ramos', () => {
    const m = lerConteudo(FCC)
    const c = lerContagens('# Língua Portuguesa\nEmprego da crase (40)\nOrtografia (2)\nAcentuação (58)\nAssunto que não existe (9)\n1.3: 0\n3.2: 5')
    const r = aplicarContagens(m, c, false)
    expect(r.materias[0].itens.map((i) => i.incid)).toEqual([2, 58, 0, 40])
    expect(r.soltas.map((s) => s.texto)).toEqual(['Assunto que não existe'])
    expect(faixas(r.materias[0])).toEqual(['cauda', 'núcleo', 'fora', 'núcleo'])
    expect(r.materias[2].itens[1].incid).toBe(5)
  })

  it('o prompt lista os itens com código', () => {
    const p = promptParaIA(lerConteudo(FCC), 'provas', 'FCC')
    expect(p).toContain('1.4 Emprego do sinal indicativo de crase')
    expect(p).toContain('código: quantidade')
  })
})

describe('Gravar no app', () => {
  it('substituir: cria matérias, pesos, itens e a prova; o ciclo recalcula', () => {
    const e0 = estadoInicial()
    let m = aplicarQuadro(lerConteudo(CEBRASPE), sugerirQuadro('Língua Portuguesa 10 1\nNoções de Direito Administrativo 10 1\nBanco de Dados 40 2', lerConteudo(CEBRASPE)))
    m = aplicarContagens(m, lerContagens('3.2: 30\n3.1: 1\n3.3: 9'), false).materias
    const e = aplicarRascunho(e0, { concurso: 'TRT 9', banca: 'FCC', data: '2027-03-01', materias: m }, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    expect(e.editalItens).toHaveLength(12)
    expect(e.parametros.concurso).toBe('TRT 9')
    expect(e.provas.some((p) => p.nome === 'TRT 9' && p.banca === 'FCC')).toBe(true)
    const bd = e.materias.find((x) => x.nome === 'Banco de Dados')!
    expect([bd.questoesProva, bd.pesoBloco, bd.temCauda]).toEqual([40, 2, true])
    const sql = e.editalItens.find((i) => i.item === 'SQL')!
    expect(sql.pct).toBeCloseTo(0.75)
    expect(metasDoGiro(e).get(bd.id)!.ideal).toBeGreaterThan(0)
  })

  it('acrescentar outro concurso: item igual vira Ambos, novo fica "Só X"', () => {
    let e = aplicarRascunho(estadoInicial(), { concurso: 'A', banca: '', data: '', materias: lerConteudo('BANCO DE DADOS: 1 Modelagem de dados. 2 SQL.') }, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true })
    e = { ...e, editalItens: e.editalItens.map((i) => ({ ...i, edital: 'Só A' })) }
    e = aplicarRascunho(e, { concurso: 'B', banca: '', data: '', materias: lerConteudo('BANCO DE DADOS: 1 Modelagem de dados. 2 NoSQL.') }, { hoje: HOJE_TESTE, modo: 'acrescentar', novasNoGiro: true })
    expect(e.editalItens.map((i) => [i.item, i.edital])).toEqual([
      ['Modelagem de dados', 'Ambos'],
      ['SQL', 'Só A'],
      ['NoSQL', 'Só B'],
    ])
  })

  it('atualizar mantém número e status do item', () => {
    let e = estadoInicial()
    e = { ...e, edital: { 1: 'Teoria' } }
    const r = rascunhoDoEstado(e)
    expect(r.materias.reduce((s, m) => s + m.itens.length, 0)).toBe(e.editalItens.length)
    r.materias[0].itens[0].relev = 5
    const depois = aplicarRascunho(e, r, { hoje: HOJE_TESTE, modo: 'atualizar', novasNoGiro: true })
    expect(depois.editalItens).toHaveLength(e.editalItens.length)
    expect(depois.edital).toEqual({ 1: 'Teoria' })
    const primeiro = depois.editalItens.find((i) => i.item === r.materias[0].itens[0].texto && i.materiaId === depois.materias.find((m) => m.nome === r.materias[0].nome)!.id)!
    expect(primeiro.relev).toBe(5)
  })
})

describe('Casos do PDF de teste', () => {
  it('"Bancos NoSQL:" no meio do texto não vira matéria e sigla antes do ponto quebra item', () => {
    const m = lerConteudo('Banco de Dados: Normalização. Data Warehouse e OLAP. Bancos NoSQL: MongoDB e Redis.\nRedes de Computadores: Modelo OSI e TCP/IP. Protocolos HTTP, DNS, SMTP. Roteamento e comutação.')
    expect(m.map((x) => x.nome)).toEqual(['Banco de Dados', 'Redes de Computadores'])
    expect(m[0].itens.map((i) => i.texto)).toEqual(['Normalização', 'Data Warehouse e OLAP', 'Bancos NoSQL: MongoDB e Redis'])
    expect(m[1].itens.map((i) => i.texto)).toEqual(['Modelo OSI e TCP/IP', 'Protocolos HTTP, DNS, SMTP', 'Roteamento e comutação'])
  })

  it('linha quebrada no meio da frase não abre matéria', () => {
    const m = lerConteudo('Direito Administrativo: Atos administrativos e\nLicitações: modalidades. Contratos.')
    expect(m.map((x) => x.nome)).toEqual(['Direito Administrativo'])
  })
})

describe('Ligar matérias do edital às do app', () => {
  it('sugere pelo nome parecido, sem repetir', () => {
    const app = [
      { id: 'portugues', nome: 'Português' },
      { id: 'redes', nome: 'Redes' },
      { id: 'rlm', nome: 'RLM' },
    ]
    const r = lerConteudo('LÍNGUA PORTUGUESA: 1 Crase. 2 Vírgula.\nREDES DE COMPUTADORES: 1 OSI. 2 TCP.\nRACIOCÍNIO LÓGICO: 1 Proposições. 2 Tabelas.')
    expect(vinculos(app, r)).toEqual(['portugues', 'redes', ''])
    r[2].vinculo = 'rlm'
    expect(vinculos(app, r)).toEqual(['portugues', 'redes', 'rlm'])
  })

  it('grava na matéria ligada e, ao trocar, tira do ciclo o que não está no edital', () => {
    const e0 = estadoInicial()
    const port = e0.materias.find((m) => /portugu/i.test(m.nome))!
    const r = lerConteudo('LÍNGUA PORTUGUESA: 1 Crase. 2 Vírgula.')
    r[0].questoes = 10
    const e = aplicarRascunho(e0, { concurso: 'X', banca: '', data: '', materias: r }, { hoje: HOJE_TESTE, modo: 'substituir', novasNoGiro: true, tirarForaDoEdital: true })
    expect(e.materias).toHaveLength(e0.materias.length)
    expect(e.materias.find((m) => m.id === port.id)!.questoesProva).toBe(10)
    expect(e.giro.ordem).toEqual(e0.giro.ordem.includes(port.id) ? [port.id] : [])
    expect(e.editalItens.every((i) => i.materiaId === port.id)).toBe(true)
  })
})

const TRT = `ANEXO III
CONTEÚDO PROGRAMÁTICO
Observação: a legislação vale com as alterações até a data do edital.
CONHECIMENTOS GERAIS PARA OS CARGOS/ÁREAS/ESPECIALIDADES:
Língua Portuguesa: Ortografia oficial. Acentuação gráfica. Crase.
Noções de Sustentabilidade: Agenda 2030. Resolução CNJ 400.
CONHECIMENTOS GERAIS - Para os cargos: A01 - Analista Judiciário – Área Judiciária, C03 - Analista Judiciário – Área
Administrativa e Q17 - Técnico Judiciário – Área Administrativa.
Noções de Informática: Windows. Planilhas. Correio eletrônico.
Noções de Direito Administrativo: Atos administrativos. Licitações.
CONHECIMENTOS GERAIS somente para o Cargo P16 - Analista Judiciário – Área Apoio Especializado – Especialidade
Tecnologia da Informação
Noções de Direito Administrativo: Atos administrativos. Lei 14.133/2021.
Raciocínio Lógico: Proposições. Tabelas-verdade.
CONHECIMENTOS ESPECÍFICOS
A01 – ANALISTA JUDICIÁRIO – ÁREA JUDICIÁRIA
Direito Processual Civil: Da jurisdição e da ação. Das partes.
Direito do Trabalho: Contrato de trabalho. Férias.
P16 – ANALISTA JUDICIÁRIO – ÁREA APOIO ESPECIALIZADO – ESPECIALIDADE TECNOLOGIA DA INFORMAÇÃO
Banco de Dados: Modelagem. SQL. Índices.
Redes de Computadores: Modelo OSI. TCP/IP.`

describe('Edital com vários cargos', () => {
  const lidas = lerConteudo(TRT)
  it('títulos de seção e listas de cargos não viram matéria', () => {
    const nomes = lidas.map((m) => m.nome)
    for (const n of nomes) expect(n).not.toMatch(/conte[úu]do|conhecimentos|cargo|anexo|observa/i)
    expect(nomes).toContain('Banco de Dados')
    expect(lidas.find((m) => m.nome === 'Língua Portuguesa')!.itens).toHaveLength(3)
  })
  it('separa as partes e escolhe as do cargo', () => {
    const secoes = secoesDoEdital(lidas)
    expect(secoes.length).toBe(5)
    const ficam = secoesDoCargo(secoes, 'TRT 18 – Analista de TI')
    const nomes = soDasSecoes(lidas, ficam).map((m) => m.nome)
    expect(nomes).toEqual(['Língua Portuguesa', 'Noções de Sustentabilidade', 'Noções de Direito Administrativo', 'Raciocínio Lógico', 'Banco de Dados', 'Redes de Computadores'])
    const adm = soDasSecoes(lidas, ficam).find((m) => m.nome === 'Noções de Direito Administrativo')!
    expect(adm.itens.map((i) => i.texto)).toEqual(['Atos administrativos', 'Lei 14.133/2021'])
  })
  it('outro cargo pega as outras partes; sem cargo, tudo', () => {
    const secoes = secoesDoEdital(lidas)
    const nomes = soDasSecoes(lidas, secoesDoCargo(secoes, 'Analista Judiciário – Área Judiciária')).map((m) => m.nome)
    expect(nomes).toContain('Direito Processual Civil')
    expect(nomes).toContain('Noções de Informática')
    expect(nomes).not.toContain('Banco de Dados')
    expect(secoesDoCargo(secoes, '').size).toBe(5)
  })
})

describe('Edital Cebraspe com título de cargo', () => {
  it('o bloco abaixo do cargo fica com o cargo', () => {
    const t = `CONHECIMENTOS BÁSICOS PARA TODOS OS CARGOS
LÍNGUA PORTUGUESA: 1 Crase. 2 Pontuação.
CARGO 1: ANALISTA JUDICIÁRIO – ÁREA: JUDICIÁRIA
CONHECIMENTOS ESPECÍFICOS
DIREITO CIVIL: 1 Pessoas. 2 Bens.
CARGO 2: ANALISTA JUDICIÁRIO – ÁREA: APOIO ESPECIALIZADO – ESPECIALIDADE: TECNOLOGIA DA INFORMAÇÃO
CONHECIMENTOS ESPECÍFICOS
BANCO DE DADOS: 1 Modelagem. 2 SQL.`
    const lidas = lerConteudo(t)
    expect(lidas.map((m) => m.nome)).toEqual(['Língua Portuguesa', 'Direito Civil', 'Banco de Dados'])
    const ficam = secoesDoCargo(secoesDoEdital(lidas), 'Analista Judiciário – Tecnologia da Informação')
    expect(soDasSecoes(lidas, ficam).map((m) => m.nome)).toEqual(['Língua Portuguesa', 'Banco de Dados'])
  })
})

describe('Ligação com as matérias do app', () => {
  it('não liga matérias só por "Direito" ou por raiz parecida', () => {
    const app = [
      { id: 'dh', nome: 'Direitos Humanos' },
      { id: 'si', nome: 'Segurança da Informação' },
      { id: 'pt', nome: 'Português' },
      { id: 'da', nome: 'Direito Administrativo' },
    ]
    expect(sugerirVinculo(app, 'Direito do Trabalho')).toBe('')
    expect(sugerirVinculo(app, 'Noções de Informática')).toBe('')
    expect(sugerirVinculo(app, 'Língua Portuguesa')).toBe('pt')
    expect(sugerirVinculo(app, 'Noções de Direito Administrativo')).toBe('da')
  })
})

describe('Pedaços de item não viram matéria', () => {
  it('linha com sigla e parêntese', () => {
    const m = lerConteudo('DIREITO DO TRABALHO: 1 Convenções da Organização Internacional do Trabalho (\nOIT);\n2 Férias. 3 Aviso prévio.')
    expect(m.map((x) => x.nome)).toEqual(['Direito do Trabalho'])
  })
})

// Formato do edital FCC do TRT 4 (2026): listas de cargos depois de "Conhecimentos Gerais para os Cargos:",
// títulos "14 – Analista…" sem "CONHECIMENTOS ESPECÍFICOS" e o conteúdo do cargo em texto corrido.
const TRT4 = `CONTEÚDO PROGRAMÁTICO
Observações :
1. Considerar-se-á a legislação vigente.
Conhecimentos Gerais para os Cargos:
01 – Analista Judiciário – Área Judiciária , 03 – Analista Judiciário – Área Administrativa e 18 – Analista
Judiciário – Área Apoio Especializado – Especialidade Psicologia .
Língua Portuguesa: Ortografia oficial. Acentuação gráfica. Crase.
Noções de Informática: Windows 10 e 11. Redes de Computadores: Conceitos básicos de internet e intranet. Segurança da informação: Procedimentos de segurança.
Conhecimentos Gerais para o Cargo: 14 – Analista Judiciário – Área Apoio Especializado – Especialidade
Tecnologia da Informação.
Língua Portuguesa: Ortografia oficial. Acentuação gráfica. Crase.
Noções de Direitos Humanos: Declaração Universal dos Direitos Humanos.
01 – Analista Judiciário – Área Judiciária
Direito Civil: Pessoas naturais. Bens. Negócio jurídico.
14 – Analista Judiciário – Área Apoio Especializado – Especialidade Tecnologia da Informação
Processo de desenvolvimento de software : CMMI v3.0; Métodos Ágeis (Scrum, Kanban, XP etc.); Engenharia de requisitos. Gestão e Governança de TI: PMBOK 8ª Edição; ITIL Version 5; COBIT 2019. Banco de Dados: Modelo Entidade versus Relacionamento; Normalização de dados: conceitos; Comandos SQL: DML; DDL; DCL; Gerência de Transações; Linguagens SQL e PL/SQL; PostgreSQL versões 15, 16, 17 e 18; Oracle Database; índices, visões e procedimentos armazenados; tuning de consultas; backup e recuperação. Redes de computadores: Modelo OSI; TCP/IP; roteamento; switching; VLANs; protocolos de aplicação HTTP, DNS, DHCP, SMTP; endereçamento IPv4 e IPv6; balanceamento de carga; proxies reversos e firewalls de próxima geração. Redes sem fio (Wireless): padrões 802.11; WPA3.`

describe('Edital FCC do TRT 4', () => {
  const app = ['Banco de Dados', 'Redes', 'Governança de TI', 'Segurança da Informação']
  const lidas = lerConteudo(TRT4, app)
  const cargo = 'Analista Judiciário – Área Apoio Especializado – Especialidade Tecnologia da Informação'
  const ficam = soDasSecoes(lidas, secoesDoCargo(secoesDoEdital(lidas), cargo))

  it('fica só o que é do cargo de TI, com os blocos certos', () => {
    expect(ficam.map((m) => [m.bloco, m.nome])).toEqual([
      ['Conhecimentos Gerais', 'Língua Portuguesa'],
      ['Conhecimentos Gerais', 'Noções de Direitos Humanos'],
      ['Conhecimentos Específicos', 'Processo de desenvolvimento de software'],
      ['Conhecimentos Específicos', 'Gestão e Governança de TI'],
      ['Conhecimentos Específicos', 'Banco de Dados'],
      ['Conhecimentos Específicos', 'Redes de computadores'],
    ])
  })

  it('subtópicos ("Comandos SQL", "Redes sem fio") ficam como itens', () => {
    const bd = ficam.find((m) => m.nome === 'Banco de Dados')!
    expect(bd.itens.some((i) => i.texto.startsWith('Comandos SQL'))).toBe(true)
    const redes = ficam.find((m) => m.nome === 'Redes de computadores')!
    expect(redes.itens.some((i) => i.texto.startsWith('Redes sem fio'))).toBe(true)
  })

  it('a parte geral de outros cargos não divide "Noções de Informática"', () => {
    expect(lidas.filter((m) => m.nome === 'Noções de Informática')).toHaveLength(1)
  })

  it('o PDF não perde conteúdo repetido no meio das páginas', () => {
    const pag = (n: number) => ['TRIBUNAL REGIONAL DO TRABALHO', 'Edital 1/2026', `Língua Portuguesa: Crase ${n % 2}.`, 'Linha igual no meio', 'outra', 'mais uma', 'e outra', 'Rodapé do edital']
    const t = limparPaginas([pag(1), pag(2), pag(3), pag(4)])
    expect(t).not.toContain('TRIBUNAL REGIONAL')
    expect(t).not.toContain('Rodapé')
    expect(t.match(/Linha igual no meio/g)).toHaveLength(4)
  })
})

describe('arvoreTecParaContagens', () => {
  it('converte a árvore exportada do Tec em linhas "Assunto (n)" por matéria, só com as folhas', async () => {
    const { readFileSync } = await import('node:fs')
    const { arvoreTecParaContagens, lerContagens } = await import('./importacao')
    const t = readFileSync(new URL('./fontes/fixtures/Markdown colado(1).md', import.meta.url), 'utf8')
    const o = arvoreTecParaContagens(t)
    expect(o.startsWith('# Direito Administrativo')).toBe(true)
    expect(lerContagens(o).porTexto.length).toBeGreaterThan(20)
    expect(arvoreTecParaContagens('Crase (35)')).toBe('Crase (35)')
  })
})
