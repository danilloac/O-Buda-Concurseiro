import { describe, expect, it } from 'vitest'
import { migrar } from './migracao'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { linhasDoGiro, resumoDoGiro } from '../dominio/giro'

/** Um estado salvo pela v7 (metas em questões, giro em blocos). */
function estadoV7(numeroGiro = 6) {
  const atual = estadoInicial()
  return {
    ...atual,
    versao: 7,
    parametros: { concurso: 'Meu concurso', horasPorDia: 2, diasPorSemana: 6, nivel: 'Avançado', minPorRevisao: 30, ritmoRevisaoHoras: 1.5, minPorInedita: 6, minPorErro: 1.5, metaAcerto: 0.75, errosPorDia: 10, tamanhoBloco: 3, espacamentoRevisao: 5 },
    materias: [
      { id: 'portugues', nome: 'Português', entraNoGiro: true, nivel: 'Dificuldade', minimo: 9, ideal: 15, maximo: 21, caudaNoIdeal: 0, extraVaiPara: 'Caderno único' },
      { id: 'dir-adm', nome: 'Direito Administrativo', entraNoGiro: false, nivel: 'Lei seca', minimo: 0, ideal: 0, maximo: 0, caudaNoIdeal: 0, extraVaiPara: 'Raiz' },
      { id: 'arquivologia', nome: 'Arquivologia', entraNoGiro: true, nivel: 'Facilidade', minimo: 6, ideal: 9, maximo: 12, caudaNoIdeal: 0, extraVaiPara: 'Raiz' },
    ],
    giro: { numero: numeroGiro, inicio: '2026-11-21', ordem: ['arquivologia', 'portugues'], marcacoes: { portugues: { blocos: [true, true], erros: true, revisao: false } } },
    historico: atual.historico.filter((g) => g.numero < 6),
    lembretes: [
      { id: 'redacao', nome: 'Redação', nota: 'Semanal', feito: false },
      { id: 'dir-adm', nome: 'Direito Administrativo', nota: 'Áudio 02', feito: false },
      { id: 'simulado', nome: 'Simulado', nota: '', feito: true },
    ],
  }
}

describe('migração v7 → v8 (metas em minutos)', () => {
  it('mantém o que o usuário escolheu e completa só com padrões genéricos', () => {
    const e = migrar(estadoV7())
    expect(e.versao).toBe(10)
    expect(e.parametros).toMatchObject({ concurso: 'Meu concurso', nivel: 'Avançado', minPorInedita: 6, metaAcerto: 0.75, horasSemana: [3, 3, 3, 3, 3, 0, 0] })
    expect(e.materias.find((m) => m.id === 'dir-adm')).toMatchObject({ entraNoGiro: false, pesoBloco: 2, temCauda: true })
    expect(e.materias.find((m) => m.id === 'arquivologia')).toMatchObject({ entraNoGiro: true, temCauda: true, pesoBloco: 2 })
    // Nenhuma matéria da planilha do autor é acrescentada.
    expect(e.materias.map((m) => m.id).sort()).toEqual(['arquivologia', 'dir-adm', 'portugues'])
    expect(e.giro.ordem).toEqual(['arquivologia', 'portugues'])
  })

  it('conserva o número do ciclo e os lembretes do próprio estado, sem acrescentar os da planilha', () => {
    const e = migrar(estadoV7())
    expect(e.giro).toMatchObject({ numero: 6, errosMin: 0 })
    expect(e.lembretes.map((l) => l.id)).toEqual(['redacao', 'dir-adm', 'simulado'])
    expect(linhasDoGiro(e).every((l) => Number.isFinite(l.metas.ideal))).toBe(true)
    expect(resumoDoGiro(e).minutos).toBeGreaterThanOrEqual(0)
  })

  it('ciclo já fechado no app recomeça os minutos sem perder o número', () => {
    const e = migrar(estadoV7(9))
    expect(e.giro).toMatchObject({ numero: 9, inicio: '2026-11-21', marcacoes: {}, errosMin: 0 })
  })

  it('migrar duas vezes dá o mesmo resultado (idempotente)', () => {
    const a = migrar(estadoV7())
    expect(migrar(JSON.parse(JSON.stringify(a)))).toEqual(a)
  })
})

describe('migração v9 → v10 (raiz e ramos em todas)', () => {
  it('abre raiz e ramos em todas as matérias; depois disso a escolha fica', () => {
    const e9 = { ...estadoInicial(), versao: 9 }
    e9.materias = e9.materias.map((m) => ({ ...m, temCauda: m.id !== 'portugues' }))
    const e = migrar(e9)
    expect(e.versao).toBe(10)
    expect(e.materias.every((m) => m.temCauda)).toBe(true)
    const unico = { ...e, materias: e.materias.map((m) => (m.id === 'portugues' ? { ...m, temCauda: false } : m)) }
    expect(migrar(unico).materias.find((m) => m.id === 'portugues')!.temCauda).toBe(false)
  })
})
