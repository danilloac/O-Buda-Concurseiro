# Motor de aprendizagem adaptativa

Documento técnico curto, atualizado a cada etapa. Código novo em `src/dominio/aprendizado/`. Nenhuma IA é chamada: tudo é regra determinística, estatística e dados locais.

## Etapa 1: dados, catálogo e perfil (este PR)

**O que existe**
- `aprendizado/metodos.ts`: catálogo genérico de 58 métodos em 7 famílias, com id estável, formato, técnica, recursos exigidos e duração mínima e sugerida de UMA sessão. Contextos (`exclusivo`, `caminhada`, `academia`, `tarefas`, `passageiro`, `computador`, `outro`) filtram por viabilidade (`cabeNoContexto`): caminhada, academia e tarefas só aceitam áudio. `emParalelo` marca a execução junto de outra atividade, que não se compara a estudo concentrado.
- `aprendizado/perfil.ts`: perfil de aprendizagem da pessoa. Seis estados por método (sem preferência, preferencial, aceito, quero experimentar, não me adapto, indisponível), em escopo global, por matéria ou por tópico; a regra mais específica vence (`estadoDoMetodo`). `podeRecomendarSozinho`: bloqueado e indisponível nunca; "quero experimentar" só com a experimentação ligada. Catálogo editável: métodos próprios (`u-N`), renomear, mudar duração, arquivar (o histórico continua achando o método).
- Questionário de 10 perguntas genéricas, com várias respostas, "outro", "nenhuma" e "não sei". Ele só gera **sugestões**; cada uma é aplicada só se a pessoa marcar. Respostas em conflito (gosta e tem dificuldade do mesmo método) e preferências já salvas ficam desmarcadas.
- Preset de exemplo (`PRESETS`), nome neutro, aplicado só por ação da pessoa, com prévia; por padrão só preenche o que está sem preferência. Nenhum outro arquivo do motor o referencia (teste).
- Exportar e importar só preferências (`buda-preferencias` v1): nada de evidência, registro ou dado do plano. Preferências por matéria ou tópico não são trazidas (os ids são de outro plano).
- `aprendizado/tipos.ts`: modelo de dados das etapas seguintes (protocolo, intervenção, avaliação, resultado, registro da recomendação), todo opcional no estado (`intervencoes?`, `avaliacoes?`).

**Onde o perfil mora.** No cofre (`Cofre.perfil`), ao lado dos planos: é da pessoa, vale para todos os planos, e segue a sincronização, o backup e a restauração. As evidências (etapa 2) ficam em cada plano.

**Migração.** Sem mudar a versão do estado. Documento antigo, sem perfil, ganha um perfil neutro **uma vez** (`desserializar`; o id é fixo e a data vem do plano, então ler de novo dá o mesmo perfil). Campos que faltarem voltam ao neutro. Restaurar um backup sem perfil mantém o perfil atual (`cofreRestaurado`). Dados antigos sem método continuam "método desconhecido": nada é inferido de "aula" nem de "revisão".

**Tela.** Configurações → Perfil de aprendizagem (`/perfil-aprendizagem`).

**Limitações.** O perfil ainda não influencia a recomendação do Hoje (etapa 3 e 4). Não há multiusuário local: o perfil é um por cofre (por conta, quando há login).

## Etapa 2: intervenções e avaliações comparáveis

**Código.** `aprendizado/eficacia.ts` (cálculos puros) e `aprendizado/intervencoes.ts` (registro, avaliações, resultado, agregação). `recalcularEvidencias` roda depois de cada mudança no estado (`Estado.tsx`) e devolve o mesmo objeto quando nada muda (idempotente).

**Fórmulas e limiares** (`CRITERIOS_EFICACIA`, configuráveis, heurísticas iniciais e não validação estatística universal)
- pAntes = acertos inéditos pré ÷ inéditas pré; pDepois igual para o pós. Delta = 100 × (pDepois − pAntes), em **pp**. 10/20 → 15/20 é +25 pp, nunca +25 pontos de prova.
- Retorno observado = delta ÷ horas efetivas (minutos das sessões ligadas, cada sessão uma vez). Sem tempo: indisponível (null), nunca infinito.
- Intervalo de Wilson para proporções; Newcombe para o delta. Fração da distância até a meta = (pDepois − pAntes) ÷ (meta − pAntes), só para pAntes abaixo da meta; a piora fica guardada com sinal negativo e só a previsão é limitada a 0..1.
- Ganho provável = potencial × captura, nunca acima do potencial; retorno esperado = ganho provável ÷ horas (0 sem custo). Captura suavizada por shrinkage (peso do prior = 3 tentativas; cada tentativa conta uma vez).
- Tentativa válida: ao menos 10 inéditas antes e 10 depois, condições comparáveis (bancas em comum quando conhecidas) e não abortada. Comparar métodos exige 3 tentativas válidas; evidência: sem evidência, provisória, limitada (3), moderada (6), alta (9).
- Retenção: 7 dias depois do fim, com ao menos 5 questões. Queda de 10 pp ou mais em relação ao pós = sustentação baixa.

**Ordem no tempo.** O Log só tem a data. Pré = antes do dia de início (janela de 60 dias). Pós = depois do dia do fim. Linhas do mesmo dia, durante a tentativa ou com a tentativa em andamento ficam **excluídas com o motivo**, a menos que a pessoa as ligue à mão (`vincularQuestoes`). Linha sem `refeitas` informado não é inédita confirmada. Outra tentativa ao mesmo tempo no mesmo assunto deixa a atribuição incerta (qualidade limitada).

**Estados do resultado:** pendente, abortado (interrompida sem dado, não é fracasso), inconclusivo, sem melhora clara (uma tentativa não prova ineficácia), melhorou, piorou, pendente de retenção, meta atingida.

**Protocolo executado.** `trocarProtocolo` guarda o original e a justificativa uma única vez; o resultado vai para o executado. Agregação (`eficaciaPorProtocolo`) por protocolo e por contexto: estudo concentrado e áudio em paralelo nunca se misturam; tentativas sem protocolo conhecido ficam em "método desconhecido", fora do ranking.

**Limitação.** Ainda nada cria tentativas sozinho: o botão Começar do Hoje (etapa 4) e a escolha do protocolo (etapa 3) vêm depois. O ganho estimado em pontos de prova por tentativa fica para a etapa 3 (precisa do motor de pontuação).
