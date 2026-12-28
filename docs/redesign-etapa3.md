# Redesign UX/UI, etapa 3: modo foco e registro ao concluir

Origem: `prompt-redesign-ux-ui-buda-concurseiro.md`, seção 6, e o kit de mockups (telas 02 e 04). Foi aprimorado o relógio que já existia (cronômetro, timer e pomodoro); não há um segundo cronômetro. Nenhuma fórmula, dado ou importação mudou: `src/dominio/linhaDeBase.test.ts` e seu snapshot passam sem alteração.

## O que mudou

| Antes | Agora |
| --- | --- |
| Tela escura fixa, cores soltas no CSS | Só tokens da paleta; segue o modo escolhido no app. Em Ajustes do foco: Aparência do foco (Como o app, Claro, Escuro), valendo só dentro do foco, na mesma paleta |
| Botões Zerar, play e Salvar; × para fechar | Pausar/Retomar e Concluir, como no mockup. Zerar e Encerrar sem salvar ficam em Ajustes do foco |
| Modos Cronômetro/Timer/Pomodoro sempre à vista | Dentro de Ajustes do foco, junto de meta, foco e pausa do pomodoro, avisos e aparência |
| Só o estudo era contado | Estudo e pausa contados separados (pausas manuais e intervalos do pomodoro). A pausa nunca entra no tempo da matéria |
| Mostrava matéria e uma linha de detalhe | Matéria, assunto, tipo de atividade, anel com tempo e meta, "Objetivo da sessão" (vindo do que o Próximo escolheu) e "Anotar onde parei" ali mesmo |
| Bipe automático no fim do tempo | **Sem som automático.** Aviso na tela (e por notificação com o app em segundo plano) segue ligado; o bipe é opcional e começa desligado |
| Salvar abria a folha "Registrar" pela metade | Folha própria "Concluir estudo" (`ConclusaoFoco.tsx`): resultado (objetivo atingido ou parcial), estudo e pausa, tempo editável, questões, onde parei, revisões |

## Registrar em dois toques e questões opcionais

Concluir e depois Salvar N min grava o tempo e acabou (dois toques). Opcionais, na mesma folha: resolvidas, acertos, erros (calculado), acertos no chute, refeitas e acertos nas refeitas. Entram pelo Log que já existia (`registrar`), com a mesma validação (`validar`); quem não informa chute ou refeitas não tem nada suposto. As revisões automáticas e o "Parei em" seguem a mesma regra do registro manual (`concluirFoco` em `src/dominio/focoSessao.ts`).

## Não perder nem duplicar estudo

- **Id da sessão.** Cada foco tem um id; o registro grava `focoId` na sessão. Concluir duas vezes (dois toques, duas abas) grava uma só; o registro manual não tem id e não é bloqueado.
- **Dois toques em Concluir ou Salvar:** um trava de uso único na folha e a idempotência por `focoId`.
- **Duas abas do mesmo navegador:** a sessão fica em `buda:foco:v1`. Abas acompanham começo, pausa, retomada, troca de modo e fim pelo evento `storage`; o tique do relógio não vira aviso (cada aba calcula pelas marcas de hora). Quem conclui "toma" a sessão no armazenamento; outra aba que tente concluir depois recebe "Esta sessão já foi concluída em outra aba" e não grava nada. Uma aba aberta sem relógio que vê outro aberto não cria um segundo.
- **Recarregar, sair e voltar, segundo plano, celular bloqueado:** o tempo vem das marcas de hora, não de contagem em memória. Grava-se nas mudanças, a cada 15 s e ao ir para segundo plano (`visibilitychange`, `pagehide`).
- **Formato antigo:** uma sessão em andamento antes da atualização (sem id, sem pausa contada) continua com o tempo mantido; ganha id e pausa zerada no primeiro carregamento e já o grava.
- **Microjanelas:** `feitoAntes` guarda quanto já foi registrado hoje na mesma matéria e frente; a tela e a folha mostram "Hoje neste objetivo: X antes + Y agora". Cada janela é uma sessão com id próprio; o Próximo, que já desconta o registrado do dia, mostra só o que falta.

## Conflitos entre mockup/prompt e decisões registradas

1. **Som automático:** o foco bipava sozinho desde o PR #78; o pedido desta etapa é "sem som automático", então o bipe virou opção desligada. É uma mudança de comportamento.
2. **Foco escuro ao lado de um Hoje claro (mockup 02):** por padrão o foco segue o modo do app; o visual do mockup está em Aparência do foco, Escuro.
3. **Logo no topo do foco:** não entrou; o prompt manda tirar menus e o topo ficou com voltar, "Modo foco" e anotações.
4. **Pausa configurável:** só o pomodoro tem duração de pausa configurável (já tinha). A pausa manual não tem limite nem alarme.

## Limitações

- **Dois aparelhos:** o relógio em andamento é guardado no aparelho. Um foco aberto no celular e outro no computador são duas sessões independentes; se as duas forem salvas, o tempo conta duas vezes (cada uma é um estudo real que a pessoa decidiu salvar). Sincronizar o relógio entre aparelhos pediria gravá-lo na nuvem; não foi feito.
- **Tela travada:** como na etapa do PR #78, a notificação de fim depende do navegador; no iPhone só com o app instalado. A conta do tempo, essa sim, não depende disso.
- Relógio esquecido rodando: o tempo continua contando; a folha avisa quando o tempo parece longo demais e permite ajustar.

## Como foi conferido

`foco.test.ts` e `focoSessao.test.ts` (pausa separada, pomodoro, formato antigo, conclusão idempotente, questões pelo Log, microjanelas, aviso entre abas). No navegador local, com dados fictícios: recarregar, sair e voltar, formato antigo, dois toques em Concluir e em Salvar (uma sessão), duas abas (pausa propagada, um só relógio, segunda conclusão barrada mesmo sem o evento), sem som e com som ligado, Espaço e Esc, Parei em, questões no Log. As quatro paletas, em claro e escuro e com o foco seguindo ou forçado, em 360x640, 390x780, 768x1024 e 1280x800: contraste mínimo 4,5:1 nos textos e botões, sem rolagem horizontal, alvos de toque de 44 px; celular deitado em duas colunas.

Só dá para testar em aparelho de verdade: notificação com a tela apagada, tela acesa (Wake Lock) e o relógio depois de horas com o celular bloqueado.

## Rollback

Reverter o PR. O formato guardado continua lido pela versão anterior (campos novos são ignorados); sessões gravadas com `focoId` seguem válidas.
