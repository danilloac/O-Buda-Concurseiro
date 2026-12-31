import { diasEntre } from './datas'
import { comIncidenciaVigente } from './incidencia'
import { juntarSinais, mediaSegPorQuestao, minutosDeQuestoesPorDia, retencaoDeLinhas, velocidadeDe } from './sinaisDominio'
import {
  dominioDeContagens,
  pesosDoDiagnostico,
  ESFORCO_MINIMO_MIN,
  pesosNaProva,
  somarNaContagem,
  type ContagemQuestoes,
  type Dominio,
} from './dominioMateria'
import { chavePonte, ligacaoDaArvore } from './fontes/ligacaoArvore'
import { candidatosDoTopico, normalizarTexto, resolvedorDeEquivalencias, topicosDoTec } from './equivalencia'
import { linhasDoGiro } from './giro'
import { faixaDoItem, type Faixa } from './importacao'
import { partesDosItens } from './incidencia'
import { beneficiosIndiretos } from './prerequisitos'
import { diasAteProva, fatorDePrioridade, VERSAO_PRIORIDADE, pesosDe, temCriterioAtivo, frasesDosCriterios, type FatorPrioridade } from './prioridade'
import { mapaDoEstado, type FonteTopicos } from './mapaPontos'
import { concursosVivos, estadoDoConcurso } from './quadroConcurso'
import { custoDoAssunto, retornoPorHora } from './custoIntervencao'
import { capturaDaIntervencao, fraseDoGanhoProvavel, type CapturaDaIntervencao } from './ganhoProvavel'
import type { EstadoApp, ItemEdital } from './tipos'
import { fraseDaTendencia, tendenciaDoPlano } from './tendenciaPlano'
import type { TendenciaDoAssunto } from './tendencia'

/**
 * Domínio, confiança e ganho de pontos por hora por assunto (item do edital).
 *
 * Reaproveita o que já existe, sem conta paralela:
 *  - o domínio é a mesma conta da matéria (dominioDeContagens), só que sobre as questões do assunto;
 *  - as questões do Log chegam ao item do edital pela equivalência Tec × edital;
 *  - a incidência de cada item (parte da matéria) vem do edital importado (questões contadas nas provas
 *    anteriores ou relevância), e a Zona de pontos é a de Pontos da prova;
 *  - o valor da questão na nota é o da Nota simulada.
 *
 * Ganho do assunto = questões esperadas dele na prova × quanto falta para a meta de acerto × valor da questão.
 * Retorno por hora = ganho ÷ horas até reavaliar (uma sessão de teoria + as inéditas da reavaliação, ver custoIntervencao.ts).
 * A fatia do tempo ideal da matéria no ciclo (`horas`) é só a cota de agenda do assunto e não entra nesse divisor.
 * É estimativa: com poucas questões o domínio é provisório, e sem incidência o ganho só leva em conta o domínio.
 */

export interface IncidenciaAssunto {
  fonte: FonteTopicos
  /** Parte do assunto dentro da matéria (0 a 1). Sem dado de incidência, a divisão é por igual. */
  parte: number
  /** Questões contadas nas provas anteriores (0 sem contagem). */
  contadas: number
  /** Questões esperadas do assunto na prova (null se a matéria não está na prova objetiva). */
  esperado: number | null
  /** Sem contagem nem relevância: a incidência não é conhecida. */
  desconhecida: boolean
}

export interface Assunto {
  materiaId: string
  n: number
  item: string
  nivel: number
  incidencia: IncidenciaAssunto
  faixa: Faixa
  dominio: Dominio
  /** Quanto a nota final sobe se o assunto chegar à meta de acerto. */
  ganho: number
  /** Cota de agenda, em horas: a fatia do tempo ideal da matéria no ciclo. Só dimensiona a sessão; NÃO entra no retorno por hora. */
  horas: number
  /** Horas estimadas até reavaliar: sessão de teoria + inéditas da reavaliação. É o divisor do retorno por hora. */
  horasAteReavaliar: number
  /** Custo de reavaliar: as questões inéditas que provam que o ganho veio (10, ou 15 se o assunto está crítico), em horas. */
  custoReavaliacao: number
  /** Pontos de nota por hora (ganho ÷ horas até reavaliar). Estimativa, não garantia. */
  porHora: number
  /** Faixa do ganho por hora: o domínio estimado varia com a confiança (±5, ±10 ou ±20 pontos); pior e melhor caso. */
  porHoraFaixa: { min: number; max: number }
  /** Fração do ganho potencial que a intervenção costuma fechar (provisória ou calibrada). O ganho provável é ganho × central; não entra na ordem. */
  captura: CapturaDaIntervencao
  /** Versão da fórmula de prioridade que gerou os números (para auditar). */
  versaoCalculo: string
  /** Ajuste dos critérios de prioridade de Ajustes (1 = nenhum). A ordem dos assuntos usa porHora × fator (ver pontuacao). */
  fator: number
  criterios?: FatorPrioridade
  /** Questões do assunto que chegaram por ligação só sugerida pelo app (nenhuma confirmação) e, entre elas, de confiança baixa. */
  ligacao: { total: number; sugeridas: number; baixa: number }
  /** Está na Zona de pontos (os tópicos que juntos valem metade da prova). */
  zona: boolean
  /** Recomendação provisória: poucas questões ou incidência desconhecida. */
  provisorio: boolean
  /** Sem número confiável de questões da matéria na prova: 'conflito' (quadro contradiz o total oficial) ou 'sem-total'. Ganho e retorno por hora ficam indisponíveis. */
  indisponivel?: 'conflito' | 'sem-total'
  /** Tópicos do Tec ligados a este item e usados na conta. */
  topicosTec: string[]
  /** Outros concursos em foco em que este assunto também cai (ver multiConcurso). Ausente = só neste plano. */
  serve?: string[]
  /** Tendência do assunto nas provas (série por ano, janelas, força e confiança). Ausente = sem provas com total. */
  tendencia?: TendenciaDoAssunto
  /** Frase pronta do "Por que esta?" sobre a tendência (ou o assunto novo). */
  fraseTendencia?: string
  /** Nomes do Tec ligados a este item (com ou sem questões feitas). Vazio = nenhum tópico do Tec foi ligado a ele. */
  tecNomes?: string[]
  /**
   * Onde o item está em relação ao Tec: 'ligado' (há tópico do Tec ligado), 'provavel' (nenhum ligado, mas há tópico do Tec que parece ser ele),
   * 'ausente' (árvore do Tec importada e completa, sem nenhum nó parecido) ou 'desconhecido' (nenhum ligado e o app não conhece a árvore: pode existir no Tec e nunca ter sido feito).
   */
  situacaoTec?: 'ligado' | 'provavel' | 'ausente' | 'desconhecido'
  /** Só 'ausente' e sem questões: com esse nome do edital o Tec não tem o que dar até alguém ligar. Só 'ausente' é rebaixado na sugestão. */
  semEquivalenteTec?: boolean
  /** Estudado por fora do Tec (videoaula, PDF): sessões de aula/áudio registradas com o nome deste assunto. */
  estudadoFora?: { minutos: number; ultimo: string; recente: boolean; /** Data da próxima revisão agendada deste assunto (lembrete de estudo por fora). Ausente = nenhum lembrete. */ proximaRevisao?: string }
  /** Tópicos do Tec (soltos com questões, ou nós da árvore importada) que parecem ser este item e ainda não estão ligados a ele. */
  candidatosTec?: string[]
  /** Entrou no edital por retificação e nenhuma prova o cobrou: previsão provisória e diagnóstico reservado. */
  novo?: boolean
}

export interface AssuntosDaMateria {
  materiaId: string
  assuntos: Assunto[]
  /** Questões do Log em tópicos do Tec sem item no edital: ficam de fora da conta por assunto. */
  semItem: number
  /** Tópicos do Tec sem item no edital. */
  topicosSemItem: string[]
}

/** Parte das questões do assunto vinda de ligação de confiança baixa a partir da qual o assunto fica provisório e não conta como aprendido. */
export const LIMITE_LIGACAO_BAIXA = 0.5

const chave = (materia: string, texto: string) => `${materia}|${texto}`

/** Pontuação usada para ordenar: pontos por hora ajustados pelos critérios de Ajustes (sem critério ativo, igual a porHora). */
export const pontuacao = (a: Pick<Assunto, 'porHora' | 'fator'>): number => a.porHora * (a.fator ?? 1)

/**
 * Assuntos de todas as matérias com edital, na ordem do edital.
 *
 * Plano com dois ou mais concursos e quadro preenchido para algum: o ganho do assunto é a soma do ganho dele em cada
 * concurso onde ele cai (com o quadro, a regra e o peso de cada um); o esforço é contado uma vez, porque estudar o assunto
 * serve a todos. Assunto que só cai em concurso já concluído sai das prioridades (o histórico dele fica).
 * Sem quadro preenchido, a conta é a de sempre, com o quadro único do plano.
 */
export function assuntosDoEstado(e: EstadoApp, hoje: string): Map<string, AssuntosDaMateria> {
  const vivos = concursosVivos(e, hoje)
  const base = assuntosDoPlano(e, hoje)
  if (!vivos) return base
  const porConcurso = vivos.filter((c) => c.peso > 0).map((c) => ({ ...c, mapa: assuntosDoPlano(estadoDoConcurso(e, c.nome, hoje), hoje) }))
  const ganhoDe = new Map<string, { ganho: number; concursos: string[]; q: number; pesoQ: number }>()
  for (const c of porConcurso)
    for (const d of c.mapa.values())
      for (const a of d.assuntos) {
        const x = ganhoDe.get(`${a.materiaId}|${a.n}`) ?? { ganho: 0, concursos: [], q: 0, pesoQ: 0 }
        x.ganho += a.ganho * c.peso
        // Mesma base da matéria: média das questões esperadas nos concursos, ponderada pelo peso de cada um.
        if (a.incidencia.esperado !== null) {
          x.q += a.incidencia.esperado * c.peso
          x.pesoQ += c.peso
        }
        x.concursos.push(c.nome)
        ganhoDe.set(`${a.materiaId}|${a.n}`, x)
      }
  const out = new Map<string, AssuntosDaMateria>()
  for (const [id, d] of base) {
    const assuntos: Assunto[] = []
    for (const a of d.assuntos) {
      const x = ganhoDe.get(`${a.materiaId}|${a.n}`)
      if (!x) continue // só cai em concurso concluído (ou em nenhum vivo): sai das prioridades
      const serve = x.concursos.length > 1 ? x.concursos : undefined
      const f = a.porHora > 0 && a.ganho > 0 ? x.ganho / a.ganho : x.ganho > 0 ? 0 : 0
      assuntos.push({ ...a, incidencia: x.pesoQ > 0 ? { ...a.incidencia, esperado: x.q / x.pesoQ } : a.incidencia, ganho: x.ganho, porHora: retornoPorHora(x.ganho, a.horasAteReavaliar), porHoraFaixa: { min: a.porHoraFaixa.min * f, max: a.porHoraFaixa.max * f }, ...(serve ? { serve } : {}) })
    }
    if (assuntos.length) out.set(id, { ...d, assuntos })
  }
  return out
}

/** Nomes dos nós das árvores do Tec importadas e ativas (Central de Fontes). Vazio = o app não conhece a árvore. */
export function nomesDaArvoreTec(e: Pick<EstadoApp, 'fontes'>): string[] {
  const nomes = new Set<string>()
  for (const i of e.fontes?.instantaneos ?? []) if (i.ativo) for (const n of i.nos) if (n.nivel > 0 && !n.semClassificacao) nomes.add(n.nome)
  return [...nomes]
}

/** Dias em que um assunto estudado por fora sem questões deixa de ser a primeira sugestão. */
export const DIAS_ESTUDO_FORA = 14

/** Estudo por fora do Tec do assunto: sessões de aula/áudio da matéria cujo tópico é o nome do item no edital. */
export function estudoForaDoItem(e: Pick<EstadoApp, 'sessoes' | 'agendadas'>, materiaId: string, item: string, hoje: string): Assunto['estudadoFora'] {
  const alvo = normalizarTexto(item)
  let minutos = 0
  let ultimo = ''
  for (const s of e.sessoes) {
    if (s.frente !== 'aula' || s.materiaId !== materiaId || normalizarTexto(s.topico) !== alvo) continue
    minutos += s.minutos
    if (s.data > ultimo) ultimo = s.data
  }
  if (!(minutos > 0 && ultimo)) return undefined
  // O lembrete é a revisão agendada do app (1, 7, 30, 60 dias, ajustada ao desempenho) com o nome do assunto como tópico.
  const proximas = (e.agendadas ?? []).filter((r) => r.status === 'pendente' && r.materiaId === materiaId && normalizarTexto(r.topico) === alvo).map((r) => r.data).sort()
  return { minutos, ultimo, recente: diasEntre(ultimo, hoje) < DIAS_ESTUDO_FORA, ...(proximas.length ? { proximaRevisao: proximas[0] } : {}) }
}

/** Situação do item em relação ao Tec. Só rebaixa ('ausente') quando o app conhece a árvore completa e nada nela se parece com o item. */
function situacaoDoItem(ligados: number, resolvidas: number, candidatos: () => string[], temArvore: boolean): Pick<Assunto, 'situacaoTec' | 'semEquivalenteTec' | 'candidatosTec'> {
  if (ligados > 0 || resolvidas > 0) return { situacaoTec: 'ligado' }
  const c = candidatos()
  if (c.length) return { situacaoTec: 'provavel', candidatosTec: c }
  return temArvore ? { situacaoTec: 'ausente', semEquivalenteTec: true } : { situacaoTec: 'desconhecido' }
}

export function assuntosDoPlano(estadoBruto: EstadoApp, hoje: string): Map<string, AssuntosDaMateria> {
  // A incidência por assunto vem da fonte única (as provas, pelo critério e pela data de hoje), não da foto gravada nos itens.
  const e = comIncidenciaVigente(estadoBruto, hoje)
  const resolver = resolvedorDeEquivalencias(e)
  const meta = e.parametros.metaAcerto
  const naProva = pesosNaProva(e, hoje)
  const linhas = linhasDoGiro(e)
  const mapa = mapaDoEstado(e, hoje)
  const tend = tendenciaDoPlano(e, hoje)
  const zona = new Map<string, boolean>()
  for (const m of mapa.materias) for (const t of m.topicos) zona.set(chave(m.nome, t.texto), t.dinheiro)

  const pesosLog = pesosDoDiagnostico(e.parametros)
  const pesos = pesosDe(e)
  const ativo = temCriterioAtivo(e)
  const diasProva = ativo ? diasAteProva(e, hoje) : null
  const recorrentes = new Map<number, number>()
  if (ativo)
    for (const t of e.errosTec?.topicos ?? []) {
      const n = resolver(t.materiaId, t.topico).item?.n
      if (n !== undefined && t.recorrentes > 0) recorrentes.set(n, (recorrentes.get(n) ?? 0) + t.recorrentes)
    }
  const minutosPorDia = minutosDeQuestoesPorDia(e)
  const mediaSeg = mediaSegPorQuestao(e)
  const captura = capturaDaIntervencao(e)
  // Árvore do Tec importada: nós ligados a cada item (por decisão, equivalência ou nome) e nós que aguardam decisão.
  const arvore = ligacaoDaArvore(e, hoje)
  const arvoreCompleta = arvore.completa
  const out = new Map<string, AssuntosDaMateria>()
  for (const m of e.materias) {
    const itens = e.editalItens.filter((i) => i.materiaId === m.id)
    if (!itens.length) continue
    // Questões do Log por item do edital (pelo Tec × edital).
    const contagens = new Map<number, { c: ContagemQuestoes; topicos: Set<string>; linhas: { data: string; resolvidas: number; acertos: number }[]; sugeridas: number; baixa: number }>()
    const itensDoDia = new Map<string, Set<string>>()
    const questoesDoDia = new Map<string, Map<number, number>>()
    const soltos = new Set<string>()
    let semItem = 0
    const { fonte, partes } = partesDosItens(itens)
    const parteDe = new Map(itens.map((i, k) => [i.n, partes[k]]))
    // externo: questões registradas em outra matéria e ligadas a este assunto à mão; contam no assunto, mas não entram no tempo/velocidade do dia da matéria.
    const acumula = (n: number, l: Parameters<typeof somarNaContagem>[1], topico: string, eq?: { origem: string; confianca?: string }, externo = false) => {
      const x = contagens.get(n) ?? { c: { resolvidas: 0, acertos: 0, rec: 0, acRec: 0, ultimo: null }, topicos: new Set<string>(), linhas: [], sugeridas: 0, baixa: 0 }
      // Ligação que só o app sugeriu (ninguém confirmou) não vira domínio confirmado: as questões ficam contadas à parte.
      if (eq?.origem === 'auto') {
        x.sugeridas += l.resolvidas
        if (eq.confianca === 'baixa') x.baixa += l.resolvidas
      }
      somarNaContagem(x.c, l, hoje, pesosLog)
      x.linhas.push({ data: l.data, resolvidas: l.resolvidas, acertos: l.acertos })
      if (externo) {
        const marcados = itensDoDia.get(l.data) ?? new Set<string>()
        marcados.add('solto')
        itensDoDia.set(l.data, marcados)
      } else {
        const dia = questoesDoDia.get(l.data) ?? new Map<number, number>()
        dia.set(n, (dia.get(n) ?? 0) + l.resolvidas)
        questoesDoDia.set(l.data, dia)
      }
      x.topicos.add(topico)
      contagens.set(n, x)
    }
    for (const l of e.log) {
      if (l.resolvidas <= 0) continue
      const propria = l.materiaId === m.id
      let eq = resolver(l.materiaId, l.topico)
      // Nó da árvore do Tec ligado a um item na Central de Fontes: o tópico do Log de mesmo nome mede esse item (sem equivalência própria).
      if (!eq.item && !eq.foraDoEscopo && !eq.rejeitada) {
        const n = arvore.pontes.get(chavePonte(l.materiaId, l.topico))
        const alvo = n !== undefined ? e.editalItens.find((i) => i.n === n) : undefined
        if (alvo) eq = { item: alvo, origem: 'manual' }
      }
      // Tópico de outra matéria ligado à mão a um assunto desta: as questões contam aqui (a conta da outra matéria não muda, cada uma
      // mede por si). Tópico desta matéria ligado a assunto de outra: mede lá, aqui só não vira pendência nem velocidade.
      if (!propria) {
        if (eq.origem === 'auto' || eq.item?.materiaId !== m.id) continue
        acumula(eq.item.n, l, l.topico.trim(), eq, true)
        continue
      }
      if (eq.item && eq.item.materiaId !== m.id) {
        itensDoDia.set(l.data, new Set(['solto']))
        continue
      }
      if (!eq.item) {
        if (eq.foraDoEscopo) {
          itensDoDia.set(l.data, new Set(['solto']))
          continue
        } // marcado como fora do edital: não é pendência
        semItem += l.resolvidas
        itensDoDia.set(l.data, new Set(['solto']))
        if (l.topico.trim()) soltos.add(l.topico.trim())
        continue
      }
      if (!eq.extras?.length) {
        acumula(eq.item.n, l, l.topico.trim(), eq)
        continue
      }
      // Tópico abrangente ligado a vários itens: as questões são divididas pela parte de cada item na matéria (ou por igual
      // sem dado de incidência). A soma das partes é a linha original: nada é contado em dobro.
      const alvos = [eq.item, ...eq.extras]
      const pesos = alvos.map((i) => parteDe.get(i.n) ?? 0)
      const total = pesos.reduce((a, b) => a + b, 0)
      alvos.forEach((i, k) => {
        const w = total > 0 ? pesos[k] / total : 1 / alvos.length
        acumula(i.n, { ...l, resolvidas: l.resolvidas * w, acertos: l.acertos * w, chutes: l.chutes === undefined ? undefined : l.chutes * w, acertosRefeitas: l.acertosRefeitas === undefined ? undefined : l.acertosRefeitas * w }, l.topico.trim(), eq)
      })
    }

    // Nomes do Tec ligados a cada item e, para os sem ligação, tópicos do Tec (soltos ou da árvore importada) que parecem ser o item.
    const tecPorItem = new Map<number, string[]>()
    const nomesLivres = new Map<string, string>() // normalizado → nome, só os que não estão ligados a nenhum item
    const ligadosNorm = new Set<string>()
    for (const t of topicosDoTec(e)) {
      const eq = resolver(t.materiaId, t.topico)
      if (t.materiaId !== m.id) {
        if (eq.origem !== 'auto' && eq.item?.materiaId === m.id) tecPorItem.set(eq.item.n, [...(tecPorItem.get(eq.item.n) ?? []), t.topico])
        continue
      }
      for (const i of [eq.item, ...(eq.extras ?? [])]) if (i && i.materiaId === m.id) tecPorItem.set(i.n, [...(tecPorItem.get(i.n) ?? []), t.topico])
      ligadosNorm.add(normalizarTexto(t.topico))
      if (!eq.item && !eq.foraDoEscopo) nomesLivres.set(normalizarTexto(t.topico), t.topico)
    }
    // Nós da árvore ligados a itens desta matéria contam como tópico do Tec ligado; os que aguardam decisão são candidatos.
    const dosItens = new Set(itens.map((i) => i.n))
    for (const [n, nomes] of arvore.mapeados) {
      if (!dosItens.has(n)) continue
      const atual = tecPorItem.get(n) ?? []
      const vistos = new Set(atual.map(normalizarTexto))
      tecPorItem.set(n, [...atual, ...nomes.filter((x) => !vistos.has(normalizarTexto(x)))])
    }
    const sugeridos = new Map<number, string[]>()
    for (const l of arvore.livres) {
      if (l.materiaPlanoId && l.materiaPlanoId !== m.id) continue
      const k = normalizarTexto(l.nome)
      if (!ligadosNorm.has(k) && !nomesLivres.has(k)) nomesLivres.set(k, l.nome)
      if (l.sugestaoN !== undefined && dosItens.has(l.sugestaoN)) sugeridos.set(l.sugestaoN, [...(sugeridos.get(l.sugestaoN) ?? []), l.nome])
    }
    const candidatosDe = (i: ItemEdital): string[] => {
      if (sugeridos.has(i.n)) return sugeridos.get(i.n)!.slice(0, 2)
      const achados: { nome: string; nota: number }[] = []
      for (const nome of nomesLivres.values()) {
        const c = candidatosDoTopico([i], nome, m.nome, 0.3, 1)[0]
        if (c && !c.versaoDiferente) achados.push({ nome, nota: c.nota })
      }
      return achados.sort((x, y) => y.nota - x.nota).slice(0, 2).map((x) => x.nome)
    }
    const comParte = partes.filter((p) => p > 0).length || itens.length
    const l = linhas.find((y) => y.materia.id === m.id)
    const horas = Math.max(ESFORCO_MINIMO_MIN, (l?.metas.ideal ?? 0) / comParte) / 60
    const peso = naProva.get(m.id)
    const porIncid = fonte === 'incidencia'

    const assuntos: Assunto[] = itens.map((i, k) => {
      const x = contagens.get(i.n)
      const base = x?.c ?? { resolvidas: 0, acertos: 0, rec: 0, acRec: 0, ultimo: null }
      // Velocidade por assunto: só dias em que todas as questões da matéria são deste assunto (senão o tempo seria dividido no chute).
      let vm = 0
      let vq = 0
      for (const [dia, por] of questoesDoDia) {
        if (por.size !== 1 || !por.has(i.n) || itensDoDia.get(dia)?.has('solto')) continue
        const t = minutosPorDia.get(`${dia}|${m.id}`)
        if (t && t > 0) {
          vm += t
          vq += por.get(i.n)!
        }
      }
      const sinais = x ? juntarSinais(retencaoDeLinhas(x.linhas), velocidadeDe(vm, vq, mediaSeg)) : undefined
      const dominio = dominioDeContagens(sinais ? { ...base, sinais } : base, meta, hoje, pesosLog)
      const parte = partes[k]
      // Assunto novo do edital (retificação) sem nenhuma prova que o cobrasse: previsão provisória, não "sem incidência".
      const semContagemNova = tend.novos.has(i.n) && !(tend.porItem.get(i.n)?.historica ?? 0)
      // Sem número confiável de questões na matéria (conflito do quadro ou sem total): esperado desconhecido (null), nunca a conta com o número em conflito.
      const indisponivel = peso?.indisponivel ?? null
      const esperado = peso && !indisponivel ? parte * peso.questoes : null
      const ganhoCom = (est: number) => (peso && esperado !== null ? esperado * Math.max(0, meta - Math.min(1, Math.max(0, est))) * peso.valorQ : 0)
      const ganho = ganhoCom(dominio.estimado)
      // Custo de reavaliação = as 10 questões inéditas do plano de recuperação (15 se crítico), as mesmas de recuperacao.ts.
      // Faixa: quanto menos confiança no domínio, mais largo o intervalo (±5 alta, ±10 média, ±20 baixa ou sem dados).
      const margem = dominio.confianca === 'alta' ? 0.05 : dominio.confianca === 'média' ? 0.1 : 0.2
      const custo = custoDoAssunto(e.parametros, dominio.estado === 'Crítico', parte)
      const custoReavaliacao = custo.reavaliacao
      const horasTotais = custo.total
      const zonaDoItem = zona.get(chave(m.nome, i.item)) ?? false
      const criterios = ativo
        ? fatorDePrioridade(
            pesos,
            { dominio, recorrentes: recorrentes.get(i.n) ?? 0, deficit: l && l.metas.ideal > 0 ? Math.max(0, 1 - l.minutos / l.metas.ideal) : null, importancia: zonaDoItem ? 1 : 0.5 },
            hoje,
            diasProva,
          )
        : undefined
      return {
        materiaId: m.id,
        n: i.n,
        item: i.item,
        nivel: i.nivel ?? 1,
        incidencia: { fonte, parte, contadas: i.incid ?? 0, esperado, desconhecida: fonte === 'igual' },
        faixa: faixaDoItem(parte, fonte !== 'igual', i.relev ?? null, i.incid ?? 0, porIncid),
        dominio,
        ganho,
        horas,
        horasAteReavaliar: horasTotais,
        custoReavaliacao,
        porHora: retornoPorHora(ganho, horasTotais),
        porHoraFaixa: { min: retornoPorHora(ganhoCom(dominio.estimado + margem), horasTotais), max: retornoPorHora(ganhoCom(dominio.estimado - margem), horasTotais) },
        captura,
        versaoCalculo: VERSAO_PRIORIDADE,
        fator: criterios?.fator ?? 1,
        criterios,
        zona: zonaDoItem,
        ...(indisponivel ? { indisponivel } : {}),
        ligacao: { total: base.resolvidas, sugeridas: x?.sugeridas ?? 0, baixa: x?.baixa ?? 0 },
        provisorio: dominio.provisorio || fonte === 'igual' || semContagemNova || ligacaoBaixaPredomina({ ligacao: { total: base.resolvidas, baixa: x?.baixa ?? 0 } }),
        topicosTec: x ? [...x.topicos] : [],
        tendencia: tend.porItem.get(i.n),
        fraseTendencia: fraseDaTendencia(tend.porItem.get(i.n), tend, semContagemNova) ?? undefined,
        novo: semContagemNova || undefined,
        tecNomes: tecPorItem.get(i.n) ?? [],
        estudadoFora: estudoForaDoItem(e, m.id, i.item, hoje),
        ...situacaoDoItem(tecPorItem.get(i.n)?.length ?? 0, dominio.resolvidas, () => candidatosDe(i), arvoreCompleta),
      }
    })
    out.set(m.id, { materiaId: m.id, assuntos, semItem, topicosSemItem: [...soltos] })
  }
  if (ativo && pesos.fundamento > 0 && e.prerequisitos?.length) aplicarFundamentos(out, e.prerequisitos, pesos.fundamento)
  return out
}

/**
 * Critério 'fundamento': assunto fraco que é base obrigatória de assuntos valiosos ganha um ajuste no fator (como os outros critérios).
 * O ganho e o retorno dos dependentes ficam como estão e nada é somado ao ganho do fundamento: só a ordem é ajustada, e no máximo em
 * `peso` (a ordem de ganho de pontos continua mandando).
 */
function aplicarFundamentos(out: Map<string, AssuntosDaMateria>, relacoes: NonNullable<EstadoApp['prerequisitos']>, peso: number): void {
  const todos = [...out.values()].flatMap((d) => d.assuntos)
  const maior = Math.max(0, ...todos.map((a) => a.ganho))
  if (maior <= 0) return
  const bens = new Map(beneficiosIndiretos(relacoes, todos.map((a) => ({ id: String(a.n), ganho: a.ganho, dominio: a.dominio.provisorio ? null : a.dominio.estimado }))).map((b) => [b.fundamento, b]))
  if (!bens.size) return
  for (const d of out.values()) {
    d.assuntos = d.assuntos.map((a) => {
      const b = bens.get(String(a.n))
      if (!b) return a
      const sit = Math.min(1, b.ganhoDestravado / maior)
      const efeito = peso * sit * (a.zona ? 1 : 0.5)
      const parcela = { id: 'fundamento' as const, nome: 'Base de assuntos valiosos', situacao: sit, peso, efeito }
      const base = a.criterios ?? { fator: a.fator ?? 1, parcelas: [] }
      return { ...a, fator: (a.fator ?? 1) + efeito, criterios: { fator: base.fator + efeito, parcelas: [...base.parcelas, parcela] } }
    })
  }
}

/**
 * O assunto da matéria que mais vale estudar agora: maior ganho por hora. Na frente Raiz só entram os assuntos
 * da raiz (que mais caem) e nos Ramos só os dos ramos; sem nenhum na parte pedida, vale a matéria toda.
 */
/** Estudado por fora há pouco e ainda sem questões: não volta sempre como "sem dados", só se não houver outro. */
const foraRecente = (a: Assunto): boolean => !!a.estudadoFora?.recente && a.dominio.resolvidas === 0

export function assuntoSugerido(d: AssuntosDaMateria | undefined, parte?: 'nucleo' | 'cauda'): Assunto | null {
  if (!d) return null
  // Reserva de diagnóstico: assunto novo ainda sem nenhuma questão registrada vem primeiro (uma passada curta dentro do tempo
  // da matéria); depois do primeiro registro ele volta a competir pelo ganho por hora como os demais.
  const diagnostico = (lista: Assunto[]) =>
    lista
      .filter((a) => a.novo && a.dominio.resolvidas === 0 && a.ganho > 0 && a.faixa !== 'fora')
      .sort((a, b) => (b.incidencia.esperado ?? 0) - (a.incidencia.esperado ?? 0) || a.n - b.n)[0]
  // Assunto sem questões e sem tópico equivalente no Tec nunca vai ter dados com esse nome: só entra se não houver outro.
  const candidatos = (lista: Assunto[]) => lista.filter((a) => a.ganho > 0 && a.faixa !== 'fora').sort((a, b) => Number(!!a.semEquivalenteTec) - Number(!!b.semEquivalenteTec) || Number(foraRecente(a)) - Number(foraRecente(b)) || pontuacao(b) - pontuacao(a) || a.dominio.estimado - b.dominio.estimado || a.n - b.n)
  const daParte = parte ? d.assuntos.filter((a) => (parte === 'nucleo' ? a.faixa !== 'cauda' : a.faixa === 'cauda')) : d.assuntos
  return diagnostico(daParte) ?? candidatos(daParte)[0] ?? diagnostico(d.assuntos) ?? candidatos(d.assuntos)[0] ?? null
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const num = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',')

/** Frase do "Por que esta?" quando o assunto cai em mais de um concurso em foco. */
export function frasesDeCompartilhado(concursos: string[] | undefined): string[] {
  if (!concursos?.length) return []
  const quem = concursos.length === 1 ? concursos[0] : `${concursos.slice(0, -1).join(', ')} e ${concursos[concursos.length - 1]}`
  return [`Este assunto também cai em ${quem}: estudar uma vez serve a todos, e o ganho de pontos dos concursos entrou na escolha.`]
}

/** Frases do "Por que esta?" sobre o assunto sugerido, com os números e a fonte. */
export function rotuloDoAssunto(a: Assunto): string[] {
  const d = a.dominio
  const out: string[] = []
  if (d.resolvidas === 0 && a.estudadoFora)
    out.push(`Assunto sugerido: ${a.item}. Você já estudou por fora do Tec (${a.estudadoFora.minutos} min, último em ${a.estudadoFora.ultimo.split('-').reverse().join('/')}), mas ainda não há questões dele no app${a.estudadoFora.proximaRevisao ? `; a próxima revisão dele é em ${a.estudadoFora.proximaRevisao.split('-').reverse().join('/')}` : ''}. Ligue a um tópico do Tec em Equivalências, ou registre questões com o nome do assunto, para medir o domínio.`)
  else if (d.resolvidas === 0 && a.situacaoTec === 'provavel')
    out.push(`Assunto sugerido: ${a.item}. Nenhum tópico do Tec está ligado a ele, mas "${(a.candidatosTec ?? []).join('" e "')}" no Tec parece ser este assunto: ligue em Equivalências para o app usar os dados do Tec. Sem questões nele, vale um diagnóstico.`)
  else if (d.resolvidas === 0 && a.situacaoTec === 'ausente')
    out.push(`Assunto sugerido: ${a.item}. A árvore do Tec importada não tem nenhum tópico parecido, então o Tec não deve ter dados com esse nome. Ligue ao tópico certo em Equivalências ou marque como fora do escopo; até lá, ele só entra se não houver outro assunto.`)
  else if (d.resolvidas === 0) out.push(`Assunto sugerido: ${a.item}. Ainda sem questões nele, então vale um diagnóstico.`)
  else
    out.push(
      `Assunto sugerido: ${a.item}. Domínio ${d.estado.toLowerCase()}: ${pct(d.observado ?? 0)} de acerto em ${d.resolvidas} questões (estimado ${pct(d.estimado)}, confiança ${d.confianca}).`,
    )
  const i = a.incidencia
  if (i.desconhecida) out.push('O edital não tem incidência nem relevância para esta matéria: o assunto foi escolhido só pelo domínio.')
  else if (i.esperado !== null)
    out.push(
      `Incidência: ${i.fonte === 'incidencia' ? `${i.contadas} questões nas provas anteriores, ` : 'pela relevância, '}${pct(i.parte)} da matéria, cerca de ${num(i.esperado, 1)} questões na prova${a.zona ? ', dentro da Zona de pontos' : ''}.`,
    )
  if (a.ganho > 0.0005)
    out.push(
      `Ganho estimado de ${num(a.ganho)} ponto na nota se chegar à meta, cerca de ${num(a.porHora)} ponto por hora do assunto (faixa de ${num(a.porHoraFaixa.min)} a ${num(a.porHoraFaixa.max)}): é o ganho dividido por cerca de ${num(a.horasAteReavaliar, 1)} h até reavaliar (teoria de ${Math.round(a.horasAteReavaliar * 60 - a.custoReavaliacao * 60)} min mais ${Math.round(a.custoReavaliacao * 60)} min de questões inéditas para confirmar o resultado, proporcional ao tamanho do assunto na matéria). O tempo ideal do ciclo é só a cota da agenda e não entra na conta. Estimativa, não garantia. Cálculo ${a.versaoCalculo}.`,
    )
  if (a.ganho > 0.0005) out.push(fraseDoGanhoProvavel(a.ganho, a.captura))
  if (a.novo && a.dominio.resolvidas === 0) out.push('Diagnóstico de assunto novo: uma passada curta de questões para saber onde você está, dentro do tempo desta matéria.')
  if (a.fraseTendencia) out.push(a.fraseTendencia)
  if (a.ligacao.sugeridas > 0)
    out.push(
      `${Math.round(a.ligacao.sugeridas)} de ${Math.round(a.ligacao.total)} questões deste assunto chegaram por ligações que o app só sugeriu${a.ligacao.baixa > 0 ? ` (${Math.round(a.ligacao.baixa)} de confiança baixa)` : ''}, sem sua confirmação${ligacaoBaixaPredomina(a) ? ': por isso o domínio é provisório e não conta como aprendido' : ''}. Confirme em Equivalências.`,
    )
  if (a.provisorio && !i.desconhecida) out.push('Assunto provisório: poucas questões registradas nele.')
  out.push(...d.ajustes)
  out.push(...frasesDosCriterios(a.criterios))
  out.push(...frasesDeCompartilhado(a.serve))
  return out
}

// ---------------------------------------------------------------- matriz incidência × domínio

export type GrupoMatriz = 'desenvolver' | 'manter' | 'condicionada' | 'reduzida' | 'diagnosticar' | 'sem-incidencia'

export interface InfoGrupo {
  id: GrupoMatriz
  nome: string
  acao: string
}

export const GRUPOS_MATRIZ: InfoGrupo[] = [
  { id: 'desenvolver', nome: 'Desenvolver', acao: 'Alta incidência e baixo domínio: prioridade de desenvolvimento.' },
  { id: 'manter', nome: 'Manter', acao: 'Alta incidência e alto domínio: manutenção estratégica, só revisão.' },
  { id: 'condicionada', nome: 'Se sobrar tempo', acao: 'Baixa incidência e baixo domínio: entra conforme o tempo disponível.' },
  { id: 'reduzida', nome: 'Manutenção leve', acao: 'Baixa incidência e alto domínio: manutenção reduzida.' },
  { id: 'diagnosticar', nome: 'Falta diagnóstico', acao: 'Tem incidência, mas ainda não há questões suficientes para saber o domínio.' },
  { id: 'sem-incidencia', nome: 'Sem incidência', acao: 'O edital não informa quanto cai: classificado só quando houver incidência ou relevância.' },
]

const DOMINIO_ALTO = new Set(['Bom', 'Dominado', 'Em manutenção'])

/** Em qual grupo da matriz o assunto cai. Incidência alta = dentro da Zona de pontos de Pontos da prova. */
export function grupoDoAssunto(a: Assunto): GrupoMatriz {
  if (a.incidencia.desconhecida) return 'sem-incidencia'
  if (a.dominio.estado === 'Não diagnosticado') return 'diagnosticar'
  const alto = DOMINIO_ALTO.has(a.dominio.estado)
  if (a.zona) return alto ? 'manter' : 'desenvolver'
  return alto ? 'reduzida' : 'condicionada'
}

export interface MatrizAssuntos {
  grupos: Record<GrupoMatriz, Assunto[]>
  total: number
  /** Questões do Log em tópicos sem item no edital (fora da matriz). */
  semItem: number
  /** Assuntos de matérias fora da prova objetiva da Nota simulada (sem ganho calculado). */
  semProva: number
}

export function matrizDeAssuntos(e: EstadoApp, hoje: string, porMateria = assuntosDoEstado(e, hoje)): MatrizAssuntos {
  const grupos: Record<GrupoMatriz, Assunto[]> = { desenvolver: [], manter: [], condicionada: [], reduzida: [], diagnosticar: [], 'sem-incidencia': [] }
  let total = 0
  let semItem = 0
  let semProva = 0
  for (const d of porMateria.values()) {
    semItem += d.semItem
    for (const a of d.assuntos) {
      total++
      if (a.incidencia.esperado === null) semProva++
      grupos[grupoDoAssunto(a)].push(a)
    }
  }
  const ordem = (a: Assunto, b: Assunto) => b.ganho - a.ganho || (b.incidencia.esperado ?? 0) - (a.incidencia.esperado ?? 0) || a.dominio.estimado - b.dominio.estimado
  for (const g of Object.values(grupos)) g.sort(ordem)
  return { grupos, total, semItem, semProva }
}

/** Dias desde o último estudo do assunto (null se nunca). */
export const diasSemEstudar = (a: Assunto, hoje: string): number | null => (a.dominio.ultimo ? diasEntre(a.dominio.ultimo, hoje) : null)

/** Aprendido: domínio confiável (não provisório) na meta de acerto. Estudado é só o status marcado no edital. */
/** Mais da metade das questões do assunto chegou por ligação de confiança baixa, que ninguém confirmou. */
export const ligacaoBaixaPredomina = (a: { ligacao: Pick<Assunto['ligacao'], 'total' | 'baixa'> }): boolean => a.ligacao.total > 0 && a.ligacao.baixa / a.ligacao.total >= LIMITE_LIGACAO_BAIXA

export const ehAprendido = (a: Assunto, meta: number): boolean => !a.dominio.provisorio && !ligacaoBaixaPredomina(a) && a.dominio.estimado >= meta

// ---------------------------------------------------------------- evolução entre os grupos da matriz

export interface MovimentoDeGrupo {
  assunto: Assunto
  de: GrupoMatriz
  para: GrupoMatriz
  sentido: 'melhorou' | 'piorou' | 'mudou'
}

export interface EvolucaoDaMatriz {
  /** Dia usado como ponto de partida. */
  desde: string
  dias: number
  /** Não há nenhuma questão registrada até o ponto de partida: nada a comparar (o app não supõe o que não tem dado). */
  semHistorico: boolean
  movimentos: MovimentoDeGrupo[]
  /** Grupo de cada assunto no ponto de partida, por `${materiaId}-${n}`. */
  antes: Map<string, GrupoMatriz>
}

const ABAIXO = new Set<GrupoMatriz>(['desenvolver', 'condicionada'])
const ACIMA = new Set<GrupoMatriz>(['manter', 'reduzida'])

function sentidoDoMovimento(de: GrupoMatriz, para: GrupoMatriz): MovimentoDeGrupo['sentido'] {
  if (de === 'diagnosticar' && para !== 'sem-incidencia') return 'melhorou'
  if (ABAIXO.has(de) && ACIMA.has(para)) return 'melhorou'
  if (ACIMA.has(de) && ABAIXO.has(para)) return 'piorou'
  return 'mudou'
}

/**
 * Como os assuntos se moveram entre os grupos da matriz: refaz a matriz com só o que estava registrado no Log até
 * `dias` atrás e compara com a de hoje. Usa o histórico já guardado; sem registro antes do ponto de partida, avisa
 * em vez de supor. A incidência vem do edital atual (não há histórico dela), então só o domínio muda a posição.
 */
export function evolucaoDaMatriz(e: EstadoApp, hoje: string, dias: number, atuais = assuntosDoEstado(e, hoje)): EvolucaoDaMatriz {
  const desde = new Date(Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10)) - dias * 86_400_000).toISOString().slice(0, 10)
  const logAntes = e.log.filter((l) => l.data <= desde)
  const antes = new Map<string, GrupoMatriz>()
  const movimentos: MovimentoDeGrupo[] = []
  if (!logAntes.some((l) => l.resolvidas > 0)) return { desde, dias, semHistorico: true, movimentos, antes }
  const passado = assuntosDoEstado({ ...e, log: logAntes }, desde)
  for (const d of passado.values()) for (const a of d.assuntos) antes.set(`${a.materiaId}-${a.n}`, grupoDoAssunto(a))
  for (const d of atuais.values())
    for (const a of d.assuntos) {
      const de = antes.get(`${a.materiaId}-${a.n}`)
      const para = grupoDoAssunto(a)
      if (de && de !== para) movimentos.push({ assunto: a, de, para, sentido: sentidoDoMovimento(de, para) })
    }
  movimentos.sort((a, b) => b.assunto.ganho - a.assunto.ganho || a.assunto.n - b.assunto.n)
  return { desde, dias, semHistorico: false, movimentos, antes }
}
