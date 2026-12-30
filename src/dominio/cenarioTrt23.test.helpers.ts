// Cenário fictício que reproduz o relato (TRT 23, FCC, Analista Judiciário TI): sem total de bloco no edital, uma prova
// de outra área (Área Judiciária) ligada só em parte, a mesma prova guardada em dois planos.
import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import type { Cofre } from './planos'
import type { MateriaRascunho, Rascunho } from './importacao'
import type { ProvaAnterior } from './provasAnteriores'
import type { EstadoApp, ItemEdital, Materia } from './tipos'

const GERAIS = 'Conhecimentos Gerais'
const ESPEC = 'Conhecimentos Específicos'
const itensDe = (prefixo: string, n: number) => Array.from({ length: n }, (_, k) => `${prefixo} assunto ${k + 1}`)

export const MATERIAS_TRT23: { nome: string; bloco: string; itens: string[] }[] = [
  { nome: 'Língua Portuguesa', bloco: GERAIS, itens: itensDe('Português', 25) },
  { nome: 'Matemática e Raciocínio lógico', bloco: GERAIS, itens: itensDe('Matemática', 25) },
  { nome: 'Noções de Legislação', bloco: GERAIS, itens: itensDe('Legislação', 5) },
  { nome: 'Noções de Direitos Humanos', bloco: GERAIS, itens: itensDe('Direitos Humanos', 5) },
  { nome: 'Noções de Informática', bloco: GERAIS, itens: itensDe('Informática', 8) },
  ...['Banco de dados', 'Redes', 'Segurança da informação', 'Engenharia de software', 'Governança de TI', 'Sistemas operacionais', 'Desenvolvimento de sistemas', 'Ciência de dados', 'Inteligência artificial', 'Arquitetura de software', 'Gestão de projetos', 'Computação em nuvem', 'Direito administrativo', 'Direito constitucional', 'Legislação do tribunal', 'Normativos do PJe', 'Redação oficial'].map((nome) => ({ nome, bloco: ESPEC, itens: itensDe(nome, 10) })),
]

export const rascunhoTrt23 = (): Rascunho => ({
  concurso: 'TRT 23',
  banca: 'FCC',
  data: '',
  materias: MATERIAS_TRT23.map((m): MateriaRascunho => ({ nome: m.nome, bloco: m.bloco, itens: m.itens.map((texto) => ({ texto, nivel: 1, relev: null, incid: 0 })), questoes: null, peso: 1 })),
})

/**
 * Plano de OUTRO concurso (TRT 5, FCC, Área Judiciária) com a mesma prova guardada em dois planos. O edital dele escreve alguns
 * assuntos como o do TRT 23 (Português casa quase todo), outros não (Matemática casa pouco, Legislação quase nada).
 * Prova de 60 questões: Português 10, Matemática 5, Legislação 5, Direitos Humanos 5, Informática 5 (gerais) e 30 de Direito.
 */
function planoTrt5(id: string): EstadoApp {
  const base = estadoInicial()
  const mk = (mid: string, nome: string): Materia => ({ ...base.materias[0], id: mid, nome })
  const materias = [mk('pt', 'Língua Portuguesa'), mk('mt', 'Matemática e Raciocínio lógico'), mk('lg', 'Noções de Legislação'), mk('dr', 'Direito do Trabalho')]
  let n = 0
  const item = (materiaId: string, texto: string, bloco: string): ItemEdital => ({ n: ++n, bloco, materiaId, item: texto, edital: '' })
  const itens: ItemEdital[] = [
    ...itensDe('Português', 10).map((t) => item('pt', t, GERAIS)), // n 1..10: casam
    ...['Cálculo A', 'Cálculo B', 'Matemática assunto 1', 'Matemática assunto 2', 'Cálculo C'].map((t) => item('mt', t, GERAIS)), // n 11..15: 2 casam
    ...['Estatuto do servidor', 'Lei de licitações', 'Lei geral de proteção', 'Código de ética', 'Improbidade'].map((t) => item('lg', t, GERAIS)), // n 16..20: nenhum casa
    ...itensDe('Trabalho', 30).map((t) => item('dr', t, ESPEC)), // n 21..50: não casam com TI
  ]
  const contagens: Record<number, number> = {}
  for (let k = 1; k <= 10; k++) contagens[k] = 1 // Português: 10
  contagens[11] = 1; contagens[12] = 1; contagens[13] = 1; contagens[14] = 1; contagens[15] = 1 // Matemática: 5
  for (let k = 16; k <= 20; k++) contagens[k] = 1 // Legislação: 5
  for (let k = 21; k <= 50; k++) contagens[k] = 1 // Direito: 30
  const prova: ProvaAnterior = { id: `p-${id}`, concurso: 'TRT 5', orgao: 'TRT 5', cargo: 'Analista Judiciário – Área Judiciária', banca: 'FCC', data: '2022-06-01', total: 60, anuladas: 0, fonte: 'colada', contagens, hash: 'hash-trt5' }
  return { ...base, planoId: id, parametros: { ...base.parametros, concurso: 'TRT 5' }, materias, editalItens: itens, provasAnteriores: [prova], provas: [{ ...base.provas[0], nome: 'TRT 5', banca: 'FCC' }] }
}

export function cofreTrt23(): { cofre: Cofre; estado: EstadoApp } {
  const estado: EstadoApp = { ...estadoInicial(), planoId: 'trt23', provasAnteriores: [], parametros: { ...estadoInicial().parametros, concurso: 'TRT 23' }, provas: [{ ...estadoInicial().provas[0], nome: 'TRT 23', banca: 'FCC' }] }
  return { cofre: { atual: estado, outros: [planoTrt5('trt5-a'), planoTrt5('trt5-b')] }, estado }
}
