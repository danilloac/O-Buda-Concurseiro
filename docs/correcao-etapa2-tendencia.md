# Correção, etapa 2 (P0.3): previsão de tendência dos assuntos

Origem: `prompt-correcao-buda-concurseiro.md`, seção P0.3. Vale sobre o arquivo o pedido do Danillo: **anulada conta** (uma vez, no assunto dela) e **nada chama IA**.

## Situação por requisito

| Requisito do P0.3 | Situação | Onde |
| --- | --- | --- |
| Séries por ano, com numerador, denominador, provas e cobertura | Implementado (por ano e por assunto; banca/cargo entram pelo filtro e pelo peso de semelhança já existentes) | `tendencia.ts` `calcularTendencias`, `serieDasProvas` |
| Normalizar por oportunidades (total da prova) | Implementado: taxa = questões ÷ total; com a recência ligada, a prova entra reescalada ao total médio | `incidenciaDasProvas` (provasAnteriores.ts) |
| Pesos de similaridade, recência e qualidade; meia-vida inicial de 2 anos | Recência (2 anos) e semelhança implementadas e ajustáveis. **Qualidade**: não há peso extra; o denominador da taxa são as questões com destino conhecido (classificadas + fora do edital); questão sem classificação é desconhecida e não conta, e prova com cobertura média abaixo de 80% reduz a confiança da tendência em um nível | `MEIA_VIDA_PADRAO = 2` |
| Cadernos duplicados | Já tratado na etapa 1 (mesmo exame em outro caderno entra desativado) | `centralProvas.ts` |
| Histórica simples, taxa recente, anterior, ponderada, tendência, variação em p.p., força, confiança, amostra efetiva, recorte | Implementado | `TendenciaDoAssunto` |
| Taxa anterior zero sem razão infinita; falta de prova não é queda | Implementado: só pontos percentuais; sem prova recente/anterior ou com menos de 3 provas datadas = "inconclusiva" | `calcularTendencias` |
| Suavização, redução com pouca amostra, assunto novo × ausência | Implementado (prior pooled de 100 oportunidades; impulso 0,35/0,70/1 por confiança). Assunto que entrou por retificação e sem contagem recebe a parte média da matéria, marcado provisório | `itensNovos.ts`, `incidenciaPrevista` |
| Previsão por assunto sem contar a recência duas vezes | Implementado: a taxa ponderada (recência única) é a previsão; o ajuste de tendência é extra, limitado a ±25%, normalizado depois pela matéria | `incidenciaPrevista` |
| Faixa e incerteza | Implementado: faixa de 80% da previsão | `TendenciaDoAssunto.faixa` |
| Backtest temporal sem vazamento | Implementado e testado: cada prova só usa provas de data anterior; compara simples × recência × recência com tendência; sugere meia-vida | `backtestTemporal` |
| Sem dados suficientes: fallback e confiança provisória | Implementado: com menos de 3 provas de teste aparece **"não calibrado"** e o ajuste não liga sozinho | `ResumoDoBacktest` |
| Gráfico no detalhe do assunto e filtro de tendência | Implementado na Matriz de assuntos (gráfico), com filtro também em Pontos da prova e na Central (aba Incidência) | `Tendencia.tsx` |
| Explicar a tendência na recomendação | Implementado em "Por que esta?" e na linha do assunto | `fraseDaTendencia` |
| Recalcular ao entrar/corrigir/desativar prova, mudar recorte ou data | Implementado: tudo passa por `aplicarCriterioDasProvas` e, ao abrir o app, a incidência é refeita se a parte de algum assunto mudaria mais de 0,5 ponto | `incidenciaDesatualizada` (migracao.ts) |
| Histórico de versões e impacto | Parcial: o impacto aparece no aviso da primeira vez e nos eventos da Central; não há histórico próprio da versão do cálculo (a versão `tendencia-v1` aparece no escopo) | — |

Não feito (fora desta etapa): peso de qualidade da prova; calibrar automaticamente a meia-vida (o app só sugere); tendência por banca/cargo separadamente na série (o filtro de provas faz esse recorte).

## O que vale por padrão e o que muda no Hoje

- Com **3 ou mais provas com data e total** (em pelo menos 2 datas) e sem critério escolhido, vale a recência com meia-vida de 2 anos. Antes, a incidência era a soma pura das contagens.
- Quem salvou um critério próprio em "Usar no plano" (ou marcou qualquer filtro ou peso diferente dos dois padrões) **não é mexido**.
- Na primeira vez, **Pontos da prova** mostra um aviso com o antes e depois (questões previstas por tópico e assunto sugerido por matéria), com "Entendi, manter" e "Voltar ao critério anterior".
- O Hoje continua limpo, sem painel novo: mudam o assunto sugerido por matéria (pela previsão e pelos pontos por hora) e o "Por que esta?", que ganha uma frase de tendência.
- Assunto novo (retificação) sem questões registradas é sugerido primeiro, uma vez, como diagnóstico, dentro do tempo da matéria.

## Fórmulas e parâmetros (`PARAMETROS_TENDENCIA`)

- Taxa da prova p no assunto i: `c(p,i) ÷ oportunidades(p)`, com oportunidades = classificadas (já com a escala) + fora do edital (nunca as sem classificação), com `c` já reduzido se a prova tinha contagem acima do total.
- Histórica simples: `Σ c ÷ Σ total`.
- Peso da prova: `0,5^(idade ÷ meia-vida) × semelhança` (idade medida até a data de referência; prova sem data fica com peso de recência neutro, 1, e sem entrar nas janelas de tendência).
- Ponderada: `Σ peso·c ÷ Σ peso·total`. Previsão = ponderada × multiplicador (se o ajuste vale).
- Janelas: recente = provas com até 2 anos; anterior = as mais velhas. Suavização: `(c_janela + 100·prior) ÷ (total_janela + 100)`, com prior = taxa agregada das provas datadas.
- Variação: `(recente − anterior) × 100` em p.p.; `z = Δ ÷ √(prior(1−prior)(1/(N_rec+100) + 1/(N_ant+100)))`.
- Estado: alta/queda se `|Δ| ≥ 0,5 p.p.` e `|z| ≥ 1,5`; estável senão; inconclusiva com menos de 3 provas datadas, sem prova recente ou sem anterior. Força = `min(1, |z| ÷ 3)`.
- Confiança: alta com 3+ recentes, 3+ anteriores e 3+ anos distintos; média com 2+ de cada; baixa nos outros casos (uma única prova recente nunca é alta).
- Multiplicador: `1 + 0,25 × impulso × tanh(z ÷ 3)`, impulso 0,35 / 0,70 / 1 (baixa/média/alta). Só em alta/queda. Teto de ±25%.
- Faixa: previsão ± 1,28 × √(p(1−p) ÷ amostra efetiva).
- Ajuste automático ("auto"): liga só se o backtest tiver 3+ provas de teste (cada uma com 3+ anteriores) e o erro da recência com tendência ficar 2% abaixo do da recência. "Ligado" força; "Desligado" nunca aplica.
- Erro do backtest: média, nas provas de teste e nos assuntos do plano, de `|taxa prevista − taxa real|` em p.p.

## Rollback

Nada foi apagado. Para voltar: **Pontos da prova → Voltar ao critério anterior** (grava o critério sem recência como escolha da pessoa) ou reverter o PR. Os campos novos (`criterioProvas.tendencia`, `criterioProvas.origem`, `tendencia.avisoVisto`) são opcionais.

## Para validar com as provas reais

O app só calibra com 6 ou mais provas datadas e com total. Com as do Danillo (provas de 17/01 e 31/01/2027): importar as provas anteriores com data e total, abrir Pontos da prova, ler o aviso e o backtest, e conferir se a meia-vida sugerida difere de 2 anos.
