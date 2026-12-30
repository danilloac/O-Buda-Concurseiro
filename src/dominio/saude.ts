import { assuntosQueMaisElevam, projetarNota } from './projecaoNota'
import { infoDaCausa, resumoDasCausas, tagsDe } from './causasErros'
import { diasEntre } from './datas'
import { assuntosDoEstado, type Assunto } from './dominioAssunto'
import { contar, pctVisto } from './edital'
import { linhasDoEdital, resumoDoEdital } from './editalInteligente'
import { gruposAgendadas } from './agendadas'
import { linhasDoGiro } from './giro'
import { pendenciasDoTec } from './pendenciasTec'
import { planosDeRecuperacao } from './recuperacao'
import { notaDoConcurso, concursosDoPlano } from './quadroConcurso'
import { proximaProva } from './retaFinal'
import { fracaoDoGiro, materiasEmAtencao, ritmoDasMaterias, textoParada } from './ritmoMaterias'
import { fmtMin, tempoAteProva } from './tempoAteProva'
import type { EstadoApp } from './tipos'

/**
 * Painel de saúde da preparação: uma leitura única, só de contas já existentes no app
 * (domínio, matriz, recuperação, ritmo, revisões, projeção da nota). Nada aqui cria um cálculo
 * paralelo: cada indicador chama o módulo que a tela correspondente já usa.
 *
 * Regra de ouro: sem dado suficiente o indicador diz "sem dados" em vez de apontar problema,
 * e todo indicador que não está em dia traz uma ação recomendada com a tela que resolve.
 */

/**
 * 'parcial' = nada aponta problema, mas a leitura está incompleta (dados que faltam, regras não conferidas): não é "em dia".
 * 'sem-dados' = não há base nenhuma para avaliar.
 */
export type SituacaoSaude = 'problema' | 'atencao' | 'parcial' | 'sem-dados' | 'ok'
export type IdIndicador = 'cobertura' | 'dominio' | 'evolucao' | 'negligencia' | 'revisoes' | 'erros' | 'projecao' | 'ciclo' | 'dados' | 'tempo'

export interface AcaoSaude {
  texto: string
  rota: string
}

export interface Indicador {
  id: IdIndicador
  nome: string
  situacao: SituacaoSaude
  /** A frase principal, com os números. */
  resumo: string
  /** Números e fontes que sustentam o resumo. */
  detalhes: string[]
  /** Obrigatória quando a situação não é "ok". */
  acao: AcaoSaude | null
}

export interface Saude {
  indicadores: Indicador[]
  contagem: Record<SituacaoSaude, number>
  /** Dias até a prova do plano (null sem data). */
  diasProva: number | null
}

/** Cobertura da prova com desempenho medido a partir da qual a projeção deixa de ser parcial (a mesma da Nota simulada). */
const COBERTURA_PROJECAO = 0.8

/** Limites usados nas regras, juntos para a documentação e os testes. */
export const LIMITES_SAUDE = {
  /** Questões em cada janela de 14 dias para comparar a evolução. */
  minQuestoesJanela: 20,
  /** Queda de acerto (pontos) entre as duas janelas que vira atenção e problema. */
  quedaAtencao: 0.05,
  quedaProblema: 0.1,
  /** Erros mínimos no Log para falar em concentração. */
  minErros: 20,
  /** Parte dos erros numa matéria, e quanto acima da parte das questões, que vira atenção/problema. */
  concentracaoAtencao: 0.35,
  concentracaoProblema: 0.5,
  excessoAtencao: 0.1,
  excessoProblema: 0.15,
  /** Parte dos assuntos da Zona de pontos críticos ou fracos que vira atenção e problema. */
  fracosAtencao: 0.2,
  fracosProblema: 0.4,
  /** Revisão atrasada: quantidade ou dias de atraso que vira problema. */
  revisoesProblema: 5,
  diasRevisaoProblema: 7,
  /** Desvio entre o tempo feito e o ideal de cada matéria (0 a 1). */
  desvioAtencao: 0.15,
  desvioProblema: 0.3,
  /** O ciclo precisa ter essa parte do ideal feita para o equilíbrio ser avaliado. */
  cicloMinimo: 0.25,
  /** Questões no Log abaixo disso: amostra pequena. */
  minQuestoesLog: 100,
  /** Parte das questões sem item do edital, ou dos assuntos sem incidência, que vira atenção. */
  semItemAtencao: 0.3,
  semIncidenciaAtencao: 0.5,
} as const

const L = LIMITES_SAUDE
const pct = (v: number) => `${Math.round(v * 100)}%`
const nota = (v: number) => v.toFixed(2).replace('.', ',')
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const ROTA = { importar: '/importar?ia=1', matriz: '/matriz-assuntos', recuperacao: '/recuperacao', erros: '/erros', raioX: '/raio-x' }

const todosAssuntos = (e: EstadoApp, hoje: string): { assuntos: Assunto[]; semItem: number } => {
  const mapa = [...assuntosDoEstado(e, hoje).values()]
  return { assuntos: mapa.flatMap((d) => d.assuntos), semItem: mapa.reduce((s, d) => s + d.semItem, 0) }
}

// ---------------------------------------------------------------- indicadores

function cobertura(e: EstadoApp, dias: number | null, hoje: string): Indicador {
  const nome = 'Cobertura do edital'
  if (!e.editalItens.length)
    return { id: 'cobertura', nome, situacao: 'sem-dados', resumo: 'O plano não tem itens de edital para medir a cobertura.', detalhes: [], acao: { texto: 'Montar o edital com uma IA', rota: ROTA.importar } }
  const c = contar(e.editalItens, e.edital)
  const total = e.editalItens.length
  const visto = pctVisto(c)
  // Duas medidas com nome: o que a pessoa marcou à mão e o que os registros confirmam (questões no Log, estudo, revisão).
  const r = resumoDoEdital(e.editalItens, linhasDoEdital(e, hoje))
  const detalhes = [
    `À mão: ${total - c['Não visto']} de ${total} itens marcados como vistos (${pct(visto)}); ${c.Questões} marcados como "Questões" e ${c.Revisado} como revisados.`,
    `Pelos registros: ${r.comQuestoes} itens com questões no Log, ${r.soEstudados} só estudados e ${r.aprendidos} aprendidos (${pct(r.aprendidos / total)}). Estudado não é aprendido, e questões feitas não são domínio: o grau de diagnóstico está em Domínio dos conteúdos.`,
  ]
  // Quanto mais perto da prova, mais cobertura se espera.
  const [problema, atencao] = dias !== null && dias <= 60 ? [0.5, 0.75] : dias !== null && dias <= 120 ? [0.25, 0.4] : [0, 0.2]
  const situacao: SituacaoSaude = visto < problema ? 'problema' : visto < atencao ? 'atencao' : 'ok'
  const prazo = dias === null ? '' : ` Faltam ${plural(dias, 'dia', 'dias')} para a prova.`
  return {
    id: 'cobertura',
    nome,
    situacao,
    resumo: `${pct(visto)} do edital já foi visto.${situacao === 'ok' ? '' : prazo}`,
    detalhes,
    acao: situacao === 'ok' ? null : { texto: 'Marcar o andamento no Edital', rota: '/edital' },
  }
}

function dominio(e: EstadoApp, assuntos: Assunto[], hoje: string): Indicador {
  const nome = 'Domínio dos conteúdos prioritários'
  const zona = assuntos.filter((a) => a.zona)
  if (!zona.length)
    return {
      id: 'dominio',
      nome,
      situacao: 'sem-dados',
      resumo: 'Sem Zona de pontos: o app ainda não sabe quais assuntos são prioritários.',
      detalhes: [],
      acao: { texto: 'Importar provas e edital', rota: ROTA.importar },
    }
  const diag = zona.filter((a) => a.dominio.estado !== 'Não diagnosticado')
  if (diag.length < Math.max(3, Math.ceil(zona.length * 0.3)))
    return {
      id: 'dominio',
      nome,
      situacao: 'sem-dados',
      resumo: `Só ${diag.length} de ${zona.length} assuntos da Zona de pontos têm questões suficientes para diagnóstico.`,
      detalhes: ['Um assunto só é diagnosticado com 5 questões ligadas a ele (Tec × edital).'],
      acao: { texto: 'Ligar tópicos do Tec ao edital', rota: '/equivalencias' },
    }
  const fracos = diag.filter((a) => a.dominio.estado === 'Crítico' || a.dominio.estado === 'Fraco').sort((a, b) => b.ganho - a.ganho)
  const parte = fracos.length / diag.length
  const situacao: SituacaoSaude = parte >= L.fracosProblema ? 'problema' : parte >= L.fracosAtencao ? 'atencao' : 'ok'
  const planos = planosDeRecuperacao(e, hoje).filter((p) => !p.recusado).length
  return {
    id: 'dominio',
    nome,
    situacao,
    resumo: `${fracos.length} de ${diag.length} assuntos diagnosticados da Zona de pontos estão críticos ou fracos (${pct(parte)}).`,
    detalhes: [
      ...fracos.slice(0, 3).map((a) => `${a.item}: ${pct(a.dominio.estimado)} estimado em ${a.dominio.resolvidas} questões${a.dominio.provisorio ? ' (provisório)' : ''}.`),
      ...(diag.length < zona.length ? [`${zona.length - diag.length} assuntos da Zona ainda sem diagnóstico.`] : []),
    ],
    acao: situacao === 'ok' ? null : planos ? { texto: 'Seguir os planos de recuperação', rota: ROTA.recuperacao } : { texto: 'Ver a Matriz de assuntos', rota: ROTA.matriz },
  }
}

const somaLog = (e: EstadoApp, de: string, ate: string) => {
  let r = 0
  let a = 0
  for (const l of e.log) if (l.data >= de && l.data <= ate && l.resolvidas > 0) ((r += l.resolvidas), (a += l.acertos))
  return { r, a }
}
const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

function evolucao(e: EstadoApp, hoje: string): Indicador {
  const nome = 'Evolução do desempenho'
  const atual = somaLog(e, somaDias(hoje, -13), hoje)
  const antes = somaLog(e, somaDias(hoje, -27), somaDias(hoje, -14))
  if (atual.r < L.minQuestoesJanela || antes.r < L.minQuestoesJanela)
    return {
      id: 'evolucao',
      nome,
      situacao: 'sem-dados',
      resumo: `Poucas questões para comparar: ${atual.r} nos últimos 14 dias e ${antes.r} nos 14 anteriores (precisa de ${L.minQuestoesJanela} em cada).`,
      detalhes: [],
      acao: { texto: 'Lançar as questões feitas', rota: '/registrar' },
    }
  const pa = atual.a / atual.r
  const pb = antes.a / antes.r
  const delta = pa - pb
  const situacao: SituacaoSaude = delta <= -L.quedaProblema ? 'problema' : delta <= -L.quedaAtencao ? 'atencao' : 'ok'
  const sinal = delta > 0.005 ? 'subiu' : delta < -0.005 ? 'caiu' : 'ficou igual'
  return {
    id: 'evolucao',
    nome,
    situacao,
    resumo: `O acerto ${sinal}${Math.abs(delta) > 0.005 ? ` ${plural(Math.max(1, Math.abs(Math.round(pa * 100) - Math.round(pb * 100))), 'ponto percentual', 'pontos percentuais')}` : ''}: ${pct(pa)} nos últimos 14 dias contra ${pct(pb)} nos 14 anteriores.`,
    detalhes: [`Amostras: ${atual.r} e ${antes.r} questões. Mudança de matérias ou de nível das questões pode distorcer a comparação.`],
    acao: situacao === 'ok' ? null : { texto: 'Ver os tópicos no Raio-X', rota: ROTA.raioX },
  }
}

function negligencia(e: EstadoApp, hoje: string): Indicador {
  const nome = 'Risco de negligência de matérias'
  const linhas = linhasDoGiro(e)
  if (!linhas.length)
    return { id: 'negligencia', nome, situacao: 'sem-dados', resumo: 'O plano não tem matérias no ciclo.', detalhes: [], acao: { texto: 'Configurar as matérias', rota: '/configuracao' } }
  const lista = materiasEmAtencao(ritmoDasMaterias(e, linhas, hoje))
  const paradas = lista.filter((r) => r.parada)
  const situacao: SituacaoSaude = paradas.length >= 3 ? 'problema' : lista.length ? 'atencao' : 'ok'
  return {
    id: 'negligencia',
    nome,
    situacao,
    resumo: lista.length
      ? `${plural(paradas.length, 'matéria parada', 'matérias paradas')} e ${plural(lista.length - paradas.length, 'atrás do ritmo', 'atrás do ritmo')}.`
      : 'Nenhuma matéria parada nem atrás do ritmo do ciclo.',
    detalhes: lista.slice(0, 4).map((r) => `${r.nome}: ${r.parada ? textoParada(r) : `${r.atraso} min atrás do ritmo`}.`),
    acao: lista.length ? { texto: 'Ver as matérias pedindo atenção', rota: '/atencao' } : null,
  }
}

function revisoes(e: EstadoApp, hoje: string): Indicador {
  const nome = 'Pendências de revisão'
  const g = gruposAgendadas(e, hoje)
  const atrasadas = g.atrasadas
  if (!atrasadas.length && !g.hoje.length && !g.proximas.length) {
    // Nada atrasado porque nada está agendado: isso é falta de agenda, não revisões em dia.
    const temEstudo = e.log.some((l) => l.resolvidas > 0)
    return {
      id: 'revisoes',
      nome,
      situacao: temEstudo ? 'sem-dados' : 'ok',
      resumo: temEstudo
        ? g.feitas.length
          ? 'Nenhuma revisão atrasada, mas também nenhuma agendada: sem agenda não dá para saber se o que foi estudado está sendo revisto.'
          : 'Sem agenda de revisões: nada está atrasado porque nada foi agendado.'
        : 'Nenhuma revisão atrasada.',
      detalhes: temEstudo ? ['Agende as revisões dos assuntos estudados (1, 3, 7, 15, 30, 60 e 120 dias) ou use a fila de revisão do Próximo.'] : [],
      acao: temEstudo ? { texto: 'Agendar revisões', rota: '/revisao?aba=agendadas' } : null,
    }
  }
  if (!atrasadas.length)
    return {
      id: 'revisoes',
      nome,
      situacao: 'ok',
      resumo: g.hoje.length ? `Nenhuma revisão atrasada; ${plural(g.hoje.length, 'vence hoje', 'vencem hoje')}.` : 'Nenhuma revisão atrasada.',
      detalhes: [],
      acao: null,
    }
  const maior = diasEntre(atrasadas[0].data, hoje)
  const situacao: SituacaoSaude = atrasadas.length >= L.revisoesProblema || maior >= L.diasRevisaoProblema ? 'problema' : 'atencao'
  return {
    id: 'revisoes',
    nome,
    situacao,
    resumo: `${plural(atrasadas.length, 'revisão atrasada', 'revisões atrasadas')}, a mais antiga há ${plural(maior, 'dia', 'dias')}.`,
    detalhes: ['O Próximo já reserva uma parte do dia para revisão; atrasadas entram antes das novas.'],
    acao: { texto: 'Fazer as revisões atrasadas', rota: '/revisao?aba=agendadas' },
  }
}

function erros(e: EstadoApp, hoje: string): Indicador {
  const nome = 'Concentração de erros'
  const porMateria = new Map<string, { q: number; err: number }>()
  let q = 0
  let err = 0
  for (const l of e.log) {
    if (l.resolvidas <= 0) continue
    const x = porMateria.get(l.materiaId) ?? { q: 0, err: 0 }
    x.q += l.resolvidas
    x.err += Math.max(0, l.resolvidas - l.acertos)
    porMateria.set(l.materiaId, x)
    q += l.resolvidas
    err += Math.max(0, l.resolvidas - l.acertos)
  }
  if (err < L.minErros)
    return { id: 'erros', nome, situacao: 'sem-dados', resumo: `Só ${plural(err, 'erro', 'erros')} no Log: pouco para falar em concentração (precisa de ${L.minErros}).`, detalhes: [], acao: { texto: 'Lançar as questões feitas', rota: '/registrar' } }
  const [id, topo] = [...porMateria].sort((a, b) => b[1].err - a[1].err)[0]
  const materia = e.materias.find((m) => m.id === id)?.nome ?? id
  const parteErros = topo.err / err
  const parteQuestoes = topo.q / q
  const excesso = parteErros - parteQuestoes
  const situacao: SituacaoSaude =
    parteErros >= L.concentracaoProblema && excesso >= L.excessoProblema ? 'problema' : parteErros >= L.concentracaoAtencao && excesso >= L.excessoAtencao ? 'atencao' : 'ok'
  const causas = resumoDasCausas(e, { materiaId: id })
  const detalhes = [`${materia} tem ${pct(parteErros)} dos erros e ${pct(parteQuestoes)} das questões (${topo.err} de ${err} erros).`]
  if (causas.predominante) detalhes.push(`Causa predominante marcada: ${infoDaCausa(causas.predominante, tagsDe(e)).nome.toLowerCase()}.`)
  else if (causas.semCausa > 0) detalhes.push(`${causas.semCausa} erros dela sem causa marcada.`)
  const temPlano = planosDeRecuperacao(e, hoje).some((p) => p.materiaId === id && !p.recusado)
  return {
    id: 'erros',
    nome,
    situacao,
    resumo: situacao === 'ok' ? 'Os erros estão distribuídos de acordo com as questões de cada matéria.' : `Os erros se concentram em ${materia}: ${pct(parteErros)} do total.`,
    detalhes: situacao === 'ok' ? [`A matéria com mais erros é ${materia}, ${pct(parteErros)} deles para ${pct(parteQuestoes)} das questões.`] : detalhes,
    acao: situacao === 'ok' ? null : temPlano ? { texto: `Seguir o plano de recuperação de ${materia}`, rota: ROTA.recuperacao } : { texto: 'Marcar a causa dos erros', rota: ROTA.erros },
  }
}

function projecao(e: EstadoApp, hoje: string): Indicador {
  const nome = 'Projeção de pontuação'
  const p = projetarNota(e, hoje)
  if (!p) return { id: 'projecao', nome, situacao: 'sem-dados', resumo: 'A prova ainda não tem blocos configurados para projetar a nota.', detalhes: [], acao: { texto: 'Configurar a Nota simulada', rota: '/nota-simulada' } }
  if (p.provisoria || p.cenarios.every((c) => c.nota === null))
    return {
      id: 'projecao',
      nome,
      situacao: 'sem-dados',
      resumo: `Projeção provisória: ${p.resolvidas} questões e ${pct(p.cobertura)} da prova com desempenho medido${e.notaSimulada?.acertoDe === 'tudo' ? '' : ', só com as questões do ciclo atual (na Nota simulada dá para contar todo o histórico)'}.`,
      detalhes: p.semDados.length ? [`Sem questões em: ${p.semDados.slice(0, 5).join(', ')}.`] : [],
      acao: { texto: 'Lançar questões das matérias sem dados', rota: '/registrar' },
    }
  const [cons, inter, otim] = p.cenarios
  const corte = inter.res.corte
  const faixa = `conservador ${nota(cons.nota ?? 0)}, intermediário ${nota(inter.nota ?? 0)}, otimista ${nota(otim.nota ?? 0)}`
  const abaixo = (s: string) => s === 'abaixo' || s === 'eliminado-bloco'
  let situacao: SituacaoSaude = 'ok'
  let resumo = `Nota projetada ${nota(inter.nota ?? 0)} (${faixa}).`
  if (inter.res.situacao === 'eliminado-bloco') {
    situacao = 'problema'
    resumo = `Há bloco abaixo da nota mínima no cenário intermediário: ${inter.blocosAbaixo.join(', ')}.`
  } else if (inter.res.situacao === 'abaixo') {
    situacao = abaixo(otim.res.situacao) ? 'problema' : 'atencao'
    resumo = `Nota projetada ${nota(inter.nota ?? 0)} abaixo do corte de ${nota(corte ?? 0)} (${faixa}).`
  } else if (abaixo(cons.res.situacao)) {
    situacao = 'atencao'
    resumo = `Só o cenário conservador fica abaixo do corte (${faixa}).`
  }
  const topo = assuntosQueMaisElevam(e, hoje, 3)
  // Sem cobertura suficiente ou com regras/quadro por conferir, a projeção é parcial: nunca "em dia".
  const motivosParcial: string[] = []
  if (p.cobertura < COBERTURA_PROJECAO) motivosParcial.push(`só ${pct(p.cobertura)} das questões da prova têm desempenho medido (a leitura conclusiva pede ${pct(COBERTURA_PROJECAO)})`)
  for (const c of concursosDoPlano(e)) {
    const n = notaDoConcurso(e, c, hoje)
    if (n.leitura === 'conflito') motivosParcial.push(`${c}: nota indisponível, o quadro de questões não fecha com o total oficial (${n.motivoParcial[0]})`)
    if (n.leitura === 'parcial') for (const m of n.motivoParcial.filter((x) => !/Só \d+%/.test(x))) if (!motivosParcial.includes(`${c}: ${m}`)) motivosParcial.push(`${c}: ${m}`)
  }
  if (situacao === 'ok' && motivosParcial.length) {
    situacao = 'parcial'
    resumo = `Projeção parcial: ${nota(inter.nota ?? 0)} no cenário intermediário (${faixa}), mas ${motivosParcial[0]}. Não dá para dizer que a nota está em dia.`
  }
  return {
    id: 'projecao',
    nome,
    situacao,
    resumo,
    detalhes: [
      `Completude dos dados (${p.confianca}): ${p.resolvidas} questões, ${pct(p.cobertura)} da prova medida. É quanto da base existe, não uma probabilidade de aprovação; os cenários são estimativas.`,
      ...motivosParcial.slice(situacao === 'parcial' ? 1 : 0).map((m) => `Também: ${m}.`),
      ...(topo.length ? [`Maior ganho possível: ${topo.map((a) => a.item).join('; ')}.`] : []),
    ],
    acao: situacao === 'ok' ? null : situacao === 'parcial' ? { texto: 'Completar a Nota simulada', rota: '/nota-simulada' } : { texto: 'Ver o que mais eleva a nota', rota: '/nota-simulada' },
  }
}

function ciclo(e: EstadoApp, hoje: string): Indicador {
  const nome = 'Equilíbrio do ciclo'
  const linhas = linhasDoGiro(e)
  const feito = linhas.reduce((s, l) => s + l.minutos, 0)
  const ideal = linhas.reduce((s, l) => s + l.metas.ideal, 0)
  if (!linhas.length || ideal <= 0 || feito < ideal * L.cicloMinimo * Math.min(1, Math.max(0.5, fracaoDoGiro(e.giro.inicio, hoje))))
    return { id: 'ciclo', nome, situacao: 'sem-dados', resumo: 'O ciclo está no começo: ainda há pouco tempo registrado para avaliar o equilíbrio.', detalhes: [], acao: null }
  const desvio = linhas.reduce((s, l) => s + Math.abs(l.minutos / feito - l.metas.ideal / ideal), 0) / 2
  const acima = linhas.filter((l) => l.minutos > l.metas.maximo)
  const situacao: SituacaoSaude = desvio >= L.desvioProblema && acima.length ? 'problema' : desvio >= L.desvioAtencao || acima.length ? 'atencao' : 'ok'
  const maisSobra = [...linhas].sort((a, b) => b.minutos / feito - b.metas.ideal / ideal - (a.minutos / feito - a.metas.ideal / ideal))[0]
  return {
    id: 'ciclo',
    nome,
    situacao,
    resumo: situacao === 'ok' ? `O tempo está distribuído como o ideal do ciclo (desvio de ${pct(desvio)}).` : `O tempo está ${pct(desvio)} fora da proporção do ideal${acima.length ? `, com ${plural(acima.length, 'matéria acima do máximo', 'matérias acima do máximo')}` : ''}.`,
    detalhes: [
      ...acima.slice(0, 3).map((l) => `${l.materia.nome}: ${l.minutos} min, o máximo é ${l.metas.maximo} min.`),
      ...(situacao !== 'ok' ? [`Mais acima da proporção: ${maisSobra.materia.nome}.`] : []),
      'Desvio = metade da soma das diferenças entre a parte do tempo feito e a parte do ideal de cada matéria.',
    ],
    acao: situacao === 'ok' ? null : { texto: 'Ver o ciclo', rota: '/giro' },
  }
}

function dados(e: EstadoApp, assuntos: Assunto[], hoje: string): Indicador {
  const nome = 'Qualidade e suficiência dos dados'
  const falhas: { nivel: 'problema' | 'atencao'; texto: string; acao: AcaoSaude }[] = []
  const total = e.log.reduce((s, l) => s + Math.max(0, l.resolvidas), 0)
  if (!e.editalItens.length) falhas.push({ nivel: 'problema', texto: 'Nenhum item de edital: sem ele não há domínio por assunto nem incidência.', acao: { texto: 'Montar o edital com uma IA', rota: ROTA.importar } })
  else {
    const semIncid = assuntos.filter((a) => a.incidencia.desconhecida).length
    if (assuntos.length && semIncid / assuntos.length >= L.semIncidenciaAtencao)
      falhas.push({ nivel: 'atencao', texto: `${semIncid} de ${assuntos.length} assuntos sem incidência nem relevância: a prioridade usa só o domínio.`, acao: { texto: 'Importar as provas anteriores', rota: '/central' } })
    // Mesmo cálculo e mesmo denominador da tela Tec × edital: questões de matérias com edital, sem as marcadas fora do escopo.
    const v = pendenciasDoTec(e, hoje)
    const noEscopo = v.totalQuestoes - v.foraDoEscopo
    if (noEscopo > 0 && v.pendentes / noEscopo >= L.semItemAtencao)
      falhas.push({ nivel: 'atencao', texto: `${pct(v.pendentes / noEscopo)} das questões no escopo do edital estão em tópicos sem item ligado e ficam fora do domínio por assunto (${v.vinculadas} de ${noEscopo} ligadas, ${v.confirmadas} confirmadas e ${v.sugeridas} só sugeridas${v.foraDoEscopo ? `; ${v.foraDoEscopo} fora do escopo não contam` : ''}).`, acao: { texto: 'Ligar tópicos em Tec × edital', rota: '/equivalencias' } })
  }
  if (total < L.minQuestoesLog) falhas.push({ nivel: 'atencao', texto: `${plural(total, 'questão registrada', 'questões registradas')}: abaixo de ${L.minQuestoesLog}, as estimativas ficam provisórias.`, acao: { texto: 'Lançar as questões feitas', rota: '/registrar' } })
  falhas.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'problema' ? -1 : 1))
  const diag = assuntos.filter((a) => a.dominio.estado !== 'Não diagnosticado').length
  const base = assuntos.length ? [`${diag} de ${assuntos.length} assuntos já diagnosticados; ${plural(total, 'questão', 'questões')} no Log.`] : [`${plural(total, 'questão', 'questões')} no Log.`]
  if (!falhas.length) return { id: 'dados', nome, situacao: 'ok', resumo: 'Há dados suficientes para as estimativas do app.', detalhes: base, acao: null }
  return { id: 'dados', nome, situacao: falhas[0].nivel, resumo: falhas[0].texto, detalhes: [...falhas.slice(1).map((f) => f.texto), ...base], acao: falhas[0].acao }
}

function tempo(e: EstadoApp, hoje: string): Indicador {
  const nome = 'Tempo até a prova'
  const t = tempoAteProva(e, hoje)
  if (!t) return { id: 'tempo', nome, situacao: 'sem-dados', resumo: 'Sem prova com data neste plano: não há como comparar o tempo livre com o que falta.', detalhes: [], acao: { texto: 'Marcar a data da prova', rota: '/configuracao' } }
  const detalhes = [
    `Tempo livre da rotina até a véspera: ${fmtMin(t.disponivel)} em ${t.diasComTempo} ${t.diasComTempo === 1 ? 'dia' : 'dias'} (horas de cada dia, pausas e o que já foi registrado hoje).`,
    ...(t.ciclosQueCabem !== null ? [`Daria para fechar cerca de ${String(t.ciclosQueCabem).replace('.', ',')} Ciclos no ritmo ideal (${fmtMin(t.minutosDoCiclo)} cada).`] : []),
    ...t.frases,
  ]
  const desconhecidos = t.cobertura.assuntosDesconhecidos
  const parcial = t.cabe && (desconhecidos > 0 || t.incompleto)
  const estimado = fmtMin(t.necessario)
  const partes: string[] = []
  if (t.cobertura.semEstimativa > 0) partes.push(`${plural(t.cobertura.semEstimativa, 'item sem duração estimada', 'itens sem duração estimada')} (faixa de ${fmtMin(t.faixaNecessario.min)} a ${fmtMin(t.faixaNecessario.max)} só para eles, com palpite de 30 min cada)`)
  if (desconhecidos > 0) partes.push(`${plural(desconhecidos, 'assunto sem diagnóstico', 'assuntos sem diagnóstico')} sem estimativa nenhuma, fora de qualquer faixa`)
  return {
    id: 'tempo',
    nome,
    situacao: !t.cabe ? 'atencao' : parcial ? 'parcial' : 'ok',
    resumo: !t.cabe
      ? `Faltam ${fmtMin(t.necessario - t.disponivel)} para o que está pendente. Dá para priorizar, veja abaixo.`
      : parcial
        ? `Tempo parcial: as pendências já estimadas (${estimado}) cabem em ${fmtMin(t.disponivel)} livres, mas ${partes.join(' e ')}. Ainda não dá para dizer que tudo cabe.`
        : `O tempo cobre as pendências: ${estimado} para ${fmtMin(t.disponivel)} livres.`,
    detalhes: [
      `Pendências estimadas: ${estimado}. ${parcial ? `Desconhecidas: ${desconhecidos > 0 ? plural(desconhecidos, 'assunto', 'assuntos') + ' sem diagnóstico' : 'nenhuma por diagnóstico'}${t.cobertura.semEstimativa > 0 ? `; ${plural(t.cobertura.semEstimativa, 'item', 'itens')} sem duração` : ''}.` : ''}`.trim(),
      ...detalhes,
    ],
    acao: !t.cabe ? { texto: 'Ajustar as horas da rotina', rota: '/configuracao' } : parcial && desconhecidos > 0 ? { texto: 'Fazer o diagnóstico dos assuntos', rota: ROTA.matriz } : parcial ? { texto: 'Registrar um simulado', rota: '/simulados' } : null,
  }
}

const PESO: Record<SituacaoSaude, number> = { problema: 0, atencao: 1, parcial: 2, 'sem-dados': 3, ok: 4 }

/** Todos os indicadores, dos que mais pedem ação para os que estão em dia. */
export function saudeDaPreparacao(e: EstadoApp, hoje: string): Saude {
  const { assuntos } = todosAssuntos(e, hoje)
  const prova = proximaProva(e, hoje)
  const lista = [
    cobertura(e, prova?.dias ?? null, hoje),
    dominio(e, assuntos, hoje),
    evolucao(e, hoje),
    negligencia(e, hoje),
    revisoes(e, hoje),
    erros(e, hoje),
    projecao(e, hoje),
    ciclo(e, hoje),
    tempo(e, hoje),
    dados(e, assuntos, hoje),
  ]
  const indicadores = lista.map((i, n) => ({ i, n })).sort((a, b) => PESO[a.i.situacao] - PESO[b.i.situacao] || a.n - b.n).map((x) => x.i)
  const contagem: Record<SituacaoSaude, number> = { problema: 0, atencao: 0, parcial: 0, 'sem-dados': 0, ok: 0 }
  for (const i of indicadores) contagem[i.situacao]++
  return { indicadores, contagem, diasProva: prova?.dias ?? null }
}
