# Auditoria de 29/12/2026: verificações com o backup real

O script oficial (`scripts/auditoria/validar-buda-auditoria.mjs`) foi rodado com o backup do dono de 29/12/2026 (15 provas, 900 questões, 298 registros no Log). O backup não está no repositório nem no ZIP: só os números agregados abaixo foram guardados.

```
node --experimental-strip-types scripts/auditoria/validar-buda-auditoria.mjs <raiz> <backup.json> 2026-12-29
```

## Resultado
| Código | PASS | FAIL |
|---|---|---|
| Original (a3e507f) | 19 | 8 |
| Corrigido | 24 | 3 |

Os 8 que falhavam no original: prova futura, aceita sem item contada como completa, tópico que inventa questão, tendência perfeita, nota com conflito, fracionária virando 0, itens virando questões, filtro de banca ignorado pelo motor. Os 8 passam agora, exceto o conflito do TRT 8 (ver abaixo).

## Os 3 que ainda falham, e por quê
O script mede um comportamento que a correção resolveu de outro jeito. Nenhum teste foi alterado para esconder isso.

1. **"TRT 8: conflito detectado com backup real"** espera 2 conflitos. No backup, os dois vinham de números de origem `estimado` guardados pelo app antigo: os blocos fixavam 24 matérias para um total oficial de 20 e 45 para 40. Pela correção A, número estimado não congela quando o bloco tem total oficial: o motor recalcula e fecha 20 e 40 (a soma dos blocos é igual ao total oficial). O conflito existia só por causa de estimativa velha, então deixa de existir. Conflito de números que a pessoa digitou ou travou ("travado por mim") continua bloqueando a nota, e há teste para isso (`auditoria2912.test.ts`).
2. **"Conflito TRT 8 impede cálculo de nota prevista"** espera nota nula. Como o conflito acima não existe mais, a nota é calculada (6,99, leitura "parcial" porque as regras de pontuação do edital ainda não foram conferidas). No original a nota saía (6,89) mesmo com os 2 conflitos; agora, com conflito real, sai nula.
3. **"Inativação de prova muda imediatamente composição"** usa a primeira prova da lista, que agora está entre as 6 excluídas por cobertura real. Desativar uma prova que já estava fora não muda a composição, o que é o comportamento certo. Desativando uma prova que entra (por exemplo a `prova-3`), a contagem cai de 9 para 8 e o Log não muda. O script deveria escolher uma prova que está sendo usada.

## Efeito nas 15 provas (achado B)
- Antes: 15 de 15 provas entravam na previsão do TRT 4.
- Agora: 9 entram e 6 saem por cobertura real abaixo de 90%: 78%, 83%, 85%, 85%, 88% e 88% (54 das 93 questões aceitas sem item estão nelas; no total, 807 das 900 questões estão classificadas). As 6 aparecem em Central > Provas, no cartão "Provas que valem reclassificar", da mais desconhecida para a menos.
- A tela continua sem aviso nas provas aceitas (PR 167): a pendência está resolvida. O que mudou é só a estatística.

## Efeito no ranking e no plano do dia (pontos por hora)
| Matéria | Antes | Agora |
|---|---|---|
| Redes | 0,0778 | 0,0903 |
| Português | 0,0731 | 0,0873 |
| Dev. Sistemas | 0,0777 | 0,0759 |
| Segurança da Informação | 0,0511 | 0,0717 |
| Sistemas Operacionais | 0,0608 | 0,0656 |
| Ciência de Dados & IA | 0,0268 | 0,0397 |
| Engenharia de Software | 0,0362 | 0,0392 |
| Inglês Técnico | 0,0400 | 0,0388 |
| Governança de TI | 0,0214 | 0,0192 |
| Banco de Dados | 0,0168 | 0,0155 |
| RLM | 0 | 0 |

Redes e Português passam à frente de Dev. Sistemas, e Segurança sobe de quinta para quarta. O plano de 180 minutos do dia troca Sistemas Operacionais (15 min) por Segurança da Informação (16 min) e mantém Redes (50) e Dev. Sistemas (34). O mapa de 60 questões fecha com a mesma nota (6,95). Os valores de pontos por hora usam a calibração provisória do retorno (50%, faixa de 25% a 75%): servem para a ordem, não como promessa de nota.

## Tendência
Nos dois concursos o backtest escolheu o modelo "média" e a tendência não entrou na previsão, o que é o esperado com 6 previsões retrospectivas por bloco. Com as provas reclassificadas, a amostra aumenta e o resultado pode mudar.

## O que continua sem verificação
- Pontos por hora reais: a calibração depende dos resultados do próprio dono (nenhum simulado registrado; captura provisória, amostra 0).
- Supabase de produção (RLS, sincronização entre aparelhos): só o isolamento em Postgres local (`scripts/testar-rls.sh`).
- Provas e editais reais de banca em PDF: só PDFs fictícios e públicos na importação.
