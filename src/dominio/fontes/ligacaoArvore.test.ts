import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../../teste/semente/inicial'
import { assuntosDoEstado, assuntoSugerido } from '../dominioAssunto'
import type { EstadoApp, LogQuestao } from '../tipos'
import { lerArvore } from './leitor'
import { ligacaoDaArvore } from './ligacaoArvore'
import { lerArvore as _l } from './leitor'
import { dividirEmBlocos as _d } from './lote'
import { decidirNos, marcarForaDoEdital, pendenciasDasFontes, pendenciasSemSugestao } from './pendencias'
import { conferir } from './reconciliar'
import { filtrosVazios, fontesVazias, importar, novaSerie } from './serie'
import type { EstadoFontes } from './tipos'

const HOJE = '2026-12-30'
const e0 = estadoInicial()
const ed = e0.editalItens[0]?.edital ?? ('TRT' as never)
const TEXTO = 'TI - Redes de Computadores (50)\n  IPv6 (30)\n  Roteamento Dinâmico (12)\n  Gerência de Rede (8)'
const estado = (fontes?: EstadoFontes, log: LogQuestao[] = []): EstadoApp => ({
  ...e0,
  materias: [{ ...e0.materias[0], id: 'redes', nome: 'Redes de Computadores', questoesProva: 20 }],
  editalItens: [
    { n: 3, bloco: '', materiaId: 'redes', item: 'IPv6', edital: ed },
    { n: 4, bloco: '', materiaId: 'redes', item: 'Protocolos de roteamento', edital: ed },
    { n: 5, bloco: '', materiaId: 'redes', item: 'Virtualização de servidores', edital: ed },
  ],
  equivalencias: {},
  provasAnteriores: [],
  log,
  sessoes: [],
  agendadas: [],
  fontes,
})
const fontesCom = (completa: boolean | null): EstadoFontes => {
  const s = novaSerie('s1', { ...filtrosVazios(), anuladas: 'incluidas', escopo: 'conteudo-completo' }, HOJE, 's1')
  const a = lerArvore(TEXTO)
  const f = importar({ ...fontesVazias(), series: [s] }, { serieId: 's1', periodoInicio: '2025-01-01', periodoFim: '2025-12-31', capturadoEm: HOJE, hoje: HOJE, arvore: a, conferencia: conferir(a), texto: TEXTO, arvoreCompleta: completa }).fontes
  return { ...f, efetiva: { modo: 'arvores' as const, serieIds: ['s1'], desde: HOJE } }
}
const itemDe = (e: EstadoApp, n: number) => assuntosDoEstado(e, HOJE).get('redes')!.assuntos.find((x) => x.n === n)!

describe('árvore do Tec como lista completa de assuntos', () => {
  it('nó ligado por nome ao item conta como tópico do Tec ligado; o que aguarda decisão é candidato', () => {
    const f = fontesCom(true)
    const l = ligacaoDaArvore(estado(f), HOJE)
    expect(l.existe && l.completa).toBe(true)
    expect(l.mapeados.get(3)).toEqual(['IPv6'])
    expect(l.livres.map((x) => x.nome).sort()).toEqual(['Gerência de Rede', 'Roteamento Dinâmico'])
    expect(itemDe(estado(f), 3).situacaoTec).toBe('ligado')
    expect(itemDe(estado(f), 3).tecNomes).toContain('IPv6')
    // "Roteamento Dinâmico" parece o item 4: provável, não rebaixado
    expect(itemDe(estado(f), 4).situacaoTec).toBe('provavel')
    expect(itemDe(estado(f), 4).candidatosTec).toContain('Roteamento Dinâmico')
  })
  it('árvore completa e nada parecido: ausente e vai para o fim; incompleta: desconhecido, sem rebaixar', () => {
    const completa = itemDe(estado(fontesCom(true)), 5)
    expect(completa.situacaoTec).toBe('ausente')
    expect(completa.semEquivalenteTec).toBe(true)
    const incompleta = itemDe(estado(fontesCom(null)), 5)
    expect(incompleta.situacaoTec).toBe('desconhecido')
    expect(incompleta.semEquivalenteTec).toBeFalsy()
    expect(assuntoSugerido(assuntosDoEstado(estado(fontesCom(true)), HOJE).get('redes'))?.n).not.toBe(5)
  })
  it('decidir o nó na Central liga o item e o Log do tópico de mesmo nome passa a medi-lo', () => {
    const f = fontesCom(true)
    const log: LogQuestao[] = [{ id: 'l1', data: '2026-12-20', materiaId: 'redes', topico: 'Gerência de Rede', resolvidas: 10, acertos: 7, obs: '' }]
    expect(itemDe(estado(f, log), 5).dominio.resolvidas).toBe(0)
    const no = pendenciasDasFontes(estado(f, log), f, HOJE).lista.find((p) => p.nome === 'Gerência de Rede')!
    const f2 = decidirNos(f, [no.noId], { destino: 'item', n: 5, item: 'Virtualização de servidores' })
    const depois = itemDe(estado(f2, log), 5)
    expect(depois.dominio.resolvidas).toBe(10)
    expect(depois.situacaoTec).toBe('ligado')
  })
  it('marcar as sem sugestão como fora do edital esvazia as pendências e é desfeito voltando o estado anterior', () => {
    const f = fontesCom(true)
    const e = estado(f)
    const { lista } = pendenciasDasFontes(e, f, HOJE)
    const sem = pendenciasSemSugestao(lista)
    expect(sem.length).toBeGreaterThan(0)
    const f2 = marcarForaDoEdital(f, sem)
    expect(pendenciasDasFontes(estado(f2), f2, HOJE).lista.filter((p) => !p.sugestao)).toHaveLength(0)
    expect(pendenciasDasFontes(e, f, HOJE).lista).toHaveLength(lista.length)
  })
})
