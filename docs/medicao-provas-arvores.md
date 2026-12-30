# Medição: provas individuais × árvores agregadas (30/12/2026)

Medido com o backup local do Danillo de 29/12 (15 provas por plano). O backup foi lido só em cópia local e **não está no repositório nem no pacote de auditoria**. Reproduzir: `BUDA_BACKUP=/caminho/backup.json BUDA_SAIDA=/tmp/saida.json npx vitest run src/dominio/fontes/medicaoBackup.test.ts` (sem a variável o teste é pulado).

## O que foi medido
Experimento "mesma amostra" (`validarProvasContraArvores`): para cada prova de teste, só provas anteriores a ela. O modelo P faz a média das participações por prova (com recência); o modelo A usa as marginais das mesmas provas (participação sobre o conjunto de questões). Isola a informação perdida ao resumir provas em contagens agregadas. Erro = MAE em questões por matéria, por bloco, sobre o total da prova de teste no bloco. Só entram provas com cobertura de classificação ≥ 90%.

## Resultado (plano principal, único com provas utilizáveis)
| Bloco | Provas | Testes | MAE provas | MAE árvores | Diferença relativa | Top 3 coincide |
|---|---|---|---|---|---|---|
| Gerais | 9 | 7 | 1,377 | 1,364 | −0,9% (árvores erraram menos) | 88% |
| Específicos | 9 | 7 | 1,831 | 1,831 | +0,02% (empate prático) | 100% |

Os outros dois planos têm 0 prova utilizável no backup (cobertura abaixo de 90% ou sem classificação): **inconclusivo**.

## Como ler
- Na mesma amostra, resumir as provas em contagens agregadas não piorou a previsão de questões por matéria de forma detectável. Isto vale só para 7 testes de um plano, com provas que não são independentes entre si; não é uma garantia nem uma perda medida.
- **Não** mede o ganho nem o risco de usar o universo maior do Tec (árvores de outras provas). Esse experimento exige árvores importadas e continua **inconclusivo** até haver lotes reais.
- Não mede erro de nota nem pontos por hora: só questões por matéria. A decisão de estudo depende também do ranking de tópicos, que não foi testado aqui.
- A tolerância de 5% do prompt é um limiar configurável, não uma perda observada.
