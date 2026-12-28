import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { AREAS, ROTAS, areaDaRota, submenuDaArea } from './navegacao'

// Rotas que existiam antes do redesign (inventário da etapa 1, tabela 1). Nenhuma pode sumir.
const ROTAS_ANTIGAS = [
  '/', '/atencao', '/giro', '/materias', '/registrar', '/revisao', '/erros', '/recuperacao', '/painel', '/saude', '/evolucao', '/raio-x',
  '/simulados', '/nota-simulada', '/historico', '/central', '/edital', '/pontos-da-prova', '/matriz-assuntos', '/importar', '/concursos',
  '/planos', '/equivalencias', '/tec-planilha', '/configuracao', '/conta',
]

describe('navegação em cinco áreas', () => {
  it('tem as cinco áreas, na ordem do prompt', () => {
    expect(AREAS.map((a) => a.nome)).toEqual(['Hoje', 'Estudar', 'Desempenho', 'Estratégia', 'Configurações'])
    expect(AREAS.find((a) => a.id === 'configuracoes')?.curto).toBe('Ajustes')
  })
  it('toda rota antiga continua mapeada, uma vez só', () => {
    for (const r of ROTAS_ANTIGAS) expect(ROTAS, r).toContain(r)
    expect(new Set(ROTAS).size).toBe(ROTAS.length)
  })
  it('o inventário da etapa 1 diz em que área cada rota cai', () => {
    const esperado: Record<string, string> = {
      '/': 'hoje', '/atencao': 'hoje', '/giro': 'estudar', '/materias': 'estudar', '/registrar': 'estudar', '/revisao': 'estudar',
      '/erros': 'estudar', '/recuperacao': 'estudar', '/painel': 'desempenho', '/saude': 'desempenho', '/evolucao': 'desempenho',
      '/raio-x': 'desempenho', '/simulados': 'desempenho', '/nota-simulada': 'desempenho', '/historico': 'desempenho',
      '/central': 'estrategia', '/edital': 'estrategia', '/pontos-da-prova': 'estrategia', '/matriz-assuntos': 'estrategia',
      '/importar': 'estrategia', '/concursos': 'configuracoes', '/planos': 'configuracoes', '/equivalencias': 'configuracoes',
      '/tec-planilha': 'configuracoes', '/configuracao': 'configuracoes', '/conta': 'configuracoes',
    }
    for (const [rota, area] of Object.entries(esperado)) expect(areaDaRota(rota).id, rota).toBe(area)
  })
  it('a entrada de cada área é uma rota da própria área', () => {
    for (const a of AREAS) expect(a.itens.map((i) => i.rota)).toContain(a.entrada)
  })
  it('rota desconhecida cai em Hoje e a barra no fim da rota não atrapalha', () => {
    expect(areaDaRota('/nao-existe').id).toBe('hoje')
    expect(areaDaRota('/painel/').id).toBe('desempenho')
  })
  it('Hoje não tem submenu; as demais áreas têm', () => {
    expect(submenuDaArea(AREAS[0])).toEqual([])
    for (const a of AREAS.slice(1)) expect(submenuDaArea(a).length).toBeGreaterThan(1)
  })
  it('toda rota do menu tem o elemento da tela no App', () => {
    const app = readFileSync('src/App.tsx', 'utf8')
    for (const r of ROTAS) expect(app, r).toContain(`'${r}':`)
    expect(app).toContain('ROTAS.map')
    expect(app).toContain('path="*"')
  })
})
