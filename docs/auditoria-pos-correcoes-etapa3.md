# Auditoria pós-correções, etapa 3 (P1 itens 6 a 10) e resultado final por requisito

Origem: `buda-auditoria-pos-correcoes.md`. Quem auditou não viu o código e usou uma sessão sem provas ativas, então cada ponto foi conferido no código e em teste antes de mudar. Valem as decisões do Danillo: anulada conta na incidência; o app nunca chama IA; a matéria com plano de recuperação **não** passa na frente no dia (segue o ganho de pontos); plano encerrado à mão não recomeça sozinho; regras de balanceamento do dia e nomes do app não foram tocados.

## O que se confirmou e o que não

| Item | Achado | Confirmado? | O que foi feito |
| --- | --- | --- | --- |
| 6 Revisão adaptativa | "Agendar revisões" é um checkbox manual, desligado | **Sim.** Sem marcar, nenhuma revisão nascia; o ajuste só agia depois da primeira revisão feita | Agendar revisões vem **ligado** (só em estudo, não em revisão). As datas saem sozinhas (`intervalosAutomaticos`): dias padrão × acerto no tópico **antes** do estudo (mín. 5 questões; <55% encurta, ≥85% estica), erros recorrentes, incidência e tendência (os mesmos sinais de `fatorDaRevisao`), e a última revisão até 2 dias antes da prova. Cada data guarda `modo` e `motivo`. "Escolher os dias" continua e vira ajuste (`modo: manual`). Idempotente por estudo. Ao fazer a revisão, as seguintes continuam sendo reagendadas pelo desempenho depois do estudo (já existia, PR #92/#118) |
| 6 | Sessão genérica conclui tópicos sem evidência | **Não** (corrigido no PR #118): sessão sem tópico só conclui as mais antigas que cabem nos minutos | Coberto por teste existente |
| 7 Recuperação | "Seguir este plano" manual | **Já corrigido** no PR #119: registrar questões do assunto fraco começa o plano. O plano já aparece no Próximo sem abrir a tela de gestão | Mantido |
| 7 | Próximo repetia a primeira atividade do plano | **Sim**: `etapaDoPlano` recebia 0 minutos feitos | `minutosFeitosDoPlano`: as sessões do assunto desde o início do plano avançam a etapa do Próximo (microjanelas de 5 min continuam de onde pararam). O tempo da reavaliação já estava no plano (atividade "questões inéditas") |
| 7 | Resultado fraco só registrava | **Sim**: o plano ficava fechado até a pessoa encerrar e seguir de novo | Meta não atingida: grava o resultado (`replanejado`), agenda **uma** revisão em 3 dias do assunto e tira o plano dos seguidos; o plano volta a ser sugerido com a causa e o domínio de agora e recomeça ao registrar questões (contando do dia seguinte). Sucesso (meta em 2 dias) segue agendando 7 e 30 dias. Plano encerrado à mão continua sem recomeçar |
| 8 Progresso do edital | "0% vistos, 0 com questões" com 59 assuntos praticados | **Sim**: os dois cartões usavam só a marcação manual; a etapa automática vinha das linhas | Cartões separados: "Marcado como visto" (à mão) + "N com estudo ou questões registrados"; "Revisados" mostra "N com questões no Log · M marcados 'Questões' à mão". `resumoDoEdital` ganhou `marcadosAMao`, `comEvidencia`, `comQuestoes`. **Aprendido** continua exigindo domínio confiável na meta: 59 itens com 1 questão certa = 59 só estudados, 0 aprendidos (teste) |
| 9 Retorno esperado | 0,34 (matéria) × 0,01 (assunto) sem explicar | **Parcialmente**: os dois números eram corretos e de bases diferentes (matéria: ganho ÷ tempo ideal inteiro, sem reavaliação; assunto: ganho ÷ (fatia + reavaliação)), mas o texto não dizia | A frase da matéria diz "matéria inteira", as horas do tempo ideal e que não conta a reavaliação; a do assunto diz "por hora do assunto", a fatia em horas, os minutos de reavaliação e que por isso difere do da matéria; a reta final diz "por hora da matéria". A medição do ganho real (`retornoReal.ts`) já exigia amostra mínima e rotula associação, não causa; não mudou |
| 10 Equivalências | Consistência, confirmação em lote, versões, duplicação | **Não se confirmou problema**: lote com prévia e itens desmarcáveis, prompt externo, `versoesDiferentes` e "um tópico liga a um item só" já existiam | Só testes novos: religar move a questão (soma igual) e confirmar o lote duas vezes não muda nada. "432 sugeridas ≠ 432 confirmadas" já aparece separado na Central e na Saúde (etapas 1 e 2) |

Também achado ao conferir no navegador (390 px): a tela **Saúde** (PR #121) estourava a largura em 103 px por causa do botão "Seguir o plano de recuperação de …" sem quebra de linha. Corrigido em `estilo.css` (`.saude-card`), igual no computador.

## Histórico de quadro e regra por ciclo (P0 item 3, ponto que faltava)

Já existe o histórico das mudanças do quadro e das regras de cada concurso (versão, data e resumo em `quadros[c].historico`). As notas dos **ciclos fechados** são recalculadas com o quadro e as regras de hoje, e a tela diz isso ("calculadas com o quadro vN e as regras de hoje; mudar o quadro refaz todos os ciclos"). É o recálculo histórico identificado que a auditoria aceita, **não** uma foto do quadro de cada ciclo. Fica como **parcial**: uma nota antiga não se reproduz depois de mudar o quadro.

## Telas conferidas no navegador

Ambiente local (Vite), conta de teste com TRT 8 e TRT 4, sem nuvem, sem salvar capturas. 390 px e 1280 px: Hoje, Edital, Recuperação, Central, Saúde, Nota simulada, Concursos e Revisão abrem sem erro no console e sem rolagem horizontal (depois da correção da Saúde). A folha de registrar estudo mostra "Agendar revisões" com datas automáticas e "Escolher os dias" (7 opções); registrando 30 min de Sintaxe com 40% de acerto antes, nasceram 2 revisões (1 e 5 dias, a de 30 caiu fora por causa da prova) com modo e motivo. **Não conferido na tela:** a prévia da retificação e as provas anteriores com provas reais (sem provas na conta de teste; cobertas só pelos testes de domínio).

## Resultado por requisito (as três etapas)

Legenda: **Corrigido** = mudança ou teste que passa; **Parcial** = feito com limite dito; **Não verificado** = precisa de conta real ou de IA externa.

| Requisito | Resultado | Evidência | Limite |
| --- | --- | --- | --- |
| P0.1 Aviso de prova parcial, anuladas, convenção do prompt | Corrigido (etapa 1) | `auditoriaEtapa1.test.ts` | Persistência com a conta real não verificada |
| P0.1 Duplicidade de lote | Corrigido | `provasIntegridade.test.ts` | Cadernos diferentes e migração de legado: não verificados |
| P0.2 Tendência ponta a ponta | Corrigido (já passava; etapa 2 só acrescentou testes) | `tendencia.test.ts`, `auditoriaPosEtapa2.test.ts` | Efeito no ranking de uma conta real: não verificado; a tendência age dentro da matéria, não entre matérias |
| P0.3 Quadro e regras por concurso no motor | Corrigido (etapa 2): ranking por matéria usa o quadro e a regra de cada concurso | `auditoriaPosEtapa2.test.ts` | Preenchimento por prompt de TRT 8 e TRT 4 separados: não verificado (exige IA externa) |
| P0.3 Histórico por ciclo | Parcial | seção acima | Recálculo identificado, sem foto por ciclo |
| P0.4 Prévia de retificação | Corrigido (etapa 1): mesma população, assunto novo sem incidência inventada | `auditoriaEtapa1.test.ts` | O 2,8 → 7,8 da auditoria não foi reproduzido com os dados dela; mecanismo corrigido |
| P0.5 "Em dia" com dados parciais | Corrigido (etapa 1): estado Parcial; "Completude dos dados" | `saude.test.ts`, `auditoriaEtapa1.test.ts` | |
| P1.6 Revisão adaptativa | Corrigido (etapa 3) | `auditoriaPosEtapa3.test.ts` (5) | Calibrar os fatores com seus registros reais; os dias à mão valem como ajuste |
| P1.7 Recuperação integrada à trilha | Corrigido (etapa 3), sem passar na frente do dia | `auditoriaPosEtapa3.test.ts` (4) | Replanejar é regra nova: validar com uso real |
| P1.8 Progresso do edital | Corrigido (etapa 3) | `auditoriaPosEtapa3.test.ts` (2) | |
| P1.9 Retorno esperado | Parcial: textos explicam base e custo | `auditoriaPosEtapa3.test.ts` (1) | Ganho real medido só com amostra comparável (`retornoReal.ts`), sem causalidade |
| P1.10 Equivalências | Corrigido (nada a mudar; mais testes) | `auditoriaPosEtapa3.test.ts` (1) | Classificação semântica depende de prompt externo |
| Anuladas na incidência | Corrigido | etapa 1 | |
| Quadro por concurso na Nota simulada e "índice agregado" | Corrigido | etapa 2 | |
| Relevância manual × incidência histórica | Corrigido | já existia | |
| Microjanela | Corrigido | já existia, preservada | |
| IA externa sem API | Preservado | prompt + colar a resposta | |
| Persistência, sincronização, migração de provas legadas, calibração do backtest | **Não verificado** | | Exigem a conta real |

## Arquivos e rollback

`revisaoAdaptativa.ts` (`intervalosAutomaticos`), `agendadas.ts` (`agendarAutomatico`), `recuperacao.ts` (`minutosFeitosDoPlano`, replanejar em `fecharRecuperacoes`), `editalInteligente.ts`, `dominioMateria.ts`, `dominioAssunto.ts`, `tenhoMinutos.ts`, `tipos.ts` (campos opcionais `modo`, `replanejado`), telas `RegistrarSessao.tsx`, `ProximoEstudo.tsx`, `Recuperacao.tsx`, `Edital.tsx`, `estilo.css`. Testes: `auditoriaPosEtapa3.test.ts` (13 novos), dois testes antigos ajustados (resultado fraco agora replaneja). Sem migração: reverter o PR volta tudo, as revisões já criadas continuam válidas (podem ser ignoradas na tela Revisão).
