# Pendências da auditoria de 29/12 que não dependem do backup

Empilhado no PR #171 (achados A a H). Nada de funcionalidade nova além dos apontamentos.

| Pendência | O que foi feito | Como foi verificado |
|---|---|---|
| Backtest fiel ao pipeline | `backtestDpq` prevê cada prova-alvo chamando o próprio `calcularDpq` de produção, com a data posta no dia da prova (só o que se sabia então), fixas condicionadas e erro medido nas matérias livres. Tendência ligada/desligada à força (`EntradaDpq.tendencia`), sem backtest dentro de backtest (`profundidade`). Novo campo `campeaoRetrospectivo`, separado do `escolhido`. | 2 testes novos em `auditoria2912.test.ts` |
| Gravação sem comparação de versão | Sem base, `enviarSeNaoMudou` usa `insert` (criação condicional): se outro aparelho criou antes, a chave primária recusa (23505) e o retorno é `false`, então o app baixa a versão dele e refaz as mudanças daqui em cima. Nada mais usa `upsert`. | `src/dados/supabase.test.ts` (cliente falso). Não testado contra o Supabase real. |
| Isolamento entre usuários (RLS) | `scripts/testar-rls.sh` sobe um Postgres 16 descartável (só socket Unix, em /tmp), aplica a migração e testa dois usuários e o anônimo: leitura, alteração, criação em nome de outro, troca de dono, exclusão e anônimo. 7 de 7 passam. Limite: o esquema `auth` do Supabase é simulado (`auth.users` e `auth.uid()`), então não prova o comportamento do JWT real. | Rodado aqui |
| pdfjs-dist | Atualizado para 6.x (a vulnerabilidade alta saiu do `npm audit`; sobram 4 moderadas, todas de ferramentas de desenvolvimento). `linhasDoPdf` agora usa a tarefa de carregamento (`destroy` mudou de lugar na v6), e a remontagem de linhas virou `linhasDoDocumento`. | `src/dados/pdf.test.ts` lê um PDF mínimo com o pdf.js real; build passa. Não testado: PDFs reais de edital e provas, nem o navegador. |
| Provas a reclassificar na tela | Cartão "Provas que valem reclassificar" na Central > Provas, com o botão de copiar o prompt de reanálise. | Typecheck e build; função de domínio já testada. Não conferido visualmente. |

## Continua pendente
- Calibração do retorno por hora: depende de resultados reais de recuperações concluídas; segue como estimativa provisória (central 50%, faixa 25% a 75%).
- Backup real: as 12 verificações do script oficial que dependem dele.
- Fonte canônica única (caches em `recalcular.ts`), testes E2E, acessibilidade e PWA.
