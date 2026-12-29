// Reparte um total inteiro em partes inteiras proporcionais a pesos, pelo método dos maiores restos (soma exata, desempate
// pela ordem). A divisão do bloco entre matérias NÃO mora mais aqui: é do motor único dpq.ts (que nunca usa a quantidade de
// itens do edital, nem impõe mínimo de 1 questão, nem inventa total).

import { maioresRestos } from './dpq'

export const repartirInteiro = (total: number, pesos: number[]): number[] => maioresRestos(total, pesos)
