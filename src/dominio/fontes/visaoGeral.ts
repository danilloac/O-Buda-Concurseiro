// Visão geral da Central de Fontes: só LÊ o estado e resume o que existe, o que falta e o próximo passo.
// Não calcula incidência nem composição (isso é dos motores existentes) e não grava nada. Nenhum percentual global de qualidade.
import { provasParaDpq } from '../dpqProvas'
import { alvoSugerido, consolidarColeta, etapaInicial, inventarioDoEstado, opcoesPadrao, resumoPorUniverso, validarResposta, type Universo } from '../planejarFontes'
import type { EstadoApp } from '../tipos'
import { pendenciasDasFontes } from './pendencias'
import { lotesAtivos } from './pareamento'
import { instantaneosEfetivos } from './serie'
import { configPadrao, elegibilidadeDosUniversos } from './universos'
import type { EstadoFontes } from './tipos'

export type AbaFontes = 'visao' | 'planejar' | 'coletar' | 'biblioteca' | 'qualidade' | 'previsao'
export const ABAS_FONTES: { id: AbaFontes; nome: string }[] = [
  { id: 'visao', nome: 'Visão geral' },
  { id: 'planejar', nome: 'Planejar coleta' },
  { id: 'coletar', nome: 'Coletar e importar' },
  { id: 'biblioteca', nome: 'Biblioteca' },
  { id: 'qualidade', nome: 'Qualidade' },
  { id: 'previsao', nome: 'Previsão e ativação' },
]
export const abaDeParametro = (v: string | null): AbaFontes => ABAS_FONTES.find((a) => a.id === v)?.id ?? 'visao'

export type SituacaoUniverso = 'sem-dados' | 'em-coleta' | 'pendente' | 'elegivel' | 'ativo'
export const ROTULO_SITUACAO: Record<SituacaoUniverso, string> = { 'sem-dados': 'Sem dados', 'em-coleta': 'Em coleta', pendente: 'Com pendência', elegivel: 'Elegível, ainda não ativo', ativo: 'Em uso' }

export interface AcaoFontes { texto: string; aba: AbaFontes; ancora?: string }
export interface CartaoUniverso {
  id: Universo
  nome: string
  pergunta: string
  situacao: SituacaoUniverso
  /** De onde vem hoje, com a unidade certa (provas, séries, anos: nunca somados entre si). */
  fonteAtual: string
  /** A principal lacuna, ou null quando não há nenhuma conhecida. */
  lacuna: string | null
  acao: AcaoFontes | null
}
export interface VisaoGeral {
  alvo: { concurso: string; orgao: string; banca: string; cargo: string; area: string; /** campos que o app não sabe */ desconhecidos: string[]; variosConcursos: boolean }
  inventario: { provas: number; series: number; periodos: number; lotes: number; lotesIncompletos: number; pendenciasDeLigacao: number; questoesPendentes: number }
  ativo: { incidencia: 'provas' | 'arvores' | 'comparar'; composicao: 'provas' | 'arvores' | 'automatico' | 'comparar'; novoCalculo: boolean; modelo: 'A' | 'B' | 'C' | null }
  universos: CartaoUniverso[]
  acoes: AcaoFontes[]
  /** Quando não há ação: o motivo real (nunca "tudo certo" sem dizer por quê). */
  semAcaoPorque: string | null
  coleta: { itens: number; faltam: number } | null
}

const NOMES: Record<Universo, [string, string]> = {
  U1: ['Composição da prova', 'Quantas questões cada matéria deve ter?'],
  U2: ['Histórico de assuntos', 'O que o seu concurso e os parecidos costumam cobrar dentro de cada matéria?'],
  U3: ['Tendência da banca', 'Quais assuntos ganharam ou perderam espaço recentemente?'],
}
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`

/** Nome que parece juntar dois concursos (ex.: "TRT 8 e TRT 4"): o app só sugere confirmar, nunca separa sozinho. */
export const pareceConcursoCombinado = (nome: string) => /\b[a-zà-ú]+\s*\d+\s*(?:e|\/|,|\+)\s*(?:[a-zà-ú]+\s*)?\d+\b/i.test(nome)

export function visaoGeralFontes(e: EstadoApp, hoje: string, variosConcursos = false): VisaoGeral {
  const f: EstadoFontes = e.fontes ?? { schemaVersion: 1, series: [], instantaneos: [], decisoes: {} }
  const alvo0 = alvoSugerido(e, hoje)
  const desconhecidos = (['concurso', 'orgao', 'banca', 'cargo'] as const).filter((k) => !String(alvo0[k] ?? '').trim()).map((k) => ({ concurso: 'concurso', orgao: 'órgão', banca: 'banca', cargo: 'cargo' })[k])
  const provas = provasParaDpq(e, 'todos', hoje).filter((p) => !p.excluidaPor && p.ativa !== false).length
  const { usados } = instantaneosEfetivos(f, hoje, [])
  const periodos = new Set(usados.map((i) => i.periodoInicio.slice(0, 4))).size
  const lotes = lotesAtivos(f)
  const lotesIncompletos = lotes.filter((l) => l.status !== 'pareado').length
  const pend = pendenciasDasFontes(e, f, hoje)
  const incidencia = f.efetiva?.modo ?? 'provas'
  const composicao = f.fonteDpq ?? 'provas'
  const cfg = f.universos
  const novoCalculo = !!cfg?.ativo
  const ele = elegibilidadeDosUniversos(e, f, cfg ?? configPadrao(hoje), hoje)
  const semBanca = !alvo0.banca

  // Plano de coleta salvo: quantas tarefas ainda faltam (derivado do inventário real; nada é guardado aqui).
  let coleta: VisaoGeral['coleta'] = null
  if (f.coleta?.resposta) {
    try {
      const r = validarResposta(f.coleta.resposta, f.coleta.alvo)
      if (r.plano) {
        const itens = consolidarColeta(r.plano, inventarioDoEstado(e, f.coleta.alvo, f.coleta.opcoes ?? opcoesPadrao()))
        const res = resumoPorUniverso(itens, f.coleta.etapas ?? {})
        const faltam = itens.filter((i) => { const et = (f.coleta!.etapas ?? {})[i.chave] ?? etapaInicial(i); return et !== 'importado' && et !== 'descartado' }).length
        void res
        coleta = { itens: itens.length, faltam }
      }
    } catch { coleta = null }
  }

  const u1Fonte = composicao === 'provas' ? plural(provas, 'prova importada', 'provas importadas') : composicao === 'arvores' ? `árvores do Tec (${plural(lotes.length, 'lote', 'lotes')})` : composicao === 'automatico' ? `automático: ${plural(provas, 'prova', 'provas')} e ${plural(lotes.length, 'lote', 'lotes')}` : 'comparando provas e árvores (as contas seguem pelas provas)'
  const quantidadeOficial = e.materias.some((m) => m.questoesOrigem === 'edital')
  const u1: CartaoUniverso = {
    id: 'U1', nome: NOMES.U1[0], pergunta: NOMES.U1[1],
    situacao: provas === 0 && !quantidadeOficial && lotes.length === 0 ? 'sem-dados' : provas === 0 && !quantidadeOficial ? 'em-coleta' : 'ativo',
    fonteAtual: `${quantidadeOficial ? 'Edital oficial onde há número; ' : ''}${u1Fonte}`,
    lacuna: provas === 0 && !quantidadeOficial ? 'Nenhuma prova completa nem número oficial do edital: a quantidade por matéria fica desconhecida.' : null,
    acao: provas === 0 && !quantidadeOficial ? { texto: 'Importar uma prova completa ou o edital com as quantidades', aba: 'coletar' } : null,
  }
  const u2Series = cfg?.u2SerieIds.length ?? 0
  const fonteIncidencia = incidencia === 'provas' ? plural(provas, 'prova importada', 'provas importadas') : incidencia === 'arvores' ? `árvores do Tec (${plural(usados.length, 'período', 'períodos')} em ${plural(periodos, 'ano', 'anos')})` : 'comparando provas e árvores, sem somar'
  const u2: CartaoUniverso = {
    id: 'U2', nome: NOMES.U2[0], pergunta: NOMES.U2[1],
    situacao: provas === 0 && f.series.length === 0 ? 'sem-dados' : pend.lista.length > 0 ? 'pendente' : novoCalculo && ele.u2.series.length ? 'ativo' : ele.u2.series.length ? 'elegivel' : provas > 0 && incidencia === 'provas' ? 'ativo' : f.series.length > 0 ? 'pendente' : 'em-coleta',
    fonteAtual: fonteIncidencia + (u2Series ? `; ${plural(ele.u2.series.length, 'série elegível', 'séries elegíveis')} de ${u2Series} escolhida(s)` : ''),
    lacuna: pend.lista.length > 0 ? `${plural(pend.lista.length, 'assunto', 'assuntos')} (${pend.questoes} questões) sem ligação com o edital.` : f.series.length > 0 && u2Series === 0 ? 'Há séries, mas nenhuma foi escolhida para o histórico de assuntos.' : provas === 0 && f.series.length === 0 ? 'Sem provas nem árvores do Tec importadas.' : null,
    acao: pend.lista.length > 0 ? { texto: 'Ligar assuntos ao edital', aba: 'qualidade', ancora: 'pendencias-fontes' } : f.series.length > 0 && u2Series === 0 ? { texto: 'Escolher as séries do histórico', aba: 'previsao' } : provas === 0 && f.series.length === 0 ? { texto: 'Planejar a coleta ou importar uma fonte', aba: 'planejar' } : null,
  }
  const u3Series = cfg?.u3SerieIds.length ?? 0
  const u3: CartaoUniverso = {
    id: 'U3', nome: NOMES.U3[0], pergunta: NOMES.U3[1],
    situacao: semBanca ? 'pendente' : f.series.length === 0 ? 'sem-dados' : novoCalculo && ele.u3.series.length ? 'ativo' : ele.u3.series.length ? 'elegivel' : u3Series > 0 ? 'pendente' : 'em-coleta',
    fonteAtual: u3Series ? `${plural(ele.u3.series.length, 'série elegível', 'séries elegíveis')} de ${u3Series} escolhida(s)` : 'Nenhuma série escolhida',
    lacuna: semBanca ? 'A banca do seu concurso não foi informada.' : f.series.length === 0 ? 'Sem séries do Tec da banca-alvo. Ano sem fonte não significa que um assunto deixou de cair.' : u3Series > 0 && ele.u3.series.length === 0 ? (ele.u3.motivos[0]?.motivo ?? null) : u3Series === 0 ? 'Nenhuma série escolhida para a tendência.' : null,
    acao: semBanca ? { texto: 'Informar a banca', aba: 'planejar' } : f.series.length === 0 ? { texto: 'Coletar as séries da banca', aba: 'planejar' } : u3Series === 0 || ele.u3.series.length === 0 ? { texto: 'Escolher as séries da tendência', aba: 'previsao' } : null,
  }

  const acoes: AcaoFontes[] = []
  if (semBanca) acoes.push({ texto: 'Informar a banca do seu concurso (sem ela a tendência da banca não pode ser concluída)', aba: 'planejar' })
  if (coleta && coleta.faltam > 0) acoes.push({ texto: `Continuar a coleta: ${plural(coleta.faltam, 'tarefa falta', 'tarefas faltam')} de ${coleta.itens}`, aba: 'planejar' })
  else if (!coleta && provas === 0 && f.series.length === 0) acoes.push({ texto: 'Planejar a coleta: descobrir quais provas e filtros do Tec valem a pena', aba: 'planejar' })
  if (lotesIncompletos > 0) acoes.push({ texto: `Completar ${plural(lotesIncompletos, 'lote do Tec', 'lotes do Tec')} (falta a outra árvore ou a confirmação)`, aba: 'coletar', ancora: 'lote-pareado' })
  if (pend.lista.length > 0) acoes.push({ texto: `Ligar ${plural(pend.lista.length, 'assunto', 'assuntos')} ao edital`, aba: 'qualidade', ancora: 'pendencias-fontes' })
  if (novoCalculo) acoes.push({ texto: 'Revisar o cálculo que está em uso', aba: 'previsao' })
  else if (ele.u2.series.length || ele.u3.series.length) acoes.push({ texto: 'Revisar a previsão com as séries elegíveis (nada muda até você ligar)', aba: 'previsao' })

  return {
    alvo: { concurso: alvo0.concurso, orgao: alvo0.orgao, banca: alvo0.banca ?? '', cargo: alvo0.cargo, area: alvo0.area, desconhecidos, variosConcursos: variosConcursos || pareceConcursoCombinado(alvo0.concurso) },
    inventario: { provas, series: f.series.length, periodos, lotes: lotes.length, lotesIncompletos, pendenciasDeLigacao: pend.lista.length, questoesPendentes: pend.questoes },
    ativo: { incidencia, composicao, novoCalculo, modelo: novoCalculo ? cfg!.modelo : null },
    universos: [u1, u2, u3],
    acoes,
    semAcaoPorque: acoes.length ? null : 'Nenhuma pendência conhecida com os dados importados até agora. Isso não garante que as fontes bastem: veja a aba Qualidade para o que ainda não foi medido.',
    coleta,
  }
}
