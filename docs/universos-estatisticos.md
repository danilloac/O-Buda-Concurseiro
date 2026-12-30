# Universos estatísticos e modelos A/B/C (universos-v1)

Código: `src/dominio/fontes/universos.ts`, `backtestUniversos.ts`, `src/dominio/planejarFontes.ts`; telas `UniversosEstatisticos` e `PlanejarFontes` em Fontes de estatísticas.
Tudo genérico: nenhum órgão, banca ou área fixos (teste MU01 varre os arquivos). Desligado por padrão: sem `fontes.universos.ativo` o resultado é idêntico ao anterior (MU21).

## Arquitetura
- **U1 composição (questões por matéria)**: continua em `fonteDpq`, provas e edital (`dpqArvores.ts`, `dpq.ts`). Nada de U2/U3 entra aí: trocar só U3 não muda a estrutura da prova (MU03/MU04, testado).
- **U2 perfil histórico** e **U3 tendência da banca**: duas listas de séries (`u2SerieIds`, `u3SerieIds`) lidas por `incidenciaDasFontes` (que já pareia, concilia e descarta séries incompatíveis). Uma série pode servir às duas finalidades; ela nunca entra duas vezes na mesma soma (cada termo da fórmula vem de um universo).
- **Serviço único**: `aplicarFontesNosItens` (usado por `comIncidenciaVigente`) usa `previsaoDosUniversos` quando a configuração está ativa. Prioridades, nota, Hoje e Estratégia já leem `ItemEdital.incid/pct`, então todos refletem o modelo escolhido.
- **Elegibilidade (filtros rígidos antes de qualquer peso)**: amostra cortada, anuladas removidas e, em U3, banca diferente da do concurso ou desconhecida ficam de fora, com o motivo na tela.
- **Persistência**: `EstadoFontes.universos` (config, com estado anterior para desfazer) e `EstadoFontes.coleta` (plano de coleta). Campos opcionais, sem migração; backups antigos seguem iguais.

## Fórmulas
Para a matéria m e o assunto t (edital vigente): taxa = Σq / ΣQ condicional à matéria (já existente).
- **A** = taxa do alvo (U2, todos os períodos, com a recência vigente), normalizada nos assuntos com dado.
- **B** = taxa recente de U3 (janela de 2 anos), normalizada. Só existe se a amostra mínima for atingida.
- **C**: T = U2 antes da janela recente; B0 = U3 antes; B1 = U3 recente.
  - α = alfaMax × peso da categoria de similaridade × fatorEvidência.
  - fatorEvidência = 0 se QB0 ou QB1 < amostraMínima (padrão 30) ou há menos de 2 períodos de U3; senão min(1, QB0/(2·mín), QB1/(2·mín)).
  - T é renormalizado entre os assuntos com histórico; v = max(0, T + α·(B1 − B0)); C = v / Σv. Σv = 0 ⇒ C indisponível.
  - Credibilidade da amostra recente do próprio alvo (que não entra em T): cred = credMax · Q/(Q + 60), C ← (1−cred)·C + cred·Trec. Com credMax = 0,3 e sem amostra recente é 0 (exemplo da especificação: 32,5 / 37,5 / 30 %).
- **Alternativas, sempre marcadas**: C indisponível → A; A indisponível → B como transferência **provisória** (não vira incidência medida: `incid` fica indefinido); B indisponível → A. Assunto sem histórico mapeado não recebe taxa inventada; histórico zero observado (T = 0) permite crescer se a banca cresce.
- Questões esperadas do assunto = questões da matéria (U1) × taxa escolhida.
- Parâmetros iniciais **não validados**: alfaMax 0,5; amostra mínima 30; 2 períodos; credMax 0,3, K = 60; pesos de similaridade 1 / 0,9 / 0,8 / 0,6 / 0,3 / 0.

## Backtest
`backtestUniversos`: walk-forward; para cada ano de teste só entram períodos que terminam antes dele; períodos que contêm o ano de teste são excluídos e listados (MU16); mesma DPQ (só se mede a distribuição dentro da matéria); os três modelos nos mesmos casos, com contagem de casos sem estimativa; MAE em pontos percentuais e distância de variação total. `calibrarAlfa` escolhe α só nos anos de calibração e avalia nos de avaliação (anos não podem se sobrepor). Veredito: com menos de 8 casos comparáveis, "inconclusivo / pendente de dados reais"; nunca declara o melhor modelo global.
**Dados reais**: o app ainda não tem 2 anos pareados do mesmo filtro; o resultado com dados reais é **pendente de dados**.

## Matriz MU01–MU32
Legenda: IT = implementado e testado; IT* = implementado e testado em fixtures sintéticas; PD = pendente de dados reais.

| ID | Status | Onde |
|---|---|---|
| MU01 | IT | universos.test.ts (varredura de constantes) |
| MU02 | IT* | universosIntegracao.test.ts (ano sem prova do alvo não vira zero; C ajusta) |
| MU03 | IT | universosIntegracao.test.ts (só U3 muda, estrutura da prova igual) |
| MU04 | IT | idem (U1 independente de U3) |
| MU05 | IT | universos.test.ts (32,5/37,5/30; 3,25/3,75/3) |
| MU06 | IT | elegibilidade + integração (outra banca) |
| MU07 | IT | universos.test.ts (10/100 → 5/20) |
| MU08 | IT | alternativa A com motivo; amostra e períodos |
| MU09 | IT | existente: anuladas contam (PR #113, auditoria) |
| MU10 | IT | existente: estados de classificação (escopo.ts) |
| MU11 | IT | existente: reimportação idempotente (pareadas.test.ts) |
| MU12 | IT | existente: marginais não se somam (pareadas) |
| MU13 | IT | elegibilidade + avisos de desempenho pessoal |
| MU14 | IT | universos.test.ts (α, normalização, sem ajuste duplo) |
| MU15 | IT | zero observado × sem dados × provisória |
| MU16 | IT | backtestUniversos (período que contém o teste) |
| MU17 | IT | gravar/desfazer; fontes originais preservadas |
| MU18 | IT* | configuração por plano/concurso (fontes por plano) |
| MU19 | IT | B provisória, sem incidência medida |
| MU20 | IT* | universosIntegracao.test.ts (edital → pares → modelo → itens) |
| MU21 | IT | universos desligado = igual |
| MU22 | IT* | série inexistente, texto grande, HTML |
| MU23–MU32 | IT | planejarFontes.test.ts |
E2E de interface em desktop/celular/escuro: ver `npm run verificar:layout` (relatório no PR).
