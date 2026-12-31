# Central de Fontes (redesign, 30/12/2026)

Rota `/fontes` preservada; a entrada do menu passou a se chamar **Central de Fontes**. A abertura é a Visão geral; `?aba=` abre cada área e o botão voltar do navegador funciona entre elas.

## Etapa 1: estrutura e visão geral (este PR)
Nenhuma conta, parser, limiar ou dado foi alterado. As seções antigas só mudaram de lugar.

| Aba (`?aba=`) | O que mostra | Onde estava antes |
|---|---|---|
| (vazio) Visão geral | alvo, três cartões U1/U2/U3, "O que fazer agora", o que está em uso | nova, só lê o estado (`dominio/fontes/visaoGeral.ts`) |
| `planejar` | Planejar minhas fontes (prompt, resposta v1, lista de coleta) | topo da tela |
| `coletar` | série de destino, árvore avulsa, lote pareado, vários anos, checklist de filtros | Séries/Importar/Lote |
| `biblioteca` | séries, anos, ativar/desativar/excluir, texto de origem | Séries |
| `qualidade` | pendências de ligação ao edital, 8 eixos, próximo pedido, o que as árvores dizem, validação | Pendências, Qualidade, Análise |
| `previsao` | fonte da incidência, alvo e fonte das questões por matéria, U2/U3 e modelos A/B/C | Fonte efetiva, Alvo, Universos |

A aba `coletar` fica montada (escondida) para o texto colado não se perder ao olhar outra aba.

## Regras da Visão geral
- Só lê. Planejar, importar e revisar não mudam o cálculo em uso; o cartão "O que está em uso" mostra a fonte da incidência, a origem das questões por matéria e se o novo cálculo está ligado.
- Cada universo mostra situação (sem dados, em coleta, com pendência, elegível, em uso), fonte atual com unidade (provas, séries, anos nunca somados), uma lacuna e uma ação.
- Campo desconhecido (banca, órgão, cargo) aparece como desconhecido; nada é inventado.
- Nome de concurso que parece juntar dois ("TRT 8 e TRT 4") só gera um aviso para confirmar o alvo.
- Progresso do roteiro é operacional (tarefas resolvidas), rotulado como tal. Não há percentual de qualidade.
- Sem ação: mostra o motivo, sem dizer "tudo certo".

## Etapa 2: tarefas de coleta (PR seguinte)
- Nova aba `tarefas`: o roteiro guardado em Planejar coleta vira lista de trabalho (`dominio/fontes/tarefas.ts`), derivada do plano e do inventário real; nada é gravado além das etapas que já existiam em `fontes.coleta.etapas` (sem campo novo, sem migração).
- Andamento: A verificar, A coletar, Em andamento, Importado, Dispensado. Fonte já presente na biblioteca aparece como Importado e não pode ser desfeita à mão. Marcar "importado" sem a fonte na biblioteca gera aviso.
- Cada tarefa mostra por quê, próximo passo e atalhos (abrir fonte, importar prova, colar árvores, copiar receita). Concluir tarefa não torna a fonte elegível nem ativa.
- A aba antes chamada "Coletar e importar" passou a se chamar "Importar".
- Planejar coleta mostra a origem de cada campo do alvo (do cadastro, informado por você, desconhecido).

## Etapa 3: qualidade com ação direta
- Em Qualidade, cada um dos oito eixos que não está adequado mostra por que importa, a que perguntas serve (U1/U2/U3) e um botão que leva ao ponto que resolve (`dominio/fontes/qualidadeAcoes.ts`). Quando não há ação útil (cruzamentos), explica o motivo. A avaliação e os limiares (`suficiencia.ts`) não mudaram; só os rótulos passaram a "adequado, insuficiente, não medido".
- "Nenhum pedido agora" agora distingue: sem lote ainda (dados não avaliados, com botão para importar), limite de esforço Básico, ou nenhum complemento justificado (sem afirmar suficiência).
- Medição de layout: novo estado `roteiro-coleta` em `scripts/verificar-layout.mjs` (roteiro fictício com provas e filtros em todos os andamentos e nomes longos). Aba Tarefas medida com itens em 320, 412 e 1280 px, fontes 100% e 200%, com cliques: 0 problemas.

## Etapa 4: biblioteca unificada
- Aba Biblioteca abre com um inventário único e só de leitura (`dominio/fontes/biblioteca.ts`): provas, árvores por ano e lotes pareados, com busca sem acento e filtros (todas, provas, árvores por ano, lotes, incompletas, conflitos, em uso). Quantidade sempre com unidade; desconhecido aparece como desconhecido; situação em texto. Filtro e busca sobrevivem a navegação na mesma sessão (`useLembrado`).
- Nada foi duplicado nem movido: ativar, desativar, excluir e ver o texto de origem seguem na seção Séries logo abaixo; editar prova segue na Central de Inteligência.

## Etapa 5: importação única com recibo
- Aba Importar abre com "Importar árvores do Tec" (`dominio/fontes/importacaoUnica.ts`, `componentes/ImportarFonteUnica.tsx`): uma colagem só (uma árvore, o par, ou vários anos com `=== 2023 ===`). O app reconhece o tipo (assuntos, provas ou par), o ano (cabeçalho ou raiz da árvore de provas; se não souber, pede) e o total, e SIMULA o resultado de cada ano sem gravar: entra novo, substitui a versão anterior (fica no histórico), já estava salvo (zero duplicata) ou precisa de ajuste.
- Confirmações nunca são marcadas sozinhas: "mesmo caderno, filtro, período e seleção" e "expandi todos os ramos" são por ano; existe um botão explícito para confirmar em todos os anos que têm as duas árvores. Sem a confirmação o par fica "aguardando confirmação"; totais diferentes ficam "incompatível" mesmo com a confirmação. A amostra do par conta N, não 2N.
- Ano inválido não vira evidência: só os anos marcados e aceitos são salvos; os outros ficam na colagem. Só uma árvore (assuntos ou provas) é salva como lote incompleto e pode ser completada depois pela mesma colagem.
- Recibo: o que entrou, o que falta e para que serve (sem ativar nada), com atalhos para vincular ao edital, biblioteca e previsão.
- Reaproveita `registrarLote`, `lerArvore`, `lerProvas` e `validarPar`: nenhuma regra de pareamento, identidade ou total foi reescrita. As importações antigas (série/árvore avulsa, lote pareado, vários anos) continuam logo abaixo em "Importações avançadas".

## Próximas etapas (não feitas ainda)
Planejamento em quatro passos; importação única com recibo; biblioteca unificada com filtros; qualidade com ação direta por pendência; prévia do candidato antes de ativar.

## Correções pós-auditoria (30/12/2026)

- **Duplicidade (F1):** a mesma evidência conta uma vez. `instantaneosEfetivos` descarta como *duplicata comprovada* o mesmo período com o mesmo conteúdo nó a nó (em qualquer série) e como *possível sobreposição* o mesmo filtro com períodos que se cruzam. O registro descartado fica guardado; o motivo aparece na Biblioteca, na Previsão e na prévia da importação.
- **Separação das árvores (F2):** `separar.ts` decide pelo conteúdo, não pelo rótulo. Se o rótulo contradiz o conteúdo, o bloco não é gravado e pede confirmação (N nunca vira 2N).
- **Refazer (F8):** consequências antes, vínculos preservados (opcional), referências a séries inexistentes saneadas, fotos de desfazer vencidas descartadas na migração.
- **Anos repetidos (F14):** idêntico = duplicata; divergente exige escolha (descartar este, trocar o outro, série distinta).
- **Alvo único (F7):** `alvoUnico.ts` (`resolverAlvo`) é o único lugar que decide órgão, cargo, área e banca. Precedência: confirmado por concurso, critério de provas, informado na Central, derivado do cadastro/provas; sugestão nunca vira valor sozinha.
- **Contexto (F9):** `fontes.contextoColeta` e `fontes.alvoPorConcurso`. Só orienta coleta, importação e telas; **a previsão continua calculada por plano** (limitação documentada).
- **UX (F3, F4, F5, F6):** importar direto da colagem com destino sugerido; Qualidade por matéria com paginação e lote das sugestões do app; Biblioteca com ações por registro; parâmetros avançados recolhidos.
- **Desempenho (F17):** a rota `/fontes` é carregada sob demanda (bundle principal 1.695,67 → 1.615,20 kB; 511,39 → 488,29 kB gzip).
