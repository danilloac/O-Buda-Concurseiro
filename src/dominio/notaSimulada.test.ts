import { describe, expect, it } from 'vitest'
import { materiaNova } from './config'
import { alterarRegras, blocoDaMateria, calcularNota, notasPorGiro, ondeRendeMais } from './notaSimulada'
import type { EstadoApp, LogQuestao, Materia } from './tipos'
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'

const mat = (id: string, pesoBloco: number, questoesProva: number | null, itens = 1): Materia => ({ ...materiaNova(id, id, true, itens), pesoBloco, questoesProva })
const log = (materiaId: string, resolvidas: number, acertos: number, data = '2026-12-01'): LogQuestao => ({ id: `${materiaId}-${data}`, data, materiaId, topico: '', resolvidas, acertos, obs: '' })

function estado(materias: Materia[], linhas: LogQuestao[], extra: Partial<EstadoApp> = {}) {
  return { materias, log: linhas, editalItens: [], historicoBase: undefined, notaSimulada: undefined, ...extra } as Pick<
    EstadoApp,
    'materias' | 'editalItens' | 'log' | 'historicoBase' | 'notaSimulada'
  >
}

describe('nota simulada', () => {
  it('reproduz a aba Simulado da planilha (TRT 8: 20 CG peso 1 + 40 CE peso 2, corte PcD 4,80)', () => {
    // Bases (questões/prova ou itens) e acertos da planilha em 04/12/2026.
    const cg: [string, number, number | null][] = [
      ['pcd', 2, 0.6],
      ['dh', 5, 0],
      ['leg', 9, null],
      ['port', 12, 0.72],
      ['rlm', 5, 0.9],
      ['sust', 2, null],
    ]
    const ce: [string, number, number | null][] = [
      ['bd', 3, 0.72],
      ['cd', 2, 0.64],
      ['dev', 9, 0.65],
      ['adm', 6, 0.67],
      ['const', 2, 0.56],
      ['eng', 6, 0.77],
      ['gov', 3, 0.72],
      ['ing', 1, 0.59],
      ['pdpj', 13, null],
      ['redes', 6, 0.63],
      ['seg', 5, 0.68],
      ['so', 3, 0.51],
    ]
    // A planilha reescala as bases proporcionalmente ao total do bloco. O app não faz mais isso em silêncio (auditoria de 29/12, achado A):
    // o quadro precisa fechar com o total oficial. Aqui as bases já entram reescaladas (fracionárias), que é o mesmo cálculo da planilha.
    const esc = (lista: [string, number, number | null][], total: number) => {
      const soma = lista.reduce((s, [, q]) => s + q, 0)
      return lista.map(([id, q]) => [id, (q / soma) * total] as const)
    }
    const materias = [...esc(cg, 20).map(([id, q]) => mat(id, 1, q)), ...esc(ce, 40).map(([id, q]) => mat(id, 2, q))]
    const linhas = [...cg, ...ce].filter(([, , p]) => p !== null).map(([id, , p]) => log(id, 100, Math.round(p! * 100)))
    const e = estado(materias, linhas, {
      notaSimulada: {
        formula: 'blocos',
        anulaErrada: false,
        notaMinima: 6,
        cota: { nome: 'PcD', nota: 4.8 },
        blocos: { 'Conhecimentos Gerais': { questoes: 20, peso: null, minimo: null }, 'Conhecimentos Específicos': { questoes: 40, peso: null, minimo: null } },
        acertoDe: 'tudo',
      },
    })
    const r = calcularNota(e, '2026-12-04')
    const [g, s] = r.blocos
    expect(g.nome).toBe('Conhecimentos Gerais')
    expect(g.questoes).toBe(20)
    expect(s.questoes).toBe(40)
    expect(g.cobertas).toBeCloseTo(13.71, 1) // "14 de 20 (69%)"
    expect(s.cobertas).toBeCloseTo(31.19, 1) // "31 de 40 (78%)"
    expect(g.nota!).toBeCloseTo(5.98, 1)
    expect(s.nota!).toBeCloseTo(6.62, 1)
    expect(r.nota!).toBeCloseTo(6.41, 1)
    expect(r.corte).toBe(4.8)
    expect(r.situacao).toBe('habilitado')
    expect(r.semDados.map((m) => m.id).sort()).toEqual(['leg', 'pdpj', 'sust'])
  })

  it('bases que não fecham com o total do bloco viram conflito e a nota fica indisponível (nada de reescalar em silêncio)', () => {
    const materias = [mat('a', 1, 12), mat('b', 1, 23), mat('c', 2, 40)]
    const e = estado(materias, [log('a', 100, 70), log('b', 100, 70), log('c', 100, 70)], {
      notaSimulada: { formula: 'blocos', anulaErrada: false, notaMinima: 6, cota: null, blocos: { 'Conhecimentos Gerais': { questoes: 20, peso: null, minimo: null } }, acertoDe: 'tudo' },
    })
    const r = calcularNota(e, '2026-12-04')
    expect(r.nota).toBeNull()
    expect(r.situacao).toBe('sem-dados')
    expect(r.conflitos).toHaveLength(1)
    expect(r.conflitos[0]).toContain('35')
    expect(r.conflitos[0]).toContain('20')
  })

  it('aplica o mínimo por bloco, o corte e mostra quanto falta', () => {
    const e = estado([mat('a', 1, 10), mat('b', 2, 10)], [log('a', 10, 3), log('b', 10, 9)])
    let r = calcularNota(e, '2026-12-04')
    // (3×1 + 9×2) / 3 = 7
    expect(r.nota).toBeCloseTo(7)
    expect(r.situacao).toBe('habilitado')
    const comMinimo = { ...e, notaSimulada: alterarRegras({ ...estadoInicial(), ...e } as EstadoApp, { blocos: { 'Conhecimentos Gerais': { questoes: null, peso: null, minimo: 4 } } }).notaSimulada }
    r = calcularNota(comMinimo, '2026-12-04')
    expect(r.situacao).toBe('eliminado-bloco')
    r = calcularNota({ ...e, notaSimulada: { ...comMinimo.notaSimulada!, blocos: {}, notaMinima: 7.5 } }, '2026-12-04')
    expect(r.situacao).toBe('abaixo')
    expect(r.falta).toBeCloseTo(0.5)
  })

  it('soma de pontos, errada anula certa e o "e se"', () => {
    const e = estado([mat('a', 1, 10), mat('b', 2, 10)], [log('a', 10, 5), log('b', 10, 8)])
    const pontos = calcularNota({ ...e, notaSimulada: { formula: 'pontos', anulaErrada: false, notaMinima: null, cota: null, blocos: {}, acertoDe: 'tudo' } }, '2026-12-04')
    // (5×1 + 8×2) / (10 + 20) × 10 = 7
    expect(pontos.nota).toBeCloseTo(7)
    expect(pontos.pontos).toBeCloseTo(21)
    expect(pontos.pontosMax).toBe(30)
    const anula = calcularNota({ ...e, notaSimulada: { formula: 'pontos', anulaErrada: true, notaMinima: null, cota: null, blocos: {}, acertoDe: 'tudo' } }, '2026-12-04')
    // a: 10 × (2×0,5 − 1) = 0; b: 10 × 0,6 = 6 → 12 / 30
    expect(anula.nota).toBeCloseTo(4)
    const eSe = calcularNota(e, '2026-12-04', { a: 1 })
    expect(eSe.blocos[0].nota).toBeCloseTo(10)
    expect(eSe.blocos[0].linhas[0].simulado).toBe(true)
  })

  it('padrão: só as questões do ciclo atual; matéria sem questões fica de fora e reparte pelo total do bloco', () => {
    const e = estado([mat('a', 2, null, 3), mat('b', 2, null, 1)], [log('a', 10, 2, '2026-11-20'), log('a', 10, 8, '2026-12-01')], {
      notaSimulada: { blocos: { 'Conhecimentos Específicos': { questoes: 40, peso: null, minimo: null } }, formula: 'blocos', anulaErrada: false, notaMinima: 6, cota: null, acertoDe: 'giro' },
      giro: { numero: 2, inicio: '2026-11-28', ordem: [], marcacoes: {}, errosMin: 0 },
    } as Partial<EstadoApp>)
    const r = calcularNota(e, '2026-12-04')
    expect(r.blocos[0].linhas.map((l) => l.questoes)).toEqual([20, 20]) // divisão igual provisória (motor DPQ), nunca pelos itens (3 x 1)
    expect(r.blocos[0].linhas[0].pct).toBeCloseTo(0.8)
    expect(r.nota).toBeCloseTo(8)
    expect(r.notaPior).toBeCloseTo(4) // 16 de 40
    expect(ondeRendeMais(r)[0].materia.id).toBe('a')
  })

  it('bloco vem do edital importado e a redação fica fora da objetiva', () => {
    const e = estadoInicial()
    const port = e.materias.find((m) => m.id === 'portugues')!
    expect(blocoDaMateria(e, port)).toBe('Conhecimentos Gerais')
    const r = calcularNota(alterarRegras(e, { acertoDe: 'tudo' }), '2026-12-04')
    expect(r.blocos.flatMap((b) => b.linhas).some((l) => /reda/i.test(l.materia.nome))).toBe(false)
    expect(r.nota).not.toBeNull()
  })

  it('histórico: uma nota por ciclo, só com as questões de cada um', () => {
    const base = estado([mat('a', 1, 10), mat('b', 2, 10)], [log('a', 10, 5, '2026-11-02'), log('b', 10, 9, '2026-11-03'), log('a', 10, 8, '2026-11-10'), log('b', 10, 7, '2026-11-11')])
    const e = {
      ...base,
      historico: [{ numero: 1, inicio: '', fechamento: '2026-11-08', totalMaterias: 2 }],
      giro: { numero: 2, inicio: '2026-11-08', ordem: [], marcacoes: {}, errosMin: 0 },
    }
    const h = notasPorGiro(e, '2026-11-12')
    expect(h.map((g) => g.numero)).toEqual([1, 2])
    expect(h[0].res.nota).toBeCloseTo((5 + 9 * 2) / 3) // 7,67
    expect(h[1].res.nota).toBeCloseTo((8 + 7 * 2) / 3) // 7,33
    expect(h[1].emAndamento).toBe(true)
    expect(h[0].resolvidas).toBe(20)
    // A nota da tela, no padrão, é a do giro atual.
    expect(calcularNota(e, '2026-11-12').nota).toBeCloseTo(h[1].res.nota!)
  })
})
