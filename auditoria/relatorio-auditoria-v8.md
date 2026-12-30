# Relatório de auditoria v8: rodada de estabilização (30/12/2026)

Base: PR #186 (`c1ceb1f`), já com o PR #187 (`3446ffc`) na `main`. Este relatório é interno, não é auditoria independente; todo achado do v7 foi reconfirmado no código antes de alterar. Matriz: `auditoria/04-matriz-requisitos.csv`. SHA do commit final e SHA-256 do ZIP: ver a mensagem de entrega (o SHA muda a cada commit e não pode constar do próprio arquivo).

## Ambiente e comandos
Linux, Xeon 2,3 GHz ×4, Node 22.24, npm 10.9. Resultados em `auditoria/resultados/`.
| Comando | Resultado |
|---|---|
| `npm ci` | PASS, 0 vulnerabilidades |
| `npm test` | PASS: 116 arquivos passam (2 pulados), 1421 testes passam (3 pulados) |
| `npm run typecheck` | PASS |
| `npm run build` | PASS (PWA com 14 entradas) |
| `npm run verificar:bundle` | PASS: nenhum dado da semente no `dist/` |
| `validar-buda-completo.mjs` sintético | 48 PASS, 0 FAIL, 1 SKIP (V06 exige backup real) |
| `validar-buda-completo.mjs` com backup real (local) | 49 PASS, 0 FAIL, 0 SKIP |
| `scripts/testar-rls.sh` (Postgres 16 local) | 7 PASS |
| layout por rota (27 rotas × 5 larguras × claro/escuro) | 48 de 50 casos PASS; as 2 exceções eram `/registrar` estourando o limite de 300 s com cliques, reexecutadas por larguras (ver resultados) |
| layout em 4 paletas × claro/escuro × 6 rotas × 5 larguras | 48/48 PASS |
| `scripts/verificar-pwa.mjs` | 15 PASS (manifesto, ícones, SW, offline em 4 rotas, atualização do SW sem perder a sessão) |
As auditorias C1–C4 antigas (`validar-buda-auditoria`, `segunda`, `terceira`, `validar-sintetico`) usam a semente fictícia nova via `estadoSemente`; o script completo cobre os mesmos requisitos.

## P2.1 Privacidade (A-07): IMPLEMENTADO + TESTADO
- `estadoInicial()` agora nasce vazio. A carga pessoal (`log-inicial.json`, `edital-inicial.json`, `erros-inicial.ts`, `inicial.ts`, `edital.ts`) saiu de `src/dados` e virou semente **fictícia** em `src/teste/semente`: matérias e edital estruturais, mas o Log e os erros foram embaralhados com PRNG fixo (`scripts/semente/anonimizar-semente.py`, que só roda com o log real local). Nenhum arquivo de produção importa `src/teste` (teste automático).
- Migrações antigas (v<8) não acrescentam mais Log, histórico, edital nem erros; só conservam o que o estado já tinha.
- Usuário existente: estado já está na versão atual, a migração não o altera; verificado com o backup real (mesmos planos, logs, sessões, provas, matérias, revisões e ids após migrar e restaurar duas vezes).
- Sessão persistida ilegível: a cópia bruta vai para `buda:estado:v1:nao-lido` antes de qualquer gravação vazia.
- **Exposição anterior (NÃO remediada, decisão do dono):** o repositório é **público** (`gh api`: `visibility: public`); `log-inicial.json`, `edital-inicial.json` e `erros-inicial.ts` constam em todo o histórico Git desde o primeiro commit (420 commits). O projeto Vercel tem 100+ deploys na janela consultada (41 de produção); com proteção SSO ativa para URLs de deploy/preview, mas o domínio de produção `o-buda-concurseiro.vercel.app` é público e **ainda serve o pacote antigo até o próximo deploy**. Nenhum segredo foi encontrado (varredura Z03; só `.env.example`). Remover do histórico exige reescrita destrutiva (git filter-repo + force-push) e invalida forks/clones: **não feito**; precisa da sua autorização, e a alternativa é tornar o repositório privado. Apagar o arquivo atual não retira as cópias antigas.
- Fora de escopo/limite: o texto "Danillo" aparece em comentários e docs (decisões de produto), sem dado de estudo.

## P2.2 Leitor de árvores (A-01): IMPLEMENTADO + TESTADO
Causa e medidas em `docs/medicao-leitor-arvores.md`. 50 mil linhas repetidas: ~2 min → 0,3 s (~6 ms por mil linhas em 1k, 5k, 20k e 50k; únicas, profundas, mescladas e repetidas). Saída idêntica ao leitor antigo (JSON campo a campo em 5 datasets); testes cobrem numeração `#2`, `#3`, colisão com nome já sufixado, pais diferentes e limite. Meta orientativa de 2 s para 50k atendida.

## P2.3 Evidência estatística (A-02): invariantes reconfirmadas, validação empírica PENDENTE DE DADOS
Nenhuma fórmula foi alterada. Reconfirmado pelo script completo e pela suíte: anulada conta uma vez na incidência; fora do edital sai do numerador e do denominador condicional; pendente, mapeamento pendente e sem classificação aparecem separados e não viram zero; ano ausente não é zero; recência vale uma vez; backtest sem vazamento do futuro (V04/V05); DPQ por árvores só com par admissível e escopo reconciliado, árvore de uma matéria não compõe a prova (G04); conflito não gera nota; MAE e delta relativo com unidade, 0/0 inconclusivo (V01–V03).
**Não existe evidência para prometer precisão geral:** o backtest real segue sendo 1 plano/9 provas no modo mesma amostra (delta Gerais −0,9%, Específicos +0,015%, ambos dentro da tolerância e sem significância). Não gerei dados artificiais.
**Preciso de você (separado):** (1) dois ou mais pares anuais reais de MESMO filtro, anos diferentes, com anuladas incluídas (árvore Matéria/Assunto + árvore Concurso/Provas do mesmo filtro e período); (2) reclassificar as provas dos planos 1 e 2 até ≥90% de questões classificadas. Sem isso o modo universo maior, A+ e híbrido seguem sem medição.

## P2.4 Eficácia adaptativa (A-03): IMPLEMENTADO + TESTADO
`docs/homologacao-a01-a52.md` liga cada ID A01–A52 ao teste (51 por teste automatizado; A38 é de interface). Exemplo manual de PPH em `homologacaoPph.test.ts`: retorno = ganho ÷ horas; registrar questões com acerto alto reduz o ganho na proporção (meta − domínio) e o PPH cai na mesma razão com horas iguais; registrar só minutos não muda o ganho; ordenação decrescente e estável; sem divisão por zero (A25–A28). Nada de eficácia foi calibrada: depende de uso ao longo do tempo.

## P3
- **A-04** S03 e PA08 reescritos com asserts de comportamento e contraprova por mutação (+ `avisosPlanilha.test.ts`). O PA08 antigo nem inspecionava a estrutura real (`celulas` vs `linhas[].celulas`).
- **A-05** `npm audit`: 0 vulnerabilidades (overrides só do `workbox-build`, sem `--force`).
- **A-06** Ver tabela. Não coberto: leitor de tela, teclado/contraste dedicados, fonte >100% nesta rodada, 4 paletas com cliques em modais (só 1 paleta com cliques).
- **E2E**: fluxo de domínio completo em `e2eFluxo.test.ts` (9 testes). Não substitui E2E de navegador.
- **Supabase**: RLS provado em Postgres local com as migrations reais (leitura/escrita isoladas entre A e B, anônimo sem acesso, sem DELETE pela API). **NÃO TESTADO** em projeto Supabase: expiração de sessão, conflito entre aparelhos reais, offline/reconexão com a nuvem, backup/restore na nuvem.
- Sem integração paga com IA, sem envio de PDF, sem scraping, sem segredo no bundle (Z01–Z03, bundle-limpo).

## Conclusões
Técnicas: sem P0/P1 abertos; A-01, A-04, A-05 e a parte de código do A-07 corrigidos. Pendentes de você: decisão sobre histórico Git/repositório público e redeploy de produção; dados reais para A-02. Limitações: ver matriz. Não declaro "100% aprovado", precisão comprovada nem eficácia calibrada.
