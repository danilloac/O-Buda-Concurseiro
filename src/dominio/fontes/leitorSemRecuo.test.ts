import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { lerArvore } from './leitor'
import { lerColagemDoAssistente } from './doAssistente'

// Árvore que o Danillo colou do Tec (31/12/2026): sem "* [..](..)" e sem recuo, nome e "N (P%)" alternados.
const BD = readFileSync(new URL('./fixtures/tec-banco-de-dados-sem-recuo.txt', import.meta.url), 'utf8')
const REDES = readFileSync(new URL('./fixtures/tec-redes-danillo.md', import.meta.url), 'utf8')
const pai = (a: ReturnType<typeof lerArvore>, nome: string) => {
  const no = a.nos.find((n) => n.nome === nome)!
  return a.nos.find((n) => n.id === no.paiId)?.nome ?? null
}

describe('árvore do Tec colada sem recuo', () => {
  it('reconhece a árvore de Banco de Dados e deduz os níveis pelas quantidades', () => {
    const l = lerColagemDoAssistente(BD)!
    expect(l.raizes).toEqual(['TI - Banco de Dados'])
    expect(l.total).toBe(752)
    const a = lerArvore(BD)
    expect(a.avisos.some((x) => x.codigo === 'niveis-pelas-quantidades')).toBe(true)
    expect(pai(a, 'Conceitos Iniciais de Bancos de Dados')).toBe('TI - Banco de Dados')
    expect(pai(a, 'Modelo Relacional')).toBe('Projeto e Modelagem de Dados')
    // folha pequena depois de um irmão maior não vira filha dele: 35 + 41 + 25 = 101
    expect(pai(a, 'Modelagem e Mapeamento ER-relacional')).toBe('Modelo Relacional')
    expect(pai(a, 'Procedimentos armazenados (Stored Procedures)')).toBe('Linguagem SQL')
    expect(pai(a, 'Access 365 (e versões 2016 em diante)')).toBe('Access')
    expect(pai(a, 'Outros SGBDs e Questões Mescladas')).toBe('Principais SGBDs Relacionais')
    expect(pai(a, 'Questões Mescladas de SGBDs NoSQL')).toBe('Bancos de Dados Não Relacionais (NoSQL)')
    expect(pai(a, 'Bancos de Dados Espaciais')).toBe('Outros Modelos de Bancos de Dados (Bancos de Dados Especializados)')
    expect(pai(a, 'Organização de Arquivos e Métodos de Acesso')).toBe('TI - Banco de Dados')
    expect(pai(a, 'Sem Classificação')).toBe('TI - Banco de Dados')
    expect(a.raizes).toHaveLength(1)
  })

  it('a mesma árvore com recuo (Redes) continua lida pelo recuo', () => {
    const a = lerArvore(REDES)
    expect(a.avisos.some((x) => x.codigo === 'niveis-pelas-quantidades')).toBe(false)
    expect(pai(a, 'Máscara e Endereçamento IP')).toBe('Protocolo IP')
  })

  it('Redes sem recuo dá a mesma árvore', () => {
    const plano = REDES.split('\n').map((l) => l.trim().replace(/^\* \[(.*)\]\(.*\)$/, '$1')).join('\n')
    const a = lerArvore(plano)
    expect(pai(a, 'Máscara e Endereçamento IP')).toBe('Protocolo IP')
    expect(pai(a, 'DHCP')).toBe('Principais Protocolos de Redes')
    expect(pai(a, 'Active Directory e Administração de Usuários')).toBe('Windows (Redes)')
    expect(lerColagemDoAssistente(plano)!.total).toBe(196)
  })

  it('quando os ramos não fecham, cada assunto entra no ramo aberto que ainda tem espaço', () => {
    const t = ['Matéria', '10 (100.00%)', 'A', '6 (60.00%)', 'A1', '4 (40.00%)', 'B', '5 (50.00%)'].join('\n')
    const a = lerArvore(t)
    expect(pai(a, 'A1')).toBe('A')
    expect(pai(a, 'B')).toBe('Matéria')
    expect(a.avisos.find((x) => x.codigo === 'niveis-pelas-quantidades')!.texto).toMatch(/confira/)
  })

  it('lista solta sem raiz de 100% continua lista', () => {
    expect(lerColagemDoAssistente('Crase (35)\nPontuação (28)')).toBeNull()
    expect(lerArvore('Crase\n35 (40.00%)\nPontuação\n28 (30.00%)\nVírgula\n20 (20.00%)').temHierarquia).toBe(false)
  })
})
