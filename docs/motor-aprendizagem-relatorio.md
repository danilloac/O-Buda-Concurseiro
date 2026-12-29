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
| A29 | não executado | O motor de prioridade existente não foi alterado e a eficácia fica em estruturas próprias, mas não há teste específico de novo edital preservando eficácia |
| A30 | existente | Anuladas contam uma vez na incidência (PR #113, testes de `dpq`/`central`); a eficácia não usa incidência. Sem teste novo cruzando os dois |
| A32, A33 | passou | `intervencoes.test.ts` (reprocessar não duplica; escopos por plano e assunto isolados) |
| A34, A35, A36, A37 | passou | `escolha.test.ts` (experimentação desligada nunca sugere; sem candidato explica e oferece diagnóstico; nada usa rede; retenção nunca depois da prova) |
| A38 | não executado | Sem verificação em navegador (tema escuro, celular, desktop). Só tipos e build conferidos; as telas novas usam as classes e variáveis de tema existentes |
| A43, A44 | passou | `intervencoes.test.ts` (áudio não vira acerto sem avaliação; reaproveita o Log sem duplicar) |
| A46, A47, A48, A49 | passou | `perfil.test.ts`, `escolha.test.ts` (perfil neutro; perfis A e B isolados; preset só por ação e edições persistem; troca manual vale só para a tentativa) |
| A50, A51, A52 | passou | `perfil.test.ts`, `escolha.test.ts` (limite de teoria individual; método novo vira candidato sem código; evidências por plano, preferências só migram ao importar) |

Resumo: 49 passou ou existente, 3 com ressalva (A29 e A38 não executados; A30 apenas por testes anteriores).

## O que foi implementado

- Perfil de aprendizagem (por pessoa), catálogo de 58 métodos, questionário, exceções por matéria, métodos próprios, exportar/importar preferências.
- Tentativas (`intervencoes`) e avaliações pré/pós/retenção por plano, em pontos percentuais.
- Escolha determinística de protocolo (perfil, contexto, tempo, cooldown, experimentação opcional) e replanejamento.
- Hoje: bloco "Como estudar" com "Por quê", "Começar", "Mudar método" e detalhes. Recuperação: histórico "Tentativas de método". Desempenho: "Eficácia dos métodos".
- Nada chama IA, API ou rede. Campos novos são opcionais; a versão do estado não mudou.

## Limitações e riscos

- Sem hora no Log, só se compara por dia: lançamentos do mesmo dia ficam fora, salvo vínculo manual.
- Tabela de adequação por matéria (`HIPOTESES_DE_ADEQUACAO`) é fixa no código e não editável na tela.
- Sem vínculo de material a método e sem modelos de prompt externo opcionais (seção 12 do pedido): não feitos.
- Telas novas sem verificação visual (ver A38).
- Os scripts de auditoria que dependem do backup real não foram rodados; só o sintético.

## Guia curto de uso

1. **Perfil** (Configurações, Perfil de aprendizagem): responda o questionário ou marque métodos como preferido, aceito, experimentar ou bloqueado. O exemplo pronto só é aplicado se você pedir.
2. **Hoje**: em um assunto com plano de recuperação ou diagnóstico aparece "Como estudar". Veja o "Por quê", toque em "Começar com este método" ou em "Mudar método" (vale só para essa tentativa).
3. **Recuperação**: "Tentativas de método" mostra tempo, antes/depois em pp e retenção.
4. **Desempenho, Eficácia dos métodos**: filtre por matéria, contexto e período. Sem tentativas válidas suficientes não há ranking, só os dados disponíveis.
