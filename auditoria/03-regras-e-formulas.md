# Regras e fórmulas conferidas
Texto completo em `docs/arvores-pareadas.md`, `docs/dpq.md`, `docs/fontes-estatisticas.md`, `docs/motor-aprendizagem.md`. Conferido por conta própria no script: 
- Participação por árvores: m = Σ w·(q/Σq) / Σ w; w = 0,5^(idade/2 anos) × semelhança (perfil vazio = 0,5); suavização p = (E·p̂ + 30·(1/n)) / (E + 30), E = Σ w·S. Esperado = sobra × p; inteiros por maiores restos. (testes D02, D07, G01)
- Tendência: taxa recente (≤ 2 anos) menos taxa histórica, em pontos percentuais, mínimo 20 questões por janela e Δ ≥ 0,5 pp. 10/100 → 5/20 = +15 pp, "alta". (I01)
- Delta de erro: (MAE_A − MAE_P)/MAE_P; P=2, A=2,1 → +5% do ERRO; base 0 → só diferença absoluta; 0/0 = empate, não melhora; menos de 3 testes = inconclusivo; tolerância 5% relativa e 0,25 questão absoluta. (V01–V03)
- Backtest: só dados anteriores à prova de teste; lote que alcança a data do teste é excluído e o resultado vira "não independente". (V04, V05)
