# Medição do leitor de árvores (A-01), 30/12/2026

Causa: em caminho repetido, o sufixo `#k` do id recomeçava em 2 e varria `porId` a cada linha (`leitor.ts`, laço `while (porId.has(id))`): custo O(n²). Correção: um `Map` guarda o próximo sufixo por caminho (O(1) por linha). Saída idêntica ao leitor antigo (comparação JSON campo a campo em 3 mil linhas de 4 datasets + caso de colisão `A#2`).

Reprodução: `node --experimental-strip-types scripts/benchmark-leitor.mjs .` (mediana de 5 execuções após 2 de aquecimento).

## Depois

> Máquina: Intel(R) Xeon(R) Processor @ 2.30GHz x4; Node v22.24.0; linux
| dataset | linhas | mediana ms | ms/1k linhas | nós | hash da saída |
|---|---:|---:|---:|---:|---|
| repetidas | 1000 | 6.3 | 6.34 | 1000 | 87a33b6482ed |
| repetidas | 5000 | 32.0 | 6.40 | 5000 | f9d4580f117d |
| repetidas | 20000 | 122.2 | 6.11 | 20000 | c7b919ea15cb |
| repetidas | 50000 | 294.3 | 5.89 | 50000 | 6184f5ad2999 |
| unicas | 1000 | 6.2 | 6.19 | 1000 | dbb03c753c43 |
| unicas | 5000 | 27.8 | 5.57 | 5000 | 8b96bdb1268e |
| unicas | 20000 | 122.5 | 6.13 | 20000 | c092fe96a836 |
| unicas | 50000 | 381.6 | 7.63 | 50000 | b60a875fe9eb |
| profundas | 1000 | 10.1 | 10.12 | 1000 | 264f402c6611 |
| profundas | 5000 | 38.2 | 7.63 | 5000 | 761348069c38 |
| profundas | 20000 | 152.5 | 7.62 | 20000 | 7074f6f6952f |
| profundas | 50000 | 455.4 | 9.11 | 50000 | 1dbbc8778b99 |
| mescladas | 1000 | 5.7 | 5.69 | 1000 | 5c861bed5a2f |
| mescladas | 5000 | 27.7 | 5.55 | 5000 | 3aa0a26a1b8b |
| mescladas | 20000 | 126.6 | 6.33 | 20000 | e93475a32d8f |
| mescladas | 50000 | 328.5 | 6.57 | 50000 | 093e9995024e |

## Antes (mesma máquina)

| dataset | linhas | mediana ms |
|---|---:|---:|
| repetidas | 1000 | 26,7 |
| repetidas | 5000 | 544,6 |
| repetidas | 20000 | ≈13 700 (auditoria v7, script S05) |
| repetidas | 50000 | ≈120 000 (auditoria v7) |

Crescimento atual: ~6 ms por mil linhas em todos os tamanhos (linear). 50 mil linhas: 0,3 a 0,5 s (meta de 2 s atendida). Os limites do teste automático (`leitorEscala.test.ts`) são folgados (15 s) para não depender do relógio da CI; o limite de 50 mil linhas e 2 milhões de caracteres continua impondo aviso.
