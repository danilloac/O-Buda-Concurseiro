import { Navigate } from 'react-router-dom'

/**
 * A Matriz de assuntos passou a morar na Estratégia, aba Prioridades (mapa, lista e grupos juntos).
 * A rota antiga continua respondendo e leva para lá, para links e favoritos não quebrarem.
 */
export function MatrizAssuntos() {
  return <Navigate to="/central?aba=prioridades" replace />
}
