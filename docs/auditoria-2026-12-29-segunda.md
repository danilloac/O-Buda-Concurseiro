# Segunda auditoria independente (29/12/2026): correções

Base auditada: ZIP v3 (main depois dos PRs 171, 173 e 174). Todos os dados dos testes são fictícios; o backup real foi usado só como entrada local do script e nunca entra no repositório, em PR, teste ou ZIP.

## Estado de cada item (corrigido, parcial, justificado, pendente)
| Item | Estado | O que mudou |
|---|---|---|
| P0.1 Conflito no Mapa de Pontos | Corrigido | `mapaDePontos` lê `indisponivel` e `conflitos` da estrutura da prova: matéria de bloco em conflito fica com `questoes` null, 0 pontos, sem zona de pontos, tópicos sem previsão; o aviso diz o que corrigir e que o registro de estudo continua. O mesmo vale na matriz de assuntos (`assuntosDoPlano`: `esperado` null, ganho 0, motivo declarado), no Edital, na Nota simulada por matéria e nas prioridades. Achado pelo teste de interface: a matriz ainda exibia "6,6 questões · 0,52 ponto/h" para matéria em conflito |
| P0.2 Desconhecido virava zero | Corrigido | `estadoDoConcurso` entrega `questoesProva` null quando o motor não tem expectativa (sem total do bloco); o mapa só declara `quadroCompleto` com número confiável em todas as matérias e sem conflito; `semNumero` conta as matérias sem número. A participação relativa provisória continua no quadro do concurso para guiar a exploração |
| P0.3 Itens como pontos no assistente | Corrigido | Sem número de questões, `mapaDePontos` não calcula pontos (indisponível, itens só como peso de agenda). A divisão do total oficial de um bloco no assistente (`repartir`) usa incidência, relevância ou partes iguais, nunca o número de itens |
| P1.4 Data de referência | Corrigido no núcleo | `estruturaDaProva`, `mapaDoEstado`, `pesosDasMaterias` e `alvoDoPlano` exigem `hoje` (o compilador impede o esquecimento); `calcularNota` passa a mesma data. Restam 33 usos de `hojeISO()` como valor padrão em funções de importação, tendência e tela, sem efeito no cálculo da nota, do mapa e da prioridade (ver pendências) |
| P1.5 Recência desligada | Corrigido | `parametrosDoCriterio` leva `usarRecencia`, `usarSemelhanca` e a meia-vida ao motor; desligado vale peso 1 (e a semelhança desligada não exclui prova por incompatibilidade). Plano sem critério gravado mantém o padrão do motor. Nos dados reais o efeito é nulo (as fichas não têm banca ou cargo, então a semelhança já era a mesma para todas) |
| P1.6 Modelo informado × aplicado | Corrigido | `ResultadoBacktest.modeloAplicado` (e `escolhido`, mesmo valor) é sempre o modelo que o motor aplica: ponderado, ou ponderado com tendência quando passa no teste. O campeão retrospectivo (média simples, por exemplo) aparece separado e o texto diz "campeão retrospectivo, não o modelo aplicado". Não troquei para a média simples só porque venceu em seis testes. Limite mantido: o backtest mede a composição condicional das matérias livres identificadas, não a distribuição oficial completa |
| P1.7 Tendência sem melhora | Corrigido | A tendência só é elegível com melhora absoluta acima da tolerância numérica e relativa mínima: erro zero contra erro zero, empate e amostra curta não ativam; crescimento genuíno que reduz o erro fora da amostra ativa |
| P1.8 Universos 15 × 9 | Parcial | Observada, ponderada e prevista ficaram separadas e explicadas: `escopo` da incidência traz `provasNaConta` (15), `provasNaPrevisao` (9), `provasForaDaPrevisao` com o motivo de cada uma e `explicacao`, exibidos em Central > Incidência. A parcial continua na observada (anuladas contam). A lista de provas a reclassificar passou a ordenar pela informação ganha por questão reclassificada (peso na previsão ÷ questões que faltam para chegar a 90%). Justificativa do 15 × 9: a composição por matéria precisa de prova completa (numa prova parcial as questões sem classificação poderiam ser de outra matéria); a parte de cada tópico dentro da matéria é uma proporção entre as questões classificadas da própria matéria, e a expectativa do tópico é a da matéria vezes essa parte, então a soma fecha. Pendente: as ponderações por semelhança do tópico (critério do plano) e da matéria (tabela do motor) ainda são tabelas diferentes |

## Testes antes e depois
| Verificação | Antes (v3) | Depois |
|---|---|---|
| Script da segunda auditoria, com o backup real | 7 PASS, 9 FAIL | 16 PASS, 0 FAIL (uma verificação adaptada, ver divergências) |
| Script da primeira auditoria, com o backup real, original | 24 PASS, 3 FAIL (obsoletos) | 24 PASS, 3 FAIL (os mesmos, obsoletos) |
| Script da primeira auditoria, expectativas obsoletas atualizadas | não existia | 27 PASS, 0 FAIL |
| Script sem backup | 15 PASS, 12 SKIP | 15 PASS, 12 SKIP |
| Suíte do app | 1095 testes, 98 arquivos | 1121 testes, 99 arquivos |
| Typecheck e build | OK | OK |
| Regressão da segunda auditoria (`auditoriaSegunda2912.test.ts`) | n/a | 26 testes; 15 dos 22 primeiros falham no código v3 e passam agora (os outros são controles) |
| Interface (build de produção, dados fictícios) | n/a | 4 cenários (normal, conflito, sem total, prova parcial) × 15 telas × celular (390 px) e computador (1280 px): 120 telas sem erro de console, sem "NaN", "undefined" ou "null" no texto, sem transbordo horizontal |

## Divergências em relação à auditoria
1. **P1.8, verificação do script**: o script espera `provasNaConta === provasCompletas` (15 = 9). O próprio relatório diz que usar 15 na observada e 9 na previsão pode ser legítimo e pede que a tela explique. A cópia do script em `scripts/auditoria/` troca só essa verificação por: os dois universos declarados, o excedente listado com motivo e a explicação presente. O resto do script está como foi entregue, com uma exceção mecânica: `mapaDoEstado(estado, hoje)` agora exige a data (P1.4).
2. **Script da primeira auditoria**: as três expectativas obsoletas (conflito do TRT 8 vindo de estimativas antigas, nota nula sem conflito real, desativar prova já excluída) foram substituídas pelos cenários corretos que a própria segunda auditoria confirmou: TRT 8 fecha 20/40, conflito genuíno travado bloqueia a nota, prova elegível desativada reduz de 9 para 8. O original continua em `validar-buda-auditoria.mjs` só com essas três trocas, marcadas no código.
3. **Teste meu antigo alterado** (`auditoria2912.test.ts`): a ordem da lista de provas a reclassificar mudou de "mais desconhecida primeiro" para "mais informação por questão" (a segunda auditoria pede isso). `parametrosDoCriterio` agora devolve também os indicadores de recência e semelhança. Os 24 testes de datas apenas receberam o argumento `hoje` exigido pela assinatura.
4. **Semelhança desligada passa a valer no motor**: o plano criado com o critério padrão (recência e semelhança desligadas) agora também não pondera por semelhança na composição por matéria. Isso segue o pedido de respeitar o critério e é visível em Central > Incidência (pesos usados). Quem quiser a ponderação liga a semelhança em Pontos da prova. Nos dados reais do Danillo não muda nenhum número.

## Resultado nos dados reais (agregados)
Nota do TRT 8 6,99 (leitura parcial) e do TRT 4 7,00; 9 provas na composição e 15 na incidência observada; prioridades e plano do dia idênticos aos da rodada anterior (o critério do plano tem recência ligada e semelhança desligada, e as fichas incompletas já davam semelhança igual para todas). Os números individuais do backup ficam fora do repositório.

## Pendências e limites
- Retorno por hora: calibração ainda provisória (50%, faixa de 25% a 75%): precisa de simulados e resultados reais.
- Fonte canônica: a estrutura da prova (`estruturaDaProva`) já alimenta nota, mapa, prioridade e ranking, e o quadro por concurso alimenta a estrutura. Ainda não há cache versionado único: cada tela recalcula na hora a partir do estado, sem divergir, mas sem registrar a versão das entradas.
- 33 usos de `hojeISO()` como padrão em funções fora do núcleo (importação, tendência, telas).
- Tópico × matéria: tabelas de semelhança diferentes (ver P1.8).
- Backtest mede só a composição das livres identificadas e não escolhe modelo sozinho (por isso não precisa de validação separada de escolha e avaliação).
- Supabase com dois usuários e dois aparelhos reais; PDF de edital e prova reais de banca; E2E com teclado e contraste; PWA offline; restauração do backup na interface. A verificação de interface desta rodada foi programática (texto, erros de console, transbordo), sem capturas de tela.
