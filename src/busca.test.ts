import { describe, expect, it } from 'vitest'
import { buscar, normalizar } from './busca'
import { plano } from './dominio/concursos.test.helpers'
import type { EstadoApp } from './dominio/tipos'

const base = (): EstadoApp => {
  const e = plano()
  return {
    ...e,
    log: [
      ...e.log,
      { id: 'x1', data: '2026-12-21', materiaId: 'ti', topico: 'Redes sem fio', resolvidas: 10, acertos: 7, obs: '' },
      { id: 'x2', data: '2026-12-22', materiaId: 'ti', topico: 'Redes sem fio', resolvidas: 10, acertos: 9, obs: '' },
    ],
    errosTec: { leitura: '2026-12-20', materias: [], topicos: [{ materiaId: 'port', topico: 'Concordância verbal', noCaderno: 4, refeitasAcertos: 0, refeitasErros: 0, recorrentes: 1, incidencia: 'Alta' }] },
    revisao: [{ id: 'r1', materia: 'Direito', topico: 'Controle de constitucionalidade', observacao: 'revisar súmulas', incidencia: 'Alta', acumulado: 0.5, status: 'Parcialmente compreendido', recorrente: false }],
    agendadas: [{ id: 'a1', materiaId: 'mat', topico: 'Porcentagem composta', estudadoEm: '2026-12-20', data: '2026-12-30', intervalo: 10, status: 'pendente' }],
  }
}

describe('busca global', () => {
  it('ignora acento, caixa e termos curtos demais', () => {
    expect(normalizar('  Concordância  VERBAL ')).toBe('concordancia verbal')
    expect(buscar('a', [base()])).toEqual([])
    expect(buscar('', [base()])).toEqual([])
    expect(buscar('concordancia', [base()]).length).toBeGreaterThan(0)
  })
  it('acha em cada tipo e aponta a tela certa', () => {
    const e = base()
    const por = (termo: string, tipo: string) => buscar(termo, [e]).filter((r) => r.tipo === tipo)
    expect(por('matematica', 'materia')[0].rota).toBe('/materias')
    expect(por('governanca', 'assunto')[0].rota).toBe('/edital')
    expect(por('redes sem', 'questao')[0].detalhe).toContain('20 questões')
    expect(por('redes sem', 'questao')[0].detalhe).toContain('80% de acerto')
    expect(por('concordancia verbal', 'erro')[0].rota).toBe('/erros')
    expect(por('constitucionalidade', 'revisao')[0].rota).toBe('/revisao')
    expect(por('porcentagem composta', 'revisao')[0].rota).toBe('/revisao?aba=agendadas')
    expect(por('trt 4', 'concurso').length).toBeGreaterThan(0)
    expect(por('painel', 'tela')[0].rota).toBe('/painel')
    expect(por('importar', 'tela').some((r) => r.rota === '/importar')).toBe(true)
  })
  it('acha o assunto pelo texto da observação da revisão, mas depois dos que têm o termo no título', () => {
    const r = buscar('sumulas', [base()]).filter((x) => x.tipo === 'revisao')
    expect(r).toHaveLength(1)
    expect(r[0].nota).toBe(4)
  })
  it('todas as palavras precisam aparecer e o que começa pelo termo vem primeiro', () => {
    const e = base()
    expect(buscar('sintaxe ortografia', [e]).filter((r) => r.tipo === 'assunto')).toEqual([])
    const r = buscar('redes', [e]).filter((x) => x.tipo === 'assunto')
    expect(r[0].titulo).toBe('Redes')
  })
  it('limita cada grupo e acha provas anteriores e outros planos', () => {
    const e = { ...base(), provasAnteriores: [{ id: 'p1', concurso: 'TRT 8', orgao: 'TRT', cargo: 'Analista', banca: 'Cebraspe', data: '2022', total: 60, anuladas: 0, contagens: {} } as never] }
    const outro = { ...plano(), parametros: { ...plano().parametros, concurso: 'TJ Sul' } }
    expect(buscar('cebraspe', [e]).some((r) => r.tipo === 'prova' && r.rota === '/central?aba=provas')).toBe(true)
    expect(buscar('tj sul', [e, outro]).some((r) => r.tipo === 'concurso' && r.detalhe === 'Outro plano')).toBe(true)
    expect(buscar('a', [e, outro])).toEqual([])
    expect(buscar('de', [e], 2).filter((r) => r.tipo === 'assunto').length).toBeLessThanOrEqual(2)
  })
  it('não lê nem muda nada fora do estado dado', () => {
    const e = base()
    const antes = JSON.stringify(e)
    buscar('redes', [e])
    expect(JSON.stringify(e)).toBe(antes)
  })
})
