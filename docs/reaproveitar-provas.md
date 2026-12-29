# Aproveitar provas de outro plano

Central > Provas > "Aproveitar de outro plano". Lista os outros planos com provas (mesma banca primeiro), religa cada assunto ao item mais parecido do edital do plano atual (mesma matéria primeiro) e mostra o que ficou sem lugar, com ligação fraca ou versão diferente (Java 8 × 17) para conferir. O que não for ligado vira "sem classificação", nunca zero de assunto. Prova já presente (documento, identificação ou contagens) não entra de novo; outro caderno do mesmo exame entra desativado. O plano de origem não muda. Sem IA no app: há prompt opcional para ligar o que sobrou e a resposta ("L0: 1.3") é colada de volta.

Código: `src/dominio/reaproveitarProvas.ts`, `src/componentes/central/AproveitarProvas.tsx`. Limite: provas de um mesmo plano com vários concursos já valem para todos os itens do plano; só a cópia entre planos foi feita.
