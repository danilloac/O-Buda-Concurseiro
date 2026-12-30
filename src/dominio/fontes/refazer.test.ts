// "Refazer as fontes": só as fontes do plano ativo saem; provas ficam por padrão; desfazer devolve tudo (dados sintéticos).
import { describe, expect, it } from 'vitest'
import { estadoSemente } from '../../teste/semente/inicial'
import { desfazerRefacaoDeFontes, refacaoDesfazivel, refazerFontes, resumoDeRefazerFontes } from './refazer'
import { registrarLote } from './pareamento'
import { fontesVazias, novaSerie } from './serie'
import { VERSAO_PLANO_FONTES, opcoesPadrao } from '../planejarFontes'
import type { EstadoApp } from '../tipos'

const HOJE = '2026-12-30'
const arv = '* [Matéria Um](https://x.org/q)\n20 (100.00%)\n   * [Assunto A](https://x.org/q)\n20 (100.00%)'
const comFontes = (): EstadoApp => {
  const e = estadoSemente()
  const serie = novaSerie('Tendência', { bancas: ['FCC'], orgaos: [], cargos: [], area: '', escopo: 'conteudo-completo', amostragem: 'desconhecida', anuladas: 'incluidas', outros: '' }, HOJE, 's1')
  const f = registrarLote({ ...fontesVazias(), series: [serie] }, { serieId: 's1', periodoInicio: '2025-01-01', periodoFim: '2025-12-31', hoje: HOJE, capturadoEm: HOJE, textoAssuntos: arv, confirmouMesmoCaderno: false }).fontes
  return {
    ...e,
    fontes: {
      ...f, alvoManual: { orgao: 'TJPB', cargo: 'Analista' }, esforco: 'pareado',
      coleta: { versao: VERSAO_PLANO_FONTES, salvoEm: HOJE, alvo: { concurso: 'X', orgao: 'TJPB', banca: 'FCC', cargo: '', area: '', dataCorte: HOJE }, opcoes: opcoesPadrao(), resposta: '{}', etapas: {} },
    },
  }
}

describe('refazer as fontes', () => {
  it('resume o que sai; sem nada guardado, não há o que refazer', () => {
    const r = resumoDeRefazerFontes(comFontes())
    expect(r.series).toBe(1)
    expect(r.instantaneos).toBe(1)
    expect(r.roteiro).toBe(true)
    expect(r.vazio).toBe(false)
    expect(r.emUsoNoCalculo).toBe(false)
    expect(resumoDeRefazerFontes(estadoSemente()).vazio).toBe(true)
  })
  it('zera séries, árvores e roteiro, mantém alvo e ajustes, provas e registros de estudo', () => {
    const e = comFontes()
    const { estado } = refazerFontes(e, { retirarProvas: false }, HOJE)
    expect(estado.fontes?.series).toEqual([])
    expect(estado.fontes?.instantaneos).toEqual([])
    expect(estado.fontes?.lotes ?? []).toEqual([])
    expect(estado.fontes?.coleta).toBeUndefined()
    expect(estado.fontes?.alvoManual).toEqual({ orgao: 'TJPB', cargo: 'Analista' })
    expect(estado.fontes?.esforco).toBe('pareado')
    expect(estado.provasAnteriores).toBe(e.provasAnteriores)
    expect(estado.log).toBe(e.log)
    expect(refacaoDesfazivel(estado, HOJE)).not.toBeNull()
  })
  it('sem árvore em uso no cálculo, a previsão não muda', () => {
    const e = comFontes()
    expect(refazerFontes(e, { retirarProvas: false }, HOJE).impacto.semMudanca).toBe(true)
  })
  it('desfazer devolve as fontes exatamente como estavam', () => {
    const e = comFontes()
    const { estado } = refazerFontes(e, { retirarProvas: false }, HOJE)
    const volta = desfazerRefacaoDeFontes(estado, HOJE).estado
    expect(volta.fontes).toEqual(e.fontes)
    expect(refacaoDesfazivel(volta, HOJE)).toBeNull()
  })
  it('a foto vale 7 dias', () => {
    const { estado } = refazerFontes(comFontes(), { retirarProvas: false }, HOJE)
    expect(refacaoDesfazivel(estado, '2027-01-06')).not.toBeNull()
    expect(refacaoDesfazivel(estado, '2027-01-07')).toBeNull()
  })
})
