import { describe, expect, it } from 'vitest'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { acharTag, adicionarTag, editarTag, marcarCausa, resumoDasCausas, resumoDosCadernosPorTag, tagsDe, removerTag } from './causasErros'
import { aplicarLeituraTec } from './tec'
import { atividadesDaCausa } from './recuperacao'
import { zerarQuestoes } from './zerar'
import type { EstadoApp } from './tipos'

function base() {
  const e0 = estadoInicial()
  const m = e0.materias[0]
  const e: EstadoApp = {
    ...e0,
    log: [{ id: 'l1', data: '2026-12-20', materiaId: m.id, topico: 'Alfa', resolvidas: 20, acertos: 10, obs: '' }],
    causasErros: undefined,
    causasCaderno: undefined,
    tagsErro: undefined,
    importacoes: [],
  }
  return { e, m }
}
const leitura = (m: string, lote = 'a', linhas: [string, string, number, number, number][] = [[m, 'Alfa', 6, 2, 1]], tag = 'Teoria') => ({
  lote,
  leitura: '2026-12-28',
  causas: [{ tag, linhas }],
})

describe('cadernos de erros por tag', () => {
  it('as 5 tags do Danillo são as principais e as causas antigas continuam existindo', () => {
    const t = tagsDe(base().e)
    expect(t.filter((x) => x.principal).map((x) => x.nome)).toEqual(['Teoria', 'Esqueci', 'Interpretação', 'Desatenção', 'Decoreba'])
    for (const id of ['confusao', 'calculo', 'pratica', 'chute', 'tempo']) expect(t.some((x) => x.id === id)).toBe(true)
  })

  it('ler o caderno da tag grava a causa e NÃO soma questões nem muda o acerto', () => {
    const { e, m } = base()
    const r = aplicarLeituraTec(e, leitura(m.nome))
    expect(r.resumo.ok).toBe(true)
    expect(r.estado.log).toEqual(e.log)
    expect(r.estado.tecBase).toEqual(e.tecBase)
    const c = resumoDasCausas(r.estado)
    expect(c.porCausa[0]).toMatchObject({ causa: 'teoria', qtd: 6, doCaderno: 6 })
    expect(r.resumo.causasTags).toEqual([{ tag: 'Teoria', topicos: 1, erros: 6 }])
  })

  it('ler duas vezes (mesmo lote ou lote novo) não duplica', () => {
    const { e, m } = base()
    const a = aplicarLeituraTec(e, leitura(m.nome)).estado
    const mesmo = aplicarLeituraTec(a, leitura(m.nome))
    expect(mesmo.resumo.repetido).toBe(true)
    const novoLote = aplicarLeituraTec(a, leitura(m.nome, 'b')).estado
    expect(novoLote.causasCaderno).toEqual(a.causasCaderno)
    expect(resumoDasCausas(novoLote).marcados).toBe(6)
  })

  it('refazer e acertar não vira erro novo: o caderno só mostra mais refeitas acertadas', () => {
    const { e, m } = base()
    const a = aplicarLeituraTec(e, leitura(m.nome)).estado
    const b = aplicarLeituraTec(a, leitura(m.nome, 'b', [[m.nome, 'Alfa', 6, 5, 1]])).estado
    expect(resumoDasCausas(b).marcados).toBe(6)
    expect(b.log).toEqual(e.log)
    expect(resumoDosCadernosPorTag(b).find((r) => r.tag.id === 'teoria')).toMatchObject({ erros: 6, refeitasAcertos: 5 })
  })

  it('o caderno vale no lugar da marcação à mão da mesma tag e tópico (não conta em dobro)', () => {
    const { e, m } = base()
    const manual = marcarCausa(e, { data: '2026-12-21', materiaId: m.id, topico: 'Alfa', causa: 'teoria', qtd: 3 })
    const outra = marcarCausa(manual, { data: '2026-12-21', materiaId: m.id, topico: 'Alfa', causa: 'esquecimento', qtd: 2 })
    const r = aplicarLeituraTec(outra, leitura(m.nome)).estado
    const c = resumoDasCausas(r)
    expect(c.porCausa.find((x) => x.causa === 'teoria')?.qtd).toBe(6)
    expect(c.porCausa.find((x) => x.causa === 'esquecimento')?.qtd).toBe(2)
  })

  it('tag nova nasce no diagnóstico e uma leitura com nome desconhecido cria a tag', () => {
    const { e, m } = base()
    const r = aplicarLeituraTec(e, leitura(m.nome, 'a', [[m.nome, 'Alfa', 2, 0, 0]], 'Pegadinha da banca'))
    expect(r.resumo.tagsNovas).toEqual(['Pegadinha da banca'])
    const t = acharTag(tagsDe(r.estado), 'pegadinha da banca')!
    expect(t.intervencao).toBe('diagnostico')
    const diag = atividadesDaCausa(r.estado, t.id)
    expect(diag[0].titulo).toBe('Diagnóstico')
    // escolhendo a intervenção, ela passa a ser usada
    const com = editarTag(r.estado, t.id, { intervencao: 'teoria' })
    expect(atividadesDaCausa(com, t.id)[0].titulo).toBe('Teoria direcionada')
  })

  it('Decoreba usa a revisão espaçada por padrão e tag de uso não pode ser removida', () => {
    const { e, m } = base()
    expect(atividadesDaCausa(e, 'decoreba')[0].titulo).toBe('Revisão espaçada')
    const a = adicionarTag(e, 'Nova').estado
    const id = acharTag(tagsDe(a), 'Nova')!.id
    expect(removerTag(a, id).tagsErro?.some((t) => t.id === id)).toBe(false)
    const usada = aplicarLeituraTec(a, leitura(m.nome, 'a', [[m.nome, 'Alfa', 2, 0, 0]], 'Nova')).estado
    expect(removerTag(usada, id).tagsErro?.some((t) => t.id === id)).toBe(true)
  })

  it('o link da tag pode ficar vazio e fica guardado depois de editar', () => {
    const { e } = base()
    expect(tagsDe(e).every((t) => !t.link)).toBe(true)
    const a = editarTag(e, 'teoria', { link: ' https://www.tecconcursos.com.br/questoes/cadernos/123 ' })
    expect(tagsDe(a).find((t) => t.id === 'teoria')?.link).toBe('https://www.tecconcursos.com.br/questoes/cadernos/123')
  })

  it('zerar questões também zera a causa lida dos cadernos', () => {
    const { e, m } = base()
    const a = aplicarLeituraTec(e, leitura(m.nome)).estado
    expect(zerarQuestoes(a, { tecBase: false }).causasCaderno).toBeUndefined()
  })
})
