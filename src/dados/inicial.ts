import type { EstadoApp, GiroAtual, GiroFechado, Lembrete, LogQuestao, Materia, Parametros, TopicoRevisao } from '../dominio/tipos'
import logBruto from './log-inicial.json'
import { errosIniciais } from './erros-inicial'
import { EDITAL } from './edital'

// Dados copiados da planilha "TRT 8 e 4". Matérias, giro e parâmetros conferidos
// de novo em 30/11/2026, depois da mudança para metas em minutos (Configuração
// inicial, colunas T a W: itens no edital, peso do bloco e questões na prova).

const m = (
  id: string,
  nome: string,
  entraNoGiro: boolean,
  temCauda: boolean,
  itensEdital: number,
  pesoBloco: number,
  questoesProva: number | null,
  nivel: Materia['nivel'] = 'Facilidade',
): Materia => ({
  id,
  nome,
  entraNoGiro,
  nivel,
  nivelAuto: nivel !== 'Lei seca',
  temCauda,
  itensEdital,
  pesoBloco,
  questoesProva,
})

export const MATERIAS: Materia[] = [
  m('portugues', 'Português', true, false, 24, 1, 12),
  m('eng-software', 'Engenharia de Software', true, true, 17, 2, 6),
  m('dev-sistemas', 'Dev. Sistemas', true, true, 28, 2, 9),
  m('governanca', 'Governança de TI', true, true, 3, 2, 3),
  m('redes', 'Redes', true, true, 24, 2, 6),
  m('ingles', 'Inglês Técnico', true, false, 1, 2, null),
  m('rlm', 'RLM', true, false, 12, 1, 5),
  m('sistemas-op', 'Sistemas Operacionais', true, true, 11, 2, 3),
  m('ciencia-dados', 'Ciência de Dados & IA', true, true, 9, 2, 2),
  m('banco-dados', 'Banco de Dados', true, true, 11, 2, 3),
  m('seguranca', 'Segurança da Informação', true, true, 16, 2, 5),
  m('dir-const', 'Direito Constitucional', true, false, 11, 2, 2),
  m('dir-adm', 'Direito Administrativo', true, false, 21, 2, 6),
  m('dir-humanos', 'Direitos Humanos', true, false, 20, 1, 5),
  m('sustentabilidade', 'Sustentabilidade', true, false, 1, 1, 2),
  m('pcd', 'Direitos das Pessoas com Deficiência', true, false, 7, 1, 2),
  m('legislacao-trt', 'Legislação TRT 8 e TRT 4', false, false, 9, 1, null, 'Lei seca'),
  m('pdpj', 'Normativos PDPJ-Br', false, false, 13, 2, null, 'Lei seca'),
  m('redacao', 'Redação (discursiva)', false, false, 1, 1, null),
]

/** Valores da planilha para completar matérias salvas antes da v8 (por id). */
export const PESOS_PLANILHA = new Map(MATERIAS.map((x) => [x.id, x]))

/** Formulário inicial em 30/11/2026. */
export function parametrosIniciais(): Parametros {
  return {
    concurso: 'TRT 8 e TRT 4 — Analista Judiciário, área TI (FCC)',
    horasSemana: [3, 3, 3, 3, 3, 0, 0],
    nivel: 'Intermediário',
    minPorInedita: 7,
    minPorErro: 1.5,
    minPorRevisao: 30,
    metaAcerto: 0.8,
    multFacilidade: 0.8,
    multDificuldade: 1.25,
    tempoGiroManual: null,
    pctErros: 0.1,
    pctIneditas: 0.7,
    pctRevisao: 0.2,
    pctNucleo: 0.67,
    tamanhoBloco: 3,
    espacamentoRevisao: 5,
    minConstancia: 20,
    intervalosRevisao: [1, 7, 30, 60],
  }
}

/** Giro 7, aberto na planilha em 27/11/2026, com o que já estava marcado no Diário. */
export function giroInicial(): GiroAtual {
  return {
    numero: 7,
    inicio: '2026-11-27',
    ordem: MATERIAS.filter((x) => x.entraNoGiro).map((x) => x.id),
    marcacoes: {
      portugues: { nucleo: 30, cauda: 0, revisao: 0 },
      'eng-software': { nucleo: 25, cauda: 10, revisao: 0 },
    },
    errosMin: 0,
  }
}

/** Lembretes que ficaram fora do giro no Diário. */
export function lembretesIniciais(): Lembrete[] {
  return [
    { id: 'redacao', nome: 'Redação', nota: 'Semanal', feito: false },
    { id: 'erros-rec', nome: 'Erros recorrentes', nota: 'Caderno do Tec', feito: false },
    { id: 'regimento', nome: 'Regimento Interno', nota: 'Áudio 02', feito: false },
  ]
}

const t = (
  id: string,
  materia: string,
  topico: string,
  observacao: string,
  incidencia: TopicoRevisao['incidencia'],
  acumulado: number,
  status: TopicoRevisao['status'],
  recorrente = false,
): TopicoRevisao => ({ id, materia, topico, observacao, incidencia, acumulado, status, recorrente, entrouEm: '2026-11-24' })

/** Logs Questões: 369 linhas, 979 questões, 660 acertos. */
export function logInicial(): LogQuestao[] {
  return (logBruto as [string, string, string, number, number][]).map(([data, materiaId, topico, resolvidas, acertos], i) => ({
    id: `p${i + 1}`,
    data,
    materiaId,
    topico,
    resolvidas,
    acertos,
    obs: '',
  }))
}

/** Aba Histórico: giros 1 a 6. */
export function historicoInicial(): GiroFechado[] {
  const g = (numero: number, inicio: string, fechamento: string, materias: number, diasErros: number, diasRevisao: number): GiroFechado => ({
    numero,
    inicio,
    fechamento,
    totalMaterias: materias,
    concluidas: materias,
    diasErros,
    diasRevisao,
  })
  return [
    g(1, '', '2026-10-19', 13, 6, 6),
    g(2, '2026-10-19', '2026-10-26', 13, 6, 6),
    g(3, '2026-10-26', '2026-11-07', 11, 9, 11),
    g(4, '2026-11-07', '2026-11-13', 11, 11, 11),
    g(5, '2026-11-13', '2026-11-21', 11, 11, 10),
    g(6, '2026-11-21', '2026-11-27', 11, 11, 11),
  ]
}

export function estadoInicial(): EstadoApp {
  return {
    versao: 9,
    atualizadoEm: new Date(0).toISOString(),
    parametros: parametrosIniciais(),
    provas: [
      { id: 'trt8', nome: 'TRT 8', banca: 'FCC', data: '2027-01-17' },
      { id: 'tjpb', nome: 'TJPB', banca: 'FGV', data: '2027-01-24' },
      { id: 'trt4', nome: 'TRT 4', banca: 'FCC', data: '2027-01-31' },
    ],
    materias: MATERIAS,
    giro: giroInicial(),
    historico: historicoInicial(),
    revisao: [
      t('r1', 'Sistemas Operacionais', 'Unix e Linux', 'GRAN', 'Altíssima', 0.4, 'Parcialmente compreendido'),
      t('r2', 'Sistemas Operacionais', 'Windows Powershell e Prompt de Comando', '', 'Alta', 0.38, 'Não compreendido'),
      t('r3', 'Redes', 'Máscara e Endereçamento IP', 'Youtube', 'Alta', 0.62, 'Parcialmente compreendido', true),
      t('r4', 'Banco de Dados', 'Oracle', 'GRAN - Aula 01', 'Alta', 0.5, 'Não compreendido'),
      t('r5', 'Banco de Dados', 'PostgreSQL', '', 'Alta', 0.63, 'Não compreendido', true),
      t('r6', 'Dev. Sistemas', 'Framework Spring', 'GRAN - Aula 01', 'Alta', 0.58, 'Não compreendido'),
      t('r7', 'Segurança da Informação', 'Protocolos seguros para redes sem fio (WPA, WPA2, WEP, EAP, 802.1X)', 'Youtube', 'Moderada', 0.11, 'Parcialmente compreendido', true),
      t('r8', 'Ciência de Dados & IA', 'Pandas', 'GRAN - Aula 01', 'Moderada', 0.33, 'Parcialmente compreendido'),
      t('r9', 'Sistemas Operacionais', 'Linux', '', 'Moderada', 0.38, 'Não compreendido', true),
      t('r10', 'Segurança da Informação', 'Conceitos de Firewall, Proxy e DMZ', '', 'Moderada', 0.64, 'Não compreendido'),
      t('r11', 'Dev. Sistemas', 'JPA (Java Persistence API)', '', 'Moderada', 0.67, 'Não compreendido', true),
      t('r12', 'Português', 'Concordância (Verbal e Nominal)', 'Youtube 32min', '', 0.33, 'Parcialmente compreendido'),
      t('r13', 'Banco de Dados', 'Consultas e Comandos em SQL', '', '', 0.67, 'Não compreendido'),
    ],
    lembretes: lembretesIniciais(),
    log: logInicial(),
    errosTec: errosIniciais(),
    editalItens: EDITAL,
    edital: {},
    importacoes: [],
    horasHoje: null,
    sessoes: [],
    agendadas: [],
    simulados: [],
    anotacoes: {},
  }
}
