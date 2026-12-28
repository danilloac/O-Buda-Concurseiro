// Editais e retificações na Central: versões, diferença antes de aplicar e aplicação sem perder o histórico.
// O texto do edital (ou da retificação) entra pelo mesmo assistente de importação; a IA, quando preciso, é
// uma conversa por fora (prompt aqui, resposta colada lá).

import { hojeISO } from './datas'
import { centralDe, comEvento, impactoDaAtualizacao, type ItemDaVersao, type VersaoEdital } from './central'
import { citamVersoesDiferentes } from './centralProvas'
import { aplicarCriterioDasProvas, aplicarRascunho, casarItens, provasBancaDe, provasDoEstado, semAcento, vinculos, type OpcoesAplicar, type Rascunho } from './importacao'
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
}

const nomeMateriaDoRascunho = (e: EstadoApp, r: Rascunho) => {
  const v = vinculos(e.materias, r.materias)
  return r.materias.map((m, k) => ({ m, id: v[k] || e.materias.find((x) => semAcento(x.nome) === semAcento(m.nome))?.id || '' }))
}

const fmtQ = (v: number | null) => (v === null ? 'não informado' : String(v))

/** O que muda se a nova versão (o rascunho) entrar no lugar da atual. Não grava nada. */
export function compararEditais(e: EstadoApp, r: Rascunho, o: { inteiro: boolean }): DiferencaDeEdital {
  const materias = nomeMateriaDoRascunho(e, r).filter((x) => x.m.itens.length)
  const adicionados: DiferencaDeEdital['adicionados'] = []
  const removidos: DiferencaDeEdital['removidos'] = []
  const alterados: AlteracaoDeItem[] = []
  const quadro: DiferencaDeEdital['quadro'] = []
  const materiasNovas: string[] = []
  const citadas = new Set<string>()

  for (const { m, id } of materias) {
    const doApp = id ? e.materias.find((x) => x.id === id) : undefined
    if (!doApp || !e.editalItens.some((i) => i.materiaId === id)) {
      materiasNovas.push(m.nome)
      for (const it of m.itens) adicionados.push({ materia: m.nome, texto: it.texto })
      continue
    }
    citadas.add(id)
    const antigos = e.editalItens.filter((i) => i.materiaId === id)
    const casados = casarItens(antigos, m.itens.map((i) => i.texto))
    const usados = new Set<number>()
    m.itens.forEach((it, k) => {
      const c = casados[k]
      if (!c) {
        adicionados.push({ materia: doApp.nome, texto: it.texto })
        return
      }
      usados.add(c.n)
      if (semAcento(c.item).replace(/\s+/g, ' ').trim() !== semAcento(it.texto).replace(/\s+/g, ' ').trim()) {
        alterados.push({ materia: doApp.nome, antes: c.item, depois: it.texto, versao: citamVersoesDiferentes(c.item, it.texto) })
      }
    })
    for (const a of antigos) if (!usados.has(a.n)) removidos.push({ materia: doApp.nome, texto: a.item, n: a.n })
    if (m.questoes !== null && m.questoes !== doApp.questoesProva) quadro.push({ materia: doApp.nome, campo: 'questões', antes: fmtQ(doApp.questoesProva), depois: fmtQ(m.questoes) })
    if (m.questoes !== null && m.peso && m.peso !== doApp.pesoBloco) quadro.push({ materia: doApp.nome, campo: 'peso', antes: String(doApp.pesoBloco), depois: String(m.peso) })
  }

  const materiasRetiradas: string[] = []
  if (o.inteiro) {
    for (const m of e.materias) {
      const tem = e.editalItens.filter((i) => i.materiaId === m.id)
      if (tem.length && !citadas.has(m.id)) {
        materiasRetiradas.push(m.nome)
        for (const i of tem) removidos.push({ materia: m.nome, texto: i.item, n: i.n })
      }
    }
  }

  const atual = e.provas.find((p) => semAcento(p.nome) === semAcento(e.parametros.concurso))
  const dataProva = r.data && atual && r.data !== atual.data ? { antes: atual.data || 'sem data', depois: r.data } : r.data && !atual ? { antes: 'sem data', depois: r.data } : null

  const regras: string[] = []
  const nova = r.regras
  const regrasAtuais = e.notaSimulada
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

  const saem = new Set(removidos.map((x) => x.n))
  const equivalenciasSemItem = Object.values(e.equivalencias ?? {}).filter((q) => saem.has(q.n)).length
  const semMudanca = !adicionados.length && !removidos.length && !alterados.length && !quadro.length && !dataProva && !regras.length && !materiasNovas.length && !materiasRetiradas.length
  return { materiasNovas, materiasRetiradas, adicionados, removidos, alterados, quadro, dataProva, regras, equivalenciasSemItem, semMudanca }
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
  /** O texto traz o edital inteiro (matéria que ele não cita sai) ou só o que mudou. */
  inteiro: boolean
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
  const diferenca = compararEditais(e, r, { inteiro: o.inteiro })
  const ponto = registrarVersaoAtual(e, { rotulo: 'Edital anterior', fonte: 'Edital em uso antes desta atualização', agora: o.agora })
  const op: OpcoesAplicar = { modo: 'atualizar', novasNoGiro: o.novasNoGiro ?? true, retificacao: true, inteiro: o.inteiro, tirarForaDoEdital: o.inteiro }
  const aplicado = aplicarRascunho(ponto, { ...r, concurso: r.concurso || e.parametros.concurso }, op)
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
    dataProva: recalculado.provas.find((p) => semAcento(p.nome) === semAcento(recalculado.parametros.concurso))?.data,
  }
  const impacto = impactoDaAtualizacao(e, recalculado, hoje)
  const estado = comEvento(
    { ...recalculado, central: { ...c, versoes: [...c.versoes, versao] } },
    {
      em: o.agora,
      tipo: 'retificacao',
      titulo: `${o.rotulo}: ${diferenca.adicionados.length} novos, ${diferenca.removidos.length} removidos, ${diferenca.alterados.length} alterados`,
      fonte: o.fonte,
      impacto: impacto.linhas,
    },
  )
  return { estado, impacto, diferenca }
}

export type ItemComN = ItemEdital

/** Prompt para a IA devolver só o conteúdo programático da retificação, no formato que o assistente lê. */
export function promptDeRetificacao(e: EstadoApp): string {
  const atual = e.materias
    .filter((m) => e.editalItens.some((i) => i.materiaId === m.id))
    .map((m) => `${m.nome}\n${e.editalItens.filter((i) => i.materiaId === m.id).map((i) => `  - ${i.item}`).join('\n')}`)
    .join('\n\n')
  return `Vou te mandar uma retificação (ou um novo edital) do concurso ${e.parametros.concurso}. Leia o documento e devolva o CONTEÚDO PROGRAMÁTICO COMPLETO como ele está agora, depois da retificação, para o cargo que eu indicar.

Regras:
- Responda só com a árvore, sem comentários. Uma linha com o nome da disciplina e, embaixo, um item por linha começando com "- ". Subitens com dois espaços a mais.
- Copie o texto dos itens como está no documento. Não resuma, não una nem invente itens.
- Se o documento citar versões de tecnologia ou normas (Java 17, Lei 14.133/2021…), mantenha a versão escrita lá.
- Se a retificação trouxer o número de questões ou o peso de cada disciplina, ou a nova data da prova, escreva no fim, em linhas separadas: "QUESTÕES: disciplina = número (peso N)" e "DATA DA PROVA: AAAA-MM-DD". Se não trouxer, não escreva essas linhas.

Para você comparar, o conteúdo que eu tenho hoje é este (pode estar desatualizado; não copie dele, use só o documento):

${atual}
`
}
