import { hojeISO } from '../dominio/datas'

/**
 * Única leitura do relógio do aplicativo. As telas pegam a data de hoje aqui e a passam aos cálculos
 * (que nunca leem o relógio sozinhos); assim todas as telas usam a mesma data de referência.
 * `fixarHoje` serve a testes e a simulações ("e se fosse em tal dia").
 */
let fixa: string | null = null

export function hojeDoApp(): string {
  return fixa ?? hojeISO()
}

export function fixarHoje(data: string | null): void {
  fixa = data
}
