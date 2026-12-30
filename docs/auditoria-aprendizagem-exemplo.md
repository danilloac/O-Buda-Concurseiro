# Auditoria do motor de aprendizagem adaptativa

Gerado em 2026-12-30. Fonte dos dados: fixture sintética (dados fictícios). Nenhuma credencial é lida nem escrita.

## 1. Arquivos-fonte relevantes

- `src/dominio/aprendizado/eficacia.ts` (154 linhas)
- `src/dominio/aprendizado/escolha.test.ts` (438 linhas)
- `src/dominio/aprendizado/escolha.ts` (313 linhas)
- `src/dominio/aprendizado/intervencoes.test.ts` (498 linhas)
- `src/dominio/aprendizado/intervencoes.ts` (450 linhas)
- `src/dominio/aprendizado/materiais.test.ts` (163 linhas)
- `src/dominio/aprendizado/materiais.ts` (222 linhas)
- `src/dominio/aprendizado/metodos.ts` (188 linhas)
- `src/dominio/aprendizado/painel.test.ts` (41 linhas)
- `src/dominio/aprendizado/painel.ts` (24 linhas)
- `src/dominio/aprendizado/perfil.test.ts` (323 linhas)
- `src/dominio/aprendizado/perfil.ts` (560 linhas)
- `src/dominio/aprendizado/promptsExternos.ts` (78 linhas)
- `src/dominio/aprendizado/protocolos.ts` (124 linhas)
- `src/dominio/aprendizado/recomendacao.ts` (63 linhas)
- `src/dominio/aprendizado/tipos.ts` (137 linhas)
- `src/dados/perfil.ts` (21 linhas)
- `src/componentes/MetodoDoDia.tsx` (209 linhas)
- `src/componentes/MateriaisDoAssunto.tsx` (224 linhas)
- `src/componentes/contextoDeEstudo.ts` (35 linhas)
- `src/telas/PerfilAprendizagem.tsx` (613 linhas)
- `src/telas/EficaciaDosMetodos.tsx` (136 linhas)
- `src/telas/Recuperacao.tsx` (317 linhas)
- `docs/motor-aprendizagem.md` (63 linhas)
- `docs/motor-aprendizagem-relatorio.md` (68 linhas)

## 2. Schemas (tipos exportados)

### `src/dominio/aprendizado/tipos.ts`

```ts
/**
 * Evidências do motor de aprendizagem adaptativa. Ficam no PLANO (cada plano tem as suas) e nunca se misturam entre
 * planos ou pessoas sem uma equivalência válida. Todos os campos são opcionais no estado: um backup antigo, sem nenhum
 * deles, continua válido e o app trata o método como "desconhecido" (nada é inferido de "aula" ou "revisão").
 */

/** O problema que a intervenção tenta resolver. `desconhecida` = ainda sem diagnóstico; nunca é suposta. */
export type SinalDoProblema = 'nao-dominado' | 'esquecimento' | 'confusao' | 'interpretacao' | 'desatencao' | 'calculo' | 'aplicacao' | 'chute' | 'tempo' | 'memorizacao' | 'estagnacao' | 'desconhecida' | 'dominado'

export type PapelDaEtapa = 'estudo' | 'pratica' | 'diagnostico' | 'avaliacao' | 'consolidacao'

export interface EtapaDeProtocolo {
  metodoId: string
  papel: PapelDaEtapa
  minutos: number
  /** Questões da etapa (quando é de questões). */
  questoes?: number
}

/** Um protocolo é uma sequência de etapas com uma regra de reavaliação. O resultado é do protocolo inteiro, não de cada etapa. */
export interface Protocolo {
  id: string
  /** Sobe quando as etapas mudam: o histórico guarda a versão que foi executada. */
  versao: number
  nome: string
  objetivo: string
  sinais: SinalDoProblema[]
  etapas: EtapaDeProtocolo[]
  reavaliar: { ineditasMin: number; retencaoDias: number }
  personalizado?: boolean
  arquivado?: boolean
}

export type StatusDaIntervencao = 'planejada' | 'em-andamento' | 'concluida' | 'interrompida' | 'abortada' | 'recusada'

export type EstadoDoResultado = 'pendente' | 'melhorou' | 'inconclusivo' | 'sem-melhora' | 'piorou' | 'meta-atingida' | 'abortado' | 'pendente-retencao'

export interface CandidatoConsiderado {
  protocoloId: string
  /** Por que entrou ou saiu: "bloqueado no seu perfil", "já tentado sem melhora", "não cabe em 15 min"... */
  motivo: string
  descartado: boolean
}

/** Por que o app escolheu o que escolheu: a regra, o que ele viu e o que deixou de fora. */
export interface RegistroDaRecomendacao {
  versaoDaRegra: number
  candidatos: CandidatoConsiderado[]
  dados: string[]
  valorPrevisto?: number
  custoHoras?: number
  confianca: 'provisoria' | 'baixa' | 'media' | 'alta'
}

export interface ResultadoDaIntervencao {
  estado: EstadoDoResultado
  baseline?: { ineditas: number; acertos: number; ate: string }
  pos?: { ineditas: number; acertos: number }
  retencao?: { ineditas: number; acertos: number }
  /** Mudança em pontos percentuais de acerto (NÃO é ponto de nota). null = sem os dois lados. */
  deltaPp: number | null
  minutosAtribuiveis: number
  /** Ganho estimado de nota, em pontos de prova, quando dá para converter. null = não calculado. */
  ganhoEstimado: number | null
  confianca: 'insuficiente' | 'provisoria' | 'limitada' | 'moderada' | 'alta'
  /** Se o acerto do pós se manteve na retenção: 'pendente' = ainda não medida (o resultado é imediato e provisório). */
  sustentacao: 'boa' | 'baixa' | 'pendente'
  /** A tentativa tem os dois lados com inéditas suficientes: só estas entram na comparação entre métodos. */
  valida: boolean
  razao: string
}

export interface Intervencao {
  id: string
  /** Item estável do edital: chave `materiaId|n`, a mesma dos planos de recuperação. */
  chave: string
  materiaId: string
  n: number
  /** 1 na primeira tentativa do assunto, 2 na segunda... Dá o controle de tentativas e o cooldown. */
  tentativa: number
  protocoloPlanejadoId: string | null
  /** O que foi de fato feito. Resultado e eficácia contam para este, nunca para o planejado quando eles diferem. */
  protocoloExecutadoId: string | null
  /** Se o protocolo foi trocado no meio do caminho: o original e por quê. */
  original?: { protocoloId: string | null; justificativa: string }
  sinal: SinalDoProblema
  /** Minutos que o protocolo escolhido prevê (estudo e questões). Ao registrar tanto, a tentativa se encerra sozinha. Ausente = só se encerra à mão. */
  minutosPlanejados?: number
  /** Meta de acerto no dia em que a tentativa começou (o resultado é medido contra ela). */
  meta?: number
  causa: CausaErro | null
  statusDaCausa: 'confirmada' | 'hipotese' | 'desconhecida'
  contexto: ContextoExecucao
  /** Feita junto de outra atividade (caminhar, treinar...): não é estudo concentrado e não se compara a ele. */
  paralelo: boolean
  inicio: string // AAAA-MM-DD
  fim?: string
  status: StatusDaIntervencao
  /** Minutos reais, das sessões ligadas. Nunca duplica minutos do Foco, do Ciclo ou das importações. */
  minutos: number
  sessaoIds: string[]
  fonte: 'recomendacao' | 'manual'
  motivo: string
  recomendacao?: RegistroDaRecomendacao
  resultado?: ResultadoDaIntervencao
  /** Data prevista para medir a retenção. */
  retencaoEm?: string
}

export type PapelDaAvaliacao = 'baseline' | 'pre' | 'pos' | 'retencao'
export type OrigemIneditas = 'confirmada' | 'declarada' | 'desconhecida'

export interface Avaliacao {
  id: string
  /** Tentativa a que pertence. null = baseline avulso (antes de qualquer tentativa). */
  intervencaoId: string | null
  papel: PapelDaAvaliacao
  chave: string
  data: string // AAAA-MM-DD
  /** Linha do Log de onde veio (a avaliação nunca duplica a questão: só aponta para ela). */
  logId?: string
  ineditas: number
  acertos: number
  total: number
  origemIneditas: OrigemIneditas
  banca?: string
  segundosPorQuestao?: number
  chutes?: number
  qualidade: 'boa' | 'limitada' | 'excluida'
  motivoExclusao?: string
  /** 'manual' = a pessoa ligou esta linha à tentativa (vale mesmo no mesmo dia); 'auto' = o app ligou pela data. */
  vinculo?: 'manual' | 'auto'
}

```

### `src/dominio/aprendizado/materiais.ts`

```ts
/**
 * Material de estudo que a pessoa cadastrou (ou importou, com prévia) e ligou a um assunto e/ou método. É opcional: nenhum plano
 * depende dele. O app nunca abre, lê nem inventa o conteúdo; guarda só nome, link e o ponto de retomada que a pessoa informar.
 */
export interface MaterialDeEstudo {
  id: string
  nome: string
  /** Só http ou https. */
  link?: string
  /** Trecho ou posição para retomar: "cap. 3, p. 40", "12:30 da aula". */
  retomada?: string
  /** Métodos do catálogo a que serve. Vazio = qualquer método. */
  metodoIds: string[]
  /** Escopo: matéria e, se houver, o item estável do edital. Sem matéria = serve a qualquer assunto. */
  materiaId?: string
  n?: number
  fonte: 'manual' | 'importado'
  criadoEm: string
  arquivado?: boolean
}

export interface EntradaDeMaterial {
  nome: string
  link?: string
  retomada?: string
  metodoIds?: string[]
  materiaId?: string
  n?: number
  fonte?: MaterialDeEstudo['fonte']
}

export type ResultadoDeMaterial = { ok: true; estado: EstadoApp; material: MaterialDeEstudo; repetido: boolean } | { ok: false; erro: string }

/**
 * Cadastra um material. Repetir o mesmo link (ou o mesmo nome sem link) no mesmo escopo não duplica: reaproveita o que existe
 * (e reabre se estava arquivado), juntando os métodos novos.
 */
export function adicionarMaterial(e: EstadoApp, entrada: EntradaDeMaterial, agora: string): ResultadoDeMaterial {
  const nome = limpo(entrada.nome, NOME_MAX)
  if (!nome) return { ok: false, erro: 'Dê um nome ao material.' }
  const textoLink = (entrada.link ?? '').trim()
  const link = textoLink ? linkValido(textoLink) : null
  if (textoLink && !link) return { ok: false, erro: 'O link precisa começar com http:// ou https://.' }
  const lista = e.materiais ?? []
  const escopo = { materiaId: entrada.materiaId, n: entrada.materiaId ? entrada.n : undefined }
  const metodoIds = [...new Set(entrada.metodoIds ?? [])].sort()
  const igual = lista.find((m) => mesmoEscopo(m, escopo) && (link ? m.link === link : !m.link && m.nome.toLowerCase() === nome.toLowerCase()))
  if (igual) {
    const unidos = [...new Set([...igual.metodoIds, ...metodoIds])].sort()
    const retomada = limpo(entrada.retomada, RETOMADA_MAX) || igual.retomada
    const novo: MaterialDeEstudo = { ...igual, metodoIds: unidos, ...(retomada ? { retomada } : {}), arquivado: undefined }
    delete novo.arquivado
    const mudou = JSON.stringify(novo) !== JSON.stringify(igual)
    return { ok: true, repetido: true, material: novo, estado: mudou ? { ...e, materiais: lista.map((m) => (m.id === igual.id ? novo : m)) } : e }
  }
  const n = lista.reduce((mx, m) => Math.max(mx, Number(m.id.replace(/^m-/, '')) || 0), 0) + 1
  const retomada = limpo(entrada.retomada, RETOMADA_MAX)
  const material: MaterialDeEstudo = {
    id: `m-${n}`,
    nome,
    ...(link ? { link } : {}),
    ...(retomada ? { retomada } : {}),
    metodoIds,
    ...(escopo.materiaId ? { materiaId: escopo.materiaId } : {}),
    ...(escopo.materiaId && escopo.n !== undefined ? { n: escopo.n } : {}),
    fonte: entrada.fonte ?? 'manual',
    criadoEm: agora,
  }
  return { ok: true, repetido: false, material, estado: { ...e, materiais: [...lista, material] } }
}

export interface ItemPrevisto {
  posicao: number
  situacao: 'aceito' | 'recusado'
  motivo?: string
  /** Avisos que não impedem (por exemplo, link que o app não verificou). */
  avisos: string[]
  entrada?: EntradaDeMaterial
  repetido?: boolean
}

export interface PreviaDeMateriais {
  ok: boolean
  erro?: string
  itens: ItemPrevisto[]
}

```

### `PerfilAprendizagem`

```ts
export interface PerfilAprendizagem {
  versao: 1
  /** Identidade do perfil: as evidências e as preferências levam este id (um perfil por pessoa/conta). */
  id: string
  criadoEm: string
  atualizadoEm: string
  preferencias: PreferenciaMetodo[]
  /** Métodos que a pessoa cadastrou. Arquivar não apaga: o histórico continua apontando para eles. */
  personalizados: Metodo[]
  /** Nome, duração e arquivamento de métodos de fábrica que a pessoa mudou (o catálogo original não é alterado). */
  ajustes: Record<string, AjusteDeMetodo>
  experimentacao: { ativa: boolean; /** Parte das oportunidades reservada a testar alternativas (0 a 1). */ parcela: number }
  /** Teoria contínua máxima que a pessoa aceita, em minutos. null = sem limite informado. */
  limiteTeoriaMin: number | null
  /** Janela de estudo padrão da pessoa em minutos (ex.: 15). null = nenhuma. */
  tempoPadraoMin: number | null
  /** Contextos em que a pessoa costuma ouvir áudio (resposta do questionário). */
  contextosAudio: ContextoExecucao[]
  respostas: Record<string, RespostaQuestionario>
  /**
   * Quais famílias de método a pessoa acha que combinam com cada matéria (id da matéria). Vale no lugar da hipótese de fábrica daquela matéria
   * e só desempata entre candidatos que já cabem no perfil: nunca libera um método bloqueado. Lista vazia = "sem palpite" para a matéria.
   */
  adequacao?: Record<string, FamiliaMetodo[]>
  /** Preset de exemplo aplicado por escolha da pessoa (nunca preenchido sozinho). */
  presetAplicado?: { id: string; em: string }
}
```

## 3. Regras, limites e catálogo

- Critérios de eficácia: `{"minInedFase":10,"melhoriaMinPp":5,"quedaRetencaoPp":10,"minRetencao":5,"minTentativas":3,"execucaoMinima":0.5,"retencaoDias":7,"pesoDoPrior":3,"z":1.96}`
- Métodos de fábrica: 58; protocolos de fábrica: 25.

## 4. Como reproduzir

```sh
npx vitest run src/dominio/aprendizado   # testes do motor (A01 a A52 nos nomes dos blocos)
npm run typecheck
npm run build
node --experimental-strip-types scripts/auditoria/validar-sintetico.mjs .
node --experimental-strip-types scripts/auditoria/exportar-aprendizagem.mjs . auditoria-aprendizagem.md
```

## 5. Recomendações e motivos

Cada linha vem do mesmo código que a tela Hoje usa (`recomendacaoDoAlvo`). Perfil neutro quando o documento não tem um. Nada aqui é enviado a uma IA.

### Plano 1: 4 recuperação(ões), 0 diagnóstico(s)

#### Português · item 2: Assunto Beta Português

- Sinal: confusao; causa: confirmada
- Escolhido: **Diagrama + questões comentadas** (122 min)
  - Etapas: vis-diagrama → que-comentadas → que-ineditas
  - Por quê: a causa dos seus erros foi confirmada; ainda sem dados seus sobre este método (recomendação provisória)
- Alternativas: Tabela comparativa + questões comentadas; Outra explicação em áudio + questões; Montar tabela comparativa + questões
- Descartados: p-tabela-comentadas (viável, mas outro protocolo ficou à frente); p-explicacao-oral (viável, mas outro protocolo ficou à frente); p-montar-tabela (viável, mas outro protocolo ficou à frente)
- Próximo passo: iniciar — Ainda não há tentativa neste assunto.

#### Dev. Sistemas · item 6: Assunto Beta Dev. Sistemas

- Sinal: confusao; causa: confirmada
- Escolhido: **Outra explicação em áudio + questões** (85 min)
  - Etapas: aud-outra-explicacao → que-ineditas
  - Por quê: a causa dos seus erros foi confirmada; ainda sem dados seus sobre este método (recomendação provisória)
- Alternativas: Montar tabela comparativa + questões; Diagrama + questões comentadas; Tabela comparativa + questões comentadas
- Descartados: p-tabela-comentadas (viável, mas outro protocolo ficou à frente); p-diagrama-comentadas (viável, mas outro protocolo ficou à frente); p-montar-tabela (viável, mas outro protocolo ficou à frente)
- Próximo passo: iniciar — Ainda não há tentativa neste assunto.

#### Engenharia de Software · item 4: Assunto Beta Engenharia de Software

- Sinal: confusao; causa: confirmada
- Escolhido: **Outra explicação em áudio + questões** (85 min)
  - Etapas: aud-outra-explicacao → que-ineditas
  - Por quê: a causa dos seus erros foi confirmada; ainda sem dados seus sobre este método (recomendação provisória)
- Alternativas: Montar tabela comparativa + questões; Diagrama + questões comentadas; Tabela comparativa + questões comentadas
- Descartados: p-tabela-comentadas (viável, mas outro protocolo ficou à frente); p-diagrama-comentadas (viável, mas outro protocolo ficou à frente); p-montar-tabela (viável, mas outro protocolo ficou à frente)
- Próximo passo: iniciar — Ainda não há tentativa neste assunto.

#### Governança de TI · item 8: Assunto Beta Governança de TI

- Sinal: confusao; causa: confirmada
- Escolhido: **Outra explicação em áudio + questões** (85 min)
  - Etapas: aud-outra-explicacao → que-ineditas
  - Por quê: a causa dos seus erros foi confirmada; ainda sem dados seus sobre este método (recomendação provisória)
- Alternativas: Diagrama + questões comentadas; Tabela comparativa + questões comentadas; Montar tabela comparativa + questões
- Descartados: p-tabela-comentadas (viável, mas outro protocolo ficou à frente); p-diagrama-comentadas (viável, mas outro protocolo ficou à frente); p-montar-tabela (viável, mas outro protocolo ficou à frente)
- Próximo passo: iniciar — Ainda não há tentativa neste assunto.

Total de recomendações listadas: 4.

