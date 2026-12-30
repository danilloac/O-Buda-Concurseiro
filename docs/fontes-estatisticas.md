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
- Não implementado (SKIP, declarado): T11 (aviso ao oferecer planilha de acertos), T12/T13 além de guardar a política, T20 lado a lado numérico (modo Comparar só mostra contagens), T22 validação de comparabilidade entre séries na tela, T29/T35 DPQ a partir de árvores (a composição por matéria continua só das provas), T30-T32/T34 backtest temporal de agregados, T40 verificação visual em celular/tema escuro, T43-T45 cobertos só em parte, assistente "Planejar filtros", importação em lote, prompt de IA para pendentes, revisão manual de pendências nó a nó (hoje: marcar matérias fora e equivalências do Tec).
