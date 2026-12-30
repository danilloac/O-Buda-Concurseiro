import { estadoSemente as estadoInicial } from '../teste/semente/inicial'
import { definirQuestoesDaMateria, definirRegrasDoConcurso } from './quadroConcurso'
import type { EstadoApp, ItemEdital, LogQuestao, Materia } from './tipos'

export const HOJE = '2026-12-28'
export const AGORA = '2026-12-28T12:00:00.000Z'

const mat = (id: string, nome: string, pesoBloco: number): Materia => ({
  id,
  nome,
  entraNoGiro: true,
  nivel: 'Dificuldade',
  nivelAuto: false,
  temCauda: true,
  itensEdital: 1,
  pesoBloco,
  questoesProva: null,
})

/**
 * Plano com dois concursos (TRT 8 e TRT 4), dois blocos e quatro matérias.
 *  Português (Gerais): 3 itens comuns + 1 só do TRT 8       Matemática (Gerais): 2 comuns
 *  Direito (Específicos): 3 comuns                          TI (Específicos): 4 comuns + 2 só do TRT 4
 * Acerto (Log, "todo o histórico"): Português 80%, Matemática 50%, Direito 80%, TI 50%.
 */
export function plano(extra: Partial<EstadoApp> = {}): EstadoApp {
  const e0 = estadoInicial()
  const materias = [mat('port', 'Português', 1), mat('mat', 'Matemática', 1), mat('dir', 'Direito', 2), mat('ti', 'Tecnologia da Informação', 2)]
  let n = 0
  const it = (materiaId: string, texto: string, bloco: string, edital = ''): ItemEdital => ({ n: ++n, bloco, materiaId, item: texto, edital, nivel: 1 })
  const itens: ItemEdital[] = [
    ...['Sintaxe', 'Ortografia', 'Concordância'].map((t) => it('port', t, 'Gerais')),
    it('port', 'Redação oficial do TRT 8', 'Gerais', 'Só TRT 8'),
    ...['Porcentagem', 'Razão e proporção'].map((t) => it('mat', t, 'Gerais')),
    ...['Constitucional', 'Administrativo', 'Trabalho'].map((t) => it('dir', t, 'Específicos')),
    ...['Redes', 'Banco de dados', 'Segurança', 'Java'].map((t) => it('ti', t, 'Específicos')),
    it('ti', 'Governança do TRT 4', 'Específicos', 'Só TRT 4'),
    it('ti', 'Contratações do TRT 4', 'Específicos', 'Só TRT 4'),
  ]
  const l = (id: string, materiaId: string, r: number, a: number): LogQuestao => ({ id, data: '2026-12-20', materiaId, topico: '', resolvidas: r, acertos: a, obs: '' })
  return {
    ...e0,
    parametros: { ...e0.parametros, concurso: 'TRT 8 e TRT 4', metaAcerto: 0.8 },
    provas: [
      { id: 'trt8', nome: 'TRT 8', banca: 'Cebraspe', data: '2027-01-17' },
      { id: 'trt4', nome: 'TRT 4', banca: 'FCC', data: '2027-01-31' },
    ],
    materias,
    giro: { ...e0.giro, ordem: materias.map((m) => m.id), inicio: '2026-12-01', marcacoes: {}, errosMin: 0 },
    editalItens: itens,
    edital: {},
    log: [l('a', 'port', 20, 16), l('b', 'mat', 10, 5), l('c', 'dir', 10, 8), l('d', 'ti', 20, 10)],
    errosTec: { leitura: '', materias: [], topicos: [] },
    sessoes: [],
    agendadas: [],
    revisao: [],
    historicoBase: [],
    equivalencias: {},
    provasAnteriores: undefined,
    notaSimulada: { formula: 'blocos', anulaErrada: false, notaMinima: 6, cota: null, blocos: {}, acertoDe: 'tudo' },
    ...extra,
  }
}

/** TRT 4 (FCC): média dos blocos pelo peso, mínimo de 6 em Específicos. */
export function comTrt4(e: EstadoApp): EstadoApp {
  let x = definirQuestoesDaMateria(e, 'TRT 4', 'port', 12, 'oficial', AGORA)
  x = definirQuestoesDaMateria(x, 'TRT 4', 'mat', 8, 'oficial', AGORA)
  x = definirQuestoesDaMateria(x, 'TRT 4', 'dir', 10, 'oficial', AGORA)
  x = definirQuestoesDaMateria(x, 'TRT 4', 'ti', 30, 'oficial', AGORA)
  return definirRegrasDoConcurso(
    x,
    'TRT 4',
    {
      formula: 'blocos',
      anulaErrada: false,
      notaMinima: 6,
      blocos: { 'Conhecimentos Gerais': { questoes: 20, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 40, peso: 2, minimo: 6 } },
    },
    true,
    'Regras do edital do TRT 4',
    AGORA,
  )
}

/** TRT 8 (Cebraspe): soma de acertos × peso, errada anula certa. */
export function comTrt8(e: EstadoApp): EstadoApp {
  let x = definirQuestoesDaMateria(e, 'TRT 8', 'port', 20, 'oficial', AGORA)
  x = definirQuestoesDaMateria(x, 'TRT 8', 'mat', 10, 'oficial', AGORA)
  x = definirQuestoesDaMateria(x, 'TRT 8', 'dir', 20, 'oficial', AGORA)
  x = definirQuestoesDaMateria(x, 'TRT 8', 'ti', 40, 'oficial', AGORA)
  return definirRegrasDoConcurso(
    x,
    'TRT 8',
    {
      formula: 'pontos',
      anulaErrada: true,
      notaMinima: 5,
      blocos: { 'Conhecimentos Gerais': { questoes: 30, peso: 1, minimo: null }, 'Conhecimentos Específicos': { questoes: 60, peso: 2, minimo: null } },
    },
    true,
    'Regras do edital do TRT 8',
    AGORA,
  )
}

