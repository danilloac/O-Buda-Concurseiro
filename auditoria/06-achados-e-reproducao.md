# Achados (contra a versão c1ceb1f, antes de qualquer correção; nada foi corrigido nesta auditoria)

Nenhum P0. Nenhum P1.

## A-01 (P2) Leitor de árvore quadrático com caminho repetido
- Impacto: colar centenas de linhas com o mesmo nome sob o mesmo pai trava a aba. 10 000 linhas = 2,5 s; 20 000 = 12 s; 50 000 (o limite do leitor) ≈ 2 min. Linhas com nomes distintos: 50 000 em 330 ms.
- Passos: `lerArvore('Crase (1)\n'.repeat(20000))` (ou o teste S05 do script completo).
- Observado: 12 s. Esperado: menos de 1 s, como nos nós distintos.
- Local: `src/dominio/fontes/leitor.ts:394-396`, `while (porId.has(id)) id = \`${chaveBase}#${k++}\`` reinicia o contador do 2 a cada linha repetida; além disso empilha um aviso `caminho-repetido` por linha (50 000 avisos).
- Sugestão: manter um `Map<chaveBase, próximoK>` e agrupar os avisos (um aviso com a contagem). Reproduzível: sim.

## A-02 (P2) Evidência empírica da precisão ainda inexistente
- O backtest só mede o modo "mesma amostra", num plano, 9 provas, 7 testes por bloco. Os planos 1 e 2 têm 15 provas cada, mas nenhuma chega a 90% de questões classificadas, então não entram. O modo "universo maior" e A+ nunca foram medidos com lotes reais. O app já rotula a confiança como no máximo "média"; manter.
- Passos: `BUDA_BACKUP=... npx vitest run src/dominio/fontes/medicaoBackup.test.ts`. Sugestão: classificar as questões pendentes das provas dos planos 1 e 2 e importar ao menos 2 lotes pareados reais (um por ano) e rodar o modo universo maior.

## A-03 (P2) Eficácia do motor adaptativo não calibrada
- Implementado e testado (suíte do módulo passa), mas sem histórico individual de intervenções suficiente: nenhuma eficácia por método pode ser afirmada. Os 52 cenários A01–A52 são afirmados em `docs/motor-aprendizagem-relatorio.md`; esta auditoria não os reexecutou um a um por ID.

## A-04 (P3) Teste S03 e PA08 fracos
- Os dois só provam que nada vira incidência/célula observada; não provam o redirecionamento na interface nem a matriz completa. Reforçar com E2E.

## A-05 (P3) npm audit completo: 4 moderadas
- `glob` 9–13.0.7 (GHSA-3g3m-2fjr-6pw4) e `minimatch` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4), via `vite-plugin-pwa`. Só ferramenta de build; produção: 0. A correção oferecida (`npm audit fix --force`) instala vite-plugin-pwa@1.1.0, versão MENOR e quebra compatibilidade; não aplicada.

## A-06 (P3) Varredura de layout completa não terminou
- `npm run verificar:layout` (todas as rotas) passou de 500 s no ambiente da auditoria. Só /fontes foi concluída (0 problemas).

## A-07 (P2, decisão do dono) Dados pessoais no código
- `src/dados/log-inicial.json` (369 respostas por dia), `edital-inicial.json` e `erros-inicial.ts` são a carga inicial da planilha pessoal do Danillo e são importados pelo app (`inicial.ts`, `migracao.ts`). O pacote "código exato" os contém. Sem eles o app e os testes não compilam. Decidir antes de enviar o ZIP a terceiros; o backup real de 29/12 NÃO está no ZIP.
