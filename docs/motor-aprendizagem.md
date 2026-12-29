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

## Etapa 3: escolha do método e replanejamento

**Código.** `aprendizado/protocolos.ts` (25 protocolos de fábrica, dimensionamento e divisão em sessões) e `aprendizado/escolha.ts` (`escolherProtocolo`, `replanejar`). Não é um motor paralelo: quem escolhe o ASSUNTO continua sendo o motor atual (ganho de pontos, cobertura, prazo, plano de recuperação). Aqui só se escolhe COMO estudar dentro do assunto. A causa vem das marcações do caderno de erros (`sinalDaIntervencao`); sem causa, o sinal é "desconhecida" e o protocolo é um diagnóstico curto.

**Decisão em passos** (`escolherProtocolo`)
1. Candidatos = protocolos do sinal do assunto.
2. Fora, com o motivo guardado: método bloqueado ou indisponível (a regra mais específica vence), "quero experimentar" com a experimentação desligada, método arquivado, primeira etapa que não cabe no contexto ou nos recursos, primeira etapa que não cabe na janela, protocolo com 2 tentativas válidas sem melhora dentro do cooldown de 30 dias. Etapas posteriores que o contexto não permite (questões durante uma caminhada) não eliminam o protocolo: ficam para um momento seguro.
3. Ordem, determinística: menos tentativas sem melhora; quem tem evidência real (3 ou mais tentativas válidas) vem antes e é ordenado por retorno esperado (pontos de prova por hora = potencial × captura suavizada ÷ horas); sem evidência, preferência da pessoa, depois a hipótese de adequação da matéria (subordinada ao perfil), depois menor custo, depois id.
4. Sem evidência, a taxa de captura é a mesma para todos os protocolos e não reordena nada (teste). O retorno em pontos por hora só aparece com evidência e com o ganho potencial do assunto; senão fica indisponível e a recomendação marca "provisória".
5. Sem candidato: devolve a explicação e a sugestão de ajustar perfil, contexto ou tempo, ou fazer um diagnóstico. Nunca lança erro.

**Experimentação.** Opt-in. Só com a experimentação ligada, fora de assunto crítico, a 21 dias ou mais da prova, e (a) na parcela configurável das oportunidades, por sorteio determinístico (hash do assunto, tentativa e data, reproduzível), ou (b) quando já há 2 tentativas sem melhora. Nunca randomiza perto da prova.

**Replanejamento** (`replanejar`, seção 7.4): meta atingida e mantida → consolidar com as revisões de 7 e 30 dias que já existem; meta atingida sem retenção medida → consolidar e agendar a reavaliação; melhora parcial → continuar; pendente, inconclusivo ou interrompido → coletar dados, separando falta de execução (menos de 50% do protocolo feito) de falta de efeito; sem melhora → trocar; piora → reexaminar pré-requisitos com ação diferente. A revisão antecipada de 3 dias do plano de recuperação é preservada. A retenção nunca é agendada na prova nem depois dela.

**Sessões.** `sessaoDoProtocolo` divide a etapa maior que a janela, guarda onde parou (`jaFeitos`) e respeita o limite de teoria contínua da pessoa. As questões cabem na quantidade que o minutos-por-questão do plano permite.

**Estagnação.** Os limiares antigos (120 min, 4 avaliações com 5 inéditas, 5 pp) são mantidos; o sinal agora também informa a janela (primeira e última data) e a qualidade (limitada quando há linhas sem `refeitas`). Sem evidência continua "inconclusivo".

**Limitações.** As hipóteses de adequação por matéria são uma tabela de código (`HIPOTESES_DE_ADEQUACAO`), ainda sem tela para editar. O Hoje e a Recuperação ainda não chamam `escolherProtocolo` (etapa 4).
