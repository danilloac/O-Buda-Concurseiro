# Auditoria corretiva de 28/12/2026: documentação técnica

Resumo técnico das etapas 1 a 5 da auditoria. Não contém dados pessoais de estudo.

## Onde está cada regra

| Tema | Arquivo | Observação |
| --- | --- | --- |
| Estrutura da prova (questões, pesos, blocos) | `src/dominio/notaSimulada.ts` (`estruturaDaProva`) | Fonte única. Nota simulada, Pontos da prova (`mapaPontos.ts`) e Matriz leem dela. |
| Incidência (observada, ponderada, relevância) | `src/dominio/incidencia.ts` | `partesDosItens` decide parte, fonte e provisório. Ausência de dado nunca vira zero. |
| Provas e editais (Central) | `centralProvas.ts`, `centralEdital.ts`, `central.ts` | Idempotência por hash, identificação e contagens. Retificação com diferenças antes de aplicar. |
| Domínio | `dominioMateria.ts`, `dominioAssunto.ts`, `sinaisDominio.ts` | Estimado = (acertos + 0,5·10) / (questões + 10), recente (14 dias) pesa 2, chute 0,5, refeita 1. |
| Prioridade | `prioridade.ts`, `dominioMateria.ts` | `pontuação = pontos por hora × fator`; fator = 1 + peso × situação × importância (pesos em Configuração, padrão 0). |
| Microjanelas | `tenhoMinutos.ts`, `sessoes.ts` | 1 a 120 min (até 600 digitado). Texto, divisão teoria/resolução/análise e objetivo refeitos a cada tempo. |
| Revisão adaptativa | `revisaoAdaptativa.ts` | Fator por acerto: ≥85% 1,5; ≥70% 1,25; ≥55% 1; ≥40% 0,75; abaixo 0,5; mínimo 5 questões. |
| Recuperação | `recuperacao.ts`, `causasErros.ts` | Causa confirmada ou provável; sem causa começa por diagnóstico. |
| Projeção da nota | `projecaoNota.ts`, `notaSimulada.ts` | Cobertura mínima 80% para conclusão; três cenários (z = 1,28). |
| Tempo até a prova | `tempoAteProva.ts` | `tempoAteProva` (plano ativo) e `tempoConjunto` (planos em foco, uma rotina só). |
| Qualidade dos dados | `qualidadeDados.ts`, `saude.ts` | Pendências ordenadas por impacto. |
| Vários concursos | `multiConcurso.ts` | Tempo fica no plano de origem; conhecimento compartilhado só lê o domínio. |

## Etapa 5

- `tempoConjunto`: para cada prova dos concursos em foco (ordem da data), soma o que ela e as anteriores pedem e compara com o tempo livre da rotina até a véspera. Limite: assunto comum a dois planos pode contar nos dois pedidos.
- `mapaDoEstado` passou a incluir matéria com questões informadas e sem itens no edital, para o total de Pontos da prova bater com o da Nota simulada.
- `ligarLinhas`: linha de até duas palavras que casa com item de seis ou mais palavras fica com confiança baixa (nunca alta).

## Testes

`npm test` roda 500 testes (vitest). Aceitação: `aceitacao.test.ts` (8 e 12), `central.test.ts` (1, 2, 3, 10, 12), `etapa4.test.ts` (9 e tempo), `unificacao.test.ts` (5, 11), `revisaoAdaptativa.test.ts` (7), `recuperacao.test.ts` (6), `etapa5.test.ts`.
