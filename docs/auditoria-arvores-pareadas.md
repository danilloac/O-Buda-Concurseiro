# Pacote de auditoria: árvores pareadas (30/12/2026)

## Como gerar
`npm run auditoria:pacote -- saida.zip` junta só os arquivos versionados no git. Recusa `.env`, backups do app, chaves privadas, tokens JWT/GitHub/AWS, `sk-` e senhas atribuídas (teste em `scripts/pacote-auditoria.test.ts`). O backup do usuário nunca entra.

## O que auditar
- Código: `src/dominio/fontes/` (`provas`, `pareamento`, `lote`, `dpqArvores`, `suficiencia`, `validacaoPreditiva`), `src/dominio/dpq.ts` (campos novos opcionais), `src/telas/FontesPareadas.tsx`.
- Fixture real: `src/dominio/fontes/fixtures/provas-trf-trt-2025.md` (14 grupos, 430 questões).
- Docs: `docs/arvores-pareadas.md` (fórmulas e limites), `docs/medicao-provas-arvores.md` (medição).

## Testes executados
`npx vitest run`: 1385 passam, 2 pulados (1 antigo e a medição com backup, que só roda com `BUDA_BACKUP`), 0 falham. Novos: `pareadas.test.ts` (49: P01 a P37), `pareadas2.test.ts` (11: lote de anos, estrato e prova), `pacote-auditoria.test.ts` (1). P38 (regressões C1 a C4 e os 55 cenários de fontes) = suíte anterior inteira, sem alteração.
`verificar:layout` em /fontes, 320 e 1280 px, 100% e 200% de fonte, claro e escuro: 0 problemas.

## Não executado / limites
- Nenhum teste no navegador com dados reais de árvores pareadas do Tec: só fixtures. O experimento "universo maior" nunca rodou com lotes reais.
- Complementos por estrato/prova valem como recorte; só o restante derivado (estratos disjuntos cuja soma fecha) vira matriz.
