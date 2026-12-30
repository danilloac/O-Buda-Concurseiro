# Árvores pareadas, amostragem inteligente e validação preditiva (30/12/2026)

Evolução de `docs/fontes-estatisticas.md`. Tudo local: sem API de IA, sem scraping, sem login no Tec. Os dados entram por colagem voluntária.

## Guia curto de uso
1. Estratégia → Fontes de estatísticas → crie a série do filtro uma vez (banca, órgãos, cargos, anuladas incluídas, conteúdo completo).
2. No Tec, no MESMO caderno e filtro, copie **Matéria e Assunto** e **Concursos e Provas** (quantidade absoluta), sem editar.
3. "Importar lote do Tec (duas árvores)": informe o ano, cole as duas e confirme que são do mesmo caderno. Pode colar uma agora e a outra depois (rascunho).
4. Informe o alvo (órgãos, siglas de cargo, trechos de especialidade e área): só então o Buda mede a semelhança dos grupos. Vazio = nada é inventado.
5. Escolha de onde vêm as questões por matéria: provas (padrão), árvores, automático ou comparar.
6. Se aparecer um pedido de complemento, registre, adie ou ignore. Estudar não depende disso.

## Módulos (`src/dominio/fontes/`)
- `provas.ts`: leitor da árvore Concursos e Provas (reaproveita o leitor), campos do título só quando inequívocos (5 partes), similaridade editável (`alta`, `media`, `baixa`, `desconhecida`) e composição do lote. Fixture real: `fixtures/provas-trf-trt-2025.md` (14 grupos, 430 questões; 8 de TI somam 324; alta similaridade AJ/TI em TRT = 175).
  - Complemento da prova (30/12): o Tec guarda cada questão sob um grupo só (a soma dos grupos é o total). Grupos de outra especialidade do MESMO órgão, cargo e ano que completam a prova de um grupo do alvo (soma do conjunto redonda, múltiplo de 10) viram "complemento" e herdam o perfil dele, em vez de contaminação. É inferência pelas somas (nas amostras de 2023, 2024 e 2025, 12 de 12 conjuntos fecham em múltiplo de 10); `perfilManual` sempre vence e `completarProvas:false` volta ao critério só pelo título. Nada é subtraído das árvores.
- `pareamento.ts`: lote (status `pareado`, `incompleto`, `incompativel`, `nao-confirmado`), versões, idempotência, sem sobreposição de períodos, complementos por matéria/estrato/prova, matriz parcial matéria × grupo.
- `dpqArvores.ts`: DPQ agregada (`calcularDpqAgregado`), escolha de fonte (`calcularDpqComFonte`), estratos por árvore, insumos dos pedidos. Ligada em `quadroConcurso.ts` e `notaSimulada.ts` via `contextoDpq`; daí vale para Pontos da Prova, Central, Matriz, Nota simulada, Giro e Hoje.
- `suficiencia.ts`: indicador em 8 dimensões (sem nota única) e um único pedido por vez.
- `validacaoPreditiva.ts`: backtest cronológico P × A e `deltaDeErro`.

## Regras e fórmulas
- Total igual é condição necessária, não suficiente: sem a confirmação da pessoa o par fica "não confirmado". Totais diferentes (ex.: 289 e 430) = "incompatível"; não se arredonda, não se soma 719. Ano dos grupos fora do período = incompatível.
- N questões nas duas árvores = N (nunca 2N). Só a árvore de assuntos alimenta a incidência; a árvore de provas descreve a composição do lote.
- Duas marginais não dão o cruzamento assunto × prova. As questões de grupos pouco parecidos NÃO são subtraídas dos assuntos; o Buda avisa e pede uma coorte mais homogênea. Matriz: célula observada, zero confirmado (só com "lista completa"), desconhecida ("?") ou derivada.
- Complemento: precisa do lote pai pareado, mesmo filtro (confirmado pela pessoa), grupos existentes no pai, nenhum grupo com mais questões que o grupo inteiro e, na matéria, total igual à marginal do pai. Senão é bloqueado com o motivo.
- DPQ por árvores: elegível só com série "conteúdo completo", árvore marcada completa e todas as matérias ligadas ao edital (ou fora). Participação da matéria livre m = Σ w_s · (q_{s,m} / Σ_livres q_s) / Σ w_s, com w_s = recência (2^(-idade/meia-vida), uma vez) × semelhança do estrato (0 a 1). Suavização com prior neutro de 30 questões (`PRIOR_EM_QUESTOES`, heurístico): p = (E·p̂ + 30·(1/n)) / (E + 30), E = Σ w_s · S_s (evidência, separada dos pesos de relevância). Esperado fracionário = sobra × p; inteiros por maiores restos conservando o bloco; travas (oficial/manual) intactas. Sem total oficial: só participação. Sensibilidade = maior variação da participação ao desligar recência e/ou semelhança. Confiança nunca passa de "média" (não há validação contra provas reais). É participação entre QUESTÕES da amostra, não média de provas, e não cria `ProvaDpq`.
- Pedidos: um por vez, só com lote pareado; tipos período (série curta), matéria (divergência × impacto), estrato (≥ 25% de grupos pouco parecidos) e prova (só no esforço aprofundado). Esforço básico, limite de filtros, adiar e ignorar silenciam o pedido. Modelo estável = nenhum pedido.
- Validação: modo "mesma amostra" (A usa só marginais das provas de treino) e modo "universo maior" (A usa as árvores anteriores ao teste); só dado anterior à prova de teste; lote que alcança a data da prova ou declara conter a prova é excluído e marcado como vazamento (backtest não independente = inconclusivo). Delta relativo = (MAE_A − MAE_P) / MAE_P, sem divisão por zero (empate 0/0 não prova melhora). Tolerância inicial 5% (e absoluta perto de zero), configurável, NÃO é perda observada. Mínimo de 3 testes. Métricas: MAE por matéria, Spearman, top K.

## Limites
- Não medimos ainda a perda real: o app só mede quando há ao menos 4 provas individuais com data. Nenhum percentual de perda foi afirmado.
- A DPQ por árvore não foi validada contra provas reais do Danillo neste ambiente.
- Complementos por estrato e por prova entram em "Recortes do lote"; o restante do lote só é derivado quando os estratos são disjuntos e a soma fecha com a marginal.
- Importação de vários anos: `=== 2023 ===` + marcas "Matéria e Assunto" / "Concursos e Provas" (`dividirParesEmBlocos`).
- Medição com dados reais: `docs/medicao-provas-arvores.md`.
- Tendência com ajuste além da recência continua não calibrada.
