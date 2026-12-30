import type { EstadoApp } from './tipos'
import type { ProvaAnterior } from './provasAnteriores'
import { norm } from './provasAnteriores'
import { provasDoEstado } from './importacao'

export { norm }
export const provasDoEstadoSeguro = (e: Partial<EstadoApp>): ProvaAnterior[] => provasDoEstado({ provasAnteriores: e.provasAnteriores, editalItens: e.editalItens ?? [] })
