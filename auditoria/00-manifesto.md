# Manifesto da auditoria v7

- Versão auditada: commit `c1ceb1f3a1a7d862ce72e52eb2604abae36e7787`, branch `main`, merge do PR #186 (30/12/2026 06:35 -03). Auditoria em 30/12/2026.
- Deploy: a produção (https://o-buda-concurseiro.vercel.app) está no MESMO commit (deployment `dpl_DzSnfXyThrNjeophQv3kBH3MpbSX`, READY, conferido pela API da Vercel, não por navegação).
- Ambiente: Linux, Node v22.24.0, npm 10.9.9, `package-lock.json` do commit (`npm ci`). Os scripts usam `module.registerHooks` e rodam em Node 22 com `--experimental-strip-types` (Node 24 dispensa a flag).
- Mudanças desde a v6 (C1–C4): PRs #181 a #186 (fontes e árvore do Tec, perfil de aprendizagem, motor adaptativo, árvores pareadas, DPQ por árvores, validação P×A, pacote de auditoria). Detalhes em `docs/`.
- Quem auditou: a mesma IA que desenvolve o app. Isto NÃO é auditoria independente; é o pacote para outra IA refazer. As expectativas do script novo foram calculadas à mão, por fórmula própria, e não por funções do app.
- Dados pessoais: ver `06-achados-e-reproducao.md`, achado A-07 (carga inicial da planilha do usuário em `src/dados/`). O backup real NÃO está no pacote.

## Índice de arquivos
| Arquivo | Conteúdo |
|---|---|
| `01-executar-localmente.md` | comandos |
| `03-regras-e-formulas.md` | fórmulas conferidas (aponta para `docs/`) |
| `04-matriz-requisitos.csv` | requisito × estado × caminho × teste × resultado |
| `05-backtest-e-limites.md` | backtest P × A e limites |
| `06-achados-e-reproducao.md` | achados P0–P3 |
| `07-homologacao-ui-e-persistencia.md` | UI, PWA, sincronia, RLS: o que foi e o que não foi homologado |
| `exemplos/` | as duas amostras reais do Tec |
| `resultados/` | saídas dos comandos |
| `scripts/auditoria/validar-buda-completo.mjs` | script novo (49 verificações) |
| `scripts/auditoria/validar-buda-{auditoria,segunda-auditoria,terceira-auditoria}.mjs`, `validar-sintetico.mjs` | regressões C1–C4 e auditorias 1–3 |
Não existem nesta versão: `validar-fontes-tec.mjs`, `validar-dpq-e-estatistica.mjs`, `validar-aprendizagem.mjs` (o conteúdo está no script completo e nos testes `vitest`), `backup-ficticio-*.json`, `par-valido-sintetico.json`, `casos-de-referencia.json` (o par sintético é gerado dentro do script).
