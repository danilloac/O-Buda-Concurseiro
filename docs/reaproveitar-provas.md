# Aproveitar provas de outro plano

Central > Provas > "Aproveitar de outro plano". Lista os outros planos com provas (mesma banca primeiro), religa cada assunto ao item mais parecido do edital do plano atual (mesma matéria primeiro) e mostra o que ficou sem lugar, com ligação fraca ou versão diferente (Java 8 × 17) para conferir. O que não for ligado vira "sem classificação", nunca zero de assunto. Prova já presente (documento, identificação ou contagens) não entra de novo; outro caderno do mesmo exame entra desativado. O plano de origem não muda. Sem IA no app: há prompt opcional para ligar o que sobrou e a resposta ("L0: 1.3") é colada de volta.

Código: `src/dominio/reaproveitarProvas.ts`, `src/componentes/central/AproveitarProvas.tsx`. ## Mesmo plano, vários concursos
Item "Só TRT 23" sem incidência é ligado a um item parecido de outro concurso do plano (`sugerirEmprestimos` / `aplicarEmprestimos`, `incidenciaEmprestada` no estado, `emprestimos.ts`). Ele usa a incidência do item de origem; nenhuma prova é copiada nem somada de novo. Conferência na mesma tela (sugestão com nível de confiança, escolha manual, "sem incidência", desfazer). A ligação deixa de valer se o texto de algum dos itens mudar.

## No assistente de importar edital
No passo Incidência, se já há provas (no plano ou em outro), um cartão oferece "Aproveitar as provas já importadas depois de salvar" (marcado por padrão): ao salvar, abre `/central?aba=provas&aproveitar=1` com as duas telas de conferência.
