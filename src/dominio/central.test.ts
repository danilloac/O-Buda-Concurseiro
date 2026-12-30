import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { migrar } from '../dados/migracao'
import { lerBackup, montarBackup } from './backup'
import { analiseDaIncidencia, partesDosItens } from './incidencia'
import { aplicarRetificacao, compararEditais, versaoEmVigor, versoesDoEstado } from './centralEdital'
import {
  ativarProva,
  atualizarGabarito,
  compararProvas,
  corrigirClassificacao,
  excluirProva,
  retirarTodasAsProvas,
  desfazerRetiradaDeProvas,
  retiradaDesfazivel,
  resumoDeRetirarTodas,
  incorporarProva,
  previaDaProva,
  provaDaPrevia,
  provasDaPlanilha,
  provasDoTexto,
  previaDoReprocesso,
  aplicarReprocesso,
} from './centralProvas'
import { fichaVazia, possivelmenteSemAnuladas, type ProvaAnterior } from './provasAnteriores'
import { provasDoEstado, type Rascunho } from './importacao'
import { dominioDoItem } from './central.test.helpers'
import { prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import type { EstadoApp, ItemEdital, SessaoEstudo } from './tipos'

const HOJE = '2026-12-28'

function plano(): { e: EstadoApp; id: string; nome: string } {
  const e0 = estadoInicial()
  const m = e0.materias.find((x) => prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(x.id)?.questoes) ?? e0.materias[0]
  const item = (n: number, texto: string, incid?: number): ItemEdital => ({ n, bloco: '', materiaId: m.id, item: texto, edital: '', nivel: 1, ...(incid === undefined ? {} : { incid }) })
  const sessao: SessaoEstudo = { id: 's1', data: '2026-12-27', materiaId: m.id, frente: 'nucleo', minutos: 40, topico: 'Alfa', obs: '', origem: 'registro', giro: e0.giro.numero }
  const e: EstadoApp = {
    ...e0,
    giro: { ...e0.giro, inicio: '2026-12-21', marcacoes: {}, errosMin: 0 },
    sessoes: [sessao],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    edital: { '1': 'Questões' },
    provasAnteriores: undefined,
    editalItens: [item(1, 'Alfa'), item(2, 'Beta'), item(3, 'Gama'), item(4, 'Delta')],
    log: [{ id: 'l1', data: '2026-12-20', materiaId: m.id, topico: 'Alfa', resolvidas: 30, acertos: 15, obs: '' }],
    equivalencias: { [`${m.id}|alfa`]: { n: 1, item: 'Alfa', origem: 'manual' } },
  }
  return { e, id: m.id, nome: m.nome }
}

const ficha = (extra: Partial<ReturnType<typeof fichaVazia>> = {}) => ({ ...fichaVazia(), concurso: 'TRT 4', cargo: 'Analista TI', banca: 'FCC', data: '2023-03-12', total: 10, ...extra })
const TEXTO = 'Alfa (5)\nBeta (3)\nGama (1)'

function nova(e: EstadoApp, texto = TEXTO, f = ficha()): ProvaAnterior {
  const previa = previaDaProva(e, f, texto, 'colada')
  return provaDaPrevia(e, previa, {}, HOJE)!
}

describe('teste 1: inclusão de nova prova em plano existente', () => {
  it('a prova entra no histórico, as questões são classificadas, a incidência e as prioridades mudam e os estudos ficam', () => {
    const { e } = plano()
    const previa = previaDaProva(e, ficha(), TEXTO, 'colada')
    expect(previa.linhas.map((l) => l.n)).toEqual([1, 2, 3])
    expect(previa.linhas.every((l) => l.confianca > 0.9)).toBe(true)
    const prova = provaDaPrevia(e, previa, {}, HOJE)!
    const r = incorporarProva(e, prova, { hoje: HOJE, agora: '2026-12-28T12:00:00.000Z' })
    const depois = r.estado
    // histórico de fontes
    expect(depois.central?.eventos[0].tipo).toBe('prova')
    expect(depois.central?.eventos[0].fonte).toBe('colada')
    expect(provasDoEstado(depois)).toHaveLength(1)
    // incidência recalculada (Delta ficou sem contagem, Alfa lidera)
    const inc = new Map(depois.editalItens.map((i) => [i.n, i.incid]))
    expect(inc.get(1)).toBe(5)
    expect(inc.get(2)).toBe(3)
    expect(inc.get(4) ?? 0).toBe(0)
    expect(analiseDaIncidencia(depois, HOJE).assuntos.get(4)).toMatchObject({ estado: 'medida', observada: 0 })
    // prioridades recalculadas: o impacto aparece antes e depois
    expect(r.impacto.semMudanca).toBe(false)
    expect(r.impacto.linhas.some((l) => l.tipo === 'assunto' && l.titulo.includes('Alfa'))).toBe(true)
    // estudos preservados
    expect(depois.log).toEqual(e.log)
    expect(depois.sessoes).toEqual(e.sessoes)
    expect(depois.giro).toEqual(e.giro)
    expect(depois.edital).toEqual(e.edital)
    expect(depois.equivalencias).toEqual(e.equivalencias)
  })

  it('a análise mostra de quais provas veio cada número', () => {
    const { e } = plano()
    const depois = incorporarProva(e, nova(e), { hoje: HOJE }).estado
    const a = analiseDaIncidencia(depois, HOJE)
    const alfa = a.assuntos.get(1)!
    expect(alfa.estado).toBe('medida')
    expect(alfa.observada).toBe(5)
    expect(alfa.provas).toHaveLength(1)
    expect(alfa.confianca).toBe(1)
    expect(a.rastro.provasConsideradas).toBe(1)
    expect(a.rastro.questoesAnalisadas).toBe(9)
    expect(a.rastro.bancas).toEqual(['FCC'])
    expect(a.rastro.periodo).toEqual({ de: '2023-03-12', ate: '2023-03-12' })
  })
})

describe('teste 2: importação duplicada', () => {
  it('o mesmo texto, a mesma identificação ou as mesmas contagens não somam de novo', () => {
    const { e } = plano()
    const um = incorporarProva(e, nova(e), { hoje: HOJE }).estado
    // mesmo documento com outros espaços e maiúsculas
    const p2 = previaDaProva(um, ficha(), 'ALFA  (5)\nbeta (3)\n Gama (1) ', 'outra vez')
    expect(p2.repetida?.motivo).toBe('documento')
    const r2 = incorporarProva(um, provaDaPrevia(um, p2, {}, HOJE)!, { hoje: HOJE })
    expect(r2.repetida).toBeDefined()
    expect(r2.estado).toBe(um)
    // outro texto, mesma prova (identificação igual)
    const p3 = previaDaProva(um, ficha(), 'Alfa (4)\nBeta (4)', 'outra')
    expect(p3.repetida?.motivo).toBe('identificacao')
    expect(incorporarProva(um, provaDaPrevia(um, p3, {}, HOJE)!, { hoje: HOJE }).estado).toBe(um)
    // outra identificação, contagens iguais
    const p4 = previaDaProva(um, ficha({ concurso: 'Outro', cargo: 'Outro cargo' }), '1.1: 5\n1.2: 3\n1.3: 1', 'códigos')
    expect(p4.repetida?.motivo).toBe('contagens')
    expect(provasDoEstado(um)).toHaveLength(1)
    expect(um.editalItens.find((i) => i.n === 1)?.incid).toBe(5)
  })
})

describe('teste 10: ausência de dados', () => {
  it('sem provas nada é inventado: sem dados, partes iguais e provisórias', () => {
    const { e } = plano()
    const a = analiseDaIncidencia(e, HOJE)
    expect(a.temProvas).toBe(false)
    expect(a.cobertura).toBe(0)
    const x = a.assuntos.get(1)!
    expect(x.estado).toBe('sem-dados')
    expect(x.observada).toBeNull()
    expect(x.ponderada).toBeNull()
    expect(x.parte).toBeCloseTo(0.25)
    expect(a.rastro.provasConsideradas).toBe(0)
    expect(partesDosItens(e.editalItens).provisoria).toBe(true)
    expect(dominioDoItem(e, HOJE, 1).provisorio).toBe(true)
  })

  it('desativar a última prova volta a "sem dados", não a zero', () => {
    const { e } = plano()
    const um = incorporarProva(e, nova(e), { hoje: HOJE }).estado
    const id = provasDoEstado(um)[0].id
    const off = ativarProva(um, id, false, HOJE).estado
    expect(off.editalItens.every((i) => i.incid === undefined)).toBe(true)
    expect(analiseDaIncidencia(off, HOJE).assuntos.get(1)!.estado).toBe('sem-dados')
    const on = ativarProva(off, id, true, HOJE).estado
    expect(on.editalItens.find((i) => i.n === 1)?.incid).toBe(5)
  })
})

describe('gerenciar provas', () => {
  it('corrigir classificação, gabarito, excluir e reprocessar', () => {
    const { e } = plano()
    const um = incorporarProva(e, nova(e, TEXTO, ficha({ total: 9 })), { hoje: HOJE }).estado
    const id = provasDoEstado(um)[0].id
    const corr = corrigirClassificacao(um, id, { 1: 3, 2: 3, 3: 1, 4: 2 }, HOJE).estado
    expect(corr.editalItens.find((i) => i.n === 4)?.incid).toBe(2)
    expect(provasDoEstado(corr)[0].confianca?.[4]).toBe(1)
    // gabarito: 3 anuladas num total de 9 → anulada conta, nada é reduzido (as contagens somam 9)
    const gab = atualizarGabarito(corr, id, 3, HOJE).estado
    const soma = gab.editalItens.reduce((s, i) => s + (i.incid ?? 0), 0)
    expect(soma).toBeCloseTo(9, 5)
    expect(provasDoEstado(gab)[0].gabaritoEm).toBe(HOJE)
    // reprocessar com o texto guardado volta às contagens do texto
    const r = previaDoReprocesso(gab, id)!
    expect(r.mudancas.length).toBeGreaterThan(0)
    const rep = aplicarReprocesso(gab, id, {}, HOJE).estado
    expect(provasDoEstado(rep)[0].contagens).toEqual({ 1: 5, 2: 3, 3: 1 })
    // excluir
    const fora = excluirProva(rep, id, HOJE).estado
    expect(provasDoEstado(fora)).toHaveLength(0)
    expect(fora.log).toEqual(e.log)
    expect(fora.central?.eventos.map((x) => x.tipo)).toContain('prova-removida')
  })

  it('retira todas as provas de uma vez e a incidência sai junto', () => {
    const { e } = plano()
    const com = incorporarProva(e, nova(e), { hoje: HOJE }).estado
    expect(com.editalItens.some((i) => (i.incid ?? 0) > 0)).toBe(true)
    expect(resumoDeRetirarTodas(com).provas).toBeGreaterThan(0)
    const r = retirarTodasAsProvas(com, HOJE).estado
    expect(provasDoEstado(r)).toHaveLength(0)
    expect(r.editalItens.every((i) => i.incid === undefined)).toBe(true)
    expect(r.log).toEqual(com.log)
    expect(retirarTodasAsProvas(r, HOJE).impacto.semMudanca).toBe(true)
  })

  it('desfaz a retirada: tudo como estava, sem apagar o que veio depois, e só por 7 dias', () => {
    const { e } = plano()
    const com = incorporarProva(e, nova(e), { hoje: HOJE }).estado
    const fora = retirarTodasAsProvas(com, HOJE).estado
    expect(retiradaDesfazivel(fora, HOJE)).not.toBeNull()
    // nada adicionado depois: volta igual
    const volta = desfazerRetiradaDeProvas(fora, HOJE).estado
    expect(provasDoEstado(volta)).toEqual(provasDoEstado(com))
    expect(volta.editalItens).toEqual(com.editalItens)
    expect(volta.ultimaRetiradaDeProvas).toBeUndefined()
    // prova nova depois da retirada: fica, e a devolvida entra junto (sem colidir ids)
    const outra = previaDaProva(fora, { ...ficha(), concurso: 'Outro concurso', data: '2022-05-01' }, 'ALFA (2)\nbeta (1)', 'colada')
    const novaProva = provaDaPrevia(fora, outra, {}, HOJE)!
    const depois = incorporarProva(fora, novaProva, { hoje: HOJE }).estado
    const mix = desfazerRetiradaDeProvas(depois, HOJE).estado
    const ids = provasDoEstado(mix).map((p) => p.id)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    // depois de 7 dias não desfaz mais
    expect(retiradaDesfazivel(fora, '2027-01-10')).toBeNull()
    expect(desfazerRetiradaDeProvas(fora, '2027-01-10').impacto.semMudanca).toBe(true)
    // refeito sobre outro estado (sincronia) dá o mesmo resultado
    expect(provasDoEstado(desfazerRetiradaDeProvas({ ...fora, log: [] }, HOJE).estado)).toHaveLength(1)
  })

  it('desfaz a retirada em estado antigo (só incidência nos itens, sem lista de provas)', () => {
    const { e } = plano()
    const antigo: EstadoApp = { ...e, provasAnteriores: undefined, editalItens: e.editalItens.map((i, k) => (k < 2 ? { ...i, incid: 4, pct: 0.5 } : i)) }
    const fora = retirarTodasAsProvas(antigo, HOJE).estado
    expect(provasDoEstado(fora)).toHaveLength(0)
    const volta = desfazerRetiradaDeProvas(fora, HOJE).estado
    expect(volta.provasAnteriores).toBeUndefined()
    expect(volta.editalItens.map((i) => [i.incid, i.pct])).toEqual(antigo.editalItens.map((i) => [i.incid, i.pct]))
  })

  it('compara duas provas pela parte de cada uma', () => {
    const { e } = plano()
    const a = nova(e)
    const b = { ...nova(e, 'Delta (6)\nAlfa (2)', ficha({ concurso: 'TRT 8', data: '2022-01-01' })), id: 'prova-9' }
    const c = compararProvas(e, a, b)
    expect(c.totalA).toBe(9)
    expect(c.linhas[0].item).toBe('Delta')
  })

  it('assunto com versão diferente fica com confiança baixa e avisa', () => {
    const { e } = plano()
    const e2 = { ...e, editalItens: [...e.editalItens, { n: 5, bloco: '', materiaId: e.editalItens[0].materiaId, item: 'Java 17 recursos', edital: '', nivel: 1 } as ItemEdital] }
    const p = previaDaProva(e2, ficha(), 'Java 8 recursos (4)', 'x')
    expect(p.linhas[0].versaoDiferente).toBe(true)
    expect(p.linhas[0].confianca).toBeLessThanOrEqual(0.4)
    expect(p.avisos.join(' ')).toMatch(/versão/)
  })

  it('várias provas na mesma colagem e na planilha', () => {
    const base = ficha({ concurso: '', cargo: '', banca: '', data: '' })
    const partes = provasDoTexto('PROVA: TRT 4 | | Analista | FCC | 2023-03-12 | 60 | 1\n1.1: 3\nPROVA: TRT 8 | | Analista | FCC | 2022-02-01 | 60 | 0\n1.2: 4', base)
    expect(partes).toHaveLength(2)
    expect(partes[0].ficha.total).toBe(60)
    expect(partes[0].ficha.anuladas).toBe(1)
    const pl = provasDaPlanilha([
      ['Prova', 'Banca', 'Ano', 'Assunto', 'Questões'],
      ['TRT 4', 'FCC', '2023', 'Alfa', '5'],
      ['TRT 4', 'FCC', '2023', 'Beta', '2'],
      ['TRT 8', 'FCC', '2022', 'Gama', '1'],
    ])!
    expect(pl.provas).toBe(2)
    expect(provasDoTexto(pl.texto, fichaVazia())).toHaveLength(2)
  })
})

describe('teste 3: atualização de edital (retificação)', () => {
  function rascunho(e: EstadoApp, itens: string[], extra: Partial<Rascunho> = {}): Rascunho {
    const m = e.materias.find((x) => x.id === e.editalItens[0].materiaId)!
    return { concurso: e.parametros.concurso, banca: 'FCC', data: '', materias: [{ nome: m.nome, bloco: '', itens: itens.map((t) => ({ texto: t, nivel: 1, relev: null, incid: 0 })), questoes: null, peso: 1 }], ...extra }
  }

  it('mostra as diferenças, aplica, guarda a versão e tira o assunto removido das prioridades', () => {
    const { e: e0 } = plano()
    const e = incorporarProva(e0, nova(e0), { hoje: HOJE }).estado
    const r = rascunho(e, ['Alfa', 'Beta', 'Gama', 'Épsilon novo', 'Java 17 recursos'])
    // Delta saiu; Épsilon e Java entram
    const dif = compararEditais(e, r, { inteiro: false })
    expect(dif.removidos.map((x) => x.texto)).toEqual(['Delta'])
    expect(dif.adicionados.map((x) => x.texto)).toEqual(['Épsilon novo', 'Java 17 recursos'])
    expect(dif.semMudanca).toBe(false)

    const res = aplicarRetificacao(e, r, { rotulo: 'Retificação 1', fonte: 'colada', inteiro: false, hoje: HOJE, agora: '2026-12-28T13:00:00.000Z' })
    const d = res.estado
    expect(d.editalItens.some((i) => i.item === 'Delta')).toBe(false)
    expect(d.editalItens.filter((i) => i.item === 'Alfa')).toHaveLength(1)
    // o assunto que ficou continua o mesmo (número, status, incidência vinda das provas)
    expect(d.editalItens.find((i) => i.item === 'Alfa')?.n).toBe(1)
    expect(d.edital).toEqual(e.edital)
    expect(d.editalItens.find((i) => i.item === 'Alfa')?.incid).toBe(5)
    // números novos não reaproveitam o do assunto removido
    const novos = d.editalItens.filter((i) => ['Épsilon novo', 'Java 17 recursos'].includes(i.item)).map((i) => i.n)
    expect(novos.every((n) => n > 4)).toBe(true)
    // histórico preservado
    expect(d.log).toEqual(e.log)
    expect(d.sessoes).toEqual(e.sessoes)
    expect(provasDoEstado(d)).toEqual(provasDoEstado(e))
    // versão: anterior registrada e nova em vigor
    const v = versoesDoEstado(d)
    expect(v.registrada).toBe(true)
    expect(v.versoes.map((x) => x.numero)).toEqual([1, 2])
    expect(versaoEmVigor(d)?.rotulo).toBe('Retificação 1')
    expect(versaoEmVigor(d)?.anteriorId).toBe('v1')
    expect(versaoEmVigor(d)?.resumo).toMatchObject({ adicionados: 2, removidos: 1 })
    // Delta não está nas prioridades e o impacto diz isso
    expect(assuntosNomes(d)).not.toContain('Delta')
    expect(res.impacto.linhas.some((l) => l.tipo === 'saiu')).toBe(true)
    expect(d.central?.eventos[0].tipo).toBe('retificacao')
  })

  it('retificação com texto alterado mantém o mesmo item e acusa mudança de versão', () => {
    const { e } = plano()
    const e2 = { ...e, editalItens: e.editalItens.map((i) => (i.n === 2 ? { ...i, item: 'Java 8 recursos' } : i)) }
    const r = rascunho(e2, ['Alfa', 'Java 17 recursos', 'Gama', 'Delta'])
    const dif = compararEditais(e2, r, { inteiro: false })
    expect(dif.alterados).toEqual([{ materia: expect.any(String), antes: 'Java 8 recursos', depois: 'Java 17 recursos', versao: true }])
    const d = aplicarRetificacao(e2, r, { rotulo: 'R1', fonte: 'x', inteiro: false, hoje: HOJE }).estado
    expect(d.editalItens.find((i) => i.n === 2)?.item).toBe('Java 17 recursos')
  })

  it('quadro e data só mudam quando o texto traz', () => {
    const { e } = plano()
    const antes = e.materias.find((m) => m.id === e.editalItens[0].materiaId)!
    const r = rascunho(e, ['Alfa', 'Beta', 'Gama', 'Delta'])
    const d = aplicarRetificacao(e, r, { rotulo: 'R1', fonte: 'x', inteiro: false, hoje: HOJE }).estado
    const depois = d.materias.find((m) => m.id === antes.id)!
    expect(depois.questoesProva).toBe(antes.questoesProva)
    expect(depois.pesoBloco).toBe(antes.pesoBloco)
  })
})

function assuntosNomes(e: EstadoApp): string[] {
  return e.editalItens.map((i) => i.item)
}

describe('teste 12: preservação dos dados', () => {
  it('um estado antigo (sem central) abre igual e não ganha nada sozinho', () => {
    const { e } = plano()
    const antigo = JSON.parse(JSON.stringify(e)) as EstadoApp
    delete antigo.central
    const m = migrar(antigo)
    expect(m.central).toBeUndefined()
    expect(m.editalItens).toEqual(e.editalItens)
    expect(m.log).toEqual(e.log)
    expect(versoesDoEstado(m).registrada).toBe(false)
    expect(versoesDoEstado(m).versoes).toHaveLength(1)
  })

  it('o backup leva a Central e restaura igual; apagar o campo devolve o plano ao de antes', () => {
    const { e } = plano()
    const depois = incorporarProva(e, nova(e), { hoje: HOJE }).estado
    const volta = lerBackup(JSON.stringify(montarBackup({ atual: { ...depois, planoId: 'p1' }, outros: [] } as never)), migrar)
    expect(volta.ok).toBe(true)
    if (volta.ok) expect(JSON.stringify(volta.cofre.atual.central)).toBe(JSON.stringify(depois.central))
    const semCentral = { ...depois, central: undefined }
    expect(semCentral.editalItens).toEqual(depois.editalItens)
  })
})

describe('anuladas contam na incidência', () => {
  it('prova com anuladas não é reduzida; a migração refaz a incidência de quem foi reduzido pela regra antiga', () => {
    const { e } = plano()
    // 10 questões contadas numa prova de 10 com 2 anuladas: pela regra antiga valeria 8
    const prova = nova(e, 'Alfa (6)\nBeta (3)\nGama (1)', ficha({ total: 10, anuladas: 2 }))
    const depois = incorporarProva(e, prova, { hoje: HOJE }).estado
    expect(depois.editalItens.reduce((s, i) => s + (i.incid ?? 0), 0)).toBeCloseTo(10, 5)
    expect(provasDoEstado(depois)[0].anuladas).toBe(2)
    // estado gravado com a incidência reduzida (regra antiga): ao abrir, volta a 10
    const antigo = { ...depois, editalItens: depois.editalItens.map((i) => (i.incid ? { ...i, incid: i.incid * 0.8 } : i)) }
    const aberto = migrar(JSON.parse(JSON.stringify(antigo)))
    expect(aberto.editalItens.reduce((s, i) => s + (i.incid ?? 0), 0)).toBeCloseTo(10, 5)
    expect(aberto.log).toEqual(antigo.log)
    expect(aberto.sessoes).toEqual(antigo.sessoes)
  })

  it('avisa quando as contagens são só o total menos as anuladas', () => {
    const { e } = plano()
    const previa = previaDaProva(e, ficha({ total: 10, anuladas: 2 }), 'Alfa (5)\nBeta (3)', 'x')
    const texto = previa.avisos.join(' ')
    // coincidência a conferir, não acusação: o app não afirma que a IA omitiu nada nem manda somar linhas
    expect(texto).toMatch(/Pode ser coincidência/)
    expect(texto).not.toMatch(/deixou as anuladas de fora|some as linhas/)
    // dita a convenção, o aviso some
    expect(previaDaProva(e, ficha({ total: 10, anuladas: 2, anuladasNasContagens: 'sim' }), 'Alfa (5)\nBeta (3)', 'x').avisos.join(' ')).not.toMatch(/coincidência/)
    expect(possivelmenteSemAnuladas({ total: 10, anuladas: 2, contagens: { 1: 5, 2: 3 } })).toBe(true)
    expect(possivelmenteSemAnuladas({ total: 10, anuladas: 2, contagens: { 1: 6, 2: 4 } })).toBe(false)
  })
})
