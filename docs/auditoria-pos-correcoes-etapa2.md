# Auditoria pós-correções, etapa 2 (P0 itens 2 e 3)

Origem: `buda-auditoria-pos-correcoes.md`. Quem auditou não viu o código e usou uma sessão sem provas ativas, então cada problema foi conferido no código e com teste em dados de teste isolados (nenhum teste lê ou altera a conta real). Valem as decisões do Danillo: anuladas contam na incidência, nada chama IA, a matéria com plano de recuperação não passa na frente.

## Item 2: tendência de ponta a ponta

**Não se confirmou problema.** Os testes pedidos já existiam ou passaram sem mudar código:

| Pedido da auditoria | Teste | Resultado |
| --- | --- | --- |
| A 10→1 e B 1→10, 100 questões por janela, várias provas: mesma taxa histórica, previsão e prioridade diferentes | `tendencia.test.ts` teste 5 | passa |
| 10/100 e 1/10 são estáveis; ausência de fonte recente não é queda | teste 6 | passa |
| Peso de recência, banca, cargo, órgão, cobertura | teste 6, cobertura parcial e **novos** (peso por banca/cargo/órgão, incidência puxada pela banca do alvo) | passa |
| Backtest sem vazamento, com recorte, amostra e erro | teste 8 | passa |
| 3 provas não são garantia | **novo**: 3 provas no mesmo ano = inconclusiva; só com 3 anos e 3+3 provas a confiança é alta | passa |
| Impacto em previsão, ranking, ROI e Hoje | teste 20 (porHora do assunto e assunto sugerido mudam com a prova nova) | passa |
| Sem duplicar a recência | **novo**: com o ajuste desligado previsão = taxa ponderada; ligado, razão ≤ 1,25 | passa |

Limite: o teste do Hoje cobre o assunto sugerido por matéria. A ordem entre matérias vem do quadro de questões e do domínio, não da tendência (a tendência age dentro da matéria).

## Item 3: quadro e regras de cada concurso no motor

**Confirmado e corrigido.** O ranking por assunto já somava o ganho de cada concurso (quadro, regras e peso próprios), mas o ranking **por matéria** (`prioridadesDasMaterias`, que ordena o dia no Hoje) ainda usava o quadro único do plano (os "94"). Teste novo reproduzia a divergência (ganho 0,10 contra 0,39).

- `src/dominio/dominioMateria.ts`: com 2+ concursos e algum quadro preenchido, o ganho da matéria é a soma, por concurso vivo, do ganho com o quadro e a regra dele × peso (importância × urgência). O esforço (horas) conta uma vez. Concurso concluído não entra. Sem quadro, nada muda.
- Teste novo: a questão e o valor da questão de cada matéria no motor são os da nota individual do concurso (mesmos pesos).
- `src/telas/NotaSimulada.tsx`: com 2+ concursos, o número do plano passa a se chamar "Índice agregado do plano" e o texto diz que a composição é estimada, não uma prova real.

Já estava certo: histórico de quadro/regra (versão e resumo em `quadros[c].historico`); as notas por ciclo avisam que foram calculadas com o quadro v-atual e as regras de hoje.

## Não verificado

Prompt de preenchimento separado de TRT 8/TRT 4 e salvamento com a conta real (exigem a conta e uma IA externa).

## Rollback

Reverter o PR. Nenhum campo novo nem migração.

Testes: `src/dominio/auditoriaPosEtapa2.test.ts` e o fim de `src/dominio/tendencia.test.ts`.
