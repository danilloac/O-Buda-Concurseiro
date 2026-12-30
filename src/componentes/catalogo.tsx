import type { ReactNode } from 'react'
import { hojeDoApp } from '../dados/hoje'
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
import { Pendencias } from './Pendencias'
import { VisaoDesempenho } from './VisaoDesempenho'
import { Recolhivel } from './Recolhivel'
import { useEstado } from '../dados/Estado'
import { linhasDoGiro, resumoDoGiro } from '../dominio/giro'
import { resumoTopo, sequencias } from '../dominio/evolucao'

interface Def {
  titulo: string
  largura: 'cheia' | 'meia'
  /** Tela onde o bloco nasce (para o aviso "de outras telas"). */
  de: string
  render: () => ReactNode
}

/* Blocos secundários da tela Hoje: uma linha só até a pessoa abrir (a escolha fica neste aparelho). */
function SemanaRecolhida() {
  const { estado } = useEstado()
  const r = resumoDoGiro(estado, linhasDoGiro(estado))
  return (
    <Recolhivel id="semana" titulo="Sua semana" resumo={r.totalMaterias ? `${r.concluidas} de ${r.totalMaterias} matérias no mínimo` : undefined}>
      <BlocoSemana />
    </Recolhivel>
  )
}
function SequenciaRecolhida() {
  const { estado } = useEstado()
  const s = sequencias(estado, hojeDoApp())
  return (
    <Recolhivel id="sequencia" titulo="Sequência" resumo={`${s.atual} ${s.atual === 1 ? 'dia' : 'dias'}`}>
      <Constancia hoje={hojeDoApp()} compacta />
    </Recolhivel>
  )
}
function EditalRecolhido() {
  const { estado } = useEstado()
  const r = resumoTopo(estado, hojeDoApp())
  return (
    <Recolhivel id="edital-visto" titulo="Edital visto" resumo={r.editalTotal ? `${Math.round(r.editalPct * 100)}%` : undefined}>
      <EditalVisto hoje={hojeDoApp()} />
    </Recolhivel>
  )
}
function LembretesRecolhidos() {
  const { estado } = useEstado()
  if (!estado.lembretes.length) return null
  const abertos = estado.lembretes.filter((l) => !l.feito).length
  return (
    <Recolhivel id="lembretes" titulo="Lembretes" resumo={abertos ? `${abertos} por fazer` : 'tudo feito'}>
      <BlocoLembretes />
    </Recolhivel>
  )
}

/** Blocos que funcionam sozinhos e podem ser colocados em qualquer tela pelo modo Organizar. */
export const CATALOGO: Record<string, Def> = {
  provas: { titulo: 'Avisos das provas', largura: 'cheia', de: 'Hoje', render: () => <BlocoProvas contagem={false} /> },
  'reta-final': { titulo: 'Reta final', largura: 'cheia', de: 'Hoje', render: () => <CartaoRetaFinal /> },
  numeros: { titulo: 'Meta de hoje', largura: 'meia', de: 'Hoje', render: () => <BlocoNumeros /> },
  pendencias: { titulo: 'Pendências', largura: 'meia', de: 'Hoje', render: () => <Pendencias /> },
  proximo: { titulo: 'Próximo estudo', largura: 'cheia', de: 'Hoje', render: () => <ProximoEstudo depois={0} /> },
  'aviso-edital': { titulo: 'Aviso do edital', largura: 'cheia', de: 'Hoje', render: () => <AvisoEdital hoje={hojeDoApp()} /> },
  trilha: { titulo: 'Trilha de hoje', largura: 'cheia', de: 'Hoje', render: () => <BlocoTrilha /> },
  semana: { titulo: 'Sua semana', largura: 'meia', de: 'Hoje', render: () => <SemanaRecolhida /> },
  sequencia: { titulo: 'Sequência', largura: 'meia', de: 'Hoje', render: () => <SequenciaRecolhida /> },
  constancia: { titulo: 'Constância', largura: 'meia', de: 'Painel', render: () => <Constancia hoje={hojeDoApp()} /> },
  'edital-visto': { titulo: 'Edital visto', largura: 'meia', de: 'Hoje', render: () => <EditalRecolhido /> },
  lembretes: { titulo: 'Lembretes', largura: 'meia', de: 'Hoje', render: () => <LembretesRecolhidos /> },
  tempo: { titulo: 'Tempo de estudo', largura: 'cheia', de: 'Painel', render: () => <TempoPeriodo /> },
  visao: { titulo: 'Como estou indo', largura: 'cheia', de: 'Painel', render: () => <VisaoDesempenho /> },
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

/** Blocos da tela Hoje na ordem padrão: a ação principal primeiro. Os ids antigos continuam todos aqui, para a ordem que a pessoa salvou valer. */
export const BLOCOS_DO_HOJE = ['proximo', 'provas', 'reta-final', 'numeros', 'pendencias', 'trilha', 'aviso-edital', 'semana', 'sequencia', 'edital-visto', 'lembretes']

/** Um bloco do catálogo pronto para a tela usar. */
export function bloco(id: string): Bloco {
  const d = CATALOGO[id]
  return { id, titulo: d.titulo, largura: d.largura, conteudo: d.render() }
}
