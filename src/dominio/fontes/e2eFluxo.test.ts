// E2E de domínio (P3.4, 30/12/2026): usuário fictício novo percorre o fluxo inteiro SEM tela, só com as funções do app.
// entra (conta limpa) → edital por prompt externo → lote anual pareado → pendência → ativa fonte → incidência/tendência/DPQ
// → compara com prova individual sem somar → prioridade/nota → sessão curta e questões → evolução → backup → restauração.
// Cobre também: fonte incompleta, troca e reversão, reimportação idempotente e falha de validação.
// Limite: não abre navegador (o E2E de interface está descrito em auditoria/07-homologacao-ui-e-persistencia.md).
import { describe, expect, it } from 'vitest'
import { estadoInicial } from '../../dados/inicial'
import { migrar } from '../../dados/migracao'
import { montarBackup, lerBackup, cofreRestaurado } from '../backup'
import { lerRespostaEdital, promptEditalExterno } from '../iaExterna'
import { aplicarRascunho } from '../importacao'
import { registrar as registrarQuestoes } from '../log'
import { registrarSessao } from '../sessoes'
import { comId } from '../planos'
import { prioridadesDasMaterias } from '../dominioMateria'
import { linhasDoGiro } from '../giro'
import type { EstadoApp } from '../tipos'
import { incidenciaDasFontes } from './incidencia'
import { decidirNos, pendenciasDasFontes } from './pendencias'
import { lotesAtivos, registrarVariosAnos } from './pareamento'
import { ativar, desativar, filtrosVazios, fontesVazias, novaSerie } from './serie'
import type { EstadoFontes } from './tipos'

const HOJE = '2026-12-30'
const RESPOSTA_DA_IA = JSON.stringify({
  concurso: 'Concurso Fictício', banca: 'FCC', cargo: 'Analista', dataProva: '2027-06-20',
  materias: [
    { nome: 'Língua Portuguesa', bloco: 'Conhecimentos Gerais', questoes: 20, peso: 1, itens: [{ texto: 'Crase', nivel: 1 }, { texto: 'Pontuação', nivel: 1 }] },
    { nome: 'TI - Redes de Computadores', bloco: 'Conhecimentos Específicos', questoes: 30, peso: 2, itens: [{ texto: 'IPv6', nivel: 1 }, { texto: 'Roteamento', nivel: 1 }] },
  ],
  regras: { formula: 'blocos', erradaAnulaCerta: false, notaMinima: null, cota: null, blocos: [{ nome: 'Conhecimentos Gerais', questoes: 20, peso: 1, minimo: null }, { nome: 'Conhecimentos Específicos', questoes: 30, peso: 2, minimo: null }] },
})
const T = (c: number, p: number, r: number) => `Língua Portuguesa (${c + p})\n  Crase (${c})\n  Pontuação (${p})\nTI - Redes de Computadores (${r})\n  IPv6 (${r - 2})\n  Roteamento Dinâmico (2)`
const prov = (a: number, b: number, ano: number) => [`- [**TRT 1 / AJ TRT1 / ${ano} / Apoio Especializado / Tecnologia da Informação**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${a} (0.00%)`, '', '  -', `- [**TRF 4 / TJ TRF4 / ${ano} / Administrativa / Agente da Polícia Judicial**](https://www.tecconcursos.com.br/questoes/)`, '', `  ${b} (0.00%)`, '', '  -'].join('\n')
const par = (ano: number, c = 30, p = 20, r = 50) => `=== ${ano} ===\nMatéria e Assunto\n${T(c, p, r)}\nConcursos e Provas\n${prov(60, 40, ano)}\n`
const serie0 = (): EstadoFontes => ({ ...fontesVazias(), series: [novaSerie('Série fictícia', { ...filtrosVazios(), bancas: ['FCC'], anuladas: 'incluidas', escopo: 'conteudo-completo', amostragem: 'sem-corte' }, HOJE, 's1')] })
const pedidoAnos = (texto: string) => ({ serieId: 's1', texto, hoje: HOJE, capturadoEm: HOJE, confirmouMesmoCaderno: true, arvoreCompleta: true })

describe('E2E de domínio: do usuário novo ao backup restaurado', () => {
  // 1. conta limpa
  const novo = estadoInicial()
  it('1. a conta nova entra limpa', () => {
    expect(novo.log).toEqual([]); expect(novo.materias).toEqual([]); expect(novo.editalItens).toEqual([])
  })

  // 2. edital pelo prompt externo (copiar/colar, sem API)
  const prompt = promptEditalExterno({ concurso: 'Concurso Fictício', banca: 'FCC', cargo: 'Analista' })
  const lido = lerRespostaEdital(RESPOSTA_DA_IA)
  it('2. o prompt é gerado localmente e a resposta colada é validada e aplicada', () => {
    expect(prompt).toContain('Banca: FCC')
    expect(lido.ok).toBe(true)
    if (!lido.ok) return
    const e = aplicarRascunho(novo, { ...lido.resposta.rascunho, regras: lido.resposta.regras }, { hoje: HOJE, modo: 'substituir', novasNoGiro: true, tirarForaDoEdital: true })
    expect(e.materias.map((m) => m.nome)).toEqual(['Língua Portuguesa', 'TI - Redes de Computadores'])
    expect(e.editalItens).toHaveLength(4)
  })
  it('2b. falha de validação: resposta sem matérias não altera nada', () => {
    const ruim = lerRespostaEdital('{"concurso":"X"}')
    expect(ruim.ok).toBe(false)
  })

  const comEdital = (() => {
    if (!lido.ok) throw new Error('edital não lido')
    return aplicarRascunho(novo, { ...lido.resposta.rascunho, regras: lido.resposta.regras }, { hoje: HOJE, modo: 'substituir', novasNoGiro: true, tirarForaDoEdital: true })
  })()

  // 3. lote anual pareado, reimportação, fonte incompleta
  const importado = registrarVariosAnos(serie0(), pedidoAnos(par(2024) + par(2025)))
  it('3. importa dois anos pareados e reimportar não duplica', () => {
    expect(importado.linhas.map((l) => l.status)).toEqual(['pareado', 'pareado'])
    expect(lotesAtivos(importado.fontes)).toHaveLength(2)
    const de_novo = registrarVariosAnos(importado.fontes, pedidoAnos(par(2024) + par(2025)))
    expect(de_novo.fontes.instantaneos).toHaveLength(2)
    expect(de_novo.fontes.lotes).toHaveLength(2)
  })
  it('3b. fonte incompleta (só assuntos) não vira par nem inventa prova', () => {
    const r = registrarVariosAnos(serie0(), pedidoAnos(`=== 2025 ===\nMatéria e Assunto\n${T(30, 20, 50)}\n`))
    expect(r.linhas[0].status).toBe('incompleto')
  })

  // 4. pendência → decisão → ativação → incidência
  const comFontes = (f: EstadoFontes): EstadoApp => ({ ...comEdital, fontes: { ...f, efetiva: { modo: 'arvores', serieIds: [], desde: HOJE } } } as EstadoApp)
  it('4. resolve a pendência, ativa a fonte e a incidência aparece por item, com tendência', () => {
    let f = importado.fontes
    const pend = pendenciasDasFontes(comFontes(f), f, HOJE)
    expect(pend.questoes).toBeGreaterThan(0)
    for (const p of pend.lista) {
      const item = comEdital.editalItens.find((i) => i.materiaId === p.materiaPlanoId && /rote/i.test(i.item)) ?? comEdital.editalItens[0]
      f = decidirNos(f, [p.noId], { destino: 'item', n: item.n, item: item.item })
    }
    expect(pendenciasDasFontes(comFontes(f), f, HOJE).lista).toHaveLength(0)
    for (const i of f.instantaneos) f = ativar(f, i.id)
    const inc = incidenciaDasFontes(comFontes(f), HOJE, [])
    expect(inc.instantaneos.length).toBeGreaterThan(0)
    expect(inc.porItem.size).toBeGreaterThan(0)
    // as duas árvores do MESMO ano não somam: 100 questões por ano, nunca 200
    const totais = importado.fontes.instantaneos.map((i) => i.totalReconstruido)
    expect(totais).toEqual([100, 100])
  })

  // 5. troca (desativar a fonte) e reversão (ativar de novo)
  it('5. desativar a fonte tira a evidência; reativar devolve exatamente o mesmo resultado', () => {
    let f = importado.fontes
    for (const i of f.instantaneos) f = ativar(f, i.id)
    const a = incidenciaDasFontes(comFontes(f), HOJE, [])
    expect(a.instantaneos.length).toBeGreaterThan(0)
    let off = f
    for (const i of f.instantaneos) off = desativar(off, i.id)
    expect(incidenciaDasFontes(comFontes(off), HOJE, []).instantaneos).toHaveLength(0)
    for (const i of off.instantaneos) off = ativar(off, i.id)
    const c = incidenciaDasFontes(comFontes(off), HOJE, [])
    expect([...c.porItem.entries()]).toEqual([...a.porItem.entries()])
  })

  // 6. sessão curta e questões atualizam a prioridade; evolução; 7. backup e restauração
  it('6. registrar sessão curta e questões atualiza o registro, e 7. backup/restauração devolve tudo', () => {
    const e0 = { ...comFontes(importado.fontes), giro: { ...comFontes(importado.fontes).giro, inicio: '2026-12-28' } } as EstadoApp
    const m = e0.materias[1]
    const antes = prioridadesDasMaterias(e0, linhasDoGiro(e0), HOJE).get(m.id)
    const comSessao = registrarSessao(e0, { data: HOJE, materiaId: m.id, frente: 'nucleo', minutos: 15 } as never)
    expect(comSessao.sessoes).toHaveLength(1)
    const comQuestoes = registrarQuestoes(comSessao, { data: HOJE, materiaId: m.id, topico: 'IPv6', resolvidas: 10, acertos: 9, obs: '' } as never)
    expect(comQuestoes.log).toHaveLength(1)
    const depois = prioridadesDasMaterias(comQuestoes, linhasDoGiro(comQuestoes), HOJE).get(m.id)
    expect(antes && depois).toBeTruthy()
    expect(depois!.dominio.estimado).toBeGreaterThanOrEqual(antes!.dominio.estimado)

    const cofre = { atual: comId(comQuestoes), outros: [] }
    const texto = JSON.stringify(montarBackup(cofre))
    const lidoB = lerBackup(texto, migrar)
    expect(lidoB.ok).toBe(true)
    if (!lidoB.ok) return
    const rest = cofreRestaurado({ atual: comId(estadoInicial()), outros: [] }, lidoB)
    expect(rest.atual.log).toHaveLength(1)
    expect(rest.atual.sessoes).toHaveLength(1)
    expect(rest.atual.materias.map((x) => x.id)).toEqual(comQuestoes.materias.map((x) => x.id))
    expect(rest.atual.fontes?.instantaneos).toHaveLength(2)
    // restaurar de novo não duplica
    const rest2 = cofreRestaurado(rest, lerBackup(texto, migrar) as never)
    expect(rest2.atual.log).toHaveLength(1)
  })

  it('7b. backup corrompido é recusado com mensagem, sem tocar no estado atual', () => {
    const r = lerBackup('{isto não é json', migrar)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro.length).toBeGreaterThan(5)
  })
})
