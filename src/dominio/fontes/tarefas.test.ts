import { describe, expect, it } from 'vitest'
import { estadoSemente } from '../../teste/semente/inicial'
import { VERSAO_PLANO_FONTES, opcoesPadrao, type AlvoDoPlanejamento } from '../planejarFontes'
import { fontesVazias } from './serie'
import { filtrarTarefas, tarefasDeColeta } from './tarefas'
import type { EstadoApp } from '../tipos'

const alvo: AlvoDoPlanejamento = { concurso: 'Concurso Sintético', orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', area: '', dataCorte: '2026-12-30' }
const prova = (id: string, o: object = {}) => ({ id, concurso: `Prova ${id}`, orgao: 'Órgão Alfa', banca: 'Banca Beta', cargo: 'Analista', dataAplicacao: '2024-05-10', universos: ['U1', 'U2'], prioridade: 'essencial', similaridade: 'alta', justificativa: 'j', status: 'verificada', urlFonte: 'https://exemplo.org/p', urlProva: null, urlGabarito: null, ...o })
const filtro = { id: 'f01', serie: 'Tendência', universos: ['U3'], prioridade: 'essencial', anoInicio: 2025, anoFim: 2025, bancas: ['Banca Beta'], orgaosIncluir: [], orgaosExcluir: [], cargosAreas: ['Analista'], escopo: 'completo', incluirAnuladas: true, semFiltroDesempenho: true, exportacoes: ['materia-assunto', 'concurso-provas'], sobreposicao: 'a-verificar', justificativa: 'j', status: 'proposto' }
const comPlano = (etapas: Record<string, string> = {}): EstadoApp => {
  const e = estadoSemente()
  const resposta = JSON.stringify({ versao: VERSAO_PLANO_FONTES, alvo: { orgao: 'Órgão Alfa', banca: 'Banca Beta' }, provas: [prova('p01'), prova('p02', { dataAplicacao: '2023-03-01' })], filtros: [filtro], lacunas: [], observacoes: [] })
  return { ...e, fontes: { ...fontesVazias(), coleta: { versao: VERSAO_PLANO_FONTES, salvoEm: '2026-12-30', alvo, opcoes: opcoesPadrao(), resposta, etapas: etapas as never } } }
}

describe('Tarefas de coleta (derivadas do plano guardado)', () => {
  it('sem plano guardado: não há tarefas (null), nada é inventado', () => {
    expect(tarefasDeColeta(estadoSemente(), '2026-12-30')).toBeNull()
  })
  it('cada prova e cada ano de filtro vira uma tarefa, a coletar por padrão', () => {
    const r = tarefasDeColeta(comPlano(), '2026-12-30')!
    expect(r.erro).toBeNull()
    expect(r.tarefas).toHaveLength(3)
    expect(r.faltam).toBe(3)
    expect(r.tarefas.every((t) => !t.derivada && !t.semConfirmacao)).toBe(true)
  })
  it('marcação manual como importada sem a fonte no inventário gera aviso e continua conferível', () => {
    const base = tarefasDeColeta(comPlano(), '2026-12-30')!
    const chave = base.tarefas[0].item.chave
    const r = tarefasDeColeta(comPlano({ [chave]: 'importado' }), '2026-12-30')!
    const t = r.tarefas.find((x) => x.item.chave === chave)!
    expect(t.etapa).toBe('importado')
    expect(t.semConfirmacao).toBe(true)
    expect(r.faltam).toBe(2)
  })
  it('filtros por universo e por andamento', () => {
    const r = tarefasDeColeta(comPlano({}), '2026-12-30')!
    expect(filtrarTarefas(r.tarefas, { universo: 'U3', etapa: '' })).toHaveLength(1)
    expect(filtrarTarefas(r.tarefas, { universo: '', etapa: 'descartado' })).toHaveLength(0)
    expect(filtrarTarefas(r.tarefas, { universo: 'U1', etapa: 'abertas' })).toHaveLength(2)
  })
  it('resposta guardada inválida: erro explicado, sem tarefas', () => {
    const e = comPlano()
    e.fontes!.coleta!.resposta = '{ nao e json'
    const r = tarefasDeColeta(e, '2026-12-30')!
    expect(r.erro).toBeTruthy()
    expect(r.tarefas).toHaveLength(0)
  })
  it('não altera o estado', () => {
    const e = comPlano()
    const antes = JSON.stringify(e)
    tarefasDeColeta(e, '2026-12-30')
    expect(JSON.stringify(e)).toBe(antes)
  })
})
