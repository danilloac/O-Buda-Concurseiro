import { useCallback } from 'react'
import { hojeDoApp } from './hoje'
import { useEstado } from './Estado'
import { perfilNeutro, type PerfilAprendizagem } from '../dominio/aprendizado/perfil'

/** O perfil de aprendizagem da pessoa (neutro enquanto ela não mexer) e a forma de alterá-lo. A alteração segue a sincronia e o backup do cofre. */
export function usePerfil(): { perfil: PerfilAprendizagem; alterar: (f: (p: PerfilAprendizagem, agora: string) => PerfilAprendizagem) => void } {
  const { cofre, atualizarCofre } = useEstado()
  const perfil = cofre.perfil ?? perfilNeutro(cofre.atual.criadoEm ?? '')
  const alterar = useCallback(
    (f: (p: PerfilAprendizagem, agora: string) => PerfilAprendizagem) =>
      atualizarCofre((c) => {
        const antes = c.perfil ?? perfilNeutro(c.atual.criadoEm ?? '')
        const depois = f(antes, hojeDoApp())
        return depois === antes && c.perfil ? c : { ...c, perfil: depois }
      }),
    [atualizarCofre],
  )
  return { perfil, alterar }
}
