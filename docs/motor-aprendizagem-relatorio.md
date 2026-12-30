# Motor de aprendizagem adaptativa: relatório final e guia de uso

Relatório das etapas 1 a 6. Os testes citados ficam em `src/dominio/aprendizado/` (`perfil.test.ts`, `intervencoes.test.ts`, `escolha.test.ts`); cada bloco leva o código do cenário no nome.

## Cenários A01 a A52

Legenda: **passou** = teste automatizado com o código do cenário, rodando na suíte; **existente** = coberto por testes que já havia e que seguem passando; **não executado** = sem teste nem verificação nesta entrega.

| Cenário | Estado | Evidência |
|---|---|---|
| A01, A31 | passou | `perfil.test.ts` (backup antigo: perfil neutro uma vez, logs intactos, sem eficácia fictícia) |
| A02, A39 | passou | `perfil.test.ts` (preferência persiste; exportar e reimportar sem reset) |
| A03, A04, A05 | passou | `perfil.test.ts` e `escolha.test.ts` (bloqueado não é sugerido, segue manual; reativar volta a candidato; consulta x produção) |
| A06, A07, A08 | passou | `escolha.test.ts` (sem ranking inventado; causa de teoria; amostra pequena leva a diagnóstico) |
| A09, A10, A11 | passou | `escolha.test.ts` (microjanela de 15 min com continuidade; caminhada sem tela e eficácia separada; vídeo longo bloqueado, trecho curto aceito) |
| A12, A13 | passou | `intervencoes.test.ts` (atribui ao método executado; tempo contado uma vez) |
| A14, A15, A41 | passou | `intervencoes.test.ts` (prévias, refeitas e mesmo dia não viram pós; sem ordem intradiária não atribui) |
| A16, A17, A18 | passou | `intervencoes.test.ts` (10/20 para 15/20 = +25 pp; piora preservada, não truncada; sem amostra, retorno indisponível) |
| A19, A20, A40, A42 | passou | `intervencoes.test.ts`, `escolha.test.ts` (uma tentativa não condena; duas sem melhora trocam de método; não repete cegamente; inconclusivo/abortado distinto de fracasso) |
| A21, A45 | passou | `intervencoes.test.ts` (ganho do protocolo combinado, sem contar por componente; ranking com amostra e incerteza) |
| A22, A23 | passou | `intervencoes.test.ts` (retenção pendente indicada; baixa sustentação sinalizada) |
| A24 | passou | `intervencoes.test.ts` (paralelo e concentrado em grupos separados) |
| A25, A26, A27, A28 | passou | `intervencoes.test.ts` (potencial 4, captura 0,5, 1 h = 2 pontos e 2 pontos/h; 3,2 pontos/h; custo zero e valores ausentes sem NaN; captura global não reordena) |
| A29 | passou | `intervencoes.test.ts`: com incidência do edital alterada e prova nova registrada, tentativas, avaliações e eficácia seguem idênticas; a prioridade é recalculada pelo motor existente |
| A30 | passou | `intervencoes.test.ts`: prova com anuladas não cria avaliação nem altera o resultado da tentativa; na incidência a anulada conta uma vez (total = classificadas). Mais os testes de #113 |
| A32, A33 | passou | `intervencoes.test.ts` (reprocessar não duplica; escopos por plano e assunto isolados) |
| A34, A35, A36, A37 | passou | `escolha.test.ts` (experimentação desligada nunca sugere; sem candidato explica e oferece diagnóstico; nada usa rede; retenção nunca depois da prova) |
| A38 | passou | Navegador (Playwright, Chromium, dados fictícios), em celular 390x844 e computador 1280x800, nos temas claro e escuro: Hoje, Perfil, Recuperação e Eficácia abrem sem erro de console, sem rolagem horizontal, fundo do tema correto; o bloco "Como estudar" tem 4 botões dentro da tela e contraste de 14:1 (texto) e 5:1 a 7:1 (botão). Nenhuma captura de tela foi guardada ou enviada |
| A43, A44 | passou | `intervencoes.test.ts` (áudio não vira acerto sem avaliação; reaproveita o Log sem duplicar) |
| A46, A47, A48, A49 | passou | `perfil.test.ts`, `escolha.test.ts` (perfil neutro; perfis A e B isolados; preset só por ação e edições persistem; troca manual vale só para a tentativa) |
| A50, A51, A52 | passou | `perfil.test.ts`, `escolha.test.ts` (limite de teoria individual; método novo vira candidato sem código; evidências por plano, preferências só migram ao importar) |

Resumo: os 52 cenários passaram (A27 está no bloco "A25 a A28" e A38 foi verificado no navegador, não por teste automatizado).

### Fluxo completo no navegador (dados fictícios)

Perfil neutro, Exemplo aplicado só por ação explícita e com prévia; Hoje mostra "Como estudar" com "Por quê" e detalhes; "Mudar método" trocou o protocolo sem alterar o perfil; "Começar" criou a tentativa com protocolo planejado diferente do executado; registro de 85 min e de 15/20 em questões inéditas no dia seguinte (relógio do navegador fixado em 30/12): tentativa concluída, +40 pp (35% para 75%), "melhorou, ainda abaixo da meta", retenção prevista em 5/1; Recuperação ("Tentativas de método") e Eficácia (1 tentativa válida, sem ranking, evidência provisória, +28 pp/h) mostram o mesmo. 

Percurso pelo cronômetro real, com relógio simulado do navegador: \"Começar com este método\" abre o Modo foco; Iniciar, 10 min simulados, Concluir e \"Salvar 10 min\" geraram a sessão, ligada sozinha à tentativa (mesma matéria e assunto). O tempo previsto de execução é só o de estudo e prática (52 min no protocolo do exemplo, em várias sessões); a avaliação com questões inéditas é a medida do resultado e não entra nesse tempo. A tentativa fecha sozinha (1) quando o previsto foi feito ou (2) quando chegam 10 questões inéditas ou mais depois da última sessão: com pelo menos metade do previsto executado ela conclui e mede; com menos, fecha como interrompida e o resultado é **inconclusivo** (\"Pouca execução: 10 de 52 min\"), nunca fracasso do método. Esse último caso foi o que o navegador mostrou com 10 min e 15/20 no dia seguinte. O botão \"Encerrar tentativa\" em Recuperação continua como opção. O Log do pós foi gravado direto no armazenamento do navegador.

### Backup real (cópia local, fora do repositório)

Migração (comparada campo a campo com o arquivo): 3 planos preservados. Plano ativo: 3 simulados, 15 provas anteriores, 298 linhas de Log, 11 sessões, 13 revisões e 2 recuperações; os outros dois planos: 1 simulado e 15 provas anteriores cada, 5 linhas de Log. Nenhum item se perde. As únicas diferenças vêm da migração que já existia (normalização de `editalItens`, mesma contagem) e do `concursos`, que sobe para o nível do cofre. Perfil neutro criado uma vez, sem preset, sem tentativas nem avaliações; ida e volta idêntica; restaurar um backup sem perfil mantém o perfil atual. (Um relato anterior citava \"3 provas\": eram os simulados, `provas`, e não as 15 `provasAnteriores`.) Scripts de auditoria com o backup: 27 PASS, 16 PASS e 9 PASS, 0 FAIL. O arquivo não entrou no repositório, no PR nem em arquivos do projeto.

## O que foi implementado

- Perfil de aprendizagem (por pessoa), catálogo de 58 métodos, questionário, exceções por matéria, métodos próprios, exportar/importar preferências.
- Tentativas (`intervencoes`) e avaliações pré/pós/retenção por plano, em pontos percentuais.
- Escolha determinística de protocolo (perfil, contexto, tempo, cooldown, experimentação opcional) e replanejamento.
- Hoje: bloco "Como estudar" com "Por quê", "Começar", "Mudar método" e detalhes. Recuperação: histórico "Tentativas de método". Desempenho: "Eficácia dos métodos".
- Nada chama IA, API ou rede. Campos novos são opcionais; a versão do estado não mudou.

## Itens acrescentados depois do primeiro fechamento

- **O que combina com cada matéria** (Perfil → "O que combina com cada matéria"): a pessoa marca quais famílias de método combinam com cada matéria; o palpite dela vale no lugar da hipótese de fábrica daquela matéria e só desempata, nunca libera método bloqueado. "Voltar ao padrão" remove o palpite.
- **Materiais opcionais**: nome, link http(s) e "onde parei", ligados a uma matéria, a um assunto e/ou a um método. Aparecem no Hoje só quando existem, ficam nos Detalhes e no Perfil ("Materiais"). O app nunca abre nem lê o material e o plano funciona sem eles.
- **Prompts para outra IA**, sem API: Hoje → Detalhes → "Pedir ajuda a outra IA" gera texto local (roteiro de áudio, roteiro de videoaula, tabela comparativa, exemplos e analogias, questões originais, plano de microestudo, indicação de materiais). A resposta de "indicar materiais" é colada de volta em JSON `buda-materiais` v1 e passa por prévia: cada item precisa apontar para matéria e item do edital que existem e, se citar método, para um do catálogo; link só http(s) e marcado como "não verificado"; nada é gravado sem a confirmação e nada toca em nota, incidência ou preferência.
- **Exportação de auditoria**: `node --experimental-strip-types scripts/auditoria/exportar-aprendizagem.mjs . saida.md [backup.json] [AAAA-MM-DD]` gera um Markdown com arquivos-fonte, schemas, critérios, comandos e, para cada assunto com plano, a recomendação com o "por quê", as alternativas e o que foi descartado (mesma função da tela Hoje). Sem backup usa dados fictícios; um exemplo está em `docs/auditoria-aprendizagem-exemplo.md`. Não lê nem escreve credenciais.

## Limitações e riscos

- Sem hora no Log, só se compara por dia: lançamentos do mesmo dia ficam fora, salvo vínculo manual.
- A hipótese de fábrica por matéria (`HIPOTESES_DE_ADEQUACAO`) segue no código como ponto de partida; a pessoa a substitui por matéria na tela.
- Verificação visual feita só por medidas de layout e contraste, sem inspeção humana de capturas.
- Tentativa sem questões inéditas depois segue em andamento até somar o tempo previsto ou até alguém usar "Encerrar tentativa".
- Os scripts de auditoria que dependem do backup real não foram rodados; só o sintético (15 PASS, 0 FAIL; os testes que precisam do backup foram pulados).

## Guia curto de uso

1. **Perfil** (Configurações, Perfil de aprendizagem): responda o questionário ou marque métodos como preferido, aceito, experimentar ou bloqueado. O exemplo pronto só é aplicado se você pedir.
2. **Hoje**: em um assunto com plano de recuperação ou diagnóstico aparece "Como estudar". Veja o "Por quê", toque em "Começar com este método" ou em "Mudar método" (vale só para essa tentativa).
3. **Recuperação**: "Tentativas de método" mostra tempo, antes/depois em pp e retenção.
4. **Desempenho, Eficácia dos métodos**: filtre por matéria, contexto e período. Sem tentativas válidas suficientes não há ranking, só os dados disponíveis.
