# Correção da auditoria técnica independente (29/12/2026)

Base auditada: main no commit a3e507f. Todos os dados dos testes são fictícios; nenhum backup real entra no repositório, em PR, em teste ou no ZIP.

## Como reproduzir
- `scripts/auditoria/validar-buda-auditoria.mjs`: o script oficial da auditoria (precisa do backup real, que fica fora do repositório). Uso: `node --experimental-strip-types scripts/auditoria/validar-buda-auditoria.mjs <raiz do código> <backup.json>`.
- `scripts/auditoria/validar-sintetico.mjs`: o mesmo script sem o backup. Roda só as verificações sintéticas e marca como SKIP as 12 que dependem dos dados reais. Não substitui o oficial.
- Testes de regressão: `src/dominio/auditoria2912.test.ts` (27 testes, dados fictícios).

## O que mudou, por achado
| Achado | Correção | Onde |
|---|---|---|
| A. Conflito não bloqueava nota | Conflito do quadro com o total oficial = sem nota, sem ganho, sem ranking, com a mensagem do que corrigir. Número "estimado" deixa de congelar quando o bloco tem total oficial (o motor recalcula e o número antigo fica só como referência). Novo "travado por mim" (`manual`) congela de propósito. | `notaSimulada.ts` (estruturaDaProva, calcularNota), `quadroConcurso.ts`, `dominioMateria.ts`, `saude.ts`, `PorConcurso.tsx` |
| B. Aceita sem item contava como cobertura | Cobertura real = classificadas + fora do edital comprovado. A aceitação resolve a pendência na tela, mas a questão segue desconhecida para a estatística. O motivo de cada prova diz isso. Lista das provas a reclassificar, da mais desconhecida para a menos. | `dpq.ts`, `dpqProvas.ts` |
| C. Sem total, itens viravam questões | Itens do edital nunca viram questões. Matéria sem número e sem total fica "sem-total": fora da conta, nota nunca conclusiva, retorno por hora indisponível. O tempo continua vindo da agenda. | `notaSimulada.ts`, `dominioMateria.ts` |
| D. Arredondamento prematuro | O estado do concurso carrega a expectativa fracionária do motor; o inteiro é só apresentação. | `quadroConcurso.ts` (estadoDoConcurso) |
| E. Tópicos criavam uma questão | `repartirInteiros` usa alvo inteiro. No mapa, o inteiro de cada matéria vem do maior resto global do bloco, e a expectativa fracionária segue à parte. | `mapaPontos.ts` |
| F. Prova futura | Prova com data depois da data de referência não entra na previsão, no backtest, na incidência nem na série de tendência. | `provasAnteriores.ts` (`provaNoFuturo`), `dpq.ts`, `tendencia.ts`, `filaDeDados.ts` |
| G. Reta perfeita inconclusiva | Resíduo nulo com inclinação não nula é "alta" ou "queda". A tendência continua só entrando na previsão se o backtest fora da amostra a justificar. | `dpq.ts` |
| H. Filtro ignorado pelo motor | O filtro de banca, cargo, órgão e período do plano vale também para o motor de questões; a meia-vida da recência escolhida chega ao motor. | `dpqProvas.ts` |

## Efeito nas provas do Danillo (estimativa, sem o backup)
O PR 167 faz o aviso de prova incompleta sumir ao aceitar questões sem item, e o PR 168 passou a contá-las como completas. As duas coisas continuam valendo na tela. A estatística passa a usar a cobertura real. Pela auditoria, seis das 15 provas ficam abaixo de 90% de cobertura real e saem da composição (9 entram, com 6 previsões retrospectivas por bloco). Esse número vem do relatório da auditoria e ainda não foi reproduzido com o backup.

## Testes antigos alterados (e por quê)
Nenhum teste foi afrouxado. Estes valiam o comportamento que a auditoria aponta como defeito:
- `dpq.test.ts`: "aceitas como não identificadas: prova entra" agora espera que não entre (achado B).
- `unificacao.test.ts`, `auditoriaPosEtapa2.test.ts`, `auditoriaRegressao3.test.ts`, `auditoriaEtapa1.test.ts`: as fixtures dependiam dos itens do edital como questões. Passaram a informar o número de questões ou o total do bloco; as asserções originais ficaram.
- `notaSimulada.test.ts`: a planilha reescalava as bases ao total do bloco em silêncio. A fixture agora entra já reescalada, com o mesmo resultado, e há um teste novo para o conflito.
- `quadroConcurso.test.ts`: conflito agora é leitura "conflito" com nota nula, não "parcial".
- `dpqFase2.test.ts`: o teste de "mais questões, mais ganho" sobe também o total do bloco.
- `linhaDeBase.test.ts` (snapshot): a nota do plano inteiro sem totais passa a ser desconhecida (achado C). Os números de ganho por hora ficaram iguais; só entraram os campos novos.
- Além disso, `prioridadesDasMaterias` agora calcula o esforço (horas) sobre os assuntos que rendem em algum concurso vivo, porque o quadro único do plano deixou de ter questões inventadas.

## Divergências e decisões
- "Estimado" só solta quando há total oficial no bloco. Sem total, o número que a pessoa digitou continua valendo (o app não apaga o que ela sabe).
- `giro.ts` continua usando itens do edital como peso de tempo da agenda (exploração), o que a própria auditoria permite. Eles não decidem pontos por hora.
- O assistente de importação, antes de existir plano, ainda usa itens como estimativa no mapa de pontos. Pendente.

## Pendências
1. Rodar o script oficial com o backup real (12 verificações dependem dele).
2. Backtest reutilizar exatamente o pipeline de produção, com validação aninhada.
3. Calibração do retorno em pontos por hora (captura, custo, invariância à divisão em subtópicos, mínimos eliminatórios).
4. Fonte canônica única: ainda há caches de estimativa por plano em `recalcular.ts`.
5. Tela da Central: lista de provas a reclassificar com o botão do prompt (a função `provasParaReclassificar` está pronta e testada).
6. P2: isolamento RLS com dois usuários, `upsert` sem comparação de versão em `supabase.ts`, `pdfjs-dist` (alta, correção exige a versão 6, mudança incompatível), acessibilidade, E2E e PWA.
