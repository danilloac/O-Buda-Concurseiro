# Fontes de estatísticas: árvore de assuntos do Tec (30/12/2026)

## Como copiar a árvore do Tec
1. No Tec, monte o filtro (banca, cargo, órgão, ano). Para medir a banca: não marque "remover anuladas" e não restrinja a erradas, resolvidas ou favoritas.
2. Abra a visão de quantidade de questões por assunto (quantidade absoluta), expanda os ramos que interessam e copie a árvore.
3. No Buda: Estratégia → Fontes de estatísticas → crie a série do filtro (uma vez), cole a árvore sem editar, confirme o ano, confira a prévia e salve. No ano seguinte, é só colar a nova árvore na mesma série.
4. Escolha a fonte que alimenta a incidência: Provas individuais (padrão), Árvores do Tec ou Comparar.

## O que existe (código)
- `src/dominio/fontes/leitor.ts`: leitor local (Markdown real do Tec, texto indentado, `#`, códigos, TAB, milhares pt-BR, HTML sem executar nada).
- `reconciliar.ts`: contagem inclusiva × exclusiva, residual do pai, filhos que excedem (bloqueia a soma), métricas.
- `serie.ts`: séries, instantâneos, fingerprint, reimportação idempotente, revisão do mesmo período, sobreposição.
- `escopo.ts`: filtro do edital (mapeado, fora, pendente, sem classificação, agrupado). Reaproveita equivalências do Tec confirmadas e decisões por caminho (valem nos anos seguintes).
- `incidencia.ts`: taxa condicional ao edital, recência (critério do plano), tendência por janelas. Ligado em `comIncidenciaVigente` quando a fonte efetiva é "Árvores".
- `src/telas/FontesEstatisticas.tsx`, rota `/fontes`.

## Denominadores
- Taxa do assunto = questões mapeadas ao assunto ÷ questões mapeadas da matéria no mesmo período (condicional ao edital; não é a distribuição da prova inteira).
- Média ponderada: Σ(w·q) ÷ Σ(w·Q), w = 2^(-idade/meia-vida) do critério do plano (recência desligada = 1).
- Tendência: janela recente (2 anos) × anterior, só com 2 ou mais períodos e amostra mínima por janela; senão "inconclusiva" ou "indisponível".

## Homologação
- T01 (amostra real `Markdown colado(1).md`, fixture em `src/dominio/fontes/fixtures/`): PASS. 244 nós, 21 matérias, 110 com filhos, 134 folhas, profundidade 4, raízes 289, folhas 289, todas as linhas 872 (não usada), 0 pais divergentes, 244/244 percentuais coerentes, 100,01%, 7 "Sem Classificação" (42 questões), 247 em folhas nomeadas, 0 linhas não lidas.
- Testes de `fontes.test.ts` cobrem T01-T10, T14-T19, T21, T23-T24, T26-T28, T33, T37-T38, T41, T42, T46-T55 (ver nomes dos testes).
## Segunda rodada (30/12/2026)
Feito depois do PR #181: pendências nó a nó com desfazer; prompt para IA externa só dos nós pendentes com resposta validada por id e item e prévia; importação de vários anos (`=== 2023 ===`); assistente Planejar filtros (checklist, sem tocar no Tec); modo Comparar com tabela provas × árvores sem soma; séries com filtros diferentes não se misturam; aviso de planilha de acertos colada como incidência (bloqueia o salvar e aponta a Planilha do Tec); avisos de anuladas, corte, bancas misturadas e escopo restrito; finalidade da série; backtest temporal das árvores (`validarArvores`, empate 0/0 não valida); composição provisória por matéria (só com série de conteúdo completo, árvore completa e matérias resolvidas).
- Decisão de projeto: a DPQ (questões por matéria) continua só das provas reais. A composição pelas árvores é mostrada à parte, provisória, porque um filtro agregado não é uma prova (seção 9.3 do prompt). Não há como a árvore virar `ProvaDpq`.
- Conferência em celular e tema escuro, sem capturas (`npm run verificar:layout -- --rotas=/fontes --estados=padrao,fontes-importadas,nomes-longos --larguras=320,412,1280 --fontes=100,200 [--escuro]`, estado novo `fontes-importadas` com a amostra real em dois anos): a primeira rodada achou 6 problemas (botões da série passando do cartão em 320 px e a tabela do modo Comparar rolando a página); corrigidos; depois, 0 problemas no claro e 0 no escuro, com cliques. Contraste calculado do DOM (360 e 1280 px, claro e escuro): nenhum texto abaixo de AA em 548 textos; nenhum erro no console.
- Não feito: backtest com ajuste de tendência além da recência.

## Árvore do Tec colada no assistente de importar edital
- Passo "Árvore do Tec": uma colagem por matéria, com o período (5 ou 10 anos) escolhido pela pessoa; nunca presumido. Fica em `Rascunho.arvoresTec` e só vai para a Central ao salvar.
- `src/dominio/fontes/doAssistente.ts`: uma série "banca · órgão · cargo · assistente" e UM instantâneo com todas as matérias (várias séries ou instantâneos com o mesmo filtro se descartariam entre si em `instantaneosEfetivos`). Matéria colada de novo substitui a anterior; salvar o mesmo texto de novo é idêntico (nada muda); um salvamento posterior mantém as matérias não coladas e o período da árvore já guardada.
- Esta via não cria prova nem altera as provas já importadas (inclusive as "Tec Concursos" criadas antes por "Assunto (n)"). A fonte efetiva só passa a "árvores" quando o plano não tem prova nem escolha anterior; senão a árvore fica guardada e a escolha continua em Previsão e ativação.
- Depois de salvar, se sobrar assunto sem ligação, o app abre as Pendências em /fontes?aba=qualidade.
