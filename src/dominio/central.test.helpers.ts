import { assuntosDoEstado } from './dominioAssunto'
import type { EstadoApp } from './tipos'

export function dominioDoItem(e: EstadoApp, hoje: string, n: number) {
  for (const d of assuntosDoEstado(e, hoje).values()) {
    const a = d.assuntos.find((x) => x.n === n)
    if (a) return a
  }
  throw new Error('assunto não encontrado')
}
