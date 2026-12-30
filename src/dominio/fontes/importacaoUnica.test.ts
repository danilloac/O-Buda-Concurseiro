import { describe, expect, it } from 'vitest'
import { aplicarImportacao, reconhecerColagem, simularImportacao, tipoDoAno, type EntradaImportacao } from './importacaoUnica'
import { lotesAtivos } from './pareamento'
import { filtrosVazios, fontesVazias, novaSerie } from './serie'

// Dados sintéticos: nenhum número vem de estatística real.
const provas = (ano: number, n: number) => `* [${ano}](https://exemplo.org/q)\n${n} (100.00%)\n   * [ORGAO A / AJ (ORGAO A) / ${ano} / Apoio Especializado / Tecnologia da Informação](https://exemplo.org/q)\n${n - 4} (${(((n - 4) / n) * 100).toFixed(2)}%)\n   * [ORGAO B / AJ (ORGAO B) / ${ano} / Administrativa / Contabilidade](https://exemplo.org/q)\n4 (${((4 / n) * 100).toFixed(2)}%)`
const assuntos = (n: number) => `* [Matéria Um](https://exemplo.org/q)\n${n - 3} (50.00%)\n   * [Assunto 1.1](https://exemplo.org/q)\n${n - 3} (50.00%)\n* [Matéria Dois](https://exemplo.org/q)\n3 (50.00%)\n   * [Assunto 2.1](https://exemplo.org/q)\n3 (50.00%)`
const entrada = (o: Partial<EntradaImportacao> = {}): EntradaImportacao => ({ serieId: 's1', hoje: '2026-12-30', anos: {}, mesmoCaderno: new Set(), completa: new Set(), ...o })
const base = () => ({ ...fontesVazias(), series: [novaSerie('Série sintética', { ...filtrosVazios(), bancas: ['FCC'] }, '2026-12-30', 's1')] })

describe('Importação única: reconhecimento', () => {
  it('uma colagem com provas (raiz = ano) e assuntos vira um par, com ano e totais lidos do texto', () => {
    const r = reconhecerColagem(`${provas(2023, 20)}\n\n${assuntos(20)}`)
    expect(r).toHaveLength(1)
    expect(tipoDoAno(r[0])).toBe('par')
    expect(r[0].anoDetectado).toBe(2023)
    expect(r[0].provas?.total).toBeGreaterThan(0)
    expect(r[0].assuntos?.total).toBe(20)
  })
  it('só assuntos ou só provas: tipo reconhecido, ano pedido quando não dá para saber', () => {
    const a = reconhecerColagem(assuntos(20))
    expect(tipoDoAno(a[0])).toBe('so-assuntos')
    expect(a[0].anoDetectado).toBeNull()
    expect(a[0].avisos.join(' ')).toMatch(/ano/i)
    expect(tipoDoAno(reconhecerColagem(provas(2024, 20))[0])).toBe('so-provas')
  })
  it('vários anos no formato legado: cada ano separado', () => {
    const r = reconhecerColagem(`=== 2023 ===\n${assuntos(20)}\n=== 2024 ===\n${assuntos(30)}`)
    expect(r.map((x) => x.anoDetectado)).toEqual([2023, 2024])
    expect(r.map((x) => x.assuntos?.total)).toEqual([20, 30])
  })
  it('vários anos com as marcas dos dois lados, e um ano só de assuntos', () => {
    const t = `=== 2023 ===\nConcursos e Provas\n${provas(2023, 20)}\nMatéria e Assunto\n${assuntos(20)}\n=== 2024 ===\n${assuntos(30)}\n=== 2025 ===\nConcursos e Provas\n${provas(2025, 20)}\nMatéria e Assunto\n${assuntos(30)}`
    const r = reconhecerColagem(t)
    expect(r.map(tipoDoAno)).toEqual(['par', 'so-assuntos', 'par'])
    expect(r.map((x) => x.anoDetectado)).toEqual([2023, 2024, 2025])
    expect(r[2].avisos.join(' ')).toMatch(/não são a mesma população/)
  })
  it('texto vazio ou sem árvore: nada reconhecido', () => {
    expect(reconhecerColagem('')).toEqual([])
    expect(reconhecerColagem('apenas um parágrafo qualquer')).toEqual([])
  })
})

describe('Importação única: simulação e aplicação', () => {
  it('IMP-01/08: par com totais iguais continua "não confirmado" até a confirmação explícita; N, nunca 2N', () => {
    const r = reconhecerColagem(`${provas(2023, 20)}\n\n${assuntos(20)}`)
    const sem = simularImportacao(base(), r, entrada())[0]
    expect(sem.status).toBe('nao-confirmado')
    const com = simularImportacao(base(), r, entrada({ mesmoCaderno: new Set([r[0].chave]) }))[0]
    expect(com.status).toBe('pareado')
    const ap = aplicarImportacao(base(), r, entrada({ mesmoCaderno: new Set([r[0].chave]) }), new Set([r[0].chave]))
    expect(lotesAtivos(ap.fontes)[0].totalAssuntos).toBe(20)
    expect(ap.recibo[0].entrou).toMatch(/uma vez só/)
  })
  it('simular não grava: o estado de entrada não muda', () => {
    const f = base()
    const antes = JSON.stringify(f)
    simularImportacao(f, reconhecerColagem(assuntos(20)), entrada({ anos: { unico: '2023' } }))
    expect(JSON.stringify(f)).toBe(antes)
  })
  it('IMP-03: só assuntos fica incompleto e pode ser retomado depois com a outra árvore', () => {
    const r1 = reconhecerColagem(assuntos(20))
    const ap1 = aplicarImportacao(base(), r1, entrada({ anos: { unico: '2023' } }), new Set(['unico']))
    expect(lotesAtivos(ap1.fontes)[0].status).toBe('incompleto')
    expect(ap1.recibo[0].falta).toMatch(/Concursos e Provas/)
    const r2 = reconhecerColagem(`${provas(2023, 20)}\n\n${assuntos(20)}`)
    const ap2 = aplicarImportacao(ap1.fontes, r2, entrada({ mesmoCaderno: new Set([r2[0].chave]) }), new Set([r2[0].chave]))
    expect(lotesAtivos(ap2.fontes)).toHaveLength(1)
    expect(lotesAtivos(ap2.fontes)[0].status).toBe('pareado')
  })
  it('IMP-05: ano inválido não vira evidência; os válidos só entram se escolhidos', () => {
    const r = reconhecerColagem(`=== 2023 ===\n${assuntos(20)}\n=== 2024 ===\n${assuntos(30)}`)
    const e = entrada({ anos: { [r[1].chave]: '24' } })
    const lin = simularImportacao(base(), r, e)
    expect(lin[0].salvavel).toBe(true)
    expect(lin[1].estado).toBe('erro')
    const ap = aplicarImportacao(base(), r, e, new Set(r.map((x) => x.chave)))
    expect(lotesAtivos(ap.fontes)).toHaveLength(1)
    expect(ap.naoSalvos).toEqual([r[1].rotulo])
  })
  it('IMP-06: reimportar o mesmo conteúdo não duplica nada', () => {
    const r = reconhecerColagem(assuntos(20))
    const e = entrada({ anos: { unico: '2023' } })
    const ap = aplicarImportacao(base(), r, e, new Set(['unico']))
    const lin = simularImportacao(ap.fontes, r, e)[0]
    expect(lin.estado).toBe('identico')
    expect(lin.salvavel).toBe(false)
    const ap2 = aplicarImportacao(ap.fontes, r, e, new Set(['unico']))
    expect(lotesAtivos(ap2.fontes)).toHaveLength(1)
    expect(ap2.recibo).toHaveLength(0)
  })
  it('IMP-02: totais diferentes não formam par, mesmo com confirmação', () => {
    const r = reconhecerColagem(`${provas(2023, 20)}\n\n${assuntos(30)}`)
    const l = simularImportacao(base(), r, entrada({ mesmoCaderno: new Set([r[0].chave]) }))[0]
    expect(l.status).toBe('incompativel')
  })
})
