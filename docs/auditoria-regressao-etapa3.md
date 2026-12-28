# Auditoria de regressão (28/12/2026), etapa 3 (final): P1, critérios de aceite e relatório das três etapas

Arquivo de origem: `buda-auditoria-regressao-28-12-2026.md` (auditor sem acesso ao código, sessão sem provas ativas). Cada ponto foi conferido no código e em teste antes de mudar. Valem as decisões do Danillo: anulada conta na incidência; o app nunca chama IA (gera prompt, ele cola a resposta); a recuperação pode entrar sozinha na trilha, mas a matéria **não** passa na frente no dia; plano encerrado à mão não recomeça sozinho; regras de balanceamento do dia e nomes do app (Raiz, Ramos, Pausa, Ciclo) não foram tocados. Nenhum item desta etapa contraria essas decisões. Nenhum teste usou a conta ou o banco reais: só fixtures em memória e uma conta local de navegador.

## 1. O que se confirmou e o que não

| Ponto da auditoria | Confirmado? | O que foi feito |
|---|---|---|
| Frase "Está sem estudo registrado: voltar a ela evita esquecer o que já estudou" | **Não, já estava corrigido** na etapa 1: sem nenhum estudo, o app diz "o primeiro contato é o diagnóstico do que você já domina". A frase de esquecimento só sai quando há estudo e a matéria está parada, e traz os dias ("parada há 18 dias") | Só testes (os dois casos) |
| Separar ganho potencial, ganho provável, horas até reavaliar e prioridade por hora | **Parcial.** Três dos quatro já existiam separados (`ganho`, `horasAteReavaliar`, `porHora`). Faltava o **ganho provável** | Novo `ganhoProvavel.ts` (seção 2) |
| "Prova completa entre X (sem dados = zero) e Y (…)" chamada de faixa | **Sim**, em `PorConcurso.tsx`: a segunda ponta era uma suposição de imputação, não um limite | Agora são **cenários**: sem pontuar no que falta, se render como o medido (suposição) e **teto teórico** (tudo o que falta certo), este calculado à parte (`notaTeto`) |
| Saúde afirmando que a rotina cobre tudo com 206 assuntos sem diagnóstico; 18h07 estimáveis × esforço desconhecido | **Não se confirmou** no código atual: a Saúde já separa "pendências estimadas" de "assuntos sem diagnóstico, sem estimativa nenhuma, fora de qualquer faixa" e diz "ainda não dá para dizer que tudo cabe" (PRs #121 e #123) | Nada a mudar |
| "Três provas" lido como solidez | **Não se confirmou**: o texto trata como limiar mínimo e a baixa amostra é "inconclusiva" (`tendencia.ts`) | Nada a mudar |
| Equivalências: baixa confiança virando domínio confirmado | **Sim, em parte.** A ligação só sugerida pelo app (origem `auto`) entrava no domínio do assunto como as confirmadas, sem rótulo. A revisão em lote, o prompt externo e "um tópico liga a um item só" já existiam | Cada assunto passa a contar as questões que vieram de ligação só sugerida e, entre elas, de confiança baixa. Se **a metade ou mais** vem de confiança baixa, o assunto fica provisório e **não conta como aprendido**; o "Por que esta?" diz "N de M questões chegaram por ligações que o app só sugeriu… Confirme em Equivalências" |
| Progresso manual × cobertura automática do edital | **Já corrigido** no PR #123 (cartões separados) | Nada a mudar |
| Revisão adaptativa: proximidade **de cada concurso** | **Sim.** O limite da última revisão era a prova mais próxima do plano para qualquer tópico: um tópico só do TRT 4 (31/01) era cortado pela prova do TRT 8 (17/01) | `dataDaProvaDoTopico`: tópico exclusivo de um concurso usa a prova dele; tópico comum aos dois usa a prova **mais distante** que ainda vai acontecer; sem item ou sem prova datada do concurso, volta à regra antiga (nunca fica sem limite). Plano de um concurso só não muda |
| Revisão: ajuda da agenda reflete a automação | **Já estava**: "Agendar revisões (as datas saem do seu desempenho e da prova)" e "Escolher os dias" como ajuste | Nada a mudar |
| Recuperação na fila sem apertar "Seguir este plano", microjanelas, reserva da reavaliação | **Já corrigido** nos PRs #119 e #123 (início ao registrar, `minutosFeitosDoPlano`, atividade de questões inéditas dentro do plano) | Só testes |
| Recuperação: registrar execução, resultado, causa e próximo passo; meta não atingida recalcula | **Parcial.** Resultado e replanejamento existiam; **execução, causa e próximo passo não eram guardados** | `ResultadoRecuperacao` ganhou `minutos`, `causa` e `proximoPasso` (opcionais); aparecem em "Resultados dos planos" |
| Evolução com amostras comparáveis (inéditas × repetidas, intervalo, volume, domínio) | **Já coberto**: mistura de refeitas mudando mais que o limite desfaz a comparação, amostra mínima nos dois períodos, "um acerto não é domínio" (59 itens com 1 questão certa = 0 aprendidos) | Nada a mudar. **Parcial:** coortes por dificuldade e por banca ficam de fora (já constava na etapa 5 da correção) |
| Hoje enxuto com matéria/tópico, tempo, motivo, atividade e critério de conclusão | **Já atendido** (P2.1 da correção) | Nada a mudar |

## 2. Ganho provável (o ponto que ficou aberto na etapa 1)

Não existe base honesta para prometer um número fixo. O que foi feito:

- **Potencial** = quanto a nota sobe se o assunto (ou a matéria) chegar à meta. **Provável** = potencial × **taxa de captura**: a parte da distância até a meta que uma intervenção costuma fechar. **Horas até reavaliar** = custo da intervenção (etapa 1). **Prioridade por hora** = potencial ÷ horas.
- **Sem dados:** faixa **provisória** declarada, 25% a 75% do potencial (central 50%). É um ponto de partida arbitrário, e a frase diz isso ("taxa provisória, sem calibração").
- **Com dados observados:** cada plano de recuperação fechado é uma medida: `(acerto na reavaliação − acerto antes do plano) ÷ (meta − acerto antes)`, entre 0 e 1. Só entra o que tem pelo menos 5 questões antes e 5 na reavaliação, e só quando o assunto estava abaixo da meta. Com **3 ou mais** medidas, a taxa central é a mediana e a faixa vai do 1º ao 3º quartil. Planos não atingidos entram (não se escolhe só os que deram certo).
- **Limites ditos na tela:** é associação, não causa; planos nascem de resultados ruins, então a regressão à média tende a inflar a taxa.
- **A taxa não reordena nada.** É a mesma para todos os assuntos; usá-la na ordem seria contar o mesmo sinal duas vezes. Teste: calibrar com planos fechados muda o provável, mas a prioridade por hora e a ordem do dia ficam idênticas.
- **Onde aparece:** "Por que esta?" (matéria e assunto) e o detalhe do item na tela Edital (ganho provável com faixa e origem da taxa, mais "Tempo até reavaliar").
- **Situação:** **parcial por natureza**. O mecanismo está feito e testado; o número só deixa de ser provisório depois de 3 planos fechados na conta real.

## 3. Relatório das três etapas (PRs #124, #125, #126 e este)

Legenda: **Implementado** = código no ar. **Verificado** = teste automático que passa (e, onde indicado, tela conferida no navegador local). **Sem dados** = precisa da conta real ou de IA externa.

| Requisito | Implementado | Verificado | Sem dados / limite |
|---|---|---|---|
| P0 retificação só de um concurso não liga o cálculo por concurso | Sim (etapa 1) | `auditoriaRegressao1.test.ts` (19): sem quadro vazio, mesmo ganho nos dois escopos, rollback, texto "não comparáveis" | O 2,8 → 7,8 exato do auditor não foi reproduzido com os dados dele; o mecanismo (3,0 → 8,0 no fixture) foi |
| P0 retorno por hora pelo custo da intervenção, igual para matéria e assunto | Sim (etapas 1 e 1b, PR #125) | mesmos testes: cota não altera o ROI, mais tempo reduz, ganho zero não divide, 5 ou 14 itens rendem igual | Ordem do Hoje mudou (matérias de edital grande caem): conferir com registros reais |
| P0 frase contraditória do Próximo | Sim (etapa 1) | 2 testes novos (sem estudo × parada há dias) | |
| P0 ganho provável, calibrado por dados observados | Sim (esta etapa), taxa provisória até haver 3 planos fechados | 9 testes: provisória, calibrada, exclusões, plano real, não reordena | Calibração real só com a conta |
| P0 anuladas: aviso por convenção, total/anuladas/classificadas/sem classificação/convenção/esquema, reanálise, substituição idempotente | Sim (etapa 2) | `auditoriaRegressao2.test.ts` (23): 60/1/60, 2/1/2, 60/1/5, 2/3/2, 2/1/4, lote repetido, gabarito não muda incidência | Provas legadas reais e persistência na nuvem não verificadas |
| P0 tendência ponta a ponta (importar → incidência → previsão → ganho → ranking → Hoje; desativar, excluir, corrigir, retificar) | Já funcionava; etapa 2 só acrescentou testes | mesmos testes: A cai × B sobe, 10/100 × 1/10, poucas provas = inconclusiva | Backtest só com fixture; a tendência age no assunto dentro da matéria, não entre matérias |
| P1 Nota simulada: índice agregado × prova real; cenários em vez de intervalo; teto teórico | Sim (esta etapa; o rótulo "índice agregado" é da etapa pós-correções) | 3 testes (teto > medida > mínimo; prova toda medida: os três coincidem; texto da tela) + tela conferida a 390 e 1280 px | Regras de TRT 8 e TRT 4 por prompt externo: dependem da resposta colada |
| P1 Saúde: pendências estimáveis × esforço desconhecido | Já existia (PRs #121, #123) | `saude.test.ts` | |
| P1 três provas ≠ solidez | Já existia | `tendencia.test.ts` | |
| P1 equivalências: baixa confiança não vira confirmado | Sim (esta etapa) | 3 testes: sugerida contada, confirmada não, baixa predominante = provisório e não aprendido | Cobertura por concurso das equivalências e confiabilidade por item continuam como estavam (já mostram sugeridas × confirmadas) |
| P1 progresso manual × cobertura | Já existia (PR #123) | `auditoriaPosEtapa3.test.ts` | |
| P1 revisão adaptativa por desempenho, retenção, incidência e **concurso do tópico** | Sim (esta etapa, o concurso) | 7 testes: tópico só do TRT 4, só do TRT 8, comum, sem item, um concurso só, datas gravadas | Fatores calibrados com registros reais: não verificado |
| P1 recuperação integrada, microjanelas, reavaliação reservada, execução/causa/próximo passo | Sim (início automático e microjanelas: PRs #119 e #123; execução, causa e próximo passo: esta etapa) | 3 testes novos + os de `auditoriaPosEtapa3` | Replanejar é regra nova: validar com uso real |
| P1 evolução com amostras comparáveis | Já existia | `indicadores.test.ts` (refeitas × inéditas, amostra mínima) | Coortes por dificuldade e banca: não feitas |
| Critério de aceite 3: regressão das prévias nos dois escopos, ROI com mesmo horizonte, anuladas com legado, tendência crescente/decrescente, recálculo após importação, revisão adaptativa, recuperação | Sim | etapas 1 a 3 (lista acima) | |
| Critério de aceite 4: nenhum dado ou banco de produção usado | Sim | fixtures em memória; navegador local com conta de teste, sem nuvem, sem capturas salvas | |
| Critério de aceite 5: nenhuma IA paga | Preservado | `correcaoEtapa5.test.ts` varre o código e o `package.json` | |

## 4. Telas conferidas no navegador

Ambiente local (Vite), conta de teste montada a partir de um fixture (TRT 8 e TRT 4, três planos de recuperação fechados), sem nuvem, sem salvar capturas, a 390 e a 1280 px, sem erro no console e sem rolagem horizontal:
- **Nota simulada → Por concurso** (cobertura de 44%): "Para a prova completa há cenários, não um intervalo: sem pontuar nada no que falta, 1,94; se o que falta render como o medido, 4,85 (suposição, não previsão); acertando tudo o que falta, 7,94 (teto teórico)."
- **Edital → Ver números**: "Ganho provável: cerca de 0,27 ponto ao reavaliar (faixa de 0,20 a 0,47), taxa calibrada com 3 planos fechados" e "Tempo até reavaliar".
- **Recuperação → Resultados dos planos**: "Executado: N min de estudo do assunto" e "Causa predominante".
- **Hoje** abre sem erro. A frase do Próximo e a ligação sugerida são texto do "Por que esta?", cobertos só por teste (não foram abertos na tela).
- **Não conferido na tela:** prévia da retificação e provas anteriores com provas reais (sem provas na conta de teste).

## 5. Arquivos e rollback

`ganhoProvavel.ts` (novo), `dominioAssunto.ts` (`captura`, `ligacao`, `ligacaoBaixaPredomina`, `ehAprendido`), `dominioMateria.ts` (`captura`), `notaSimulada.ts` (`notaTeto`), `revisaoAdaptativa.ts` (`dataDaProvaDoTopico`), `recuperacao.ts` e `tipos.ts` (`minutos`, `causa`, `proximoPasso`, opcionais), telas `Edital.tsx`, `Recuperacao.tsx` e `PorConcurso.tsx`. Testes: `auditoriaRegressao3.test.ts` (27). Total do projeto: 725 testes passam. Sem migração: campos novos são opcionais e os resultados antigos continuam válidos. Reverter o PR devolve o comportamento anterior sem perda de dados.
