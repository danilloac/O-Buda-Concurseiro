// Evidência da matriz de aceitação (itens que não tinham teste próprio). Dados sintéticos.
import { describe, expect, it } from 'vitest'
import { validarResposta, VERSAO_PLANO_FONTES, type AlvoDoPlanejamento } from '../planejarFontes'

const alvo: AlvoDoPlanejamento = { concurso: 'Concurso Sintético 2027', orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', area: 'Sistemas', dataCorte: '2026-12-30' }
const prova = (o: object = {}) => ({ id: 'p01', concurso: 'Prova A', orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', dataAplicacao: '2024-05-10', universos: ['U1', 'U2'], prioridade: 'essencial', similaridade: 'alta', justificativa: 'j', status: 'verificada', urlFonte: 'https://exemplo.org/p', urlProva: null, urlGabarito: null, ...o })
const resp = (provas: object[]) => JSON.stringify({ versao: VERSAO_PLANO_FONTES, alvo: { orgao: 'Órgão Alfa', banca: 'Banca Beta' }, provas, filtros: [], lacunas: [], observacoes: [] })

describe('PLN-05: data de aplicação desconhecida não é inventada', () => {
  it('null fica null; só o ano não ganha dia nem mês; data impossível não é aceita como completa', () => {
    const r = validarResposta(resp([prova({ id: 'a', dataAplicacao: null }), prova({ id: 'b', dataAplicacao: '2023' }), prova({ id: 'c', dataAplicacao: '2023-13-45' })]), alvo)
    const por = new Map((r.plano?.provas ?? []).map((p) => [p.id, p.dataAplicacao]))
    expect(por.get('a') ?? null).toBeNull()
    expect(por.get('b')).toBe('2023')
    expect(por.has('c') ? por.get('c') : null).not.toBe('2023-13-45')
  })
})
