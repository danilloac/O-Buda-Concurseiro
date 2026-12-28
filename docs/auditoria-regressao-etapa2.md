# Auditoria de regressão (28/12/2026), etapa 2: anuladas, importação idempotente e tendência de ponta a ponta

Arquivo de origem: `buda-auditoria-regressao-28-12-2026.md` (auditor sem acesso ao código). Esta etapa cobre os P0 "Inclusão de anuladas e importação idempotente" e "Homologar tendência, recência e impacto em Hoje". Regra do Danillo mantida: cada anulada conta na incidência uma vez, como as outras. O app não chama IA: gera prompt e recebe a resposta colada.

## 1. Anuladas e importação

| Item da auditoria | Resultado |
|---|---|
| Declarar "Não, ficaram de fora" ainda mostra "nada diz que ficaram de fora" | **Confirmado** (`previaDaProva`, ramo "prova parcial"). Agora o aviso depende da declaração: "não" → aviso específico de classificação incompleta (nada imputado, vá ao prompt de reanálise); "sim" → "a diferença não é das anuladas"; "não sei" → "não se sabe se estão nas contagens", sem assumir inclusão nem exclusão. |
| Contradição entre declaração e números | Novo erro: "ficaram de fora" mas as contagens passam de total − anuladas. |
| Guardar total original, anuladas, classificadas, sem classificação, convenção e versão do esquema | **Era parcial** (total, anuladas, convenção e versão do prompt já existiam; classificadas e sem classificação só eram derivadas). Agora `registroDeImportacao` guarda os seis (esquema `prova-esquema-v2`). Contagem de anuladas por item (subconjunto) e número da questão: `anuladasPorItem` + `questoes[]` no contrato detalhado. |
| Prova legada/incompleta com prompt de reanálise, sem imputar | `situacaoDaClassificacao` (completa / incompleta / legado) e chips na lista de provas; `promptDeReanalise` (botão "Copiar prompt de reanálise" no detalhe). Nada é migrado nem classificado sozinho. |
| Reimportar prova corrigida de forma idempotente, sem duplicar | **Confirmado o buraco**: a prévia reconhecia a repetida ("nada será somado"), mas não havia como trocar as contagens. Agora `substituirProva` (checkbox "É a versão corrigida desta prova" na prévia): mantém id, `adicionadaEm` e ativação; guarda a versão anterior em `versoesAnteriores` (últimas 10); recusa contagem inválida; repetir a mesma substituição não muda nada. |
| Prova parcial sem falsos zeros | **Não confirmado** como defeito: já valia (PR #116). Ganhou teste. |
| Gabarito não muda incidência | **Não confirmado**: já valia. Ganhou teste. |
| Tabela 60/1/60, 2/1/2, 60/1/5, 2/3/2, 2/1/4 | Todos os cinco casos têm teste e se comportam como o auditor espera. |
| Repetir lote não duplica | Teste (documento repetido, mesma identificação, mesmo lote). |

## 2. Tendência, recência e Hoje de ponta a ponta

**Não se confirmou defeito.** Os testes novos percorrem a cadeia real (importar prova pela prévia → `incorporarProva` → incidência observada e ponderada → previsão (`incidencia.esperado` e `mapaDoEstado`) → ganho e pontos por hora do assunto → `planoDoDia` → `filaDoDia` → `porQueDoItem` e assunto sugerido) com a versão de prioridade atual (`prioridade-v3`), em fixture isolada (A cai de 10/100 para 1/100, B sobe, mesma incidência histórica):

- ponto de partida: B tem previsão, ganho e pontos por hora maiores, é o assunto sugerido, e o motivo diz "Tendência em alta";
- duas provas novas em que B sobe mais e A some: incidência observada, previsão, ganho, assunto sugerido e motivo mudam; as provas antigas e o Log ficam intactos;
- desativar as provas novas devolve exatamente os números e o motivo de antes; reativar devolve os de depois; desativar duas vezes é igual a uma;
- excluir as provas novas também devolve o estado de antes;
- corrigir a classificação de uma prova (a IA trocou A e B) recalcula previsão e ganho; corrigir a data da ficha muda a recência; mudar só as anuladas não muda nada;
- retificação com assunto novo: as seis provas e a tendência dos assuntos que já existiam seguem iguais; o novo entra provisório;
- desativar até sobrarem duas provas: a tendência volta a inconclusiva; sem nenhuma prova ativa, incidência "sem dado" (não zero), sem divisão por zero; religar devolve o ponto de partida.

O efeito da tendência no Hoje é no **assunto sugerido dentro da matéria** (a ordem entre matérias depende do ganho da matéria no quadro de provas, que a tendência não mexe). Isso já era assim e continua; o auditor não separou os dois níveis.

## 3. Arquivos
- `validacaoProva.ts`: `situacaoDaClassificacao`.
- `provasAnteriores.ts`: `registroDeImportacao`, `anuladasPorItem`, `versoesAnteriores`, `ESQUEMA_DA_PROVA`.
- `centralProvas.ts`: avisos por convenção, erro de contradição, `substituirProva`, `promptDeReanalise`.
- UI: `AdicionarProva.tsx` (substituir), `ProvasCentral.tsx` (chips e prompt de reanálise).
- Testes: `auditoriaRegressao2.test.ts` (23). Uma asserção de `auditoriaEtapa1.test.ts` mudou porque conferia a frase antiga no caso "não sei" (a frase agora é "não se sabe se estão nas contagens").

## 4. Rollback
Campos novos são opcionais; provas salvas continuam válidas. Sem migração de versão. Reverter o PR devolve o comportamento anterior sem perda de dados.

## 5. Sem dados / não verificado
- A conta real do Danillo (provas reais, backtest com dados reais) não foi usada. O backtest só tem fixture.
- "Ganho provável nesta sessão" calibrado e urgência/cobertura como fatores separados seguem para a etapa 3 (P1).
