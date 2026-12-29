# Terceira auditoria independente (29/12/2026): correções C1 a C4

Base auditada: ZIP v5 (PRs 175 e 176). O parecer aprova a resolução das duas auditorias anteriores e pede só quatro correções pontuais, sem redesign. Dados dos testes fictícios; o backup real só entra como arquivo local dos scripts e nunca no repositório, no PR nem no ZIP.

## Estado de cada item
| Item | Estado | O que mudou |
|---|---|---|
| C1 (P0) Incidência antiga volta sem prova elegível | Corrigido | `comIncidenciaVigente` diferencia dois casos. Sem nenhuma prova registrada, a incidência trazida pelo edital continua valendo. Com provas registradas, mas nenhuma elegível (filtro sem amostra, todas desativadas direto no estado ou em backup, data de corte anterior ao histórico), a foto gravada nos itens é derivada dessas provas e deixa de ser lida: a incidência fica desconhecida (mapa sem dado, sem contagem antiga) em Central, Mapa, Matriz e prioridades. Provas e Log não são tocados; reativar prova ou filtro devolve o número. Não depende de a origem estar registrada, então vale para backup antigo. Política de `aplicarCriterioDasProvas` agora explícita no código: critério sem nenhuma contagem não é salvo e o estado fica como estava (o critério anterior segue valendo); a leitura nunca reaproveita foto antiga |
| C2 (P1) Estimativas do plano sem quadro por concurso congeladas | Corrigido | `estruturaDaProva` trata como livre a matéria com origem `estimado` quando o bloco tem total oficial: o motor refaz a previsão pelas provas e pelo critério de hoje. Edital e digitado (travado) continuam fixos. Para não refazer a previsão sobre o que a visão por concurso já resolveu (nem soltar um número travado ali), `estadoDoConcurso` retira a origem `estimado` do número materializado nessa visão (vale como número fixo, nunca é gravada). O total do bloco continua fechando; sem amostra a divisão é neutra provisória |
| C3 (P1) Tendência por tópico validada com erro 0 contra 0 | Corrigido | `backtestTemporal` só valida com melhora absoluta acima da tolerância numérica (a mesma `TOLERANCIA_ERRO` do motor por matéria) e relativa mínima; empate 0/0, empate positivo e amostra curta não validam, e crescimento real com melhora suficiente continua validado. A tendência descritiva (a série) segue sendo mostrada; só o selo de ajuste preditivo mudou |
| C4 Scripts de auditoria | Corrigido | `mapaDoEstado(e, hoje)` no diagnóstico final de `validar-buda-auditoria.mjs` e `validar-sintetico.mjs` (e na cópia da segunda); o script da terceira auditoria foi acrescentado em `scripts/auditoria/` sem alteração. Os três terminam com código 0 |

## Testes antes e depois
| Verificação | Antes (v5) | Depois |
|---|---|---|
| Script da 3ª auditoria (backup real) | 4 PASS, 5 FAIL, código 1 | 9 PASS, 0 FAIL, código 0 |
| Script da 2ª auditoria | 16 PASS | 16 PASS |
| Script da 1ª auditoria | 27 PASS, mas com TypeError no diagnóstico final | 27 PASS, código 0 |
| Script sintético | 15 PASS, 12 SKIP | 15 PASS, 12 SKIP |
| Suíte do app | 1137 testes, 100 arquivos | 1153 testes, 101 arquivos (16 novos em `quartaAuditoria2912.test.ts`; 5 deles falham no código da v5) |
| Typecheck e build | OK | OK |
| Interface (5 cenários × 15 telas × celular e computador, incluindo plano sem prova elegível) | 120 telas | 150 telas sem erro, sem NaN, sem transbordo; avisos de conflito e "sem total" mantidos |

## Divergências
Nenhuma expectativa de teste existente precisou mudar nesta rodada: as 1137 verificações anteriores seguem passando sem alteração.
Escolha de política em C1: o relatório pede deixar explícito o que `aplicarCriterioDasProvas` faz sem contagem. Mantive a recusa (estado como estava) em vez de salvar o filtro sem evidência, porque salvar apagaria a leitura útil do critério anterior; a prévia da tela de Pontos da prova já mostra "zero provas" para o filtro em edição, e a leitura do plano nunca usa a foto antiga.

## Pendências e limites
- Calibração do retorno por hora (50%, faixa de 25% a 75%) depende de simulados e resultados reais; a próxima etapa é uso real e coleta de dados.
- Supabase com dois usuários e dois aparelhos, PDFs de edital e prova reais de banca, E2E com teclado e contraste, PWA offline e restauração do backup na interface não foram homologados.
- O backtest mede só a composição das matérias livres identificadas; a previsão por tópico é uma aproximação condicionada às questões classificadas, como descrito nas rodadas anteriores.
