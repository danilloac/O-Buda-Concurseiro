# Gestor autônomo — fases 1 e 2 (28/12/2026)

Base: prompt mestre de 22 seções (T01 a T48). Esta fase fez o inventário honesto e fechou as lacunas puras do motor. Nada chama IA.

## Linha de base
83 arquivos de teste e 841 testes passavam antes. Depois da fase: 84 arquivos, 859 testes, `tsc` limpo.

## Novos módulos (src/dominio)
- `aprendizagem.ts` (v1): possível memorização (refeitas × inéditas, 10 de cada lado, diferença de 20 pontos) e estagnação (4 avaliações, 120 min, melhora mínima de 5 pontos). Nunca afirma a causa; sem amostra diz "inconclusivo".
- `prerequisitos.ts` (v1): valida relações (sem auto-referência, repetida ou ciclo) e destaca fundamento fraco de assunto valioso. O ganho destravado só informa a prioridade, não se soma ao do fundamento.
- `simulacaoCarga.ts` (v1): 60/120/180 min por dia sobre uma cópia do estado; usa o mesmo `tempoAteProva`. Aparece em Saúde > Tempo até a prova ("E se eu estudasse mais por dia?"). Não grava nada.
- `baixaEnergia.ts` (v1): fila leve (revisão, erros, aula), matéria prioritária encurtada e não esquecida, pausa sem cobrança.
- Testes: `gestorAutonomo.test.ts` (T06 a T09, T20, T21, T23, T24, T38, T39, T40, T41).

## Matriz dos testes obrigatórios
Legenda: **teste** = coberto por teste automático nesta fase; **existe** = funcionalidade entregue em PR anterior (#89 a #137), mas sem teste com o ID do prompt, a revalidar na fase 2; **módulo** = motor pronto e testado, falta ligar à tela; **ausente**.

| T | Situação |
|---|---|
| T01 | existe (Central, fila de dados, assistente de importar); revalidar |
| T02 | existe em parte (reaproveita planos e provas); falta a regra "nunca pedir de novo" medida |
| T03, T04 | existe (prompts por contrato, prévia, linhas inválidas); falta prompt de complemento só dos pendentes — ausente |
| T05 | existe (incidência com anuladas, PR #113); falta teste com o ID |
| T06 a T09 | **teste** |
| T10 | existe (substituir prova corrigida, PR #125); revalidar |
| T11 | existe em parte; revalidar |
| T12 | existe (retificação por concurso, PR #124/#117) |
| T13 | existe (quadro previsto, PR #129) |
| T14 a T17 | existe (tendência, backtest, homologação PR #128); revalidar T15 e T17 |
| T18, T19 | existe; revalidar |
| T20 | existe (7 estados e confiança, PR #89) |
| T21 | **teste** (módulo); **módulo**: falta mostrar na tela do assunto |
| T22 | existe; revalidar |
| T23, T24 | **teste** (fórmula) |
| T25, T37 | existe (PR #128, #121 a #127); revalidar |
| T26 | existe (microjanelas, `tenhoMinutos`) |
| T27, T28 | existe em parte (foco persistente, ritmo); revalidar |
| T29, T30 | existe (recuperação, reavaliação); inclusão automática na trilha: revalidar |
| T31 | existe (revisões adaptativas, PR #92) |
| T32, T33, T34 | existe (multiconcursos, cenários); revalidar |
| T35 | existe (Saúde diz esforço desconhecido) |
| T36 | existe em parte |
| T38 | **teste** (módulo); **módulo**: falta ligar à recuperação |
| T39 | **teste** (módulo); **módulo**: falta fonte das relações (prompt) e uso na prioridade |
| T40 | **teste** e **tela** (Saúde) |
| T41 | **teste** (módulo); **módulo**: falta opção nos ajustes e ligação à fila de Hoje |
| T42 | existe em parte (simulados e nota simulada); resultado pós-prova ausente |
| T43, T44 | existe em parte; medir campos obrigatórios (fase 2) |
| T45, T46 | existe (redesign, backup, migração) |
| T47 | existe (PR #88: só prompt e resposta colada) |
| T48 | ausente como teste de ponta a ponta |

## Pendências para a fase 2
1. Ligar `aprendizagem`, `prerequisitos` e `baixaEnergia` às telas (assunto, recuperação, Hoje e Ajustes).
2. Prompt de complemento só dos registros pendentes (seção 3).
3. Resultado pós-prova e comparação com a previsão (seção 14).
4. Testes com os IDs T01 a T05, T10 a T19, T22, T25 a T37, T42 a T48; teste de tarefa de 15 minutos com contagem de campos manuais.
5. Fila de solicitações de dados com status e adiamento (seção 4.1): conferir o que a Central já cobre.

## Fase 2 (mesmo PR)
Ligado ao fluxo do app:
- **Fila de dados** (`filaDeDados.ts`): Central > Resumo, "O que o Buda precisa saber", em 3 níveis de impacto, com adiar 7 dias, "Não tenho" e reabrir. Campo opcional `solicitacoes` no estado. T01, T02.
- **Complemento** (`promptComplemento.ts`): botão "Copiar prompt só destes pontos" na prévia de cada prova com erro, em Central > Provas > Adicionar. T04.
- **Baixa energia** (`baixaEnergia.ts`): botão "Baixa energia hoje" no painel "Tempo disponível agora" do Próximo estudo; vale só no dia e neste aparelho; o Ciclo não muda. T41.
- **Memorização e estagnação** e **pré-requisitos** (com prompt, leitura da resposta e recusa de ciclo): tela Recuperação, bloco "Sinais de aprendizagem". Campo opcional `prerequisitos`. T21, T38, T39.
- **Previsto × resultado** (`posProva.ts`): tela Simulados, para o simulado mais recente. T42.
- **Recuperação e diagnóstico na trilha** (13.3, T29, T30): já existiam no Hoje (PR #128); o plano começa sozinho ao registrar questões do assunto.

Testes: `matrizT.test.ts` liga cada ID a um teste que o cobre (e quebra se o teste sumir), checa que nenhum código chama IA (T47) e testa a leitura de pré-requisitos. Total: 902 testes.

## Fase 3: testes restantes
`aceiteGestor.test.ts` cobre T11, T16, T18, T19, T22, T25, T28, T30, T34, T36, T43, T44 e T48 e a tarefa de 15 minutos; T37 aponta para o "teste 8" de `aceitacao.test.ts`. `matrizT.test.ts` liga os IDs. Total: 920 testes.
- **Regra corrigida por um teste (T28):** o tempo por questão usava dias com cronômetro esquecido ligado (630 s por questão em vez de 60). `tempoPorQuestao` agora ignora dias com ritmo fora de 10 a 900 s por questão.
- **Tarefa de 15 minutos:** com edital e lote de provas, o registro exige só questões e acertos; matéria, tópico, tipo, duração e data vêm da sessão; ficha da prova (concurso, banca, data, total) vem da resposta colada e é só confirmada.

## Provisório por falta de dados reais
Captura do ganho provável (usa 50% enquanto há menos de 3 planos fechados), tendência (só vale quando o backtest valida), memorização e estagnação (limiares iniciais), retorno por hora e ritmo por questão (precisam de uso real para calibrar), baixa energia (sem calibração com o seu uso).

## Não feito
- P2: flashcards integrados à revisão, notificações opcionais, widget e offline além do PWA atual, relatório periódico automático novo, gamificação opcional além das conquistas atuais.
- Pré-requisitos e sinais de aprendizagem ainda não entram na ordem da fila (só informam).
- Planejamento da distribuição de tempo durante a prova.
- Pós-prova só por simulado; não há importação do resultado oficial por arquivo.
