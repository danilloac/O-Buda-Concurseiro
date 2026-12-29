# Distribuição Preditiva de Questões (DPQ), 29/12/2026

Motor único: `src/dominio/dpq.ts` (puro, determinístico, sem IA, sem rede). Adaptador das provas do plano: `src/dominio/dpqProvas.ts`.
Quem usa: `quadroResolvido` (Por concurso), `resolverQuadro`/`preencherQuadro` (assistente e Recalcular tudo) e `estruturaDaProva` (Nota simulada, Pontos da prova).

## Hierarquia
1. número oficial do edital; 2. ajuste manual confirmado; 3. previsão pelas provas COMPLETAS; 4. divisão igual provisória (baixa confiança); 5. sem total oficial do bloco: nada inventado (só participação percentual, quando há base).
Número antigo sem origem fica como está e nunca vira oficial sozinho.

## Fórmulas
- peso da prova `w = similaridade × qualidade × 2^(−idade/2 anos)`; similaridade 1 / 0,8 / 0,6 / 0,3 / 0 (mesmo órgão, órgão semelhante, outra instituição, outra banca, cargo incompatível); qualidade = cobertura (classificadas + fora do escopo) ÷ total, mínimo 90%.
- participação `share = q_matéria ÷ questões classificadas do bloco` (só prova completa); `p = Σ w·share / Σ w`; suavização `(n_ef·p + k·neutro)/(n_ef + k)` com `k = 1`, `n_ef = (Σw)²/Σw²`.
- `R = total_oficial_bloco − Σ fixas`; `E = R · p / Σ p_livres` (fracionário, guardado à parte); inteiros por maiores restos.
- Matéria sem registro em nenhuma prova completa (menos de 3 exames) recebe o prior, não zero. Itens do edital nunca entram. Sem mínimo de 1 questão.
- Faixa 10%–90% entre as provas só com 5 ou mais provas completas independentes (quantis ponderados). Cadernos do mesmo exame contam uma vez.
- Tendência por matéria só se houver 6 ou mais provas, 3 anos de intervalo e inclinação maior que 2 erros-padrão, e só é APLICADA se o backtest cronológico (rolling-origin) a mostrar melhor em pelo menos 5% fora da amostra.

## Parâmetros
`PARAMETROS_DPQ` (versionado em `VERSAO_DPQ = dpq-v1`). Iniciais e calibráveis, não verdade estatística.
