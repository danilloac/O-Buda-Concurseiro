# Correção, etapa 5 (final): P2, testes de aceitação e relatório

Origem: `prompt-correcao-buda-concurseiro.md`. Onde o arquivo e os pedidos do Danillo divergem, valem os pedidos dele:
**anulada conta** na incidência (o arquivo manda excluir) e **o app nunca chama IA** (gera um prompt, ele cola a resposta). Regras do dia (5 matérias, 15 a 60 min, 10% erros, 20% revisão) e nomes do app (Raiz, Ramos, Pausa, Ciclo) não foram tocados.

## O que mudou nesta etapa

| Item | Antes | Agora | Arquivos |
| --- | --- | --- | --- |
| P1.4 causa em lote | Só uma causa por vez, tópico a tópico | Em "Marcar a causa de erros que já estão no Log": lista dos tópicos com erros sem causa, marcar vários, uma causa, um botão. Só preenche o que está sem causa, então repetir não conta duas vezes. "Confirmar as 5 de cima" nas causas prováveis | `causasErros.ts` (`errosSemCausaPorTopico`, `marcarCausaEmLote`, `confirmarSugestoesEmLote`), `CausasErros.tsx` |
| P1.4 recuperação sem o botão | Só contava depois de "Seguir este plano" | Registrar questões de um assunto que tem plano começa o plano sozinho (`automatico: true`), com a meta e o nº de questões do plano. A reavaliação conta **a partir do dia seguinte** ao primeiro registro, para os erros que geraram o plano não valerem como reavaliação | `recuperacao.ts` (`iniciarRecuperacoesPorRegistro`), `Estado.tsx`, `tipos.ts` (campo opcional) |
| P2.2 auditoria | Fontes, versão do edital e cobertura na Central; versão do cálculo só no "Por que esta?" | Cartão "Cálculo em vigor" na Central: versão da prioridade (`prioridade-v2`), da tendência (`tendencia-v1`), meia-vida, semelhança, tendência ligada/automática, provas ativas de quantas | `ResumoCentral.tsx` |
| Testes | 609 | **620** (11 novos em `correcaoEtapa5.test.ts`: lote, início automático, laço do teste 15, 40 provas em lote, ausência de IA) | `correcaoEtapa5.test.ts` |

Defeitos que os testes mostraram: nenhum novo. Um teste meu falhou por erro do fixture (provas repetidas), e foi o detector de duplicidade que acertou.

## Os 20 testes de aceitação

Todos automáticos (Vitest, fixtures sintéticas isoladas). Navegador: não rodei nesta etapa; a etapa final da auditoria anterior rodou 10 testes no navegador com o plano que vem no app.

| # | Teste | Onde está | Resultado |
| --- | --- | --- | --- |
| 1 | 60 questões, 1 anulada, 55 classificadas | `provasIntegridade.test.ts` | Passa. Pelo pedido do Danillo as 60 contam (o arquivo diz 59); as 5 restantes são explicadas e não viram incidência |
| 2 | 2 questões, 1 anulada, 4 classificadas | `provasIntegridade.test.ts` | Passa: bloqueia, não reduz |
| 3 | Mesma prova no lote e em lote posterior; cadernos A/B | `provasIntegridade.test.ts` | Passa |
| 4 | Adicionar, corrigir, desativar, reativar, excluir; idempotência; recarregar | `provasIntegridade.test.ts` | Passa (inclui backup e restauração) |
| 5 | Tendência A × B | `tendencia.test.ts` | Passa |
| 6 | Normalização, corpus parcial, uma prova só | `tendencia.test.ts` | Passa |
| 7 | Assunto novo, tema removido, versões ITIL/PMBOK | `tendencia.test.ts`, `retificacaoConcurso.test.ts` | Passa |
| 8 | Backtest sem vazamento; soma por matéria; sem prova não há incidência medida | `tendencia.test.ts`, `aceitacao.test.ts` | Passa |
| 9 | Prática não altera incidência; denominadores iguais | `provasIntegridade.test.ts` | Passa. Confirmar vínculo sem multiplicar questões: coberto pela regra "só confirmadas contam" (`quadroConcurso`/equivalências), sem teste próprio com contagem antes e depois |
| 10 | Retificação parcial, renumeração | `retificacaoConcurso.test.ts` | Passa |
| 11 | Dois concursos, fórmulas à mão, total oficial | `quadroConcurso.test.ts` | Passa |
| 12 | 59% de cobertura sem "apto" | `quadroConcurso.test.ts` | Passa |
| 13 | Microjanela de 5 min, interrupção, saldo | `novasMelhorias.test.ts`, `aceitacao.test.ts` | Passa. Dia sem estudo/feriado na soma do plano: coberto só indiretamente |
| 14 | 20 refeitas não são 20 inéditas | `etapa3Motor.test.ts`, `etapa3Aprendizado.test.ts` | Passa |
| 15 | Erro recorrente → plano → reavaliação → manutenção | `correcaoEtapa5.test.ts` (novo), `etapa4P1.test.ts` | Passa: não atingida só registra; atingida em 2 dias agenda 7 e 30 dias; fechar de novo não repete |
| 16 | Revisões adaptativas, sessão genérica | `revisaoAdaptativa.test.ts`, `etapa4P1.test.ts` | Passa |
| 17 | Retorno real só com amostra; Saúde com pendência sem duração | `saude.test.ts`, `etapa4P1.test.ts`, `evolucao.test.ts` | Passa |
| 18 | Fluxo por prompt; nenhuma chamada de IA | `iaExterna.test.ts`, `provasIntegridade.test.ts`, `correcaoEtapa5.test.ts` (novo) | Passa. Varre todo o código do app e o `package.json` atrás de serviço, chave ou SDK de IA: nenhum |
| 19 | Legado, recarga, lote grande, nada some | `aceitacao.test.ts`, `provasIntegridade.test.ts`, `correcaoEtapa5.test.ts` (novo) | Passa: 40 provas em lote, análise rápida, Log e sessões idênticos |
| 20 | Prova recente muda incidência → previsão → pontos/hora → Hoje → trilha | `tendencia.test.ts` | Passa |

## Situação real de cada requisito (etapas 1 a 5)

Legenda: **Completo** = implementado e com teste automático; **Em parte** = falta algo dito na coluna.

| ID | Status | O que falta ou ressalva |
| --- | --- | --- |
| P0.1 camada única de cálculo | Completo | Hoje, Matriz, Pontos, Nota simulada, Saúde e Central usam os mesmos serviços (teste 8). Raio-X e Evolução não foram reauditados nas etapas 2 a 5 |
| P0.2 Central de provas | Completo | Impressão digital por questão só existe no contrato detalhado; no agregado a deduplicação é por assinatura de contagens |
| P0.3 tendência | Em parte | Falta: peso de qualidade da prova, histórico próprio das versões do cálculo (só a versão aparece), calibrar a meia-vida sozinho (o app só sugere) |
| P0.4 quadro e múltiplos concursos | Completo | Depende de você informar quadro, regras, data e versão do edital de cada concurso |
| P0.5 retificação e equivalências | Completo | Equivalência por prompt depende da resposta colada |
| P1.1 motor de prioridade | Completo | Pesos da prioridade não são configuráveis (sugerido esperar uso real) |
| P1.2 microjanelas | Completo | Preservado |
| P1.3 domínio | Completo | |
| P1.4 causa e recuperação | Em parte | Feito agora: causa em lote e início automático ao registrar. Em aberto, decisão sua: o plano só entra na trilha quando a matéria chega na vez pelo ganho de pontos; passá-lo na frente muda a ordem do dia (balanceamento) |
| P1.5 revisões | Completo | |
| P1.6 evolução | Em parte | Coortes por banca e por dificuldade além do que já existia ficaram de fora |
| P1.7 prazo e reta final | Completo | Cobertura parcial e faixa; o palpite de 30 min por item sem estimativa é rotulado |
| P2.1 Hoje | Completo | Já havia: assunto, método, minutos, objetivo, critério, "Por que esta?", Iniciar, Já estudei, Pular, Outra opção, Adiar, "Tenho X min". Conferido no código, sem mudança |
| P2.2 auditoria e qualidade | Em parte | Feito agora o cartão "Cálculo em vigor". Falta validar fuso/data e sincronização com a nuvem real |

## O que não pôde ser testado

- Dados reais seus (provas de verdade, Log de verdade): todas as fixtures são fictícias.
- Login, sincronização com o Supabase e backup real em outro aparelho.
- OCR e PDF escaneado.
- Ponta a ponta no navegador nesta etapa.
- A escala do "por hora" caiu na etapa 4 (custo de reavaliação): confira a ordem dos assuntos com seus registros.

## Passos para validar com provas reais

1. Em Central > Provas, cole 3 ou mais provas (com data e total) e confira o aviso antes/depois.
2. Em Nota simulada > Por concurso, informe quadro, regras e data de cada concurso e marque "Conferi no edital".
3. Registre questões de um assunto fraco: o plano começa sozinho (conferir em Recuperação, "desde" no dia seguinte).
4. Em Causa dos erros, marque vários tópicos de uma vez.

## Riscos e rollback

- Início automático: se você encerrar um plano, o próximo registro do assunto o começa de novo. Para parar, deixe o plano encerrado depois do último registro ou não registre o assunto até decidir.
- Campos novos são opcionais (`recuperacoes[].automatico`); reverter o PR os ignora, nada é apagado. As causas em lote são marcas comuns e saem pelo "Desfazer" na lista de recentes.
- Cada etapa anterior tem seu rollback em `docs/correcao-etapa*.md`.
