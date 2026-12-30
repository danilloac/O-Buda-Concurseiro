// Feedback do passo 4: resultado primeiro, avisos iguais numa linha, nome no lugar do código (dados sintéticos).
import { describe, expect, it } from 'vitest'
import { validarResposta, VERSAO_PLANO_FONTES, type AlvoDoPlanejamento } from '../planejarFontes'
import { resumirConferencia } from './feedbackColeta'

const alvo: AlvoDoPlanejamento = { concurso: 'Concurso Sintético', orgao: 'Tribunal Alfa', banca: 'Banca Beta', cargo: 'Analista', area: '', dataCorte: '2026-12-30' }
const filtro = (id: string, o: object = {}) => ({ id, serie: `Série ${id}`, universos: ['U3'], prioridade: 'essencial', anoInicio: 2025, anoFim: 2025, bancas: ['Banca Beta'], orgaosIncluir: [], orgaosExcluir: [], cargosAreas: [], escopo: 'completo', incluirAnuladas: true, semFiltroDesempenho: true, exportacoes: ['materia-assunto', 'concurso-provas'], sobreposicao: 'a-verificar', justificativa: 'x', status: 'proposto', ...o })
const resp = (filtros: object[], orgao = 'Tribunal Alfa') => JSON.stringify({ versao: VERSAO_PLANO_FONTES, alvo: { orgao, banca: 'Banca Beta' }, provas: [], filtros, lacunas: [], observacoes: [] })

describe('resumirConferencia', () => {
  it('abre com o resultado e agrupa avisos iguais numa linha, com o nome do filtro', () => {
    const r = validarResposta(resp([filtro('f01'), filtro('f02'), filtro('f03'), filtro('f04', { sobreposicao: 'sobreposta' })]), alvo)
    const s = resumirConferencia(r)
    expect(s.titulo).toBe('3 filtros prontos para coletar, 1 ficou de fora')
    expect(s.podeContinuar).toBe(true)
    const confira = s.grupos.find((g) => g.chave === 'confira')!
    expect(confira.itens).toHaveLength(1)
    expect(confira.itens[0].nomes.map((n) => n.nome)).toEqual(['Série f01', 'Série f02', 'Série f03'])
    expect(confira.itens[0].nomes[0].codigo).toBe('f01')
    expect(s.grupos.find((g) => g.chave === 'fora')!.itens[0].nomes[0].nome).toBe('Série f04')
  })
  it('órgão escrito por extenso vira sugestão de um clique, não alerta; separa "só para saber"', () => {
    const r = validarResposta(resp([filtro('f01', { sobreposicao: 'disjunta-declarada' })], 'Tribunal Alfa do Estado Gama'), alvo)
    const s = resumirConferencia(r)
    const saber = s.grupos.find((g) => g.chave === 'saber')!
    expect(saber.itens.some((i) => i.sugestao?.valor === 'Tribunal Alfa do Estado Gama')).toBe(true)
    expect(s.grupos.find((g) => g.chave === 'confira')).toBeUndefined()
  })
  it('órgão realmente diferente continua sendo aviso para conferir', () => {
    const s = resumirConferencia(validarResposta(resp([filtro('f01')], 'Outro Órgão'), alvo))
    expect(s.grupos.find((g) => g.chave === 'confira')!.itens.some((i) => /Outro Órgão/.test(i.motivo))).toBe(true)
  })
  it('JSON inválido: não continua e diz o que fazer; as regras de validação não mudaram', () => {
    const s = resumirConferencia(validarResposta('isso não é json', alvo))
    expect(s.podeContinuar).toBe(false)
    expect(s.erros[0]).toMatch(/JSON/)
    expect(validarResposta('isso não é json', alvo).ok).toBe(false)
  })
  it('sem jargão nas mensagens que a pessoa lê', () => {
    const r = validarResposta(resp([filtro('f01'), filtro('f02', { sobreposicao: 'disjunta-declarada' }), filtro('f03', { sobreposicao: 'sobreposta' })]), alvo)
    const texto = [...r.avisos, ...r.bloqueios].map((b) => b.motivo).join(' ')
    expect(texto).not.toMatch(/disjun|certifica|DPQ/i)
  })
})
