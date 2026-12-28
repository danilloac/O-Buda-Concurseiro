# Correção, etapa 4 (P1): prioridade, recuperação, revisões, evolução e reta final

Origem: `prompt-correcao-buda-concurseiro.md`, seção P1. Valem sobre o arquivo os pedidos do Danillo: **anulada conta** na incidência, **nada chama IA**, regras de balanceamento do dia (5 matérias, 15 a 60 min, 10% erros, 20% revisão, 70%) e nomes do app (Raiz, Ramos, Pausa, Ciclo).

Em aberto, decisão dele: a matéria com plano de recuperação continua esperando a vez pelo ganho de pontos (não foi passada na frente).

## Situação por requisito

| ID | Situação antes | O que mudou nesta etapa | Status |
| --- | --- | --- | --- |
| P1.1 motor | Ganho por hora do assunto (incidência com tendência × lacuna × valor da questão ÷ esforço), critérios opcionais, "Por que esta?" | **Custo de reavaliação** (10 questões inéditas, 15 se crítico) entra no esforço; **faixa** do ganho por hora conforme a confiança do domínio (±5/10/20 pontos); **versão do cálculo** (`prioridade-v2`) no assunto e na explicação. Piso de cobertura e orçamento de diagnóstico já existiam: um assunto por matéria, até 5 matérias, assunto novo diagnosticado primeiro. | Implementado |
| P1.2 microjanelas | Já corrigido (etapas anteriores) | Nada alterado | Já existia, preservado |
| P1.3 domínio | Já existia (7 estados, confiança, chute, refeitas, retenção/velocidade com peso 0) | Nada alterado | Já existia |
| P1.4 recuperação | Plano só tinha resultado enquanto o assunto seguia fraco; ao atingir a meta o plano sumia sem registro; fim com uma sessão boa | **Resultado gravado** (`resultadosRecuperacao`, só cresce) e lista na tela; **meta e nº de questões guardados** ao seguir o plano (não é 80% universal); só termina com a meta confirmada em **2 dias diferentes** (um dia só = "a confirmar"); ao atingir, **agenda consolidação aos 7 e 30 dias**, ligada ao plano; fecha sozinho a cada mudança, sem depender de abrir a tela | Implementado; "Seguir este plano" ainda é o botão que começa a contagem |
| P1.5 revisões | Prazos adaptativos por acerto/erros/incidência | **Sessão sem tópico não conclui mais todas as vencidas**: só as mais antigas que cabem nos minutos; **tendência do assunto** (alta ×0,9, queda ×1,1, só com ajuste validado e confiança não baixa); revisão pós-recuperação rastreável (`origem`, `recuperacao`); textos "Tudo em dia" trocados quando não há nada agendado | Implementado |
| P1.6 evolução | Já existia (retorno real, edital por etapa) | Nada alterado | Já existia |
| P1.7 prazo | Tempo livre × pendências com ordem de importância | Entram **diagnóstico** dos assuntos sem dado e **revisões vencidas**; **cobertura parcial** (quantas pendências têm estimativa, quantos assuntos sem diagnóstico) e **faixa** do tempo pedido (palpite de 30 min por item sem estimativa, rotulado como palpite) | Implementado |

## Arquivos
`recuperacao.ts` (fecharRecuperacoes, progressoPorChave), `agendadas.ts`, `revisaoAdaptativa.ts`, `dominioAssunto.ts`, `multiConcurso.ts`, `prioridade.ts`, `tempoAteProva.ts`, `tipos.ts` (campos opcionais, sem migração), `Estado.tsx` (fecha planos após cada mudança), telas Recuperação e Agendadas, `RegistrarSessao.tsx`. Testes: `etapa4P1.test.ts` e ajustes em `recuperacao`, `agendadas`, `quadroConcurso`.

## Fórmulas novas
- `porHora = ganho ÷ (horas do assunto + custo de reavaliação)`; custo = (10 ou 15 inéditas) × min por inédita ÷ 60.
- Faixa: ganho recalculado com domínio estimado ± margem (alta 0,05, média 0,10, baixa/sem dados 0,20).
- Recuperação atingida: acerto nas inéditas ≥ meta do plano, com ≥ nº de questões da reavaliação e questões em ≥ 2 dias.
- Sessão sem tópico: vagas = máx(1, ⌊minutos ÷ min por revisão⌋).

## Rollback
Campos novos opcionais (`resultadosRecuperacao`, `recuperacoes[].questoes/meta/fechada`, `agendadas[].origem/recuperacao`): reverter o PR os ignora. Nada foi apagado. As revisões de consolidação podem ser ignoradas ou apagadas na tela Revisão.

## Não feito / precisa de dado real
- Registro de causa em lote e plano de recuperação iniciado automaticamente sem o botão (hoje só conta depois de "Seguir este plano").
- Coortes de evolução por banca/dificuldade além do que já existia; retorno real só calibra com amostra (como antes).
- O custo de reavaliação muda a escala do "por hora" dos assuntos (menor que antes): a ordem dentro da matéria pode mudar um pouco. Validar com seus registros reais.
