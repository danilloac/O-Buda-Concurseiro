import type { EstadoApp, Parametros } from '../dominio/tipos'
import { hojeDoApp } from './hoje'

// Estado de quem entra pela primeira vez: limpo, sem registros, matérias, provas nem edital.
// Os dados pessoais de quem construiu o app NÃO ficam mais no código (privacidade, 30/12/2026):
// uma semente fictícia para testes vive em src/teste/semente e nunca entra no bundle de produção.

/** Parâmetros padrão (podem ser editados em Configuração). */
export function parametrosIniciais(): Parametros {
  return {
    concurso: 'Meu concurso',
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

export function estadoInicial(): EstadoApp {
  return {
    versao: 10,
    atualizadoEm: new Date(0).toISOString(),
    parametros: parametrosIniciais(),
    provas: [],
    materias: [],
    giro: { numero: 1, inicio: hojeDoApp(), ordem: [], marcacoes: {}, errosMin: 0 },
    historico: [],
    revisao: [],
    lembretes: [],
    log: [],
    errosTec: { leitura: '', materias: [], topicos: [] },
    editalItens: [],
    edital: {},
    importacoes: [],
    horasHoje: null,
    sessoes: [],
    agendadas: [],
    simulados: [],
    anotacoes: {},
  }
}
