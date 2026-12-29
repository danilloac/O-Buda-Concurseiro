# Gestor autônomo — fase 4 (28/12/2026)

Depende do PR #138 (módulos de aprendizagem, pré-requisitos e testes de aceite).

## 1. Sinais de aprendizagem e pré-requisitos na escolha (9.3 e 10.2)
- **Pré-requisitos** viram o critério `fundamento` de prioridade (Ajustes > critérios, peso padrão 0, como os outros). Com peso, o assunto fraco que é base obrigatória de assuntos valiosos ganha um ajuste no fator, no máximo igual ao peso. O ganho e o retorno do fundamento e dos dependentes **não mudam** (sem dupla contagem) e a ordem de ganho de pontos continua mandando. Sem relações informadas ou com peso zero, nada muda. Ciclo recusado; fundamento forte não aparece.
- **Memorização e estagnação** agora são por assunto (`sinaisDoAssunto`: só o Log e as sessões ligados ao assunto) e mudam a **atividade** do plano de recuperação, não a ordem: possível memorização manda reavaliar só com inéditas; estagnação insere "Trocar o método" (10 min, entra no custo do plano) antes da reavaliação, que continua a última atividade. As frases vão ao "Por que esta?".

## 2. Estratégia de tempo na prova (seção 14)
`estrategiaDeProva.ts` (v1), card "Tempo durante a prova" na Nota simulada. Pede a duração do edital (campo novo `duracaoMin` nas regras). Reserva 10% para marcar e revisar, ordena do que domina ao que não domina (sem medida por último), distribui o tempo pelas questões com ajuste de 0,8 a 1,2 pelo acerto previsto, dá marcos de controle, compara com o seu ritmo dos simulados (folgado, justo, apertado) e diz o que fazer com a questão duvidosa conforme a penalização (errada anula certa: só com 50% de certeza). Sem duração ou sem quadro, pede o dado.

## 3. Resultado oficial da prova por prompt e resposta colada (seção 14)
`resultadoOficial.ts` (contrato v1), caixa "Importar o resultado oficial da prova" na tela Simulados: copia o prompt, cola o JSON, confere (acertos não passam das questões, matéria desconhecida ou repetida é descartada e avisada), salva como simulado marcado `oficial`. Reimportar o mesmo concurso e data substitui. Não cria incidência. O card "Previsto × resultado" usa o último simulado, oficial ou não.

## Provisório
Limiares de memorização e estagnação; ajuste de 0,8 a 1,2 e reserva de 10% da estratégia de tempo (regras de bolso, sem calibração); peso do critério `fundamento` (a pessoa escolhe).

## Não feito
P2 (flashcards, notificações, widget e offline além do PWA, relatório periódico novo). A estratégia de tempo usa o acerto da projeção intermediária e não separa tempo por dificuldade da questão.
