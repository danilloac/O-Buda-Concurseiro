import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { estadoSemente } from '../../teste/semente/inicial'
import type { Rascunho } from '../importacao'
import { colagemDaMateria, colarNaMateria, equivalenciasDoAssistente, lerColagemDoAssistente } from './doAssistente'
import { pendenciasDasFontes } from './pendencias'
import { salvarDoAssistente } from './salvarDoAssistente'

// Exemplo real que o Danillo colou (caderno do Tec só com "TI - Redes de Computadores"): link markdown, contagem na linha de baixo, níveis por recuo.
const REDES = readFileSync(new URL('./fixtures/tec-redes-danillo.md', import.meta.url), 'utf8')
const HOJE = '2026-12-31'
const item = (texto: string) => ({ texto, nivel: 1, relev: null, incid: 0 })
const rascunho = (): Rascunho => ({
  concurso: 'TRT 8 – Analista de TI', banca: 'FCC', data: '2027-01-17',
  materias: [
    { nome: 'Redes de computadores', bloco: 'Conhecimentos Específicos', questoes: 10, peso: 2, itens: ['DHCP', 'Cabeamento e meios de transmissão', 'Cloud computing', 'Active Directory'].map(item) },
    { nome: 'Língua Portuguesa', bloco: 'Conhecimentos Gerais', questoes: 10, peso: 1, itens: ['Crase'].map(item) },
  ],
} as unknown as Rascunho)
const opcoes = { hoje: HOJE, modo: 'substituir' as const, novasNoGiro: true, tirarForaDoEdital: false, alvo: { orgao: 'TRT 8', cargo: 'Analista', area: '' } }

describe('assistente: árvore do Tec colada no campo de cada matéria', () => {
  it('lê o formato real do Tec (a soma dos filhos não precisa fechar com o pai)', () => {
    const l = lerColagemDoAssistente(REDES)!
    expect(l.raizes).toEqual(['TI - Redes de Computadores'])
    expect(l.total).toBe(196)
  })

  it('colar de novo no mesmo campo substitui; outra matéria fica', () => {
    let a = colarNaMateria(undefined, 'Redes de computadores', REDES, 5, true)!
    a = colarNaMateria(a, 'Redes de computadores', REDES, 5, true)!
    expect(a.colagens).toHaveLength(1)
    expect(colagemDaMateria(a, 'redes de computadores')?.raizes).toEqual(['TI - Redes de Computadores'])
    expect(colarNaMateria(a, 'Língua Portuguesa', 'Crase (3)', 5, true)).toBeNull()
  })

  it('o nome do Tec difere do edital, mas a raiz fica ligada à matéria do campo; o resto vira equivalência automática ou pendência', () => {
    const r = rascunho()
    r.arvoresTec = colarNaMateria(undefined, 'Redes de computadores', REDES, 5, true)!
    const s = salvarDoAssistente(estadoSemente(), r, opcoes)
    const redes = { id: s.estado.editalItens.find((i) => i.item === 'DHCP')!.materiaId } // a matéria do plano que recebeu a do edital
    expect(s.estado.fontes!.decisoes['ti redes de computadores']).toEqual({ destino: 'materia', materiaId: redes.id })
    const [g] = equivalenciasDoAssistente(s.estado, s.serieId, r.arvoresTec)
    expect(g.materia).toBe('Redes de computadores')
    expect(g.materiaPlanoId).toBe(redes.id)
    expect(g.questoes).toBe(196)
    // DHCP tem o mesmo nome do item do edital: liga sozinho
    expect(g.ligadas.find((x) => x.nome === 'DHCP')?.itens).toEqual(['DHCP'])
    expect(g.pendentes.some((x) => x.nome === 'Máscara e Endereçamento IP')).toBe(true)
    expect(g.ligadas.length + g.pendentes.length).toBeGreaterThan(5)
  })

  it('escolhas da página de equivalências viram decisões; o que ficou para depois segue nas Pendências da Central', () => {
    const r = rascunho()
    r.arvoresTec = colarNaMateria(undefined, 'Redes de computadores', REDES, 5, true)!
    const antes = salvarDoAssistente(estadoSemente(), r, opcoes)
    const pend0 = pendenciasDasFontes(antes.estado, antes.estado.fontes!, HOJE).lista
    const ad = pend0.find((p) => p.nome === 'Active Directory e Administração de Usuários')!
    const wlan = pend0.find((p) => p.nome.startsWith('WLAN'))!
    r.equivalenciasTec = { [ad.noId]: { materia: 'Redes de computadores', item: 'Active Directory' }, [wlan.noId]: { materia: 'Redes de computadores', item: null } }
    const depois = salvarDoAssistente(estadoSemente(), r, opcoes)
    const f = depois.estado.fontes!
    expect(f.decisoes[ad.noId]).toMatchObject({ destino: 'item', item: 'Active Directory' })
    expect(f.decisoes[wlan.noId]).toEqual({ destino: 'fora' })
    const pend1 = pendenciasDasFontes(depois.estado, f, HOJE).lista
    expect(pend1.length).toBe(pend0.length - 2)
    expect(pend1.every((p) => p.materiaPlanoId)).toBe(true) // nenhuma pendência por "matéria sem ligação"
    const [g] = equivalenciasDoAssistente(depois.estado, depois.serieId, r.arvoresTec)
    expect(g.fora.map((x) => x.nome)).toEqual([wlan.nome])
  })
})

describe('prompt de equivalências por matéria', () => {
  it('leva os assuntos sem ligação e os itens da matéria; a resposta vira escolhas, e "pendente" fica para a mão', async () => {
    const { promptDaMateria, lerRespostaDaMateria } = await import('./doAssistente')
    const r = rascunho()
    r.arvoresTec = colarNaMateria(undefined, 'Redes de computadores', REDES, 5, true)!
    const s = salvarDoAssistente(estadoSemente(), r, opcoes)
    const [g] = equivalenciasDoAssistente(s.estado, s.serieId, r.arvoresTec)
    const itens = s.estado.editalItens.filter((i) => i.materiaId === g.materiaPlanoId).map((i) => i.item)
    const p = promptDaMateria(g.materia, g.raizes, itens, g.pendentes)
    expect(p.texto).toContain('TI - Redes de Computadores')
    expect(p.texto).toContain('Máscara e Endereçamento IP')
    expect(p.texto).not.toContain('| DHCP |') // já ligado sozinho: não vai ao prompt
    const ad = [...p.ids].find(([, id]) => id.endsWith('active directory e administracao de usuarios'))![0]
    const wlan = [...p.ids].find(([, id]) => id.includes('wlan'))![0]
    const nAD = [...p.numeros].find(([, t]) => t === 'Active Directory')![0]
    const resp = lerRespostaDaMateria('```json\n' + JSON.stringify([{ id: ad, destino: nAD }, { id: wlan, destino: 'fora' }, { id: 'T99', destino: 1 }, { id: 'T1', destino: 'pendente' }]) + '\n```', p, g.materia)
    expect(resp).toMatchObject({ ligadas: 1, fora: 1, pendentes: 1, rejeitadas: 1, ilegivel: false })
    r.equivalenciasTec = resp.escolhas
    const depois = salvarDoAssistente(estadoSemente(), r, opcoes)
    const [g2] = equivalenciasDoAssistente(depois.estado, depois.serieId, r.arvoresTec)
    expect(g2.pendentes.length).toBe(g.pendentes.length - 2)
    expect(lerRespostaDaMateria('não sei', p, g.materia).ilegivel).toBe(true)
  })
})

describe('ajuste à mão', () => {
  it('vários assuntos podem ir para o mesmo item, e a escolha acha o item mesmo com outra grafia', async () => {
    const { ligarAoPlano } = await import('./doAssistente')
    const itens = [{ n: 7, materiaId: 'm1', item: 'Cabeamento e meios de transmissão' }] as unknown as Parameters<typeof ligarAoPlano>[4]
    const f = ligarAoPlano({ schemaVersion: 1, series: [], instantaneos: [], decisoes: {} }, undefined, () => 'm1', {
      a: { materia: 'Redes', item: 'Cabeamento e meios de transmissão' },
      b: { materia: 'Redes', item: 'cabeamento e meios de transmissao.' },
    }, itens)
    expect(f.decisoes.a).toEqual({ destino: 'item', n: 7, item: 'Cabeamento e meios de transmissão' })
    expect(f.decisoes.b).toEqual(f.decisoes.a)
  })
})
