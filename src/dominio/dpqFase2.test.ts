import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HOJE, plano } from './concursos.test.helpers'
import { definirRegrasDoConcurso, estadoDoConcurso } from './quadroConcurso'
import { incorporarProva } from './centralProvas'
import { pesosNaProva, prioridadesDasMaterias } from './dominioMateria'
import { linhasDoGiro } from './giro'
import { estruturaDaProva } from './notaSimulada'
import type { ProvaAnterior } from './provasAnteriores'

const AGORA = '2026-12-28T12:00:00.000Z'
const base = () => definirRegrasDoConcurso(plano(), 'TRT 4', { blocos: { 'Conhecimentos Gerais': { questoes: 10, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 20, peso: 2, minimo: null } } }, true, 't', AGORA)
const prova = (id: string, contagens: Record<number, number>): ProvaAnterior => ({ id, concurso: `P ${id}`, orgao: 'TRT 4', cargo: 'Analista Judiciário TI', banca: 'FCC', data: '2026-06-01', total: 30, anuladas: 0, fonte: 't', contagens, hash: `h-${id}` })

describe('DPQ seção 7: nova prova recalcula tudo e gera o relatório antes/depois', () => {
  it('prova completa nova muda as questões previstas, o relatório mostra antes e depois e o histórico guarda', () => {
    const e = base()
    // itens: Português 1-4, Matemática 5-6, Direito 7-9, TI 10-15 ; 10+20 questões, prova com 30 classificadas
    const r = incorporarProva(e, prova('a', { 1: 8, 5: 2, 7: 3, 10: 17 }), { hoje: HOJE, agora: AGORA })
    expect(r.erro).toBeUndefined()
    const linhas = r.impacto.linhas
    expect(linhas.some((l) => l.titulo.includes('questões previstas na prova'))).toBe(true)
    const antes = estruturaDaProva(estadoDoConcurso(e, 'TRT 4', HOJE), HOJE).materias
    const depois = estruturaDaProva(estadoDoConcurso(r.estado, 'TRT 4', HOJE), HOJE).materias
    expect(depois.get('port')!.questoes).not.toBe(antes.get('port')!.questoes)
    // repetir a mesma prova não duplica nem muda nada
    const de_novo = incorporarProva(r.estado, prova('a', { 1: 8, 5: 2, 7: 3, 10: 17 }), { hoje: HOJE, agora: AGORA })
    expect((de_novo.estado.provasAnteriores ?? []).length).toBe((r.estado.provasAnteriores ?? []).length)
  })
  it('sessões e registros já feitos não mudam', () => {
    const e = base()
    const r = incorporarProva(e, prova('a', { 1: 8, 5: 2, 7: 3, 10: 17 }), { hoje: HOJE, agora: AGORA })
    expect(r.estado.log).toEqual(e.log)
    expect(r.estado.sessoes).toEqual(e.sessoes)
  })
})

describe('DPQ seção 6 (critério 13): retorno em pontos por hora', () => {
  it('ganho = questões esperadas × (meta − domínio) × valor da questão, e pontos/h = ganho ÷ horas', () => {
    const e = estadoDoConcurso(base(), 'TRT 4', HOJE)
    const prio = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE)
    const peso = pesosNaProva(e, HOJE)
    for (const [id, p] of prio) {
      if (p.foraDaProva) continue
      const w = peso.get(id)!
      expect(p.ganho).toBeCloseTo(w.questoes * Math.max(0, e.parametros.metaAcerto - p.dominio.estimado) * w.valorQ, 9)
      expect(p.porHora).toBeCloseTo(p.horas > 0 ? p.ganho / p.horas : 0, 6)
    }
  })
  it('mais questões esperadas na matéria, com o mesmo domínio, rendem mais por hora (exceção documentada: o fator de critérios do usuário multiplica a ordem)', () => {
    const e = estadoDoConcurso(base(), 'TRT 4', HOJE)
    const prio = prioridadesDasMaterias(e, linhasDoGiro(e), HOJE)
    // (29/12) o total oficial do bloco sobe junto: sem isso o quadro deixaria de fechar e viraria conflito (sem ganho), não "mais questões"
    const blocos = { ...e.notaSimulada!.blocos }
    const nomeBloco = 'Conhecimentos Específicos'
    blocos[nomeBloco] = { ...blocos[nomeBloco], questoes: (blocos[nomeBloco]?.questoes ?? 0) + 5 }
    const mais = { ...e, notaSimulada: { ...e.notaSimulada!, blocos }, materias: e.materias.map((m) => (m.id === 'ti' ? { ...m, questoesProva: (m.questoesProva ?? 10) + 5 } : m)) }
    const depois = prioridadesDasMaterias(mais, linhasDoGiro(mais), HOJE)
    expect(depois.get('ti')!.ganho).toBeGreaterThan(prio.get('ti')!.ganho)
  })
})

describe('tema escuro e acessibilidade das tabelas novas', () => {
  const css = readFileSync('src/estilo.css', 'utf8')
  const bloco = css.slice(css.indexOf('/* Como foi calculado? (DPQ) */'))
  it('o CSS novo não fixa cor: usa variáveis do tema (claro e escuro)', () => {
    expect(bloco).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })
  it('as tabelas têm legenda, cabeçalhos com scope e região rolável focável', () => {
    const tsx = readFileSync('src/componentes/ComoFoiCalculado.tsx', 'utf8')
    expect(tsx).toMatch(/<caption/)
    expect(tsx).toMatch(/scope="col"/)
    expect(tsx).toMatch(/scope="row"/)
    expect(tsx).toMatch(/tabIndex=\{0\}/)
  })
})
