# Backtest P × A e limites
Fonte: `resultados/backtest.csv` (backup real do usuário de 29/12/2026, modo "mesma amostra": A usa só as marginais das provas de TREINO). O script recalculou o MAE por fórmula própria e bateu com o do app (teste V06).

| Plano / bloco | Provas elegíveis | Testes | MAE P | MAE A | Δ relativo | Veredito |
|---|---|---|---|---|---|---|
| 0 Gerais | 9 | 7 | 1,3767 | 1,3642 | −0,9% | melhora (dentro do ruído) |
| 0 Específicos | 9 | 7 | 1,8306 | 1,8309 | +0,015% | dentro da tolerância de 5% |
| 1 e 2 (4 blocos) | 0 | 0 | — | — | — | INCONCLUSIVO |

## Limites (o que NÃO se pode concluir)
1. Só 9 provas num único plano; 15 provas existem em cada plano, mas nos planos 1 e 2 nenhuma passa do corte de 90% de questões classificadas, e por isso não são medidas. Nada foi inventado para elas.
2. O modo "mesma amostra" mede só a informação perdida ao resumir provas em marginais. Quase não há perda aqui porque A e P usam os mesmos dados. NÃO mede o ganho do universo maior do Tec nem a perda por faltar cruzamento. O modo "universo maior" nunca rodou: não há nenhum lote pareado real do Tec (só fixtures).
3. A (A+) com recortes complementares e o híbrido: não medidos (sem lotes reais). Erro em nota estimada, top K de tempo e impacto em pontos/hora: não medidos; só MAE por matéria e concordância top K em questões.
4. Os 5% são critério de aceitação configurável, não perda observada. Sensibilidade a outras tolerâncias e piores casos: não calculados; com 7 testes por bloco, o intervalo de incerteza é largo.
5. Dado sintético prova correção de fórmula, nunca precisão empírica.
