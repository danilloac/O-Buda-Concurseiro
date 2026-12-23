import type { ReactNode } from 'react'
import { hojeISO } from '../dominio/datas'
import { TempoPeriodo } from './TempoPeriodo'
import { CartaoRetaFinal } from './RetaFinal'
import { Conquistas, DesafioDoCiclo } from './DesafioConquistas'
import { ProximoEstudo } from './ProximoEstudo'
import { AvisoEdital, Constancia, EditalVisto } from './Ritmo'
import {
  BlocoAcertoPorMateria,
  BlocoGraficosPainel,
  BlocoLembretes,
  BlocoNumeros,
  BlocoOQueFazer,
  BlocoProgressoGiro,
  BlocoProvas,
  BlocoResumoPainel,
  BlocoSemana,
  BlocoTabelaMaterias,
  BlocoTabelaSemanas,
  BlocoTrilha,
} from './BlocosDasTelas'
import type { Bloco } from './BlocosOrganizaveis'

interface Def {
  titulo: string
  largura: 'cheia' | 'meia'
  /** Tela onde o bloco nasce (para o aviso "de outras telas"). */
  de: string
  render: () => ReactNode
}

/** Blocos que funcionam sozinhos e podem ser colocados em qualquer tela pelo modo Organizar. */
export const CATALOGO: Record<string, Def> = {
  provas: { titulo: 'Provas e contagem', largura: 'cheia', de: 'Hoje', render: () => <BlocoProvas /> },
  'reta-final': { titulo: 'Reta final', largura: 'cheia', de: 'Hoje', render: () => <CartaoRetaFinal /> },
  numeros: { titulo: 'Números do dia', largura: 'cheia', de: 'Hoje', render: () => <BlocoNumeros /> },
  proximo: { titulo: 'Próximo estudo', largura: 'cheia', de: 'Hoje', render: () => <ProximoEstudo depois={0} /> },
  'aviso-edital': { titulo: 'Aviso do edital', largura: 'cheia', de: 'Hoje', render: () => <AvisoEdital hoje={hojeISO()} /> },
  trilha: { titulo: 'Trilha de hoje', largura: 'meia', de: 'Hoje', render: () => <BlocoTrilha /> },
  semana: { titulo: 'Sua semana', largura: 'meia', de: 'Hoje', render: () => <BlocoSemana /> },
  sequencia: { titulo: 'Sequência', largura: 'meia', de: 'Hoje', render: () => <Constancia hoje={hojeISO()} compacta /> },
  constancia: { titulo: 'Constância', largura: 'meia', de: 'Painel', render: () => <Constancia hoje={hojeISO()} /> },
  'edital-visto': { titulo: 'Edital visto', largura: 'meia', de: 'Hoje', render: () => <EditalVisto hoje={hojeISO()} /> },
  lembretes: { titulo: 'Lembretes', largura: 'meia', de: 'Hoje', render: () => <BlocoLembretes /> },
  tempo: { titulo: 'Tempo de estudo', largura: 'cheia', de: 'Painel', render: () => <TempoPeriodo /> },
  resumo: { titulo: 'Resumo geral', largura: 'cheia', de: 'Painel', render: () => <BlocoResumoPainel /> },
  graficos: { titulo: 'Questões e acerto por semana', largura: 'cheia', de: 'Painel', render: () => <BlocoGraficosPainel /> },
  'por-materia': { titulo: 'Acerto por matéria', largura: 'cheia', de: 'Painel', render: () => <BlocoAcertoPorMateria /> },
  'tabela-materias': { titulo: 'Tabela por matéria', largura: 'cheia', de: 'Painel', render: () => <BlocoTabelaMaterias /> },
  'tabela-semanas': { titulo: 'Números por semana', largura: 'cheia', de: 'Painel', render: () => <BlocoTabelaSemanas /> },
  desafio: { titulo: 'Desafio do ciclo', largura: 'cheia', de: 'Ciclo', render: () => <DesafioDoCiclo /> },
  conquistas: { titulo: 'Conquistas', largura: 'meia', de: 'Painel', render: () => <Conquistas /> },
  progresso: { titulo: 'Progresso da semana', largura: 'meia', de: 'Ciclo', render: () => <BlocoProgressoGiro /> },
  'o-que-fazer': { titulo: 'O que pede atenção', largura: 'meia', de: 'Ciclo', render: () => <BlocoOQueFazer /> },
}

/** Um bloco do catálogo pronto para a tela usar. */
export function bloco(id: string): Bloco {
  const d = CATALOGO[id]
  return { id, titulo: d.titulo, largura: d.largura, conteudo: d.render() }
}
