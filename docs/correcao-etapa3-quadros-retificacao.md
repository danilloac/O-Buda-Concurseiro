# Correção, etapa 3 (P0.4 e P0.5): quadro por concurso, retificações e equivalências

Origem: `prompt-correcao-buda-concurseiro.md`, seções P0.4 e P0.5. Valem sobre o arquivo o pedido do Danillo: **anulada conta** e **nada chama IA** (o app gera o prompt e a resposta é colada).

## Decisão de desenho

O plano atual junta TRT 8 e TRT 4 num edital só, com cada item marcado "Ambos", "Só TRT 8" ou "Só TRT 4". Em vez de dividir o plano, cada concurso ganhou um **quadro próprio dentro do plano** (`EstadoApp.quadros`, campo opcional). O Ciclo, o tempo, o Log, as sessões e as equivalências continuam únicos: estudar um assunto comum serve aos dois e não conta duas vezes. Nada precisou mudar no plano, no Ciclo nem no tempo.

## Situação por requisito

| Requisito | Situação | Onde |
| --- | --- | --- |
| P0.4 quadro oficial por concurso (questões por bloco e matéria) | Implementado | `quadroConcurso.ts` (`quadroResolvido`), tela Nota simulada > Por concurso |
| Dado confirmado não é substituído pela contagem de itens | Implementado: o total oficial do bloco é conservado; o que sobra é repartido pelos itens e marcado "o que sobra do total oficial" | `quadroResolvido` |
| Previsão com incerteza e totais por bloco que batem | Implementado; se as matérias informadas não batem com o total, vira **conflito apontado**, nunca ajuste em silêncio | `BlocoDoQuadro.conflito` |
| Regras oficiais separadas de hipóteses | Implementado: regras "conferidas no edital", "hipótese" ou "do plano (não confirmadas)" | `OrigemDasRegras` |
| Fórmula por bloco × soma de acertos × peso e penalização | Implementado por concurso (a mesma conta da Nota simulada, com as regras do concurso) | `regrasEfetivas`, `estadoDoConcurso` |
| Regra por prompt com validação | Reaproveitado: o mesmo "Preencher por prompt" (prévia, trecho do edital, só aplica com o clique) agora grava no quadro do concurso | `PorConcurso.tsx` |
| Nota parcial × prova completa; sem habilitação sem dados | Implementado: leitura "parcial" quando falta cobertura (80%), regra conferida, total oficial ou há conflito; nunca diz "apto" nessas condições | `notaDoConcurso` |
| Notas por ciclo com o mesmo critério ou versão identificada | Implementado: cada quadro tem versão e histórico; os ciclos mostram "calculadas com o quadro vN e as regras de hoje" | `QuadroConcurso.versao` |
| TRT 8 e TRT 4 como concursos distintos, conhecimento compartilhado | Implementado | `concursosDoPlano`, `estadoDoConcurso` |
| Urgência, importância e pesos nas prioridades | Implementado: peso = importância (0,6 / 1 / 1,5) × urgência (≤30 dias 1,5; ≤60 1,25; ≤120 1,1) | `pesoDoConcurso`, `assuntosDoEstado` |
| Sessão de assunto compartilhado beneficia ambos sem duplicar tempo | Implementado: ganho = soma do ganho em cada concurso; esforço (horas) uma vez | `assuntosDoEstado` |
| Assuntos exclusivos e versões de normas separados | Implementado (recorte por concurso; versão do edital por concurso) | `noRecorte` |
| Nota e lacunas por concurso | Implementado | `PorConcurso.tsx` |
| Prova concluída deixa de influenciar o plano, histórico fica | Implementado: peso 0, assuntos exclusivos saem das prioridades; o item, o Log e o quadro continuam. Data que passou ou marcação à mão | `situacaoDaProva`, `concluirConcurso` |
| P0.5 retificação com versionamento, prévia e impacto | Já existia; mantido | `centralEdital.ts` |
| Fragmento nunca remove o resto sem aviso | Implementado: escopo "Só alguns itens" (padrão) não retira nada; os não citados aparecem para a pessoa marcar um a um. "Matérias inteiras" e "O edital inteiro" avisam o que sai | `EscopoRetificacao` |
| Retificação de um concurso só | Implementado: item comum que sai de um continua no outro ("Só TRT 4"); item novo fica só dele; quadro, data e regras do texto vão para o concurso | `concursoAlvo` |
| Original auditável, IDs estáveis, renumeração | Implementado e testado: o item casa pelo texto (não pelo número), número de item retirado nunca é reaproveitado, cada versão guarda o concurso | `casarItens`, `VersaoEdital.concurso` |
| Mudança de versão (ITIL 3 → 4) | Já acusada; testada | `citamVersoesDiferentes` |
| Equivalência: sugerida, confirmada, rejeitada, parcial, fora do escopo | Implementado (faltava "rejeitada", que agora não volta sozinha) | `situacaoDaEquivalencia`, `rejeitarSugestao` |
| Prompt de equivalência com sinônimos, siglas, hierarquias e versões | Implementado; a resposta aceita "T2: 42, 57" (cobre vários itens) e "T3: 0" (fora) | `promptEquivalencias`, `aplicarRespostaIA` |
| Confirmação em lote com prévia | Implementado: lista, desmarca o que estiver errado, só então confirma | `sugestoesParaConfirmar` |
| Denominadores iguais em Central, Saúde, Matriz e Tec × edital | Implementado: todos usam `pendenciasDoTec` (questões no escopo) e dizem "X confirmadas, Y só sugeridas" | `ResumoCentral`, `saude`, `qualidadeDados`, `Equivalencias` |

Fora desta etapa: P1 e P2 (próximas etapas).

## O que muda nos números que o Danillo vê

- **Plano sem nenhum quadro preenchido: nada muda** nas prioridades, no Hoje nem no Ciclo. O bloco "Por concurso" na Nota simulada aparece já, com a nota de cada concurso estimada pelos itens do edital e a lista do que não foi informado.
- **Depois de preencher o quadro de algum concurso**: o "Ganho de pontos" e a ordem dos assuntos passam a somar os dois concursos (ganho do assunto comum = soma dos ganhos × peso de cada concurso). O ganho potencial total fica maior que antes porque cada concurso tem a sua nota. A ordem das matérias no Ciclo e o tempo não mudam.
- A nota "do plano todo" continua a de antes e ganhou um aviso de que usa um quadro só.
- Em Equivalências, o percentual de questões ligadas passa a dizer quantas estão em tópicos confirmados e quantas só sugeridas. Na Central, "tópicos ligados" virou questões ligadas (mesma conta de Saúde).
- Retificação: o padrão agora é "Só alguns itens". Antes, citar uma matéria dava a lista dela como completa e retirava o que faltasse.

## O que o Danillo precisa informar de cada concurso (TRT 8 e TRT 4)

1. Questões por matéria e total oficial por bloco (Nota simulada > Por concurso > Quadro e regras). O que ficar em branco segue estimado pelos itens do edital e marcado assim.
2. Regras de pontuação (fórmula, errada anula certa, nota mínima geral e por bloco, cota), de preferência pelo botão "Preencher por prompt" e conferindo o trecho do edital; depois marcar "Conferi estas regras no edital".
3. Data da prova e versão do edital que vale.
4. Importância pessoal (opcional).

Sem isso a nota do concurso aparece como **parcial** e o app não diz se passaria.

## Fórmulas e parâmetros

- Recorte do concurso: itens "Ambos" + "Só <concurso>".
- Matéria sem número oficial, com total do bloco informado: `(total − Σ informadas) × itens da matéria ÷ itens das não informadas`. Sem total: itens do edital.
- Peso do concurso: `fator(importância) × fatorUrgencia(dias)`; 0 se a prova já passou ou foi marcada como concluída.
- Ganho do assunto: `Σ_c peso_c × ganho_c(assunto)`; horas: as do plano, uma vez.
- Leitura "conclusiva" só com cobertura ≥ 80% (total e blocos com mínimo), regras conferidas, total de todos os blocos oficial e sem conflito.

## Migração e rollback

Sem migração: `quadros` é um campo opcional do plano e entra no backup e na sincronia como qualquer outro. Para voltar, apagar `quadros` devolve o plano ao de antes; nada foi apagado do Log, das sessões, dos itens, das provas nem das equivalências. Equivalência recusada é só uma marca (`rejeitada`) e pode ser trocada pela escolha de um item. Para voltar a etapa inteira, reverter o PR.

## Para validar com as provas reais

Preencher o quadro do TRT 4 (o do TRT 8 depois), conferir a nota por concurso contra a conta feita à mão, depois aplicar uma retificação pontual do TRT 8 e ver "Continuam valendo para TRT 4" antes de confirmar.
