// Editais e retificações na Central: versões, diferença antes de aplicar e aplicação sem perder o histórico.
// O texto do edital (ou da retificação) entra pelo mesmo assistente de importação; a IA, quando preciso, é
// uma conversa por fora (prompt aqui, resposta colada lá).

import { hojeISO } from './datas'
import { centralDe, comEvento, impactoDaAtualizacao, type ItemDaVersao, type VersaoEdital } from './central'
import { citamVersoesDiferentes } from './centralProvas'
import { aplicarCriterioDasProvas, aplicarRascunho, casarItens, escopoDe, itemDoConcurso, parecenca, provasBancaDe, provasDoEstado, semAcento, vinculos, type EscopoRetificacao, type OpcoesAplicar, type Rascunho } from './importacao'
import { concursoDoItem, concursosDoEdital } from './edital'
import { definirQuestoesDaMateria, definirRegrasDoConcurso, regrasEfetivas, salvarQuadro } from './quadroConcurso'
import { criterioDoPlano } from './incidencia'
import type { ResultadoDaAtualizacao } from './centralProvas'
import type { EstadoApp, ItemEdital } from './tipos'

export interface AlteracaoDeItem {
  materia: string
  antes: string
  depois: string
  /** Os dois textos citam números diferentes (versão de tecnologia, lei): é mudança de versão, não só de redação. */
  versao: boolean
}

export interface DiferencaDeEdital {
  materiasNovas: string[]
  materiasRetiradas: string[]
  adicionados: { materia: string; texto: string }[]
  removidos: { materia: string; texto: string; n: number }[]
  alterados: AlteracaoDeItem[]
  /** Quadro de provas: questões e peso por matéria. */
  quadro: { materia: string; campo: 'questões' | 'peso'; antes: string; depois: string }[]
  dataProva: { antes: string; depois: string } | null
  /** Regras da nota (mínima, fórmula, penalidade) que a nova versão muda. */
  regras: string[]
  /** Tópicos do Tec ligados a assuntos que saem do edital: voltam a ficar sem assunto. */
  equivalenciasSemItem: number
  semMudanca: boolean
  /** Escopo com que a comparação foi feita. */
  escopo: EscopoRetificacao
  /** Concurso do plano a que a retificação se aplica (ausente = o plano inteiro). */
  concursoAlvo?: string
  /**
   * Só no escopo pontual: assuntos das matérias citadas que o texto NÃO traz. Ficam como estão; só saem se a pessoa marcar
   * (um fragmento nunca é tratado como a lista completa da matéria sem aviso).
   */
  naoCitados: { materia: string; texto: string; n: number }[]
  /** Assuntos comuns a outro concurso que saem deste mas continuam valendo no outro. */
  ficam: { materia: string; texto: string; n: number; para: string }[]
  /** Assuntos de outro concurso que o texto também cita: passam a valer para os dois. */
  passamAValerNosDois: { materia: string; texto: string; n: number }[]
  /** Os nº dos itens que saem do edital e os que passam a valer só para o outro concurso (é o que `aplicarRetificacao` aplica). */
  remover: number[]
  rebaixar: Record<number, string>
}

export interface OpcoesComparar {
  inteiro?: boolean
  escopo?: EscopoRetificacao
  concursoAlvo?: string
  /** Escopo pontual: nº dos itens não citados que a pessoa marcou para sair. */
  remover?: number[]
}

const nomeMateriaDoRascunho = (e: EstadoApp, r: Rascunho) => {
  const v = vinculos(e.materias, r.materias)
  return r.materias.map((m, k) => ({ m, id: v[k] || e.materias.find((x) => semAcento(x.nome) === semAcento(m.nome))?.id || '' }))
}

const fmtQ = (v: number | null) => (v === null ? 'não informado' : String(v))

/** O que muda se a nova versão (o rascunho) entrar no lugar da atual. Não grava nada. */
export function compararEditais(e: EstadoApp, r: Rascunho, o: OpcoesComparar): DiferencaDeEdital {
  const escopo = escopoDe(o)
  const alvo = o.concursoAlvo
  const outros = alvo ? concursosDoEdital(e.editalItens).filter((c) => c !== alvo) : []
  const marcados = new Set(o.remover ?? [])
  const materias = nomeMateriaDoRascunho(e, r).filter((x) => x.m.itens.length)
  const adicionados: DiferencaDeEdital['adicionados'] = []
  const removidos: DiferencaDeEdital['removidos'] = []
  const alterados: AlteracaoDeItem[] = []
  const quadro: DiferencaDeEdital['quadro'] = []
  const materiasNovas: string[] = []
  const naoCitados: DiferencaDeEdital['naoCitados'] = []
  const ficam: DiferencaDeEdital['ficam'] = []
  const passamAValerNosDois: DiferencaDeEdital['passamAValerNosDois'] = []
  const rebaixar: Record<number, string> = {}
  const remover: number[] = []
  const citadas = new Set<string>()

  // Sai do concurso-alvo: se o item é comum a outro concurso, ele só deixa de valer para este (fica "Só <outro>").
  const sair = (materia: string, texto: string, n: number, edital: string) => {
    const comum = concursoDoItem({ edital }) === null
    if (alvo && comum) {
      if (outros.length === 1) {
        rebaixar[n] = `Só ${outros[0]}`
        ficam.push({ materia, texto, n, para: outros[0] })
      } else ficam.push({ materia, texto, n, para: outros.join(' e ') || 'os outros concursos' })
      return
    }
    removidos.push({ materia, texto, n })
    remover.push(n)
  }

  for (const { m, id } of materias) {
    const doApp = id ? e.materias.find((x) => x.id === id) : undefined
    if (!doApp || !e.editalItens.some((i) => i.materiaId === id)) {
      materiasNovas.push(m.nome)
      for (const it of m.itens) adicionados.push({ materia: m.nome, texto: it.texto })
      continue
    }
    citadas.add(id)
    const todos = e.editalItens.filter((i) => i.materiaId === id)
    const antigos = todos.filter((i) => itemDoConcurso(i, alvo))
    const casados = casarItens(antigos, m.itens.map((i) => i.texto))
    const usados = new Set<number>()
    m.itens.forEach((it, k) => {
      const c = casados[k]
      if (!c) {
        const deOutro = alvo ? todos.find((b) => !itemDoConcurso(b, alvo) && !usados.has(b.n) && parecenca(b.item, it.texto) >= 0.75) : undefined
        if (deOutro) {
          usados.add(deOutro.n)
          passamAValerNosDois.push({ materia: doApp.nome, texto: deOutro.item, n: deOutro.n })
          return
        }
        adicionados.push({ materia: doApp.nome, texto: it.texto })
        return
      }
      usados.add(c.n)
      if (semAcento(c.item).replace(/\s+/g, ' ').trim() !== semAcento(it.texto).replace(/\s+/g, ' ').trim()) {
        alterados.push({ materia: doApp.nome, antes: c.item, depois: it.texto, versao: citamVersoesDiferentes(c.item, it.texto) })
      }
    })
    for (const a of antigos) {
      if (usados.has(a.n)) continue
      if (escopo === 'pontual') {
        naoCitados.push({ materia: doApp.nome, texto: a.item, n: a.n })
        if (marcados.has(a.n)) sair(doApp.nome, a.item, a.n, a.edital)
      } else sair(doApp.nome, a.item, a.n, a.edital)
    }
    if (m.questoes !== null) {
      const antesQ = alvo ? (e.quadros?.[alvo]?.materias[doApp.id]?.questoes ?? null) : doApp.questoesProva
      if (m.questoes !== antesQ) quadro.push({ materia: doApp.nome, campo: 'questões', antes: fmtQ(antesQ), depois: fmtQ(m.questoes) })
      if (!alvo && m.peso && m.peso !== doApp.pesoBloco) quadro.push({ materia: doApp.nome, campo: 'peso', antes: String(doApp.pesoBloco), depois: String(m.peso) })
    }
  }

  const materiasRetiradas: string[] = []
  if (escopo === 'completo') {
    for (const m of e.materias) {
      const tem = e.editalItens.filter((i) => i.materiaId === m.id && itemDoConcurso(i, alvo))
      if (tem.length && !citadas.has(m.id)) {
        for (const i of tem) sair(m.nome, i.item, i.n, i.edital)
        if (tem.every((i) => remover.includes(i.n)) && !e.editalItens.some((i) => i.materiaId === m.id && !tem.includes(i))) materiasRetiradas.push(m.nome)
      }
    }
  }

  const nomeAlvo = alvo ?? e.parametros.concurso
  const atual = e.provas.find((p) => semAcento(p.nome) === semAcento(nomeAlvo))
  const dataProva = r.data && atual && r.data !== atual.data ? { antes: atual.data || 'sem data', depois: r.data } : r.data && !atual ? { antes: 'sem data', depois: r.data } : null

  const regras: string[] = []
  const nova = r.regras
  const regrasAtuais = alvo ? regrasEfetivas(e, alvo) : e.notaSimulada
  if (nova && regrasAtuais) {
    if (nova.notaMinima !== undefined && nova.notaMinima !== regrasAtuais.notaMinima) regras.push(`Nota mínima: ${regrasAtuais.notaMinima ?? 'sem'} → ${nova.notaMinima ?? 'sem'}`)
    if (nova.formula && nova.formula !== regrasAtuais.formula) regras.push(`Fórmula da nota: ${regrasAtuais.formula} → ${nova.formula}`)
    if (nova.anulaErrada !== undefined && nova.anulaErrada !== regrasAtuais.anulaErrada) regras.push(`Questão errada ${nova.anulaErrada ? 'passa a anular' : 'deixa de anular'} uma certa`)
    for (const [bloco, reg] of Object.entries(nova.blocos ?? {})) {
      const a = regrasAtuais.blocos[bloco]
      if (a && reg.minimo !== a.minimo) regras.push(`${bloco}: nota mínima do bloco ${a.minimo ?? 'sem'} → ${reg.minimo ?? 'sem'}`)
      if (a && reg.peso !== a.peso && reg.peso !== null) regras.push(`${bloco}: peso ${a.peso ?? 'automático'} → ${reg.peso}`)
      if (a && reg.questoes !== a.questoes && reg.questoes !== null) regras.push(`${bloco}: questões ${a.questoes ?? 'automático'} → ${reg.questoes}`)
    }
  }

  const saem = new Set(remover)
  const equivalenciasSemItem = Object.values(e.equivalencias ?? {}).filter((q) => saem.has(q.n)).length
  const semMudanca =
    !adicionados.length && !removidos.length && !alterados.length && !quadro.length && !dataProva && !regras.length && !materiasNovas.length && !materiasRetiradas.length && !ficam.length && !passamAValerNosDois.length
  return { materiasNovas, materiasRetiradas, adicionados, removidos, alterados, quadro, dataProva, regras, equivalenciasSemItem, semMudanca, escopo, concursoAlvo: alvo, naoCitados, ficam, passamAValerNosDois, remover, rebaixar }
}

// ---------------------------------------------------------------- versões

const itensDaVersao = (e: EstadoApp): ItemDaVersao[] => {
  const nomes = new Map(e.materias.map((m) => [m.id, m.nome]))
  return e.editalItens.map((i) => ({ materia: nomes.get(i.materiaId) ?? i.materiaId, texto: i.item }))
}

function fotoDoQuadro(e: EstadoApp): VersaoEdital['quadro'] {
  const q: NonNullable<VersaoEdital['quadro']> = {}
  for (const m of e.materias) if (e.editalItens.some((i) => i.materiaId === m.id)) q[m.nome] = { questoes: m.questoesProva, peso: m.pesoBloco }
  return q
}

/** As versões do edital do plano. Sem registro, mostra a atual como "versão sem registro" (nada é gravado até a pessoa agir). */
export function versoesDoEstado(e: EstadoApp): { versoes: VersaoEdital[]; registrada: boolean } {
  const c = centralDe(e)
  if (c.versoes.length) return { versoes: c.versoes, registrada: true }
  if (!e.editalItens.length) return { versoes: [], registrada: false }
  const atual = e.provas.find((p) => semAcento(p.nome) === semAcento(e.parametros.concurso))
  return {
    registrada: false,
    versoes: [
      {
        id: 'atual',
        numero: 1,
        rotulo: 'Edital em uso (versão ainda sem registro)',
        tipo: 'edital',
        publicadoEm: '',
        aplicadoEm: e.criadoEm ?? '',
        fonte: 'Importado antes da Central',
        anteriorId: null,
        resumo: { adicionados: 0, removidos: 0, alterados: 0, materiasNovas: 0, materiasRetiradas: 0 },
        itens: itensDaVersao(e),
        quadro: fotoDoQuadro(e),
        dataProva: atual?.data,
      },
    ],
  }
}

/** A versão que fundamenta o planejamento agora (a última registrada). */
export const versaoEmVigor = (e: EstadoApp): VersaoEdital | null => versoesDoEstado(e).versoes.at(-1) ?? null

/** Guarda a versão atual do edital como ponto de partida (para a próxima retificação ter com o que comparar). */
export function registrarVersaoAtual(e: EstadoApp, o: { rotulo: string; fonte: string; publicadoEm?: string; agora?: string }): EstadoApp {
  if (centralDe(e).versoes.length || !e.editalItens.length) return e
  const base = versoesDoEstado(e).versoes[0]
  const v: VersaoEdital = { ...base, id: 'v1', rotulo: o.rotulo, fonte: o.fonte, publicadoEm: o.publicadoEm ?? '', aplicadoEm: o.agora ?? new Date().toISOString() }
  const c = centralDe(e)
  const comVersao = { ...e, central: { ...c, versoes: [v], ultimoN: Math.max(c.ultimoN ?? 0, ...e.editalItens.map((i) => i.n)) } }
  return comEvento(comVersao, { em: o.agora, tipo: 'versao', titulo: `Versão registrada: ${o.rotulo}`, fonte: o.fonte })
}

export interface OpcoesRetificacao {
  rotulo: string
  fonte: string
  publicadoEm?: string
  /** O texto traz o edital inteiro (matéria que ele não cita sai) ou só o que mudou. Ignorado quando `escopo` vem. */
  inteiro?: boolean
  /** Até onde o texto vale: 'pontual' (só os itens citados), 'materia' (a lista de cada matéria citada é a completa) ou 'completo'. */
  escopo?: EscopoRetificacao
  /** Concurso do plano que a retificação atinge (plano com vários concursos). Ausente = o plano inteiro. */
  concursoAlvo?: string
  /** Escopo pontual: nº dos itens não citados que a pessoa marcou para sair. */
  remover?: number[]
  novasNoGiro?: boolean
  hoje?: string
  agora?: string
}

/**
 * Aplica uma retificação ou nova versão do MESMO concurso: itens iguais ou parecidos continuam os mesmos (status,
 * equivalências e histórico ficam), assunto que saiu deixa as prioridades, quadro, data e regras que o texto
 * traz são atualizados e a incidência é recalculada das provas guardadas.
 */
export function aplicarRetificacao(e: EstadoApp, r: Rascunho, o: OpcoesRetificacao): ResultadoDaAtualizacao & { diferenca: DiferencaDeEdital } {
  const hoje = o.hoje ?? hojeISO()
  const escopo = escopoDe(o)
  const alvo = o.concursoAlvo
  const diferenca = compararEditais(e, r, { escopo, concursoAlvo: alvo, remover: o.remover })
  const ponto = registrarVersaoAtual(e, { rotulo: 'Edital anterior', fonte: 'Edital em uso antes desta atualização', agora: o.agora })
  const op: OpcoesAplicar = {
    modo: 'atualizar',
    novasNoGiro: o.novasNoGiro ?? true,
    retificacao: true,
    inteiro: escopo === 'completo',
    escopo,
    concursoAlvo: alvo,
    remover: diferenca.remover,
    rebaixar: diferenca.rebaixar,
    tirarForaDoEdital: escopo === 'completo',
  }
  let aplicado = aplicarRascunho(ponto, { ...r, concurso: alvo ?? (r.concurso || e.parametros.concurso) }, op)
  if (alvo) {
    // O quadro e as regras que o texto traz valem para o concurso-alvo (o plano e os outros concursos não mudam).
    for (const m of r.materias) {
      const id = e.materias.find((x) => semAcento(x.nome) === semAcento(m.nome))?.id ?? m.vinculo
      if (id && m.questoes !== null) aplicado = definirQuestoesDaMateria(aplicado, alvo, id, m.questoes, 'oficial', o.agora)
    }
    if (r.regras) aplicado = definirRegrasDoConcurso(aplicado, alvo, r.regras, true, `Regras da ${o.rotulo}`, o.agora)
    // Só anota a versão num quadro que já existe. Criar um quadro vazio aqui ligaria, sem ninguém pedir, o cálculo
    // por concurso (ver `concursosVivos`) e mudaria o ganho e a ordem do Hoje por uma retificação que não trouxe quadro.
    if (aplicado.quadros?.[alvo]) aplicado = salvarQuadro(aplicado, alvo, { versaoEdital: o.rotulo }, `Edital: ${o.rotulo}`, o.agora)
  }
  // as provas voltam a valer pelo número do item: a incidência é derivada delas, pelo critério do plano
  const provas = provasDoEstado(e)
  const recalculado = provas.length ? aplicarCriterioDasProvas({ ...aplicado, provasAnteriores: provas }, criterioDoPlano(e, provasBancaDe(e))) : aplicado

  const c = centralDe(recalculado)
  const anterior = c.versoes.at(-1) ?? null
  const versao: VersaoEdital = {
    id: `v${c.versoes.length + 1}`,
    numero: c.versoes.length + 1,
    rotulo: o.rotulo,
    tipo: 'retificacao',
    ...(alvo ? { concurso: alvo } : {}),
    publicadoEm: o.publicadoEm ?? '',
    aplicadoEm: o.agora ?? new Date().toISOString(),
    fonte: o.fonte,
    anteriorId: anterior?.id ?? null,
    resumo: {
      adicionados: diferenca.adicionados.length,
      removidos: diferenca.removidos.length,
      alterados: diferenca.alterados.length,
      materiasNovas: diferenca.materiasNovas.length,
      materiasRetiradas: diferenca.materiasRetiradas.length,
    },
    itens: itensDaVersao(recalculado),
    quadro: fotoDoQuadro(recalculado),
    dataProva: recalculado.provas.find((p) => semAcento(p.nome) === semAcento(alvo ?? recalculado.parametros.concurso))?.data,
  }
  const impacto = impactoDaAtualizacao(e, recalculado, hoje)
  const estado = comEvento(
    { ...recalculado, central: { ...c, versoes: [...c.versoes, versao] } },
    {
      em: o.agora,
      tipo: 'retificacao',
      titulo: `${o.rotulo}${alvo ? ` (${alvo})` : ''}: ${diferenca.adicionados.length} novos, ${diferenca.removidos.length} removidos, ${diferenca.alterados.length} alterados`,
      fonte: o.fonte,
      impacto: impacto.linhas,
    },
  )
  return { estado, impacto, diferenca }
}

export type ItemComN = ItemEdital

/** Prompt para a IA devolver só o conteúdo programático da retificação, no formato que o assistente lê. */
export function promptDeRetificacao(e: EstadoApp, concurso?: string): string {
  const atual = e.materias
    .filter((m) => e.editalItens.some((i) => i.materiaId === m.id && itemDoConcurso(i, concurso)))
    .map((m) => `${m.nome}\n${e.editalItens.filter((i) => i.materiaId === m.id && itemDoConcurso(i, concurso)).map((i) => `  - ${i.item}`).join('\n')}`)
    .join('\n\n')
  return `Vou te mandar uma retificação (ou um novo edital) do concurso ${concurso ?? e.parametros.concurso}. Leia o documento e devolva o conteúdo programático como ele está agora, depois da retificação, para o cargo que eu indicar.

Regras:
- Se o documento trouxer o conteúdo programático INTEIRO, devolva tudo. Se ele só alterar, incluir ou retirar ALGUNS itens, devolva SOMENTE as disciplinas e os itens citados nele, sem completar com o que eu já tenho: o app trata isso como retificação pontual e não apaga o que o texto não cita. Itens que o documento retira não precisam ser escritos: o app me mostra os que o texto não citou e eu marco quais saíram.
- Responda só com a árvore, sem comentários. Uma linha com o nome da disciplina e, embaixo, um item por linha começando com "- ". Subitens com dois espaços a mais.
- Copie o texto dos itens como está no documento. Não resuma, não una nem invente itens.
- Se o documento citar versões de tecnologia ou normas (Java 17, Lei 14.133/2021…), mantenha a versão escrita lá.
- Se a retificação trouxer o número de questões ou o peso de cada disciplina, ou a nova data da prova, escreva no fim, em linhas separadas: "QUESTÕES: disciplina = número (peso N)" e "DATA DA PROVA: AAAA-MM-DD". Se não trouxer, não escreva essas linhas.

Para você comparar, o conteúdo que eu tenho hoje é este (pode estar desatualizado; não copie dele, use só o documento):

${atual}
`
}
