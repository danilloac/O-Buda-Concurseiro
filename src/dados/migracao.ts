import type { EstadoApp, GiroAtual, Materia, Parametros } from '../dominio/tipos'
import { hojeDoApp } from './hoje'
import { parametrosIniciais } from './inicial'
import { aplicarCriterioDasProvas, provasBancaDe } from '../dominio/importacao'
import { incidenciaDesatualizada } from '../dominio/tendenciaPlano'
import { criterioDoPlano } from '../dominio/incidencia'
import { descartarFotosVencidas } from '../dominio/fontes/refazer'
import { sanearReferencias } from '../dominio/fontes/serie'

/** Atualiza um estado salvo por uma versão anterior do app. */
export function migrar(bruto: unknown): EstadoApp {
  // A migração também é da camada de dados: lê a data pela mesma fonte única das telas (`hojeDoApp`).
  const hoje = hojeDoApp()
  let e = bruto as Omit<Partial<EstadoApp>, 'versao'> & { versao?: number }
  if (!e.versao || e.versao < 2) {
    // v1 não tinha o Log: começa vazio (a semente pessoal do autor não vai mais no app, 30/12/2026).
    e = { ...e, versao: 2, log: e.log ?? [] }
  }
  if (e.versao! < 3) {
    // v2 não tinha o caderno de erros do Tec.
    e = { ...e, versao: 3, errosTec: e.errosTec ?? { leitura: '', materias: [], topicos: [] } }
  }
  if (e.versao! < 4) {
    // v3 não tinha o edital verticalizado.
    e = { ...e, versao: 4, edital: e.edital ?? {} }
  }
  if (e.versao! < 5) {
    // v4 começava com o histórico vazio: segue vazio (os giros da planilha do autor não são mais inseridos).
    e = { ...e, versao: 5, historico: [...(e.historico ?? [])].sort((a, b) => a.numero - b.numero) }
  }
  if (e.versao! < 6) {
    // v5 tinha o edital fixo no código: passa a ficar nos dados, para poder importar outro.
    e = { ...e, versao: 6, editalItens: e.editalItens ?? [] }
  }
  if (e.versao! < 7) {
    // v6 não recebia a leitura do Tec direto no app.
    e = { ...e, versao: 7, importacoes: e.importacoes ?? [] }
  }
  if (e.versao! < 8) e = paraMinutos(e as unknown as EstadoV7)
  if (e.versao! < 9 || !e.agendadas || !e.simulados || !e.anotacoes || !e.parametros?.intervalosRevisao) {
    // v8 não guardava as sessões com data: começa vazio (os minutos já somados ficam no giro).
    e = {
      ...e,
      versao: Math.max(e.versao ?? 0, 9),
      sessoes: e.sessoes ?? [],
      agendadas: e.agendadas ?? [],
      simulados: e.simulados ?? [],
      anotacoes: e.anotacoes ?? {},
      parametros: {
        ...e.parametros!,
        minConstancia: e.parametros?.minConstancia ?? 20,
        intervalosRevisao: e.parametros?.intervalosRevisao ?? [1, 7, 30, 60],
      },
    }
  }
  if (e.versao! < 10) {
    // v9 tinha matérias só com núcleo: núcleo e cauda ficam abertos em todas
    // (quem não usa marca "Matéria de caderno único").
    e = { ...e, versao: 10, materias: (e.materias ?? []).map((m) => ({ ...m, temCauda: true })) }
  }
  // Regra de 28/12/2026: questão anulada conta na incidência. Provas com anuladas foram reduzidas pela regra antiga
  // ao gravar a incidência dos itens; refaz esse cálculo (idempotente: só deriva dos números das próprias provas).
  const provas = (e as Partial<EstadoApp>).provasAnteriores
  if (provas?.some((p) => p.anuladas > 0 && p.total !== null)) {
    const antes = e as EstadoApp
    e = aplicarCriterioDasProvas(antes, criterioDoPlano(antes, '', hoje), hoje)
  }
  // Tendência por padrão (prompt de correção, P0.3): com provas datadas suficientes e sem critério escolhido, a recência de
  // 2 anos vale; a incidência gravada nos itens é refeita só quando a parte de algum assunto mudaria mais de 0,5 ponto.
  // Só deriva das provas guardadas, não apaga nada e volta ao anterior com o botão "Voltar ao critério anterior".
  const depois = e as EstadoApp
  if (depois.editalItens && incidenciaDesatualizada(depois, hoje)) e = aplicarCriterioDasProvas(depois, criterioDoPlano(depois, provasBancaDe(depois), hoje), hoje)
  // Fotos de "desfazer" vencidas saem de vez; referências a séries inexistentes são corrigidas (nada ativo aponta para o vazio).
  let fim = descartarFotosVencidas(e as EstadoApp, hoje)
  if (fim.fontes) { const s = sanearReferencias(fim.fontes); if (s.ajustes.length) fim = { ...fim, fontes: { ...s.fontes, saneamento: { em: hoje, mensagens: s.ajustes } } } }
  return fim
}

type EstadoV7 = Omit<EstadoApp, 'versao' | 'parametros' | 'materias' | 'giro'> & {
  versao: 7
  parametros: Partial<Parametros> & Record<string, unknown>
  materias: (Partial<Materia> & { id: string; nome: string; entraNoGiro: boolean; nivel: Materia['nivel'] })[]
  giro: { numero: number; inicio: string; ordem: string[]; marcacoes: Record<string, unknown> }
}

/**
 * v7 → v8: a planilha passou de questões em blocos para minutos por giro (27/11/2026).
 * Matérias ganham pesos padrão (itens do edital do próprio plano, peso 2), os parâmetros viram a rotina
 * por dia da semana e a divisão do tempo. Desde 30/12/2026 nada é copiado da planilha do autor:
 * só o que o próprio estado já tinha é conservado.
 */
function paraMinutos(e: EstadoV7): Omit<EstadoApp, 'versao' | 'sessoes'> & { versao: 8 } {
  const padrao = parametrosIniciais()
  const velho = e.parametros ?? {}
  const parametros: Parametros = {
    ...padrao,
    concurso: typeof velho.concurso === 'string' ? velho.concurso : padrao.concurso,
    nivel: (velho.nivel as Parametros['nivel']) ?? padrao.nivel,
    minPorInedita: Number(velho.minPorInedita) || padrao.minPorInedita,
    minPorErro: Number(velho.minPorErro) || padrao.minPorErro,
    minPorRevisao: Number(velho.minPorRevisao) || padrao.minPorRevisao,
    metaAcerto: Number(velho.metaAcerto) || padrao.metaAcerto,
    tamanhoBloco: Number(velho.tamanhoBloco) || padrao.tamanhoBloco,
    espacamentoRevisao: Number(velho.espacamentoRevisao) || padrao.espacamentoRevisao,
  }

  const itensPorMateria = new Map<string, number>()
  for (const i of e.editalItens ?? []) itensPorMateria.set(i.materiaId, (itensPorMateria.get(i.materiaId) ?? 0) + 1)
  const materias: Materia[] = (e.materias ?? []).map((m) => ({
    id: m.id,
    nome: m.nome,
    entraNoGiro: m.entraNoGiro,
    nivel: m.nivel,
    nivelAuto: m.nivel !== 'Lei seca',
    temCauda: true,
    itensEdital: m.itensEdital ?? itensPorMateria.get(m.id) ?? 1,
    pesoBloco: m.pesoBloco ?? 2,
    questoesProva: m.questoesProva ?? null,
  }))

  const noGiro = new Set(materias.filter((m) => m.entraNoGiro).map((m) => m.id))
  const ordemAntiga = (e.giro?.ordem ?? []).filter((id) => noGiro.has(id))
  const ordem = [...ordemAntiga, ...[...noGiro].filter((id) => !ordemAntiga.includes(id))]
  const giro: GiroAtual = { numero: e.giro?.numero ?? 1, inicio: e.giro?.inicio ?? hojeDoApp(), ordem, marcacoes: {}, errosMin: 0 }

  return { ...(e as unknown as Omit<EstadoApp, 'versao'>), versao: 8, parametros, materias, giro }
}
