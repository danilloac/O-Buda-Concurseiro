# Relatório de homologação: tendência, prioridade e recuperação

Gerado por `src/dominio/homologacaoV3.test.ts` (`npm test`). Não tem data nem hora de propósito: se este arquivo mudar, o cálculo mudou. Todos os dados são fixtures em memória; nenhuma conta nem banco reais foram lidos ou gravados, e nenhuma IA foi chamada.

## Versões dos algoritmos

| Algoritmo | Versão |
|---|---|
| Prioridade (ganho por hora, custo da intervenção) | prioridade-v3 |
| Tendência dos assuntos | tendencia-v1 |
| Incidência pelas provas anteriores | incidencia-v2 |
| Prompt das provas anteriores | prompt-provas-v3-restantes-nomeados |
| Contrato detalhado da prova | detalhado-v1 |

## Resultado: 23 de 23 cenários passaram

| # | Requisito | Entrada | Esperado | Obtido | Situação |
|---|---|---|---|---|---|
| H01 | Sugerir no Hoje com adiar e recusar, sem duplicar nem recomeçar sozinho | Plano elegível sem nenhum registro; adiado até 04/01; recusado; registro de questões depois de recusar; "Seguir" depois de recusar | visível; adiado some e volta na data; recusado some e não recomeça ao registrar; Seguir reabre | sugerido true; adiado false; no dia 04/01 true; recusado false; recomeça ao registrar false; após Seguir: seguindo true, recusado false | passou |
| H02 | Evitar duplicar tarefas | Seguir duas vezes; recusar um plano com prova em 15/02 | uma só entrada em recuperacoes; uma demanda de recuperação a menos depois de recusar | entradas 1; demandas de recuperação 4 → 3 | passou |
| H03 | Reavaliação por inéditas; distinguir bruto, repetidas e inéditas | 10 questões, 6 refeitas (6 acertos) e 4 inéditas (0 acertos) | bruto 6 de 10; refeitas 6; só as 4 inéditas contam para a reavaliação | bruto 6/10; refeitas 6; inéditas 4 com acerto n/d (vazio = ainda poucas para medir) | passou |
| P01 | Saúde: "As pendências com tempo estimado cabem na rotina; o esforço total é desconhecido" | Plano com assuntos sem estimativa completa e prova em 01/03 | se a leitura é parcial e cabe, a frase não diz "cobre o que está pendente" | As pendências com tempo estimado cabem na rotina: 19 h 15 min pedidos para 135 h livres até 28/02. O esforço total é desconhecido. Há itens sem estimativa de tempo (veja abaixo), e | passou |
| R01 | Tempo total do plano explícito, com reavaliação e análise de erros, sem dupla contagem | Quatro assuntos com 40% de acerto em 20 questões, sem causa marcada (plano começa por diagnóstico) | minutos = soma das atividades; exatamente uma atividade de reavaliação; retorno = ganho ÷ (minutos/60) | Diagnóstico 70 min + Refazer os erros 15 min + 15 questões inéditas 105 min = 190 min (reavaliação 105); ganho 0,1397; retorno do plano 0,04411/h; oportunidade do assunto 0,06208/h | passou |
| R02 | Tempo maior, ganho igual → retorno menor | Mesmo assunto com 1 e com 3 minutos por questão inédita | ganho igual; minutos maiores; retorno menor | ganho 0,13968 e 0,13968; 40 e 90 min; 0,20952 e 0,09312 por hora | passou |
| R03 | Cota semanal não altera o retorno com custo e dados iguais | Horas da semana dobradas | retorno do plano e minutos idênticos | 0,044110 → 0,044110; 190 → 190 min | passou |
| R04 | Plano com diagnóstico longo, plano curto, zero | Sem causa marcada (diagnóstico) e, no caso 2, os erros do assunto marcados como falta de teoria | todos os retornos finitos e não negativos; o plano com causa é diferente (e mais curto) que o diagnóstico | sem causa: Diagnóstico + Refazer os erros + 15 questões inéditas = 190 min; com causa: Teoria direcionada + 15 questões inéditas = 135 min; finitos true | passou |
| R05 | Fracionar nos tempos livres de 5, 10 e 15 minutos e contabilizar o tempo restante real | Plano de 190 min | a soma das sessões = minutos do plano, em qualquer janela | 5 min: 38 sessões, 190 min; 10 min: 20 sessões, 190 min; 15 min: 13 sessões, 190 min | passou |
| R06 | Mesmo cálculo em recuperação e recomendações | Primeiro plano da lista | a frase cita os minutos do plano, "já com a reavaliação" e o retorno por hora do plano | Plano de recuperação (prioridade alta): Causa provável, a confirmar: teoria (confiança média). Acerto de 40% em 20 questões, sem um trecho bom antes: o conteúdo provavelmente ainda não está firme. Enq | passou |
| T01 | A 10→1 por 100 × B 1→10 por 100 (mesma frequência acumulada) | 4 provas FCC (2 de 2022, 2 de 2026), 50 questões cada; Alfa 5,5,0,1; Beta 0,1,5,5; mesmo acerto (50%) e mesmo custo nos dois | histórica igual; A em queda, B em alta; previsão e ganho de B maiores; B é o assunto sugerido | histórica A 0,055 e B 0,055; estado A queda, B alta; previsão A 0,030 e B 0,081; ganho A 0,033 e B 0,089; sugerido n=2 | passou |
| T02 | Normalizar por exposição (10/100 = 1/10) | Antigas 5+5 de 50+50 (10%); recentes 1+0 de 5+5 (10%) | recente = anterior = 10%, variação 0, estável | recente 0,100; anterior 0,100; delta 0,000 pp; estavel | passou |
| T03 | Ausência de prova recente não é ausência de questão; três provas não são solidez | Só provas antigas (3); 2 provas datadas; 3 antigas + 1 recente | inconclusiva nos três casos de pouca base; confiança baixa com uma recente só | só antigas: inconclusiva (nenhuma prova dos últimos 2 anos: falta de prova não é queda); 2 provas: inconclusiva; 1 recente: estavel, confiança baixa | passou |
| T04 | Ausência no edital antigo não é zero | Quarto assunto (Delta) criado pela retificação de dezembro, sem questão nas 4 provas anteriores | marcado como novo e provisório, com parte maior que zero (não herda o zero de provas que não podiam cobrá-lo) | novo true; provisório true; esperado 3,000 questões; Assunto novo no edital: sem prova que o cobrasse, a previsão é provisória (parte média da matéria) e vale um diagnóstico antes de qualquer conclusão. | passou |
| T05 | Normalizar por exposição comparável (total oficial) | Quatro provas com 10% de taxa em totais 50, 50, 200 e 10 | taxa histórica de 10%, não a razão das contagens brutas | histórica 0,100 | passou |
| T06 | Backtest temporal sem vazamento, com métricas e condição de ativação | 7 provas anuais (A cai, B sobe); depois só a última prova é trocada; depois 5 provas | o erro das provas anteriores à última não muda; 4 provas testadas; simples pior que recência; com 5 provas fica não calibrado e sem ajuste | testes 4; calibrado true; erro médio simples 3,5875, recência 2,8745, tendência 2,7333; melhor meia-vida 1 ano(s); validado true; 5 provas: calibrado false, validado false | passou |
| T07 | Backtest inconclusivo não autoriza o ajuste | 3 provas de anos diferentes (limiar para avaliar, não garantia) | ajuste de tendência não aplicado (o backtest não tem provas para validar o ajuste) | ajuste aplicado false; base suficiente true | passou |
| T08 | Cadeia completa e desativar/reimportar | Base A↓/B↑ + duas provas novas em que Beta explode (12 e 13 de 50); depois as duas desativadas | incidência observada de Beta = 5+5+1+12+13; ganho de Beta sobe e o de Alfa cai; ao desativar, ganho igual ao de antes | observada Beta 36; ganho Beta 0,089 → 0,174; ganho Alfa 0,033 → 0,011; desativadas: Beta 0,089 | passou |
| T09 | Importação idempotente | A mesma prova (mesma ficha e mesmo texto) incorporada duas vezes | a segunda não cria prova nova nem soma a incidência | provas 5 → 5; incidência de Beta 23 → 23 | passou |
| T10 | Considerar cargo e especialidade na semelhança | Alvo: Analista Judiciário Área TI; provas de mesmo cargo, de outra área e de outro cargo | peso igual > outra área > outro cargo | igual 1,000; outra área 0,859; outro cargo 0,719 | passou |
| T11 | Alterar cota semanal não modifica o retorno com custo e dados iguais | Mesmas provas e registros; horas da semana dobradas | retorno do assunto e da matéria idênticos, e maiores que zero no assunto; a cota da matéria mudou de verdade | assunto 0,05370 → 0,05370; matéria 0,00000 → 0,00000; cota 10,50 h → 21,00 h | passou |
| T12 | Regra de pontuação por concurso no ranking | TRT 8 (soma, errada anula certa, 90 questões) e TRT 4 (média por blocos, mínimo 6, 60 questões) × plano sem quadro | o ganho total muda ao entrar o quadro de cada concurso (as escalas deixam de ser a de um quadro só) | ganho total sem quadros 3,000; com os dois quadros 12,750 | passou |
| T13 | Retificação pontual não altera o outro concurso; mostra o escopo | Item novo de Português só para o TRT 8, plano com TRT 8 e TRT 4 | quadro do TRT 4 igual; itens do TRT 4 iguais; linha do escopo cita TRT 8 e TRT 4 | quadro TRT 4 igual true; itens comuns+TRT 4 14 → 14; No escopo TRT 8: 13 → 14 itens. TRT 4: 14 itens, sem mudança. Total do plano: 15 → 16. 15 em comum são comparados; 1 nov | passou |

## O que este relatório não prova

- A calibração real do ganho provável e da tendência só existe com a conta do Danillo (3 ou mais planos de recuperação fechados; 3 ou mais provas datadas de anos diferentes). Aqui há só fixtures.
- Três provas são o limiar para começar a avaliar, não garantia estatística: com amostra pequena o resultado é "inconclusivo" e não ajusta nada.
- A tendência age no assunto dentro da matéria; a ordem entre matérias vem do ganho por hora (custo da intervenção), que a tendência só altera pela incidência prevista.
- Persistência na nuvem, login e sincronia entre aparelhos não foram exercitados.
