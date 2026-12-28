# Correção, etapa 1 (P0.1 e P0.2): inventário e mudanças

Origem: arquivo `prompt-correcao-buda-concurseiro.md` (28/12/2026), conferido linha a linha na `main` (PR 113).
Regra do Danillo que vale sobre o arquivo: **questão anulada CONTA** na incidência, uma vez, no assunto dela.

## Inventário: o que já estava pronto, o que divergia

| Observação do arquivo | Situação na main antes desta etapa | Ação |
| --- | --- | --- |
| Nota simulada estimava frequência de tópico sem equivalência pelo volume praticado | **Divergia.** `pontos.ts` repartia o peso do tópico sem item pelas questões feitas (`fonte: 'questoes'`) e dividia o peso de um item entre tópicos do Tec pelo volume | Corrigido: tópico sem item fica fora do ranking e aparece à parte; tópicos no mesmo item dividem por igual |
| Soma acima do total reduzia proporcionalmente | **Divergia.** A prévia só avisava e `escalaDaProva` reduzia | Corrigido: erro que impede salvar. Provas já salvas assim continuam valendo reduzidas e aparecem como "precisa de correção" |
| Duplicidade na prévia | **Parcial.** Havia checagem contra provas salvas, mas não entre blocos do mesmo lote | Corrigido: `marcarRepetidasNoLote`; mesmo exame em outro caderno entra desativado |
| Cabeçalho com total/anuladas/data inválidos | **Divergia.** Total "-5" virava 5, "10.5" virava 105, data impossível virava vazio | Corrigido: cada caso é erro apontado |
| Quantidade negativa ou fracionária nas linhas | **Divergia.** "1.3: -2" era lido como 2 | Corrigido: erro por linha |
| Código inexistente | Ficava de fora com aviso | Corrigido: erro até escolher o assunto ou ignorar a linha |
| Cobertura (total, classificadas, sem classificação) | Não havia | Novo: `coberturaDaProva`, com o motivo de cada questão sem classificação |
| Contrato detalhado versionado | Não havia | Novo: `detalhado-v1` (`provaDetalhada.ts`) e prompt com os dois contratos |
| Central 0 provas / 0 itens medidos, Matriz sem incidência | Dado ausente na auditoria; com provas importadas a cadeia funciona (testes) | Sem mudança; teste cobre incidência → Matriz |
| Rótulo antigo de incidência na fila de revisão | **Divergia.** A Revisão chamava a nota manual de "incidência" | Renomeado para "relevância (sua nota)" |
| Denominadores 44% × 47% × 0 | **Divergia.** Saúde e Qualidade usavam todas as questões do Log; Tec × edital usava só as do escopo | Os três usam `pendenciasDoTec`, com o mesmo rótulo |
| Projeção combinando TRT 8 e 4, nota parcial, microjanela, edital sem itens vistos, tempo | Já tratados nas etapas 1 a 5 da auditoria e no PR 113 | Registrado; será revisto nas etapas 2 a 5 desta correção |

## Fórmulas e regras

- Total elegível = total da prova objetiva (anuladas contam). Classificadas = soma das contagens. Sem classificação = total − classificadas, aberto em: linhas ignoradas, fora do edital, ambíguas e não listadas pela resposta. Nunca viram zero de tópico.
- Erros que impedem salvar: total não inteiro ou ≤ 0, anuladas negativas, fracionárias ou acima do total, data impossível (31/02), contagem negativa ou fracionária, soma > total, código inexistente não resolvido, questão repetida ou número acima do total no contrato detalhado, mais de um item primário por questão.
- Prova parcial (soma < total) é permitida, com aviso de cobertura.
- Medidas com nome fixo (`MEDIDAS` em `incidencia.ts`): observada, ponderada, previsão, divisão provisória, relevância manual e praticadas. A análise carrega o escopo (`versao: incidencia-v2`, data de corte, provas no plano e na conta, filtro aplicado).

## Migração e rollback

Nenhuma migração de dados. Os campos novos da prova (`contrato`, `semClassificacao`, `questoes`, `impressao`) são opcionais: estado antigo carrega igual, e apagar os campos devolve o plano ao de antes. Para voltar a etapa inteira, reverter o PR; nada foi apagado do histórico, do Log, das sessões nem das provas.
